// Package rewards owns the market: what the user can buy with coins and gems, and what they have bought.
package rewards

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"questline/core/config"
	"questline/core/event"
	"questline/core/ledger"
	"questline/core/store"
	"questline/restrictors"
)

const (
	typeTime = "time"
	typeItem = "item"
)

type Currency string

const (
	Coin Currency = "coin"
	Gem  Currency = "gem"
	// Pearl only ever shows up on what mastering a skill gave.
	Pearl Currency = "pearl"
)

var (
	ErrNotFound = errors.New("this reward no longer exists")
	ErrFunds    = errors.New("you can't afford this yet")
	ErrCounted  = errors.New("this time is counted while it is used")
	ErrLeft     = fmt.Errorf("what is left goes from 0 to %d", config.MaxLeft)
)

// Goods are what somebody gets, and for how much. With minutes, it is time on whatever the title names.
type Goods struct {
	Title    string   `json:"title"`
	Icon     string   `json:"icon"`
	Minutes  *int     `json:"minutes"`
	Currency Currency `json:"currency"`
	Price    int64    `json:"price"`
}

type Reward struct {
	Goods
	ID int64 `json:"id"`
	// Left is how much of what was bought is still there: minutes if it buys time, and pieces if not. What has a
	// restrictor is counted by Meter instead.
	Left int64 `json:"left"`
	// Gone is set once it is off the market. It is only still around because something of it is left.
	Gone bool `json:"gone"`
}

// Origin is where something the user got came from.
type Origin string

const (
	FromMarket  Origin = "market"
	FromChest   Origin = "chest"
	FromMastery Origin = "mastery"
)

// Purchase is one thing bought, or won, as it was at the time.
type Purchase struct {
	Goods
	ID     int64  `json:"id"`
	Origin Origin `json:"origin"`
	// RewardID is the reward on the market that it came from, if there was one.
	RewardID *int64 `json:"rewardId"`
	BoughtAt int64  `json:"boughtAt"`
}

type Service struct {
	db   *store.Store
	emit event.Emitter
	now  func() time.Time
}

func New(db *store.Store, emit event.Emitter) *Service {
	return &Service{db: db, emit: emit, now: time.Now}
}

// List shows what is for sale, and what was taken off the market but isn't used up.
func (s *Service) List(ctx context.Context) ([]Reward, error) {
	return query(ctx, s.db, `WHERE archived_at IS NULL OR amount > 0 ORDER BY price, id`)
}

// Buy pays for a reward and adds it to what is left of it.
func (s *Service) Buy(ctx context.Context, id int64) (Purchase, error) {
	var bought Purchase
	err := ledger.Apply(ctx, s.db, s.emit, func(tx *sql.Tx) (*event.Award, error) {
		r, err := one(ctx, tx, id)
		if err != nil {
			return nil, err
		}
		b, err := ledger.ReadBalances(ctx, tx)
		if err != nil {
			return nil, err
		}
		if r.Currency == Coin && b.Coins < r.Price || r.Currency == Gem && b.Gems < r.Price {
			return nil, ErrFunds
		}
		now := s.now().UnixMilli()
		if bought, err = Hand(ctx, tx, FromMarket, &id, r.Goods, now); err != nil {
			return nil, err
		}
		return nil, ledger.Spend(ctx, tx, ledger.ForPurchase, bought.ID, string(r.Currency), r.Price, now)
	})
	return bought, err
}

// Hand gives the user something, as part of a larger change that sees to paying for it. If it is a reward, that much
// more of it is left.
func Hand(ctx context.Context, tx *sql.Tx, origin Origin, rewardID *int64, in Goods, now int64) (Purchase, error) {
	p := Purchase{Goods: in, Origin: origin, RewardID: rewardID, BoughtAt: now}
	kind, target := in.kind()
	err := tx.QueryRowContext(ctx, `
		INSERT INTO purchases (origin, reward_id, title, icon, type, target, minutes, currency, price, bought_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		origin, rewardID, in.Title, in.Icon, kind, target, in.Minutes, in.Currency, in.Price, now).Scan(&p.ID)
	if err != nil {
		return p, fmt.Errorf("record purchase: %w", err)
	}
	if rewardID == nil {
		return p, nil
	}
	if counted, err := counts(ctx, tx, *rewardID); err != nil {
		return p, err
	} else if counted && in.Minutes != nil {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO access_time (reward_id, remaining) VALUES (?, ?)
			ON CONFLICT DO UPDATE SET remaining = remaining + excluded.remaining`, *rewardID, int64(*in.Minutes)*60_000); err != nil {
			return p, fmt.Errorf("add to the time that is left: %w", err)
		}
		return p, nil
	}
	amount := 1
	if in.Minutes != nil {
		amount = *in.Minutes
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO stock (reward_id, type, amount) VALUES (?, ?, ?)
		ON CONFLICT DO UPDATE SET amount = amount + excluded.amount`, *rewardID, kind, amount); err != nil {
		return p, fmt.Errorf("add to what is left: %w", err)
	}
	return p, nil
}

// counts tells whether the time of a reward is counted by Meter.
func counts(ctx context.Context, q store.Querier, id int64) (bool, error) {
	var key sql.NullString
	err := q.QueryRowContext(ctx, `SELECT key FROM rewards WHERE id = ?`, id).Scan(&key)
	if errors.Is(err, sql.ErrNoRows) {
		return false, ErrNotFound
	}
	if err != nil {
		return false, fmt.Errorf("read reward: %w", err)
	}
	return restrictors.Restricts(key.String), nil
}

// Adjust sets how much of a reward is left, on the market or not.
func (s *Service) Adjust(ctx context.Context, id, left int64) error {
	if left < 0 || left > config.MaxLeft {
		return ErrLeft
	}
	if counted, err := counts(ctx, s.db, id); err != nil {
		return err
	} else if counted {
		return ErrCounted
	}
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO stock (reward_id, type, amount) SELECT id, type, ? FROM rewards WHERE id = ?
		ON CONFLICT DO UPDATE SET amount = excluded.amount`, left, id)
	if err != nil {
		return fmt.Errorf("set what is left: %w", err)
	}
	return nil
}

// Purchases lists everything ever bought, latest first.
func (s *Service) Purchases(ctx context.Context) ([]Purchase, error) {
	return purchases(ctx, s.db, `ORDER BY bought_at DESC, id DESC`)
}

// kind returns a reward's type and, if it buys time, what that time is for.
func (in Goods) kind() (string, *string) {
	if in.Minutes == nil {
		return typeItem, nil
	}
	return typeTime, &in.Title
}

// Market lists what is for sale, as part of a larger change.
func Market(ctx context.Context, q store.Querier) ([]Reward, error) {
	return query(ctx, q, `WHERE archived_at IS NULL ORDER BY price, id`)
}

func one(ctx context.Context, q store.Querier, id int64) (Reward, error) {
	found, err := query(ctx, q, `WHERE id = ? AND archived_at IS NULL`, id)
	if err != nil {
		return Reward{}, err
	}
	if len(found) == 0 {
		return Reward{}, ErrNotFound
	}
	return found[0], nil
}

func query(ctx context.Context, q store.Querier, where string, args ...any) ([]Reward, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT id, title, icon, minutes, currency, price, coalesce(amount, 0), archived_at IS NOT NULL
		FROM rewards LEFT JOIN stock ON stock.reward_id = rewards.id AND stock.type = rewards.type `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("read rewards: %w", err)
	}
	defer rows.Close()
	list := []Reward{}
	for rows.Next() {
		var r Reward
		if err := rows.Scan(&r.ID, &r.Title, &r.Icon, &r.Minutes, &r.Currency, &r.Price, &r.Left, &r.Gone); err != nil {
			return nil, err
		}
		list = append(list, r)
	}
	return list, rows.Err()
}

// purchases shows what was bought as it was, except that it wears the picture its reward has now,
// unless the reward has become something else.
func purchases(ctx context.Context, q store.Querier, where string, args ...any) ([]Purchase, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT id, origin, reward_id, title, coalesce((SELECT r.icon FROM rewards r WHERE r.id = reward_id AND r.title = purchases.title), icon),
			minutes, currency, price, bought_at FROM purchases `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("read purchases: %w", err)
	}
	defer rows.Close()
	list := []Purchase{}
	for rows.Next() {
		var p Purchase
		err := rows.Scan(&p.ID, &p.Origin, &p.RewardID, &p.Title, &p.Icon, &p.Minutes, &p.Currency, &p.Price, &p.BoughtAt)
		if err != nil {
			return nil, err
		}
		list = append(list, p)
	}
	return list, rows.Err()
}
