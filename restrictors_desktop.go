//go:build !android

package main

import (
	"context"
	"embed"
	"errors"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"questline/platform"
)

//go:embed build/windows/Restrictors.ps1 browser/manifest.json browser/guard.mjs browser/sites.mjs browser/locked.html
var setupFiles embed.FS

// LocalRules is device setup only. A server or robot cannot enable this task.
type LocalRules struct{}

func (*LocalRules) Status(ctx context.Context) string {
	if runtime.GOOS != "windows" || !production {
		return "preview"
	}
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "GET", "http://127.0.0.1:39481/status", nil)
	res, err := (&http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}).Do(req)
	if err != nil {
		return "off"
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(res.Body, 32))
	switch string(body) {
	case "apps", "browser", "offline":
		return string(body)
	}
	return "off"
}

func extract(folder string) error {
	if err := os.MkdirAll(filepath.Join(folder, "browser"), 0700); err != nil {
		return err
	}
	for _, name := range []string{"build/windows/Restrictors.ps1", "browser/manifest.json", "browser/sites.mjs", "browser/guard.mjs", "browser/locked.html"} {
		data, err := setupFiles.ReadFile(name)
		if err != nil {
			return err
		}
		if err = os.WriteFile(filepath.Join(folder, strings.TrimPrefix(name, "build/windows/")), data, 0600); err != nil {
			return err
		}
	}
	return nil
}

func (*LocalRules) Enable(ctx context.Context) error {
	if runtime.GOOS != "windows" || !production {
		return errors.New("install the Windows release first")
	}
	folder, err := settingsFolder()
	if err != nil {
		return err
	}
	if err = extract(folder); err != nil {
		return err
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	command := platform.Command(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-File", filepath.Join(folder, "Restrictors.ps1"), "-Questline", exe)
	if err = command.Run(); err != nil {
		return errors.New("Windows could not register Questline Restrictors. Check the task and script permissions")
	}
	return nil
}

func (*LocalRules) Extension() error {
	if runtime.GOOS != "windows" || !production {
		return errors.New("install the Windows release first")
	}
	folder, err := settingsFolder()
	if err != nil {
		return err
	}
	if err = extract(folder); err != nil {
		return err
	}
	cmd := exec.Command("explorer.exe", filepath.Join(folder, "browser"))
	if err = cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}
