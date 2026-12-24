package tasks

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"questline/core/config"
)

var (
	ErrNotInProgress = errors.New("only a task in progress has a running timer")
	ErrTimerDone     = errors.New("this task is finished, so change its actual duration instead")
)

// Timer measures how long a task is taking. It is what the actual duration is read from.
type Timer struct {
	// TimerMS is the time up to when it was last started, in milliseconds.
	TimerMS int64 `json:"timerMs"`
	// RunningSince is when it was last started, or nil while it is paused.
	RunningSince *int64 `json:"runningSince"`
}

// read returns what the timer shows. A clock that was set back never takes time away.
func (t Timer) read(now int64) int64 {
	if t.RunningSince == nil {
		return t.TimerMS
	}
	return t.TimerMS + max(now-*t.RunningSince, 0)
}

// follow returns the timer after its task goes from one status to another. It starts when work starts, holds
// its time when work stops, and shows the actual duration once the task is done.
func (t Timer) follow(from, to Status, actual *int, now int64) Timer {
	switch {
	case to == Done:
		return Timer{TimerMS: int64(*actual) * time.Minute.Milliseconds()}
	case to != InProgress:
		return Timer{TimerMS: t.read(now)}
	case from != InProgress:
		return Timer{TimerMS: t.read(now), RunningSince: &now}
	}
	return t
}

// RunTimer starts or pauses the timer of a task in progress.
func (s *Service) RunTimer(ctx context.Context, id int64, run bool) (Task, error) {
	return s.changeTimer(ctx, id, func(status Status, t Timer, now int64) (Timer, error) {
		if status != InProgress {
			return t, ErrNotInProgress
		}
		if run == (t.RunningSince != nil) {
			return t, nil
		}
		t = Timer{TimerMS: t.read(now)}
		if run {
			t.RunningSince = &now
		}
		return t, nil
	})
}

// SetTimer makes the timer show a number of minutes. It goes on from there if it was running, and 0 resets it.
func (s *Service) SetTimer(ctx context.Context, id int64, minutes int) (Task, error) {
	return s.changeTimer(ctx, id, func(status Status, t Timer, now int64) (Timer, error) {
		switch {
		case status == Done:
			return t, ErrTimerDone
		case minutes < 0 || minutes > config.MaxTaskMinutes:
			return t, ErrDurationTooBig
		}
		t.TimerMS = int64(minutes) * time.Minute.Milliseconds()
		if t.RunningSince != nil {
			t.RunningSince = &now
		}
		return t, nil
	})
}

// changeTimer changes nothing but the timer, so there is no reward to bring in line.
func (s *Service) changeTimer(ctx context.Context, id int64, change func(Status, Timer, int64) (Timer, error)) (Task, error) {
	var task Task
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		status, timer, err := readTimer(ctx, tx, id)
		if err != nil {
			return err
		}
		if timer, err = change(status, timer, s.now().UnixMilli()); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE tasks SET timer_ms = ?, timer_since = ? WHERE id = ?`, timer.TimerMS, timer.RunningSince, id); err != nil {
			return fmt.Errorf("save timer: %w", err)
		}
		found, err := query(ctx, tx, `WHERE t.id = ?`, id)
		if err != nil {
			return err
		}
		task = found[0]
		return nil
	})
	return task, err
}

func readTimer(ctx context.Context, tx *sql.Tx, id int64) (Status, Timer, error) {
	var status Status
	var t Timer
	err := tx.QueryRowContext(ctx, `SELECT status, timer_ms, timer_since FROM tasks WHERE id = ? AND deleted_at IS NULL`, id).
		Scan(&status, &t.TimerMS, &t.RunningSince)
	if errors.Is(err, sql.ErrNoRows) {
		return status, t, ErrNotFound
	}
	if err != nil {
		return status, t, fmt.Errorf("read timer: %w", err)
	}
	return status, t, nil
}
