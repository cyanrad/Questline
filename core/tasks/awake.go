package tasks

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"questline/core/event"
	"questline/core/settings"
)

const (
	// BeatEvery is how often the app looks at the clock to notice that the computer slept.
	BeatEvery = 5 * time.Second
	// A longer pause between two beats means that the whole app was standing still. Modern laptops
	// often sleep without counting it as sleep, so this is the only sign.
	stoodStill = 30 * time.Second
	// How often a beat is written down, for when the app is closed and opened again.
	noteEvery = time.Minute
	// Clocks drift and are corrected, but not by more than this between two beats.
	drift = 2 * time.Minute
)

// Beat is one look at the clocks, all in milliseconds. Uptime counts since the computer was started, and
// Slept is the part of it that the computer knows to have slept.
type Beat struct {
	At     int64 `json:"at"`
	Uptime int64 `json:"uptime"`
	Slept  int64 `json:"slept"`
}

// asleep returns how long the computer slept or was off between two beats. Watching says that the app
// was running the whole time, so that it should have seen a beat every few seconds.
func asleep(from, to Beat, watching bool) time.Duration {
	ms := func(n int64) time.Duration { return time.Duration(n) * time.Millisecond }
	clock, up := ms(to.At-from.At), ms(to.Uptime-from.Uptime)
	if up < 0 || (clock-up).Abs() > drift && !watching {
		// It was started again in between. What it hasn't been up for, it was off.
		return max(clock-ms(to.Uptime-to.Slept), 0)
	}
	slept := max(ms(to.Slept-from.Slept), 0)
	if watching && up > stoodStill {
		slept = max(slept, up-BeatEvery)
	}
	return slept
}

// Beat notices whether the computer slept since the last beat, and if so makes every running timer skip that time.
func (s *Service) Beat(ctx context.Context, now Beat) error {
	last, watching := s.beat, s.beat != nil
	if !watching {
		var raw string
		if err := s.db.QueryRowContext(ctx, `SELECT coalesce((SELECT value FROM settings WHERE key = ?), '')`, settings.KeyBeat).Scan(&raw); err != nil {
			return fmt.Errorf("read the last beat: %w", err)
		}
		var noted Beat
		if raw != "" && json.Unmarshal([]byte(raw), &noted) == nil {
			last = &noted
		}
	}
	s.beat = &now
	var slept time.Duration
	if last != nil {
		slept = asleep(*last, now, watching)
	}
	if slept < time.Second && s.noted != 0 && now.At-s.noted < noteEvery.Milliseconds() {
		return nil
	}
	if slept >= time.Second {
		res, err := s.db.ExecContext(ctx,
			`UPDATE tasks SET timer_since = min(timer_since + ?, ?) WHERE timer_since IS NOT NULL`, slept.Milliseconds(), now.At)
		if err != nil {
			return fmt.Errorf("skip the time asleep: %w", err)
		}
		if n, err := res.RowsAffected(); err == nil && n > 0 {
			s.emit(event.Timers, n)
		}
	}
	raw, err := json.Marshal(now)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `
		INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`, settings.KeyBeat, string(raw))
	if err != nil {
		return fmt.Errorf("note the beat: %w", err)
	}
	s.noted = now.At
	return nil
}
