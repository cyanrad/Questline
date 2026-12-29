// Package event carries live changes out of the core without knowing who is listening.
package event

import (
	"encoding/json"

	"questline/core/config"
)

const (
	Balances = "balances"
	Awarded  = "awarded"
	Timers   = "timers"   // Running timers skipped some time.
	Ideas    = "ideas"    // The robot made something.
	Paint    = "paint"    // The robot wants to see something it drew.
	Chat     = "chat"     // The robot said more.
	Planning = "planning" // The planner's agent said more.
	Plan     = "plan"     // The planner's agent made a plan, or one was decided on.
)

// Emitter delivers an event. Implementations must not block.
type Emitter func(name string, data any)

// LevelUp is one level gained by one tag.
type LevelUp struct {
	TagID  int64  `json:"tagId"`
	Name   string `json:"name"`
	Level  int    `json:"level"`
	Pearls int64  `json:"pearls"`
}

// Award is sent when finishing something earns a fresh reward. Corrections don't send it.
type Award struct {
	Coins int64 `json:"coins"`
	Gems  int64 `json:"gems"`
	// Tier is how big the celebration is, from 1 to 5. The ratings and boss flavor it.
	Tier       int         `json:"tier"`
	Importance int         `json:"importance"`
	Impedance  int         `json:"impedance"`
	Boss       config.Boss `json:"boss"`
	LevelUps   []LevelUp   `json:"levelUps"`
}

// Painting asks the app to paint something, because only it can. The answer comes back with the same ID.
type Painting struct {
	ID int64 `json:"id"`
	// Kind says how the pictures belong together.
	Kind string   `json:"kind"`
	Art  []string `json:"art"`
	// X and Y are where the window of a room is, as shares of its far wall.
	X float64 `json:"x"`
	Y float64 `json:"y"`
	// Dungeon is something for the game, which has to be tried out before it is painted.
	Dungeon *Trial `json:"dungeon"`
}

// Trial is something that the robot would like to add to the dungeon.
type Trial struct {
	Kind string `json:"kind"`
	// Key is the number of what it is a new version of, or 0.
	Key     int64           `json:"key"`
	Content json.RawMessage `json:"content"`
}
