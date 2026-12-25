package tasks

import (
	"errors"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"questline/core/config"
	"questline/core/event"
	"questline/core/ledger"
	"questline/core/store"
)

type fixture struct {
	*testing.T
	*Service
	path   string
	awards []event.Award
}

func setup(t *testing.T) *fixture {
	f := &fixture{T: t, path: filepath.Join(t.TempDir(), "q.db")}
	f.open()
	f.exec(`INSERT INTO projects (id, title, importance, status, created_at, updated_at) VALUES (1, 'P', 3, 'indefinite', 0, 0)`)
	// Tree: 1 > 2 > 3 > 4, plus 5 on its own.
	f.exec(`INSERT INTO tags (id, name, parent_id, created_at, updated_at)
		VALUES (1, 'a', NULL, 0, 0), (2, 'b', 1, 0, 0), (3, 'c', 2, 0, 0), (4, 'd', 3, 0, 0), (5, 'e', NULL, 0, 0)`)
	return f
}

func (f *fixture) open() {
	db, err := store.Open(f.Context(), f.path)
	if err != nil {
		f.Fatal(err)
	}
	f.Cleanup(func() { db.Close() })
	f.Service = New(db, func(_ string, data any) {
		if a, ok := data.(event.Award); ok {
			f.awards = append(f.awards, a)
		}
	})
}

func (f *fixture) exec(sql string, args ...any) {
	f.Helper()
	if _, err := f.db.Exec(sql, args...); err != nil {
		f.Fatal(err)
	}
}

func (f *fixture) create(in Input) Task {
	f.Helper()
	task, err := f.Create(f.Context(), in)
	if err != nil {
		f.Fatal(err)
	}
	return task
}

func (f *fixture) update(task Task) Task {
	f.Helper()
	got, err := f.Update(f.Context(), task.ID, task.Input)
	if err != nil {
		f.Fatal(err)
	}
	return got
}

func (f *fixture) move(id int64, status Status, actual *int) {
	f.Helper()
	if _, err := f.Move(f.Context(), id, status, actual); err != nil {
		f.Fatal(err)
	}
}

func (f *fixture) wantBalance(coins, pearls int64) {
	f.Helper()
	b, err := ledger.ReadBalances(f.Context(), f.db)
	if err != nil {
		f.Fatal(err)
	}
	if b.Coins != coins || b.Pearls != pearls {
		f.Errorf("balance is %d coins and %d pearls, want %d and %d", b.Coins, b.Pearls, coins, pearls)
	}
}

func (f *fixture) wantXP(want map[int64]int64) {
	f.Helper()
	for tag := int64(1); tag <= 5; tag++ {
		got, err := ledger.TagXP(f.Context(), f.db, tag)
		if err != nil {
			f.Fatal(err)
		}
		if got != want[tag] {
			f.Errorf("tag %d has %d XP, want %d", tag, got, want[tag])
		}
	}
}

func minutes(n int) *int { return &n }

func input(tags ...int64) Input {
	return Input{ProjectID: 1, Title: "T", Importance: 3, Impedance: 3, Status: Todo, ExpectedMinutes: 60, TagIDs: tags}
}

func TestDoneAwardsActualDuration(t *testing.T) {
	f := setup(t)
	task := f.create(input(4))
	if task.Coins != 54 {
		t.Errorf("projected %d coins, want 54", task.Coins)
	}
	f.wantBalance(0, 0)

	f.move(task.ID, Done, minutes(120))
	f.wantBalance(108, 0)
	f.wantXP(map[int64]int64{4: 84_000, 3: 30_000, 2: 6_000})
	if len(f.awards) != 1 || f.awards[0].Coins != 108 {
		t.Errorf("announced %+v, want one award of 108", f.awards)
	}
}

func TestCreatingADoneTaskNeedsOnlyItsActualDuration(t *testing.T) {
	f := setup(t)
	in := input()
	in.Status, in.ExpectedMinutes, in.ActualMinutes = Done, 0, minutes(120)
	task := f.create(in)
	f.wantBalance(108, 0)

	// Once reopened, it is expected to take as long as it did.
	f.move(task.ID, Todo, nil)
	list, err := f.List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if list[0].ExpectedMinutes != 120 || list[0].Coins != 108 {
		t.Errorf("reopened task is %+v", list[0])
	}
}

func TestMovingBetweenOpenColumnsKeepsTheEstimate(t *testing.T) {
	f := setup(t)
	task := f.create(input())
	f.move(task.ID, Blocked, nil)
	f.move(task.ID, InProgress, nil)
	if list, err := f.List(t.Context()); err != nil || list[0].ExpectedMinutes != 60 {
		t.Errorf("got %+v (%v), want 60 expected minutes", list, err)
	}
}

func TestBossAndShineFollowTheDuration(t *testing.T) {
	f := setup(t)
	in := input()
	in.Importance, in.Impedance, in.ExpectedMinutes = 5, 5, 30*60
	task := f.create(in)
	if task.Boss != config.King || task.Shine != 3 {
		t.Errorf("a 30 hour task is %q with shine %d", task.Boss, task.Shine)
	}
	f.move(task.ID, Done, minutes(60))
	if a := f.awards[0]; a.Boss != config.Demon || a.Tier != 3 || a.Importance != 5 || a.Impedance != 5 {
		t.Errorf("announced %+v", a)
	}
	if list, err := f.List(t.Context()); err != nil || list[0].Boss != config.Demon || list[0].Shine != 0 {
		t.Errorf("finished task is %+v (%v)", list, err)
	}
}

func TestDoneTwiceAwardsOnce(t *testing.T) {
	f := setup(t)
	task := f.create(input())
	f.move(task.ID, Done, minutes(60))
	f.move(task.ID, Done, minutes(60))
	f.wantBalance(54, 0)
	if len(f.awards) != 1 {
		t.Errorf("announced %d awards, want 1", len(f.awards))
	}
}

func TestLeavingDoneReversesEverything(t *testing.T) {
	f := setup(t)
	task := f.create(input(5))
	for range 3 {
		f.move(task.ID, Done, minutes(400)) // 400 XP is level 3.
		f.wantBalance(360, 3)
		f.move(task.ID, InProgress, nil)
		f.wantBalance(0, 0)
		f.wantXP(nil)
	}
	list, err := f.List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if list[0].ActualMinutes != nil || list[0].ExpectedMinutes != 400 || list[0].Coins != 360 {
		t.Errorf("reopened task is %+v", list[0])
	}
}

func TestReversalCanGoNegative(t *testing.T) {
	f := setup(t)
	task := f.create(input(5))
	f.move(task.ID, Done, minutes(200))
	// Stands in for spending until purchases exist: remove 100 coins and a pearl.
	f.exec(`INSERT INTO awards (id, source_type, source_id, granted_at) VALUES (900, 'project', 1, 0)`)
	f.exec(`INSERT INTO ledger (award_id, currency, amount, created_at) VALUES (900, 'coin', -100, 0), (900, 'pearl', -1, 0)`)
	f.move(task.ID, Todo, nil)
	f.wantBalance(-100, -1)
}

func TestLevelUpsAreAnnouncedForAncestorsToo(t *testing.T) {
	f := setup(t)
	task := f.create(input(2))
	f.move(task.ID, Done, minutes(720)) // Tag 2 gets 540 XP, its parent 180.
	f.wantBalance(648, 5)
	want := []event.LevelUp{{TagID: 1, Name: "a", Level: 1, Pearls: 1}, {TagID: 2, Name: "b", Level: 1, Pearls: 1}, {TagID: 2, Name: "b", Level: 2, Pearls: 1}, {TagID: 2, Name: "b", Level: 3, Pearls: 1}, {TagID: 2, Name: "b", Level: 4, Pearls: 1}}
	got := f.awards[0].LevelUps
	if len(got) != len(want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("level-up %d is %+v, want %+v", i, got[i], want[i])
		}
	}
}

func TestCorrectingADoneTaskUpdatesItsReward(t *testing.T) {
	f := setup(t)
	task := f.create(input(5))
	f.move(task.ID, Done, minutes(200))
	f.wantBalance(180, 2)

	task.Status, task.ActualMinutes = Done, minutes(60)
	task = f.update(task)
	f.wantBalance(54, 0)
	f.wantXP(map[int64]int64{5: 60_000})

	task.Impedance = 5
	task = f.update(task)
	f.wantBalance(138, 0)

	task.TagIDs = []int64{1, 5}
	f.update(task)
	f.wantXP(map[int64]int64{1: 30_000, 5: 30_000})
	if len(f.awards) != 1 {
		t.Errorf("corrections should be silent, announced %d awards", len(f.awards))
	}
}

func TestEditingTextLeavesTheLedgerAlone(t *testing.T) {
	f := setup(t)
	task := f.create(input(5))
	f.move(task.ID, Done, minutes(60))
	count := func() (n int) {
		if err := f.db.QueryRow(`SELECT count(*) FROM ledger`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	before := count()
	task.Status, task.ActualMinutes, task.Title = Done, minutes(60), "Renamed"
	f.update(task)
	if after := count(); after != before {
		t.Errorf("ledger grew from %d to %d entries", before, after)
	}
}

func TestReparentingOnlyAffectsFutureXP(t *testing.T) {
	f := setup(t)
	task := f.create(input(2))
	f.move(task.ID, Done, minutes(100))
	f.exec(`UPDATE tags SET parent_id = 5 WHERE id = 2`)

	// A correction still pays the parent the tag had when the task was finished.
	task.Status, task.ActualMinutes = Done, minutes(40)
	f.update(task)
	f.wantXP(map[int64]int64{2: 30_000, 1: 10_000})

	next := f.create(input(2))
	f.move(next.ID, Done, minutes(40))
	f.wantXP(map[int64]int64{2: 60_000, 1: 10_000, 5: 10_000})
}

func TestDeletingTakesBackEarnings(t *testing.T) {
	f := setup(t)
	kept, task := f.create(input()), f.create(input(5))
	f.move(kept.ID, Done, minutes(60))
	f.move(task.ID, Done, minutes(200))
	f.wantBalance(54+180, 2)

	if err := f.Delete(t.Context(), task.ID); err != nil {
		t.Fatal(err)
	}
	f.wantBalance(54, 0)
	f.wantXP(nil)

	for name, err := range map[string]error{
		"deleting again": f.Delete(t.Context(), task.ID),
		"moving":         func() error { _, err := f.Move(t.Context(), task.ID, Todo, nil); return err }(),
	} {
		if !errors.Is(err, ErrNotFound) {
			t.Errorf("%s gave %v", name, err)
		}
	}
	f.wantBalance(54, 0)
}

func TestDataSurvivesRestart(t *testing.T) {
	f := setup(t)
	in := input(5, 1)
	in.Description = "**bold**"
	task := f.create(in)
	f.move(task.ID, Done, minutes(60))
	f.db.Close()
	f.open()
	f.wantBalance(54, 0)
	list, err := f.List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0].Description != "**bold**" || len(list[0].TagIDs) != 2 || list[0].TagIDs[0] != 5 {
		t.Errorf("reloaded %+v", list)
	}
}

func TestValidation(t *testing.T) {
	f := setup(t)
	for want, change := range map[error]func(*Input){
		ErrTitle:          func(in *Input) { in.Title = "  " },
		ErrProject:        func(in *Input) { in.ProjectID = 0 },
		ErrRating:         func(in *Input) { in.Impedance = 6 },
		ErrExpected:       func(in *Input) { in.ExpectedMinutes = 0 },
		ErrDurationTooBig: func(in *Input) { in.ExpectedMinutes = 1e6 },
		ErrActual:         func(in *Input) { in.Status = Done },
		ErrStatus:         func(in *Input) { in.Status = "nope" },
		ErrTags:           func(in *Input) { in.TagIDs = []int64{1, 2, 3, 4} },
	} {
		in := input()
		change(&in)
		if _, err := f.Create(t.Context(), in); !errors.Is(err, want) {
			t.Errorf("got %v, want %v", err, want)
		}
	}
	if _, err := f.Create(t.Context(), input(99)); !errors.Is(err, ErrTagGone) {
		t.Errorf("a missing tag gave %v", err)
	}
	if _, err := f.Create(t.Context(), input(1, 1)); !errors.Is(err, ErrTags) {
		t.Errorf("duplicate tags gave %v", err)
	}
}

func TestDatabaseRejectsTampering(t *testing.T) {
	f := setup(t)
	task := f.create(input(1, 2, 3))
	f.move(task.ID, Done, minutes(60))
	for name, sql := range map[string]string{
		"edit entry":       `UPDATE ledger SET amount = 9999`,
		"delete entry":     `DELETE FROM ledger`,
		"replace entry":    `INSERT OR REPLACE INTO ledger (id, award_id, currency, amount, created_at) VALUES (1, 1, 'coin', 9999, 0)`,
		"uneven reversal":  `INSERT INTO ledger (award_id, currency, amount, reverses_id, created_at) VALUES (1, 'coin', 9999, 1, 0)`,
		"second award":     `INSERT INTO awards (source_type, source_id, granted_at) SELECT source_type, source_id, 0 FROM awards`,
		"replace award":    `INSERT OR REPLACE INTO awards (source_type, source_id, granted_at) SELECT source_type, source_id, 0 FROM awards`,
		"delete award":     `DELETE FROM awards`,
		"rewrite award":    `UPDATE awards SET basis = '{}'`,
		"fourth tag":       `INSERT INTO task_tags (task_id, tag_id, position) VALUES (1, 5, 3)`,
		"done, no actual":  `UPDATE tasks SET actual_minutes = NULL`,
		"unscaled project": `UPDATE projects SET status = 'done'`,
	} {
		if _, err := f.db.Exec(sql); err == nil {
			t.Errorf("%s was allowed", name)
		}
	}
	f.wantBalance(54, 0)
}

func TestDescriptionBonusFollowsEdits(t *testing.T) {
	f := setup(t)
	in := input()
	in.Description = strings.Repeat("word ", 100) + "\n```\n" + strings.Repeat("code ", 500) + "\n```"
	task := f.create(in)
	if task.Coins != 65 { // 54 * 1.2 = 64.8
		t.Errorf("projected %d coins, want 65", task.Coins)
	}
	f.move(task.ID, Done, minutes(60))
	f.wantBalance(65, 0)

	task.Status, task.ActualMinutes, task.Description = Done, minutes(60), strings.Repeat("word ", 5000)
	f.update(task)
	f.wantBalance(108, 0)
	task.Description = ""
	f.update(task)
	f.wantBalance(54, 0)
}

func TestDescriptionsAddTwiceAsMuchToXP(t *testing.T) {
	f := setup(t)
	in := input(5)
	in.Description, in.ExpectedMinutes = strings.Repeat("word ", 25), 80 // 10% more coins, and 20% more XP.
	p, err := f.Preview(t.Context(), 0, in)
	if err != nil || p.Coins != 79 || p.XP != 96 || len(p.Gains) != 1 {
		t.Errorf("preview is %+v (%v), want 79 coins, 96 XP and a level", p, err)
	}
	task := f.create(in)
	if gains, err := f.Gains(t.Context()); err != nil || task.XP != 96 || len(gains[task.ID]) != 1 {
		t.Errorf("expected %d XP and %+v (%v)", task.XP, gains, err)
	}
	f.move(task.ID, Done, minutes(80))
	if list, err := f.List(t.Context()); err != nil || list[0].XP != 96 {
		t.Errorf("earned %+v (%v), want 96 XP", list, err)
	}
	f.wantBalance(79, 1)
	f.wantXP(map[int64]int64{5: 96_000})

	task.Status, task.ActualMinutes, task.Description = Done, minutes(80), ""
	if task = f.update(task); task.XP != 80 {
		t.Errorf("has %d XP without a description, want 80", task.XP)
	}
	f.wantBalance(72, 0)
	f.wantXP(map[int64]int64{5: 80_000})
}

func TestStartupAppliesMissingDescriptionBonuses(t *testing.T) {
	f := setup(t)
	in := input(2)
	in.Impedance, in.Description = 4, strings.Repeat("word ", 35)
	task := f.create(in)
	f.exec(`UPDATE tasks SET status = 'done', actual_minutes = 40 WHERE id = ?`, task.ID)
	f.exec(`INSERT INTO awards (id, source_type, source_id, source_part, basis, granted_at)
		VALUES (1, 'task', ?, 0, '{"importance":3,"impedance":4,"minutes":40,"lineages":[[2,1]]}', 0)`, task.ID)
	f.exec(`INSERT INTO ledger (award_id, currency, tag_id, amount, created_at)
		VALUES (1, 'coin', NULL, 44, 0), (1, 'xp', 2, 30000, 0), (1, 'xp', 1, 10000, 0)`)
	for range 2 {
		if err := ledger.SettleSkills(t.Context(), f.db, 1); err != nil {
			t.Fatal(err)
		}
		list, err := f.List(t.Context())
		if err != nil || len(list) != 1 || list[0].Bonus != 10 || list[0].Coins != 48 || list[0].XP != 48 {
			t.Fatalf("card %+v (%v), want 10%% bonus, 48 coins and 48 XP", list, err)
		}
		f.wantBalance(48, 0)
		f.wantXP(map[int64]int64{2: 36_000, 1: 12_000})
	}
	f.move(task.ID, Todo, nil)
	f.wantBalance(0, 0)
	f.wantXP(map[int64]int64{})
}

func TestStartupAddsXPWithoutDoublingCoinBonus(t *testing.T) {
	f := setup(t)
	in := input(5)
	in.Description = strings.Repeat("word ", 25)
	task := f.create(in)
	f.exec(`UPDATE tasks SET status = 'done', actual_minutes = 60 WHERE id = ?`, task.ID)
	f.exec(`INSERT INTO awards (id, source_type, source_id, source_part, basis, granted_at)
		VALUES (1, 'task', ?, 0, '{"importance":3,"impedance":3,"minutes":60,"bonus":10,"lineages":[[5]]}', 0)`, task.ID)
	f.exec(`INSERT INTO ledger (award_id, currency, tag_id, amount, created_at)
		VALUES (1, 'coin', NULL, 59, 0), (1, 'xp', 5, 60000, 0)`)
	if err := ledger.SettleSkills(t.Context(), f.db, 1); err != nil {
		t.Fatal(err)
	}
	f.wantBalance(59, 0)
	f.wantXP(map[int64]int64{5: 72_000})
}

func TestDescriptionBonusPreservesFractionalContributions(t *testing.T) {
	f := setup(t)
	in := input(2)
	in.Description = strings.Repeat("word ", 75)
	task := f.create(in)
	f.move(task.ID, Done, minutes(1))
	f.wantXP(map[int64]int64{2: 1050, 1: 350})
	list, err := ledger.Contributions(t.Context(), f.db, 1)
	if err != nil || len(list) != 1 || list[0].XP != 350 || list[0].From[2] != 350 {
		t.Fatalf("parent contribution = %+v (%v), want 0.35 XP from tag 2", list, err)
	}
	f.move(task.ID, Todo, nil)
	f.wantXP(map[int64]int64{})
}

func TestGainsAndPreview(t *testing.T) {
	f := setup(t)
	big, small := f.create(input(2)), f.create(input(5))
	untagged := f.create(input())
	in := input(2)
	in.ExpectedMinutes = 720 // 540 XP for b, 180 for its parent a.
	big = f.update(Task{ID: big.ID, Input: in})
	if big.XP != 720 || untagged.XP != 0 {
		t.Errorf("XP estimates are %d and %d", big.XP, untagged.XP)
	}
	want := []ledger.Gain{{TagID: 2, Name: "b", Levels: 4}, {TagID: 1, Name: "a", Levels: 1}}
	gains, err := f.Gains(t.Context())
	if err != nil || len(gains) != 1 || !slices.Equal(gains[big.ID], want) {
		t.Errorf("gains are %+v (%v), want %+v", gains, err, want)
	}
	p, err := f.Preview(t.Context(), 0, in)
	if err != nil || p.Coins != 648 || p.XP != 720 || !slices.Equal(p.Gains, want) {
		t.Errorf("preview is %+v (%v)", p, err)
	}

	// Finishing one task changes what the others would bring.
	in = input(5)
	in.ExpectedMinutes = 100
	f.update(Task{ID: small.ID, Input: in})
	other := f.create(in)
	f.move(other.ID, Done, minutes(100))
	if gains, err = f.Gains(t.Context()); err != nil || len(gains[small.ID]) != 1 {
		t.Errorf("gains are %+v (%v), want a level for task %d", gains, err, small.ID)
	}
}
