package client

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/zalando/go-keyring"
)

// Config is all that a client keeps on this computer: where the server can be found, and whether to start at login.
// Everything else is on the server.
type Config struct {
	// Servers are the addresses to try, the preferred one first.
	Servers   []string `json:"servers"`
	Autostart bool     `json:"autostart"`
	// Server is the one address from before there could be several.
	Server string `json:"server,omitempty"`

	path string
}

func ReadConfig(folder string) (*Config, error) {
	c := &Config{Autostart: true, path: filepath.Join(folder, "client.json")}
	raw, err := os.ReadFile(c.path)
	if errors.Is(err, fs.ErrNotExist) {
		return c, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read the settings: %w", err)
	}
	if err := json.Unmarshal(raw, c); err != nil {
		return nil, fmt.Errorf("read the settings in %s: %w", c.path, err)
	}
	if len(c.Servers) == 0 && c.Server != "" {
		c.Servers = []string{c.Server}
	}
	c.Server = ""
	return c, nil
}

func (c *Config) Save() error {
	raw, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(c.path), 0o700); err != nil {
		return fmt.Errorf("save the settings: %w", err)
	}
	next := c.path + ".new"
	if err := os.WriteFile(next, raw, 0o600); err != nil {
		return fmt.Errorf("save the settings: %w", err)
	}
	if err := os.Rename(next, c.path); err != nil {
		return fmt.Errorf("save the settings: %w", err)
	}
	return nil
}

// Keychain keeps the proof of a login in the keychain of the system, by the host that it is for.
type Keychain struct{ App string }

func (k Keychain) Token(host string) string {
	token, err := keyring.Get(k.App, "access "+host)
	if err != nil {
		return "" // Without one, or without a keychain, the user logs in again.
	}
	return token
}

func (k Keychain) SetToken(host, token string) error {
	if token == "" {
		if err := keyring.Delete(k.App, "access "+host); err != nil && !errors.Is(err, keyring.ErrNotFound) {
			return fmt.Errorf("log out: %w", err)
		}
		return nil
	}
	if err := keyring.Set(k.App, "access "+host, token); err != nil {
		return fmt.Errorf("keep the login in the keychain: %w", err)
	}
	return nil
}
