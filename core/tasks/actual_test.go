package tasks

import (
	"errors"
	"fmt"
	"testing"

	"questline/core/config"
)

// session gives a task time in the calendar.
func (f *fixture) session(task int64, day string, start, minutes int) {
	f.Helper()
	f.exec(`INSERT INTO time_blocks VALUES (?, ?, ?, ?, ?, '', '', '', 0, 0, '', '', '', 0, '', 0)`,
		fmt.Sprintf("%s-%d", day, start), day, start, minutes, task)
}

func (f *fixture) finish(id int64, until string) Task {
	f.Helper()
	task, err := f.Finish(f.Context(), id, until)
	if err != nil {
		f.Fatal(err)
	}
	return task
}

func (f *fixture) took(task Task, want int) {
	f.Helper()
	if *task.ActualMinutes != want || task.Coins != config.Coins(3, 3, want, 0) {
		f.Errorf("it took %d minutes and paid %d, want %d", *task.ActualMinutes, task.Coins, want)
	}
}

func TestTheCalendarTellsWhatATaskTook(t *testing.T) {
	f := setup(t)
	task, other := f.create(input()), f.create(input())
	f.session(task.ID, "2026-12-27", 600, 60)
	f.session(task.ID, "2026-12-29", 540, 30)
	f.session(task.ID, "2026-12-29", 660, 60) // Finished in the middle of this one.
	f.session(task.ID, "2026-12-29", 900, 45)
	f.session(task.ID, "2026-12-30", 540, 45)
	f.session(other.ID, "2026-12-29", 600, 20)
	task = f.finish(task.ID, "2026-12-29T11:25")
	f.took(task, 60+30+25)
	if len(f.awards) != 1 || f.awards[0].Coins != task.Coins {
		t.Errorf("the awards are %+v", f.awards)
	}

	// Changing something else about it keeps it that way.
	task.Title = "New"
	f.took(f.update(task), 115)
	if _, err := f.Finish(t.Context(), task.ID, "2026-12-30T11:25"); !errors.Is(err, ErrNotFound) {
		t.Errorf("finishing it twice gave %v", err)
	}

	// The user knows better.
	task.ActualMinutes, task.CountedUntil = minutes(50), nil
	f.took(f.update(task), 50)
	f.session(task.ID, "2026-12-26", 600, 60)
	if task = f.update(task); *task.ActualMinutes != 50 {
		t.Errorf("the calendar overruled the user: %d", *task.ActualMinutes)
	}

	// And changes their mind.
	until := "2026-12-29T11:25"
	task.CountedUntil = &until
	f.took(f.update(task), 175)
	f.wantBalance(config.Coins(3, 3, 175, 0), 0)
}

func TestWhatTheUserSaysWins(t *testing.T) {
	f := setup(t)
	task := f.create(input())
	if task.SpentMinutes != nil {
		t.Error("nobody said anything yet")
	}
	f.session(task.ID, "2026-12-29", 540, 30)
	task.SpentMinutes = minutes(80)
	task = f.update(task)
	f.move(task.ID, InProgress, nil)
	task = f.finish(task.ID, "2026-12-29T12:00")
	f.took(task, 80)
	if task.CountedUntil != nil || task.SpentMinutes != nil {
		t.Errorf("it is counted anyway: %+v", task.Input)
	}

	// Once work goes on, the old total isn't the total any more.
	f.move(task.ID, Todo, nil)
	task = f.finish(task.ID, "2026-12-29T12:00")
	f.took(task, 30)
	if task.ExpectedMinutes != 80 {
		t.Errorf("it forgot what it learned: %d", task.ExpectedMinutes)
	}
}

func TestFinishRefusals(t *testing.T) {
	f := setup(t)
	task := f.create(input())
	f.session(task.ID, "2026-12-30", 540, 30)
	for until, want := range map[string]error{"2026-12-29T12:00": ErrActual, "2026-12-30T09:00": ErrActual, "noon": ErrMoment, "": ErrMoment} {
		if _, err := f.Finish(t.Context(), task.ID, until); !errors.Is(err, want) {
			t.Errorf("finishing it at %q gave %v", until, err)
		}
	}
	if _, err := f.Move(t.Context(), task.ID, Done, nil); !errors.Is(err, ErrActual) {
		t.Errorf("done without a duration gave %v", err)
	}
	task.SpentMinutes = minutes(config.MaxTaskMinutes + 1)
	if _, err := f.Update(t.Context(), task.ID, task.Input); !errors.Is(err, ErrDurationTooBig) {
		t.Errorf("too long gave %v", err)
	}
	for i := range 9 {
		f.session(task.ID, fmt.Sprintf("2026-11-%02d", i+1), 0, 1440)
	}
	f.took(f.finish(task.ID, "2026-12-29T12:00"), config.MaxTaskMinutes)
	f.wantBalance(config.Coins(3, 3, config.MaxTaskMinutes, 0), 0)
}
