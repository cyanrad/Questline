package activity

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestCandidates(t *testing.T) {
	for typed, want := range map[string][]string{
		"home.example/dashboard":           {"https://home.example/dashboard", "https://home.example/dashboard/mcp", "http://home.example/dashboard", "http://home.example/dashboard/mcp"},
		" https://home.example/d/mcp ":     {"https://home.example/d/mcp"},
		"https://home.example":             {"https://home.example", "https://home.example/mcp"},
		"http://10.0.0.2:3000/mcp":         {"https://10.0.0.2:3000/mcp", "http://10.0.0.2:3000/mcp"},
		"ftp://home.example":               nil,
		"https://":                         nil,
		"not an address":                   nil,
		"https://home.example/mcp#section": {"https://home.example/mcp"},
	} {
		got, err := candidates(typed)
		if !slices.Equal(got, want) || (err != nil) != (want == nil) {
			t.Errorf("%q gave %v, %v", typed, got, err)
		}
	}
}

// nobody is logged in.
func nobody(string) string { return "" }

// tools answers at /data/mcp like a warehouse that has some tools.
func tools(names ...string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req struct{ Method string }
		if json.NewDecoder(r.Body).Decode(&req); r.URL.Path != "/data/mcp" || req.Method != "tools/list" {
			http.NotFound(w, r)
			return
		}
		list := []object{}
		for _, name := range names {
			list = append(list, object{"name": name})
		}
		json.NewEncoder(w).Encode(object{"result": object{"tools": list}})
	}
}

func TestFind(t *testing.T) {
	good := httptest.NewServer(tools("search", "describe_table", "query", "more"))
	defer good.Close()
	bare := strings.TrimPrefix(good.URL, "http://")
	for _, typed := range []string{bare + "/data", good.URL + "/data/", good.URL + "/data/mcp"} {
		if got, err := Find(t.Context(), typed, nobody); err != nil || got != good.URL+"/data/mcp" {
			t.Errorf("%q gave %q, %v", typed, got, err)
		}
	}
	for name, c := range map[string]struct {
		answer http.HandlerFunc
		want   error
	}{
		"other tools": {tools("search", "query"), errOther},
		"a page":      {func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte("<html>")) }, errOther},
		"nothing":     {http.NotFound, errOther},
		"another way": {func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, "/login", http.StatusFound) }, errOther},
		"a login":     {func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusUnauthorized) }, errLogin},
		"trouble":     {func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusBadGateway) }, errDown},
	} {
		server := httptest.NewServer(c.answer)
		if got, err := Find(t.Context(), server.URL+"/data", nobody); !errors.Is(err, c.want) || got != "" {
			t.Errorf("%s gave %q, %v", name, got, err)
		}
		server.Close()
	}
	if _, err := Find(t.Context(), good.URL+"0/data", nobody); err == nil {
		t.Error("nobody is there")
	}
	if _, err := Find(t.Context(), " ", nobody); !errors.Is(err, errAddress) {
		t.Error(err)
	}
}

// Inside a container, the address of the computer around it leads back into the container.
func TestDialReachesTheComputerAround(t *testing.T) {
	around, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer around.Close()
	_, port, _ := net.SplitHostPort(around.Addr().String())
	d := &net.Dialer{Timeout: 5 * time.Second}
	conn, err := dial(d, "127.0.0.1")(context.Background(), "tcp", net.JoinHostPort("127.0.0.2", port))
	if err != nil {
		t.Fatal(err)
	}
	if got := conn.RemoteAddr().String(); got != around.Addr().String() {
		t.Errorf("reached %s", got)
	}
	conn.Close()
	around.Close()
	if _, err := dial(d, "127.0.0.1")(context.Background(), "tcp", net.JoinHostPort("127.0.0.2", port)); err == nil || !strings.Contains(err.Error(), "127.0.0.2") {
		t.Errorf("the trouble is about somebody else: %v", err)
	}
}
