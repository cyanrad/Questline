package device

import (
	"context"
	"errors"
	"io"
	"net"
	"strconv"
	"sync"
	"time"

	"gvisor.dev/gvisor/pkg/buffer"
	"gvisor.dev/gvisor/pkg/tcpip"
	"gvisor.dev/gvisor/pkg/tcpip/adapters/gonet"
	"gvisor.dev/gvisor/pkg/tcpip/header"
	"gvisor.dev/gvisor/pkg/tcpip/link/channel"
	"gvisor.dev/gvisor/pkg/tcpip/network/ipv4"
	"gvisor.dev/gvisor/pkg/tcpip/stack"
	"gvisor.dev/gvisor/pkg/tcpip/transport/tcp"
	"gvisor.dev/gvisor/pkg/waiter"
)

const (
	// Addresses for stand-ins begin like this. Nobody on the internet has one of them. NetworkService.java sends them
	// into the tunnel.
	standA, standB = 198, 18

	relayMTU = 1500
	// A connection only keeps itself alive with less than this, and nobody has to be there for that.
	smallest = 100
)

// relay passes on the connections to sites that are restricted, and only those. What is in them stays encrypted. It
// sees that there is traffic, and can end it.
type relay struct {
	open    func(reward string) bool
	traffic func(reward string)
	dial    func(ctx context.Context, address string) (net.Conn, error)

	link  *channel.Endpoint
	stack *stack.Stack

	mu    sync.Mutex
	next  uint16
	hosts map[[4]byte]standing
	given map[string][4]byte
	conns map[net.Conn]string
}

type standing struct{ host, reward string }

func newRelay(open func(string) bool, traffic func(string), dial func(context.Context, string) (net.Conn, error)) (*relay, error) {
	r := &relay{
		open: open, traffic: traffic, dial: dial, hosts: map[[4]byte]standing{}, given: map[string][4]byte{}, conns: map[net.Conn]string{},
		link: channel.New(1024, relayMTU, ""),
		stack: stack.New(stack.Options{
			NetworkProtocols:   []stack.NetworkProtocolFactory{ipv4.NewProtocol},
			TransportProtocols: []stack.TransportProtocolFactory{tcp.NewProtocol},
		}),
	}
	const nic = 1
	if err := r.stack.CreateNIC(nic, r.link); err != nil {
		return nil, errors.New(err.String())
	}
	// It answers for every address that it ever gave out.
	r.stack.SetPromiscuousMode(nic, true)
	r.stack.SetSpoofing(nic, true)
	r.stack.SetRouteTable([]tcpip.Route{{Destination: header.IPv4EmptySubnet, NIC: nic}})
	sack := tcpip.TCPSACKEnabled(true)
	r.stack.SetTransportProtocolOption(tcp.ProtocolNumber, &sack)
	r.stack.SetTransportProtocolHandler(tcp.ProtocolNumber, tcp.NewForwarder(r.stack, 0, 512, r.accept).HandlePacket)
	return r, nil
}

// stand returns the address that stands for a host. The oldest one is given to somebody else when there are no more.
func (r *relay) stand(host, reward string) [4]byte {
	r.mu.Lock()
	defer r.mu.Unlock()
	if a, ok := r.given[host]; ok {
		return a
	}
	if r.next++; r.next == 0 {
		r.next = 1
	}
	a := [4]byte{standA, standB, byte(r.next >> 8), byte(r.next)}
	delete(r.given, r.hosts[a].host)
	r.given[host], r.hosts[a] = a, standing{host, reward}
	return a
}

// mine tells whether a packet goes to an address that stands for a site.
func mine(p []byte) bool { return len(p) >= 20 && p[0]>>4 == 4 && p[16] == standA && p[17] == standB }

// put hands over a packet from the phone.
func (r *relay) put(p []byte) {
	packet := stack.NewPacketBuffer(stack.PacketBufferOptions{Payload: buffer.MakeWithData(p)})
	r.link.InjectInbound(ipv4.ProtocolNumber, packet)
	packet.DecRef()
}

// take returns the next packet for the phone, or nothing when it is over.
func (r *relay) take(ctx context.Context) []byte {
	packet := r.link.ReadContext(ctx)
	if packet == nil {
		return nil
	}
	defer packet.DecRef()
	view := packet.ToView()
	defer view.Release()
	return append([]byte(nil), view.AsSlice()...)
}

func (r *relay) accept(q *tcp.ForwarderRequest) {
	to := q.ID()
	r.mu.Lock()
	at, ok := r.hosts[to.LocalAddress.As4()]
	r.mu.Unlock()
	if !ok || !r.open(at.reward) {
		q.Complete(true)
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	site, err := r.dial(ctx, net.JoinHostPort(at.host, strconv.Itoa(int(to.LocalPort))))
	cancel()
	if err != nil {
		q.Complete(true)
		return
	}
	var queue waiter.Queue
	end, problem := q.CreateEndpoint(&queue)
	q.Complete(problem != nil)
	if problem != nil {
		site.Close()
		return
	}
	r.join(gonet.NewTCPConn(&queue, end), site, at.reward)
}

// join passes everything on between two ends until both are done.
func (r *relay) join(phone, site net.Conn, reward string) {
	r.mu.Lock()
	r.conns[phone], r.conns[site] = reward, reward
	r.mu.Unlock()
	var both sync.WaitGroup
	both.Go(func() { _, _ = io.Copy(site, counter{phone, func() { r.traffic(reward) }}); finish(site) })
	both.Go(func() { _, _ = io.Copy(phone, site); finish(phone) })
	both.Wait()
	phone.Close()
	site.Close()
	r.mu.Lock()
	delete(r.conns, phone)
	delete(r.conns, site)
	r.mu.Unlock()
}

// cut ends every connection to what is closed now.
func (r *relay) cut(closed func(reward string) bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	asked := map[string]bool{}
	for c, reward := range r.conns {
		if _, ok := asked[reward]; !ok {
			asked[reward] = closed(reward)
		}
		if asked[reward] {
			c.Close()
		}
	}
}

func finish(c net.Conn) {
	if c, ok := c.(interface{ CloseWrite() error }); ok {
		_ = c.CloseWrite()
	}
}

// counter tells when somebody asks a site for something.
type counter struct {
	io.Reader
	asked func()
}

func (c counter) Read(b []byte) (int, error) {
	n, err := c.Reader.Read(b)
	if n >= smallest {
		c.asked()
	}
	return n, err
}
