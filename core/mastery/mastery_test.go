package mastery

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"questline/core/config"
	"questline/core/ledger"
	"questline/core/offers"
	"questline/core/rewards"
	"questline/core/store"
	"questline/core/tags"
	"questline/core/tasks"
)

type fixture struct {
	*testing.T
	*Service
	tasks *tasks.Service
	tags  *tags.Service
	skill int64
}

func setup(t *testing.T) *fixture {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	emit := func(string, any) {}
	f := &fixture{T: t, Service: New(db, emit), tasks: tasks.New(db, emit), tags: tags.New(db, emit)}
	f.exec(`INSERT INTO projects (id, title, importance, status, created_at, updated_at) VALUES (1, 'P', 3, 'indefinite', 0, 0)`)
	skill, err := f.tags.Create(t.Context(), "Chess", nil, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	f.skill = skill.ID
	return f
}

func (f *fixture) exec(sql string, args ...any) {
	f.Helper()
	if _, err := f.db.Exec(sql, args...); err != nil {
		f.Fatal(err)
	}
}

func (f *fixture) give(currency string, amount int64) {
	f.Helper()
	f.exec(`INSERT INTO awards (source_type, source_id, granted_at) VALUES ('project', abs(random() % 1000000) + 100, 0)`)
	f.exec(`INSERT INTO ledger (award_id, currency, amount, created_at) SELECT max(id), ?, ?, 0 FROM awards`, currency, amount)
}

// work finishes a task that is exactly long enough to reach a level from nothing.
func (f *fixture) work(level int) tasks.Task {
	f.Helper()
	var xp int64
	for n := 1; n <= level; n++ {
		xp += config.LevelCost(n)
	}
	minutes := int(xp / config.XPScale / config.XPPerMinute)
	task, err := f.tasks.Create(f.Context(), tasks.Input{
		ProjectID: 1, Title: "T", Importance: 1, Impedance: 1, Status: tasks.Done, ActualMinutes: &minutes, TagIDs: []int64{f.skill},
	})
	if err != nil {
		f.Fatal(err)
	}
	return task
}

// Add is what approving an idea does.
func (f *fixture) Add(ctx context.Context, in Input) (Reward, error) {
	var made Reward
	err := f.db.Tx(ctx, func(tx *sql.Tx) (err error) {
		made, err = Add(ctx, tx, in, time.Now())
		return err
	})
	return made, err
}

func (f *fixture) add(in Input) Reward {
	f.Helper()
	r, err := f.Add(f.Context(), in)
	if err != nil {
		f.Fatal(err)
	}
	return r
}

func (f *fixture) balances() ledger.Balances {
	f.Helper()
	b, err := ledger.ReadBalances(f.Context(), f.db)
	if err != nil {
		f.Fatal(err)
	}
	return b
}

func TestClaim(t *testing.T) {
	f := setup(t)
	gear := f.add(Input{TagID: f.skill, Level: 2, Title: "Wooden Chess Set", Icon: "chess-knight", Type: Gear, Gems: 60})
	if gear.Unlocked || gear.Pearls != config.MasteryPrice(2) || gear.Skill != "Chess" {
		t.Fatalf("added %+v", gear)
	}
	f.give("pearl", 10)
	if _, err := f.Claim(t.Context(), gear.ID); !errors.Is(err, ErrLocked) {
		t.Fatalf("claimed before the level: %v", err)
	}
	f.work(2)
	if _, err := f.Claim(t.Context(), gear.ID); !errors.Is(err, ledger.ErrGems) {
		t.Fatalf("claimed gear without gems: %v", err)
	}
	f.give("gem", 100)
	before := f.balances()
	got, err := f.Claim(t.Context(), gear.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Origin != rewards.FromMastery || got.RewardID != nil || got.Title != gear.Title || got.Price != gear.Pearls || got.Currency != rewards.Pearl {
		t.Errorf("got %+v", got)
	}
	if b := f.balances(); before.Pearls-b.Pearls != gear.Pearls || before.Gems-b.Gems != 60 {
		t.Errorf("paid from %+v to %+v", before, b)
	}
	if _, err := f.Claim(t.Context(), gear.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("claimed twice: %v", err)
	}
	if err := f.Remove(t.Context(), gear.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("removed something claimed: %v", err)
	}
}

// Undoing the work takes the level back, and with it whatever wasn't claimed.
func TestReversal(t *testing.T) {
	f := setup(t)
	f.give("pearl", 50)
	r := f.add(Input{TagID: f.skill, Level: 1, Title: "Blitz Night", Icon: "chess-knight", Type: Access})
	task := f.work(1)
	if list, _ := f.List(t.Context()); !list[0].Unlocked {
		t.Fatal("the level didn't unlock it")
	}
	if _, err := f.tasks.Move(t.Context(), task.ID, tasks.Todo, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Claim(t.Context(), r.ID); !errors.Is(err, ErrLocked) {
		t.Errorf("claimed after the work was undone: %v", err)
	}
}

func TestRules(t *testing.T) {
	f := setup(t)
	f.work(3)
	hour := 60
	f.add(Input{TagID: f.skill, Level: 5, Title: "Chess Puzzles", Type: Playtime, Minutes: &hour})
	for name, c := range map[string]struct {
		in   Input
		want error
	}{
		"no name":         {Input{TagID: f.skill, Level: 5, Title: " ", Type: Access}, ErrTitle},
		"no type":         {Input{TagID: f.skill, Level: 5, Title: "A"}, ErrType},
		"endless play":    {Input{TagID: f.skill, Level: 5, Title: "A", Type: Playtime}, ErrMinutes},
		"timed keepsake":  {Input{TagID: f.skill, Level: 5, Title: "A", Type: Keepsake, Minutes: &hour}, ErrMinutes},
		"free gear":       {Input{TagID: f.skill, Level: 5, Title: "A", Type: Gear}, ErrGems},
		"access for gems": {Input{TagID: f.skill, Level: 5, Title: "A", Type: Access, Gems: 5}, ErrGems},
		"reached level":   {Input{TagID: f.skill, Level: 3, Title: "A", Type: Access}, ErrLevel},
		"far level":       {Input{TagID: f.skill, Level: 4 + config.MasteryReach, Title: "A", Type: Access}, ErrLevel},
		"no skill":        {Input{TagID: 99, Level: 5, Title: "A", Type: Access}, ErrSkill},
	} {
		if _, err := f.Add(t.Context(), c.in); !errors.Is(err, c.want) {
			t.Errorf("%s: %v, want %v", name, err, c.want)
		}
	}
	if _, err := f.Add(t.Context(), Input{TagID: f.skill, Level: 7, Title: "chess puzzle", Type: Access}); err == nil {
		t.Error("added the same thing twice")
	}
}

func TestLock(t *testing.T) {
	f := setup(t)
	r := f.add(Input{TagID: f.skill, Level: 5, Title: "Club Pass", Type: Access})
	if err := f.Remove(t.Context(), r.ID); err == nil {
		t.Error("removed a locked reward")
	}
	// The database refuses it too, whatever the service or its clock says.
	f.now = func() time.Time { return time.Now().Add(config.RewardLock + time.Hour) }
	if err := f.Remove(t.Context(), r.ID); err == nil {
		t.Error("removed a locked reward with a wrong clock")
	}
	for name, sql := range map[string]string{
		"unlock":     `UPDATE masteries SET level = 1`,
		"cheapen":    `UPDATE masteries SET pearls = 1, claimed_at = 1`,
		"delete":     `DELETE FROM masteries`,
		"born old":   `INSERT INTO masteries (tag_id, level, title, icon, type, pearls, gems, created_at) VALUES (1, 1, 'x', '', 'access', 1, 0, 0)`,
		"born ready": `INSERT INTO masteries (tag_id, level, title, icon, type, pearls, gems, created_at, claimed_at) VALUES (1, 1, 'x', '', 'access', 1, 0, unixepoch() * 1000, 1)`,
		"replace":    `INSERT OR REPLACE INTO masteries (id, tag_id, level, title, icon, type, pearls, gems, created_at) SELECT id, tag_id, 1, title, icon, type, 1, gems, created_at FROM masteries`,
	} {
		if _, err := f.db.Exec(sql); err == nil {
			t.Errorf("raw SQL could %s", name)
		}
	}
	var shift int64
	if err := f.db.QueryRow(`SELECT created_at + 604800000 FROM masteries`).Scan(&shift); err != nil || shift != r.LockedUntil {
		t.Errorf("the database locks until %d, and the config until %d", shift, r.LockedUntil)
	}
}

func TestOffers(t *testing.T) {
	f := setup(t)
	config.OffersOn = true
	t.Cleanup(func() { config.OffersOn = false })
	f.give("pearl", 50)
	f.add(Input{TagID: f.skill, Level: 15, Title: "Far Away", Type: Access})
	near := f.add(Input{TagID: f.skill, Level: 10, Title: "Club Pass", Type: Access})
	f.work(10)
	pool, err := Candidates(t.Context(), f.db, time.Now())
	if err != nil || len(pool) != 1 || pool[0].Item != strconv.FormatInt(near.ID, 10) || pool[0].Price != near.Pearls {
		t.Fatalf("could offer %+v, %v", pool, err)
	}
	tx, err := f.db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	if err := offers.Rotate(t.Context(), tx, time.Now(), pool, nil); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	before := f.balances().Pearls
	got, err := f.Claim(t.Context(), near.ID)
	if err != nil {
		t.Fatal(err)
	}
	want := config.Discounted(near.Pearls, config.WeeklyPercent)
	if paid := before - f.balances().Pearls; paid != want || got.Price != want || want == near.Pearls {
		t.Errorf("paid %d, want %d", paid, want)
	}
	// Someone who claimed it at a discount still sees what it cost in full.
	if list, _ := f.List(t.Context()); list[0].Pearls != near.Pearls || list[0].Was != 0 {
		t.Errorf("listed as %+v", list[0])
	}
}
