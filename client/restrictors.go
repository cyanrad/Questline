package client

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"time"
)

// Only a matching rule number leaves the device. Never send tab URLs, window
// titles or a list of open programs to Questline.
type Rule struct {
	ID       int64    `json:"id"`
	RewardID int64    `json:"rewardId"`
	Sites    []string `json:"sites"`
	Android  []string `json:"android"`
	Windows  []string `json:"windows"`
	LeftMS   int64    `json:"leftMs"`
}

type Policy struct {
	Online         bool   `json:"-"`
	Rules          []Rule `json:"rules"`
	Now            int64  `json:"now"`
	EmergencyUntil int64  `json:"emergencyUntil"`
}

// Guard is used serially by the device observer. The on-disk fallback includes
// targets and a fixed emergency deadline, never an offline pool of paid time.
type Guard struct {
	server *Client
	file   string
	last   Policy
	cached string
	seen   time.Time
}

func NewGuard(c *Client, folder string) *Guard {
	g := &Guard{server: c, file: filepath.Join(folder, "restrictors.json")}
	if raw, err := os.ReadFile(g.file); err == nil {
		var saved Policy
		if json.Unmarshal(raw, &saved) == nil {
			g.last = saved
			g.cached = string(raw)
		}
	}
	return g
}

func (g *Guard) SetServer(c *Client) { g.server = c }

func (g *Guard) Sync(ctx context.Context, active []int64) Policy {
	ctx, cancel := context.WithTimeout(ctx, 2500*time.Millisecond)
	defer cancel()
	var reply struct {
		Result *Policy `json:"result"`
	}
	if err := g.server.call(ctx, &reply, "Rewards.Access", active); err != nil || reply.Result == nil || reply.Result.Now == 0 {
		return g.offline(time.Now())
	}
	p := *reply.Result
	p.Online = true
	p.Rules = slices.DeleteFunc(p.Rules, func(r Rule) bool { return r.RewardID == 0 })
	now := time.Now()
	g.seen = now
	g.last = p
	// Preserve the server's duration despite clock skew. A cache rewrite is
	// needed only when the set of targets or the emergency changes.
	saved := Policy{Rules: slices.Clone(p.Rules)}
	for i := range saved.Rules {
		saved.Rules[i].LeftMS = 0
	}
	if p.EmergencyUntil > p.Now {
		saved.EmergencyUntil = p.EmergencyUntil
	}
	if raw, err := json.Marshal(saved); err == nil && string(raw) != g.cached {
		if os.WriteFile(g.file+".new", raw, 0600) == nil && os.Rename(g.file+".new", g.file) == nil {
			g.cached = string(raw)
		}
	}
	return p
}

func (g *Guard) offline(now time.Time) Policy {
	p := g.last
	p.Online = false
	if g.seen.IsZero() {
		p.Now = now.UnixMilli()
	} else {
		elapsed := max(0, now.UnixMilli()-g.seen.UnixMilli())
		p.Now += elapsed
		p.Rules = slices.Clone(p.Rules)
		for i, r := range p.Rules {
			p.Rules[i].LeftMS = max(0, min(5000, r.LeftMS)-elapsed)
		}
	}
	return p
}

// SelectServer lets the standalone Windows observer use the app's normal
// address selection and credential vault without announcing another awake PC.
func (c *Client) SelectServer(ctx context.Context) {
	server, _, err := c.pick(ctx, c.config.Servers)
	if err == nil {
		c.mu.Lock()
		c.use(server)
		c.mu.Unlock()
	}
}
