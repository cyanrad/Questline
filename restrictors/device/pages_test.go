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
	h := status(func() Report { return Report{Version: "1.2"} })
	ask := func(host, origin, path string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", path, nil)
		r.Host = host
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	var got Report
	if err := json.Unmarshal(ask(Address, "", "/status").Body.Bytes(), &got); err != nil || got.Version != "1.2" {
		t.Errorf("the app hears %+v (%v)", got, err)
	}
	for _, w := range []*httptest.ResponseRecorder{ask(Address, "https://example.org", "/status"), ask("example.org:39481", "", "/status"), ask(Address, "", "/")} {
		if w.Code != http.StatusForbidden {
			t.Errorf("a website hears %s", w.Body)
		}
	}
}
