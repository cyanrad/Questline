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

	"questline/core"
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

	c, err = core.Open(ctx, filepath.Join(folder, "questline.db"), func(name string, data any) {
		app.Event.Emit(name, data)
	})
	if err != nil {
		return err
	}
	defer c.Close()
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

// serveArt answers for the pictures of the home. They come from the core, because what is in the catalog may
// one day be made while the app is running. The core isn't open yet when the app is put together.
func serveArt(c func() *core.Core) application.Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			name, ok := strings.CutPrefix(r.URL.Path, "/art/")
			if !ok || c() == nil {
				next.ServeHTTP(w, r)
				return
			}
			w.Header().Set("Content-Type", "image/webp")
			w.Header().Set("Cache-Control", "private, max-age=600")
			http.ServeFileFS(w, r, c().Home.Art(), name)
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
