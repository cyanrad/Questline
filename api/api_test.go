package api

import (
	"bufio"
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"strings"
	"testing"
	"time"

	"questline/core"
)

type fixture struct {
	*testing.T
	server *httptest.Server
	api    *Server
	core   *core.Core
}

func setup(t *testing.T, access *Access) *fixture {
	events := NewEvents()
	c, err := core.Open(t.Context(), core.Options{Folder: t.TempDir(), Emit: events.Emit(), Command: exec.CommandContext})
	if err != nil {
		t.Fatal(err)
	}
	s := New(c, events, access, slog.New(slog.NewTextHandler(io.Discard, nil)))
	f := &fixture{t, httptest.NewServer(s), s, c}
	t.Cleanup(func() { s.Close(); f.server.Close(); c.Close() })
	return f
}

// send makes a request the way the app does, unless headers say otherwise.
func (f *fixture) send(method, path, body string, headers map[string]string) (int, string, http.Header) {
	f.Helper()
	r, err := http.NewRequest(method, f.server.URL+path, strings.NewReader(body))
	if err != nil {
		f.Fatal(err)
	}
	r.Header.Set(MarkHeader, "1")
	for name, value := range headers {
		if value == "" {
			r.Header.Del(name)
		} else {
			r.Header.Set(name, value)
		}
	}
	res, err := http.DefaultClient.Do(r)
	if err != nil {
		f.Fatal(err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		f.Fatal(err)
	}
	return res.StatusCode, string(raw), res.Header
}

func (f *fixture) call(body string) (int, string) {
	f.Helper()
	status, answer, _ := f.send("POST", "/api/call", body, nil)
	return status, answer
}

func TestCalls(t *testing.T) {
	f := setup(t, &Access{})
	project := `{"title":"P","description":"","importance":3,"scale":2,"status":"todo","vertical":"work"}`
	if status, body := f.call(`{"method":"questline/api.Projects.Create","args":[` + project + `]}`); status != 200 || !strings.Contains(body, `"title":"P"`) {
		t.Fatalf("made a project: %d %s", status, body)
	}
	if status, body := f.call(`{"method":"Projects.List","args":[]}`); status != 200 || !strings.HasPrefix(body, `{"result":[{"title":"P"`) {
		t.Errorf("listed: %d %s", status, body)
	}
	if status, body := f.call(`{"method":"Rewards.Delete","args":[99]}`); status != 422 || !strings.Contains(body, "this reward no longer exists") {
		t.Errorf("an error of the core became %d %s", status, body)
	}
	for name, body := range map[string]string{
		"unknown":        `{"method":"Projects.Destroy","args":[]}`,
		"hidden":         `{"method":"Server.Close","args":[]}`,
		"inside":         `{"method":"Projects.core","args":[]}`,
		"few arguments":  `{"method":"Projects.Delete","args":[]}`,
		"many arguments": `{"method":"Projects.List","args":[1]}`,
		"wrong argument": `{"method":"Projects.Delete","args":["x"]}`,
		"no JSON":        `hello`,
	} {
		if status, answer := f.call(body); status < 400 || !strings.Contains(answer, `"error"`) {
			t.Errorf("%s: %d %s", name, status, answer)
		}
	}
}

// Whatever a proxy puts in front of the paths, the server answers.
func TestAnyAddress(t *testing.T) {
	f := setup(t, &Access{})
	for _, before := range []string{"", "/questline", "/question", "/some/where/else"} {
		if status, body, _ := f.send("GET", before+"/api/hello", "", nil); status != 200 || !strings.Contains(body, `"app":"questline"`) {
			t.Errorf("below %q: %d %s", before, status, body)
		}
		if status, body, h := f.send("GET", before+"/art/studio-sofa.webp", "", nil); status != 200 || h.Get("Content-Type") != "image/webp" || len(body) < 1000 {
			t.Errorf("a picture below %q: %d", before, status)
		}
		if status, _, _ := f.send("GET", before+"/api/health", "", map[string]string{MarkHeader: ""}); status != 204 {
			t.Errorf("health below %q: %d", before, status)
		}
	}
	for _, path := range []string{"/", "/questline", "/art/../keys.json", "/attached/..%2fkeys.json", "/attached/keys.json", "/api/other"} {
		if status, _, _ := f.send("GET", path, "", nil); status != 404 {
			t.Errorf("%s: %d", path, status)
		}
	}
}

// A website can make the browser of a visitor send requests to servers in the visitor's network.
func TestWebsitesStayOut(t *testing.T) {
	f := setup(t, &Access{})
	for name, path := range map[string]string{"a call": "/api/call", "the events": "/api/events", "a picture": "/art/studio-sofa.webp"} {
		if status, _, h := f.send("POST", path, `{"method":"Projects.List"}`, map[string]string{MarkHeader: "", "Origin": "https://evil.example"}); status != 403 || h.Get("Access-Control-Allow-Origin") != "" {
			t.Errorf("a website got %s: %d", name, status)
		}
	}
	// This is how a browser asks whether it may send the header.
	if status, _, h := f.send("OPTIONS", "/api/call", "", map[string]string{MarkHeader: "", "Origin": "https://evil.example", "Access-Control-Request-Headers": "x-questline"}); status < 300 || h.Get("Access-Control-Allow-Headers") != "" {
		t.Errorf("a website may send the header: %d", status)
	}
}

func (f *fixture) listen(client string) (next func() string, stop func()) {
	f.Helper()
	ctx, cancel := context.WithCancel(f.Context())
	r, _ := http.NewRequestWithContext(ctx, "GET", f.server.URL+"/api/events", nil)
	r.Header.Set(MarkHeader, "1")
	r.Header.Set(ClientHeader, client)
	res, err := http.DefaultClient.Do(r)
	if err != nil {
		f.Fatal(err)
	}
	lines := bufio.NewReader(res.Body)
	next = func() string {
		for {
			line, err := lines.ReadString('\n')
			if err != nil {
				return "over"
			}
			if line = strings.TrimSpace(line); line != "" && line[0] != ':' {
				return line
			}
		}
	}
	return next, func() { cancel(); res.Body.Close() }
}

func (f *fixture) until(what string, done func() bool) {
	f.Helper()
	for range 200 {
		if done() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	f.Fatalf("waited in vain for %s", what)
}

func TestEvents(t *testing.T) {
	f := setup(t, &Access{})
	one, stopOne := f.listen("one")
	two, stopTwo := f.listen("two")
	defer stopTwo()
	f.until("both to listen", func() bool { return f.api.hub.count() == 2 })
	f.api.hub.emit("balances", map[string]int{"coins": 3})
	for _, next := range []func() string{one, two} {
		if name, data := next(), next(); name != "event: balances" || data != `data: {"coins":3}` {
			t.Errorf("heard %q %q", name, data)
		}
	}
	stopOne()
	f.until("one to leave", func() bool { return f.api.hub.count() == 1 })
	f.api.Close()
	if got := two(); got != "over" {
		t.Errorf("after closing it says %q", got)
	}
}

// Somebody who doesn't listen fast enough holds up nobody else.
// Somebody at the computer sees what was changed on the phone, but nobody hears about their own changes.
func TestOthersHearOfChanges(t *testing.T) {
	f := setup(t, &Access{})
	one, stopOne := f.listen("one")
	two, stopTwo := f.listen("two")
	defer stopOne()
	defer stopTwo()
	say := func(body string) {
		if status, answer, _ := f.send("POST", "/api/call", body, map[string]string{ClientHeader: "one"}); status != 200 {
			t.Fatalf("%s gave %d %s", body, status, answer)
		}
	}
	say(`{"method":"questline/api.Tasks.List","args":[]}`)
	say(`{"method":"questline/api.Player.SaveHidden","args":[[]]}`)
	if got := two(); !strings.HasPrefix(got, "event: "+Changed) {
		t.Errorf("two heard %q first", got)
	}
	f.api.hub.emit("last", 1)
	if got := one(); !strings.HasPrefix(got, "event: last") {
		t.Errorf("one heard %q of its own change", got)
	}
}

func TestQuietCallsExist(t *testing.T) {
	f := setup(t, &Access{})
	for name := range quiet {
		if _, ok := f.api.methods[name]; !ok {
			t.Errorf("there is no %s", name)
		}
	}
}

func TestPhonesAreNotComputers(t *testing.T) {
	h := newHub()
	h.listen(listener{client: "pocket", phone: true})
	if h.others("desk") {
		t.Error("a phone passes for a computer")
	}
	h.listen(listener{client: "laptop"})
	if !h.others("desk") || h.others("laptop") {
		t.Error("the other computer is missing")
	}
}

func TestSlowListener(t *testing.T) {
	h := newHub()
	slow := h.listen(listener{client: "slow"})
	for range backlog + 5 {
		h.emit("x", 1)
	}
	if h.count() != 0 {
		t.Error("it is still there")
	}
	h.leave(slow) // Must not close it again.
}

// The sleep of one computer doesn't matter while somebody is at another.
func TestSleepOfOneOfTwo(t *testing.T) {
	f := setup(t, &Access{})
	// The moment from which the timer would show the same without any break.
	since := func() (at int64) {
		t.Helper()
		_, body := f.call(`{"method":"Tasks.List","args":[]}`)
		var list struct {
			Result []struct {
				RunningSince int64 `json:"runningSince"`
				TimerMS      int64 `json:"timerMs"`
			} `json:"result"`
		}
		if err := json.Unmarshal([]byte(body), &list); err != nil || len(list.Result) != 1 {
			t.Fatalf("tasks are %s", body)
		}
		return list.Result[0].RunningSince - list.Result[0].TimerMS
	}
	f.call(`{"method":"Projects.Create","args":[{"title":"P","importance":3,"scale":2,"status":"todo","vertical":"work"}]}`)
	if status, body := f.call(`{"method":"Tasks.Create","args":[{"projectId":1,"title":"T","importance":1,"impedance":1,"status":"in_progress","expectedMinutes":30}]}`); status != 200 {
		t.Fatal(body)
	}
	time.Sleep(1200 * time.Millisecond)
	before := since()
	_, stop := f.listen("other")
	f.until("the other", func() bool { return f.api.hub.count() == 1 })
	slept := func() {
		f.send("POST", "/api/call", `{"method":"Computer.Slept","args":[1000]}`, map[string]string{ClientHeader: "mine"})
	}
	if slept(); since() != before {
		t.Error("the timer skipped time that somebody was awake")
	}
	stop()
	f.until("the other to leave", func() bool { return f.api.hub.count() == 0 })
	if slept(); since() != before+1000 {
		t.Errorf("the timer moved by %d ms", since()-before)
	}
}

// team is a pretend Cloudflare, with a key of its own.
type team struct {
	*httptest.Server
	key *rsa.PrivateKey
}

func newTeam(t *testing.T) *team {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	b64 := base64.RawURLEncoding.EncodeToString
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/cdn-cgi/access/certs" {
			http.NotFound(w, r)
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"keys": []any{map[string]string{
			"kty": "RSA", "alg": "RS256", "use": "sig", "kid": "k1", "n": b64(key.N.Bytes()), "e": b64(big.NewInt(int64(key.E)).Bytes()),
		}}})
	}))
	t.Cleanup(s.Close)
	return &team{s, key}
}

func (c *team) sign(t *testing.T, issuer, audience string, lasts time.Duration) string {
	b64 := base64.RawURLEncoding.EncodeToString
	claims, _ := json.Marshal(map[string]any{"iss": issuer, "aud": []string{audience}, "email": "me@example.com", "exp": time.Now().Add(lasts).Unix(), "iat": time.Now().Unix(), "sub": "me"})
	body := b64([]byte(`{"alg":"RS256","kid":"k1"}`)) + "." + b64(claims)
	hash := sha256.Sum256([]byte(body))
	signature, err := rsa.SignPKCS1v15(rand.Reader, c.key, crypto.SHA256, hash[:])
	if err != nil {
		t.Fatal(err)
	}
	return body + "." + b64(signature)
}

func TestCloudflare(t *testing.T) {
	ours, theirs := newTeam(t), newTeam(t)
	access, err := NewAccess(ours.URL, "questline")
	if err != nil {
		t.Fatal(err)
	}
	f := setup(t, access)
	hello := func(headers map[string]string) int {
		status, _, _ := f.send("GET", "/api/hello", "", headers)
		return status
	}
	if got := hello(nil); got != 200 {
		t.Errorf("from the local network: %d", got)
	}
	good := ours.sign(t, ours.URL, "questline", time.Hour)
	for name, c := range map[string]struct {
		token string
		want  int
	}{
		"logged in":           {good, 200},
		"not logged in":       {"", 401},
		"nonsense":            {"abc", 401},
		"run out":             {ours.sign(t, ours.URL, "questline", -time.Hour), 401},
		"another application": {ours.sign(t, ours.URL, "blog", time.Hour), 401},
		"another team":        {theirs.sign(t, theirs.URL, "questline", time.Hour), 401},
		"a forged team":       {theirs.sign(t, ours.URL, "questline", time.Hour), 401},
	} {
		if got := hello(map[string]string{"Cf-Ray": "1", "Cf-Connecting-Ip": "1.2.3.4", assertionHeader: c.token}); got != c.want {
			t.Errorf("%s: %d, want %d", name, got, c.want)
		}
	}
	// Until somebody says which team it is, nobody gets in from outside, whatever they claim.
	closed := setup(t, &Access{})
	if status, body, _ := closed.send("GET", "/api/hello", "", map[string]string{"Cf-Ray": "1", assertionHeader: good}); status != 403 || !strings.Contains(body, "QUESTLINE_ACCESS_TEAM") {
		t.Errorf("without a team: %d %s", status, body)
	}
}

func TestTeamNames(t *testing.T) {
	for name, ok := range map[string]bool{"": true, "mine": true, "mine.cloudflareaccess.com": true, "https://mine.cloudflareaccess.com/": true, "https://mine.cloudflareaccess.com/x": false, "https://": false} {
		if a, err := NewAccess(name, ""); (err == nil) != ok || ok && (a.verifier == nil) != (name == "") {
			t.Errorf("%q: %+v, %v", name, a, err)
		}
	}
}

func TestLoginPage(t *testing.T) {
	ours := newTeam(t)
	access, err := NewAccess(ours.URL, "")
	if err != nil {
		t.Fatal(err)
	}
	f := setup(t, access)
	token := ours.sign(t, ours.URL, "any", time.Hour)
	outside := map[string]string{"Cf-Ray": "1", assertionHeader: token, MarkHeader: ""}
	status, body, h := f.send("GET", "/questline/login?port=5000&state=ABCDEFGHIJKLMNOPQRST", "", outside)
	if status != 200 || !strings.Contains(body, `action="http://127.0.0.1:5000/"`) || !strings.Contains(body, token) || h.Get("X-Frame-Options") != "DENY" || h.Get("Cache-Control") != "no-store" {
		t.Errorf("the page is %d %s", status, body)
	}
	_, body, _ = f.send("GET", "/login?app=com.questline.app&state=ABCDEFGHIJKLMNOPQRST", "", outside)
	if want := `href="intent://login#Intent;scheme=questline;package=com.questline.app;S.state=ABCDEFGHIJKLMNOPQRST;S.token=` + token + `;end"`; !strings.Contains(body, want) || strings.Contains(body, "<form") {
		t.Errorf("for the phone the page is %s", body)
	}
	for _, query := range []string{"", "app=com.evil&state=ABCDEFGHIJKLMNOPQRST", "app=com.questline.app", "port=5000", "port=80&state=ABCDEFGHIJKLMNOPQRST", "port=5000@evil.example&state=ABCDEFGHIJKLMNOPQRST", "port=5000&state=%22%3E%3Cscript%3Ealert(1)%3C/script%3E"} {
		if status, body, _ := f.send("GET", "/login?"+query, "", outside); status != 400 || strings.Contains(body, token) {
			t.Errorf("%q gave %d", query, status)
		}
	}
	if status, body, _ := f.send("GET", "/login?port=5000&state=ABCDEFGHIJKLMNOPQRST", "", map[string]string{MarkHeader: ""}); status != 200 || strings.Contains(body, "form") {
		t.Errorf("in the local network the page is %d %s", status, body)
	}
}

func TestLargeBody(t *testing.T) {
	f := setup(t, &Access{})
	status, _, _ := f.send("POST", "/api/call", `{"method":"Robot.Attach","args":["`+string(bytes.Repeat([]byte("A"), maxBody+10))+`"]}`, nil)
	if status != 400 {
		t.Errorf("a huge body gave %d", status)
	}
}

func TestServerDoesNotImportWails(t *testing.T) {
	out, err := exec.Command("go", "list", "-deps", "../cmd/server").CombinedOutput()
	if err != nil {
		t.Fatalf("go list: %v\n%s", err, out)
	}
	if strings.Contains(string(out), "wailsapp") {
		t.Error("the server depends on Wails, which needs a desktop")
	}
}
