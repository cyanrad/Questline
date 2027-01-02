package device

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestPlaceOf(t *testing.T) {
	for address, want := range map[string]string{
		"file:///D:/a%20b/c.html?x#y": "file:///D:/a%20b/c.html", "file://server/share/x.html": "", "http://127.0.0.1:41730/story/5#a": "http://127.0.0.1:41730/",
		"http://x.localhost:3000/a": "http://x.localhost:3000/", "https://www.youtube.com/watch": "www.youtube.com", "http://192.168.1.1/": "192.168.1.1", "chrome://settings": "",
	} {
		if got := placeOf(address); got != want {
			t.Errorf("%q is at %q, want %q", address, got, want)
		}
	}
}

// Other pages on this computer stay free, this app's own included.
func TestOtherLocalPagesAreFree(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`<title>Mine</title><script src="/a.js"></script> playerNext player gallery`))
	}))
	defer s.Close()
	file := filepath.Join(t.TempDir(), "a b.html")
	if err := os.WriteFile(file, []byte("<p>playerNext closePlayer"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, place := range []string{s.URL + "/", "file:///" + filepath.ToSlash(file)} {
		if got, err := readLocal(t.Context(), place); err != nil || got != "" {
			t.Errorf("%s needs %q (%v)", place, got, err)
		}
	}
}
