// Questline on a phone: the same window onto the server. What it needs from Android is in build/android.
package main

import (
	"context"
	"net/http"
	"path/filepath"
	"strings"

	"questline/client"
	"questline/restrictors/device"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// linkEvent says that the browser opened the app with a login, which is waiting in the vault under linkKey.
const linkEvent, linkKey = "link", "link"

// On Android the app is a library, and this is how it is started.
func init() { application.RegisterAndroidMain(main) }

func main() {
	folder := application.Android.StoragePath()
	config, broken := client.ReadConfig(folder)
	if broken != nil {
		// Nobody can repair a file on a phone, and all that is lost is the address of the server.
		config = client.NewConfig(folder)
	}
	var app *application.App
	server := client.New(config, vault{}, nil, func(name string, data any) { app.Event.Emit(name, data) })
	connection := client.NewPhoneConnection(server, func(url string) error { application.Android.OpenURL(url); return nil }, instanceID)

	updates := client.NewUpdates(server, folder, "questline.apk", nil) // Installer.java takes it from there.

	// It also runs when nobody opened the app, for the services that watch the screen and the network.
	meter := device.NewMeter(filepath.Join(folder, "restrictors.json"), server.Meter)
	go meter.Run(context.Background())

	// Only a bug could keep this from working, and then there is nothing to go on with.
	phone, err := device.NewPhone(meter)
	if err != nil {
		panic(err)
	}

	app = application.New(application.Options{
		Name:        appName,
		Description: "Work, as a game",
		Assets: application.AssetOptions{Handler: application.AssetFileServerFS(assets), Middleware: func(next http.Handler) http.Handler {
			return phone.Middleware(server.Middleware(next))
		}},
		Services: []application.Service{application.NewService(connection)},
	})
	if broken != nil {
		app.Logger.Error("start with new settings", "error", broken)
	}
	takeLogin := func() {
		link, _, err := application.Android.SecureGet(linkKey)
		if err == nil && link != "" {
			state, token, _ := strings.Cut(link, " ")
			if err = application.Android.SecureDelete(linkKey); err == nil {
				err = connection.Handover(state, token)
			}
		}
		if err != nil {
			app.Logger.Error("take the login from the browser", "error", err)
		}
	}
	app.Event.On(linkEvent, func(*application.CustomEvent) { takeLogin() })
	app.Event.OnApplicationEvent(events.Android.ActivityResumed, func(*application.ApplicationEvent) {
		server.Wake()
		updates.Wake()
	})
	app.Event.OnApplicationEvent(events.Android.NetworkChanged, func(*application.ApplicationEvent) { server.Moved() })
	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		takeLogin()
		go server.Run(context.Background())
		go updates.Run(context.Background(), func(err error) { app.Logger.Error("update", "error", err) })
	})
	app.Window.NewWithOptions(application.WebviewWindowOptions{Title: appName, URL: "/"})
	if err := app.Run(); err != nil {
		app.Logger.Error("questline stopped", "error", err)
	}
}

// vault keeps logins encrypted with a key that never leaves the phone's secure hardware.
type vault struct{}

func (vault) Token(host string) string {
	token, _, err := application.Android.SecureGet("access " + host)
	if err != nil {
		return "" // The user logs in again.
	}
	return token
}

func (vault) SetToken(host, token string) error {
	if token == "" {
		return application.Android.SecureDelete("access " + host)
	}
	return application.Android.SecureSet("access "+host, token)
}
