// Package event carries live changes out of the core without knowing who is listening.
package event

import "questline/core/config"

const (
	Balances = "balances"
	Awarded  = "awarded"
	Timers   = "timers" // Running timers skipped some time.
	Ideas    = "ideas"  // The agent started, finished or gave up.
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
