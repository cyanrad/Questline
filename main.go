//go:build !android

// Questline on the desktop: a window onto the server. It keeps no data, and does nothing but show and ask.
package main

import (
	"context"
	_ "embed"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"questline/client"
	"questline/platform"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed build/tray.png
var trayIcon []byte

// hiddenFlag starts Questline in the tray. Login launches use it.
const hiddenFlag = "--hidden"

// setupFlag installs the restrictors, as an administrator. See device.Enable.
const setupFlag = "--restrictors-setup"

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--restrictors" {
		if err := runRestrictors(); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if len(os.Args) == 3 && os.Args[1] == setupFlag {
		if err := setUpRestrictors(os.Args[2]); err != nil {
			platform.ShowFatal(appName, err.Error())
			os.Exit(1)
		}
		return
	}
	if err := run(); err != nil {
		platform.ShowFatal(appName, err.Error())
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	var app *application.App
	var window *application.WebviewWindow

	show := func() {
		if window == nil {
			return
		}
		if window.IsMinimised() {
			window.UnMinimise()
		}
		window.Show().Focus()
	}

	folder, err := settingsFolder()
	if err != nil {
		return err
	}
	config, err := client.ReadConfig(folder)
	if err != nil {
		return err
	}
	server := client.New(config, client.Keychain{App: appName}, platform.Uptime, func(name string, data any) { app.Event.Emit(name, data) })

	hidden := func() bool { return window == nil || !window.IsVisible() }
	updates := client.NewUpdates(server, folder, "questline.exe", func(file string) error { return installer(app, server, hidden)(file) })
	startHidden, tried := slices.Contains(os.Args[1:], hiddenFlag) || os.Getenv(hiddenEnv) != "", os.Getenv(triedEnv)

	app = application.New(application.Options{
		Name:        appName,
		Description: "Work, as a game",
		Assets:      application.AssetOptions{Handler: application.AssetFileServerFS(assets), Middleware: server.Middleware},
		Services: []application.Service{
			application.NewService(client.NewConnection(server, openBrowser(func(url string) error { return app.Browser.OpenURL(url) }))),
			application.NewService(client.NewLocalRules(computer{})),
		},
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
	// Only now, because the process that installs an update gets no further than New, and passes them on.
	os.Unsetenv(hiddenEnv)
	os.Unsetenv(triedEnv)
	if tried != "" {
		awaitRelease(filepath.Join(folder, "webview"))
	}
	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		failed := func(err error) { app.Logger.Error("update", "error", err) }
		go server.Run(ctx)
		go updates.Run(ctx, failed)
		go installAtRest(ctx, server, updates, hidden, tried, failed)
		go computer{}.Refresh(ctx)
	})

	window = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            appName,
		Width:            1180,
		Height:           740,
		MinWidth:         860,
		MinHeight:        560,
		Frameless:        true,
		Hidden:           startHidden,
		BackgroundColour: application.NewRGB(24, 24, 27), // --bg of the default theme, so there is no white flash.
		URL:              "/",
	})
	window.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		window.Hide()
		e.Cancel()
	})
	window.OnWindowEvent(events.Common.WindowFocus, func(*application.WindowEvent) { updates.Wake() })

	if err := syncAutostart(app, config.Autostart); err != nil {
		app.Logger.Error("start at login", "error", err)
	}

	menu := app.NewMenu()
	menu.Add("Open").OnClick(func(*application.Context) { show() })
	menu.AddCheckbox("Start at login", config.Autostart).OnClick(func(click *application.Context) {
		if err := server.SetAutostart(click.ClickedMenuItem().Checked()); err != nil {
			app.Logger.Error("save start at login", "error", err)
			return
		}
		if err := syncAutostart(app, click.ClickedMenuItem().Checked()); err != nil {
			app.Logger.Error("start at login", "error", err)
		}
	})
	menu.AddSeparator()
	menu.Add("Quit").OnClick(func(*application.Context) { app.Quit() })

	tray := app.SystemTray.New()
	tray.SetIcon(trayIcon)
	tray.SetTooltip(strings.TrimSpace(appName + " " + client.Version))
	tray.SetMenu(menu)
	tray.OnClick(show)

	return app.Run()
}

// settingsFolder is where the little is that the app keeps on this computer.
func settingsFolder() (string, error) {
	if override := settingsFolderOverride(); override != "" {
		return override, nil
	}
	base, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("find the folder for the settings: %w", err)
	}
	return filepath.Join(base, appName), nil
}

// syncAutostart makes the OS registration match the preference. Dev builds never register.
func syncAutostart(app *application.App, on bool) error {
	if !production {
		return nil
	}
	if on {
		return app.Autostart.EnableWithOptions(application.AutostartOptions{Arguments: []string{hiddenFlag}})
	}
	return app.Autostart.Disable()
}
