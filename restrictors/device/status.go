package device

import (
	"encoding/json"
	"net/http"
)

// Address is where the app finds the helper. Only one of them can be there at a time.
const Address = "127.0.0.1:39481"

// Report is what the helper tells the app about itself. There is nothing that anybody could tell it to do.
type Report struct {
	Version string `json:"version"`
	Online  bool   `json:"online"`
	// Sees is set if it can tell what browsers show, and Network if Windows asks it where sites are.
	Sees    bool `json:"sees"`
	Network bool `json:"network"`
}

func status(report func() Report) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// A website that happens to be open can't hide where it comes from.
		if r.Host != Address || r.Header.Get("Origin") != "" || r.URL.Path != "/status" {
			http.Error(w, "only for the Questline app", http.StatusForbidden)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(report())
	})
}
