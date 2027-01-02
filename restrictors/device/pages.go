package device

import (
	"context"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	"questline/restrictors"
)

// hostOf returns the host of an address, or nothing if it isn't one on the web.
func hostOf(address string) string {
	u, err := url.Parse(strings.TrimPrefix(address, "view-source:"))
	if err != nil || u.Scheme != "https" && u.Scheme != "http" {
		return ""
	}
	return restrictors.Clean(u.Hostname())
}

// known remembers the rewards of places, so that nobody has to wait for a resolver. A new host is free until it
// answers, which is a moment later.
type known struct {
	sorter *restrictors.Sorter
	mu     sync.Mutex
	hosts  map[string]answer
}

type answer struct {
	reward string
	at     time.Time
}

// The sorter has a memory of its own, so this only has to last until the next look.
const askAgain = 10 * time.Second

// A page on this computer is read again after this long. One that was found stays what it is for longer.
const readAgain, readFoundAgain = 20 * time.Second, 5 * time.Minute

func newKnown() *known { return &known{sorter: restrictors.NewSorter(), hosts: map[string]answer{}} }

func (k *known) reward(host string) string {
	if host == "" {
		return ""
	}
	here := local(host)
	if !here {
		if reward := restrictors.Site(host); reward != "" {
			return reward
		}
	}
	k.mu.Lock()
	defer k.mu.Unlock()
	a := k.hosts[host]
	again := askAgain
	if here {
		again = readAgain
		if a.reward != "" {
			again = readFoundAgain
		}
	}
	if time.Since(a.at) > again {
		if len(k.hosts) > 2000 {
			clear(k.hosts)
		}
		k.hosts[host] = answer{a.reward, time.Now()}
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
			defer cancel()
			var reward string
			at := time.Now()
			if here {
				var err error
				if reward, err = readLocal(ctx, host); err != nil {
					// It may be starting or busy, so it isn't left alone for as long as usual.
					reward, at = a.reward, at.Add(3*time.Second-again)
				}
			} else {
				reward = k.sorter.Site(ctx, host)
			}
			k.mu.Lock()
			k.hosts[host] = answer{reward, at}
			k.mu.Unlock()
		}()
	}
	return a.reward
}

// shown is what one window of a browser shows.
type shown struct {
	// pages are the rewards of its pages.
	pages []string
	// playing is set if the tab in front plays something, and behind are the rewards of the others that do.
	playing bool
	behind  []string
}

// used returns what counts. Something that plays counts wherever its window is.
func (s shown) used(front bool) []string {
	used := slices.Clone(s.behind)
	if front || s.playing {
		used = append(used, s.pages...)
	}
	return used
}
