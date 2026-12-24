package client

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

// Connection is what the screen can do about the connection. It is the only thing in the app that isn't on
// the server.
type Connection struct {
	client *Client
	// open shows a page in the user's own browser.
	open func(url string) error
}

func NewConnection(c *Client, open func(url string) error) *Connection { return &Connection{c, open} }

func (n *Connection) State() State { return n.client.State() }

// Connect changes to another server, once it turns out that there is one. The rest follows with events.
func (n *Connection) Connect(ctx context.Context, address string) error {
	list, err := addresses(address)
	if err != nil {
		return err
	}
	c := n.client
	var trouble error
	for _, server := range list {
		err := c.hello(ctx, server)
		if err != nil && !errors.Is(err, errLogin) {
			// What a server says is worth more than that another one isn't there.
			var no refusal
			if trouble == nil || errors.As(err, &no) {
				trouble = err
			}
			continue
		}
		if err := c.move(server); err != nil {
			return err
		}
		c.set(Connecting, "")
		c.restart()
		return nil
	}
	if errors.Is(trouble, errOffline) {
		return errOffline
	}
	return trouble
}

// move uses another server from now on.
func (c *Client) move(server *url.URL) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	before := c.config.Server
	c.config.Server = server.String()
	if err := c.config.Save(); err != nil {
		c.config.Server = before
		return err
	}
	c.use(server)
	return nil
}

// SetAutostart remembers whether to start at login.
func (c *Client) SetAutostart(on bool) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.config.Autostart = on
	return c.config.Save()
}

// Retry doesn't wait for the next try.
func (n *Connection) Retry() { n.client.restart() }

const loginTime = 5 * time.Minute

// Login opens the server in the browser, where Cloudflare finds out who the user is, and waits for the page
// there to hand over the proof. It returns when that has happened, or when it took too long.
func (n *Connection) Login(ctx context.Context) error {
	c := n.client
	c.mu.Lock()
	server := c.server
	c.mu.Unlock()
	if server == nil {
		return errNone
	}
	if !private(server) {
		return errors.New("a login needs an address that begins with https")
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return fmt.Errorf("wait for the login: %w", err)
	}
	// Only the page that was opened now knows this, so nobody else can hand over a login of their own.
	state := rand.Text()
	proof := make(chan string, 1)
	receiver := &http.Server{ReadHeaderTimeout: 10 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
		token := r.PostFormValue("token")
		if r.Method != http.MethodPost || token == "" || subtle.ConstantTimeCompare([]byte(r.PostFormValue("state")), []byte(state)) != 1 {
			http.Error(w, "This page belongs to another login. Start again in the app.", http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, connected)
		select {
		case proof <- token:
		default:
		}
	})}
	go receiver.Serve(listener) // It returns when it is shut down.
	defer func() {
		// The browser still gets to see the page that says it worked.
		last, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = receiver.Shutdown(last)
	}()

	query := url.Values{"port": {strconv.Itoa(listener.Addr().(*net.TCPAddr).Port)}, "state": {state}}
	if err := n.open(server.String() + "/login?" + query.Encode()); err != nil {
		return fmt.Errorf("open the browser: %w", err)
	}
	select {
	case token := <-proof:
		if err := c.tokens.SetToken(server.Host, token); err != nil {
			return err
		}
		c.mu.Lock()
		if c.server == server {
			c.token = token
		}
		c.mu.Unlock()
		c.restart()
		return nil
	case <-time.After(loginTime):
		return errors.New("nobody logged in")
	case <-ctx.Done():
		return ctx.Err()
	}
}

// Logout forgets the login on this computer.
func (n *Connection) Logout() error {
	c := n.client
	c.mu.Lock()
	server := c.server
	c.token = ""
	c.mu.Unlock()
	if server == nil {
		return nil
	}
	err := c.tokens.SetToken(server.Host, "")
	c.restart()
	return err
}

const connected = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Questline</title>
<body style="display:grid;place-content:center;height:100vh;margin:0;background:#18181b;color:#f4f4f5;font:500 16px system-ui">Connected. You can close this tab.</body></html>`
