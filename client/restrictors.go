package client

import (
	"context"
	"errors"

	"questline/restrictors"
)

// Meter tells the server what was used of the time that is counted, and returns what is left of it. Only the names
// of rewards leave the device, never what was open.
func (c *Client) Meter(ctx context.Context, used []restrictors.Span) (restrictors.Policy, error) {
	var reply struct {
		Result *restrictors.Policy `json:"result"`
	}
	if used == nil {
		used = []restrictors.Span{}
	}
	if err := c.call(ctx, &reply, "Rewards.Meter", used); err != nil {
		return restrictors.Policy{}, err
	}
	if reply.Result == nil {
		return restrictors.Policy{}, errors.New("the server said nothing")
	}
	return *reply.Result, nil
}

// SelectServer takes the best address there is, for a program that has nobody to show a connection to.
func (c *Client) SelectServer(ctx context.Context) {
	server, _, err := c.pick(ctx, c.config.Servers)
	if err == nil {
		c.mu.Lock()
		c.use(server)
		c.mu.Unlock()
	}
}
