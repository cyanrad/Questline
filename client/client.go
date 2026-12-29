// Package client connects the app on the desktop to the server. It keeps no data and knows nothing about the
// game: what the screen asks for is passed on to the server, and what the server announces is passed on to the
// screen.
package client

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"
)

const (
	// version is that of the server's API that this client speaks.
	version = 1

	markHeader   = "X-Questline"
	clientHeader = "X-Questline-Client"
	phoneHeader  = "X-Questline-Phone"

	// The server says something at least every 20 seconds. When it doesn't, the connection is dead.
	pulse   = 25 * time.Second
	silence = 50 * time.Second
	// How long a call may take. The longest carry pictures.
	patience = 90 * time.Second
	// How long to wait before the next try. It grows with every failure.
	firstWait, longestWait = time.Second, 20 * time.Second

	// Event is announced whenever the connection changes.
	Event = "connection"
)

type Status string

const (
	// None means that there is no address yet.
	None       Status = "none"
	Connecting Status = "connecting"
	Online     Status = "online"
	Offline    Status = "offline"
	// Login means that Cloudflare wants to know who this is.
	Login Status = "login"
	// Refused means that trying again won't help.
	Refused Status = "refused"
)

// State is the connection as the user sees it.
type State struct {
	// Server is the address in use, out of all the Servers in the list.
	Server  string   `json:"server"`
	Servers []string `json:"servers"`
	Status  Status   `json:"status"`
	Message string   `json:"message"`
	// LoggedIn tells whether there is a login that could be ended.
	LoggedIn bool `json:"loggedIn"`
	// Version is that of this app, which a build that isn't a release doesn't have.
	Version string `json:"version"`
	// Update is a newer version of this app that only has to be installed, if there is one.
	Update string `json:"update"`
}

var (
	errLogin   = errors.New("log in first")
	errOffline = errors.New("the server can't be reached")
	errNone    = errors.New("there is no server yet")
)

// refusal is a problem that stays until somebody does something about it.
type refusal struct{ reason string }

func (r refusal) Error() string { return r.reason }

// Tokens keeps the proof of a login, by the host that it is for.
type Tokens interface {
	Token(host string) string
	SetToken(host, token string) error
}

// Client holds the connection.
type Client struct {
	config *Config
	tokens Tokens
	emit   func(name string, data any)
	http   *http.Client
	id     string
	// updates is nil in an app that has none.
	updates *Updates

	mu     sync.Mutex
	server *url.URL
	token  string
	state  State
	// again ends the connection there is, so that it is made anew.
	again context.CancelFunc
	// change wakes up whoever waits before the next try.
	change chan struct{}
	awake  awake
	// look is how often a preferred address is tried while another is in use.
	look time.Duration
	// heard is when the server last said something, by the clock on the wall. Any other stands still while a
	// phone sleeps.
	heard time.Time
}

// New reads which server to use. Nothing is sent before Run. Without an uptime this is a phone: it sleeps all
// day long, which says nothing about whether somebody works.
func New(config *Config, tokens Tokens, uptime func() (total, slept time.Duration), emit func(name string, data any)) *Client {
	c := &Client{
		config: config, tokens: tokens, emit: emit, id: rand.Text(), change: make(chan struct{}, 1), awake: awake{uptime: uptime}, look: lookAgain,
		// A redirect is never followed blindly, because the login goes along with every request.
		http: &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}
	c.state = State{Servers: slices.Clone(config.Servers), Status: None, Version: Version}
	if len(config.Servers) > 0 {
		if list, err := addresses(config.Servers[0]); err == nil {
			c.use(list[0])
			c.state.Server, c.state.Status, c.state.LoggedIn = c.server.String(), Connecting, c.token != ""
		}
	}
	return c
}

// use needs the lock, except in New.
func (c *Client) use(server *url.URL) {
	if c.server == nil || c.server.String() != server.String() {
		c.server = server
	}
	c.token = ""
	if private(server) {
		c.token = c.tokens.Token(server.Host)
	}
}

func (c *Client) State() State {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.state
}

func (c *Client) set(status Status, message string) {
	c.mu.Lock()
	before := c.state
	c.state.Status, c.state.Message, c.state.LoggedIn = status, message, c.token != ""
	c.state.Server, c.state.Servers = "", slices.Clone(c.config.Servers)
	if c.server != nil {
		c.state.Server = c.server.String()
	}
	after := c.state
	c.mu.Unlock()
	if after.Server != before.Server || after.Status != before.Status || after.Message != before.Message || after.LoggedIn != before.LoggedIn || !slices.Equal(after.Servers, before.Servers) {
		c.emit(Event, after)
	}
}

// restart makes the connection anew, right away.
func (c *Client) restart() {
	c.mu.Lock()
	if c.again != nil {
		c.again()
	}
	c.mu.Unlock()
	select {
	case c.change <- struct{}{}:
	default:
	}
}

func (c *Client) phone() bool { return c.awake.uptime == nil }

// Wake checks on the connection after the app was out of sight. It may have been frozen in the meantime, and
// finding out that nobody is there any more would take a while.
func (c *Client) Wake() {
	c.mu.Lock()
	stale := c.state.Status != Online || time.Since(c.heard.Round(0)) > pulse
	c.mu.Unlock()
	if stale {
		c.restart()
	}
}

// Moved makes the connection anew because this device is in another network, where another address may be better.
func (c *Client) Moved() { c.restart() }

// Run keeps the connection until the context ends.
func (c *Client) Run(ctx context.Context) {
	if !c.phone() {
		go c.watchSleep(ctx)
	}
	wait, asked := firstWait, true
	for ctx.Err() == nil {
		c.mu.Lock()
		entries := slices.Clone(c.config.Servers)
		once, cancel := context.WithCancel(ctx)
		c.again = cancel
		c.mu.Unlock()
		// While it is gone, or waits for somebody, the screen says so instead of flickering with every try.
		if s := c.State().Status; len(entries) > 0 && s != Offline && (asked || s != Login && s != Refused) {
			c.set(Connecting, "")
		}
		server, above, err := c.pick(once, entries)
		c.mu.Lock()
		if server != nil && once.Err() == nil {
			c.use(server)
		}
		c.mu.Unlock()
		if err == nil {
			err = c.listen(once, server, func() {
				wait = firstWait
				if len(above) > 0 {
					go c.prefer(once, above)
				}
			})
		}
		restarted := once.Err() != nil
		cancel()
		if ctx.Err() != nil {
			return
		}
		asked = restarted
		if restarted {
			wait = firstWait
			continue
		}
		var no refusal
		pause := wait
		switch {
		case errors.Is(err, errNone):
			c.set(None, "")
			pause = 0
		case errors.Is(err, errLogin):
			c.set(Login, "")
			pause = longestWait // Another address may turn out to need none.
		case errors.As(err, &no):
			c.set(Refused, no.reason)
			pause = longestWait // Whoever runs the server may be fixing it.
		default:
			c.set(Offline, errOffline.Error())
			wait = min(wait*2, longestWait)
		}
		c.sleep(ctx, pause)
	}
}

// sleep waits for some time, or without one until something changes.
func (c *Client) sleep(ctx context.Context, pause time.Duration) {
	var over <-chan time.Time
	if pause > 0 {
		timer := time.NewTimer(pause)
		defer timer.Stop()
		over = timer.C
	}
	select {
	case <-ctx.Done():
	case <-c.change:
	case <-over:
	}
}

// request prepares one for a server, with everything that the server or Cloudflare want to see.
func (c *Client) request(ctx context.Context, server *url.URL, method, path string, body io.Reader) (*http.Request, error) {
	r, err := http.NewRequestWithContext(ctx, method, server.String()+path, body)
	if err != nil {
		return nil, err
	}
	r.Header.Set(markHeader, "1")
	r.Header.Set(clientHeader, c.id)
	if c.phone() {
		r.Header.Set(phoneHeader, "1")
	}
	c.mu.Lock()
	token := ""
	current := c.server != nil && c.server.Host == server.Host
	if current && private(server) {
		token = c.token
	}
	c.mu.Unlock()
	if !current && private(server) {
		token = c.tokens.Token(server.Host) // Each address has its own login.
	}
	if token != "" {
		r.Header.Set("Cf-Access-Token", token)
		r.AddCookie(&http.Cookie{Name: "CF_Authorization", Value: token})
	}
	return r, nil
}

// refused reads why a server didn't do what it was asked for. It is nil if it did.
func refused(res *http.Response) error {
	switch {
	case res.StatusCode < 300:
		return nil
	case res.StatusCode < 400:
		to, err := res.Location()
		if err == nil && (strings.HasSuffix(to.Hostname(), ".cloudflareaccess.com") || strings.HasPrefix(to.Path, "/cdn-cgi/access/")) {
			return errLogin
		}
		return refusal{"this address leads somewhere else"}
	}
	var body struct {
		Error string `json:"error"`
	}
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	ours := json.Unmarshal(raw, &body) == nil && body.Error != ""
	switch {
	case res.StatusCode == http.StatusUnauthorized, res.StatusCode == http.StatusForbidden && !ours && res.Header.Get("Cf-Ray") != "":
		return errLogin
	case ours:
		return refusal{body.Error}
	case res.StatusCode >= 500:
		return errOffline // A proxy answers, but nobody is behind it.
	}
	return refusal{"there is no Questline server at this address"}
}

// hello makes sure that a Questline server is there, and one that this client understands.
func (c *Client) hello(ctx context.Context, server *url.URL) error {
	ctx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()
	r, err := c.request(ctx, server, http.MethodGet, "/api/hello", nil)
	if err != nil {
		return err
	}
	res, err := c.http.Do(r)
	if err != nil {
		return fmt.Errorf("%w: %w", errOffline, err)
	}
	defer res.Body.Close()
	if err := refused(res); err != nil {
		return err
	}
	var body struct {
		App     string `json:"app"`
		Version int    `json:"version"`
	}
	if json.NewDecoder(io.LimitReader(res.Body, 4096)).Decode(&body) != nil || body.App != "questline" {
		return refusal{"there is no Questline server at this address"}
	}
	switch {
	case body.Version > version:
		return refusal{"the server is newer than this app. Update the app"}
	case body.Version < version:
		return refusal{"the server is older than this app. Update the server"}
	}
	return nil
}

// listen passes on what the server announces until the connection ends, which is always an error.
func (c *Client) listen(ctx context.Context, server *url.URL, connected func()) error {
	if err := c.hello(ctx, server); err != nil {
		return err
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	r, err := c.request(ctx, server, http.MethodGet, "/api/events", nil)
	if err != nil {
		return err
	}
	quiet := time.AfterFunc(silence, cancel)
	defer quiet.Stop()
	res, err := c.http.Do(r)
	if err != nil {
		return fmt.Errorf("%w: %w", errOffline, err)
	}
	defer res.Body.Close()
	if err := refused(res); err != nil {
		return err
	}
	lines := bufio.NewReaderSize(res.Body, 64<<10)
	name, first := "", true
	for {
		line, err := lines.ReadString('\n')
		if err != nil {
			return fmt.Errorf("%w: %w", errOffline, err)
		}
		quiet.Reset(silence)
		c.mu.Lock()
		c.heard = time.Now().Round(0)
		c.mu.Unlock()
		if first {
			// From here on nothing is missed, so whoever reads everything again now has it all.
			first = false
			connected()
			c.set(Online, "")
			if !c.phone() {
				go c.report(ctx)
			}
		}
		line = strings.TrimRight(line, "\r\n")
		if n, ok := strings.CutPrefix(line, "event: "); ok {
			name = n
		} else if data, ok := strings.CutPrefix(line, "data: "); ok && name != "" {
			c.emit(name, json.RawMessage(data))
			name = ""
		}
	}
}

// Call asks the server to do something.
func (c *Client) Call(ctx context.Context, method string, args ...any) error {
	return c.call(ctx, nil, method, args...)
}

func (c *Client) call(ctx context.Context, result any, method string, args ...any) error {
	body, err := json.Marshal(map[string]any{"method": method, "args": args})
	if err != nil {
		return err
	}
	c.mu.Lock()
	server := c.server
	c.mu.Unlock()
	if server == nil {
		return errNone
	}
	r, err := c.request(ctx, server, http.MethodPost, "/api/call", bytes.NewReader(body))
	if err != nil {
		return err
	}
	r.Header.Set("Content-Type", "application/json")
	res, err := c.http.Do(r)
	if err != nil {
		return fmt.Errorf("%w: %w", errOffline, err)
	}
	defer res.Body.Close()
	if err := refused(res); err != nil || result == nil {
		return err
	}
	return json.NewDecoder(res.Body).Decode(result)
}

// passed are the headers that matter to the server, and to the screen.
var (
	passedOn   = []string{"Content-Type", "Range", "If-None-Match", "If-Modified-Since"}
	passedBack = []string{"Content-Type", "Content-Length", "Content-Range", "Cache-Control", "Content-Security-Policy", "X-Content-Type-Options", "Etag", "Last-Modified"}
)

// Middleware passes on what is meant for the server. Everything else is part of the app itself.
func (c *Client) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/call" && !strings.HasPrefix(r.URL.Path, "/art/") && !strings.HasPrefix(r.URL.Path, "/attached/") {
			next.ServeHTTP(w, r)
			return
		}
		c.pass(w, r)
	})
}

func (c *Client) pass(w http.ResponseWriter, r *http.Request) {
	fail := func(status int, err error) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
	}
	c.mu.Lock()
	server := c.server
	c.mu.Unlock()
	if server == nil {
		fail(http.StatusBadGateway, errNone)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), patience)
	defer cancel()
	to, err := c.request(ctx, server, r.Method, r.URL.EscapedPath(), r.Body)
	if err != nil {
		fail(http.StatusBadGateway, err)
		return
	}
	to.ContentLength = r.ContentLength
	for _, name := range passedOn {
		if v := r.Header.Get(name); v != "" {
			to.Header.Set(name, v)
		}
	}
	res, err := c.http.Do(to)
	if err != nil {
		fail(http.StatusBadGateway, errOffline)
		return
	}
	defer res.Body.Close()
	// Cloudflare stands in the way of every request once a login has run out.
	if res.StatusCode >= 300 && res.StatusCode < 400 && res.StatusCode != http.StatusNotModified || res.StatusCode == http.StatusUnauthorized {
		err := refused(res)
		if errors.Is(err, errLogin) {
			c.restart()
		}
		fail(http.StatusUnauthorized, err)
		return
	}
	for _, name := range passedBack {
		if v := res.Header.Get(name); v != "" {
			w.Header().Set(name, v)
		}
	}
	w.WriteHeader(res.StatusCode)
	_, _ = io.Copy(w, res.Body) // The page went away, or the server did. Either way there is nobody to tell.
}
