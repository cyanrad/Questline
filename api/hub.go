package api

import (
	"encoding/json"
	"sync"
)

// message is an event on its way to the clients.
type message struct {
	name string
	data json.RawMessage
}

// hub passes events on to every client that listens.
type hub struct {
	mu        sync.Mutex
	listeners map[chan message]string // Who each of them belongs to.
}

// backlog is how many events a client can be behind. One that is slower is cut off, and catches up by
// connecting again.
const backlog = 256

func newHub() *hub { return &hub{listeners: map[chan message]string{}} }

func (h *hub) listen(client string) chan message {
	c := make(chan message, backlog)
	h.mu.Lock()
	h.listeners[c] = client
	h.mu.Unlock()
	return c
}

// leave may be called for one that was cut off already.
func (h *hub) leave(c chan message) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.listeners[c]; ok {
		delete(h.listeners, c)
		close(c)
	}
}

// emit never blocks, as every event.Emitter.
func (h *hub) emit(name string, data any) { h.tell("", name, data) }

// tell passes an event on to everybody except one client.
func (h *hub) tell(except, name string, data any) {
	raw, err := json.Marshal(data)
	if err != nil {
		return // Every payload is a plain struct, so there is nothing that could fail.
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for c, who := range h.listeners {
		if except != "" && who == except {
			continue
		}
		select {
		case c <- message{name, raw}:
		default:
			delete(h.listeners, c)
			close(c)
		}
	}
}

// close ends every connection, which would otherwise keep the server from stopping.
func (h *hub) close() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for c := range h.listeners {
		delete(h.listeners, c)
		close(c)
	}
}

func (h *hub) count() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.listeners)
}
