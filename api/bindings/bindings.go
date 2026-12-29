//go:build bindings

package bindings

import (
	"questline/api"
	"questline/client"
	"questline/core/chat"
	"questline/core/event"
	"questline/core/ideas"
	"questline/core/ledger"
	"questline/core/planner"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func init() {
	// Registering the payload types gives the frontend typed events.
	application.RegisterEvent[ledger.Balances](event.Balances)
	application.RegisterEvent[event.Award](event.Awarded)
	application.RegisterEvent[int64](event.Timers)
	application.RegisterEvent[[]ideas.Idea](event.Ideas)
	application.RegisterEvent[event.Painting](event.Paint)
	application.RegisterEvent[chat.Message](event.Chat)
	application.RegisterEvent[chat.Message](event.Planning)
	application.RegisterEvent[planner.Planned](event.Plan)
}

// All lists what a client can call.
func All() []application.Service {
	return []application.Service{
		application.NewService(&api.Tasks{}),
		application.NewService(&api.Planner{}),
		application.NewService(&api.PlanAgent{}),
		application.NewService(&api.Projects{}),
		application.NewService(&api.Tags{}),
		application.NewService(&api.Rewards{}),
		application.NewService(&api.Home{}),
		application.NewService(&api.Mastery{}),
		application.NewService(&api.Chests{}),
		application.NewService(&api.Ideas{}),
		application.NewService(&api.Robot{}),
		application.NewService(&api.Player{}),
		application.NewService(&api.Dungeon{}),
		// Vite bundles every screen on every platform, even what the phone hides.
		// Only desktop registers these local services at runtime.
		application.NewService(&client.Saves{}),
		application.NewService(&client.LocalRules{}),
		application.NewService(&api.Computer{}),
	}
}
