package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"questline/client"
)

func TestExtensionConnection(t *testing.T) {
	dir := t.TempDir()
	if err := extract(dir); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(filepath.Join(dir, "browser", "manifest.json"))
	if err != nil {
		t.Fatal(err)
	}
	var manifest struct{ Key string }
	if err = json.Unmarshal(raw, &manifest); err != nil {
		t.Fatal(err)
	}
	key, err := base64.StdEncoding.DecodeString(manifest.Key)
	if err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256(key)
	origin := "chrome-extension://"
	for _, v := range digest[:16] {
		origin += string([]byte{'a' + v/16, 'a' + v%16})
	}
	if origin != extensionOrigin {
		t.Fatalf("wrong extension %s", origin)
	}
	b := &browsers{active: map[*websocket.Conn]int64{}}
	b.apply(client.Policy{Rules: []client.Rule{{ID: 5, Sites: []string{"example.com"}, LeftMS: 1000}}})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { r.Host = "127.0.0.1:39481"; b.ServeHTTP(w, r) }))
	defer server.Close()
	dial := func(from string) (*websocket.Conn, error) {
		c, _, err := websocket.Dial(t.Context(), "ws"+strings.TrimPrefix(server.URL, "http")+"/sites", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": []string{from}}})
		return c, err
	}
	if c, err := dial("https://example.org"); err == nil {
		c.CloseNow()
		t.Fatal("website connected")
	}
	c, err := dial(origin)
	if err != nil {
		t.Fatal(err)
	}
	defer c.CloseNow()
	var sites []website
	if err = wsjson.Read(t.Context(), c, &sites); err != nil || len(sites) != 1 || !sites[0].Open {
		t.Fatalf("%v %v", sites, err)
	}
	if err = wsjson.Write(t.Context(), c, 5); err != nil {
		t.Fatal(err)
	}
	for end := time.Now().Add(time.Second); time.Now().Before(end); time.Sleep(time.Millisecond) {
		if ids := b.current(); len(ids) == 1 && ids[0] == 5 {
			return
		}
	}
	t.Fatal("no foreground report")
}
