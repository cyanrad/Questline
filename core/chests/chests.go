// Package chests owns the mystery chests. A chest costs pearls and holds one thing that the user could
// also have bought: from the coin market or from the home, but never a mastery reward.
package chests

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"strconv"
	"time"

	"questline/core/config"
	"questline/core/event"
	"questline/core/home"
	"questline/core/ledger"
	"questline/core/offers"
	"questline/core/rewards"
	"questline/core/store"
)

const (
	// OfferKind is what a chest is called among the offers.
	OfferKind  = "chest"
	kindReward = "reward"
)

var (
	ErrEmpty = errors.New("there is nothing left to put into a chest")
	ErrOff   = errors.New("there are no chests for now")
)

// State is what the user sees of the next chest.
type State struct {
	// On is false while chests are switched off.
	On    bool  `json:"on"`
	Price int64 `json:"price"`
	Was   int64 `json:"was"`
	// Filled is false when there is nothing that a chest could hold.
	Filled bool `json:"filled"`
	// Commons is how many common ones came in a row, and Pity after how many the next one is better.
	Commons int `json:"commons"`
	Pity    int `json:"pity"`
}

// Prize is what was in a chest. Item is a key in the home, or the id of a reward on the market.
type Prize struct {
	Rarity config.Rarity `json:"rarity"`
	Kind   string        `json:"kind"`
	Item   string        `json:"item"`
	// Purchase is what the user can now redeem, if it was a reward from the market.
	Purchase *rewards.Purchase `json:"purchase"`
	State    State             `json:"state"`
}

type Service struct {
	db   *store.Store
	home *home.Service
	emit event.Emitter
	now  func() time.Time
	// roll returns a number from 0 up to n.
	roll func(n int) int
}

func New(db *store.Store, house *home.Service, emit event.Emitter) *Service {
	return &Service{db: db, home: house, emit: emit, now: time.Now, roll: rand.IntN}
}

func (s *Service) State(ctx context.Context) (State, error) {
	pool, err := s.pool(ctx, s.db)
	if err != nil {
		return State{}, err
	}
	return s.read(ctx, s.db, len(pool) > 0)
}

type content struct {
	kind, item string
	rarity     config.Rarity
	reward     *rewards.Reward
}

// Open pays for a chest and decides what is in it. By the time the user sees the lid move, it is theirs.
func (s *Service) Open(ctx context.Context) (Prize, error) {
	var prize Prize
	if !config.ChestsOn {
		return prize, ErrOff
	}
	err := ledger.Apply(ctx, s.db, s.emit, func(tx *sql.Tx) (*event.Award, error) {
		pool, err := s.pool(ctx, tx)
		if err != nil {
			return nil, err
		}
		if len(pool) == 0 {
			return nil, ErrEmpty
		}
		state, err := s.read(ctx, tx, true)
		if err != nil {
			return nil, err
		}
		won := draw(pool, state.Commons >= state.Pity, s.roll)
		prize = Prize{Rarity: won.rarity, Kind: won.kind, Item: won.item}

		now := s.now().UnixMilli()
		var id int64
		err = tx.QueryRowContext(ctx, `INSERT INTO chests (price, rarity, kind, item, opened_at) VALUES (?, ?, ?, ?, ?) RETURNING id`,
			state.Price, won.rarity, won.kind, won.item, now).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("open chest: %w", err)
		}
		if err := offers.Take(ctx, tx, OfferKind, "", s.now()); err != nil {
			return nil, err
		}
		if err := ledger.SpendPearls(ctx, tx, ledger.ForChest, id, state.Price, now); err != nil {
			return nil, err
		}
		if won.reward != nil {
			in := won.reward.Input
			in.Price = 0
			bought, err := rewards.Hand(ctx, tx, rewards.FromChest, &won.reward.ID, in, now)
			if err != nil {
				return nil, err
			}
			prize.Purchase = &bought
		} else if err := home.Give(ctx, tx, home.Kind(won.kind), won.item, state.Price, now); err != nil {
			return nil, err
		}
		pool, err = s.pool(ctx, tx)
		if err != nil {
			return nil, err
		}
		prize.State, err = s.read(ctx, tx, len(pool) > 0)
		return nil, err
	})
	return prize, err
}

// draw picks how rare the prize is, then what kind of thing it is, then the thing itself. That way a
// long list of one kind doesn't crowd out the others, and a rarity that has nothing in it is never drawn.
func draw(pool []content, better bool, roll func(int) int) content {
	total := 0
	var open []content
	shares := map[config.Rarity]int{}
	if better && !slices.ContainsFunc(pool, func(c content) bool { return c.rarity != config.Common }) {
		better = false
	}
	for _, r := range config.Rarities {
		if better && r.Rarity == config.Common {
			continue
		}
		if slices.ContainsFunc(pool, func(c content) bool { return c.rarity == r.Rarity }) {
			shares[r.Rarity] = r.Share
			total += r.Share
		}
	}
	at := roll(total)
	for _, r := range config.Rarities {
		if at -= shares[r.Rarity]; at < 0 {
			for _, c := range pool {
				if c.rarity == r.Rarity {
					open = append(open, c)
				}
			}
			break
		}
	}
	var kinds []string
	for _, c := range open {
		if !slices.Contains(kinds, c.kind) {
			kinds = append(kinds, c.kind)
		}
	}
	kind := kinds[roll(len(kinds))]
	open = slices.DeleteFunc(open, func(c content) bool { return c.kind != kind })
	return open[roll(len(open))]
}

// pool lists everything that could be in a chest right now.
func (s *Service) pool(ctx context.Context, q store.Querier) ([]content, error) {
	var pool []content
	market, err := rewards.Market(ctx, q)
	if err != nil {
		return nil, err
	}
	for _, r := range market {
		if r.Currency == rewards.Coin {
			pool = append(pool, content{kindReward, strconv.FormatInt(r.ID, 10), config.RarityOfCoins(r.Price), &r})
		}
	}
	things, err := s.home.Winnable(ctx, q)
	if err != nil {
		return nil, err
	}
	for _, t := range things {
		pool = append(pool, content{string(t.Kind), t.Key, t.Rarity, nil})
	}
	return pool, nil
}

func (s *Service) read(ctx context.Context, q store.Querier, filled bool) (State, error) {
	state := State{On: config.ChestsOn, Price: config.ChestPrice, Filled: filled, Pity: config.ChestPity}
	current, err := offers.Current(ctx, q, s.now())
	if err != nil {
		return state, err
	}
	if percent := offers.Percent(current, OfferKind, ""); percent > 0 {
		state.Price, state.Was = config.Discounted(config.ChestPrice, percent), config.ChestPrice
	}
	err = q.QueryRowContext(ctx, `
		SELECT count(*) FROM chests WHERE id > (SELECT coalesce(max(id), 0) FROM chests WHERE rarity <> 'common')`).Scan(&state.Commons)
	if err != nil {
		return state, fmt.Errorf("count chests: %w", err)
	}
	return state, nil
}

// Candidates lists the chest as something that could be on offer, unless there is nothing to put into it.
func (s *Service) Candidates(ctx context.Context, q store.Querier) ([]offers.Candidate, error) {
	pool, err := s.pool(ctx, q)
	if err != nil || len(pool) == 0 || !config.ChestsOn {
		return nil, err
	}
	return []offers.Candidate{{Thing: offers.Thing{Kind: OfferKind}, Price: config.ChestPrice}}, nil
}
