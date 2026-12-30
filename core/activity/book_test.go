package activity

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"questline/core/event"
	"questline/core/store"

	"golang.org/x/crypto/nacl/box"
)

// edge is Cloudflare with a warehouse behind it, and the place where it leaves logins.
type edge struct {
	*httptest.Server
	mu sync.Mutex
	// good is the login that opens the door.
	good string
	left map[string]string
	seen []string
}

func newEdge(t *testing.T) *edge {
	e := &edge{left: map[string]string{}}
	inside := tools("search", "describe_table", "query")
	e.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		e.mu.Lock()
		defer e.mu.Unlock()
		if name, ok := strings.CutPrefix(r.URL.Path, "/transfer/"); ok {
			sealed, ok := e.left[name]
			if !ok {
				http.NotFound(w, r)
				return
			}
			mine, hush, _ := box.GenerateKey(rand.Reader)
			var nonce [24]byte
			rand.Read(nonce[:])
			theirs, _ := base64.URLEncoding.DecodeString(name)
			w.Header().Set("Service-Public-Key", base64.URLEncoding.EncodeToString(mine[:]))
			fmt.Fprint(w, base64.StdEncoding.EncodeToString(box.Seal(nonce[:], []byte(sealed), &nonce, (*[32]byte)(theirs), hush)))
			return
		}
		token := r.Header.Get("Cf-Access-Token")
		e.seen = append(e.seen, token)
		switch {
		case token == e.good:
			inside(w, r)
		case token != "":
			w.WriteHeader(http.StatusForbidden)
		default:
			http.Redirect(w, r, "https://team.example/cdn-cgi/access/login/data.example?kid=app&redirect_url=%2F", http.StatusFound)
		}
	}))
	t.Cleanup(e.Close)
	return e
}

// login does what the user does on the page.
func (e *edge) login(t *testing.T, page, token string) {
	t.Helper()
	u, err := url.Parse(page)
	q := u.Query()
	if err != nil || !strings.HasPrefix(page, e.URL+"/cdn-cgi/access/cli?") || q.Get("aud") != "app" || !strings.HasPrefix(q.Get("redirect_url"), e.URL+"/data?") {
		t.Errorf("the page is %s, %v", page, err)
	}
	raw, _ := json.Marshal(map[string]string{"app_token": token, "org_token": "no-org-token"})
	e.mu.Lock()
	e.left[q.Get("token")] = string(raw)
	e.mu.Unlock()
}

type safe struct {
	mu   sync.Mutex
	kept map[string]string
}

func (s *safe) Get(name string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.kept[name], nil
}

func (s *safe) Set(name, secret string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if delete(s.kept, name); secret != "" {
		s.kept[name] = secret
	}
	return nil
}

// proof is a login that runs out in an hour.
func proof(name string) string {
	claims := fmt.Sprintf(`{"sub":%q,"exp":%d}`, name, time.Now().Add(time.Hour).Unix())
	return "e30." + base64.RawURLEncoding.EncodeToString([]byte(claims)) + ".c2ln"
}

func TestLoggingIn(t *testing.T) {
	e := newEdge(t)
	e.good = proof("first")
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "questline.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	news := make(chan Link, 20)
	keys := &safe{kept: map[string]string{}}
	b := NewBook(db, keys, func(name string, data any) {
		if name == event.Data {
			news <- data.(Link)
		}
	})
	defer b.Close()
	b.from = e.URL + "/transfer/"
	until := func(want Status) Link {
		t.Helper()
		for {
			select {
			case link := <-news:
				if link.Page != "" {
					t.Error("everybody hears where to log in")
				}
				if link.Status == want {
					return link
				}
			case <-time.After(10 * time.Second):
				t.Fatalf("it never was %s", want)
			}
		}
	}
	connect := func(address string, want Status) Link {
		t.Helper()
		link, err := b.Connect(t.Context(), address)
		if err != nil || link.Status != want {
			t.Fatalf("%q gave %+v, %v", address, link, err)
		}
		return link
	}
	if link, err := b.Link(t.Context()); err != nil || link != (Link{Status: None}) {
		t.Errorf("at first it is %+v, %v", link, err)
	}

	first := connect(e.URL+"/data", Waiting)
	if again := connect(e.URL+"/data", Waiting); again != first {
		t.Error("asking twice began another login")
	}
	e.login(t, first.Page, e.good)
	until(Waiting)
	if link := until(Ready); link.Address != e.URL+"/data/mcp" || link.Message != "" {
		t.Errorf("it connected to %+v", link)
	}
	w, err := b.Warehouse(t.Context())
	if err != nil || w.check(t.Context()) != nil {
		t.Fatal("the warehouse is closed", err)
	}

	// Another login that isn't good enough changes nothing.
	old := e.good
	e.mu.Lock()
	e.good = proof("second")
	e.mu.Unlock()
	if err := w.check(t.Context()); err == nil || !strings.Contains(err.Error(), "ran out") {
		t.Errorf("without a login it says %v", err)
	}
	until(Login)
	e.login(t, connect(e.URL+"/data", Waiting).Page, proof("somebody else"))
	if link := until(Login); link.Message != "this login isn't allowed to see it" || keys.kept[secret(hostOf(e.URL))] != old {
		t.Errorf("a wrong login gave %+v", link)
	}
	e.login(t, connect(e.URL+"/data", Waiting).Page, e.good)
	if link := until(Ready); link.Message != "" {
		t.Errorf("after logging in again it is %+v", link)
	}

	// By itself it runs out, too.
	b.now = func() time.Time { return time.Now().Add(2 * time.Hour) }
	if link, _ := b.Link(t.Context()); link.Status != Login {
		t.Errorf("two hours later it is %+v", link)
	}
	b.now = time.Now

	// A login is for one host, and is forgotten with it.
	other := newEdge(t)
	connect(other.URL+"/data/mcp", Ready)
	for _, token := range other.seen {
		if token != "" {
			t.Error("the login went to somebody else")
		}
	}
	if len(keys.kept) != 0 {
		t.Errorf("it still has %v", keys.kept)
	}
	connect("", None)
	if w, err := b.Warehouse(t.Context()); w != nil || err != nil {
		t.Error("it is still connected", err)
	}
}

func TestSealedLogins(t *testing.T) {
	at, _ := url.Parse("https://data.example/data")
	l, err := begin(&wall{at, "app"})
	if err != nil {
		t.Fatal(err)
	}
	key := base64.URLEncoding.EncodeToString(l.public[:])
	for _, c := range [][2]string{{"", key}, {"!", key}, {base64.StdEncoding.EncodeToString(make([]byte, 60)), key}, {base64.StdEncoding.EncodeToString(make([]byte, 60)), "short"}} {
		if token, err := l.unseal([]byte(c[0]), c[1]); err == nil || token != "" {
			t.Errorf("%q gave %q, %v", c[0], token, err)
		}
	}
	if over("opaque", time.Now()) || over("a.b.c", time.Now()) || over(proof("x"), time.Now()) {
		t.Error("only a login that says so is over")
	}
}
