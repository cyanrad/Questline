// Package services exposes the core to the frontend. Each method is a thin pass-through.
package services

import (
	"context"

	"questline/core"
	"questline/core/config"
	"questline/core/event"
	"questline/core/ledger"
	"questline/core/projects"
	"questline/core/settings"
	"questline/core/tags"
	"questline/core/tasks"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func init() {
	// Registering the payload types gives the frontend typed events.
	application.RegisterEvent[ledger.Balances](event.Balances)
	application.RegisterEvent[event.Award](event.Awarded)
}

// All returns every service for application.Options.
func All(c *core.Core) []application.Service {
	return []application.Service{
		application.NewService(&Tasks{c}),
		application.NewService(&Projects{c}),
		application.NewService(&Tags{c}),
		application.NewService(&Player{c}),
	}
}

type Tasks struct{ core *core.Core }

func (s *Tasks) List(ctx context.Context) ([]tasks.Task, error) { return s.core.Tasks.List(ctx) }

func (s *Tasks) Create(ctx context.Context, in tasks.Input) (tasks.Task, error) {
	return s.core.Tasks.Create(ctx, in)
}

func (s *Tasks) Update(ctx context.Context, id int64, in tasks.Input) (tasks.Task, error) {
	return s.core.Tasks.Update(ctx, id, in)
}

func (s *Tasks) Move(ctx context.Context, id int64, status tasks.Status, actualMinutes *int) (tasks.Task, error) {
	return s.core.Tasks.Move(ctx, id, status, actualMinutes)
}

func (s *Tasks) Delete(ctx context.Context, id int64) error { return s.core.Tasks.Delete(ctx, id) }

// Coins previews what a task would earn while it is being edited.
func (s *Tasks) Coins(importance, impedance, minutes int) int64 {
	return config.Coins(importance, impedance, minutes)
}

type Projects struct{ core *core.Core }

func (s *Projects) List(ctx context.Context) ([]projects.Project, error) {
	return s.core.Projects.List(ctx)
}

func (s *Projects) Create(ctx context.Context, title string) (projects.Project, error) {
	return s.core.Projects.Create(ctx, title)
}

type Tags struct{ core *core.Core }

func (s *Tags) List(ctx context.Context) ([]tags.Tag, error) { return s.core.Tags.List(ctx) }

// Player covers what belongs to the user rather than to any one page.
type Player struct{ core *core.Core }

func (s *Player) Balances(ctx context.Context) (ledger.Balances, error) { return s.core.Balances(ctx) }

func (s *Player) UI(ctx context.Context) (settings.UI, error) { return s.core.Settings.UI(ctx) }

func (s *Player) SaveUI(ctx context.Context, ui settings.UI) error {
	return s.core.Settings.SaveUI(ctx, ui)
}
