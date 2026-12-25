package client

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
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

// NewConfig is what a client starts with.
func NewConfig(folder string) *Config {
	return &Config{Autostart: true, path: filepath.Join(folder, "client.json")}
}

func ReadConfig(folder string) (*Config, error) {
	c := NewConfig(folder)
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
