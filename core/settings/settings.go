// Package settings stores small preferences as JSON values.
package settings

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"questline/core/store"
)

const (
	keyUI        = "ui"
	keyAutostart = "autostart"
)

// UI is presentation state the frontend owns.
type UI struct {
	Theme  string            `json:"theme"`
	Layout string            `json:"layout"`
	Sort   map[string]string `json:"sort"` // Task status to sort key.
}

type Service struct{ db *store.Store }

func New(db *store.Store) *Service { return &Service{db: db} }

func (s *Service) UI(ctx context.Context) (UI, error) {
	ui := UI{Theme: "steel", Layout: "default"}
	err := s.get(ctx, keyUI, &ui)
	if ui.Sort == nil {
		ui.Sort = map[string]string{}
	}
	return ui, err
}

func (s *Service) SaveUI(ctx context.Context, ui UI) error { return s.set(ctx, keyUI, ui) }

// Autostart reports whether Questline should start at login. It defaults to on.
func (s *Service) Autostart(ctx context.Context) (bool, error) {
	on := true
	err := s.get(ctx, keyAutostart, &on)
	return on, err
}

func (s *Service) SetAutostart(ctx context.Context, on bool) error {
	return s.set(ctx, keyAutostart, on)
}

func (s *Service) get(ctx context.Context, key string, into any) error {
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT value FROM settings WHERE key = ?`, key).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read setting %s: %w", key, err)
	}
	return json.Unmarshal([]byte(raw), into)
}

func (s *Service) set(ctx context.Context, key string, value any) error {
	raw, err := json.Marshal(value)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `
		INSERT INTO settings (key, value) VALUES (?, ?)
		ON CONFLICT (key) DO UPDATE SET value = excluded.value`, key, string(raw))
	if err != nil {
		return fmt.Errorf("save setting %s: %w", key, err)
	}
	return nil
}
