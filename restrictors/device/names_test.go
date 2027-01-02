package device

import (
	"bytes"
	"context"
	"encoding/binary"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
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

type pipe struct {
	in  chan []byte
	out chan []byte
}

func (p pipe) Read(b []byte) (int, error) {
	packet, ok := <-p.in
	if !ok {
		return 0, io.EOF
	}
	return copy(b, packet), nil
}

func (p pipe) Write(b []byte) (int, error) {
	p.out <- bytes.Clone(b)
	return len(b), nil
}

func TestTunnel(t *testing.T) {
	n := &Names{meter: metered(t, nil), site: named, ask: real}
	p := pipe{make(chan []byte), make(chan []byte, 1)}
	done := make(chan error, 1)
	go func() { done <- n.Tunnel(t.Context(), p) }()
	q := query("www.youtube.com", typeA)
	packet := make([]byte, 28, 28+len(q))
	packet[0], packet[8], packet[9] = 0x45, 64, 17
	binary.BigEndian.PutUint16(packet[2:], uint16(28+len(q)))
	copy(packet[12:], []byte{10, 0, 0, 1, 10, 0, 0, 2})
	copy(packet[20:], []byte{0x30, 0x39, 0, 53})
	packet = append(packet, q...)
	web := bytes.Clone(packet)
	web[23] = 80
	p.in <- []byte{0x60, 1, 2} // Anything that isn't a question is left alone.
	p.in <- web
	p.in <- packet
	got := <-p.out
	if checksum(got[:20]) != 0 || int(binary.BigEndian.Uint16(got[2:])) != len(got) || !bytes.Equal(got[12:20], []byte{10, 0, 0, 2, 10, 0, 0, 1}) ||
		!bytes.Equal(got[20:24], []byte{0, 53, 0x30, 0x39}) || int(binary.BigEndian.Uint16(got[24:])) != len(got)-20 || !bytes.HasSuffix(got, []byte{0, 4, 0, 0, 0, 0}) {
		t.Errorf("answered %x", got)
	}
	close(p.in)
	if err := <-done; err != io.EOF {
		t.Error(err)
	}
}

func TestPhone(t *testing.T) {
	p := NewPhone(metered(t, map[string]int64{"instagram": 60_000}))
	h := p.Middleware(http.NotFoundHandler())
	look := func(at ...string) string {
		t.Helper()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "/restrictors/look?"+url.Values{"at": at}.Encode(), nil))
		return strings.TrimSpace(w.Body.String())
	}
	for want, at := range map[string][]string{
		"[]":    {"com.android.launcher3 ", "com.instagram.android "},
		"[0]":   {"com.google.android.youtube "},
		"[1]":   {"com.android.chrome www.instagram.com", "com.brave.browser m.youtube.com"},
		"[0,1]": {"com.mojang.minecraftpe ", "com.google.android.youtube "},
	} {
		if got := look(at...); got != want {
			t.Errorf("%v has to close %s, want %s", at, got, want)
		}
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/api/call", nil))
	if w.Code != 404 {
		t.Error("it answers what isn't for it")
	}
}
