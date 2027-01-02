package device

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"gvisor.dev/gvisor/pkg/tcpip"
	"gvisor.dev/gvisor/pkg/tcpip/adapters/gonet"
	"gvisor.dev/gvisor/pkg/tcpip/network/ipv4"

	"questline/restrictors"
)

type pipe struct{ in, out chan []byte }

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

// handset is a phone with a tunnel, and the programs on it.
type handset struct {
	*testing.T
	phone *Phone
	h     http.Handler
	pipe  pipe
	// net is the network of the phone, which is the other end of the tunnel.
	net *relay
	// site is where every real address leads.
	site *httptest.Server
	now  time.Time
}

func newHandset(t *testing.T, left map[string]int64) *handset {
	s := &handset{T: t, pipe: pipe{make(chan []byte, 64), make(chan []byte, 64)}}
	s.site = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "page of ", r.Host) }))
	t.Cleanup(s.site.Close)
	m := metered(t, left)
	s.now = time.Now().Add(time.Second)
	m.now = func() time.Time { return s.now }
	p, err := NewPhone(m)
	if err != nil {
		t.Fatal(err)
	}
	p.names.ask = real
	p.names.site = func(_ context.Context, host string) string {
		if reward := restrictors.Stream(host); reward != "" {
			return reward
		}
		return restrictors.Site(host)
	}
	p.relay.dial = func(ctx context.Context, address string) (net.Conn, error) {
		if !strings.HasSuffix(address, ".com:443") {
			return nil, fmt.Errorf("asked for %s", address)
		}
		return (&net.Dialer{}).DialContext(ctx, "tcp", s.site.Listener.Addr().String())
	}
	if s.net, err = newRelay(nil, nil, nil); err != nil {
		t.Fatal(err)
	}
	s.phone, s.h = p, p.Middleware(http.NotFoundHandler())
	go func() { _ = tunnel(t.Context(), s.pipe, p.names, p.relay) }()
	return s
}

// plug lets packets of connections go both ways. Before that, a test can ask for names by hand.
func (s *handset) plug() {
	go func() {
		for p := range s.pipe.out {
			s.net.put(p)
		}
	}()
	go func() {
		for p := s.net.take(s.Context()); p != nil; p = s.net.take(s.Context()) {
			s.pipe.in <- p
		}
	}()
}

func (s *handset) address(host string) [4]byte {
	s.Helper()
	q := query(host, typeA)
	packet := make([]byte, 28, 28+len(q))
	packet[0], packet[8], packet[9] = 0x45, 64, 17
	binary.BigEndian.PutUint16(packet[2:], uint16(28+len(q)))
	copy(packet[12:], []byte{10, 0, 0, 1, 10, 0, 0, 2})
	copy(packet[20:], []byte{0x30, 0x39, 0, 53})
	s.pipe.in <- append(packet, q...)
	got := <-s.pipe.out
	if checksum(got[:20]) != 0 || int(binary.BigEndian.Uint16(got[2:])) != len(got) || !bytes.Equal(got[12:20], []byte{10, 0, 0, 2, 10, 0, 0, 1}) ||
		!bytes.Equal(got[20:24], []byte{0, 53, 0x30, 0x39}) || int(binary.BigEndian.Uint16(got[24:])) != len(got)-20 {
		s.Fatalf("answered %x", got)
	}
	return [4]byte(got[len(got)-4:])
}

func (s *handset) look(apps ...string) string {
	s.Helper()
	w := httptest.NewRecorder()
	s.h.ServeHTTP(w, httptest.NewRequest("GET", "/restrictors/look?"+url.Values{"at": apps}.Encode(), nil))
	return strings.TrimSpace(w.Body.String())
}

func (s *handset) dial(to [4]byte) (net.Conn, error) {
	ctx, cancel := context.WithTimeout(s.Context(), 3*time.Second)
	defer cancel()
	return gonet.DialTCPWithBind(ctx, s.net.stack, tcpip.FullAddress{NIC: 1, Addr: tcpip.AddrFrom4([4]byte{10, 0, 0, 1})},
		tcpip.FullAddress{NIC: 1, Addr: tcpip.AddrFrom4(to), Port: 443}, ipv4.ProtocolNumber)
}

func (s *handset) spent(reward string, left int64) time.Duration {
	s.phone.meter.mu.Lock()
	defer s.phone.meter.mu.Unlock()
	return time.Duration(left-s.phone.meter.left(reward)) * time.Millisecond
}

func TestAppsOnThePhone(t *testing.T) {
	s := newHandset(t, map[string]int64{"instagram": 60_000})
	for want, apps := range map[string][]string{
		"[]": {"com.android.launcher3", "com.instagram.android", "com.android.chrome"}, `["com.google.android.youtube"]`: {"com.google.android.youtube"},
		`["com.mojang.minecraftpe","com.google.android.youtube"]`: {"com.mojang.minecraftpe", "com.google.android.youtube"},
	} {
		if got := s.look(apps...); got != want {
			t.Errorf("%v has to close %s, want %s", apps, got, want)
		}
	}
	for _, c := range []struct{ path, closed string }{{"/restrictors/policy", `["com.google.android.youtube"]`}, {"/restrictors/emergency", "[]"}} {
		w := httptest.NewRecorder()
		s.h.ServeHTTP(w, httptest.NewRequest("GET", c.path, nil))
		if got := s.look("com.google.android.youtube"); !strings.Contains(w.Body.String(), `"allowances":[`) || got != c.closed {
			t.Errorf("after %s (%s) it closes %s", c.path, w.Body, got)
		}
	}
	w := httptest.NewRecorder()
	s.h.ServeHTTP(w, httptest.NewRequest("GET", "/api/call", nil))
	if w.Code != 404 {
		t.Error("it answers what isn't for it")
	}
}

// A browser opens a page, reads on, leaves it alone, and runs out of time.
func TestSitesOnThePhone(t *testing.T) {
	const left = 300_000
	s := newHandset(t, map[string]int64{"youtube": left})
	nowhere := [4]byte{}
	video, page := s.address("rr1.googlevideo.com"), s.address("m.youtube.com")
	if page[0] != standA || page[1] != standB || video == page || s.address("m.youtube.com") != page || s.address("www.instagram.com") != nowhere || s.address("example.org") != [4]byte{9, 9, 9, 9} {
		t.Fatalf("the page is at %v, and its video at %v", page, video)
	}
	s.plug()
	s.look("com.android.chrome")
	c, err := s.dial(page)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	// What is in it stays between the browser and the site.
	secret := tls.Client(c, &tls.Config{RootCAs: s.site.Client().Transport.(*http.Transport).TLSClientConfig.RootCAs, ServerName: "example.com"})
	client := &http.Client{Timeout: 3 * time.Second, Transport: &http.Transport{DialTLSContext: func(context.Context, string, string) (net.Conn, error) { return secret, nil }}}
	get := func() error {
		res, err := client.Get("https://m.youtube.com/watch?" + strings.Repeat("x", 100))
		if err != nil {
			return err
		}
		defer res.Body.Close()
		if body, _ := io.ReadAll(res.Body); string(body) != "page of m.youtube.com" {
			t.Errorf("the page says %s", body)
		}
		return nil
	}
	pass := func(d time.Duration, looking bool) {
		for range int(d / time.Second) {
			s.now = s.now.Add(time.Second)
			if looking {
				s.look("com.android.chrome")
			}
		}
	}
	for range 4 { // It asks for something every half minute.
		if err := get(); err != nil {
			t.Fatal(err)
		}
		pass(30*time.Second, true)
	}
	if got := s.spent("youtube", left); got < 89*time.Second || got > 91*time.Second {
		t.Errorf("a minute and a half counts as %v", got)
	}
	// Elsewhere for ten minutes, and then with the phone in a pocket, where it goes on by itself.
	pass(10*time.Minute, true)
	pass(time.Minute, false)
	for range 3 {
		if err := get(); err != nil {
			t.Fatal(err)
		}
		pass(30*time.Second, false)
	}
	if got := s.spent("youtube", left); got > 91*time.Second {
		t.Errorf("time that nobody used it counts, %v in all", got)
	}
	// Once it runs out, the page that is open is over, and so is a new one.
	s.phone.meter.mu.Lock()
	s.phone.meter.Allowances, s.phone.meter.heard = nil, s.now
	s.phone.meter.mu.Unlock()
	s.look("com.android.chrome")
	time.Sleep(50 * time.Millisecond)
	if get() == nil {
		t.Error("the page goes on without time")
	}
	if c, err := s.dial(page); err == nil {
		_ = c.SetReadDeadline(time.Now().Add(time.Second))
		if _, err := c.Read(make([]byte, 1)); err == nil || strings.Contains(err.Error(), "timeout") {
			t.Error("a new page opens without time")
		}
	}
}

// Android only tells apps about others that they name.
func TestManifestNamesEveryApp(t *testing.T) {
	raw, err := os.ReadFile("../../build/android/app/src/main/AndroidManifest.xml")
	if err != nil {
		t.Fatal(err)
	}
	for _, app := range restrictors.Apart() {
		if !strings.Contains(string(raw), `<package android:name="`+app+`" />`) {
			t.Errorf("the manifest doesn't name %s", app)
		}
	}
}
