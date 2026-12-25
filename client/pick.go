package client

import (
	"context"
	"errors"
	"net/url"
	"slices"
	"time"
)

const (
	// Once an address answers, those above it in the list get this much longer. At home the first one answers
	// right away, and away from it nobody waits for it to time out.
	headStart = 2 * time.Second
	// How often to look whether an address higher up in the list is back.
	lookAgain = 30 * time.Second
)

// pick asks every address at once and takes the highest in the list that answers, along with those above it.
// When none does, it returns the one that can be helped, by logging in or by fixing what it complains about.
func (c *Client) pick(ctx context.Context, entries []string) (server *url.URL, above []*url.URL, err error) {
	var list []*url.URL
	for _, entry := range entries {
		if found, err := addresses(entry); err == nil {
			list = append(list, found...)
		}
	}
	if len(list) == 0 {
		return nil, nil, errNone
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	type answer struct {
		i   int
		err error
	}
	answers := make(chan answer, len(list))
	for i, u := range list {
		go func() { answers <- answer{i, c.hello(ctx, u)} }()
	}
	errs, heard := make([]error, len(list)), make([]bool, len(list))
	best := len(list)
	var enough <-chan time.Time
	for range list {
		select {
		case a := <-answers:
			heard[a.i], errs[a.i] = true, a.err
			if a.err == nil && a.i < best {
				best = a.i
				if enough == nil {
					enough = time.After(headStart)
				}
			}
			if best < len(list) && !slices.Contains(heard[:best], false) {
				return list[best], list[:best], nil
			}
		case <-enough:
			return list[best], list[:best], nil
		}
	}
	i := slices.IndexFunc(errs, func(err error) bool { return errors.Is(err, errLogin) })
	if i < 0 {
		i = max(slices.IndexFunc(errs, func(err error) bool { var no refusal; return errors.As(err, &no) }), 0)
	}
	return list[i], nil, errs[i]
}

// prefer makes the connection anew as soon as one of the addresses above the one in use answers.
func (c *Client) prefer(ctx context.Context, above []*url.URL) {
	tick := time.NewTicker(c.look)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
		for _, server := range above {
			if c.hello(ctx, server) == nil {
				c.restart()
				return
			}
		}
	}
}
