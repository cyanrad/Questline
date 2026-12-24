package tasks

import (
	"testing"
	"time"
)

func TestAsleep(t *testing.T) {
	const hour, minute = 3_600_000, 60_000
	for name, c := range map[string]struct {
		from, to Beat
		watching bool
		want     time.Duration
	}{
		"awake":                       {Beat{0, 0, 0}, Beat{5000, 5000, 0}, true, 0},
		"slept, and knows it":         {Beat{0, 0, 0}, Beat{8 * hour, 8 * hour, 8*hour - 2000}, true, 8*time.Hour - 2*time.Second},
		"slept without knowing it":    {Beat{0, 0, 0}, Beat{8 * hour, 8 * hour, 0}, true, 8*time.Hour - BeatEvery},
		"a busy moment":               {Beat{0, 0, 0}, Beat{20_000, 20_000, 0}, true, 0},
		"the clock was set":           {Beat{0, 0, 0}, Beat{3 * hour, 5000, 0}, true, 0},
		"the clock was set back":      {Beat{3 * hour, 0, 0}, Beat{0, 5000, 0}, true, 0},
		"app closed, computer on":     {Beat{0, hour, 0}, Beat{2 * hour, 3 * hour, 0}, false, 0},
		"app closed, computer asleep": {Beat{0, hour, 0}, Beat{2 * hour, 3 * hour, hour}, false, time.Hour},
		"turned off overnight":        {Beat{0, 5 * hour, hour}, Beat{10 * hour, 30 * minute, 0}, false, 9*time.Hour + 30*time.Minute},
		"off, then on for longer":     {Beat{0, hour, 0}, Beat{20 * hour, 12 * hour, 0}, false, 8 * time.Hour},
	} {
		if got := asleep(c.from, c.to, c.watching); got != c.want {
			t.Errorf("%s: %v, want %v", name, got, c.want)
		}
	}
}

func TestTimersSkipSleep(t *testing.T) {
	f, pass := timed(t)
	beat := func(slept time.Duration) {
		t.Helper()
		at := f.now().UnixMilli()
		if err := f.Beat(t.Context(), Beat{At: at, Uptime: at - 1_700_000_000_000, Slept: slept.Milliseconds()}); err != nil {
			t.Fatal(err)
		}
	}
	read := func() Task {
		t.Helper()
		list, err := f.List(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return list[0]
	}
	beat(0)
	f.create(open(InProgress))
	pass(5 * time.Second)
	beat(0)
	f.shows(read(), 5*time.Second, true)
	pass(9 * time.Hour)
	beat(9 * time.Hour)
	f.shows(read(), 5*time.Second, true)

	// The app is closed, the computer sleeps for an hour of the next three, and the app is opened again.
	clock := f.now
	f.db.Close()
	pass(3 * time.Hour)
	f.open()
	f.now = clock
	beat(10 * time.Hour)
	f.shows(read(), 2*time.Hour+5*time.Second, true)
	// A paused timer has nothing to skip.
	f.must(f.RunTimer(t.Context(), read().ID, false))
	pass(time.Hour)
	beat(11 * time.Hour)
	f.shows(read(), 2*time.Hour+5*time.Second, false)
}
