package client

import (
	"context"
	"time"
)

// A connection rarely survives that this computer sleeps, so the app watches out for it.

const (
	beatEvery = 5 * time.Second
	// A longer pause between two beats means that the whole app was standing still. Modern laptops often sleep
	// without counting it as sleep, so this is the only sign.
	stoodStill = 30 * time.Second
)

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
	total, slept := c.uptime()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
		t, s := c.uptime()
		gap := asleep(t-total, s-slept)
		total, slept = t, s
		if gap < time.Second {
			continue
		}
		// Finding out that it is dead would take a while.
		c.restart()
	}
}
