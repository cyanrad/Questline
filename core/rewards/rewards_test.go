package rewards

import (
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"questline/core/config"
	"questline/core/ledger"
	"questline/core/store"
	"questline/core/tasks"
)

type fixture struct {
	*testing.T
	*Service
	tasks *tasks.Service
}

func setup(t *testing.T) *fixture {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	emit := func(string, any) {}
	f := &fixture{t, New(db, emit), tasks.New(db, emit)}
	f.exec(`INSERT INTO projects (id, title, importance, status, created_at, updated_at) VALUES (1, 'P', 3, 'indefinite', 0, 0)`)
	return f
}

func (f *fixture) exec(sql string, args ...any) {
	f.Helper()
	if _, err := f.db.Exec(sql, args...); err != nil {
		f.Fatal(err)
	}
}

func n(i int) *int { return &i }

func minecraft() Input {
	return Input{Title: "Minecraft", Icon: "mining", Minutes: n(30), Currency: Coin, Price: 50}
}

func (f *fixture) create(in Input) Reward {
	f.Helper()
	r, err := f.Create(f.Context(), in, false)
	if err != nil {
		f.Fatal(err)
	}
	return r
}

// age makes a reward look as if it was last changed that long ago, which the triggers would never allow.
func (f *fixture) age(id int64, by time.Duration) {
	f.Helper()
	var updateSQL, nowSQL string
	for name, into := range map[string]*string{"rewards_locked_update": &updateSQL, "rewards_update_now": &nowSQL} {
		if err := f.db.QueryRow(`SELECT sql FROM sqlite_schema WHERE name = ?`, name).Scan(into); err != nil {
			f.Fatal(err)
		}
		f.exec(`DROP TRIGGER ` + name)
	}
	f.exec(`UPDATE rewards SET changed_at = changed_at - ? WHERE id = ?`, by.Milliseconds(), id)
	f.exec(updateSQL)
	f.exec(nowSQL)
}

// earn finishes a task worth 54 coins an hour and returns a way to undo it.
func (f *fixture) earn(hours int) (undo func()) {
	f.Helper()
	task, err := f.tasks.Create(f.Context(), tasks.Input{ProjectID: 1, Title: "T", Importance: 3, Impedance: 3, Status: tasks.Done, ActualMinutes: n(hours * 60)})
	if err != nil {
		f.Fatal(err)
	}
	return func() {
		if _, err := f.tasks.Move(f.Context(), task.ID, tasks.Todo, nil); err != nil {
			f.Fatal(err)
		}
	}
}

func (f *fixture) wantCoins(want int64) {
	f.Helper()
	b, err := ledger.ReadBalances(f.Context(), f.db)
	if err != nil {
		f.Fatal(err)
	}
	if b.Coins != want {
		f.Errorf("balance is %d coins, want %d", b.Coins, want)
	}
}

func TestLockRejectsRawSQL(t *testing.T) {
	f := setup(t)
	r := f.create(minecraft())
	attacks := map[string]string{
		"change price":        `UPDATE rewards SET price = 1`,
		"change length":       `UPDATE rewards SET minutes = 9999`,
		"change title":        `UPDATE rewards SET title = 'x'`,
		"backdate the lock":   `UPDATE rewards SET changed_at = 0`,
		"archive":             `UPDATE rewards SET archived_at = 1`,
		"delete":              `DELETE FROM rewards`,
		"replace by id":       `INSERT OR REPLACE INTO rewards (id, title, icon, type, target, minutes, currency, price, created_at, changed_at) SELECT id, title, icon, type, target, 999, currency, 1, created_at, unixepoch() * 1000 FROM rewards`,
		"replace by target":   `INSERT OR REPLACE INTO rewards (title, icon, type, target, minutes, currency, price, created_at, changed_at) SELECT title, icon, type, 'MINE-CRAFT', 999, currency, 1, created_at, unixepoch() * 1000 FROM rewards`,
		"second for target":   `INSERT INTO rewards (title, icon, type, target, minutes, currency, price, created_at, changed_at) SELECT 'Other name', icon, type, 'mine craft', 5, 'gem', 1, created_at, unixepoch() * 1000 FROM rewards`,
		"insert backdated":    `INSERT INTO rewards (title, icon, type, currency, price, created_at, changed_at) VALUES ('Y', 'i', 'item', 'coin', 1, 0, 0)`,
		"insert future dated": `INSERT INTO rewards (title, icon, type, currency, price, created_at, changed_at) VALUES ('Y', 'i', 'item', 'coin', 1, 0, 9e15)`,
	}
	for name, sql := range attacks {
		if _, err := f.db.Exec(sql); err == nil {
			t.Errorf("%s was allowed", name)
		}
	}
	if list, err := f.List(t.Context()); err != nil || len(list) != 1 || list[0].Price != 50 || *list[0].Minutes != 30 {
		t.Errorf("reward is now %+v (%v)", list, err)
	}
	if want := r.CreatedAt + config.RewardLock.Milliseconds(); r.LockedUntil != want {
		t.Errorf("locked until %d, want %d", r.LockedUntil, want)
	}
}

func TestLockLastsExactlySevenDaysAndRestarts(t *testing.T) {
	f := setup(t)
	r := f.create(minecraft())
	f.age(r.ID, config.RewardLock-time.Minute)
	in := minecraft()
	in.Price = 60
	if _, err := f.Update(t.Context(), r.ID, in, false); err == nil || !strings.Contains(err.Error(), "locked for another") {
		t.Errorf("editing a minute early gave %v", err)
	}
	// The database agrees with the config to the minute, on both sides.
	if _, err := f.db.Exec(`UPDATE rewards SET price = 1, changed_at = unixepoch() * 1000`); err == nil {
		t.Error("raw SQL could edit a minute early")
	}
	f.age(r.ID, 2*time.Minute)
	if got, err := f.Update(t.Context(), r.ID, in, false); err != nil || got.Price != 60 {
		t.Fatalf("editing after 7 days gave %+v, %v", got, err)
	}
	if err := f.Delete(t.Context(), r.ID); err == nil {
		t.Error("an edit should start the lock again")
	}
	// An unlocked reward still can't be given a made-up time.
	f.age(r.ID, config.RewardLock+time.Minute)
	if _, err := f.db.Exec(`UPDATE rewards SET price = 1, changed_at = 0`); err == nil {
		t.Error("an edit could leave the reward unlocked")
	}
	if err := f.Delete(t.Context(), r.ID); err != nil {
		t.Fatal(err)
	}
	if list, err := f.List(t.Context()); err != nil || len(list) != 0 {
		t.Errorf("still on the market: %+v (%v)", list, err)
	}
	// Its target is free again, and the new reward starts locked.
	again := f.create(minecraft())
	if err := f.Delete(t.Context(), again.ID); err == nil {
		t.Error("a recreated reward should be locked")
	}
}

func TestThePictureIsNeverLocked(t *testing.T) {
	f := setup(t)
	f.earn(1)
	r := f.create(minecraft())
	if _, err := f.Buy(t.Context(), r.ID); err != nil {
		t.Fatal(err)
	}
	in := minecraft()
	in.Icon = "gamepad"
	got, err := f.Update(t.Context(), r.ID, in, false)
	if err != nil || got.Icon != "gamepad" {
		t.Fatalf("a new picture gave %+v, %v", got, err)
	}
	if got.LockedUntil != r.LockedUntil {
		t.Errorf("a new picture moved the lock from %d to %d", r.LockedUntil, got.LockedUntil)
	}
	if bought, err := f.Purchases(t.Context()); err != nil || bought[0].Icon != "gamepad" {
		t.Errorf("what was bought still looks like %+v, %v", bought, err)
	}
	// It is no way to sneak anything else past the lock.
	in.Icon, in.Price = "joystick", 1
	if _, err := f.Update(t.Context(), r.ID, in, false); err == nil {
		t.Error("the price changed along with the picture")
	}
	for _, sql := range []string{
		`UPDATE rewards SET icon = 'x', price = 1`, `UPDATE rewards SET icon = 'x', changed_at = 0`, `UPDATE rewards SET icon = 'x', archived_at = 1`,
		`UPDATE rewards SET icon = 'x', minutes = 999`, `UPDATE rewards SET icon = 'x', title = 'y'`,
	} {
		if _, err := f.db.Exec(sql); err == nil {
			t.Errorf("raw SQL could run %s", sql)
		}
	}
	// Once it is unlocked, a new picture doesn't lock it again.
	f.age(r.ID, config.RewardLock+time.Minute)
	if got, err := f.Update(t.Context(), r.ID, Input{Title: r.Title, Icon: "tv", Minutes: r.Minutes, Currency: r.Currency, Price: r.Price}, false); err != nil || got.LockedUntil > time.Now().UnixMilli() {
		t.Errorf("a picture for an unlocked reward gave %+v, %v", got, err)
	}
}

func TestOneRewardPerTarget(t *testing.T) {
	f := setup(t)
	f.create(minecraft())
	for _, title := range []string{"minecraft", "Mine Craft", " MINE-CRAFT ", "mine.craft"} {
		in := Input{Title: title, Icon: "x", Minutes: n(240), Currency: Gem, Price: 1}
		// Being sure is no way around this one.
		if _, err := f.Create(t.Context(), in, true); err == nil {
			t.Errorf("a second reward for %q was allowed", title)
		}
	}
}

func TestSimilarRewardsAreQuestioned(t *testing.T) {
	f := setup(t)
	f.create(minecraft())
	f.create(Input{Title: "AI subscription", Icon: "x", Currency: Gem, Price: 20})
	for title, alike := range map[string]bool{
		"30 min of Minecraft": true, "Minecaft": true, "Minecraft Java": true, "Extra AI subscriptions": true,
		"New subscription for AI": true, "Minesweeper": false, "YouTube": false, "Tablet": false, "Gym subscription": false,
	} {
		found, err := f.Similar(t.Context(), 0, title)
		if err != nil {
			t.Fatal(err)
		}
		if (len(found) > 0) != alike {
			t.Errorf("%q is like %+v, want alike = %v", title, found, alike)
		}
	}
	in := Input{Title: "Another AI subscription", Icon: "x", Currency: Gem, Price: 20}
	if _, err := f.Create(t.Context(), in, false); err == nil || !strings.Contains(err.Error(), "AI subscription") {
		t.Errorf("a likely duplicate gave %v", err)
	}
	if _, err := f.Create(t.Context(), in, true); err != nil {
		t.Errorf("a confirmed one gave %v", err)
	}
}

func TestBuy(t *testing.T) {
	f := setup(t)
	r := f.create(minecraft())
	if _, err := f.Buy(t.Context(), r.ID); !errors.Is(err, ErrFunds) {
		t.Errorf("buying with nothing gave %v", err)
	}
	undo := f.earn(2) // 108 coins.
	// A locked reward can still be bought. Only changing it is locked.
	if _, err := f.Buy(t.Context(), r.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Buy(t.Context(), r.ID); err != nil {
		t.Fatal(err)
	}
	f.wantCoins(8)
	if _, err := f.Buy(t.Context(), r.ID); !errors.Is(err, ErrFunds) {
		t.Errorf("a third purchase gave %v", err)
	}

	// Taking back spent coins leaves a debt, and a debt blocks spending.
	undo()
	f.wantCoins(-100)
	f.earn(2)
	f.wantCoins(8)
	if _, err := f.Buy(t.Context(), r.ID); !errors.Is(err, ErrFunds) {
		t.Errorf("buying after a debt gave %v", err)
	}
}

func (f *fixture) wantLeft(id, want int64) {
	f.Helper()
	list, err := f.List(f.Context())
	if err != nil {
		f.Fatal(err)
	}
	var left int64
	for _, r := range list {
		if r.ID == id {
			left = r.Left
		}
	}
	if left != want {
		f.Errorf("%d left of reward %d, want %d", left, id, want)
	}
}

func TestWhatIsLeft(t *testing.T) {
	f := setup(t)
	f.earn(10)
	game := f.create(minecraft())
	snack := f.create(Input{Title: "Snack", Icon: "x", Currency: Coin, Price: 5})
	for range 2 {
		for _, id := range []int64{game.ID, snack.ID} {
			if _, err := f.Buy(t.Context(), id); err != nil {
				t.Fatal(err)
			}
		}
	}
	f.wantLeft(game.ID, 60)
	f.wantLeft(snack.ID, 2)

	// It can be corrected while the reward is locked, and buying adds to that.
	if err := f.Adjust(t.Context(), game.ID, 25); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Buy(t.Context(), game.ID); err != nil {
		t.Fatal(err)
	}
	f.wantLeft(game.ID, 55)
	f.wantLeft(snack.ID, 2)
	for _, left := range []int64{-1, config.MaxLeft + 1} {
		if err := f.Adjust(t.Context(), game.ID, left); !errors.Is(err, ErrLeft) {
			t.Errorf("setting it to %d gave %v", left, err)
		}
	}
	if err := f.Adjust(t.Context(), 99, 5); !errors.Is(err, ErrNotFound) {
		t.Errorf("a reward that doesn't exist gave %v", err)
	}

	// Off the market, it stays until it is used up, but can't be bought.
	f.age(game.ID, config.RewardLock+time.Minute)
	if err := f.Delete(t.Context(), game.ID); err != nil {
		t.Fatal(err)
	}
	if list, err := f.List(t.Context()); err != nil || len(list) != 2 || !list[1].Gone || list[0].Gone {
		t.Errorf("listed %+v (%v)", list, err)
	}
	if list, err := Market(t.Context(), f.db); err != nil || len(list) != 1 {
		t.Errorf("for sale are %+v (%v)", list, err)
	}
	if _, err := f.Buy(t.Context(), game.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("buying it gave %v", err)
	}
	if err := f.Adjust(t.Context(), game.ID, 0); err != nil {
		t.Fatal(err)
	}
	if list, err := f.List(t.Context()); err != nil || len(list) != 1 {
		t.Errorf("listed %+v (%v)", list, err)
	}
}

func TestPurchasesRememberWhatWasBought(t *testing.T) {
	f := setup(t)
	r := f.create(minecraft())
	f.earn(1)
	if _, err := f.Buy(t.Context(), r.ID); err != nil {
		t.Fatal(err)
	}
	f.age(r.ID, config.RewardLock+time.Minute)
	in := Input{Title: "Terraria", Icon: "y", Currency: Gem, Price: 9}
	if _, err := f.Update(t.Context(), r.ID, in, false); err != nil {
		t.Fatal(err)
	}
	list, err := f.Purchases(t.Context())
	if err != nil || len(list) != 1 || list[0].Title != "Minecraft" || list[0].Icon != "mining" || list[0].Price != 50 || *list[0].Minutes != 30 {
		t.Errorf("history is %+v (%v)", list, err)
	}
}

func TestDatabaseRejectsFreeMoneyAndRewrittenHistory(t *testing.T) {
	f := setup(t)
	r := f.create(minecraft())
	f.earn(1)
	if _, err := f.Buy(t.Context(), r.ID); err != nil {
		t.Fatal(err)
	}
	for name, sql := range map[string]string{
		"overdraft":        `INSERT INTO ledger (award_id, currency, amount, created_at) SELECT id, 'coin', -5, 0 FROM awards WHERE source_type = 'purchase'`,
		"refund":           `UPDATE awards SET reversed_at = 1 WHERE source_type = 'purchase'`,
		"cheaper purchase": `UPDATE purchases SET price = 1`,
		"longer purchase":  `UPDATE purchases SET minutes = 999, redeemed_at = 1`,
		"delete purchase":  `DELETE FROM purchases`,
		"replace purchase": `INSERT OR REPLACE INTO purchases SELECT id, origin, reward_id, title, icon, type, target, 999, currency, price, bought_at, NULL FROM purchases`,
		"time, no minutes": `INSERT INTO rewards (title, icon, type, target, currency, price, created_at, changed_at) VALUES ('Z', 'i', 'time', 'Z', 'coin', 1, 0, unixepoch() * 1000)`,
		"costs pearls":     `INSERT INTO rewards (title, icon, type, currency, price, created_at, changed_at) VALUES ('Z', 'i', 'item', 'pearl', 1, 0, unixepoch() * 1000)`,
		"unredeem":         `UPDATE purchases SET redeemed_at = NULL`,
	} {
		if _, err := f.db.Exec(sql); err == nil {
			t.Errorf("%s was allowed", name)
		}
	}
	f.wantCoins(4)
}

func TestValidation(t *testing.T) {
	f := setup(t)
	for want, change := range map[error]func(*Input){
		ErrTitle:     func(in *Input) { in.Title = " " },
		ErrLongTitle: func(in *Input) { in.Title = strings.Repeat("x", 61) },
		ErrMinutes:   func(in *Input) { in.Minutes = n(0) },
		ErrCurrency:  func(in *Input) { in.Currency = "pearl" },
		ErrPrice:     func(in *Input) { in.Price = 0 },
	} {
		in := minecraft()
		change(&in)
		if _, err := f.Create(t.Context(), in, true); !errors.Is(err, want) {
			t.Errorf("got %v, want %v", err, want)
		}
	}
}

func TestIcons(t *testing.T) {
	source, err := os.ReadFile("../../frontend/src/rewards/icons.ts")
	if err != nil {
		t.Fatal(err)
	}
	_, list, _ := strings.Cut(string(source), "REWARD_ICONS")
	list, _, _ = strings.Cut(list, "\n};")
	var names []string
	for _, m := range regexp.MustCompile(`(?m)^  '([a-z0-9-]+)':`).FindAllStringSubmatch(list, -1) {
		names = append(names, m[1])
	}
	if !slices.Equal(names, Icons) {
		t.Errorf("the frontend has %v, and the core %v", names, Icons)
	}
}
