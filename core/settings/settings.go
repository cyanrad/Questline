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
	keyUI = "ui"
	// KeyAgent is who the user talks to, and KeyQuick who does small jobs for them.
	KeyAgent = "agent"
	KeyQuick = "quick-agent"
	keyData  = "data"
)

// DefaultTheme is the one everybody starts with.
const DefaultTheme = "steel"

// UI is how the user likes things to look.
type UI struct {
	Theme  string            `json:"theme"`
	Layout string            `json:"layout"`
	Medal  string            `json:"medal"`  // The medal being worn, or none.
	Sort   map[string]string `json:"sort"`   // Task status to sort key.
	Hidden []string          `json:"hidden"` // Verticals left out of the task and project pages.
}

type Service struct{ db *store.Store }

func New(db *store.Store) *Service { return &Service{db: db} }

func ReadUI(ctx context.Context, q store.Querier) (UI, error) {
	ui := UI{Theme: DefaultTheme, Layout: "default"}
	err := get(ctx, q, keyUI, &ui)
	if ui.Sort == nil {
		ui.Sort = map[string]string{}
	}
	if ui.Hidden == nil {
		ui.Hidden = []string{}
	}
	return ui, err
}

// EditUI changes some of the look as part of a larger change.
func EditUI(ctx context.Context, tx *sql.Tx, edit func(*UI)) error {
	ui, err := ReadUI(ctx, tx)
	if err != nil {
		return err
	}
	edit(&ui)
	return set(ctx, tx, keyUI, ui)
}

func (s *Service) SaveSort(ctx context.Context, sort map[string]string) error {
	return s.db.Tx(ctx, func(tx *sql.Tx) error {
		return EditUI(ctx, tx, func(ui *UI) { ui.Sort = sort })
	})
}

func (s *Service) SaveHidden(ctx context.Context, verticals []string) error {
	return s.db.Tx(ctx, func(tx *sql.Tx) error {
		return EditUI(ctx, tx, func(ui *UI) { ui.Hidden = verticals })
	})
}

func get(ctx context.Context, q store.Querier, key string, into any) error {
	var raw string
	err := q.QueryRowContext(ctx, `SELECT value FROM settings WHERE key = ?`, key).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read setting %s: %w", key, err)
	}
	return json.Unmarshal([]byte(raw), into)
}

func set(ctx context.Context, q store.Querier, key string, value any) error {
	raw, err := json.Marshal(value)
	if err != nil {
		return err
	}
	_, err = q.ExecContext(ctx, `
		INSERT INTO settings (key, value) VALUES (?, ?)
		ON CONFLICT (key) DO UPDATE SET value = excluded.value`, key, string(raw))
	if err != nil {
		return fmt.Errorf("save setting %s: %w", key, err)
	}
	return nil
}

// Data is the address of the records of what the user did. It is empty until they give one.
func Data(ctx context.Context, q store.Querier) (address string, err error) {
	err = get(ctx, q, keyData, &address)
	return address, err
}

func SaveData(ctx context.Context, q store.Querier, address string) error {
	return set(ctx, q, keyData, address)
}

// Agent reads who the user picked for something. It leaves the choice as it is if there was none.
func Agent(ctx context.Context, q store.Querier, key string, choice any) error {
	var raw json.RawMessage
	if err := get(ctx, q, key, &raw); err != nil || raw == nil {
		return err
	}
	// An older version kept only a name here, which is no choice of a model.
	_ = json.Unmarshal(raw, choice)
	return nil
}

func SaveAgent(ctx context.Context, q store.Querier, key string, choice any) error {
	return set(ctx, q, key, choice)
}
