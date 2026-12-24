package offers

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"
	"time"

	"questline/core/config"
	"questline/core/store"
)

func pool(n int) []Candidate {
	list := []Candidate{}
	for i := range n {
		list = append(list, Candidate{Thing{"furniture", string(rune('a' + i))}, int64(5 + i*6)})
	}
	return list
}

func setup(t *testing.T) (*store.Store, func(func(context.Context, *sql.Tx) error)) {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	config.OffersOn = true
	t.Cleanup(func() { config.OffersOn = false })
	return db, func(change func(context.Context, *sql.Tx) error) {
		t.Helper()
		if err := db.Tx(t.Context(), func(tx *sql.Tx) error { return change(t.Context(), tx) }); err != nil {
			t.Fatal(err)
		}
	}
}

func TestPeriods(t *testing.T) {
	zone := time.FixedZone("somewhere", 4*3600)
	// A Sunday belongs to the week that began six days before.
	p := periods(time.Date(2026, 12, 27, 23, 59, 0, 0, zone))
	if p[0].starts != "2026-12-27" || p[1].starts != "2026-12-21" || !p[1].ends.Equal(time.Date(2026, 12, 28, 0, 0, 0, 0, zone)) {
		t.Errorf("a Sunday is in %+v", p)
	}
	if p = periods(time.Date(2026, 12, 28, 0, 0, 0, 0, zone)); p[1].starts != "2026-12-28" {
		t.Errorf("a Monday is in %+v", p)
	}
}

func TestRotating(t *testing.T) {
	db, tx := setup(t)
	now := time.Date(2026, 12, 23, 10, 0, 0, 0, time.Local) // A Wednesday.
	current := func() []Offer {
		t.Helper()
		list, err := Current(t.Context(), db, now)
		if err != nil {
			t.Fatal(err)
		}
		return list
	}
	rotate := func() {
		t.Helper()
		tx(func(ctx context.Context, tx *sql.Tx) error { return Rotate(ctx, tx, now, pool(12), nil) })
	}
	rotate()
	first := current()
	if len(first) != config.DailyOffers+config.WeeklyOffers || Missing(first) {
		t.Fatalf("offers are %+v", first)
	}
	seen := map[Thing]bool{}
	for _, o := range first {
		if seen[o.Thing] {
			t.Errorf("%s is on offer twice", o.Item)
		}
		seen[o.Thing] = true
	}
	rotate()
	if again := current(); len(again) != len(first) || again[0] != first[0] || again[4] != first[4] {
		t.Errorf("asking again changed them to %+v", again)
	}

	// Taking one ends it, and the price is back to normal.
	if got := Percent(first, "furniture", first[0].Item); got != config.DailyPercent {
		t.Errorf("it is %d%% off", got)
	}
	tx(func(ctx context.Context, tx *sql.Tx) error { return Take(ctx, tx, "furniture", first[0].Item, now) })
	if got := Percent(current(), "furniture", first[0].Item); got != 0 {
		t.Errorf("after buying it is still %d%% off", got)
	}

	// The next day has new daily offers, and the same week.
	now = now.AddDate(0, 0, 1)
	if !Missing(current()) {
		t.Error("yesterday's offers are still on")
	}
	rotate()
	next := current()
	if len(next) != 5 || next[0].ID == first[0].ID || next[2] != first[2] {
		t.Errorf("the next day has %+v", next)
	}
	now = now.AddDate(0, 0, 7)
	rotate()
	if later := current(); later[2].ID == first[2].ID {
		t.Error("the week never changed")
	}
}

func TestSmallPools(t *testing.T) {
	db, tx := setup(t)
	now := time.Now()
	tx(func(ctx context.Context, tx *sql.Tx) error { return Rotate(ctx, tx, now, pool(4), nil) })
	list, err := Current(t.Context(), db, now)
	if err != nil || len(list) != 4 {
		t.Errorf("with four things there are %d offers (%v)", len(list), err)
	}
}

func TestDatabaseRejectsBetterOffers(t *testing.T) {
	db, tx := setup(t)
	tx(func(ctx context.Context, tx *sql.Tx) error { return Rotate(ctx, tx, time.Now(), pool(9), nil) })
	for name, sql := range map[string]string{
		"cheaper":     `UPDATE offers SET percent = 90`,
		"other thing": `UPDATE offers SET item = 'z', taken_at = 1`,
		"delete":      `DELETE FROM offers`,
		"replace":     `INSERT OR REPLACE INTO offers (period, starts, slot, kind, item, percent) SELECT period, starts, slot, kind, 'z', 90 FROM offers LIMIT 1`,
		"free":        `INSERT INTO offers (period, starts, slot, kind, item, percent) VALUES ('day', '2099-01-01', 0, 'room', 'bath', 100)`,
	} {
		if _, err := db.Exec(sql); err == nil {
			t.Errorf("%s was allowed", name)
		}
	}
}

// Offers that were made before they were switched off don't change a price any more.
func TestSwitchedOff(t *testing.T) {
	db, tx := setup(t)
	now := time.Now()
	tx(func(ctx context.Context, tx *sql.Tx) error { return Rotate(ctx, tx, now, pool(9), nil) })
	if list, err := Current(t.Context(), db, now); err != nil || len(list) == 0 {
		t.Fatalf("there are no offers to begin with: %v", err)
	}
	config.OffersOn = false
	if list, err := Current(t.Context(), db, now); err != nil || len(list) != 0 {
		t.Errorf("still on offer: %+v, %v", list, err)
	}
}
