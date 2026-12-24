// Package mastery owns what a skill gives back once it reaches a level.
package mastery

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"questline/core/config"
	"questline/core/event"
	"questline/core/ledger"
	"questline/core/offers"
	"questline/core/rewards"
	"questline/core/store"
)

// OfferKind is what these rewards are called among the offers.
const OfferKind = "mastery"

type Type string

const (
	Playtime Type = "playtime"
	Gear     Type = "gear" // The only one that takes money, and so gems.
	Access   Type = "access"
	Keepsake Type = "keepsake"
)

var Types = []Type{Playtime, Gear, Access, Keepsake}

const maxTitle = 60

var (
	ErrNotFound = errors.New("this mastery reward no longer exists")
	ErrTitle    = fmt.Errorf("a reward needs a name of at most %d characters", maxTitle)
	ErrType     = errors.New("a mastery reward is playtime, gear, access or a keepsake")
	ErrMinutes  = errors.New("playtime, and nothing else, has a length")
	ErrGems     = errors.New("gear, and nothing else, costs gems")
	ErrLevel    = fmt.Errorf("choose a level that is up to %d levels ahead", config.MasteryReach)
	ErrSkill    = errors.New("this skill no longer exists")
	ErrLocked   = errors.New("this skill hasn't reached the level yet")
)

// Input is everything that can be chosen about a mastery reward. What it costs in pearls follows from the level.
type Input struct {
	TagID   int64  `json:"tagId"`
	Level   int    `json:"level"`
	Title   string `json:"title"`
	Icon    string `json:"icon"`
	Type    Type   `json:"type"`
	Minutes *int   `json:"minutes"`
	Gems    int64  `json:"gems"`
}

type Reward struct {
	Input
	ID    int64  `json:"id"`
	Skill string `json:"skill"`
	// Reached is the level that the skill has now.
	Reached int   `json:"reached"`
	Pearls  int64 `json:"pearls"`
	// Was is the full price in pearls if it is on offer, and 0 otherwise.
	Was         int64  `json:"was"`
	Unlocked    bool   `json:"unlocked"`
	LockedUntil int64  `json:"lockedUntil"`
	ClaimedAt   *int64 `json:"claimedAt"`
}

type Service struct {
	db   *store.Store
	emit event.Emitter
	now  func() time.Time
}

func New(db *store.Store, emit event.Emitter) *Service {
	return &Service{db: db, emit: emit, now: time.Now}
}

// List returns the rewards of every skill, the nearest first. Those of a deleted skill are left out.
func (s *Service) List(ctx context.Context) ([]Reward, error) { return List(ctx, s.db, s.now()) }

// Remove takes back a reward that isn't locked any more.
func (s *Service) Remove(ctx context.Context, id int64) error {
	return s.db.Tx(ctx, func(tx *sql.Tx) error {
		r, err := one(ctx, tx, id, s.now())
		if err != nil {
			return err
		}
		if r.LockedUntil > s.now().UnixMilli() {
			return errors.New("this reward is still locked")
		}
		if _, err := tx.ExecContext(ctx, `UPDATE masteries SET removed_at = ? WHERE id = ?`, s.now().UnixMilli(), id); err != nil {
			return fmt.Errorf("remove mastery reward: %w", err)
		}
		return nil
	})
}

// Claim pays for a reward that was unlocked, and keeps it until it is redeemed.
func (s *Service) Claim(ctx context.Context, id int64) (rewards.Purchase, error) {
	var claimed rewards.Purchase
	err := ledger.Apply(ctx, s.db, s.emit, func(tx *sql.Tx) (*event.Award, error) {
		r, err := one(ctx, tx, id, s.now())
		if err != nil {
			return nil, err
		}
		if !r.Unlocked {
			return nil, ErrLocked
		}
		now := s.now().UnixMilli()
		if _, err := tx.ExecContext(ctx, `UPDATE masteries SET claimed_at = ? WHERE id = ?`, now, id); err != nil {
			return nil, fmt.Errorf("claim: %w", err)
		}
		if err := offers.Take(ctx, tx, OfferKind, strconv.FormatInt(id, 10), s.now()); err != nil {
			return nil, err
		}
		in := rewards.Input{Title: r.Title, Icon: r.Icon, Minutes: r.Minutes, Currency: rewards.Pearl, Price: r.Pearls}
		if claimed, err = rewards.Hand(ctx, tx, rewards.FromMastery, nil, in, now); err != nil {
			return nil, err
		}
		return nil, ledger.SpendPearlsAndGems(ctx, tx, ledger.ForMastery, id, r.Pearls, r.Gems, now)
	})
	return claimed, err
}

// Add makes a new one and locks it, as part of a larger change.
func Add(ctx context.Context, tx *sql.Tx, in Input, now time.Time) (Reward, error) {
	in.Title = strings.TrimSpace(in.Title)
	if err := Check(ctx, tx, in, now); err != nil {
		return Reward{}, err
	}
	var id int64
	err := tx.QueryRowContext(ctx, `
		INSERT INTO masteries (tag_id, level, title, icon, type, minutes, pearls, gems, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		in.TagID, in.Level, in.Title, in.Icon, in.Type, in.Minutes, config.MasteryPrice(in.Level), in.Gems, now.UnixMilli()).Scan(&id)
	if err != nil {
		return Reward{}, fmt.Errorf("add mastery reward: %w", err)
	}
	return one(ctx, tx, id, now)
}

// Check tells whether a reward follows the rules and isn't there yet.
func Check(ctx context.Context, q store.Querier, in Input, now time.Time) error {
	switch {
	case strings.TrimSpace(in.Title) == "" || len([]rune(in.Title)) > maxTitle:
		return ErrTitle
	case !slices.Contains(Types, in.Type):
		return ErrType
	case (in.Type == Playtime) != (in.Minutes != nil) || in.Minutes != nil && (*in.Minutes < 1 || *in.Minutes > config.MaxTaskMinutes):
		return ErrMinutes
	case (in.Type == Gear) != (in.Gems > 0) || in.Gems < 0 || in.Gems > config.MaxRewardPrice:
		return ErrGems
	}
	skills, err := ledger.ReadSkills(ctx, q)
	if err != nil {
		return err
	}
	skill, ok := skills[in.TagID]
	if !ok {
		return ErrSkill
	}
	// It has to take some effort, so a level that was already reached doesn't count.
	if level := config.LevelFor(skill.XP).Level; in.Level <= level || in.Level > level+config.MasteryReach {
		return ErrLevel
	}
	list, err := List(ctx, q, now)
	if err != nil {
		return err
	}
	for _, r := range list {
		if r.TagID == in.TagID && r.ClaimedAt == nil && rewards.Alike(r.Title, in.Title) {
			return fmt.Errorf("this looks a lot like %q", r.Title)
		}
	}
	return nil
}

// Candidates lists what could be on offer, at its full price. What hasn't been unlocked isn't among it.
func Candidates(ctx context.Context, q store.Querier, now time.Time) ([]offers.Candidate, error) {
	list, err := List(ctx, q, now)
	if err != nil {
		return nil, err
	}
	var pool []offers.Candidate
	for _, r := range list {
		if r.Unlocked && r.ClaimedAt == nil {
			pool = append(pool, offers.Candidate{Thing: offers.Thing{Kind: OfferKind, Item: strconv.FormatInt(r.ID, 10)}, Price: max(r.Pearls, r.Was)})
		}
	}
	return pool, nil
}

func one(ctx context.Context, q store.Querier, id int64, now time.Time) (Reward, error) {
	list, err := List(ctx, q, now)
	if err != nil {
		return Reward{}, err
	}
	i := slices.IndexFunc(list, func(r Reward) bool { return r.ID == id && r.ClaimedAt == nil })
	if i < 0 {
		return Reward{}, ErrNotFound
	}
	return list[i], nil
}

// List is Service.List as part of a larger change.
func List(ctx context.Context, q store.Querier, now time.Time) ([]Reward, error) {
	skills, err := ledger.ReadSkills(ctx, q)
	if err != nil {
		return nil, err
	}
	current, err := offers.Current(ctx, q, now)
	if err != nil {
		return nil, err
	}
	rows, err := q.QueryContext(ctx, `
		SELECT id, tag_id, level, title, icon, type, minutes, pearls, gems, created_at, claimed_at
		FROM masteries WHERE removed_at IS NULL ORDER BY level, id`)
	if err != nil {
		return nil, fmt.Errorf("read mastery rewards: %w", err)
	}
	defer rows.Close()
	list := []Reward{}
	for rows.Next() {
		var r Reward
		if err := rows.Scan(&r.ID, &r.TagID, &r.Level, &r.Title, &r.Icon, &r.Type, &r.Minutes, &r.Pearls, &r.Gems, &r.LockedUntil, &r.ClaimedAt); err != nil {
			return nil, err
		}
		skill, ok := skills[r.TagID]
		if !ok {
			continue
		}
		r.LockedUntil += config.RewardLock.Milliseconds()
		r.Skill, r.Reached = skill.Name, config.LevelFor(skill.XP).Level
		r.Unlocked = r.Reached >= r.Level
		if percent := offers.Percent(current, OfferKind, strconv.FormatInt(r.ID, 10)); percent > 0 && r.ClaimedAt == nil {
			r.Pearls, r.Was = config.Discounted(r.Pearls, percent), r.Pearls
		}
		list = append(list, r)
	}
	return list, rows.Err()
}
