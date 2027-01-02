package rewards

import (
	"context"
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"

	"questline/core/store"
	"questline/restrictors"
)

//go:embed rewards.json
var catalogFile []byte

// Entry is one reward as rewards.json has it.
type Entry struct {
	// Key names it for good, whatever its title becomes.
	Key string `json:"key"`
	Goods
}

// Catalog reads every reward there is.
func Catalog() ([]Entry, error) {
	var list []Entry
	if err := json.Unmarshal(catalogFile, &list); err != nil {
		return nil, fmt.Errorf("read rewards.json: %w", err)
	}
	return list, nil
}

// Settle makes the market in the database the same as the one in the program. Purchases, and what is left of them,
// refer to the rows there.
func Settle(ctx context.Context, db *store.Store, now int64) error {
	list, err := Catalog()
	if err != nil {
		return err
	}
	return settle(ctx, db, list, now)
}

func settle(ctx context.Context, db *store.Store, list []Entry, now int64) error {
	return db.Tx(ctx, func(tx *sql.Tx) error {
		ids := map[string]int64{}
		for _, e := range list {
			id, err := find(ctx, tx, e)
			if err != nil {
				return fmt.Errorf("find %s: %w", e.Key, err)
			}
			ids[e.Key] = id
		}
		// What isn't sold any more goes first, so that nothing stands in the way of its successor.
		kept, err := json.Marshal(ids)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE rewards SET archived_at = ?, changed_at = ?
			WHERE archived_at IS NULL AND id NOT IN (SELECT value FROM json_each(?))`, now, now, string(kept)); err != nil {
			return fmt.Errorf("clear the market: %w", err)
		}
		for _, e := range list {
			if err := put(ctx, tx, e, ids[e.Key], now); err != nil {
				return fmt.Errorf("put %s on the market: %w", e.Key, err)
			}
		}
		return nil
	})
}

// find returns the row of a reward, or 0. One from when they were made by hand is known by its title.
func find(ctx context.Context, tx *sql.Tx, e Entry) (int64, error) {
	var id int64
	err := tx.QueryRowContext(ctx, `SELECT id FROM rewards WHERE key = ?1 OR key IS NULL AND archived_at IS NULL AND lower(trim(title)) = lower(?2)
		ORDER BY key IS NULL, id LIMIT 1`, e.Key, e.Title).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil
	}
	return id, err
}

func put(ctx context.Context, tx *sql.Tx, e Entry, id, now int64) error {
	kind, target := e.kind()
	if id == 0 {
		err := tx.QueryRowContext(ctx, `
			INSERT INTO rewards (key, title, icon, type, target, minutes, currency, price, created_at, changed_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			e.Key, e.Title, e.Icon, kind, target, e.Minutes, e.Currency, e.Price, now, now).Scan(&id)
		if err != nil {
			return err
		}
	} else if _, err := tx.ExecContext(ctx, `
		UPDATE rewards SET key = ?, title = ?, icon = ?, type = ?, target = ?, minutes = ?, currency = ?, price = ?, archived_at = NULL
		WHERE id = ?`, e.Key, e.Title, e.Icon, kind, target, e.Minutes, e.Currency, e.Price, id); err != nil {
		return err
	}
	if !restrictors.Restricts(e.Key) {
		return nil
	}
	// What the user had of it before it was restricted becomes time that is counted, once.
	made, err := tx.ExecContext(ctx, `
		INSERT INTO access_time (reward_id, remaining)
		SELECT ?1, coalesce((SELECT amount * 60000 FROM stock WHERE reward_id = ?1 AND type = 'time'), 0)
		WHERE NOT EXISTS (SELECT 1 FROM access_time WHERE reward_id = ?1)`, id)
	if err != nil {
		return err
	}
	if n, err := made.RowsAffected(); err != nil || n == 0 {
		return err
	}
	_, err = tx.ExecContext(ctx, `UPDATE stock SET amount = 0 WHERE reward_id = ? AND type = 'time'`, id)
	return err
}
