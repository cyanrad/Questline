// Package core assembles Questline's business logic. It knows nothing about Wails,
// so the same core can later sit behind an HTTP API.
package core

import (
	"context"
	"database/sql"
	"strconv"
	"strings"
	"time"

	"questline/core/agent"
	"questline/core/chests"
	"questline/core/config"
	"questline/core/event"
	"questline/core/home"
	"questline/core/ideas"
	"questline/core/ledger"
	"questline/core/mastery"
	"questline/core/offers"
	"questline/core/projects"
	"questline/core/rewards"
	"questline/core/settings"
	"questline/core/store"
	"questline/core/tags"
	"questline/core/tasks"
)

type Core struct {
	Tasks    *tasks.Service
	Projects *projects.Service
	Tags     *tags.Service
	Rewards  *rewards.Service
	Home     *home.Service
	Mastery  *mastery.Service
	Chests   *chests.Service
	Ideas    *ideas.Service
	Agent    *agent.Agent
	Settings *settings.Service

	db *store.Store
}

// Options are what the core needs from the outside.
type Options struct {
	// Path is where the database is.
	Path string
	Emit event.Emitter
	// Vault is the name under which API keys are kept in the system's keychain.
	Vault string
	// Command makes a program ready to run out of sight.
	Command agent.Command
}

// Open opens the database and builds every service on top of it.
func Open(ctx context.Context, o Options) (*Core, error) {
	db, err := store.Open(ctx, o.Path)
	if err != nil {
		return nil, err
	}
	house, err := home.New(ctx, db, o.Emit)
	if err != nil {
		db.Close()
		return nil, err
	}
	model := agent.New(db, o.Vault, o.Command)
	return &Core{
		Tasks:    tasks.New(db, o.Emit),
		Projects: projects.New(db, o.Emit),
		Tags:     tags.New(db, o.Emit),
		Rewards:  rewards.New(db, o.Emit),
		Home:     house,
		Mastery:  mastery.New(db, o.Emit),
		Chests:   chests.New(db, house, o.Emit),
		Ideas:    ideas.New(db, house, model, o.Emit),
		Agent:    model,
		Settings: settings.New(db),
		db:       db,
	}, nil
}

func (c *Core) Balances(ctx context.Context) (ledger.Balances, error) {
	return ledger.ReadBalances(ctx, c.db)
}

// HomeState is Home.State, with the offers of today and this week drawn if they weren't yet.
func (c *Core) HomeState(ctx context.Context) (home.State, error) {
	state, err := c.Home.State(ctx)
	if err != nil || !config.OffersOn || !offers.Missing(state.Offers) {
		return state, err
	}
	now := time.Now()
	err = c.db.Tx(ctx, func(tx *sql.Tx) error {
		pool, err := c.Home.Candidates(ctx, tx)
		if err != nil {
			return err
		}
		masteries, err := mastery.Candidates(ctx, tx, now)
		if err != nil {
			return err
		}
		chest, err := c.Chests.Candidates(ctx, tx)
		if err != nil {
			return err
		}
		return offers.Rotate(ctx, tx, now, append(append(pool, masteries...), chest...), nil)
	})
	if err != nil {
		return state, err
	}
	return c.Home.State(ctx)
}

// Art returns a picture by its name, and what kind of file it is.
func (c *Core) Art(ctx context.Context, name string) (picture []byte, mime string, ok bool) {
	if number, isIdea := strings.CutPrefix(strings.TrimPrefix(name, "medal-"), "idea-"); isIdea {
		id, err := strconv.ParseInt(number, 10, 64)
		if err != nil {
			return nil, "", false
		}
		art, err := c.Ideas.Art(ctx, id)
		return []byte(art), "image/svg+xml", err == nil
	}
	return c.Home.Art(name)
}

func (c *Core) Close() error {
	c.Ideas.Close()
	return c.db.Close()
}
