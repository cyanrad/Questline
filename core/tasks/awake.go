package tasks

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"questline/core/event"
	"questline/core/settings"
)

// The time that the user's computer sleeps or is off isn't time spent on a task. Only that computer knows about
// it, so whoever runs there reports it.

// drift is how much two clocks may differ without it meaning anything.
const drift = 2 * time.Minute

// Skip makes every running timer leave out some time that just went by.
func (s *Service) Skip(ctx context.Context, asleep time.Duration) error {
	if asleep < time.Second {
		return nil
	}
	res, err := s.db.ExecContext(ctx,
		`UPDATE tasks SET timer_since = min(timer_since + ?, ?) WHERE timer_since IS NOT NULL`, asleep.Milliseconds(), s.now().UnixMilli())
	if err != nil {
		return fmt.Errorf("skip the time asleep: %w", err)
	}
	if n, err := res.RowsAffected(); err == nil && n > 0 {
		s.emit(event.Timers, n)
	}
	return nil
}

// sighting is when somebody was last there.
type sighting struct {
	At int64 `json:"at"`
}

// Seen notes that somebody is there right now.
func (s *Service) Seen(ctx context.Context) error {
	raw, err := json.Marshal(sighting{s.now().UnixMilli()})
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `
		INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`, settings.KeySeen, string(raw))
	if err != nil {
		return fmt.Errorf("note that somebody is there: %w", err)
	}
	return nil
}

// Back tells for how long the user's computer has been awake when they come back. If that is less than they
// were gone for, it was off for the rest, and running timers skip that.
func (s *Service) Back(ctx context.Context, awake time.Duration) error {
	if awake < 0 {
		return errors.New("a computer can't have been awake for less than no time")
	}
	var raw string
	if err := s.db.QueryRowContext(ctx, `SELECT coalesce((SELECT value FROM settings WHERE key = ?), '')`, settings.KeySeen).Scan(&raw); err != nil {
		return fmt.Errorf("read who was there: %w", err)
	}
	var last sighting
	if raw != "" && json.Unmarshal([]byte(raw), &last) == nil {
		gone := time.Duration(s.now().UnixMilli()-last.At) * time.Millisecond
		if off := gone - awake; off > drift {
			if err := s.Skip(ctx, off); err != nil {
				return err
			}
		}
	}
	return s.Seen(ctx)
}
