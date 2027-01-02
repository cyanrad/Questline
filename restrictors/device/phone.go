package device

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"questline/restrictors"
)

// Phone is what the services in build/android ask. They only know what is on the screen, and do what they are told.
type Phone struct {
	meter  *Meter
	sorter *restrictors.Sorter
	names  *Names

	mu      sync.Mutex
	servers []string
	tunnel  *os.File
}

func NewPhone(m *Meter) *Phone {
	p := &Phone{meter: m, sorter: restrictors.NewSorter()}
	p.names = &Names{meter: m, site: p.site, ask: askOne(func() []string {
		p.mu.Lock()
		defer p.mu.Unlock()
		return append(append([]string(nil), p.servers...), resolvers...)
	})}
	return p
}

// site waits only a moment for what isn't in a list, because nothing else on the screen can go on until then.
func (p *Phone) site(ctx context.Context, host string) string {
	ctx, cancel := context.WithTimeout(ctx, 1200*time.Millisecond)
	defer cancel()
	return p.sorter.Site(ctx, host)
}

// Middleware answers what the services ask. It never leaves the app.
func (p *Phone) Middleware(next http.Handler) http.Handler {
	ask := http.NewServeMux()
	ask.HandleFunc("/restrictors/look", p.look)
	ask.HandleFunc("/restrictors/open", p.open)
	ask.HandleFunc("/restrictors/close", func(http.ResponseWriter, *http.Request) { p.replace(nil) })
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/restrictors/") {
			ask.ServeHTTP(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// look gets every app on the screen, as "package host", and returns which of them have to go.
func (p *Phone) look(w http.ResponseWriter, r *http.Request) {
	var used, all []string
	for _, at := range r.URL.Query()["at"] {
		app, host, _ := strings.Cut(at, " ")
		reward := restrictors.App(app)
		if reward == "" && host != "" {
			reward = p.site(r.Context(), host)
		}
		all = append(all, reward)
		if reward != "" {
			used = append(used, reward)
		}
	}
	p.meter.Use(used...)
	closed := []int{}
	for i, reward := range all {
		if reward != "" && p.meter.Look(reward) == Closed {
			closed = append(closed, i)
		}
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(closed)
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
	go func() { _ = p.names.Tunnel(context.Background(), f) }()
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
