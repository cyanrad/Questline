package rewards

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"questline/core/store"
	"questline/restrictors"
)

const (
	// A device that was away tells later what was used. This is how long it may take, and how far its clock may be ahead.
	latest, ahead = 30 * 24 * time.Hour, 2 * time.Second
	maxSpans      = 5000
)

// Meter takes what a device used off the time that is left, and returns what everybody may do now. Devices measure
// by themselves and tell until they get an answer. A moment that is known already, because it was told before or
// because another device used the same reward, costs nothing.
func (s *Service) Meter(ctx context.Context, used []restrictors.Span) (restrictors.Policy, error) {
	var out restrictors.Policy
	if len(used) > maxSpans {
		return out, errors.New("this is too much at once")
	}
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		now := s.now()
		ids, err := restricted(ctx, tx)
		if err != nil {
			return err
		}
		for _, u := range used {
			id, ok := ids[u.Reward]
			from, to := max(u.From, now.Add(-latest).UnixMilli()), min(u.To, now.Add(ahead).UnixMilli())
			if !ok || from >= to {
				continue // A device of another version may count something else.
			}
			fresh, err := cover(ctx, tx, id, from, to)
			if err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, `UPDATE access_time SET remaining = max(0, remaining - ?) WHERE reward_id = ?`, fresh, id); err != nil {
				return fmt.Errorf("take time: %w", err)
			}
		}
		out, err = policy(ctx, tx, now.UnixMilli())
		return err
	})
	return out, err
}

// Emergency opens everything for a while. Time that is used until then is free, as if it had been paid already.
func (s *Service) Emergency(ctx context.Context) error {
	return s.db.Tx(ctx, func(tx *sql.Tx) error {
		now := s.now().UnixMilli()
		until := now + restrictors.Emergency
		res, err := tx.ExecContext(ctx, `UPDATE emergency SET until_ms = ? WHERE until_ms <= ?`, until, now)
		if err != nil {
			return err
		}
		if n, err := res.RowsAffected(); err != nil || n == 0 {
			return err // There is one already, and it doesn't get longer.
		}
		ids, err := restricted(ctx, tx)
		if err != nil {
			return err
		}
		for _, id := range ids {
			if _, err := cover(ctx, tx, id, now, until); err != nil {
				return err
			}
		}
		return nil
	})
}

// cover remembers a stretch of time, and returns how much of it wasn't known yet.
func cover(ctx context.Context, tx *sql.Tx, id, from, to int64) (int64, error) {
	var known, first, last int64
	err := tx.QueryRowContext(ctx, `
		SELECT coalesce(sum(max(0, min(ended_at, ?3) - max(started_at, ?2))), 0), min(?2, coalesce(min(started_at), ?2)), max(?3, coalesce(max(ended_at), ?3))
		FROM used_time WHERE reward_id = ?1 AND started_at <= ?3 AND ended_at >= ?2`, id, from, to).Scan(&known, &first, &last)
	if err != nil {
		return 0, fmt.Errorf("read used time: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM used_time WHERE reward_id = ? AND started_at <= ? AND ended_at >= ?`, id, to, from); err != nil {
		return 0, fmt.Errorf("join used time: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO used_time (reward_id, started_at, ended_at) VALUES (?, ?, ?)`, id, first, last); err != nil {
		return 0, fmt.Errorf("keep used time: %w", err)
	}
	return to - from - known, nil
}

// restricted returns the rows of the rewards that have a restrictor.
func restricted(ctx context.Context, q store.Querier) (map[string]int64, error) {
	rows, err := q.QueryContext(ctx, `SELECT key, id FROM rewards WHERE key IS NOT NULL AND archived_at IS NULL`)
	if err != nil {
		return nil, fmt.Errorf("read rewards: %w", err)
	}
	defer rows.Close()
	ids := map[string]int64{}
	for rows.Next() {
		var key string
		var id int64
		if err := rows.Scan(&key, &id); err != nil {
			return nil, err
		}
		if restrictors.Restricts(key) {
			ids[key] = id
		}
	}
	return ids, rows.Err()
}

func policy(ctx context.Context, q store.Querier, now int64) (restrictors.Policy, error) {
	out := restrictors.Policy{Now: now, Allowances: []restrictors.Allowance{}}
	if err := q.QueryRowContext(ctx, `SELECT until_ms FROM emergency`).Scan(&out.EmergencyUntil); err != nil {
		return out, fmt.Errorf("read the emergency: %w", err)
	}
	ids, err := restricted(ctx, q)
	if err != nil {
		return out, err
	}
	for _, key := range restrictors.Rewards() {
		id, ok := ids[key]
		if !ok {
			continue
		}
		a := restrictors.Allowance{Reward: key, RewardID: id}
		err := q.QueryRowContext(ctx, `SELECT title, coalesce((SELECT remaining FROM access_time WHERE reward_id = rewards.id), 0) FROM rewards WHERE id = ?`, id).Scan(&a.Title, &a.LeftMS)
		if err != nil {
			return out, fmt.Errorf("read what is left: %w", err)
		}
		out.Allowances = append(out.Allowances, a)
	}
	return out, nil
}
