package chests

import (
	"errors"
	"path/filepath"
	"slices"
	"testing"

	"questline/core/config"
	"questline/core/home"
	"questline/core/ledger"
	"questline/core/rewards"
	"questline/core/store"
)

type fixture struct {
	*testing.T
	*Service
}

func setup(t *testing.T) *fixture {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	config.ChestsOn = true
	t.Cleanup(func() { config.ChestsOn = false })
	emit := func(string, any) {}
	house, err := home.New(t.Context(), db, emit)
	if err != nil {
		t.Fatal(err)
	}
	return &fixture{t, New(db, house, emit)}
}

func (f *fixture) give(pearls int64) {
	f.Helper()
	if _, err := f.db.Exec(`INSERT INTO awards (source_type, source_id, granted_at) VALUES ('project', abs(random() % 1000000) + 100, 0)`); err != nil {
		f.Fatal(err)
	}
	if _, err := f.db.Exec(`INSERT INTO ledger (award_id, currency, amount, created_at) SELECT max(id), 'pearl', ?, 0 FROM awards`, pearls); err != nil {
		f.Fatal(err)
	}
}

func (f *fixture) pearls() int64 {
	b, err := ledger.ReadBalances(f.Context(), f.db)
	if err != nil {
		f.Fatal(err)
	}
	return b.Pearls
}

// sell puts something on the market, and returns its number.
func (f *fixture) sell(title string, currency rewards.Currency, price int64) int64 {
	f.Helper()
	var id int64
	if err := f.db.QueryRow(`INSERT INTO rewards (title, icon, type, currency, price, created_at, changed_at) VALUES (?, '', 'item', ?, ?, 0, 0) RETURNING id`, title, currency, price).Scan(&id); err != nil {
		f.Fatal(err)
	}
	return id
}

func TestDraw(t *testing.T) {
	pool := []content{
		{kind: "furniture", item: "a", rarity: config.Common},
		{kind: "furniture", item: "b", rarity: config.Common},
		{kind: "reward", item: "1", rarity: config.Common},
		{kind: "medal", item: "c", rarity: config.Rare},
		{kind: "theme", item: "d", rarity: config.Legendary},
	}
	// Every roll of the first die, with the shares of what the pool has: 60, 27 and 3.
	count := map[config.Rarity]int{}
	for at := range 90 {
		first := true
		won := draw(pool, false, func(n int) int {
			if first {
				first = false
				if n != 90 {
					t.Fatalf("rolled a die of %d", n)
				}
				return at
			}
			return n - 1
		})
		count[won.rarity]++
	}
	if count[config.Common] != 60 || count[config.Rare] != 27 || count[config.Legendary] != 3 {
		t.Errorf("drew %v", count)
	}
	low := func(int) int { return 0 }
	if won := draw(pool, true, low); won.item != "c" {
		t.Errorf("after bad luck it drew %+v", won)
	}
	if won := draw(pool[:3], true, low); won.item != "a" {
		t.Errorf("with only common things it drew %+v", won)
	}
}

func TestOpen(t *testing.T) {
	f := setup(t)
	if _, err := f.Open(t.Context()); !errors.Is(err, ledger.ErrPearls) {
		t.Fatalf("opened without pearls: %v", err)
	}
	var left int
	if err := f.db.QueryRow(`SELECT (SELECT count(*) FROM chests) + (SELECT count(*) FROM unlocks) + (SELECT count(*) FROM purchases)`).Scan(&left); err != nil || left != 0 {
		t.Fatalf("a chest that wasn't paid for left %d rows, %v", left, err)
	}
	sold := f.sell("Pizza", rewards.Coin, 50)
	f.sell("Headphones", rewards.Gem, 80)
	f.give(10_000)

	seen := map[string]bool{}
	commons := 0
	for i := range 400 {
		before := f.pearls()
		prize, err := f.Open(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		if paid := before - f.pearls(); paid != config.ChestPrice {
			t.Fatalf("paid %d", paid)
		}
		if prize.Kind == "reward" {
			if prize.Purchase == nil || *prize.Purchase.RewardID != sold || prize.Purchase.Price != 0 || prize.Purchase.Origin != rewards.FromChest {
				t.Fatalf("won %+v", prize.Purchase)
			}
		} else if seen[prize.Kind+prize.Item] {
			t.Fatalf("won %s twice", prize.Item)
		}
		seen[prize.Kind+prize.Item] = true
		if commons == config.ChestPity && prize.Rarity == config.Common {
			// Only allowed when there was nothing better left.
			pool, _ := f.pool(t.Context(), f.db)
			if slices.ContainsFunc(pool, func(c content) bool { return c.rarity != config.Common }) {
				t.Fatalf("chest %d was common after %d common ones", i, commons)
			}
		}
		if commons++; prize.Rarity != config.Common {
			commons = 0
		}
		if prize.State.Commons != commons {
			t.Fatalf("counted %d common ones, want %d", prize.State.Commons, commons)
		}
		if f.pearls() < config.ChestPrice {
			break
		}
	}
	// Themes need nothing, so all of them came up. What still has to be earned never did.
	state, err := f.home.State(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, theme := range state.Themes {
		if !theme.Owned {
			t.Errorf("never won the theme %s", theme.Key)
		}
	}
	for _, piece := range state.Furniture {
		if piece.Owned && piece.Needs != nil && !piece.Needs.Met {
			t.Errorf("won %s without earning it", piece.Key)
		}
	}
}

func TestEmpty(t *testing.T) {
	f := setup(t)
	f.give(100)
	things, err := f.home.Winnable(t.Context(), f.db)
	if err != nil {
		t.Fatal(err)
	}
	for _, thing := range things {
		if _, err := f.db.Exec(`INSERT INTO unlocks (kind, item, price, bought_at) VALUES (?, ?, 1, 0)`, thing.Kind, thing.Key); err != nil {
			t.Fatal(err)
		}
	}
	if state, err := f.State(t.Context()); err != nil || state.Filled {
		t.Errorf("an empty chest is on sale: %+v, %v", state, err)
	}
	if _, err := f.Open(t.Context()); !errors.Is(err, ErrEmpty) {
		t.Errorf("opened an empty chest: %v", err)
	}
}

func TestPermanent(t *testing.T) {
	f := setup(t)
	f.give(100)
	if _, err := f.Open(t.Context()); err != nil {
		t.Fatal(err)
	}
	for _, sql := range []string{
		`UPDATE chests SET rarity = 'legendary'`, `DELETE FROM chests`,
		`INSERT OR REPLACE INTO chests SELECT id, price, 'legendary', kind, item, opened_at FROM chests`,
		`UPDATE awards SET reversed_at = 1 WHERE source_type = 'chest'`,
	} {
		if _, err := f.db.Exec(sql); err == nil {
			t.Errorf("raw SQL could run %s", sql)
		}
	}
}

func TestSwitchedOff(t *testing.T) {
	f := setup(t)
	f.give(100)
	config.ChestsOn = false
	if state, err := f.State(t.Context()); err != nil || state.On {
		t.Errorf("chests are on sale: %+v, %v", state, err)
	}
	if _, err := f.Open(t.Context()); !errors.Is(err, ErrOff) || f.pearls() != 100 {
		t.Errorf("opened a chest: %v", err)
	}
}
