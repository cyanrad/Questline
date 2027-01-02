package device

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
)

func TestHostOf(t *testing.T) {
	for address, want := range map[string]string{
		"https://www.YouTube.com./watch?v=1": "www.youtube.com", "http://youtu.be:80/x": "youtu.be", "view-source:https://youtube.com/": "youtube.com",
		"https://youtube.com@example.org/": "example.org", "chrome://settings": "", "file:///c:/youtube.com": "", "about:blank": "", "": "", "%": "",
	} {
		if got := hostOf(address); got != want {
			t.Errorf("%q is at %q, want %q", address, got, want)
		}
	}
}

func TestWhatCountsInABrowser(t *testing.T) {
	still := shown{pages: []string{"a"}}
	loud := shown{pages: []string{"a"}, playing: true, behind: []string{"b"}}
	for _, c := range []struct {
		s     shown
		front bool
		want  []string
	}{{still, true, []string{"a"}}, {still, false, nil}, {loud, false, []string{"b", "a"}}, {loud, true, []string{"b", "a"}}} {
		if got := c.s.used(c.front); !slices.Equal(got, c.want) {
			t.Errorf("%+v in front %v uses %v, want %v", c.s, c.front, got, c.want)
		}
	}
}

func TestStatus(t *testing.T) {
	started := 0
	h := status(func() Report { return Report{Version: "1.2"} }, func() { started++ }, func() {})
	ask := func(method, path string, change func(r *http.Request)) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, nil)
		r.Host = Address
		r.Header.Set(askHeader, "1")
		change(r)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	app := func(*http.Request) {}
	var got Report
	if err := json.Unmarshal(ask("GET", "/status", app).Body.Bytes(), &got); err != nil || got.Version != "1.2" {
		t.Errorf("the app hears %+v (%v)", got, err)
	}
	for name, change := range map[string]func(r *http.Request){
		"a website": func(r *http.Request) { r.Header.Set("Origin", "https://example.org") }, "a renamed host": func(r *http.Request) { r.Host = "example.org:39481" },
		"a form": func(r *http.Request) { r.Header.Del(askHeader) },
	} {
		if w := ask("POST", "/emergency", change); w.Code != http.StatusForbidden || started != 0 {
			t.Errorf("%s started an emergency", name)
		}
	}
	ask("GET", "/emergency", app)
	if started != 0 {
		t.Error("looking started an emergency")
	}
	if ask("POST", "/emergency", app); started != 1 {
		t.Error("the app can't start an emergency")
	}
}
