package restrictors

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"sync"
	"time"
)

// digest is how a site is written down in a list that is too long to read.
func digest(site string) string {
	sum := sha256.Sum256([]byte("questline " + site))
	return hex.EncodeToString(sum[:8])
}

const (
	// Both resolvers leave out some hosts by giving them no address. The second has only the dangerous ones, so what
	// only the first leaves out is what matters here.
	sorting, plain = "https://1.1.1.3/dns-query", "https://1.1.1.2/dns-query"

	// How long an answer counts, and how long to wait after there was none.
	sortedFor, unsortedFor = 24 * time.Hour, 10 * time.Second
	maxSorted              = 20_000
)

// Sorter finds the reward of any host, whether or not it is in a list.
type Sorter struct {
	// left asks a resolver whether it leaves out a host.
	left func(ctx context.Context, resolver, host string) (bool, error)
	now  func() time.Time

	mu    sync.Mutex
	known map[string]verdict
}

type verdict struct {
	reward string
	until  time.Time
}

func NewSorter() *Sorter {
	h := &http.Client{Timeout: 3 * time.Second}
	return &Sorter{now: time.Now, known: map[string]verdict{}, left: func(ctx context.Context, resolver, host string) (bool, error) {
		return leftOut(ctx, h, resolver, host)
	}}
}

// Site is like the function, and asks a resolver about what isn't in a list. Without an answer the host is free.
func (s *Sorter) Site(ctx context.Context, host string) string {
	host = Clean(host)
	if reward := Site(host); reward != "" || !public(host) {
		return reward
	}
	s.mu.Lock()
	v, ok := s.known[host]
	s.mu.Unlock()
	if ok && s.now().Before(v.until) {
		return v.reward
	}
	reward := ""
	out, err := s.left(ctx, sorting, host)
	if err == nil && out {
		if out, err = s.left(ctx, plain, host); err == nil && !out {
			reward = sorted
		}
	}
	v = verdict{reward, s.now().Add(sortedFor)}
	if err != nil {
		v.until = s.now().Add(unsortedFor)
	}
	s.mu.Lock()
	if len(s.known) >= maxSorted {
		clear(s.known)
	}
	s.known[host] = v
	s.mu.Unlock()
	return reward
}

// Sites asks about many hosts at once, and returns the rewards of those that need one.
func (s *Sorter) Sites(ctx context.Context, hosts []string) map[string]string {
	found := map[string]string{}
	var mu sync.Mutex
	var all sync.WaitGroup
	for _, host := range hosts {
		all.Go(func() {
			if reward := s.Site(ctx, host); reward != "" {
				mu.Lock()
				found[host] = reward
				mu.Unlock()
			}
		})
	}
	all.Wait()
	return found
}

// sorted is the reward whose sites the resolver knows.
var sorted = func() string {
	for _, r := range All {
		if r.Sorted {
			return r.Reward
		}
	}
	return ""
}()

// public tells whether anybody but this network can know a host.
func public(host string) bool {
	if _, err := netip.ParseAddr(strings.Trim(host, "[]")); err == nil || !strings.Contains(host, ".") {
		return false
	}
	switch host[strings.LastIndex(host, ".")+1:] {
	case "local", "localhost", "lan", "home", "internal", "arpa", "test", "invalid", "example", "onion":
		return false
	}
	return true
}

func leftOut(ctx context.Context, h *http.Client, resolver, host string) (bool, error) {
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, resolver+"?type=A&name="+url.QueryEscape(host), nil)
	if err != nil {
		return false, err
	}
	r.Header.Set("Accept", "application/dns-json")
	res, err := h.Do(r)
	if err != nil {
		return false, err
	}
	defer res.Body.Close()
	var body struct {
		Answer []struct {
			Data string `json:"data"`
		} `json:"Answer"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 64<<10)).Decode(&body); err != nil {
		return false, err
	}
	for _, a := range body.Answer {
		if a.Data == "0.0.0.0" {
			return true, nil
		}
	}
	return false, nil
}
