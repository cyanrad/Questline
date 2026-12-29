// The server of Questline. It keeps everything, does everything, and has no window.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	_ "time/tzdata" // A container rarely knows the time zones of the world.

	"questline/api"
	"questline/core"
	"questline/platform"
)

// version is set when an image is built.
var version = "dev"

// config is all that can be set, and only from the environment. Everything has a default that works.
type config struct {
	listen string
	data   string
	team   string
	aud    string
	// activity is where the records of what the user did are, if there are any.
	activity string
}

func readConfig() (config, error) {
	c := config{
		listen:   os.Getenv("QUESTLINE_LISTEN"),
		data:     os.Getenv("QUESTLINE_DATA"),
		team:     os.Getenv("QUESTLINE_ACCESS_TEAM"),
		aud:      os.Getenv("QUESTLINE_ACCESS_AUD"),
		activity: strings.TrimSpace(os.Getenv("QUESTLINE_ACTIVITY_URL")),
	}
	if c.listen == "" {
		c.listen = ":8080"
	}
	if c.data == "" {
		base, err := os.UserConfigDir()
		if err != nil {
			return c, fmt.Errorf("find a place for the data, or set QUESTLINE_DATA: %w", err)
		}
		c.data = filepath.Join(base, "questline-server")
	}
	return c, nil
}

func main() {
	// The container asks this way whether the server is alive, because there is nothing else in it that could.
	if len(os.Args) > 1 && os.Args[1] == "health" {
		if err := health(); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	log := slog.New(slog.NewTextHandler(os.Stderr, nil))
	if err := run(log); err != nil {
		log.Error("questline stopped", "error", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	c, err := readConfig()
	if err != nil {
		return err
	}
	access, err := api.NewAccess(c.team, c.aud)
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// The address is taken first, so that a second server never gets to the database.
	listener, err := net.Listen("tcp", c.listen)
	if err != nil {
		return err
	}
	events := api.NewEvents()
	game, err := core.Open(ctx, core.Options{Folder: c.data, Emit: events.Emit(), Command: platform.Command, Activity: c.activity})
	if err != nil {
		listener.Close()
		return err
	}
	defer game.Close()
	handler := api.New(game, events, access, log)
	server := &http.Server{Handler: handler, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 2 * time.Minute}
	log.Info("questline is ready", "version", version, "listen", listener.Addr().String(), "data", c.data, "cloudflare", c.team != "", "activity", c.activity != "", "zone", time.Local.String())

	ended := make(chan error, 1)
	go func() { ended <- server.Serve(listener) }()
	select {
	case err := <-ended:
		return err
	case <-ctx.Done():
	}
	log.Info("questline is stopping")
	handler.Close()
	last, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	if err := server.Shutdown(last); err != nil && !errors.Is(err, context.DeadlineExceeded) {
		return err
	}
	return nil
}

func health() error {
	c, err := readConfig()
	if err != nil {
		return err
	}
	_, port, err := net.SplitHostPort(c.listen)
	if err != nil {
		return err
	}
	client := http.Client{Timeout: 4 * time.Second}
	res, err := client.Get("http://" + net.JoinHostPort("127.0.0.1", port) + "/api/health")
	if err != nil {
		return err
	}
	res.Body.Close()
	if res.StatusCode != http.StatusNoContent {
		return fmt.Errorf("the server says %s", res.Status)
	}
	return nil
}
