package device

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"questline/restrictors"
)

// A page that is being watched or read asks its site for something at least this often. In between it is in use as
// well, but after the last time nobody can know, so that doesn't count.
const betweenAsks = 90 * time.Second

// Phone is what the service in build/android asks. That only knows which apps are in front, and does what it is told.
// Sites are measured and closed in the tunnel, so it doesn't matter which browser or app shows them.
type Phone struct {
	meter  *Meter
	sorter *restrictors.Sorter
	names  *Names
	relay  *relay

	mu      sync.Mutex
	servers []string
	tunnel  *os.File
	// looked is when somebody last looked at the screen, and since when they do without a break.
	looked, since time.Time
	asked         map[string]time.Time
}

func NewPhone(m *Meter) (*Phone, error) {
	p := &Phone{meter: m, sorter: restrictors.NewSorter(), asked: map[string]time.Time{}}
	ask := askOne(p.resolvers)
	resolver := &net.Resolver{PreferGo: true, Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
		var c net.Conn
		var err error
		for _, server := range p.resolvers() {
			if c, err = (&net.Dialer{Timeout: 2 * time.Second}).DialContext(ctx, network, net.JoinHostPort(server, "53")); err == nil {
				break
			}
		}
		return c, err
	}}
	dialer := &net.Dialer{Timeout: 10 * time.Second, Resolver: resolver}
	var err error
	p.relay, err = newRelay(m.Open, p.traffic, func(ctx context.Context, address string) (net.Conn, error) {
		return dialer.DialContext(ctx, "tcp", address)
	})
	if err != nil {
		return nil, err
	}
	p.names = &Names{meter: m, site: p.site, stand: p.relay.stand, ask: ask}
	return p, nil
}

func (p *Phone) resolvers() []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append(append([]string(nil), p.servers...), resolvers...)
}

// site waits only a moment for what isn't in a list, because whoever looks it up can't go on until then.
func (p *Phone) site(ctx context.Context, host string) string {
	if reward := restrictors.Stream(host); reward != "" {
		return reward
	}
	ctx, cancel := context.WithTimeout(ctx, 1200*time.Millisecond)
	defer cancel()
	return p.sorter.Site(ctx, host)
}

// traffic hears that a site was asked for something. Only what happens in front of somebody counts.
func (p *Phone) traffic(reward string) {
	now := p.meter.now()
	p.mu.Lock()
	last := p.asked[reward]
	watched := now.Sub(p.looked) <= apart
	if watched {
		p.asked[reward] = now
	}
	goesOn := watched && !last.Before(p.since) && now.Sub(last) <= betweenAsks
	p.mu.Unlock()
	if goesOn {
		p.meter.Span(reward, last, now)
	}
}

// Middleware answers what the service asks, and the page when there is no server. It never leaves the app.
func (p *Phone) Middleware(next http.Handler) http.Handler {
	ask := http.NewServeMux()
	ask.HandleFunc("/restrictors/apart", func(w http.ResponseWriter, _ *http.Request) { say(w, restrictors.Apart()) })
	ask.HandleFunc("/restrictors/look", p.look)
	ask.HandleFunc("/restrictors/open", p.open)
	ask.HandleFunc("/restrictors/close", func(http.ResponseWriter, *http.Request) { p.replace(nil) })
	ask.HandleFunc("/restrictors/policy", func(w http.ResponseWriter, _ *http.Request) { say(w, p.meter.Policy()) })
	ask.HandleFunc("/restrictors/emergency", func(w http.ResponseWriter, _ *http.Request) {
		p.meter.Emergency()
		say(w, p.meter.Policy())
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/restrictors/") {
			ask.ServeHTTP(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func say(w http.ResponseWriter, what any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(what)
}

// look gets every app that somebody has in front of them, and returns those that have to go. It is called all the
// time while the phone is in use, and only then.
func (p *Phone) look(w http.ResponseWriter, r *http.Request) {
	now := p.meter.now()
	p.mu.Lock()
	if now.Sub(p.looked) > apart {
		p.since = now
	}
	p.looked = now
	p.mu.Unlock()
	apps := r.URL.Query()["at"]
	var used []string
	for _, app := range apps {
		if reward := restrictors.App(app); reward != "" {
			used = append(used, reward)
		}
	}
	p.meter.Use(used...)
	closed := []string{}
	for _, app := range apps {
		if reward := restrictors.App(app); reward != "" && p.meter.Look(reward) == Closed {
			closed = append(closed, app)
		}
	}
	p.relay.cut(func(reward string) bool { return p.meter.Look(reward) == Closed })
	say(w, closed)
}

// open takes over the tunnel that Android made, and the servers of the network that the phone is in.
func (p *Phone) open(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	p.mu.Lock()
	p.servers = q["dns"]
	p.mu.Unlock()
	if !q.Has("fd") {
		return // Only the network changed.
	}
	fd, err := strconv.ParseUint(q.Get("fd"), 10, 31)
	if err != nil {
		http.Error(w, "this is no tunnel", http.StatusBadRequest)
		return
	}
	f := os.NewFile(uintptr(fd), "tunnel")
	p.replace(f)
	go func() { _ = tunnel(context.Background(), f, p.names, p.relay) }()
}

func (p *Phone) replace(f *os.File) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.tunnel != nil {
		p.tunnel.Close()
	}
	p.tunnel = f
}

// resolvers are asked when the network has none that answers.
var resolvers = []string{"1.1.1.1", "8.8.8.8"}
