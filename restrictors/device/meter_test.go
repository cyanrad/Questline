package device

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"questline/restrictors"
)

// world is a server with one reward, and a clock.
type world struct {
	*testing.T
	now     time.Time
	ahead   time.Duration
	bought  int64
	until   int64
	used    map[int64]bool // Every 50 ms that were used.
	offline bool
	asked   int
	file    string
}

const step = 50

func newWorld(t *testing.T) *world {
	return &world{T: t, now: time.UnixMilli(1_800_000_000_000), used: map[int64]bool{}, file: filepath.Join(t.TempDir(), "r.json")}
}

func (w *world) meter() *Meter {
	m := NewMeter(w.file, w.send)
	m.now = func() time.Time { return w.now }
	return m
}

func (w *world) left() int64 { return max(0, w.bought-int64(len(w.used))*step) }

func (w *world) send(_ context.Context, used []restrictors.Span) (restrictors.Policy, error) {
	w.asked++
	if w.offline {
		return restrictors.Policy{}, errors.New("offline")
	}
	for _, u := range used {
		for at := u.From / step; at < u.To/step; at++ {
			w.used[at] = true
		}
	}
	return restrictors.Policy{Now: w.now.Add(w.ahead).UnixMilli(), EmergencyUntil: w.until, Allowances: []restrictors.Allowance{{Reward: "a", RewardID: 1, LeftMS: w.left()}}}, nil
}

// watch lets time pass with something in use on some devices, and has them talk to the server every second.
func (w *world) watch(d time.Duration, ms ...*Meter) {
	for i := range int(d / (250 * time.Millisecond)) {
		w.now = w.now.Add(250 * time.Millisecond)
		for _, m := range ms {
			m.Use("a")
			if i%4 == 3 {
				m.sync(w.Context())
			}
		}
	}
}

func (w *world) want(what string, got, want time.Duration) {
	w.Helper()
	if d := got - want; d < -500*time.Millisecond || d > 500*time.Millisecond {
		w.Errorf("%s: %v, want %v", what, got, want)
	}
}

func (w *world) spent() time.Duration { return time.Duration(len(w.used)) * step * time.Millisecond }

func start(w *world, minutes int) *Meter {
	w.bought = int64(minutes) * 60_000
	m := w.meter()
	m.Use()
	m.sync(w.Context())
	return m
}

func TestOnlyUseCounts(t *testing.T) {
	w := newWorld(t)
	m := start(w, 10)
	w.watch(time.Minute, m)
	for range 400 { // Something else is in front.
		w.now = w.now.Add(250 * time.Millisecond)
		m.Use()
	}
	w.watch(time.Minute, m)
	w.want("spent", w.spent(), 2*time.Minute)
}

// It used to close after five seconds without a server, whatever was paid for, and nobody counted that time.
func TestPaidTimeStaysOpenOffline(t *testing.T) {
	w := newWorld(t)
	m := start(w, 10)
	w.offline = true
	w.watch(4*time.Minute, m)
	if m.Look("a") != Open {
		t.Fatal("it closed although time was left")
	}
	if w.spent() != 0 {
		t.Fatal("the server can't know yet")
	}
	// A restart loses a few seconds at most.
	m = w.meter()
	w.watch(time.Minute, m)
	w.offline = false
	m.sync(t.Context())
	if d := w.spent() - 5*time.Minute; d > 0 || d < -saveEvery-time.Second {
		t.Errorf("spent %v, want 5m", w.spent())
	}
	// What ran out is closed, with and without a server.
	w.offline = true
	w.watch(6*time.Minute, m)
	if m.Look("a") != Closed {
		t.Error("it is open without any time")
	}
}

func TestEndsInTime(t *testing.T) {
	w := newWorld(t)
	m := start(w, 1)
	w.watch(59*time.Second, m)
	if m.Look("a") != Open {
		t.Error("it closed early")
	}
	w.watch(2*time.Second, m)
	if m.Look("a") != Closed || w.left() != 0 {
		t.Errorf("it is still open with %d ms left", w.left())
	}
}

func TestTwoDevicesAtOnceCountOnce(t *testing.T) {
	w := newWorld(t)
	a := start(w, 10)
	b := start(w, 10)
	w.watch(time.Minute, a, b)
	w.want("spent", w.spent(), time.Minute)
}

// A phone that was asleep has an old answer. It used to close at once, whatever was bought in the meantime.
func TestWakingUpAsksFirst(t *testing.T) {
	w := newWorld(t)
	m := start(w, 0)
	if m.Look("a") != Closed {
		t.Fatal("open without any time")
	}
	w.now = w.now.Add(time.Hour)
	w.bought = 600_000
	m.Use("a")
	if s := m.Look("a"); s != Asking {
		t.Fatalf("it went by an answer from an hour ago: %v", s)
	}
	select {
	case <-m.wake:
	default:
		t.Error("nobody asked the server")
	}
	m.sync(t.Context())
	if m.Look("a") != Open {
		t.Error("closed although time was bought")
	}
	// The hour asleep isn't use, even if the same thing was open before and after.
	w.watch(time.Minute, m)
	w.now = w.now.Add(time.Hour)
	w.watch(time.Minute, m)
	w.want("spent", w.spent(), 2*time.Minute)
	// Nobody there to ask means closed.
	w.bought, w.offline = 0, true
	w.now = w.now.Add(time.Hour)
	m.Allowances = nil
	m.Use("a")
	m.sync(t.Context())
	if m.Look("a") != Closed {
		t.Error("it stays open as long as the server is away")
	}
}

func TestAnswersThatGetLostCostNothing(t *testing.T) {
	w := newWorld(t)
	m := start(w, 10)
	lossy := m.send
	lose := false
	m.send = func(ctx context.Context, used []restrictors.Span) (restrictors.Policy, error) {
		p, err := lossy(ctx, used)
		if lose = !lose; lose {
			return restrictors.Policy{}, errors.New("too late")
		}
		return p, err
	}
	w.watch(2*time.Minute, m)
	w.want("spent", w.spent(), 2*time.Minute)
}

func TestEmergencyIsFree(t *testing.T) {
	w := newWorld(t)
	m := start(w, 0)
	w.until = w.now.Add(10 * time.Minute).UnixMilli()
	m.sync(t.Context())
	w.watch(5*time.Minute, m)
	if m.Look("a") != Open || w.spent() != 0 {
		t.Errorf("spent %v in an emergency", w.spent())
	}
	w.now = w.now.Add(6 * time.Minute)
	m.sync(t.Context())
	if m.Look("a") != Closed {
		t.Error("the emergency doesn't end")
	}
}

func TestEmergencyWithoutServer(t *testing.T) {
	w := newWorld(t)
	m := start(w, 1)
	w.offline = true
	w.watch(90*time.Second, m)
	if m.Look("a") != Closed {
		t.Fatal("it is open without any time")
	}
	m.Emergency()
	until := m.Policy().EmergencyUntil
	w.watch(time.Minute, m)
	m.Emergency()
	if p := m.Policy(); m.Look("a") != Open || until != w.now.Add(9*time.Minute).UnixMilli() || p.EmergencyUntil != until || p.Allowances[0].LeftMS != 0 {
		t.Errorf("the device goes by %+v", p)
	}
	// It survives a restart, and a server that knows nothing about it. None of it was used.
	w.offline = false
	m = w.meter()
	w.watch(time.Minute, m)
	if m.Look("a") != Open {
		t.Error("the server ended it")
	}
	w.want("spent", w.spent(), time.Minute)
	w.now = w.now.Add(9 * time.Minute)
	m.Use()
	m.sync(t.Context())
	if m.Look("a") != Closed {
		t.Error("the emergency doesn't end")
	}
}

func TestWrongClocks(t *testing.T) {
	for _, ahead := range []time.Duration{3 * time.Hour, -3 * time.Hour} {
		w := newWorld(t)
		w.ahead = ahead
		m := start(w, 10)
		w.watch(time.Minute, m)
		w.want("spent", w.spent(), time.Minute)
		if at := w.now.Add(ahead).UnixMilli(); !w.used[at/step-10] {
			t.Errorf("with %v between the clocks the time was used at another time", ahead)
		}
	}
}

func TestRunSleepsWithTheDevice(t *testing.T) {
	w := newWorld(t)
	done := make(chan struct{}, 10)
	m := NewMeter(w.file, func(context.Context, []restrictors.Span) (restrictors.Policy, error) {
		done <- struct{}{}
		return restrictors.Policy{Now: time.Now().UnixMilli()}, nil
	})
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go m.Run(ctx)
	<-done
	select {
	case <-done:
		t.Error("it talks to the server although nobody uses the device")
	case <-time.After(1500 * time.Millisecond):
	}
	m.Use("a")
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Error("it didn't wake up")
	}
}
