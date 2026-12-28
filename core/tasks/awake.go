package tasks

import (
	"context"
	"database/sql"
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

// slack is how long before it is noticed a sleep can have ended.
const slack = 10 * time.Second

// Skip makes running timers leave out some time that just went by. One that was started in the meantime was
// started somewhere else, such as on a phone, and keeps all of its time.
func (s *Service) Skip(ctx context.Context, asleep time.Duration) error {
	return s.skip(ctx, asleep, 0, s.now().Add(-asleep+slack))
}

// skip leaves out a sleep that ended some time ago. Timers that ran before it hold what they had and go on from
// when it ended, so that the calendar shows two stretches of work with the sleep between them.
func (s *Service) skip(ctx context.Context, asleep, awake time.Duration, since time.Time) error {
	if asleep < time.Second {
		return nil
	}
	now := s.now().UnixMilli()
	woke := now - awake.Milliseconds()
	fell := woke - asleep.Milliseconds()
	var n int64
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `
			INSERT INTO work (task_id, since, until)
			SELECT id, timer_since, ?1 FROM tasks WHERE timer_since <= ?2 AND ?1 - timer_since >= ?3`,
			fell, since.UnixMilli(), shortest.Milliseconds())
		if err != nil {
			return err
		}
		res, err := tx.ExecContext(ctx, `
			UPDATE tasks SET timer_ms = timer_ms + max(?1 - timer_since, 0),
			                 timer_since = CASE WHEN timer_since < ?1 THEN ?2 ELSE min(timer_since + ?3, ?4) END
			WHERE timer_since <= ?5`, fell, woke, asleep.Milliseconds(), now, since.UnixMilli())
		if err != nil {
			return err
		}
		n, err = res.RowsAffected()
		return err
	})
	if err != nil {
		return fmt.Errorf("skip the time asleep: %w", err)
	}
	if n > 0 {
		s.emit(event.Timers, n)
	}
	return nil
}

// seenEvery is how often it is noted that somebody is there, so a timer can be this much younger than the last
// sighting and still have been started there.
const seenEvery = time.Minute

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
			if err := s.skip(ctx, off, awake, time.UnixMilli(last.At).Add(seenEvery)); err != nil {
				return err
			}
		}
	}
	return s.Seen(ctx)
}
