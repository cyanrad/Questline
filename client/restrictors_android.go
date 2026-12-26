package client

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"sync"
)

// Native asset requests stay in this process. Android's accessibility service
// supplies only the foreground rule number, even with the activity closed.
func (g *Guard) Middleware(next http.Handler) http.Handler {
	var mu sync.Mutex
	app := g.server.Middleware(next)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/restrictors/") {
			app.ServeHTTP(w, r)
			return
		}
		id, err := strconv.ParseInt(strings.TrimPrefix(r.URL.Path, "/restrictors/"), 10, 64)
		if err != nil {
			http.Error(w, "invalid rule", 400)
			return
		}
		var active []int64
		if id > 0 {
			active = []int64{id}
		}
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(g.Sync(r.Context(), active))
	})
}
