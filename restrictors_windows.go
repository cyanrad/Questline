package main

import (
	"context"
	"errors"
	"path/filepath"
	"slices"
	"sync/atomic"
	"time"

	"questline/client"
	"questline/restrictors"
	"questline/restrictors/device"
)

// An update of the helper waits until nothing restricted was around for quietFor, but no longer than waitFor. Until
// Windows has started it again, which takes a minute at most, sites stay closed.
const quietFor, waitFor = 20 * time.Second, 10 * time.Minute

// computer is this one, for client.LocalRules.
type computer struct{}

func (computer) Status(ctx context.Context) client.Helper {
	if !production {
		return client.Helper{State: client.HelperNone}
	}
	report, err := device.Ask(ctx)
	switch {
	case err != nil:
		return client.Helper{State: client.HelperOff}
	case !report.Online:
		return client.Helper{State: client.HelperOffline, Network: report.Network}
	}
	return client.Helper{State: client.HelperOn, Network: report.Network}
}

var errRelease = errors.New("install the Windows release first")

func (computer) Policy(ctx context.Context) (restrictors.Policy, error) {
	if !production {
		return restrictors.Policy{}, errRelease
	}
	report, err := device.Ask(ctx)
	return report.Policy, err
}

func (computer) Emergency(ctx context.Context) error {
	if !production {
		return errRelease
	}
	return device.Emergency(ctx)
}

// Refresh has the helper look for the version that this app has already, instead of waiting for its own time.
func (computer) Refresh(ctx context.Context) {
	for range 5 {
		report, err := device.Ask(ctx)
		if !production || client.Version == "" || err != nil || report.Version == client.Version {
			return
		}
		_ = device.LookForUpdate(ctx) // It looks by itself later.
		time.Sleep(90 * time.Second)
	}
}

func (computer) Enable(ctx context.Context) error {
	if !production {
		return errRelease
	}
	return device.Enable(ctx)
}

// setUpRestrictors is what an administrator was asked for.
func setUpRestrictors(username string) error { return device.Install(context.Background(), username) }

// runRestrictors is the helper. It uses the address and the login of the app, which may change at any time.
func runRestrictors() error {
	folder, err := settingsFolder()
	if err != nil {
		return err
	}
	var server atomic.Pointer[client.Client]
	var used []string
	connect := func() {
		config, err := client.ReadConfig(folder)
		if err != nil {
			if server.Load() != nil {
				return // The settings are being written right now, or the next look finds them.
			}
			// Broken settings are no way out. Without a server it goes by what it remembers.
			config = client.NewConfig(folder)
		}
		// A new one each time also reads the login again. It keeps the address until a better one answers.
		c := client.New(config, client.Keychain{App: appName}, nil, func(string, any) {})
		choose := func() {
			ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
			defer cancel()
			c.SelectServer(ctx)
			server.Store(c)
		}
		if server.Load() == nil || !slices.Equal(used, config.Servers) {
			server.Store(c)
		}
		used = config.Servers
		go choose()
	}
	connect()
	go func() {
		for range time.Tick(15 * time.Second) {
			connect()
		}
	}()
	// Where the user can't change what it remembers, if it is installed.
	home := folder
	if device.Protected() {
		if home, err = device.Home(); err != nil {
			return err
		}
	}
	m := device.NewMeter(filepath.Join(home, "restrictors.json"), func(ctx context.Context, spans []restrictors.Span) (restrictors.Policy, error) {
		return server.Load().Meter(ctx, spans)
	})
	look, leave := func() {}, func() bool { return false }
	if production && device.Protected() {
		// It takes newer versions from where they are released, and never from the app, which anybody can change.
		updates := client.NewUpdates(server.Load(), home, "questline.exe", nil)
		go updates.Run(context.Background(), func(error) {}) // It looks again later.
		look = updates.Wake
		var since time.Time
		leave = func() bool {
			file := updates.Ready()
			if file == "" {
				since = time.Time{}
				return false
			}
			if since.IsZero() {
				since = time.Now()
			}
			return (m.Idle(quietFor) || time.Since(since) > waitFor) && device.Replace(file) == nil // Windows starts the new one.
		}
	}
	return device.Watch(context.Background(), m, client.Version, look, leave)
}
