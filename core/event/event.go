// Package event carries live changes out of the core without knowing who is listening.
package event

const (
	Balances = "balances"
	Awarded  = "awarded"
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
	Coins    int64     `json:"coins"`
	Gems     int64     `json:"gems"`
	LevelUps []LevelUp `json:"levelUps"`
}
