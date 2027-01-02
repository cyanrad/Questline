// Package core assembles Questline's business logic. It knows nothing about Wails,
// so the same core can later sit behind an HTTP API.
package core

import (
	"context"
	"database/sql"
	"fmt"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"questline/core/activity"
	"questline/core/agent"
	"questline/core/chat"
	"questline/core/chests"
	"questline/core/config"
	"questline/core/event"
	"questline/core/home"
	"questline/core/ideas"
	"questline/core/ledger"
	"questline/core/mastery"
	"questline/core/offers"
	"questline/core/planner"
	"questline/core/projects"
	"questline/core/rewards"
	"questline/core/settings"
	"questline/core/store"
	"questline/core/tags"
	"questline/core/tasks"
)

type Core struct {
	Tasks   *tasks.Service
	Planner *planner.Service
	// Plans, PlanChat and PlanAgent are the hands, the ears and the mind of the agent in the planner.
	Plans     *planner.Agent
	PlanChat  *chat.Service
	PlanAgent agent.Quick

	Projects *projects.Service
	Tags     *tags.Service
	Rewards  *rewards.Service
	Home     *home.Service
	Mastery  *mastery.Service
	Chests   *chests.Service
	Ideas    *ideas.Service
	Chat     *chat.Service
	Agent    *agent.Agent
	// Records are what the user did, wherever that is kept.
	Records  *activity.Book
	Settings *settings.Service

	db *store.Store
}

// Options are what the core needs from the outside.
type Options struct {
	// Folder is where the database is, and everything else that has to last.
	Folder string
	Emit   event.Emitter
	// Command makes a program ready to run out of sight.
	Command agent.Command
}

// Open opens the database and builds every service on top of it.
func Open(ctx context.Context, o Options) (*Core, error) {
	db, err := store.Open(ctx, filepath.Join(o.Folder, "questline.db"))
	if err != nil {
		return nil, err
	}
	if err := ledger.SettleSkills(ctx, db, time.Now().UnixMilli()); err != nil {
		db.Close()
		return nil, fmt.Errorf("settle levels: %w", err)
	}
	if err := rewards.Settle(ctx, db, time.Now().UnixMilli()); err != nil {
		db.Close()
		return nil, fmt.Errorf("settle the market: %w", err)
	}
	house, err := home.New(ctx, db, o.Emit)
	if err != nil {
		db.Close()
		return nil, err
	}
	vault := &agent.FileVault{Path: filepath.Join(o.Folder, "keys.json")}
	model := agent.New(db, vault, filepath.Join(o.Folder, "agent"), o.Command)
	maker := ideas.New(db, house, o.Emit)
	attachments := filepath.Join(o.Folder, "attachments")
	talk, err := chat.New(ctx, db, model, maker, chat.Subject{Name: "robot", System: ideas.System, Event: event.Chat, Made: chat.Idea}, attachments, o.Emit)
	if err != nil {
		db.Close()
		return nil, err
	}
	quick := agent.Quick{Agent: model}
	records := activity.NewBook(db, vault, o.Emit)
	plans := planner.NewAgent(db, func(ctx context.Context) (planner.Records, error) {
		w, err := records.Warehouse(ctx)
		if err != nil || w == nil {
			return nil, err
		}
		return w, nil
	}, o.Emit)
	planChat, err := chat.New(ctx, db, quick, plans, chat.Subject{Name: "planner", System: planner.System, Event: event.Planning, Made: chat.Plan}, attachments, o.Emit)
	if err != nil {
		db.Close()
		return nil, err
	}
	return &Core{
		Tasks:     tasks.New(db, o.Emit),
		Planner:   planner.New(db, o.Emit),
		Plans:     plans,
		PlanChat:  planChat,
		PlanAgent: quick,
		Projects:  projects.New(db, o.Emit),
		Tags:      tags.New(db, o.Emit),
		Rewards:   rewards.New(db, o.Emit),
		Home:      house,
		Mastery:   mastery.New(db, o.Emit),
		Chests:    chests.New(db, house, o.Emit),
		Ideas:     maker,
		Chat:      talk,
		Agent:     model,
		Records:   records,
		Settings:  settings.New(db),
		db:        db,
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
		var masteries []offers.Candidate
		if config.MasteryOn {
			if masteries, err = mastery.Candidates(ctx, tx, now); err != nil {
				return err
			}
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
	if rest, isIdea := strings.CutPrefix(strings.TrimPrefix(name, "medal-"), "idea-"); isIdea {
		number, part, _ := strings.Cut(rest, "-")
		id, err := strconv.ParseInt(number, 10, 64)
		if err != nil {
			return nil, "", false
		}
		art, err := c.Ideas.Art(ctx, id, part)
		return []byte(art), "image/svg+xml", err == nil
	}
	return c.Home.Art(name)
}

func (c *Core) Close() error {
	c.Chat.Close()
	c.PlanChat.Close()
	c.Records.Close()
	return c.db.Close()
}
