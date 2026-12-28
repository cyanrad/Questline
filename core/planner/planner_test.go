package planner

import (
	"errors"
	"path/filepath"
	"testing"

	"questline/core/store"
	"questline/core/tasks"
)

func open(t *testing.T) *Service {
	t.Helper()
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	return New(db)
}

const monday = "2026-12-28"

func week(t *testing.T, s *Service, first string) View {
	t.Helper()
	v, err := s.View(t.Context(), first, "2026-12-30")
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func apply(t *testing.T, s *Service, rev int64, changes ...Change) []Change {
	t.Helper()
	inverse, err := s.Apply(t.Context(), rev, changes)
	if err != nil {
		t.Fatal(err)
	}
	return inverse
}

func habit() Block {
	return Block{ID: "read", Series: "read", Title: "Read", Day: monday, Minutes: 15, Cron: "0 8,18 * * MON-FRI", Minimum: 30, Checkable: true, Color: "life"}
}

func TestHabitHistoryAndExceptions(t *testing.T) {
	s := open(t)
	r := habit()
	apply(t, s, 0, Change{r, "put"})
	v := week(t, s, monday)
	if len(v.Blocks) != 10 || v.Revision != 1 {
		t.Fatal(v.Blocks)
	}
	a, b, c, d := v.Blocks[0], v.Blocks[1], v.Blocks[2], v.Blocks[3]
	a.Checked, b.Checked, c.Checked, d.Skipped = true, true, true, true
	a.Start, c.Minutes = 525, 10
	apply(t, s, 1, Change{a, "put"}, Change{b, "put"}, Change{c, "put"}, Change{d, "put"})
	h := week(t, s, monday).Habits[0]
	if h.Done != 1 || h.Total != 2 || h.Best != 1 || h.Streak != 0 || h.Days[78].Status != "partial" || h.Days[79].Status != "pending" {
		t.Fatal(h)
	}
	c.Minutes = 30
	apply(t, s, 2, Change{c, "put"})
	if h := week(t, s, monday).Habits[0]; h.Streak != 2 {
		t.Fatal(h)
	}
	r.Cron, r.Day, r.Minimum = "0 9 * * *", "2026-12-30", 10
	undo := apply(t, s, 3, Change{r, "revise"})
	v = week(t, s, monday)
	if len(v.Blocks) != 8 || v.Habits[0].Days[78].Minimum != 30 || v.Habits[0].Days[79].Minimum != 10 {
		t.Fatal(v)
	}
	apply(t, s, 4, undo...)
	if v = week(t, s, monday); len(v.Blocks) != 9 || v.Rules[0].Cron != habit().Cron {
		t.Fatal(v.Blocks)
	}
}

func TestMovedAcrossWeeksAndStopped(t *testing.T) {
	s := open(t)
	r := habit()
	apply(t, s, 0, Change{r, "put"})
	v := week(t, s, monday)
	b := v.Blocks[0]
	b.Day = "2027-01-09"
	a := v.Blocks[1]
	a.Skipped = true
	apply(t, s, 1, Change{b, "put"}, Change{a, "put"})
	r.Cron = "0 7,19 * * MON-FRI"
	apply(t, s, 2, Change{r, "revise"})
	if len(week(t, s, monday).Blocks) != 8 || len(week(t, s, "2027-01-04").Blocks) != 11 {
		t.Fatal("a moved or skipped occurrence was recreated")
	}
	apply(t, s, 3, Change{r, "stop"})
	if v = week(t, s, "2027-01-04"); len(v.Blocks) != 1 || v.Blocks[0] != b || len(v.Rules) != 0 {
		t.Fatal(v)
	}
}

func TestInvalidBatchesAndStaleWrites(t *testing.T) {
	s := open(t)
	r := habit()
	b := Block{ID: "one", Title: "Walk", Day: monday, Start: 1435, Minutes: 5, Color: "rest"}
	for _, bad := range []string{"2 10 * * *", "0,55 23 * * *", "* * * * *", "0 10 * * 9", "@daily", "TZ=UTC 0 1 * * *"} {
		r.Cron = bad
		if _, err := s.Apply(t.Context(), 0, []Change{{b, "put"}, {r, "put"}}); err == nil {
			t.Fatal(bad)
		}
	}
	for _, bad := range []Block{{Day: "2026-02-29", Minutes: 5}, {Day: monday, Minutes: 4}, {Day: monday, Minutes: 10, Start: 1435}, {Day: monday, Minutes: 5, TaskID: 77}} {
		bad.ID, bad.Color, bad.Title = "bad", "work", "Bad"
		if _, err := s.Apply(t.Context(), 0, []Change{{bad, "put"}}); err == nil {
			t.Fatal(bad)
		}
	}
	if v := week(t, s, monday); len(v.Blocks) != 0 || v.Revision != 0 {
		t.Fatal(v)
	}
	apply(t, s, 0, Change{b, "put"})
	if _, err := s.Apply(t.Context(), 0, []Change{{b, "remove"}}); !errors.Is(err, errChanged) {
		t.Fatal(err)
	}
}

func TestSessionsFollowBoardWithoutWritingToIt(t *testing.T) {
	s := open(t)
	ctx := t.Context()
	if _, err := s.db.Exec("INSERT INTO projects (id,title,importance,status,created_at,updated_at) VALUES (1,'P',3,'indefinite',0,0)"); err != nil {
		t.Fatal(err)
	}
	taskService := tasks.New(s.db, func(string, any) {})
	task, err := taskService.Create(ctx, tasks.Input{ProjectID: 1, Title: "Work", Importance: 3, Impedance: 2, ExpectedMinutes: 45, Status: tasks.Todo})
	if err != nil {
		t.Fatal(err)
	}
	a := Block{ID: "a", TaskID: task.ID, Day: monday, Start: 60, Minutes: 30}
	b := a
	b.ID, b.Day = "b", "2027-01-05"
	apply(t, s, 0, Change{a, "put"}, Change{b, "put"})
	if v := week(t, s, monday); len(v.Blocks) != 1 || len(v.Sessions) != 2 {
		t.Fatal(v)
	}
	list, err := taskService.List(ctx)
	if err != nil || len(list) != 1 || list[0].Status != tasks.Todo || list[0].RunningSince != nil {
		t.Fatal(list, err)
	}
	if err := taskService.Delete(ctx, task.ID); err != nil {
		t.Fatal(err)
	}
	if v := week(t, s, monday); len(v.Sessions) != 0 || v.Revision != 2 {
		t.Fatal(v)
	}
}

func TestOccurrenceFollowsItsRepeatAgain(t *testing.T) {
	s := open(t)
	apply(t, s, 0, Change{habit(), "put"})
	b := week(t, s, monday).Blocks[0]
	b.Start = 600
	apply(t, s, 1, Change{b, "put"})
	r := habit()
	r.Title, r.Cron = "Read a book", "0 10 * * *"
	// The occurrence was edited on its own before, and now becomes the example for the rest.
	undo := apply(t, s, 2, Change{r, "revise"}, Change{Block{ID: b.ID}, "remove"})
	v := week(t, s, monday)
	if len(v.Blocks) != 7 || v.Blocks[0].Title != "Read a book" || v.Blocks[0].Start != 600 {
		t.Fatal(v.Blocks)
	}
	// One that was never touched is no reason to refuse.
	if undo := apply(t, s, 3, Change{Block{ID: v.Blocks[1].ID}, "remove"}); len(undo) != 0 {
		t.Fatal(undo)
	}
	apply(t, s, 4, undo...)
	if v = week(t, s, monday); len(v.Blocks) != 10 || v.Blocks[0] != b {
		t.Fatal(v.Blocks)
	}
}

func TestScheduleAndWork(t *testing.T) {
	s := open(t)
	ctx := t.Context()
	if _, err := s.db.Exec("INSERT INTO projects (id,title,importance,status,created_at,updated_at) VALUES (1,'P',3,'indefinite',0,0)"); err != nil {
		t.Fatal(err)
	}
	board := tasks.New(s.db, func(string, any) {})
	in := tasks.Input{ProjectID: 1, Title: "Slides", Importance: 3, Impedance: 2, ExpectedMinutes: 45, Status: tasks.Todo}
	slot := Block{ID: "a", Day: monday, Start: 540, Minutes: 45, Title: "ignored", Color: "rest"}
	for _, bad := range []struct {
		revision int64
		minutes  int
	}{{7, 45}, {0, 44}} {
		b := slot
		b.Minutes = bad.minutes
		if _, err := Schedule(ctx, board, bad.revision, b, in); err == nil {
			t.Fatal("scheduled", bad)
		}
	}
	if list, err := board.List(ctx); err != nil || len(list) != 0 {
		t.Fatal("a task was left without its session", list, err)
	}
	task, err := Schedule(ctx, board, 0, slot, in)
	if err != nil {
		t.Fatal(err)
	}
	sessions, err := s.Sessions(ctx)
	if err != nil || len(sessions) != 1 || sessions[0] != (Session{task.ID, monday, 540, 45}) {
		t.Fatal(sessions, err)
	}

	at := func(day string) int64 {
		d, _ := date(day)
		return d.UnixMilli()
	}
	for _, since := range []int64{at("2026-12-20"), at("2026-12-29"), at("2027-01-09")} {
		if _, err := s.db.Exec("INSERT INTO work (task_id, since, until) VALUES (?, ?, ?)", task.ID, since, since+60_000); err != nil {
			t.Fatal(err)
		}
	}
	want := Stretch{task.ID, at("2026-12-29"), at("2026-12-29") + 60_000}
	if v := week(t, s, monday); len(v.Work) != 1 || v.Work[0] != want {
		t.Fatal(v.Work)
	}
	if err := board.Delete(ctx, task.ID); err != nil {
		t.Fatal(err)
	}
	if v := week(t, s, monday); len(v.Work) != 0 || len(v.Sessions) != 0 {
		t.Fatal(v)
	}
}
