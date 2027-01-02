package restrictors

// Span is a stretch of time in which something restricted was in use, by the clock of the server.
type Span struct {
	Reward string `json:"reward"`
	From   int64  `json:"from"`
	To     int64  `json:"to"`
}

// Allowance is what is left of the time that was bought for one reward.
type Allowance struct {
	Reward   string `json:"reward"`
	RewardID int64  `json:"rewardId"`
	Title    string `json:"title"`
	LeftMS   int64  `json:"leftMs"`
}

// Emergency is how long everything is open after the user asked for it, in milliseconds.
const Emergency = 10 * 60_000

// Policy is what the server lets everybody do.
type Policy struct {
	Now            int64       `json:"now"`
	EmergencyUntil int64       `json:"emergencyUntil"`
	Allowances     []Allowance `json:"allowances"`
}
