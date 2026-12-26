// Package rewards owns the market: what the user can buy with coins and gems, and what they have bought.
package rewards

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"questline/core/config"
	"questline/core/event"
	"questline/core/ledger"
	"questline/core/store"
)

const (
	typeTime = "time"
	typeItem = "item"
	maxTitle = 60
)

type Currency string

const (
	Coin Currency = "coin"
	Gem  Currency = "gem"
	// Pearl only ever shows up on what mastering a skill gave.
	Pearl Currency = "pearl"
)

var (
	ErrNotFound  = errors.New("this reward no longer exists")
	ErrTitle     = errors.New("a reward needs a name")
	ErrLongTitle = fmt.Errorf("a reward's name can have at most %d characters", maxTitle)
	ErrMinutes   = errors.New("time needs a length")
	ErrPrice     = fmt.Errorf("a price goes from 1 to %d", config.MaxRewardPrice)
	ErrCurrency  = errors.New("a reward costs coins or gems")
	ErrFunds     = errors.New("you can't afford this yet")
	ErrLeft      = fmt.Errorf("what is left goes from 0 to %d", config.MaxLeft)
)

// Input is everything the user can set on a reward. With minutes, it buys time on whatever the title names.
type Input struct {
	Title    string   `json:"title"`
	Icon     string   `json:"icon"`
	Minutes  *int     `json:"minutes"`
	Currency Currency `json:"currency"`
	Price    int64    `json:"price"`
}

type Reward struct {
	Input
	ID int64 `json:"id"`
	// LockedUntil is when it can be changed again. It may be in the past.
	LockedUntil int64 `json:"lockedUntil"`
	CreatedAt   int64 `json:"createdAt"`
	// Left is how much of what was bought is still there: minutes if it buys time, and pieces if not.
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
	Input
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

// Create adds a reward and locks it. If it looks like one that exists, it is refused unless the user is sure.
func (s *Service) Create(ctx context.Context, in Input, sure bool) (Reward, error) {
	var made Reward
	err := s.db.Tx(ctx, func(tx *sql.Tx) (err error) {
		made, err = Add(ctx, tx, in, sure, s.now().UnixMilli())
		return err
	})
	return made, err
}

// Add is Create as part of a larger change.
func Add(ctx context.Context, tx *sql.Tx, in Input, sure bool, now int64) (Reward, error) {
	return save(ctx, tx, 0, in, sure, func(in Input) (id int64, err error) {
		kind, target := in.kind()
		err = tx.QueryRowContext(ctx, `
			INSERT INTO rewards (title, icon, type, target, minutes, currency, price, created_at, changed_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			in.Title, in.Icon, kind, target, in.Minutes, in.Currency, in.Price, now, now).Scan(&id)
		return id, err
	})
}

// Update changes an unlocked reward and locks it again. A new picture alone is always fine, and changes nothing
// about the lock.
func (s *Service) Update(ctx context.Context, id int64, in Input, sure bool) (Reward, error) {
	var changed Reward
	err := s.db.Tx(ctx, func(tx *sql.Tx) (err error) {
		if now, err := one(ctx, tx, id); err != nil {
			return err
		} else if now.sameButPicture(in) {
			if _, err := tx.ExecContext(ctx, `UPDATE rewards SET icon = ? WHERE id = ?`, in.Icon, id); err != nil {
				return fmt.Errorf("change the picture: %w", err)
			}
			changed, err = one(ctx, tx, id)
			return err
		}
		changed, err = save(ctx, tx, id, in, sure, func(in Input) (int64, error) {
			if err := s.checkUnlocked(ctx, tx, id); err != nil {
				return 0, err
			}
			kind, target := in.kind()
			_, err := tx.ExecContext(ctx, `
				UPDATE rewards SET title = ?, icon = ?, type = ?, target = ?, minutes = ?, currency = ?, price = ?, changed_at = ?
				WHERE id = ?`, in.Title, in.Icon, kind, target, in.Minutes, in.Currency, in.Price, s.now().UnixMilli(), id)
			return id, err
		})
		return err
	})
	return changed, err
}

// Delete takes an unlocked reward off the market. What was bought from it stays bought.
func (s *Service) Delete(ctx context.Context, id int64) error {
	return s.db.Tx(ctx, func(tx *sql.Tx) error {
		if err := s.checkUnlocked(ctx, tx, id); err != nil {
			return err
		}
		now := s.now().UnixMilli()
		if _, err := tx.ExecContext(ctx, `UPDATE rewards SET archived_at = ?, changed_at = ? WHERE id = ?`, now, now, id); err != nil {
			return fmt.Errorf("delete reward: %w", err)
		}
		return nil
	})
}

// Similar lists the rewards on the market that a title may be a duplicate of.
func (s *Service) Similar(ctx context.Context, id int64, title string) ([]Reward, error) {
	return similar(ctx, s.db, id, title)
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
		if bought, err = Hand(ctx, tx, FromMarket, &id, r.Input, now); err != nil {
			return nil, err
		}
		return nil, ledger.Spend(ctx, tx, ledger.ForPurchase, bought.ID, string(r.Currency), r.Price, now)
	})
	return bought, err
}

// Hand gives the user something, as part of a larger change that sees to paying for it. If it is a reward, that much
// more of it is left.
func Hand(ctx context.Context, tx *sql.Tx, origin Origin, rewardID *int64, in Input, now int64) (Purchase, error) {
	p := Purchase{Input: in, Origin: origin, RewardID: rewardID, BoughtAt: now}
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
	amount := 1
	if in.Minutes != nil {
		amount = *in.Minutes
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO stock (reward_id, type, amount) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM restrictors WHERE reward_id=?)
		ON CONFLICT DO UPDATE SET amount = amount + excluded.amount`, *rewardID, kind, amount, *rewardID); err != nil {
		return p, fmt.Errorf("add to what is left: %w", err)
	}
	return p, nil
}

// Adjust sets how much of a reward is left, on the market or not.
func (s *Service) Adjust(ctx context.Context, id, left int64) error {
	if left < 0 || left > config.MaxLeft {
		return ErrLeft
	}
	res, err := s.db.ExecContext(ctx, `
		INSERT INTO stock (reward_id, type, amount) SELECT id, type, ? FROM rewards WHERE id = ? AND NOT EXISTS (SELECT 1 FROM restrictors WHERE reward_id=rewards.id)
		ON CONFLICT DO UPDATE SET amount = excluded.amount`, left, id)
	if err != nil {
		return fmt.Errorf("set what is left: %w", err)
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return errors.Join(err, ErrNotFound)
	}
	return nil
}

// Purchases lists everything ever bought, latest first.
func (s *Service) Purchases(ctx context.Context) ([]Purchase, error) {
	return purchases(ctx, s.db, `ORDER BY bought_at DESC, id DESC`)
}

// save checks a reward against the rules and against every other one, and writes it.
func save(ctx context.Context, tx *sql.Tx, id int64, in Input, sure bool, write func(Input) (int64, error)) (Reward, error) {
	in.Title = strings.TrimSpace(in.Title)
	if err := in.Check(); err != nil {
		return Reward{}, err
	}
	if err := checkUnique(ctx, tx, id, in); err != nil {
		return Reward{}, err
	}
	if !sure {
		found, err := similar(ctx, tx, id, in.Title)
		if err != nil {
			return Reward{}, err
		}
		if len(found) > 0 {
			return Reward{}, fmt.Errorf("this looks a lot like %q", found[0].Title)
		}
	}
	id, err := write(in)
	if err != nil {
		return Reward{}, err
	}
	return one(ctx, tx, id)
}

// Check tells what is wrong with a reward on its own.
func (in Input) Check() error {
	switch {
	case in.Title == "":
		return ErrTitle
	case len([]rune(in.Title)) > maxTitle:
		return ErrLongTitle
	case in.Minutes != nil && (*in.Minutes <= 0 || *in.Minutes > config.MaxTaskMinutes):
		return ErrMinutes
	case in.Currency != Coin && in.Currency != Gem:
		return ErrCurrency
	case in.Price < 1 || in.Price > config.MaxRewardPrice:
		return ErrPrice
	}
	return nil
}

// sameButPicture reports whether at most the picture is different.
func (in Input) sameButPicture(other Input) bool {
	minutes := in.Minutes == other.Minutes || in.Minutes != nil && other.Minutes != nil && *in.Minutes == *other.Minutes
	return minutes && in.Title == strings.TrimSpace(other.Title) && in.Currency == other.Currency && in.Price == other.Price
}

// kind returns a reward's type and, if it buys time, what that time is for.
func (in Input) kind() (string, *string) {
	if in.Minutes == nil {
		return typeItem, nil
	}
	return typeTime, &in.Title
}

// checkUnlocked explains the lock. The database enforces it on its own, whatever this says.
func (s *Service) checkUnlocked(ctx context.Context, tx *sql.Tx, id int64) error {
	r, err := one(ctx, tx, id)
	if err != nil {
		return err
	}
	if left := time.UnixMilli(r.LockedUntil).Sub(s.now()); left > 0 {
		return fmt.Errorf("this reward is locked for another %s", describe(left))
	}
	return nil
}

func describe(d time.Duration) string {
	if days := int(d.Hours() / 24); days > 0 {
		return plural(days, "day")
	}
	if hours := int(d.Hours()); hours > 0 {
		return plural(hours, "hour")
	}
	return plural(max(int(d.Minutes()), 1), "minute")
}

func plural(n int, unit string) string {
	if n == 1 {
		return "1 " + unit
	}
	return fmt.Sprintf("%d %ss", n, unit)
}

// checkUnique gives the rule behind the unique index a readable message: one reward per target.
func checkUnique(ctx context.Context, tx *sql.Tx, id int64, in Input) error {
	if in.Minutes == nil {
		return nil
	}
	var title string
	// The key is worked out by the same expression that the table uses.
	err := tx.QueryRowContext(ctx, `
		SELECT title FROM rewards WHERE archived_at IS NULL AND id <> ? AND type = 'time' AND target_key =
			lower(replace(replace(replace(replace(replace(?, ' ', ''), '-', ''), '_', ''), '.', ''), '''', ''))`,
		id, in.Title).Scan(&title)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("check for duplicates: %w", err)
	}
	return fmt.Errorf("%q already sells this time", title)
}

// Market lists what is for sale, as part of a larger change.
func Market(ctx context.Context, q store.Querier) ([]Reward, error) {
	return query(ctx, q, `WHERE archived_at IS NULL ORDER BY price, id`)
}

func similar(ctx context.Context, q store.Querier, id int64, title string) ([]Reward, error) {
	all, err := query(ctx, q, `WHERE archived_at IS NULL AND id <> ? ORDER BY id`, id)
	if err != nil {
		return nil, err
	}
	found := []Reward{}
	for _, r := range all {
		if Alike(title, r.Title) {
			found = append(found, r)
		}
	}
	return found, nil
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
		`SELECT id, title, icon, minutes, currency, price, created_at, changed_at, coalesce(amount, 0), archived_at IS NOT NULL
		FROM rewards LEFT JOIN stock ON stock.reward_id = rewards.id AND stock.type = rewards.type `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("read rewards: %w", err)
	}
	defer rows.Close()
	list := []Reward{}
	for rows.Next() {
		var r Reward
		var changed int64
		if err := rows.Scan(&r.ID, &r.Title, &r.Icon, &r.Minutes, &r.Currency, &r.Price, &r.CreatedAt, &changed, &r.Left, &r.Gone); err != nil {
			return nil, err
		}
		r.LockedUntil = changed + config.RewardLock.Milliseconds()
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
