package device

import (
	"context"
	"encoding/binary"
	"io"
	"sync"
)

// tunnel answers the raw packets that Android hands over, until it is closed. These are questions for the addresses of
// sites, and the traffic of those that are restricted. Nothing else ever gets here.
func tunnel(ctx context.Context, t io.ReadWriter, n *Names, r *relay) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	var writing sync.Mutex
	write := func(p []byte) {
		writing.Lock()
		defer writing.Unlock()
		_, _ = t.Write(p) // The tunnel is closed if this fails, and then there is nothing more to read.
	}
	go func() {
		for p := r.take(ctx); p != nil; p = r.take(ctx) {
			write(p)
		}
	}()
	busy := make(chan struct{}, 64)
	buf := make([]byte, 32<<10)
	for {
		size, err := t.Read(buf)
		if err != nil {
			return err
		}
		packet := append([]byte(nil), buf[:size]...)
		if mine(packet) {
			r.put(packet)
			continue
		}
		head, query := datagram(packet)
		if query == nil {
			continue
		}
		busy <- struct{}{}
		go func() {
			defer func() { <-busy }()
			if answer := n.Answer(ctx, query); answer != nil {
				write(back(packet, head, answer))
			}
		}()
	}
}

// datagram returns the size of the IP header and what is in a packet, or nothing if it isn't a question for a name.
func datagram(p []byte) (int, []byte) {
	if len(p) < 28 || p[0]>>4 != 4 || p[9] != 17 || binary.BigEndian.Uint16(p[6:])&0x3FFF != 0 {
		return 0, nil
	}
	head, total := int(p[0]&15)*4, int(binary.BigEndian.Uint16(p[2:]))
	if head < 20 || total > len(p) || head+8 > total || binary.BigEndian.Uint16(p[head+2:]) != 53 {
		return 0, nil
	}
	return head, p[head+8 : total]
}

// back wraps an answer into a packet to whoever sent the question.
func back(p []byte, head int, answer []byte) []byte {
	size := 28 + len(answer)
	out := make([]byte, 28, size)
	out[0], out[8], out[9] = 0x45, 64, 17
	binary.BigEndian.PutUint16(out[2:], uint16(size))
	copy(out[12:16], p[16:20])
	copy(out[16:20], p[12:16])
	binary.BigEndian.PutUint16(out[10:], checksum(out[:20]))
	copy(out[20:22], p[head+2:head+4])
	copy(out[22:24], p[head:head+2])
	binary.BigEndian.PutUint16(out[24:], uint16(8+len(answer)))
	// Without a checksum of its own, which UDP doesn't need over IPv4.
	return append(out, answer...)
}

func checksum(b []byte) uint16 {
	var sum uint32
	for i := 0; i+1 < len(b); i += 2 {
		sum += uint32(binary.BigEndian.Uint16(b[i:]))
	}
	for sum > 0xFFFF {
		sum = sum>>16 + sum&0xFFFF
	}
	return ^uint16(sum)
}
