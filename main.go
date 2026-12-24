package main

import (
	"context"
	"embed"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"questline/core"
	"questline/core/tasks"
	"questline/platform"
	"questline/services"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/tray.png
var trayIcon []byte

// hiddenFlag starts Questline in the tray. Login launches use it.
const hiddenFlag = "--hidden"

func main() {
	if err := run(); err != nil {
		platform.ShowFatal(appName, err.Error())
		os.Exit(1)
	}
}

func run() error {
	ctx := context.Background()
	var app *application.App
	var window *application.WebviewWindow
	var c *core.Core

	show := func() {
		if window == nil {
			return
		}
		if window.IsMinimised() {
			window.UnMinimise()
		}
		window.Show().Focus()
	}

	folder, err := dataFolder()
	if err != nil {
		return err
	}

	// The core opens after the single-instance check inside application.New, so a second
	// launch never touches the database.
	app = application.New(application.Options{
		Name:        appName,
		Description: "Work, as a game",
		Assets:      application.AssetOptions{Handler: application.AssetFileServerFS(assets), Middleware: serveArt(func() *core.Core { return c })},
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID:               instanceID,
			OnSecondInstanceLaunch: func(application.SecondInstanceData) { show() },
		},
		Windows: application.WindowsOptions{
			DisableQuitOnLastWindowClosed: true,
			AdditionalBrowserArgs:         browserArgs(),
			WebviewUserDataPath:           filepath.Join(folder, "webview"),
		},
	})

	c, err = core.Open(ctx, core.Options{
		Folder:  folder,
		Emit:    func(name string, data any) { app.Event.Emit(name, data) },
		Vault:   appName,
		Command: platform.Command,
	})
	if err != nil {
		return err
	}
	defer c.Close()
	stopWatching := watchSleep(app, c)
	defer stopWatching()
	for _, s := range services.All(c) {
		app.RegisterService(s)
	}

	window = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            appName,
		Width:            1180,
		Height:           740,
		MinWidth:         860,
		MinHeight:        560,
		Frameless:        true,
		Hidden:           slices.Contains(os.Args[1:], hiddenFlag),
		BackgroundColour: application.NewRGB(24, 24, 27), // --bg of the default theme, so there is no white flash.
		URL:              "/",
	})
	window.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		window.Hide()
		e.Cancel()
	})

	startAtLogin, err := syncAutostart(ctx, app, c)
	if err != nil {
		app.Logger.Error("start at login", "error", err)
	}

	menu := app.NewMenu()
	menu.Add("Open").OnClick(func(*application.Context) { show() })
	menu.AddCheckbox("Start at login", startAtLogin).OnClick(func(click *application.Context) {
		if err := c.Settings.SetAutostart(ctx, click.ClickedMenuItem().Checked()); err != nil {
			app.Logger.Error("save start at login", "error", err)
			return
		}
		if _, err := syncAutostart(ctx, app, c); err != nil {
			app.Logger.Error("start at login", "error", err)
		}
	})
	menu.AddSeparator()
	menu.Add("Quit").OnClick(func(*application.Context) { app.Quit() })

	tray := app.SystemTray.New()
	tray.SetIcon(trayIcon)
	tray.SetTooltip(appName)
	tray.SetMenu(menu)
	tray.OnClick(show)

	return app.Run()
}

// watchSleep keeps the timers from counting the time that the computer sleeps, until it is told to stop.
func watchSleep(app *application.App, c *core.Core) (stop func()) {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	beat := func() {
		total, slept := platform.Uptime()
		err := c.Tasks.Beat(ctx, tasks.Beat{At: time.Now().UnixMilli(), Uptime: total.Milliseconds(), Slept: slept.Milliseconds()})
		if err != nil && ctx.Err() == nil {
			app.Logger.Error("watch for sleep", "error", err)
		}
	}
	// The first one looks back at the time the app was closed, before anything shows a timer.
	beat()
	go func() {
		defer close(done)
		tick := time.NewTicker(tasks.BeatEvery)
		defer tick.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
				beat()
			}
		}
	}()
	return func() {
		cancel()
		<-done
	}
}

// serveArt answers for the pictures of the home and for those attached to a message. They come from the core,
// because the robot draws new ones while the app is running. The core isn't open yet when the app is put together.
func serveArt(c func() *core.Core) application.Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if c() == nil {
				next.ServeHTTP(w, r)
				return
			}
			w.Header().Set("Cache-Control", "private, max-age=600")
			w.Header().Set("X-Content-Type-Options", "nosniff")
			// A drawing is only ever a picture, even if someone opened it as a page.
			w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
			if name, ok := strings.CutPrefix(r.URL.Path, "/attached/"); ok {
				path, mime, err := c().Chat.Image(name)
				if err != nil {
					http.NotFound(w, r)
					return
				}
				w.Header().Set("Content-Type", mime)
				http.ServeFile(w, r, path)
				return
			}
			if name, ok := strings.CutPrefix(r.URL.Path, "/art/"); ok {
				picture, mime, ok := c().Art(r.Context(), strings.TrimSuffix(name, ".webp"))
				if !ok {
					http.NotFound(w, r)
					return
				}
				w.Header().Set("Content-Type", mime)
				_, _ = w.Write(picture) // The page went away if this fails.
				return
			}
			for _, name := range []string{"Cache-Control", "X-Content-Type-Options", "Content-Security-Policy"} {
				w.Header().Del(name)
			}
			next.ServeHTTP(w, r)
		})
	}
}

func dataFolder() (string, error) {
	if override := dataFolderOverride(); override != "" {
		return override, nil
	}
	base, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("find the app data folder: %w", err)
	}
	return filepath.Join(base, appName), nil
}

// syncAutostart makes the OS registration match the saved preference. Dev builds never register.
func syncAutostart(ctx context.Context, app *application.App, c *core.Core) (bool, error) {
	on, err := c.Settings.Autostart(ctx)
	if err != nil || !production {
		return on, err
	}
	if on {
		return on, app.Autostart.EnableWithOptions(application.AutostartOptions{Arguments: []string{hiddenFlag}})
	}
	return on, app.Autostart.Disable()
}
