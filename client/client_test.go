package client

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os/exec"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

type tokens struct {
	mu   sync.Mutex
	kept map[string]string
}

func (k *tokens) Token(host string) string {
	k.mu.Lock()
	defer k.mu.Unlock()
	return k.kept[host]
}

func (k *tokens) SetToken(host, token string) error {
	k.mu.Lock()
	defer k.mu.Unlock()
	k.kept[host] = token
	return nil
}

// far is a pretend server. With a token set, it is behind a pretend Cloudflare that lets nobody through without it.
type far struct {
	*httptest.Server
	mu      sync.Mutex
	token   string
	version int
	down    bool
	calls   []string
	events  chan string
	seen    http.Header
}

func newFar(t *testing.T) *far {
	f := &far{version: version, events: make(chan string, 9)}
	f.Server = httptest.NewServer(http.HandlerFunc(f.serve))
	t.Cleanup(func() { f.CloseClientConnections(); f.Close() })
	return f
}

func (f *far) serve(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	token, v, down := f.token, f.version, f.down
	f.seen = r.Header.Clone()
	f.mu.Unlock()
	if down {
		w.WriteHeader(http.StatusBadGateway)
		return
	}
	if token != "" && r.Header.Get("Cf-Access-Token") != token {
		http.Redirect(w, r, "https://team.cloudflareaccess.com/cdn-cgi/access/login/x", http.StatusFound)
		return
	}
	switch strings.TrimPrefix(r.URL.Path, "/questline") {
	case "/api/hello":
		fmt.Fprintf(w, `{"app":"questline","version":%d}`, v)
	case "/api/events":
		fmt.Fprint(w, ": hello\n\n")
		w.(http.Flusher).Flush()
		for {
			select {
			case e := <-f.events:
				if e == "cut" {
					return
				}
				fmt.Fprint(w, e)
				w.(http.Flusher).Flush()
			case <-r.Context().Done():
				return
			}
		}
	case "/api/call":
		raw, _ := io.ReadAll(r.Body)
		f.mu.Lock()
		f.calls = append(f.calls, string(raw))
		f.mu.Unlock()
		if strings.Contains(string(raw), "Refuse") {
			w.WriteHeader(422)
			fmt.Fprint(w, `{"error":"no"}`)
			return
		}
		fmt.Fprint(w, `{"result":7}`)
	case "/art/a.webp":
		w.Header().Set("Content-Type", "image/webp")
		w.Header().Set("Set-Cookie", "x=y")
		fmt.Fprint(w, "picture")
	default:
		http.NotFound(w, r)
	}
}

type fixture struct {
	*testing.T
	*Client
	keys   *tokens
	config *Config
	heard  chan string
}

func setup(t *testing.T, server string) *fixture {
	config, err := ReadConfig(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if server != "" {
		config.Servers = []string{server}
	}
	f := &fixture{T: t, keys: &tokens{kept: map[string]string{}}, config: config, heard: make(chan string, 200)}
	f.Client = New(config, f.keys, func() (time.Duration, time.Duration) { return time.Hour, time.Minute }, func(name string, data any) {
		raw, _ := json.Marshal(data)
		f.heard <- name + " " + string(raw)
	})
	return f
}

func (f *fixture) run() {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { f.Client.Run(ctx); close(done) }()
	f.Cleanup(func() { cancel(); <-done })
}

func (f *fixture) until(what string, done func() bool) {
	f.Helper()
	for range 600 {
		if done() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	f.Fatalf("waited in vain for %s, and it is %+v", what, f.State())
}

func (f *fixture) reach(s Status) {
	f.Helper()
	f.until(string(s), func() bool { return f.State().Status == s })
}

func TestPassingOn(t *testing.T) {
	server := newFar(t)
	f := setup(t, server.URL+"/questline")
	f.run()
	f.reach(Online)
	server.events <- "event: balances\ndata: {\"coins\":3}\n\n"
	for got := ""; !strings.HasPrefix(got, "balances"); {
		if got = <-f.heard; strings.HasPrefix(got, "balances") && got != `balances {"coins":3}` {
			t.Errorf("heard %s", got)
		}
	}
	screen := httptest.NewServer(f.Middleware(http.NotFoundHandler()))
	defer screen.Close()
	get := func(method, path, body string) (int, string, http.Header) {
		r, _ := http.NewRequest(method, screen.URL+path, strings.NewReader(body))
		r.Header.Set("Cookie", "secret=1")
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		raw, _ := io.ReadAll(res.Body)
		return res.StatusCode, string(raw), res.Header
	}
	if status, body, _ := get("POST", "/api/call", `{"method":"A.B","args":[1]}`); status != 200 || body != `{"result":7}` {
		t.Errorf("a call gave %d %s", status, body)
	}
	if status, body, _ := get("POST", "/api/call", `{"method":"Refuse"}`); status != 422 || body != `{"error":"no"}` {
		t.Errorf("a refused call gave %d %s", status, body)
	}
	status, body, h := get("GET", "/art/a.webp", "")
	if status != 200 || body != "picture" || h.Get("Content-Type") != "image/webp" || h.Get("Set-Cookie") != "" {
		t.Errorf("a picture gave %d %s %v", status, body, h)
	}
	if server.seen.Get("Cookie") != "" || server.seen.Get(markHeader) == "" {
		t.Errorf("the server saw %v", server.seen)
	}
	// Only what is meant for the server gets there.
	if status, _, _ := get("GET", "/api/hello", ""); status != 404 {
		t.Errorf("the screen could ask for anything: %d", status)
	}
	// It tells once for how long the computer has been on.
	f.until("the report", func() bool {
		server.mu.Lock()
		defer server.mu.Unlock()
		return strings.Contains(strings.Join(server.calls, " "), `"args":[3540000],"method":"Computer.Back"`)
	})
}

func TestComingBack(t *testing.T) {
	server := newFar(t)
	f := setup(t, server.URL)
	f.run()
	f.reach(Online)
	server.events <- "cut"
	f.reach(Offline)
	f.reach(Online)
	back := 0
	for _, c := range server.calls {
		if strings.Contains(c, "Computer.Back") {
			back++
		}
	}
	if back != 1 {
		t.Errorf("it said %d times that it was started", back)
	}
}

func TestLoggingIn(t *testing.T) {
	server := newFar(t)
	server.token = "proof"
	f := setup(t, "")
	f.run()
	f.reach(None)
	browser := make(chan string, 1)
	c := NewConnection(f.Client, func(url string) error { browser <- url; return nil })
	if err := c.Add(t.Context(), server.URL+"/questline/"); err != nil {
		t.Fatal(err)
	}
	f.reach(Login)
	if again, err := ReadConfig(strings.TrimSuffix(f.config.path, "client.json")); err != nil || !slices.Equal(again.Servers, []string{server.URL + "/questline"}) {
		t.Errorf("it remembers %+v, %v", again, err)
	}

	ended := make(chan error, 1)
	go func() { ended <- c.Login(context.Background()) }()
	page, err := url.Parse(<-browser)
	if err != nil || !strings.HasPrefix(page.String(), server.URL+"/questline/login?") {
		t.Fatalf("the browser shows %v, %v", page, err)
	}
	receiver := "http://127.0.0.1:" + page.Query().Get("port") + "/"
	// Somebody else can't hand over a login of theirs.
	if res, err := http.PostForm(receiver, url.Values{"state": {"guess"}, "token": {"evil"}}); err != nil || res.StatusCode != 400 {
		t.Errorf("a stranger got %v, %v", res, err)
	}
	if res, err := http.PostForm(receiver, url.Values{"state": {page.Query().Get("state")}, "token": {"proof"}}); err != nil || res.StatusCode != 200 {
		t.Errorf("the page got %v, %v", res, err)
	}
	if err := <-ended; err != nil {
		t.Fatal(err)
	}
	f.reach(Online)
	host := strings.TrimPrefix(server.URL, "http://")
	if f.keys.Token(host) != "proof" || !f.State().LoggedIn {
		t.Errorf("it keeps %v", f.keys.kept)
	}

	// When Cloudflare has had enough of it, that shows with the next click.
	server.mu.Lock()
	server.token = "newer"
	server.mu.Unlock()
	w := httptest.NewRecorder()
	f.Middleware(nil).ServeHTTP(w, httptest.NewRequest("POST", "/api/call", strings.NewReader("{}")))
	if w.Code != 401 || !strings.Contains(w.Body.String(), "log in first") {
		t.Errorf("a call gave %d %s", w.Code, w.Body)
	}
	f.reach(Login)
	if err := c.Logout(); err != nil || f.keys.Token(host) != "" {
		t.Errorf("after logging out it keeps %v, %v", f.keys.kept, err)
	}
	f.until("the login to be gone", func() bool { return !f.State().LoggedIn })
}

// What proves who somebody is never travels where others can read it, nor to another server.
func TestTheLoginStaysPrivate(t *testing.T) {
	f := setup(t, "http://example.com")
	f.keys.kept["example.com"] = "proof"
	for address, want := range map[string]string{"http://example.com/q": "", "https://example.com/q": "proof", "https://example.org": "", "http://127.0.0.1:1": ""} {
		at, _ := url.Parse(address)
		f.mu.Lock()
		f.use(at)
		f.mu.Unlock()
		if r, err := f.request(t.Context(), at, "GET", "/api/hello", nil); err != nil || r.Header.Get("Cf-Access-Token") != want {
			t.Errorf("%s got %q", address, r.Header.Get("Cf-Access-Token"))
		}
	}
	safe, _ := url.Parse("https://example.com")
	f.mu.Lock()
	f.use(safe)
	f.mu.Unlock()
	other, _ := url.Parse("https://example.org")
	if r, _ := f.request(t.Context(), other, "GET", "/api/hello", nil); r.Header.Get("Cf-Access-Token") != "" {
		t.Error("another server got the login")
	}
	f.mu.Lock()
	open, _ := url.Parse("http://example.com")
	f.use(open)
	f.mu.Unlock()
	if err := NewConnection(f.Client, nil).Login(t.Context()); err == nil {
		t.Error("it logs in over an open connection")
	}
}

func TestWhatElseCanBeThere(t *testing.T) {
	newer := newFar(t)
	newer.version = version + 1
	blog := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { fmt.Fprint(w, "<h1>My blog</h1>") }))
	defer blog.Close()
	elsewhere := httptest.NewServer(http.RedirectHandler("https://example.com/", http.StatusFound))
	defer elsewhere.Close()
	f := setup(t, "")
	c := NewConnection(f.Client, nil)
	for address, want := range map[string]string{
		newer.URL: "newer", blog.URL: "no Questline server", elsewhere.URL: "somewhere else", "http://127.0.0.1:1": "can't be reached", "": "isn't an address", "ftp://x": "isn't an address", "a b": "isn't an address",
	} {
		if err := c.Add(t.Context(), address); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%q: %v, want something about %q", address, err, want)
		}
	}
	if len(f.config.Servers) != 0 {
		t.Errorf("it added %v", f.config.Servers)
	}
}

func TestTheNextAddressTakesOver(t *testing.T) {
	home, out := newFar(t), newFar(t)
	f := setup(t, "")
	f.look = 20 * time.Millisecond
	c := NewConnection(f.Client, nil)
	f.run()
	for _, server := range []*far{home, out} {
		if err := c.Add(t.Context(), server.URL); err != nil {
			t.Fatal(err)
		}
	}
	using := func(server *far) func() bool {
		return func() bool { s := f.State(); return s.Status == Online && s.Server == server.URL }
	}
	f.until("the first one", using(home))
	gone := func(down bool) {
		home.mu.Lock()
		home.down = down
		home.mu.Unlock()
	}
	gone(true)
	home.events <- "cut"
	f.until("the second one", using(out))
	gone(false)
	f.until("the first one again", using(home))

	if err := c.Raise(out.URL); err != nil {
		t.Fatal(err)
	}
	f.until("the one now preferred", using(out))
	if err := c.Remove(out.URL); err != nil {
		t.Fatal(err)
	}
	f.until("the one that is left", using(home))
	if err := c.Remove(home.URL); err != nil {
		t.Fatal(err)
	}
	f.reach(None)
	if s := f.State(); s.Server != "" || len(s.Servers) != 0 {
		t.Errorf("left with %+v", s)
	}
}

// An address that can't be reached now is kept, as long as there is another to get by with.
func TestAddingOneThatIsAway(t *testing.T) {
	server := newFar(t)
	f := setup(t, server.URL)
	if err := NewConnection(f.Client, nil).Add(t.Context(), "http://127.0.0.1:1/q/"); err != nil {
		t.Fatal(err)
	}
	if want := []string{server.URL, "http://127.0.0.1:1/q"}; !slices.Equal(f.config.Servers, want) {
		t.Errorf("got %v", f.config.Servers)
	}
}

// A phone gets its login from a link, even if the app was closed in the meantime.
func TestLoggingInByLink(t *testing.T) {
	server := newFar(t)
	server.token = "proof"
	f := setup(t, server.URL)
	f.awake.uptime = nil
	f.run()
	f.reach(Login)
	browser := make(chan string, 1)
	c := NewPhoneConnection(f.Client, func(url string) error { browser <- url; return nil }, "com.example")
	ended := make(chan error, 1)
	go func() { ended <- c.Login(context.Background()) }()
	page, err := url.Parse(<-browser)
	if err != nil || page.Query().Get("app") != "com.example" || page.Query().Has("port") {
		t.Fatalf("the browser shows %v, %v", page, err)
	}
	state := page.Query().Get("state")
	if err := c.Handover("guess", "evil"); err == nil {
		t.Error("a stranger handed over a login")
	}
	again := NewPhoneConnection(f.Client, nil, "com.example")
	if err := again.Handover(state, "proof"); err != nil {
		t.Fatal(err)
	}
	f.reach(Online)
	if err := again.Handover(state, "proof"); err == nil {
		t.Error("the same link worked twice")
	}
	f.mu.Lock()
	seen := f.awake.told
	f.mu.Unlock()
	server.mu.Lock()
	defer server.mu.Unlock()
	if seen || strings.Contains(strings.Join(server.calls, " "), "Computer.") || server.seen.Get(phoneHeader) == "" {
		t.Errorf("a phone passes for a computer: %v", server.calls)
	}
	select {
	case <-ended:
		t.Error("the other one heard of it")
	default:
	}
}

func TestPass(t *testing.T) {
	server := newFar(t)
	f := setup(t, server.URL)
	c := NewConnection(f.Client, nil)
	if got := c.Pass(t.Context(), `{"method":"A"}`); got != `{"result":7}` {
		t.Errorf("got %s", got)
	}
	if got := c.Pass(t.Context(), `{"method":"Refuse"}`); got != `{"error":"no"}` {
		t.Errorf("got %s", got)
	}
	server.Close()
	if got := c.Pass(t.Context(), `{}`); !strings.Contains(got, "can't be reached") {
		t.Errorf("got %s", got)
	}
	const text = `{"a":"é \"x\" 🐻‍❄️ \\u0041"}`
	var want, got map[string]string
	if json.Unmarshal([]byte(text), &want) != nil || json.Unmarshal([]byte(ascii([]byte(text))), &got) != nil || want["a"] != got["a"] {
		t.Errorf("%q became %q", want["a"], got["a"])
	}
	if strings.ContainsFunc(ascii([]byte(text)), func(r rune) bool { return r > 0x7f }) {
		t.Error("something is left")
	}
}

func TestWaking(t *testing.T) {
	server := newFar(t)
	f := setup(t, server.URL)
	f.run()
	f.reach(Online)
	drain := func() {
		for len(f.heard) > 0 {
			<-f.heard
		}
	}
	drain()
	f.Wake()
	time.Sleep(50 * time.Millisecond)
	if len(f.heard) != 0 {
		t.Errorf("a connection that is fine was made anew: %s", <-f.heard)
	}
	f.mu.Lock()
	f.Client.heard = time.Now().Add(-time.Hour)
	f.mu.Unlock()
	f.Wake()
	f.until("a new connection", func() bool { return len(f.heard) >= 2 && f.State().Status == Online })
}

func TestAddresses(t *testing.T) {
	list, err := addresses(" example.com/questline/ ")
	if err != nil || len(list) != 2 || list[0].String() != "https://example.com/questline" || list[1].String() != "http://example.com/questline" {
		t.Errorf("got %v, %v", list, err)
	}
	if list, err := addresses("http://10.0.0.2:8080?x=1#y"); err != nil || len(list) != 1 || list[0].String() != "http://10.0.0.2:8080" {
		t.Errorf("got %v, %v", list, err)
	}
	if _, err := addresses("https://me:secret@example.com"); !errors.Is(err, errAddress) {
		t.Errorf("a password in the address: %v", err)
	}
}

func TestAsleep(t *testing.T) {
	for name, c := range map[string]struct{ up, slept, want time.Duration }{
		"awake":                    {5 * time.Second, 0, 0},
		"a busy moment":            {20 * time.Second, 0, 0},
		"slept, and knows it":      {8 * time.Hour, 8*time.Hour - time.Second, 8*time.Hour - time.Second},
		"slept without knowing it": {8 * time.Hour, 0, 8*time.Hour - beatEvery},
	} {
		if got := asleep(c.up, c.slept); got != c.want {
			t.Errorf("%s: %v, want %v", name, got, c.want)
		}
	}
}

// Sleep that the server couldn't be told about right away is told later, once.
func TestOwedSleep(t *testing.T) {
	server := newFar(t)
	f := setup(t, server.URL)
	f.awake.owed = time.Minute
	server.token = "closed"
	f.report(t.Context())
	if f.awake.owed != time.Minute || f.awake.told {
		t.Errorf("it forgot what it owes: %+v", &f.awake)
	}
	server.token = ""
	f.report(t.Context())
	f.report(t.Context())
	if got := strings.Count(strings.Join(server.calls, " "), "Computer.Slept"); got != 1 || f.awake.owed != 0 {
		t.Errorf("told %d times", got)
	}
}

// The app is only a window. Nothing of the game and no database is in it.
func TestTheAppIsThin(t *testing.T) {
	out, err := exec.Command("go", "list", "-deps", "..").CombinedOutput()
	if err != nil {
		t.Skipf("the app can't be looked at on this system: %v", err)
	}
	for dep := range strings.FieldsSeq(string(out)) {
		if strings.HasPrefix(dep, "questline/core") || strings.HasPrefix(dep, "questline/api") || strings.Contains(dep, "sqlite") {
			t.Errorf("the app contains %s", dep)
		}
	}
}
