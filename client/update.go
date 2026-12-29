package client

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// These are set when a release is built. Without a version there is nothing to compare, and so no updates.
var (
	Version  string
	releases = "https://github.com/cyanrad/Questline/releases"
)

const (
	// How often to look for a newer release.
	updateEvery = 10 * time.Minute
	// How long a look counts when somebody comes back to the app.
	updateFresh = time.Minute
	// How long a download may take.
	updateTime = 20 * time.Minute
	// An app is far smaller than this.
	maxUpdate = 500 << 20
)

// release is what latest.json says, which is part of every release.
type release struct {
	Version string `json:"version"`
	Tag     string `json:"tag"`
	// Files maps their names to their SHA-256.
	Files map[string]string `json:"files"`
}

var versionPattern = regexp.MustCompile(`^\d{1,9}(\.\d{1,9}){0,3}$`)

// newer compares versions such as 0.1.12.
func newer(a, b string) bool {
	x, y := strings.Split(a, "."), strings.Split(b, ".")
	for i := range max(len(x), len(y)) {
		var m, n int
		if i < len(x) {
			m, _ = strconv.Atoi(x[i])
		}
		if i < len(y) {
			n, _ = strconv.Atoi(y[i])
		}
		if m != n {
			return m > n
		}
	}
	return false
}

// Updates looks for newer releases of this app and downloads them. Installing one is up to the system.
type Updates struct {
	client *Client
	// folder holds what was downloaded, and nothing else. A file only gets its name when it is complete.
	folder string
	// asset is what the app is called in a release.
	asset   string
	install func(file string) error
	http    *http.Client
	wake    chan struct{}

	mu sync.Mutex
	// ready is the file of the version that the state announces.
	ready string
	// looked is when it last looked, by the clock on the wall, because any other stands still while a phone sleeps.
	looked time.Time
}

// NewUpdates needs to know how a downloaded file is installed. That is nil where the screen takes care of it.
func NewUpdates(c *Client, folder, asset string, install func(file string) error) *Updates {
	u := &Updates{client: c, folder: filepath.Join(folder, "update"), asset: asset, install: install, http: &http.Client{}, wake: make(chan struct{}, 1)}
	c.updates = u
	return u
}

// Run looks for updates until the context ends.
func (u *Updates) Run(ctx context.Context, failed func(error)) {
	if !versionPattern.MatchString(Version) {
		return
	}
	for ctx.Err() == nil {
		if err := u.look(ctx); err != nil && ctx.Err() == nil {
			failed(err)
		}
		timer := time.NewTimer(updateEvery)
		select {
		case <-ctx.Done():
		case <-u.wake:
		case <-timer.C:
		}
		timer.Stop()
	}
}

// Wake looks again unless it just did, because somebody is looking at the app now. The timer isn't enough: it
// stands still while a computer or a phone sleeps.
func (u *Updates) Wake() {
	u.mu.Lock()
	due := time.Since(u.looked) > updateFresh
	u.mu.Unlock()
	if due {
		select {
		case u.wake <- struct{}{}:
		default:
		}
	}
}

// Ready returns the file of a newer version, or nothing if there is none.
func (u *Updates) Ready() string {
	u.mu.Lock()
	defer u.mu.Unlock()
	return u.ready
}

// Install replaces the app with the version that is ready.
func (u *Updates) Install() error {
	file := u.Ready()
	if file == "" || u.install == nil {
		return errors.New("there is no update")
	}
	return u.install(file)
}

func (u *Updates) look(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, updateTime)
	defer cancel()
	u.mu.Lock()
	u.looked = time.Now().Round(0)
	u.mu.Unlock()
	next, err := u.latest(ctx)
	if err != nil {
		return fmt.Errorf("look for an update: %w", err)
	}
	if !newer(next.Version, Version) {
		u.offer("", "")
		return u.clear("")
	}
	sum, err := hex.DecodeString(next.Files[u.asset])
	if err != nil || len(sum) != sha256.Size {
		return fmt.Errorf("release %s has no %s", next.Version, u.asset)
	}
	name := next.Version + "-" + u.asset
	file := filepath.Join(u.folder, name)
	// It may be there from before the app was closed.
	if !same(file, sum) {
		if err := u.download(ctx, releases+"/download/"+url.PathEscape(next.Tag)+"/"+url.PathEscape(u.asset), file, sum); err != nil {
			return fmt.Errorf("download version %s: %w", next.Version, err)
		}
	}
	u.offer(file, next.Version)
	return u.clear(name)
}

func (u *Updates) latest(ctx context.Context) (release, error) {
	var r release
	body, err := u.get(ctx, releases+"/latest/download/latest.json")
	if err != nil {
		return r, err
	}
	defer body.Close()
	if err := json.NewDecoder(io.LimitReader(body, 64<<10)).Decode(&r); err != nil {
		return r, err
	}
	if !versionPattern.MatchString(r.Version) || r.Tag == "" {
		return r, errors.New("the latest release doesn't say which version it is")
	}
	return r, nil
}

func (u *Updates) get(ctx context.Context, address string) (io.ReadCloser, error) {
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, err
	}
	res, err := u.http.Do(r)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		res.Body.Close()
		return nil, errors.New(res.Status)
	}
	return res.Body, nil
}

func (u *Updates) download(ctx context.Context, address, file string, sum []byte) error {
	body, err := u.get(ctx, address)
	if err != nil {
		return err
	}
	defer body.Close()
	if err := os.MkdirAll(u.folder, 0o700); err != nil {
		return err
	}
	part := file + ".part"
	if err := write(part, io.LimitReader(body, maxUpdate)); err != nil {
		return err
	}
	if !same(part, sum) {
		return errors.New("what arrived isn't what was released")
	}
	return os.Rename(part, file)
}

func write(file string, from io.Reader) error {
	f, err := os.OpenFile(file, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	_, err = io.Copy(f, from)
	return errors.Join(err, f.Sync(), f.Close())
}

// same tells whether a file is there and has this SHA-256.
func same(file string, sum []byte) bool {
	f, err := os.Open(file)
	if err != nil {
		return false
	}
	defer f.Close()
	h := sha256.New()
	_, err = io.Copy(h, f)
	return err == nil && string(h.Sum(nil)) == string(sum)
}

// clear removes every download except one.
func (u *Updates) clear(except string) error {
	entries, err := os.ReadDir(u.folder)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	for _, e := range entries {
		if e.Name() != except {
			err = errors.Join(err, os.Remove(filepath.Join(u.folder, e.Name())))
		}
	}
	return err
}

// offer tells the screen which version is ready.
func (u *Updates) offer(file, version string) {
	u.mu.Lock()
	u.ready = file
	u.mu.Unlock()
	c := u.client
	c.mu.Lock()
	changed := c.state.Update != version
	c.state.Update = version
	state := c.state
	c.mu.Unlock()
	if changed {
		c.emit(Event, state)
	}
}
