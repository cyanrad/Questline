// Package device is what a computer or a phone does about the restrictors: it measures what is in use, and keeps
// closed what has no time left.
package device

import (
	"context"
	"encoding/json"
	"os"
	"slices"
	"sync"
	"time"

	"questline/restrictors"
)

const (
	// Two looks that are further apart than this are not one stretch of use. The device slept in between.
	apart = 2500 * time.Millisecond
	// How long the last answer of the server is good enough to close something.
	fresh = 3 * time.Second
	// How often to talk to the server while something restricted is around, and otherwise.
	busyEvery, idleEvery = time.Second, 5 * time.Second
	// Without a look for this long nobody uses the device, and the server hears nothing more.
	asleep = 10 * time.Second
	// How often to try again when nobody uses the device, but the server doesn't know everything yet.
	untoldEvery = time.Minute
	// How long the server may take.
	answerTime = 2500 * time.Millisecond
	// How often to write down what was used while it is being used.
	saveEvery = 5 * time.Second
	// Clocks that are closer than this are the same.
	drift = 1500 * time.Millisecond
)

// State says what to do about something restricted.
type State int

const (
	Open State = iota
	// Asking means that there is no time left as far as this device knows, but that it may have been bought a moment
	// ago. The server was asked, and the next look knows.
	Asking
	Closed
)

// Send tells the server what was used, and returns what it allows.
type Send func(ctx context.Context, used []restrictors.Span) (restrictors.Policy, error)

// Meter measures on this device, so that neither a slow network nor none at all takes or gives away any time. What
// it measured is kept until the server has it.
type Meter struct {
	send Send
	file string
	now  func() time.Time
	wake chan struct{}

	mu sync.Mutex
	kept
	// looked is when Use was called last, in this clock and in that of the server.
	looked   time.Time
	lookedAt int64
	// heard is when the server answered last. Since then it may have failed to.
	heard   time.Time
	failing bool
	// wanted is when something restricted was last around.
	wanted time.Time
	saved  time.Time
}

// kept is what survives a restart.
type kept struct {
	Allowances []restrictors.Allowance `json:"allowances"`
	// EmergencyUntil comes from the server, and OwnUntil from this device while there was no server.
	EmergencyUntil int64 `json:"emergencyUntil"`
	OwnUntil       int64 `json:"ownUntil"`
	// Ahead is how far the clock of the server is ahead of this one.
	Ahead int64              `json:"ahead"`
	Used  []restrictors.Span `json:"used"`
}

func NewMeter(file string, send Send) *Meter {
	m := &Meter{send: send, file: file, now: time.Now, wake: make(chan struct{}, 1)}
	if raw, err := os.ReadFile(file); err == nil {
		if json.Unmarshal(raw, &m.kept) != nil {
			m.kept = kept{}
		}
	}
	return m
}

// server is the time by the clock of the server.
func (m *Meter) server() int64 { return m.now().UnixMilli() + m.Ahead }

func (m *Meter) left(reward string) int64 {
	var left int64
	for _, a := range m.Allowances {
		if a.Reward == reward {
			left = a.LeftMS
		}
	}
	for _, u := range m.Used {
		if u.Reward == reward {
			left -= u.To - u.From
		}
	}
	return left
}

func (m *Meter) emergency() bool { return max(m.EmergencyUntil, m.OwnUntil) > m.server() }

func (m *Meter) open(reward string) bool { return m.emergency() || m.left(reward) > 0 }

// Policy is what this device goes by, whether or not there is a server.
func (m *Meter) Policy() restrictors.Policy {
	m.mu.Lock()
	defer m.mu.Unlock()
	p := restrictors.Policy{Now: m.server(), EmergencyUntil: max(m.EmergencyUntil, m.OwnUntil), Allowances: []restrictors.Allowance{}}
	for _, a := range m.Allowances {
		a.LeftMS = max(0, m.left(a.Reward))
		p.Allowances = append(p.Allowances, a)
	}
	return p
}

// Emergency opens everything on this device for a while, for when the server can't do it for all of them. One that
// goes on doesn't get longer.
func (m *Meter) Emergency() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !m.emergency() {
		m.OwnUntil = m.server() + restrictors.Emergency
		m.save()
	}
}

// Use says what is in use at this moment. It has to be called all the time, also with nothing.
func (m *Meter) Use(rewards ...string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	now, at := m.now(), m.server()
	onward := now.Sub(m.looked) <= apart && at >= m.lookedAt
	if now.Sub(m.looked) > asleep {
		// Whatever went wrong before may be over by now.
		m.failing = false
		m.poke()
	}
	if len(rewards) > 0 {
		m.wanted = now
	}
	for i, reward := range rewards {
		// An emergency is free, and what is closed isn't used.
		if slices.Contains(rewards[:i], reward) || m.emergency() || m.left(reward) <= 0 {
			continue
		}
		last := slices.IndexFunc(m.Used, func(u restrictors.Span) bool { return u.Reward == reward && u.To == m.lookedAt })
		if onward && last >= 0 {
			m.Used[last].To = at
		} else {
			m.Used = append(m.Used, restrictors.Span{Reward: reward, From: at, To: at})
		}
	}
	m.looked, m.lookedAt = now, at
	if len(rewards) > 0 && now.Sub(m.saved) > saveEvery {
		m.save()
	}
}

// Span counts a stretch of time that is only known to be use now that it is over.
func (m *Meter) Span(reward string, from, to time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.wanted = m.now()
	if m.emergency() || m.left(reward) <= 0 {
		return
	}
	a, b := from.UnixMilli()+m.Ahead, to.UnixMilli()+m.Ahead
	for i, u := range m.Used {
		if u.Reward != reward || u.To < a || u.From > a {
			continue
		}
		// It goes on from what is known already.
		m.Used[i].To = max(u.To, b)
		return
	}
	if a < b {
		m.Used = append(m.Used, restrictors.Span{Reward: reward, From: a, To: b})
	}
}

// Look says what to do about something that needs a reward and is there now.
func (m *Meter) Look(reward string) State {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.now()
	m.wanted = now
	if m.open(reward) {
		return Open
	}
	if m.failing || now.Sub(m.heard) <= fresh {
		return Closed
	}
	m.poke()
	return Asking
}

// Open tells whether there is time left, without anything being there.
func (m *Meter) Open(reward string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.open(reward)
}

// Refresh asks the server again if it was a while ago, for something that happens out of sight.
func (m *Meter) Refresh() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if now := m.now(); !m.failing && now.Sub(m.looked) <= asleep && now.Sub(m.heard) > fresh {
		m.poke()
	}
}

// Idle tells whether nothing restricted was around for a while.
func (m *Meter) Idle(d time.Duration) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.now().Sub(m.wanted) > d
}

// Online tells whether the server answers.
func (m *Meter) Online() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return !m.failing && !m.heard.IsZero()
}

func (m *Meter) poke() {
	select {
	case m.wake <- struct{}{}:
	default:
	}
}

// Run keeps talking to the server until the context ends.
func (m *Meter) Run(ctx context.Context) {
	for ctx.Err() == nil {
		m.sync(ctx)
		m.mu.Lock()
		now := m.now()
		wait := idleEvery
		switch {
		case now.Sub(m.looked) > asleep && len(m.Used) == 0:
			wait = 0
		case now.Sub(m.looked) > asleep:
			wait = untoldEvery
		case now.Sub(m.wanted) < idleEvery:
			wait = busyEvery
		}
		m.mu.Unlock()
		var over <-chan time.Time
		if wait > 0 {
			over = time.After(wait)
		}
		select {
		case <-ctx.Done():
		case <-m.wake:
		case <-over:
		}
	}
}

// sync is never called twice at once.
func (m *Meter) sync(ctx context.Context) {
	m.mu.Lock()
	told := slices.Clone(m.Used)
	m.mu.Unlock()
	asked := m.now()
	ctx, cancel := context.WithTimeout(ctx, answerTime)
	p, err := m.send(ctx, slices.DeleteFunc(slices.Clone(told), func(u restrictors.Span) bool { return u.From >= u.To }))
	cancel()
	answered := m.now()
	m.mu.Lock()
	defer m.mu.Unlock()
	if err != nil || p.Now == 0 {
		m.failing = true
		return
	}
	m.failing, m.heard = false, answered
	// Meanwhile more may have been used, which is still to be told. A stretch that goes on begins where it was told.
	var rest []restrictors.Span
	for i, u := range m.Used {
		if i < len(told) {
			u.From = told[i].To
		}
		if u.From < u.To || u.To == m.lookedAt && m.now().Sub(m.looked) <= apart {
			rest = append(rest, u)
		}
	}
	m.Used = rest
	m.Allowances = p.Allowances
	m.EmergencyUntil = p.EmergencyUntil
	middle := asked.UnixMilli() + answered.Sub(asked).Milliseconds()/2
	if ahead := p.Now - middle; (time.Duration(max(ahead-m.Ahead, m.Ahead-ahead)) * time.Millisecond) > drift {
		// What goes on now starts anew, by the right clock.
		if m.OwnUntil > 0 {
			m.OwnUntil += ahead - m.Ahead
		}
		m.Ahead, m.lookedAt, m.looked = ahead, 0, time.Time{}
	}
	m.save()
}

// save writes down what has to survive. Without a disk it still works until the next restart.
func (m *Meter) save() {
	m.saved = m.now()
	raw, err := json.Marshal(m.kept)
	if err != nil {
		return
	}
	if old, err := os.ReadFile(m.file); err == nil && string(old) == string(raw) {
		return
	}
	if os.WriteFile(m.file+".new", raw, 0o600) == nil {
		_ = os.Rename(m.file+".new", m.file)
	}
}
