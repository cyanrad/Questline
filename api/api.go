// Package api is what the server offers to its clients: every exported method of the types in here can be
// called over the network by its name. Each one is a thin pass-through to the core.
package api

import (
	"context"
	"encoding/base64"
	"time"

	"questline/core"
	"questline/core/agent"
	"questline/core/chat"
	"questline/core/chests"
	"questline/core/dungeon"
	"questline/core/home"
	"questline/core/ideas"
	"questline/core/ledger"
	"questline/core/mastery"
	"questline/core/planner"
	"questline/core/projects"
	"questline/core/rewards"
	"questline/core/tags"
	"questline/core/tasks"
)

type Tasks struct{ core *core.Core }

type Planner struct{ core *core.Core }

func (s *Planner) View(ctx context.Context, first, today string) (planner.View, error) {
	return s.core.Planner.View(ctx, first, today)
}

func (s *Planner) Apply(ctx context.Context, revision int64, changes []planner.Change) ([]planner.Change, error) {
	return s.core.Planner.Apply(ctx, revision, changes)
}

func (s *Planner) Sessions(ctx context.Context) ([]planner.Session, error) {
	return s.core.Planner.Sessions(ctx)
}

func (s *Planner) Schedule(ctx context.Context, revision int64, slot planner.Block, in tasks.Input) (tasks.Task, error) {
	return planner.Schedule(ctx, s.core.Tasks, revision, slot, in)
}

func (s *Planner) Convert(ctx context.Context, revision int64, block planner.Block, in tasks.Input) (tasks.Task, error) {
	return planner.Convert(ctx, s.core.Tasks, revision, block, in)
}

// PlanAgent is who the user talks to about their calendar. It talks the way Robot does.
type PlanAgent struct{ core *core.Core }

func (s *PlanAgent) Latest(ctx context.Context) (chat.State, error) {
	return s.core.PlanChat.Latest(ctx)
}

func (s *PlanAgent) Open(ctx context.Context, id int64) (chat.State, error) {
	return s.core.PlanChat.Open(ctx, id)
}

func (s *PlanAgent) Delete(ctx context.Context, id int64) (chat.State, error) {
	return s.core.PlanChat.Delete(ctx, id)
}

// Say sends a message together with what the user has in front of them. The answer arrives with events.
func (s *PlanAgent) Say(ctx context.Context, id int64, text string, images []string, where planner.Where) (chat.State, error) {
	around, err := s.core.Plans.Around(ctx, where)
	if err != nil {
		return chat.State{}, err
	}
	return s.core.PlanChat.Say(ctx, id, text, images, around)
}

func (s *PlanAgent) Stop() { s.core.PlanChat.Stop() }

func (s *PlanAgent) Choice(ctx context.Context) (agent.Choice, error) {
	return s.core.PlanAgent.Choice(ctx)
}

func (s *PlanAgent) Choose(ctx context.Context, choice agent.Choice) error {
	return s.core.PlanAgent.Choose(ctx, choice)
}

func (s *PlanAgent) Plans(ctx context.Context, chat int64) ([]planner.Plan, error) {
	return s.core.Plans.Plans(ctx, chat)
}

// Preview shows a week as it would be with a plan that is still open.
func (s *PlanAgent) Preview(ctx context.Context, id int64, first, today string) ([]planner.Block, error) {
	return s.core.Plans.Preview(ctx, id, first, today)
}

func (s *PlanAgent) Approve(ctx context.Context, id int64) error {
	return s.core.Plans.Approve(ctx, id)
}

func (s *PlanAgent) Discard(ctx context.Context, id int64) error {
	return s.core.Plans.Discard(ctx, id)
}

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

// RunTimer starts or pauses a task's timer.
func (s *Tasks) RunTimer(ctx context.Context, id int64, run bool) (tasks.Task, error) {
	return s.core.Tasks.RunTimer(ctx, id, run)
}

// SetTimer makes a task's timer show a number of minutes. 0 resets it.
func (s *Tasks) SetTimer(ctx context.Context, id int64, minutes int) (tasks.Task, error) {
	return s.core.Tasks.SetTimer(ctx, id, minutes)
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

func (s *Tags) Update(ctx context.Context, id int64, name string, parentID *int64, color tags.Color) (tags.Tag, error) {
	return s.core.Tags.Update(ctx, id, name, parentID, color)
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

func (s *Rewards) Access(ctx context.Context, active []int64) (rewards.Policy, error) {
	return s.core.Rewards.Access(ctx, active)
}

func (s *Rewards) Emergency(ctx context.Context) error {
	return s.core.Rewards.Emergency(ctx)
}

func (s *Rewards) Attach(ctx context.Context, id, rewardID int64) error {
	return s.core.Rewards.Attach(ctx, id, rewardID)
}

func (s *Rewards) RemoveRestrictor(ctx context.Context, id int64) error {
	return s.core.Rewards.RemoveRestrictor(ctx, id)
}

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

func (s *Rewards) Adjust(ctx context.Context, id, left int64) error {
	return s.core.Rewards.Adjust(ctx, id, left)
}

type Home struct{ core *core.Core }

func (s *Home) State(ctx context.Context) (home.State, error) { return s.core.HomeState(ctx) }

func (s *Home) Buy(ctx context.Context, kind home.Kind, key string) (home.State, error) {
	return s.core.Home.Buy(ctx, kind, key)
}

// Move puts a piece of furniture somewhere else in its room.
func (s *Home) Move(ctx context.Context, key string, x, y, z float64) (home.State, error) {
	return s.core.Home.Move(ctx, key, x, y, z)
}

// Wear pins on a medal. An empty one takes it off.
func (s *Home) Wear(ctx context.Context, medal string) (home.State, error) {
	return s.core.Home.Wear(ctx, medal)
}

func (s *Home) UseTheme(ctx context.Context, theme string) (home.State, error) {
	return s.core.Home.UseTheme(ctx, theme)
}

// Explore pays to start a hobby or a side project.
func (s *Home) Explore(ctx context.Context, kind home.PursuitKind, name string, vertical projects.Vertical) (home.State, error) {
	return s.core.Home.Explore(ctx, kind, name, vertical)
}

// Mastery is what a skill gives back at a level.
type Mastery struct{ core *core.Core }

func (s *Mastery) List(ctx context.Context) ([]mastery.Reward, error) {
	return s.core.Mastery.List(ctx)
}

func (s *Mastery) Claim(ctx context.Context, id int64) (rewards.Purchase, error) {
	return s.core.Mastery.Claim(ctx, id)
}

func (s *Mastery) Remove(ctx context.Context, id int64) error { return s.core.Mastery.Remove(ctx, id) }

type Chests struct{ core *core.Core }

func (s *Chests) State(ctx context.Context) (chests.State, error) { return s.core.Chests.State(ctx) }

// Open pays for a chest and returns what is in it.
func (s *Chests) Open(ctx context.Context) (chests.Prize, error) { return s.core.Chests.Open(ctx) }

// Ideas are what the robot made, until the user decides.
type Ideas struct{ core *core.Core }

func (s *Ideas) List(ctx context.Context) ([]ideas.Idea, error) { return s.core.Ideas.List(ctx) }

func (s *Ideas) Approve(ctx context.Context, id int64) ([]ideas.Idea, error) {
	return s.core.Ideas.Approve(ctx, id)
}

func (s *Ideas) Dismiss(ctx context.Context, id int64) ([]ideas.Idea, error) {
	return s.core.Ideas.Dismiss(ctx, id)
}

// Withdraw takes something out of the dungeon again.
func (s *Ideas) Withdraw(ctx context.Context, id int64) ([]ideas.Idea, error) {
	return s.core.Ideas.Withdraw(ctx, id)
}

// Tried says what the game thinks of something that the robot made for it, with a picture in base64 if it is fine.
func (s *Ideas) Tried(id int64, picture string, complaints []string) error {
	raw, err := base64.StdEncoding.DecodeString(picture)
	if err == nil {
		s.core.Ideas.Tried(id, raw, complaints)
	}
	return err
}

// Painted hands over a picture that the robot asked for, in base64.
func (s *Ideas) Painted(id int64, picture string) error {
	raw, err := base64.StdEncoding.DecodeString(picture)
	if err == nil {
		s.core.Ideas.Painted(id, raw)
	}
	return err
}

// Robot is who the user talks to about new things.
type Robot struct{ core *core.Core }

func (s *Robot) Latest(ctx context.Context) (chat.State, error) { return s.core.Chat.Latest(ctx) }

func (s *Robot) Open(ctx context.Context, id int64) (chat.State, error) {
	return s.core.Chat.Open(ctx, id)
}

func (s *Robot) Delete(ctx context.Context, id int64) (chat.State, error) {
	return s.core.Chat.Delete(ctx, id)
}

// Say sends a message. The answer arrives with events.
func (s *Robot) Say(ctx context.Context, id int64, text string, images []string) (chat.State, error) {
	return s.core.Chat.Say(ctx, id, text, images, "")
}

func (s *Robot) Stop() { s.core.Chat.Stop() }

// Attach keeps a picture for a message, given as a data URL, and returns its name.
func (s *Robot) Attach(data string) (string, error) { return s.core.Chat.Attach(data) }

func (s *Robot) Providers() ([]agent.Status, error) { return s.core.Agent.Status() }

func (s *Robot) Choice(ctx context.Context) (agent.Choice, error) { return s.core.Agent.Choice(ctx) }

func (s *Robot) Choose(ctx context.Context, choice agent.Choice) error {
	return s.core.Agent.Choose(ctx, choice)
}

// SaveKey keeps an API key on the server. An empty one removes it. It can't be read back.
func (s *Robot) SaveKey(provider agent.Provider, key string) ([]agent.Status, error) {
	if err := s.core.Agent.SaveKey(provider, key); err != nil {
		return nil, err
	}
	return s.core.Agent.Status()
}

// Player covers what belongs to the user rather than to any one page.
type Player struct{ core *core.Core }

func (s *Player) Balances(ctx context.Context) (ledger.Balances, error) { return s.core.Balances(ctx) }

// SaveHidden remembers which verticals are left out of the task and project pages.
func (s *Player) SaveHidden(ctx context.Context, verticals []string) error {
	return s.core.Settings.SaveHidden(ctx, verticals)
}

func (s *Player) SaveSort(ctx context.Context, sort map[string]string) error {
	return s.core.Settings.SaveSort(ctx, sort)
}

// Dungeon keeps the save of the dungeon game, and has no part in the game itself.
type Dungeon struct{ core *core.Core }

// State tells which save is the latest, and which of some others were ever here.
func (s *Dungeon) State(ctx context.Context, about []string) (dungeon.State, error) {
	return s.core.Dungeon.State(ctx, about)
}

// Save keeps a save if it continues the latest one, and answers with the one that is the latest then.
func (s *Dungeon) Save(ctx context.Context, v dungeon.Version) (dungeon.State, error) {
	return s.core.Dungeon.Save(ctx, v)
}

// Computer is what a client tells about the computer it runs on, because the server is on another one.
type Computer struct{ api *Server }

// Slept tells that the computer slept for some milliseconds, which running timers then skip.
func (c *Computer) Slept(ctx context.Context, ms int64) error {
	if c.api.hub.others(clientOf(ctx)) {
		return nil // Somebody is at another computer, and that one was awake.
	}
	return c.api.core.Tasks.Skip(ctx, time.Duration(ms)*time.Millisecond)
}

// Back tells that a client was started, and for how many milliseconds its computer has been awake. When that
// is less than nobody was seen for, the computer was off or asleep for the rest.
func (c *Computer) Back(ctx context.Context, awake int64) error {
	if c.api.hub.others(clientOf(ctx)) {
		return nil
	}
	return c.api.core.Tasks.Back(ctx, time.Duration(awake)*time.Millisecond)
}
