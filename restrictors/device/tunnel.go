package device

import (
	"context"
	"encoding/binary"
	"io"
	"sync"
)

// Tunnel answers the questions for addresses that arrive as raw packets, which is how Android hands them over. It
// only gets what goes to the address that the phone asks for names, and nothing else.
func (n *Names) Tunnel(ctx context.Context, t io.ReadWriter) error {
	var writing sync.Mutex
	busy := make(chan struct{}, 64)
	buf := make([]byte, 32<<10)
	for {
		size, err := t.Read(buf)
		if err != nil {
			return err
		}
		packet := append([]byte(nil), buf[:size]...)
		head, query := datagram(packet)
		if query == nil {
			continue
		}
		busy <- struct{}{}
		go func() {
			defer func() { <-busy }()
			if answer := n.Answer(ctx, query); answer != nil {
				writing.Lock()
				defer writing.Unlock()
				_, _ = t.Write(back(packet, head, answer)) // The tunnel is closed if this fails.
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
