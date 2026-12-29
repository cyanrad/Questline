package client

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

func TestNewer(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{
		{"0.1.10", "0.1.9", true}, {"0.1.9", "0.1.10", false}, {"0.1.9", "0.1.9", false}, {"1.0", "0.9.9", true},
		{"0.2.1", "0.1.99", true}, {"1.0.0", "1.0", false}, {"1.0.1", "1.0", true}, {"0.1.99", "1.0", false},
	} {
		if got := newer(c.a, c.b); got != c.want {
			t.Errorf("newer(%s, %s) = %v", c.a, c.b, got)
		}
	}
}

// shelf is a pretend GitHub with one release on it.
type shelf struct {
	version, content, sum string
	downloads             atomic.Int32
}

func (s *shelf) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/latest/download/latest.json":
		sum := s.sum
		if sum == "" {
			sum = fmt.Sprintf("%x", sha256.Sum256([]byte(s.content)))
		}
		_ = json.NewEncoder(w).Encode(release{Version: s.version, Tag: "client-v" + s.version, Files: map[string]string{"questline.exe": sum}})
	case "/download/client-v" + s.version + "/questline.exe":
		s.downloads.Add(1)
		fmt.Fprint(w, s.content)
	default:
		http.NotFound(w, r)
	}
}

func TestUpdates(t *testing.T) {
	s := &shelf{version: "0.1.7", content: "seven"}
	server := httptest.NewServer(s)
	defer server.Close()
	v, from := Version, releases
	defer func() { Version, releases = v, from }()
	Version, releases = "0.1.6", server.URL

	f, folder := setup(t, ""), t.TempDir()
	var installed []string
	install := func(file string) error {
		raw, err := os.ReadFile(file)
		installed = append(installed, string(raw))
		return err
	}
	u := NewUpdates(f.Client, folder, "questline.exe", install)
	files := func() string {
		var names []string
		entries, _ := os.ReadDir(filepath.Join(folder, "update"))
		for _, e := range entries {
			names = append(names, e.Name())
		}
		return strings.Join(names, " ")
	}
	look := func(wantUpdate, wantFiles string) {
		t.Helper()
		if err := u.look(t.Context()); err != nil {
			t.Fatal(err)
		}
		if got := f.State().Update; got != wantUpdate || files() != wantFiles || (u.Ready() == "") != (wantUpdate == "") {
			t.Fatalf("%q is ready with the files %q, want %q with %q", got, files(), wantUpdate, wantFiles)
		}
	}
	connection := NewConnection(f.Client, nil)
	if connection.Update() == nil {
		t.Error("installed an update that isn't there")
	}
	look("0.1.7", "0.1.7-questline.exe")
	if said := <-f.heard; !strings.Contains(said, `"update":"0.1.7"`) {
		t.Errorf("the screen heard %s", said)
	}
	look("0.1.7", "0.1.7-questline.exe")
	u = NewUpdates(f.Client, folder, "questline.exe", install) // The app was started again.
	look("0.1.7", "0.1.7-questline.exe")
	if n := s.downloads.Load(); n != 1 {
		t.Errorf("downloaded it %d times", n)
	}
	if err := connection.Update(); err != nil || len(installed) != 1 || installed[0] != "seven" {
		t.Errorf("installed %q (%v)", installed, err)
	}

	// Something that was tampered with is never offered, and what is ready stays.
	s.version, s.content, s.sum = "0.1.8", "eight", strings.Repeat("ab", 32)
	if err := u.look(t.Context()); err == nil || f.State().Update != "0.1.7" {
		t.Errorf("took a wrong file (%v), and offers %q", err, f.State().Update)
	}
	s.sum = ""
	look("0.1.8", "0.1.8-questline.exe")

	// After the update there is nothing left of it.
	Version = "0.1.8"
	look("", "")
}

// A release that comes out while the app is open is found as soon as somebody returns to it.
func TestWakeLooksAgain(t *testing.T) {
	s := &shelf{version: "0.1.6"}
	server := httptest.NewServer(s)
	defer server.Close()
	v, from := Version, releases
	defer func() { Version, releases = v, from }()
	Version, releases = "0.1.6", server.URL

	f := setup(t, "")
	if got := f.State().Version; got != "0.1.6" {
		t.Errorf("the screen shows version %q", got)
	}
	u := NewUpdates(f.Client, t.TempDir(), "questline.exe", nil)
	if err := u.look(t.Context()); err != nil {
		t.Fatal(err)
	}
	u.Wake()
	if len(u.wake) != 0 {
		t.Error("looks again right after it did")
	}
	u.looked = u.looked.Add(-2 * updateFresh)
	u.Wake()
	if len(u.wake) != 1 {
		t.Error("doesn't look again")
	}
}

func TestNoUpdatesWithoutAVersion(t *testing.T) {
	u := NewUpdates(setup(t, "").Client, t.TempDir(), "questline.exe", nil)
	u.Run(context.Background(), func(err error) { t.Error(err) }) // It returns right away.
}
