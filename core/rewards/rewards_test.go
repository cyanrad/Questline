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
	"questline/restrictors"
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
	f.settle(market())
	return f
}

func (f *fixture) exec(sql string, args ...any) {
	f.Helper()
	if _, err := f.db.Exec(sql, args...); err != nil {
		f.Fatal(err)
	}
}

func n(i int) *int { return &i }

// The market of these tests. Only the second one has a restrictor.
func market() []Entry {
	return []Entry{
		{"snack", Goods{Title: "Snack", Icon: "donut", Currency: Coin, Price: 5}},
		{"youtube", Goods{Title: "Youtube", Icon: "smartphone", Minutes: n(30), Currency: Coin, Price: 50}},
		{"book", Goods{Title: "Book", Icon: "open-book", Minutes: n(30), Currency: Coin, Price: 60}},
	}
}

func (f *fixture) settle(list []Entry) {
	f.Helper()
	if err := settle(f.Context(), f.db, list, time.Now().UnixMilli()); err != nil {
		f.Fatal(err)
	}
}

func (f *fixture) id(title string) int64 {
	f.Helper()
	list, err := f.List(f.Context())
	if err != nil {
		f.Fatal(err)
	}
	i := slices.IndexFunc(list, func(r Reward) bool { return r.Title == title })
	if i < 0 {
		f.Fatalf("there is no %s in %+v", title, list)
	}
	return list[i].ID
}

func (f *fixture) buy(title string) Purchase {
	f.Helper()
	p, err := f.Buy(f.Context(), f.id(title))
	if err != nil {
		f.Fatal(err)
	}
	return p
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

func TestBuy(t *testing.T) {
	f := setup(t)
	book := f.id("Book")
	if _, err := f.Buy(t.Context(), book); !errors.Is(err, ErrFunds) {
		t.Errorf("buying with nothing gave %v", err)
	}
	undo := f.earn(2) // 108 coins.
	f.buy("Book")
	f.wantCoins(48)
	if _, err := f.Buy(t.Context(), book); !errors.Is(err, ErrFunds) {
		t.Errorf("a second purchase gave %v", err)
	}
	// Taking back spent coins leaves a debt, and a debt blocks spending.
	undo()
	f.wantCoins(-60)
	f.earn(2)
	if _, err := f.Buy(t.Context(), book); !errors.Is(err, ErrFunds) {
		t.Errorf("buying after a debt gave %v", err)
	}
}

func TestWhatIsLeft(t *testing.T) {
	f := setup(t)
	f.earn(10)
	book, snack := f.id("Book"), f.id("Snack")
	for range 2 {
		f.buy("Book")
		f.buy("Snack")
	}
	f.wantLeft(book, 60)
	f.wantLeft(snack, 2)
	// It can be corrected, and buying adds to that.
	if err := f.Adjust(t.Context(), book, 25); err != nil {
		t.Fatal(err)
	}
	f.buy("Book")
	f.wantLeft(book, 55)
	for _, left := range []int64{-1, config.MaxLeft + 1} {
		if err := f.Adjust(t.Context(), book, left); !errors.Is(err, ErrLeft) {
			t.Errorf("setting it to %d gave %v", left, err)
		}
	}
	if err := f.Adjust(t.Context(), 99, 5); !errors.Is(err, ErrNotFound) {
		t.Errorf("a reward that doesn't exist gave %v", err)
	}
	if err := f.Adjust(t.Context(), f.id("Youtube"), 5); !errors.Is(err, ErrCounted) {
		t.Errorf("time that is counted could be made up: %v", err)
	}
	// Off the market, it stays until it is used up, but can't be bought.
	f.settle(market()[:2])
	if list, err := f.List(t.Context()); err != nil || len(list) != 3 || !list[2].Gone || list[0].Gone {
		t.Errorf("listed %+v (%v)", list, err)
	}
	if _, err := f.Buy(t.Context(), book); !errors.Is(err, ErrNotFound) {
		t.Errorf("buying it gave %v", err)
	}
	if err := f.Adjust(t.Context(), book, 0); err != nil {
		t.Fatal(err)
	}
	if list, err := f.List(t.Context()); err != nil || len(list) != 2 {
		t.Errorf("listed %+v (%v)", list, err)
	}
	// Back on it, it is the same one.
	f.settle(market())
	if again := f.id("Book"); again != book {
		t.Errorf("it came back as number %d, and was %d", again, book)
	}
}

func TestPurchasesRememberWhatWasBought(t *testing.T) {
	f := setup(t)
	f.earn(1)
	f.buy("Youtube")
	list := market()
	list[1].Title, list[1].Price, list[1].Icon = "Videos", 9, "tv"
	f.settle(list)
	if r, err := Market(t.Context(), f.db); err != nil || len(r) != 3 || r[1].Title != "Videos" || r[1].Price != 9 {
		t.Errorf("for sale are %+v (%v)", r, err)
	}
	bought, err := f.Purchases(t.Context())
	if err != nil || len(bought) != 1 || bought[0].Title != "Youtube" || bought[0].Icon != "smartphone" || bought[0].Price != 50 || *bought[0].Minutes != 30 {
		t.Errorf("history is %+v (%v)", bought, err)
	}
}

// Everything that was made by hand finds its place in the catalog.
func TestRewardsFromBefore(t *testing.T) {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	f := &fixture{t, New(db, func(string, any) {}), nil}
	f.exec(`INSERT INTO rewards (id, title, icon, type, target, minutes, currency, price, created_at, changed_at, archived_at) VALUES
		(1, 'youtube', 'tv', 'time', 'youtube', 20, 'coin', 40, 0, 0, 5), (2, 'YouTube', 'tv', 'time', 'YouTube', 20, 'coin', 40, 0, 0, NULL),
		(3, 'Golf', 'tv', 'time', 'Golf', 20, 'coin', 40, 0, 0, NULL), (4, 'Snack', 'tv', 'item', NULL, NULL, 'coin', 40, 0, 0, NULL)`)
	f.exec(`INSERT INTO stock (reward_id, type, amount) VALUES (2, 'time', 45), (4, 'item', 3)`)
	for range 2 {
		f.settle(market())
		if f.id("Youtube") != 2 || f.id("Snack") != 4 {
			t.Error("a reward got another number")
		}
		if list, err := Market(t.Context(), db); err != nil || len(list) != 3 {
			t.Errorf("for sale are %+v (%v)", list, err)
		}
		f.wantLeft(4, 3)
		// It wasn't counted before, so what was left of it is now.
		f.wantLeft(2, 0)
		f.wantTime(45 * time.Minute)
	}
}

func (f *fixture) wantTime(want time.Duration, used ...restrictors.Span) restrictors.Policy {
	f.Helper()
	p, err := f.Meter(f.Context(), used)
	if err != nil || len(p.Allowances) != 1 || p.Allowances[0].Reward != "youtube" || p.Allowances[0].LeftMS != want.Milliseconds() {
		f.Fatalf("want %v, got %+v (%v)", want, p, err)
	}
	return p
}

func TestMeter(t *testing.T) {
	f := setup(t)
	now := time.Now()
	f.now = func() time.Time { return now }
	at := func(from, to time.Duration) restrictors.Span {
		return restrictors.Span{Reward: "youtube", From: now.Add(from).UnixMilli(), To: now.Add(to).UnixMilli()}
	}
	const s = time.Second
	f.wantTime(0)
	f.wantTime(0, at(-60*s, -50*s)) // Nothing to take.
	f.earn(4)
	f.buy("Youtube")
	f.wantTime(1800 * s)
	f.wantTime(1790*s, at(-30*s, -20*s))
	f.wantTime(1790*s, at(-30*s, -20*s)) // The same again, because the answer got lost.
	f.wantTime(1785*s, at(-25*s, -15*s)) // Another device, half at the same time.
	f.wantTime(1780*s, at(-10*s, -5*s))
	f.wantTime(1760*s, at(-40*s, 0)) // All of it at once. Only the 20 seconds that were missing count.
	// Clocks are never quite the same, but nobody used anything tomorrow, last year or backwards.
	f.wantTime(1758*s, at(0, time.Hour))
	f.wantTime(1758*s, at(-365*24*time.Hour, -364*24*time.Hour), at(-50*s, -60*s), restrictors.Span{Reward: "book", From: 1, To: now.UnixMilli()}, restrictors.Span{Reward: "x", From: 1, To: 2})

	// An emergency is free, however late a device tells about it.
	now = now.Add(time.Hour)
	if err := f.Emergency(t.Context()); err != nil {
		t.Fatal(err)
	}
	until := now.Add(10 * time.Minute).UnixMilli()
	now = now.Add(5 * time.Minute)
	if err := f.Emergency(t.Context()); err != nil {
		t.Fatal(err)
	}
	if p := f.wantTime(1758*s, at(-5*time.Minute, 0)); p.EmergencyUntil != until {
		t.Error("the emergency got longer")
	}
	now = now.Add(6 * time.Minute)
	f.wantTime(1698*s, at(-7*time.Minute, 0)) // One minute of it came after.

	// Time never goes below nothing, and what was used for free isn't paid for later.
	now = now.Add(time.Hour)
	f.wantTime(0, at(-50*time.Minute, 0))
	f.buy("Youtube")
	f.wantTime(1800*s, at(-50*time.Minute, 0))
}

func TestDatabaseRejectsFreeMoneyAndRewrittenHistory(t *testing.T) {
	f := setup(t)
	f.earn(1)
	f.buy("Youtube")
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

func TestCatalog(t *testing.T) {
	list, err := Catalog()
	if err != nil {
		t.Fatal(err)
	}
	keys, titles := map[string]bool{}, map[string]bool{}
	for _, e := range list {
		if e.Key == "" || e.Title == "" || keys[e.Key] || titles[strings.ToLower(e.Title)] || e.Price < 1 || e.Currency != Coin && e.Currency != Gem || e.Minutes != nil && *e.Minutes < 1 || !slices.Contains(Icons, e.Icon) {
			t.Errorf("something is wrong with %+v", e)
		}
		keys[e.Key], titles[strings.ToLower(e.Title)] = true, true
		if restrictors.Restricts(e.Key) && e.Minutes == nil {
			t.Errorf("%s has a restrictor but sells no time", e.Key)
		}
	}
	for _, key := range restrictors.Rewards() {
		if !keys[key] {
			t.Errorf("nobody can buy time for the restrictor %s", key)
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
