// Package services exposes the core to the frontend. Each method is a thin pass-through.
package services

import (
	"context"

	"questline/core"
	"questline/core/event"
	"questline/core/gallery"
	"questline/core/ledger"
	"questline/core/projects"
	"questline/core/rewards"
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
		application.NewService(&Rewards{c}),
		application.NewService(&Gallery{c}),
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

// Preview tells what a task would earn while it is being edited.
func (s *Tasks) Preview(ctx context.Context, id int64, in tasks.Input) (tasks.Preview, error) {
	return s.core.Tasks.Preview(ctx, id, in)
}

// Gains lists the level-ups each unfinished task would bring.
func (s *Tasks) Gains(ctx context.Context) (map[int64][]ledger.Gain, error) {
	return s.core.Tasks.Gains(ctx)
}

type Projects struct{ core *core.Core }

func (s *Projects) List(ctx context.Context) ([]projects.Project, error) {
	return s.core.Projects.List(ctx)
}

func (s *Projects) Create(ctx context.Context, in projects.Input) (projects.Project, error) {
	return s.core.Projects.Create(ctx, in)
}

func (s *Projects) Update(ctx context.Context, id int64, in projects.Input) (projects.Project, error) {
	return s.core.Projects.Update(ctx, id, in)
}

func (s *Projects) Delete(ctx context.Context, id int64) error {
	return s.core.Projects.Delete(ctx, id)
}

// Preview tells what a project would earn while it is being edited.
func (s *Projects) Preview(ctx context.Context, id int64, in projects.Input) (projects.Preview, error) {
	return s.core.Projects.Preview(ctx, id, in)
}

type Tags struct{ core *core.Core }

func (s *Tags) List(ctx context.Context) ([]tags.Tag, error) { return s.core.Tags.List(ctx) }

func (s *Tags) Create(ctx context.Context, name string, parentID *int64, x, y float64) (tags.Tag, error) {
	return s.core.Tags.Create(ctx, name, parentID, x, y)
}

func (s *Tags) Update(ctx context.Context, id int64, name string, parentID *int64) (tags.Tag, error) {
	return s.core.Tags.Update(ctx, id, name, parentID)
}

func (s *Tags) Detail(ctx context.Context, id int64) (tags.Detail, error) {
	return s.core.Tags.Detail(ctx, id)
}

func (s *Tags) MarkSeen(ctx context.Context) ([]tags.Tag, error) { return s.core.Tags.MarkSeen(ctx) }

func (s *Tags) Reparent(ctx context.Context, id int64, parentID *int64) (tags.Tag, error) {
	return s.core.Tags.Reparent(ctx, id, parentID)
}

func (s *Tags) Place(ctx context.Context, id int64, x, y float64) (tags.Tag, error) {
	return s.core.Tags.Place(ctx, id, x, y)
}

func (s *Tags) Delete(ctx context.Context, id int64, moves []tags.Move) error {
	return s.core.Tags.Delete(ctx, id, moves)
}

type Rewards struct{ core *core.Core }

func (s *Rewards) List(ctx context.Context) ([]rewards.Reward, error) {
	return s.core.Rewards.List(ctx)
}

func (s *Rewards) Purchases(ctx context.Context) ([]rewards.Purchase, error) {
	return s.core.Rewards.Purchases(ctx)
}

func (s *Rewards) Similar(ctx context.Context, id int64, title string) ([]rewards.Reward, error) {
	return s.core.Rewards.Similar(ctx, id, title)
}

func (s *Rewards) Create(ctx context.Context, in rewards.Input, sure bool) (rewards.Reward, error) {
	return s.core.Rewards.Create(ctx, in, sure)
}

func (s *Rewards) Update(ctx context.Context, id int64, in rewards.Input, sure bool) (rewards.Reward, error) {
	return s.core.Rewards.Update(ctx, id, in, sure)
}

func (s *Rewards) Delete(ctx context.Context, id int64) error { return s.core.Rewards.Delete(ctx, id) }

func (s *Rewards) Buy(ctx context.Context, id int64) (rewards.Purchase, error) {
	return s.core.Rewards.Buy(ctx, id)
}

func (s *Rewards) Redeem(ctx context.Context, purchaseID int64) (rewards.Purchase, error) {
	return s.core.Rewards.Redeem(ctx, purchaseID)
}

type Gallery struct{ core *core.Core }

func (s *Gallery) State(ctx context.Context) (gallery.State, error) { return s.core.Gallery.State(ctx) }

func (s *Gallery) Buy(ctx context.Context, kind gallery.Kind, key string) (gallery.State, error) {
	return s.core.Gallery.Buy(ctx, kind, key)
}

// Place moves an artifact to a stand, swapping it with whatever is there.
func (s *Gallery) Place(ctx context.Context, key string, position int) (gallery.State, error) {
	return s.core.Gallery.Place(ctx, key, position)
}

// Wear puts on a title. An empty one takes it off.
func (s *Gallery) Wear(ctx context.Context, title string) (gallery.State, error) {
	return s.core.Gallery.Wear(ctx, title)
}

func (s *Gallery) UseTheme(ctx context.Context, theme string) (gallery.State, error) {
	return s.core.Gallery.UseTheme(ctx, theme)
}

// Explore pays to start a hobby or a side project.
func (s *Gallery) Explore(ctx context.Context, kind gallery.PursuitKind, name string) (gallery.State, error) {
	return s.core.Gallery.Explore(ctx, kind, name)
}

func (s *Gallery) Conclude(ctx context.Context, pursuitID int64) (gallery.State, error) {
	return s.core.Gallery.Conclude(ctx, pursuitID)
}

// Player covers what belongs to the user rather than to any one page.
type Player struct{ core *core.Core }

func (s *Player) Balances(ctx context.Context) (ledger.Balances, error) { return s.core.Balances(ctx) }

func (s *Player) SaveSort(ctx context.Context, sort map[string]string) error {
	return s.core.Settings.SaveSort(ctx, sort)
}
