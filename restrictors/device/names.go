package device

import (
	"context"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"slices"
	"strings"
	"time"

	"questline/restrictors"
)

const (
	typeA, typeAAAA = 1, 28
	// Devices remember an address for this many seconds. It is short, so that closing something takes effect.
	remember = 2
	maxName  = 4096
)

var errQuery = errors.New("this isn't a question for an address")

// Names answers every program that looks up the address of a site. What is closed has none, whichever program asks,
// so it doesn't matter which browser or app somebody uses.
type Names struct {
	meter *Meter
	// site returns the reward that a host needs.
	site func(ctx context.Context, host string) string
	// stand gives a site that is open an address of its own, so that its traffic can be told apart. Without it every
	// site has its real one.
	stand func(host, reward string) [4]byte
	// ask passes a question on to somebody who knows.
	ask func(ctx context.Context, query []byte) ([]byte, error)
}

// Answer returns what to say to a question, or nothing if it makes no sense.
func (n *Names) Answer(ctx context.Context, query []byte) []byte {
	host, kind, end, err := question(query)
	if err != nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	// Both take a moment, and most of the time both are needed.
	answer := make(chan []byte, 1)
	go func() {
		raw, err := n.ask(ctx, query)
		if err != nil {
			raw = nil
		}
		answer <- raw
	}()
	reward := n.site(ctx, host)
	if reward != "" && !n.meter.Open(reward) {
		n.meter.Refresh() // It may have been bought just now, and then the next question gets an answer.
		return nowhere(query, kind, end)
	}
	if reward != "" && n.stand != nil {
		return standIn(query, kind, end, n.stand(host, reward))
	}
	raw := <-answer
	if raw == nil {
		return failed(query, end)
	}
	if reward != "" {
		shorten(raw)
	}
	return raw
}

// question reads what is asked, and where that ends.
func question(q []byte) (host string, kind uint16, end int, err error) {
	if len(q) < 17 || q[2]&0x80 != 0 || binary.BigEndian.Uint16(q[4:]) != 1 {
		return "", 0, 0, errQuery
	}
	var labels []string
	at := 12
	for at < len(q) && q[at] != 0 {
		size := int(q[at])
		if size > 63 || at+1+size >= len(q) {
			return "", 0, 0, errQuery
		}
		labels = append(labels, string(q[at+1:at+1+size]))
		at += 1 + size
	}
	if at+5 > len(q) {
		return "", 0, 0, errQuery
	}
	return strings.ToLower(strings.Join(labels, ".")), binary.BigEndian.Uint16(q[at+1:]), at + 5, nil
}

// reply starts an answer that repeats the question.
func reply(query []byte, end int, code byte) []byte {
	out := slices.Clone(query[:end])
	out[2] = 0x80 | query[2]&0x79 // An answer, to the same kind of question.
	out[3] = 0x80 | code
	clear(out[6:12])
	return out
}

func failed(query []byte, end int) []byte { return reply(query, end, 2) }

// nowhere is an address that leads nowhere, which programs give up on right away. There is nothing else about it.
func nowhere(query []byte, kind uint16, end int) []byte {
	out := reply(query, end, 0)
	size := map[uint16]int{typeA: 4, typeAAAA: 16}[kind]
	if size == 0 {
		return out
	}
	out[7] = 1
	out = append(out, 0xC0, 12, 0, byte(kind), 0, 1, 0, 0, 0, 1, 0, byte(size))
	return append(out, make([]byte, size)...)
}

// standIn is the only address that a site has. Anything else about it would lead around that.
func standIn(query []byte, kind uint16, end int, address [4]byte) []byte {
	out := reply(query, end, 0)
	if kind != typeA {
		return out
	}
	out[7] = 1
	return append(append(out, 0xC0, 12, 0, typeA, 0, 1, 0, 0, 0, remember, 0, 4), address[:]...)
}

// shorten makes sure that nobody remembers an answer for long. One that it can't read stays as it is.
func shorten(raw []byte) {
	_, _, at, err := questionOf(raw)
	if err != nil {
		return
	}
	records := int(binary.BigEndian.Uint16(raw[6:])) + int(binary.BigEndian.Uint16(raw[8:]))
	for range records {
		for at < len(raw) && raw[at] != 0 && raw[at] < 0xC0 {
			at += 1 + int(raw[at])
		}
		if at >= len(raw) {
			return
		}
		if at++; raw[at-1] >= 0xC0 {
			at++
		}
		if at+10 > len(raw) {
			return
		}
		if binary.BigEndian.Uint32(raw[at+4:]) > remember {
			binary.BigEndian.PutUint32(raw[at+4:], remember)
		}
		at += 10 + int(binary.BigEndian.Uint16(raw[at+8:]))
	}
}

// questionOf reads the question that an answer repeats.
func questionOf(answer []byte) (string, uint16, int, error) {
	if len(answer) < 12 {
		return "", 0, 0, errQuery
	}
	q := slices.Clone(answer)
	q[2] &^= 0x80
	return question(q)
}

// askOne asks the first of several servers that answers.
func askOne(servers func() []string) func(ctx context.Context, query []byte) ([]byte, error) {
	return func(ctx context.Context, query []byte) ([]byte, error) {
		err := errors.New("there is nobody to ask")
		for _, server := range servers() {
			var raw []byte
			if raw, err = askServer(ctx, "udp", server, query); err == nil && len(raw) > 2 && raw[2]&2 != 0 {
				raw, err = askServer(ctx, "tcp", server, query) // It didn't fit.
			}
			if err == nil {
				return raw, nil
			}
		}
		return nil, err
	}
}

func askServer(ctx context.Context, network, server string, query []byte) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	c, err := (&net.Dialer{}).DialContext(ctx, network, net.JoinHostPort(server, "53"))
	if err != nil {
		return nil, err
	}
	defer c.Close()
	if end, ok := ctx.Deadline(); ok {
		_ = c.SetDeadline(end)
	}
	if network == "tcp" {
		if _, err := c.Write(append(binary.BigEndian.AppendUint16(nil, uint16(len(query))), query...)); err != nil {
			return nil, err
		}
		var size [2]byte
		if _, err := io.ReadFull(c, size[:]); err != nil {
			return nil, err
		}
		raw := make([]byte, binary.BigEndian.Uint16(size[:]))
		_, err := io.ReadFull(c, raw)
		return raw, err
	}
	if _, err := c.Write(query); err != nil {
		return nil, err
	}
	raw := make([]byte, maxName)
	for {
		n, err := c.Read(raw)
		if err != nil {
			return nil, err
		}
		if n >= 12 && raw[0] == query[0] && raw[1] == query[1] {
			return raw[:n], nil
		}
	}
}

// Serve answers on a connection until it is closed.
func (n *Names) Serve(ctx context.Context, c net.PacketConn) error {
	for {
		buf := make([]byte, maxName)
		size, from, err := c.ReadFrom(buf)
		if errors.Is(err, net.ErrClosed) {
			return err
		}
		if err != nil {
			// Windows reports here that somebody didn't wait for the answer before.
			if ctx.Err() != nil {
				return ctx.Err()
			}
			continue
		}
		go func() {
			if answer := n.Answer(ctx, buf[:size]); answer != nil {
				_, _ = c.WriteTo(answer, from)
			}
		}()
	}
}

// named only knows the sites in the lists.
func named(_ context.Context, host string) string { return restrictors.Site(host) }
