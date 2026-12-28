package tasks

import (
	"slices"
	"testing"
	"time"
)

// worked reads the log as minutes since the clock of the test started.
func (f *fixture) worked() [][2]int {
	f.Helper()
	rows, err := f.db.Query(`SELECT since, until FROM work ORDER BY id`)
	if err != nil {
		f.Fatal(err)
	}
	defer rows.Close()
	var all [][2]int
	for rows.Next() {
		var since, until int64
		if err := rows.Scan(&since, &until); err != nil {
			f.Fatal(err)
		}
		all = append(all, [2]int{int(since-1_800_000_000_000) / 60_000, int(until-1_800_000_000_000) / 60_000})
	}
	return all
}

func (f *fixture) expect(want ...[2]int) {
	f.Helper()
	if got := f.worked(); !slices.Equal(got, want) {
		f.Errorf("worked %v, want %v", got, want)
	}
}

func TestEveryStretchOfWorkIsRemembered(t *testing.T) {
	f, pass := timed(t)
	task := f.create(open(InProgress))
	pass(10 * time.Minute)
	f.must(f.RunTimer(t.Context(), task.ID, false))
	f.expect([2]int{0, 10})
	pass(10 * time.Minute)
	task = f.must(f.RunTimer(t.Context(), task.ID, true))
	pass(5 * time.Minute)
	f.update(task) // Saving something else is no break.
	f.expect([2]int{0, 10})

	f.must(f.SetTimer(t.Context(), task.ID, 40)) // A correction starts the timer over, but the work was real.
	pass(5 * time.Minute)
	f.must(f.Move(t.Context(), task.ID, Done, nil))
	f.expect([2]int{0, 10}, [2]int{20, 25}, [2]int{25, 30})
}

func TestMistakesAreNotWork(t *testing.T) {
	f, pass := timed(t)
	task := f.create(open(InProgress))
	pass(30 * time.Second)
	f.must(f.Move(t.Context(), task.ID, Todo, nil)) // Dropped in the wrong column.
	f.must(f.Move(t.Context(), task.ID, InProgress, nil))
	pass(3 * time.Hour)
	f.must(f.SetTimer(t.Context(), task.ID, 0)) // Forgotten, and reset.
	f.expect()
	actual := 45
	other := open(Done)
	other.ActualMinutes = &actual
	f.create(other) // Nobody knows when that was.
	f.expect()
}

func TestSleepIsABreak(t *testing.T) {
	f, pass := timed(t)
	f.create(open(InProgress))
	pass(20 * time.Minute)
	if err := f.Seen(t.Context()); err != nil {
		t.Fatal(err)
	}
	pass(8 * time.Hour)
	if err := f.Skip(t.Context(), 8*time.Hour); err != nil {
		t.Fatal(err)
	}
	f.expect([2]int{0, 20})
	if err := f.Seen(t.Context()); err != nil {
		t.Fatal(err)
	}

	// Off for two hours, and back on for one before anybody asks.
	pass(3 * time.Hour)
	if err := f.Back(t.Context(), time.Hour); err != nil {
		t.Fatal(err)
	}
	list, err := f.List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	f.shows(list[0], 80*time.Minute, true)
	f.must(f.Move(t.Context(), list[0].ID, Done, nil))
	f.expect([2]int{0, 20}, [2]int{620, 680})
}
