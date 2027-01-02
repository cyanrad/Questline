package device

import (
	"bytes"
	"context"
	"strings"
	"testing"

	"questline/restrictors"
)

func query(host string, kind uint16) []byte {
	q := []byte{0xAB, 0xCD, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0}
	for label := range strings.SplitSeq(host, ".") {
		q = append(append(q, byte(len(label))), label...)
	}
	return append(q, 0, byte(kind>>8), byte(kind), 0, 1)
}

// real answers every question with 9.9.9.9, by way of another name and for an hour.
func real(_ context.Context, q []byte) ([]byte, error) {
	out := bytes.Clone(q)
	out[2], out[3], out[7] = 0x81, 0x80, 2
	out = append(out, 0xC0, 12, 0, 5, 0, 1, 0, 0, 14, 16, 0, 2, 0xC0, 12)
	return append(out, 0xC0, 12, 0, 1, 0, 1, 0, 0, 14, 16, 0, 4, 9, 9, 9, 9), nil
}

// metered is a meter that knows how many milliseconds are left of each reward.
func metered(t *testing.T, left map[string]int64) *Meter {
	m := NewMeter(t.TempDir()+"/r.json", func(context.Context, []restrictors.Span) (restrictors.Policy, error) {
		p := restrictors.Policy{Now: 1}
		for reward, ms := range left {
			p.Allowances = append(p.Allowances, restrictors.Allowance{Reward: reward, LeftMS: ms})
		}
		return p, nil
	})
	m.Use()
	m.sync(t.Context())
	return m
}

func TestClosedSitesHaveNoAddress(t *testing.T) {
	n := &Names{meter: metered(t, map[string]int64{"instagram": 60_000}), site: named, ask: real}
	for _, c := range []struct {
		host string
		kind uint16
		size int
	}{{"www.youtube.com", typeA, 4}, {"YouTu.be", typeAAAA, 16}, {"youtube.com", 65, 0}} {
		q := query(c.host, c.kind)
		got := n.Answer(t.Context(), q)
		if len(got) != len(q)+map[int]int{0: 0, 4: 16, 16: 28}[c.size] || got[0] != 0xAB || got[2]&0x80 == 0 || got[3]&15 != 0 || !bytes.Equal(got[len(got)-c.size:], make([]byte, c.size)) {
			t.Errorf("%s has the address %x", c.host, got)
		}
	}
	open := n.Answer(t.Context(), query("www.instagram.com", typeA))
	if !bytes.HasSuffix(open, []byte{0, 0, 0, remember, 0, 4, 9, 9, 9, 9}) {
		t.Errorf("what is open has the address %x", open)
	}
	if free := n.Answer(t.Context(), query("example.org", typeA)); !bytes.HasSuffix(free, []byte{14, 16, 0, 4, 9, 9, 9, 9}) {
		t.Errorf("anything else has the address %x", free)
	}
	for _, junk := range [][]byte{nil, {1, 2}, make([]byte, 40), open, query("a.b", 1)[:14], append(query("a", 1)[:12], 63, 1, 2, 3, 4, 5)} {
		if got := n.Answer(t.Context(), junk); got != nil {
			t.Errorf("%x was answered with %x", junk, got)
		}
	}
}

func FuzzAnswer(f *testing.F) {
	f.Add(query("www.youtube.com", 1))
	raw, _ := real(context.Background(), query("a.b", 1))
	f.Add(raw)
	f.Fuzz(func(_ *testing.T, raw []byte) {
		_, _, _, _ = question(raw)
		shorten(raw)
		datagram(raw)
	})
}
