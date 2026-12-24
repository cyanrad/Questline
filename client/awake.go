package client

import (
	"context"
	"time"
)

// Timers don't count the time that this computer sleeps, but they run on the server. So this computer watches
// itself, and tells the server.

const (
	beatEvery = 5 * time.Second
	// A longer pause between two beats means that the whole app was standing still. Modern laptops often sleep
	// without counting it as sleep, so this is the only sign.
	stoodStill = 30 * time.Second
)

type awake struct {
	uptime func() (total, slept time.Duration)
	// told says that the server knows how long the computer was on when the app was started.
	told bool
	// owed is sleep that the server hasn't heard about yet.
	owed time.Duration
}

// asleep returns how long the computer slept between two beats.
func asleep(up, slept time.Duration) time.Duration {
	if up > stoodStill {
		return max(slept, up-beatEvery)
	}
	return max(slept, 0)
}

func (c *Client) watchSleep(ctx context.Context) {
	tick := time.NewTicker(beatEvery)
	defer tick.Stop()
	total, slept := c.awake.uptime()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
		t, s := c.awake.uptime()
		gap := asleep(t-total, s-slept)
		total, slept = t, s
		if gap < time.Second {
			continue
		}
		c.mu.Lock()
		c.awake.owed += gap
		c.mu.Unlock()
		// A connection rarely survives a sleep, and finding that out would take a while.
		c.restart()
	}
}

// report tells the server what it couldn't know. What doesn't get through is told the next time.
func (c *Client) report(ctx context.Context) {
	c.mu.Lock()
	told, owed := c.awake.told, c.awake.owed
	c.awake.owed = 0
	c.mu.Unlock()
	if !told {
		total, slept := c.awake.uptime()
		if c.Call(ctx, "Computer.Back", (total-slept).Milliseconds()) == nil {
			c.mu.Lock()
			c.awake.told = true
			c.mu.Unlock()
		}
	}
	if owed > 0 && c.Call(ctx, "Computer.Slept", owed.Milliseconds()) != nil {
		c.mu.Lock()
		c.awake.owed += owed
		c.mu.Unlock()
	}
}
