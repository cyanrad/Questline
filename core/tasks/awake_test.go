package tasks

import (
	"testing"
	"time"
)

func TestTimersSkipSleep(t *testing.T) {
	f, pass := timed(t)
	read := func() Task {
		t.Helper()
		list, err := f.List(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return list[0]
	}
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	f.create(open(InProgress))
	pass(5 * time.Second)
	f.shows(read(), 5*time.Second, true)

	// The computer slept for nine hours while the app was open.
	pass(9 * time.Hour)
	must(f.Skip(t.Context(), 9*time.Hour))
	f.shows(read(), 5*time.Second, true)
	must(f.Seen(t.Context()))

	// The app was closed for three hours, and the computer was started an hour ago.
	pass(3 * time.Hour)
	must(f.Back(t.Context(), time.Hour))
	f.shows(read(), time.Hour+5*time.Second, true)

	// The app was closed for an hour on a computer that kept running. That still counts.
	pass(time.Hour)
	must(f.Back(t.Context(), 40*time.Hour))
	f.shows(read(), 2*time.Hour+5*time.Second, true)

	if err := f.Back(t.Context(), -time.Hour); err == nil {
		t.Error("a computer was awake for less than no time")
	}
}

// What was started on a phone while the computer was away was started for real, and keeps its time.
func TestTimersFromElsewhereKeepTheirTime(t *testing.T) {
	f, pass := timed(t)
	desk, phone := f.create(open(InProgress)), f.create(open(Todo))
	if err := f.Seen(t.Context()); err != nil {
		t.Fatal(err)
	}
	pass(4 * time.Hour)
	f.must(f.Move(t.Context(), phone.ID, InProgress, nil))
	pass(time.Hour)
	shows := func(first, second time.Duration) {
		t.Helper()
		list, err := f.List(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		for _, task := range list {
			f.shows(task, map[int64]time.Duration{desk.ID: first, phone.ID: second}[task.ID], true)
		}
	}
	shows(5*time.Hour, time.Hour)
	if err := f.Back(t.Context(), time.Minute); err != nil {
		t.Fatal(err)
	}
	shows(time.Minute, time.Hour)

	// The same goes for a computer that slept with the app open.
	pass(3 * time.Hour)
	if err := f.Skip(t.Context(), 3*time.Hour); err != nil {
		t.Fatal(err)
	}
	shows(time.Minute, time.Hour)
	if err := f.Skip(t.Context(), 1000*time.Hour); err != nil {
		t.Fatal(err)
	}
	shows(time.Minute, time.Hour)
}
