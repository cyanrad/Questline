//go:build !android

package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"questline/client"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/updater"
)

const (
	// The app that is started after an update finds these in its environment: whether nobody was looking at the
	// one before it, and the version it was meant to become.
	hiddenEnv, triedEnv = "QUESTLINE_HIDDEN", "QUESTLINE_TRIED"

	// The window has to be closed this many looks in a row before an update restarts the app.
	restEvery, restLooks = 20 * time.Second, 2
)

// installer makes an app out of a downloaded file. Wails moves the files as soon as this app has ended, puts the
// old one back if that fails, and starts whichever is there.
func installer(app *application.App, server *client.Client, hidden func() bool) func(file string) error {
	return func(file string) error {
		next := server.State().Update
		err := app.Updater.Init(updater.Config{CurrentVersion: client.Version, Providers: []updater.Provider{downloaded{}}})
		if err != nil && !errors.Is(err, updater.ErrAlreadyConfigured) {
			return err
		}
		ctx := context.WithValue(context.Background(), fileKey{}, file)
		if _, err := app.Updater.Check(ctx); err != nil {
			return err
		}
		if err := app.Updater.DownloadAndInstall(ctx); err != nil {
			return fmt.Errorf("install version %s: %w", next, err)
		}
		os.Setenv(triedEnv, next)
		if hidden() {
			os.Setenv(hiddenEnv, "1")
		}
		if err := app.Updater.Restart(ctx); err != nil {
			return fmt.Errorf("restart as version %s: %w", next, err)
		}
		return nil
	}
}

// awaitRelease waits until nobody uses a folder any more. The browser in the window ends a little later than its
// app, and until then the next app gets none and can't start. Windows doesn't move a folder with open files.
func awaitRelease(folder string) {
	aside := folder + ".free"
	for range 60 {
		if err := os.Rename(folder, aside); err == nil || errors.Is(err, os.ErrNotExist) {
			break
		}
		time.Sleep(250 * time.Millisecond)
	}
	for range 20 {
		// It is also moved back if an earlier start didn't get to it.
		if err := os.Rename(aside, folder); err == nil || errors.Is(err, os.ErrNotExist) {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
}

// sweep removes the app from before an update. Windows keeps it for as long as it is still ending.
func sweep() {
	exe, err := os.Executable()
	if err != nil {
		return
	}
	folder, name := filepath.Split(exe)
	entries, _ := os.ReadDir(folder)
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), name+".old.") {
			_ = os.Remove(filepath.Join(folder, e.Name())) // The next start tries again.
		}
	}
}

// installAtRest installs updates by itself, but only while nobody has the window open. One that didn't work is
// left to the user, because trying it again and again would restart the app forever.
func installAtRest(ctx context.Context, server *client.Client, updates *client.Updates, hidden func() bool, tried string, failed func(error)) {
	ticker := time.NewTicker(restEvery)
	defer ticker.Stop()
	sweep()
	for looks := 0; ; {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		next := server.State().Update
		if next == "" || next == tried || !hidden() {
			looks = 0
			continue
		}
		if looks++; looks < restLooks {
			continue
		}
		tried = next
		if err := updates.Install(); err != nil {
			failed(err)
		}
	}
}

type fileKey struct{}

// downloaded gives Wails the file that is already here, and was compared with what was released.
type downloaded struct{}

func (downloaded) Name() string { return "downloaded" }

func (downloaded) Check(context.Context, updater.CheckRequest) (*updater.Release, error) {
	return &updater.Release{Artifact: updater.Artifact{Filename: "questline.exe"}}, nil
}

func (downloaded) Download(ctx context.Context, _ *updater.Release, to io.Writer, _ func(written, total int64)) error {
	file, _ := ctx.Value(fileKey{}).(string)
	f, err := os.Open(file)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = io.Copy(to, f)
	return err
}
