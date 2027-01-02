package device

import (
	"context"
	"net"
	"net/http"
	"path/filepath"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"

	"questline/restrictors"
)

const (
	// namesAddress is where Windows asks for the addresses of sites. Nobody else uses this one, whatever else on this
	// computer answers such questions. Restrictors.ps1 has it too.
	namesAddress = "127.39.48.1:53"
	lookEvery    = 250 * time.Millisecond
	// How often to ask the same window to go.
	shutEvery = time.Second
)

// Watch is the helper: it measures and closes what this user has open until the context ends. It runs in the user's
// own desktop, whether or not the app is there. It asks
// every few seconds whether it should leave.
func Watch(ctx context.Context, m *Meter, version string, look func(), leave func() bool) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	listener, err := net.Listen("tcp", Address)
	if err != nil {
		return err // It is running already.
	}
	var network atomic.Bool
	p := newPages(m)
	srv := &http.Server{ReadHeaderTimeout: 3 * time.Second, Handler: status(func() Report {
		return Report{Version: version, Online: m.Online(), Sees: p.seeing(), Network: network.Load(), Policy: m.Policy()}
	}, m.Emergency, look)}
	defer srv.Close()
	stopped := make(chan error, 1)
	go func() { stopped <- srv.Serve(listener) }()
	go m.Run(ctx)
	go func() {
		// Programs are still watched while this doesn't work.
		for ; ctx.Err() == nil; sleep(ctx, 10*time.Second) {
			_ = p.watch(ctx)
		}
	}()
	if c, err := net.ListenPacket("udp4", namesAddress); err == nil {
		defer c.Close()
		names := &Names{meter: m, site: named, ask: askOne(func() []string { return resolvers })}
		go func() { _ = names.Serve(ctx, c) }()
		go func() {
			// Somebody may take it out again.
			for ; ctx.Err() == nil; sleep(ctx, time.Minute) {
				network.Store(networked() || Protected() && setNetwork(ctx) == nil)
			}
		}()
	}
	tick := time.NewTicker(lookEvery)
	defer tick.Stop()
	var shut time.Time
	asked := time.Now()
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case err := <-stopped:
			return err
		case <-tick.C:
		}
		if time.Since(asked) > 10*time.Second {
			if asked = time.Now(); leave() {
				return nil
			}
		}
		used := p.used()
		window, w := front()
		reward := restrictors.Program(w)
		if reward != "" {
			used = append(used, reward)
		}
		m.Use(used...)
		if reward != "" && m.Look(reward) == Closed && time.Since(shut) > shutEvery {
			shut = time.Now()
			putAway(window)
		}
	}
}

func sleep(ctx context.Context, d time.Duration) {
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}

var (
	user32        = windows.NewLazySystemDLL("user32.dll")
	frontWindow   = user32.NewProc("GetForegroundWindow")
	windowProcess = user32.NewProc("GetWindowThreadProcessId")
	windowTitle   = user32.NewProc("GetWindowTextW")
	windowClass   = user32.NewProc("GetClassNameW")
	windowsIn     = user32.NewProc("EnumChildWindows")
	allWindows    = user32.NewProc("EnumWindows")
	windowVisible = user32.NewProc("IsWindowVisible")
	showWindow    = user32.NewProc("ShowWindowAsync")
	postMessage   = user32.NewProc("PostMessageW")
)

// front returns the window that the user has in front of them. There is none while the computer is locked.
func front() (uintptr, restrictors.Window) {
	hwnd, _, _ := frontWindow.Call()
	if hwnd == 0 {
		return 0, restrictors.Window{}
	}
	pid := processOf(hwnd)
	w := restrictors.Window{Program: program(pid), Title: textOf(windowTitle, hwnd), Class: textOf(windowClass, hwnd)}
	if w.Program == "applicationframehost.exe" {
		// Apps from the store sit in a window of Windows itself.
		if inner := guest(hwnd, pid); inner != 0 {
			w.Program = program(inner)
		}
	}
	return hwnd, w
}

func processOf(hwnd uintptr) uint32 {
	var pid uint32
	windowProcess.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	return pid
}

func textOf(proc *windows.LazyProc, hwnd uintptr) string {
	var buf [512]uint16
	n, _, _ := proc.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	return windows.UTF16ToString(buf[:n])
}

func program(pid uint32) string {
	if pid == 0 {
		return ""
	}
	process, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return ""
	}
	defer windows.CloseHandle(process)
	var buf [32768]uint16
	size := uint32(len(buf))
	if windows.QueryFullProcessImageName(process, 0, &buf[0], &size) != nil {
		return ""
	}
	return strings.ToLower(filepath.Base(windows.UTF16ToString(buf[:size])))
}

// Windows only has room for so many callbacks, so there is a single one. Only Watch gets here, one at a time.
var (
	hostPID, guestPID uint32
	findGuest         = syscall.NewCallback(func(child, _ uintptr) uintptr {
		if pid := processOf(child); pid != 0 && pid != hostPID {
			guestPID = pid
			return 0
		}
		return 1
	})
)

func guest(hwnd uintptr, host uint32) uint32 {
	hostPID, guestPID = host, 0
	windowsIn.Call(hwnd, findGuest, 0)
	return guestPID
}

// putAway takes a window out of sight and asks it to close, the way its own button does it, so it can still save.
func putAway(hwnd uintptr) {
	const minimize, closing = 6, 0x10
	showWindow.Call(hwnd, minimize)
	postMessage.Call(hwnd, closing, 0, 0)
}
