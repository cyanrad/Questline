package main

import (
	"context"
	"net"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
	"unsafe"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"golang.org/x/sys/windows"
	"questline/client"
)

const extensionOrigin = "chrome-extension://fkdljbgfchglaihcpkknjijchmhpimde"

type website struct {
	ID    int64    `json:"id"`
	Sites []string `json:"sites"`
	Open  bool     `json:"open"`
}

type browsers struct {
	sync.Mutex
	sites  []website
	active map[*websocket.Conn]int64
	online bool
}

// Each browser reports just the currently focused rule. Only the bundled
// extension can open a socket from a browser, and it never gets the login.
func (b *browsers) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/status" && r.Method == "GET" && r.Host == "127.0.0.1:39481" {
		b.Lock()
		state := "apps"
		if len(b.active) > 0 {
			state = "browser"
		}
		if !b.online {
			state = "offline"
		}
		b.Unlock()
		_, _ = w.Write([]byte(state))
		return
	}
	if r.Header.Get("Origin") != extensionOrigin || r.URL.Path != "/sites" || r.Host != "127.0.0.1:39481" {
		http.Error(w, "Questline extension only", http.StatusForbidden)
		return
	}
	c, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: []string{extensionOrigin}})
	if err != nil {
		return
	}
	defer c.CloseNow()
	c.SetReadLimit(64)
	defer func() { b.Lock(); delete(b.active, c); b.Unlock() }()
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		b.Lock()
		sites := b.sites
		b.Unlock()
		ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
		var id int64
		err = wsjson.Write(ctx, c, sites)
		if err == nil {
			err = wsjson.Read(ctx, c, &id)
		}
		cancel()
		if err != nil {
			return
		}
		b.Lock()
		if !slices.ContainsFunc(sites, func(s website) bool { return s.ID == id && s.Open }) {
			id = 0
		}
		b.active[c] = id
		b.Unlock()
		<-tick.C
	}
}

func (b *browsers) apply(p client.Policy) {
	sites := []website{}
	for _, r := range p.Rules {
		if len(r.Sites) > 0 {
			sites = append(sites, website{r.ID, r.Sites, r.LeftMS > 0 || p.EmergencyUntil > p.Now})
		}
	}
	b.Lock()
	b.sites = sites
	b.online = p.Online
	b.Unlock()
}

func (b *browsers) current() []int64 {
	var ids []int64
	b.Lock()
	defer b.Unlock()
	for _, id := range b.active {
		if id > 0 && !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	return ids
}

// This runs in the signed-in user's desktop, independently of the tray.
func runRestrictors() error {
	folder, err := settingsFolder()
	if err != nil {
		return err
	}
	listener, err := net.Listen("tcp", "127.0.0.1:39481")
	if err != nil {
		return err
	}
	b := &browsers{active: map[*websocket.Conn]int64{}}
	srv := &http.Server{Handler: b, ReadHeaderTimeout: 3 * time.Second}
	defer srv.Close()
	var g *client.Guard
	var servers []string
	var refresh time.Time
	var p client.Policy
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	stopped := make(chan error, 1)
	for {
		if time.Now().After(refresh) {
			config, err := client.ReadConfig(folder)
			if err != nil {
				return err
			}
			c := client.New(config, client.Keychain{App: appName}, nil, func(string, any) {})
			if g == nil || !slices.Equal(servers, config.Servers) {
				g = client.NewGuard(c, folder)
				servers = config.Servers
				p = g.Sync(context.Background(), nil)
				b.apply(p)
				if refresh.IsZero() {
					go func() { stopped <- srv.Serve(listener) }()
				}
			} else {
				g.SetServer(c)
			}
			go func() {
				ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
				defer cancel()
				c.SelectServer(ctx)
			}()
			refresh = time.Now().Add(15 * time.Second)
		}
		ids := b.current()
		if id := foreground(p); id > 0 {
			ids = append(ids, id)
		}
		p = g.Sync(context.Background(), ids)
		b.apply(p)
		select {
		case err := <-stopped:
			return err
		case <-tick.C:
		}
	}
}

var (
	user32        = windows.NewLazySystemDLL("user32.dll")
	frontWindow   = user32.NewProc("GetForegroundWindow")
	windowProcess = user32.NewProc("GetWindowThreadProcessId")
	minimize      = user32.NewProc("ShowWindowAsync")
	postMessage   = user32.NewProc("PostMessageW")
)

// Only address a foreground desktop window. Give the app its normal close
// request, so it can still prompt to save. Never terminate a process.
func foreground(p client.Policy) int64 {
	if p.Now < p.EmergencyUntil || !slices.ContainsFunc(p.Rules, func(r client.Rule) bool { return len(r.Windows) > 0 }) {
		return 0
	}
	hwnd, _, _ := frontWindow.Call()
	if hwnd == 0 {
		return 0
	}
	var pid uint32
	windowProcess.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	if pid == 0 || pid == windows.GetCurrentProcessId() {
		return 0
	}
	process, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return 0
	}
	defer windows.CloseHandle(process)
	var buf [32768]uint16
	size := uint32(len(buf))
	if windows.QueryFullProcessImageName(process, 0, &buf[0], &size) != nil {
		return 0
	}
	path := strings.ToLower(windows.UTF16ToString(buf[:size]))
	root, err := windows.GetWindowsDirectory()
	if err != nil || strings.HasPrefix(path, strings.ToLower(root)+"\\") {
		return 0
	}
	name := filepath.Base(path)
	for _, r := range p.Rules {
		if !slices.Contains(r.Windows, name) {
			continue
		}
		if r.LeftMS > 0 {
			return r.ID
		}
		if current, _, _ := frontWindow.Call(); current == hwnd {
			minimize.Call(hwnd, 6)             // SW_MINIMIZE
			postMessage.Call(hwnd, 0x10, 0, 0) // WM_CLOSE
		}
		break
	}
	return 0
}
