package tasks

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"questline/core/config"
	"questline/core/ledger"
	"questline/core/store"
)

// moment is how a client writes a local time. Only the client knows where in the world its clock hangs.
const moment = "2006-01-02T15:04"

// spent is the time that the calendar has for the task t up to a moment. The part of a session after it doesn't count.
func spent(until string) string {
	return `(SELECT coalesce(sum(CASE
		WHEN b.day < substr(` + until + `, 1, 10) THEN b.minutes
		WHEN b.day = substr(` + until + `, 1, 10)
			THEN max(0, min(b.minutes, substr(` + until + `, 12, 2) * 60 + substr(` + until + `, 15, 2) - b.start))
		ELSE 0 END), 0) FROM time_blocks b WHERE b.task_id = t.id)`
}

// overdue lists the unfinished tasks that already took longer than their estimate, and how long. What the user said about
// a task is no news.
func overdue(ctx context.Context, q store.Querier, until string) (map[int64]int, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT id, minutes FROM (SELECT t.id, t.expected_minutes, min(`+spent("?1")+`, ?2) AS minutes FROM tasks t
			WHERE t.deleted_at IS NULL AND t.status <> 'done' AND t.spent_minutes IS NULL)
		WHERE minutes > expected_minutes`, until, config.MaxTaskMinutes)
	if err != nil {
		return nil, fmt.Errorf("read the time of tasks: %w", err)
	}
	defer rows.Close()
	took := map[int64]int{}
	for rows.Next() {
		var id int64
		var minutes int
		if err := rows.Scan(&id, &minutes); err != nil {
			return nil, err
		}
		took[id] = minutes
	}
	return took, rows.Err()
}

// Finish marks a task as Done at a moment. It took what the user said, or else the time that the calendar has for it.
func (s *Service) Finish(ctx context.Context, id int64, until string) (Task, error) {
	if _, err := time.Parse(moment, until); err != nil {
		return Task{}, ErrMoment
	}
	return s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) {
		var said sql.NullInt64
		var counted int64
		err := tx.QueryRowContext(ctx, `SELECT spent_minutes, `+spent("?1")+` FROM tasks t WHERE id = ?2 AND deleted_at IS NULL AND status <> 'done'`, until, id).
			Scan(&said, &counted)
		if errors.Is(err, sql.ErrNoRows) {
			return 0, ErrNotFound
		}
		if err != nil {
			return 0, fmt.Errorf("read the time of a task: %w", err)
		}
		var from *string
		minutes := said.Int64
		if !said.Valid {
			from, minutes = &until, min(counted, config.MaxTaskMinutes)
		}
		if minutes == 0 {
			return 0, ErrActual
		}
		res, err := tx.ExecContext(ctx, `
			UPDATE tasks SET status = 'done', actual_minutes = ?, spent_minutes = NULL, counted_until = ?, updated_at = ? WHERE id = ?`,
			minutes, from, now, id)
		return id, changedOne(res, err)
	})
}

// recount makes finished tasks agree with the calendar again, and returns those that didn't. One without any time left
// in the calendar keeps what it had, because it did take some.
func recount(ctx context.Context, tx *sql.Tx) ([]int64, error) {
	rows, err := tx.QueryContext(ctx, `
		UPDATE tasks SET actual_minutes = c.minutes
		FROM (SELECT t.id, min(`+spent("t.counted_until")+`, ?) AS minutes FROM tasks t
		      WHERE t.counted_until IS NOT NULL AND t.deleted_at IS NULL) c
		WHERE tasks.id = c.id AND c.minutes > 0 AND c.minutes <> tasks.actual_minutes
		RETURNING tasks.id`, config.MaxTaskMinutes)
	if err != nil {
		return nil, fmt.Errorf("recount tasks: %w", err)
	}
	defer rows.Close()
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// Follow has to be called after every change to the calendar. It corrects what finished tasks took and earned, and
// returns the balances if that changed anything.
func Follow(ctx context.Context, tx *sql.Tx, now int64) (*ledger.Balances, error) {
	ids, err := recount(ctx, tx)
	if err != nil || len(ids) == 0 {
		return nil, err
	}
	for _, id := range ids {
		if _, err := ledger.SyncTask(ctx, tx, id, now); err != nil {
			return nil, err
		}
	}
	b, err := ledger.ReadBalances(ctx, tx)
	return &b, err
}
