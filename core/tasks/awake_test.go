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

	// A timer never ends up in the future, whatever is reported.
	must(f.Skip(t.Context(), 1000*time.Hour))
	f.shows(read(), 0, true)
	if err := f.Back(t.Context(), -time.Hour); err == nil {
		t.Error("a computer was awake for less than no time")
	}
}
