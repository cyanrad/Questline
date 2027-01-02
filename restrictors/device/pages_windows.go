package device

import (
	"context"
	"slices"
	"strings"
	"sync"
	"syscall"
	"time"

	"questline/restrictors"
)

const (
	// How often to read a window again whose title stays the same, in front and behind others.
	readEvery, readBehindEvery = 2 * time.Second, 5 * time.Second
	// A window that was looked at longer ago than this shows nothing any more.
	stale = 3 * time.Second
	// How often to ask a window to close its page, and how often that may fail until the whole window goes.
	askEvery, maxAsks = 700 * time.Millisecond, 4
)

// pages watches every browser on the screen. Which browsers there are doesn't matter: it goes by how their windows
// are made, so another one, a renamed one or an app that is a browser inside is seen just the same.
type pages struct {
	meter *Meter
	known *known

	mu      sync.Mutex
	sees    bool
	windows map[uintptr]*view
}

type view struct {
	shown
	title  string
	hosts  []string
	strip  *object
	read   time.Time
	looked time.Time
	front  bool
	// asks are how often it was asked to close what it shows now.
	asks  int
	asked time.Time
}

func newPages(m *Meter) *pages {
	return &pages{meter: m, known: newKnown(), windows: map[uintptr]*view{}}
}

// used are the rewards of everything that counts at this moment.
func (p *pages) used() []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	var all []string
	for _, v := range p.windows {
		if time.Since(v.looked) < stale {
			all = append(all, v.used(v.front)...)
		}
	}
	return all
}

func (p *pages) seeing() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.sees
}

// watch looks at the windows until the context ends. It has a thread of its own, because a browser that hangs keeps
// it waiting.
func (p *pages) watch(ctx context.Context) error {
	s, err := openScreen()
	if err != nil {
		return err
	}
	p.mu.Lock()
	p.sees = true
	p.mu.Unlock()
	tick := time.NewTicker(lookEvery)
	defer tick.Stop()
	for n := 0; ; n++ {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-tick.C:
		}
		front, _, _ := frontWindow.Call()
		if front == 0 || program(processOf(front)) == "lockapp.exe" {
			continue // The computer is locked, or between two windows.
		}
		all := []uintptr{front}
		if n%4 == 0 {
			all = browserWindows()
		}
		for _, hwnd := range all {
			if isBrowser(hwnd) {
				p.look(s, hwnd, hwnd == front)
			}
		}
		p.forget(front)
	}
}

// forget drops windows that are gone, and remembers which one is in front.
func (p *pages) forget(front uintptr) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for hwnd, v := range p.windows {
		v.front = hwnd == front
		if there, _, _ := windowVisible.Call(hwnd); there == 0 {
			v.strip.release()
			delete(p.windows, hwnd)
		}
	}
}

func (p *pages) look(s *screen, hwnd uintptr, front bool) {
	p.mu.Lock()
	v := p.windows[hwnd]
	if v == nil {
		v = &view{}
		p.windows[hwnd] = v
	}
	p.mu.Unlock()
	every := readBehindEvery
	if front {
		every = readEvery
	}
	title := textOf(windowTitle, hwnd)
	if v.title != title || time.Since(v.read) > every {
		f := s.frame(hwnd)
		v.strip.release()
		v.strip = f.strip
		var hosts []string
		for _, page := range f.pages {
			if host := placeOf(page); host != "" {
				hosts = append(hosts, host)
			}
		}
		// A browser that is busy shows nothing for a moment, which doesn't mean that its page is gone.
		if len(f.pages) > 0 || v.title != title {
			v.hosts = hosts
		}
		v.title, v.read = title, time.Now()
	}
	var now shown
	for _, host := range v.hosts {
		if reward := p.known.reward(host); reward != "" && !slices.Contains(now.pages, reward) {
			now.pages = append(now.pages, reward)
		}
	}
	if len(v.hosts) == 0 {
		if reward := restrictors.Page(title); reward != "" && v.strip != nil {
			now.pages = append(now.pages, reward)
		}
	}
	for _, t := range s.tabsIn(v.strip) {
		if restrictors.Plays(t.name) {
			if t.selected {
				now.playing = true
			} else if reward := restrictors.Page(t.name); reward != "" {
				now.behind = append(now.behind, reward)
				if p.meter.Look(reward) == Closed {
					t.choose() // Then it is the one that gets closed.
					v.read = time.Time{}
				}
			}
		}
		t.item.release()
	}
	p.mu.Lock()
	v.shown, v.looked, v.front = now, time.Now(), front
	p.mu.Unlock()
	if !slices.ContainsFunc(now.pages, func(reward string) bool { return p.meter.Look(reward) == Closed }) {
		v.asks = 0
		return
	}
	if time.Since(v.asked) < askEvery {
		return
	}
	v.asked = time.Now()
	v.read = time.Time{}
	if v.asks++; v.asks > maxAsks {
		putAway(hwnd)
		return
	}
	// The command behind "Close tab" in the menu of every browser that is made of Chromium. It only takes the tab in
	// front, and also works while a page fills the screen.
	const command, closeTab = 0x111, 34015
	postMessage.Call(hwnd, command, closeTab, 0)
}

// Windows only has room for so many callbacks, so there is one of each. Only watch gets here, one at a time.
var (
	found       []uintptr
	findBrowser = syscall.NewCallback(func(hwnd, _ uintptr) uintptr {
		if there, _, _ := windowVisible.Call(hwnd); there != 0 && isBrowser(hwnd) {
			found = append(found, hwnd)
		}
		return 1
	})
	inside     bool
	findInside = syscall.NewCallback(func(child, _ uintptr) uintptr {
		inside = strings.HasPrefix(textOf(windowClass, child), "Chrome_WidgetWin_")
		if inside {
			return 0
		}
		return 1
	})
)

func browserWindows() []uintptr {
	found = nil
	allWindows.Call(findBrowser, 0)
	return found
}

// isBrowser goes by the kind of a window, or of a part of it.
func isBrowser(hwnd uintptr) bool {
	class := textOf(windowClass, hwnd)
	if strings.HasPrefix(class, "Chrome_WidgetWin_") || class == "MozillaWindowClass" {
		return true
	}
	inside = false
	windowsIn.Call(hwnd, findInside, 0)
	return inside
}
