package device

import (
	"encoding/json"
	"net/http"

	"questline/restrictors"
)

// Address is where the app finds the helper. Only one of them can be there at a time.
const Address = "127.0.0.1:39481"

// Report is what the helper tells the app about itself.
type Report struct {
	Version string `json:"version"`
	Online  bool   `json:"online"`
	// Sees is set if it can tell what browsers show, and Network if Windows asks it where sites are.
	Sees    bool `json:"sees"`
	Network bool `json:"network"`
	// Policy is what it goes by. The server may not be there to ask.
	Policy restrictors.Policy `json:"policy"`
}

// askHeader is on every request of the app. No website can send it without asking first, and nobody answers that.
const askHeader = "X-Questline"

// status answers the app. All that anybody can tell the helper to do is to start an emergency, and to
// look whether there is a newer version where they are released.
func status(report func() Report, emergency, update func()) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// A website that happens to be open can't hide where it comes from.
		if r.Host != Address || r.Header.Get(askHeader) == "" || r.Header.Get("Origin") != "" {
			http.Error(w, "only for the Questline app", http.StatusForbidden)
			return
		}
		switch r.Method + " " + r.URL.Path {
		case "GET /status":
		case "POST /emergency":
			emergency()
		case "POST /update":
			update()
		default:
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(report())
	})
}
