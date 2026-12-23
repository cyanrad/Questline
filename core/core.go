// Package core assembles Questline's business logic. It knows nothing about Wails,
// so the same core can later sit behind an HTTP API.
package core

import (
	"context"

	"questline/core/event"
	"questline/core/gallery"
	"questline/core/ledger"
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
	Gallery  *gallery.Service
	Settings *settings.Service

	db *store.Store
}

// Open opens the database at path and builds every service on top of it.
func Open(ctx context.Context, path string, emit event.Emitter) (*Core, error) {
	db, err := store.Open(ctx, path)
	if err != nil {
		return nil, err
	}
	return &Core{
		Tasks:    tasks.New(db, emit),
		Projects: projects.New(db, emit),
		Tags:     tags.New(db),
		Rewards:  rewards.New(db, emit),
		Gallery:  gallery.New(db, emit),
		Settings: settings.New(db),
		db:       db,
	}, nil
}

func (c *Core) Balances(ctx context.Context) (ledger.Balances, error) {
	return ledger.ReadBalances(ctx, c.db)
}

func (c *Core) Close() error { return c.db.Close() }
