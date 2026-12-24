package tasks

import (
	"errors"
	"testing"
	"time"

	"questline/core/config"
)

// timed is a fixture with a clock that only moves when it is told to.
func timed(t *testing.T) (*fixture, func(time.Duration)) {
	f := setup(t)
	now := time.UnixMilli(1_800_000_000_000)
	f.now = func() time.Time { return now }
	return f, func(by time.Duration) { now = now.Add(by) }
}

func (f *fixture) must(task Task, err error) Task {
	f.Helper()
	if err != nil {
		f.Fatal(err)
	}
	return task
}

func (f *fixture) shows(task Task, want time.Duration, running bool) {
	f.Helper()
	if got := time.Duration(task.read(f.now().UnixMilli())) * time.Millisecond; got != want || (task.RunningSince != nil) != running {
		f.Errorf("the timer shows %v (running: %v), want %v (running: %v)", got, task.RunningSince != nil, want, running)
	}
}

func open(status Status) Input {
	return Input{ProjectID: 1, Title: "T", Importance: 3, Impedance: 3, Status: status, ExpectedMinutes: 60}
}

func TestTimerFollowsTheTask(t *testing.T) {
	f, pass := timed(t)
	task := f.create(open(Todo))
	f.shows(task, 0, false)
	pass(time.Hour)
	task = f.must(f.Move(t.Context(), task.ID, InProgress, nil))
	f.shows(task, 0, true)
	pass(10 * time.Minute)
	f.shows(task, 10*time.Minute, true)

	// Putting it aside holds the time, and picking it up goes on from there.
	task = f.must(f.Move(t.Context(), task.ID, Blocked, nil))
	pass(5 * time.Hour)
	f.shows(task, 10*time.Minute, false)
	task = f.must(f.Move(t.Context(), task.ID, InProgress, nil))
	pass(2*time.Minute + 40*time.Second)
	f.shows(task, 12*time.Minute+40*time.Second, true)

	task = f.must(f.Move(t.Context(), task.ID, Done, nil))
	if *task.ActualMinutes != 13 || task.Coins != config.Coins(3, 3, 13, 0) {
		t.Errorf("it took %d minutes and paid %d", *task.ActualMinutes, task.Coins)
	}
	f.shows(task, 13*time.Minute, false)

	// Reopened, it carries on from what it really took.
	task = f.must(f.Move(t.Context(), task.ID, InProgress, nil))
	pass(7 * time.Minute)
	if task = f.must(f.Move(t.Context(), task.ID, Done, nil)); *task.ActualMinutes != 20 {
		t.Errorf("after more work it took %d minutes", *task.ActualMinutes)
	}
}

func TestTimerStartsWithTheFormToo(t *testing.T) {
	f, pass := timed(t)
	task := f.create(open(InProgress))
	pass(4 * time.Minute)
	f.shows(task, 4*time.Minute, true)
	// Editing anything else leaves it running.
	task.Title = "New name"
	task = f.update(task)
	pass(time.Minute)
	f.shows(task, 5*time.Minute, true)
	// Done in the form comes with a duration, which wins over the timer.
	actual := 45
	task.Status, task.ActualMinutes = Done, &actual
	if task = f.update(task); *task.ActualMinutes != 45 {
		t.Errorf("it took %d minutes", *task.ActualMinutes)
	}
	f.shows(task, 45*time.Minute, false)
}

func TestPausingEditingAndResetting(t *testing.T) {
	f, pass := timed(t)
	task := f.create(open(InProgress))
	pass(3 * time.Minute)
	task = f.must(f.RunTimer(t.Context(), task.ID, false))
	pass(time.Hour)
	f.shows(task, 3*time.Minute, false)
	task = f.update(task) // Saving the form doesn't start a paused timer.
	f.shows(task, 3*time.Minute, false)
	task = f.must(f.SetTimer(t.Context(), task.ID, 30))
	f.shows(task, 30*time.Minute, false)
	task = f.must(f.RunTimer(t.Context(), task.ID, true))
	pass(time.Minute)
	task = f.must(f.RunTimer(t.Context(), task.ID, true)) // Starting it twice changes nothing.
	f.shows(task, 31*time.Minute, true)
	task = f.must(f.SetTimer(t.Context(), task.ID, 0))
	pass(20 * time.Second)
	f.shows(task, 20*time.Second, true)
	f.wantBalance(0, 0)
}

func TestTimerRefusals(t *testing.T) {
	f, pass := timed(t)
	task := f.create(open(InProgress))
	pass(29 * time.Second)
	if _, err := f.Move(t.Context(), task.ID, Done, nil); !errors.Is(err, ErrActual) {
		t.Errorf("finishing with half a minute gave %v", err)
	}
	pass(8 * 24 * time.Hour)
	if _, err := f.Move(t.Context(), task.ID, Done, nil); !errors.Is(err, ErrDurationTooBig) {
		t.Errorf("finishing with 8 days gave %v", err)
	}
	for _, minutes := range []int{-1, config.MaxTaskMinutes + 1} {
		if _, err := f.SetTimer(t.Context(), task.ID, minutes); !errors.Is(err, ErrDurationTooBig) {
			t.Errorf("setting it to %d gave %v", minutes, err)
		}
	}
	idle := f.create(open(Todo))
	if _, err := f.RunTimer(t.Context(), idle.ID, true); !errors.Is(err, ErrNotInProgress) {
		t.Errorf("starting the timer of an idle task gave %v", err)
	}
	f.move(idle.ID, Done, &[]int{5}[0])
	if _, err := f.SetTimer(t.Context(), idle.ID, 9); !errors.Is(err, ErrTimerDone) {
		t.Errorf("editing the timer of a finished task gave %v", err)
	}
	if err := f.Delete(t.Context(), task.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := f.RunTimer(t.Context(), task.ID, false); !errors.Is(err, ErrNotFound) {
		t.Errorf("a deleted task's timer gave %v", err)
	}
	if _, err := f.db.Exec(`UPDATE tasks SET timer_since = 1`); err == nil {
		t.Error("raw SQL could run the timer of a finished task")
	}
}

func TestTimerRunsWhileTheAppIsClosed(t *testing.T) {
	f, pass := timed(t)
	task := f.create(open(InProgress))
	clock := f.now
	f.db.Close()
	pass(90 * time.Minute)
	f.open()
	f.now = clock
	list, err := f.List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	f.shows(list[0], 90*time.Minute, true)
	// A clock that is set back takes nothing away.
	pass(-3 * time.Hour)
	f.shows(f.must(f.RunTimer(t.Context(), task.ID, false)), 0, false)
}
