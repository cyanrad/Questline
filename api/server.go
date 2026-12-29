package api

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"log/slog"
	"net/http"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"questline/core"
	"questline/core/event"
)

const (
	// Version goes up when an older app can't talk to the server any more.
	Version = 1
	// MarkHeader is on every request of the app. A website that the user happens to visit can't send it, because
	// a browser asks for permission first, and the server never gives it.
	MarkHeader = "X-Questline"
	// ClientHeader tells clients apart.
	ClientHeader = "X-Questline-Client"
	// PhoneHeader is only there when the app runs on a phone.
	PhoneHeader = "X-Questline-Phone"
	// Changed is announced to everybody else when a client changed something, so that they read it again.
	Changed = "changed"

	// An attached picture can have 12 MB, which base64 makes a third larger.
	maxBody = 20 << 20
	// How often a quiet connection says that it is still there. Cloudflare ends those that say nothing for 100 seconds.
	pingEvery = 20 * time.Second
	// How often it is noted that somebody is there.
	seenEvery = time.Minute
)

// Server answers for the core over HTTP.
type Server struct {
	core    *core.Core
	hub     *hub
	access  *Access
	log     *slog.Logger
	methods map[string]reflect.Value
}

// Events hands events from the core to the clients. It exists before the server, because the core needs it first.
type Events struct{ hub *hub }

func NewEvents() Events { return Events{newHub()} }

func (e Events) Emit() event.Emitter { return e.hub.emit }

// New serves a core. The events have to be those that the core was opened with.
func New(c *core.Core, events Events, access *Access, log *slog.Logger) *Server {
	s := &Server{core: c, hub: events.hub, access: access, log: log}
	s.methods = methods(&Tasks{c}, &Planner{c}, &PlanAgent{c}, &Projects{c}, &Tags{c}, &Rewards{c}, &Home{c}, &Mastery{c}, &Chests{c}, &Ideas{c}, &Robot{c}, &Player{c}, &Dungeon{c}, &Computer{s})
	return s
}

// Close lets go of everybody who is still listening.
func (s *Server) Close() { s.hub.close() }

// roots are where the paths of the server begin. Whatever a proxy puts before them doesn't matter, so the same
// server answers below any address without being told.
var roots = []string{"/api/", "/art/", "/attached/", "/login"}

func cut(path string) string {
	first := -1
	for _, root := range roots {
		if i := strings.Index(path, root); i >= 0 && (first < 0 || i < first) {
			first = i
		}
	}
	if first < 0 {
		return "/"
	}
	return path[first:]
}

type clientKey struct{}

func clientOf(ctx context.Context) string {
	id, _ := ctx.Value(clientKey{}).(string)
	return id
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	path := cut(r.URL.Path)
	if path == "/api/health" {
		w.WriteHeader(http.StatusNoContent) // For whoever watches over the container. It says nothing else.
		return
	}
	token, err := s.access.check(r)
	if err != nil {
		s.log.Warn("turned away", "path", path, "reason", err)
		status := http.StatusUnauthorized
		if errors.Is(err, errNotSetUp) {
			status = http.StatusForbidden // Logging in wouldn't help.
		}
		refuse(w, status, err)
		return
	}
	switch {
	case path == "/login":
		login(w, r, token)
		return
	case path == "/":
		http.Error(w, "This is the server of Questline. Type this address into the app.", http.StatusNotFound)
		return
	case r.Header.Get(MarkHeader) == "":
		refuse(w, http.StatusForbidden, errors.New("only the Questline app can talk to this server"))
		return
	}
	r = r.WithContext(context.WithValue(r.Context(), clientKey{}, r.Header.Get(ClientHeader)))
	switch {
	case path == "/api/hello" && r.Method == http.MethodGet:
		answer(w, http.StatusOK, map[string]any{"app": "questline", "version": Version})
	case path == "/api/call" && r.Method == http.MethodPost:
		s.serveCall(w, r)
	case path == "/api/events" && r.Method == http.MethodGet:
		s.serveEvents(w, r)
	case r.Method == http.MethodGet && !strings.HasPrefix(path, "/api/"):
		s.servePicture(w, r, path)
	default:
		http.NotFound(w, r)
	}
}

func answer(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body) // Whoever asked is gone if this fails.
}

func refuse(w http.ResponseWriter, status int, err error) {
	answer(w, status, map[string]string{"error": err.Error()})
}

func (s *Server) serveCall(w http.ResponseWriter, r *http.Request) {
	var call struct {
		Method string            `json:"method"`
		Args   []json.RawMessage `json:"args"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody)).Decode(&call); err != nil {
		refuse(w, http.StatusBadRequest, errors.New("the server can't read this"))
		return
	}
	// What was begun is finished, even if the client goes away in the middle.
	result, err := s.call(context.WithoutCancel(r.Context()), call.Method, call.Args)
	if err != nil {
		s.log.Info("refused", "method", call.Method, "reason", err)
		refuse(w, http.StatusUnprocessableEntity, err)
		return
	}
	if client := clientOf(r.Context()); client != "" && !quiet[strings.TrimPrefix(call.Method, prefix)] {
		s.hub.tell(client, Changed, nil)
	}
	answer(w, http.StatusOK, map[string]any{"result": result})
}

func (s *Server) serveEvents(w http.ResponseWriter, r *http.Request) {
	out := http.NewResponseController(w)
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no") // So that a proxy passes them on right away.
	who := listener{clientOf(r.Context()), r.Header.Get(PhoneHeader) != ""}
	events := s.hub.listen(who)
	// Only a computer counts as being there, because timers skip the time that it wasn't.
	seen := func() {
		if !who.phone {
			s.seen()
		}
	}
	defer func() {
		s.hub.leave(events)
		seen()
	}()
	ping, still := time.NewTicker(pingEvery), time.NewTicker(seenEvery)
	defer ping.Stop()
	defer still.Stop()
	say := func(text string) bool {
		_ = out.SetWriteDeadline(time.Now().Add(pingEvery))
		_, err := fmt.Fprint(w, text)
		return err == nil && out.Flush() == nil
	}
	if !say(": hello\n\n") {
		return
	}
	for {
		select {
		case <-r.Context().Done():
			return
		case <-still.C:
			seen()
		case <-ping.C:
			if !say(": ping\n\n") {
				return
			}
		case m, ok := <-events:
			if !ok || !say("event: "+m.name+"\ndata: "+string(m.data)+"\n\n") {
				return
			}
		}
	}
}

// seen notes that somebody is there. The next one who comes can then tell how long nobody was.
func (s *Server) seen() {
	if err := s.core.Tasks.Seen(context.Background()); err != nil {
		s.log.Error("note that somebody is there", "error", err)
	}
}

func (s *Server) servePicture(w http.ResponseWriter, r *http.Request, path string) {
	w.Header().Set("Cache-Control", "private, max-age=600")
	// A drawing is only ever a picture, even if someone opened it as a page.
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
	if name, ok := strings.CutPrefix(path, "/attached/"); ok {
		file, mime, err := s.core.Chat.Image(name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", mime)
		http.ServeFile(w, r, file)
		return
	}
	picture, mime, ok := s.core.Art(r.Context(), strings.TrimSuffix(strings.TrimPrefix(path, "/art/"), ".webp"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", mime)
	_, _ = w.Write(picture) // The client went away if this fails.
}

//go:embed login.html
var loginPage string

var (
	loginTemplate = template.Must(template.New("login").Parse(loginPage))
	statePattern  = regexp.MustCompile(`^[A-Za-z0-9]{16,64}$`)
)

// phoneApps are the only ones that the login page hands a login to.
var phoneApps = []string{"com.questline.app", "com.questline.app.dev"}

// login is the page that the app opens in the user's browser. By the time it is reached, Cloudflare has made
// sure who the user is, and all that is left to do is to hand the proof to the app on the same computer. That
// takes a click, so that no website can cause it.
func login(w http.ResponseWriter, r *http.Request, token string) {
	port, err := strconv.Atoi(r.URL.Query().Get("port"))
	app, state := r.URL.Query().Get("app"), r.URL.Query().Get("state")
	if !(slices.Contains(phoneApps, app) || err == nil && port >= 1024 && port <= 65535) || !statePattern.MatchString(state) {
		http.Error(w, "Open this page from the Questline app.", http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("Content-Security-Policy", fmt.Sprintf("default-src 'none'; style-src 'unsafe-inline'; form-action http://127.0.0.1:%d; frame-ancestors 'none'", port))
	link := ""
	if app != "" {
		// Naming the app keeps any other from answering to the link. What is in it needs no escaping: a token has
		// only letters, digits, dots, dashes and underscores, and so does the rest.
		link = fmt.Sprintf("intent://login#Intent;scheme=questline;package=%s;S.state=%s;S.token=%s;end", app, state, token)
	}
	_ = loginTemplate.Execute(w, map[string]any{"Port": port, "State": state, "Token": token, "Link": template.URL(link)})
}
