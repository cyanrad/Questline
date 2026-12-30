package client

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
)

// Connection is what the screen can do about the connection. It is the only thing in the app that isn't on
// the server.
type Connection struct {
	client *Client
	// open shows a page in the user's own browser.
	open func(url string) error
	// app is what the browser hands a login back to. It is empty on a computer, which waits for it instead.
	app string
	// proof is where whoever waits for a login gets it.
	proof chan string
}

func NewConnection(c *Client, open func(url string) error) *Connection {
	return &Connection{client: c, open: open, proof: make(chan string, 1)}
}

// NewPhoneConnection is for a phone, where the browser opens the app again with the login.
func NewPhoneConnection(c *Client, open func(url string) error, app string) *Connection {
	n := NewConnection(c, open)
	n.app = app
	return n
}

func (n *Connection) State() State { return n.client.State() }

// Add puts another address at the end of the list. The rest follows with events.
func (n *Connection) Add(ctx context.Context, address string) error {
	list, err := addresses(address)
	if err != nil {
		return err
	}
	c := n.client
	entry, trouble := "", error(nil)
	for _, server := range list {
		err := c.hello(ctx, server)
		if err == nil || errors.Is(err, errLogin) {
			entry = server.String()
			break
		}
		// What a server says is worth more than that another one isn't there.
		var no refusal
		if trouble == nil || errors.As(err, &no) {
			trouble = err
		}
	}
	return c.edit(func(servers []string) ([]string, error) {
		if entry == "" {
			// The one for home can't be reached from elsewhere, so with others in the list it is taken on trust.
			if len(servers) == 0 || !errors.Is(trouble, errOffline) {
				if errors.Is(trouble, errOffline) {
					return nil, errOffline
				}
				return nil, trouble
			}
			entry = strings.TrimRight(strings.TrimSpace(address), "/")
		}
		if slices.Contains(servers, entry) {
			return servers, nil
		}
		return append(servers, entry), nil
	})
}

// Remove takes an address off the list, along with the login that only it used.
func (n *Connection) Remove(address string) error {
	c := n.client
	var rest []string
	err := c.edit(func(servers []string) ([]string, error) {
		rest = slices.DeleteFunc(servers, func(s string) bool { return s == address })
		return rest, nil
	})
	if err != nil {
		return err
	}
	host := func(entry string) string {
		if list, err := addresses(entry); err == nil {
			return list[0].Host
		}
		return ""
	}
	if gone := host(address); gone != "" && !slices.ContainsFunc(rest, func(s string) bool { return host(s) == gone }) {
		return c.tokens.SetToken(gone, "")
	}
	return nil
}

// Raise moves an address one place up, which makes it preferred over the one there.
func (n *Connection) Raise(address string) error {
	return n.client.edit(func(servers []string) ([]string, error) {
		if i := slices.Index(servers, address); i > 0 {
			servers[i-1], servers[i] = servers[i], servers[i-1]
		}
		return servers, nil
	})
}

// edit changes the list of addresses, saves it and connects anew.
func (c *Client) edit(change func([]string) ([]string, error)) error {
	c.mu.Lock()
	before := c.config.Servers
	after, err := change(slices.Clone(before))
	if err == nil {
		c.config.Servers = after
		if err = c.config.Save(); err != nil {
			c.config.Servers = before
		}
	}
	if err != nil {
		c.mu.Unlock()
		return err
	}
	if len(after) == 0 {
		c.server, c.token = nil, ""
	}
	status, message := c.state.Status, c.state.Message
	c.mu.Unlock()
	c.set(status, message) // The list is on screen right away.
	c.restart()
	return nil
}

// SetAutostart remembers whether to start at login.
func (c *Client) SetAutostart(on bool) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.config.Autostart = on
	return c.config.Save()
}

// Update restarts the app as the newer version that is ready. A phone installs it from the screen instead.
func (n *Connection) Update() error {
	if n.client.updates == nil {
		return errors.New("there is no update")
	}
	return n.client.updates.Install()
}

// Retry doesn't wait for the next try.
func (n *Connection) Retry() { n.client.restart() }

// Browse opens the page of a login that the server needs, for something of the user's that it reads.
func (n *Connection) Browse(page string) error {
	u, err := url.Parse(page)
	if err != nil || !private(u) || u.Path != "/cdn-cgi/access/cli" {
		return errors.New("this is no page to log in")
	}
	if err := n.open(page); err != nil {
		return fmt.Errorf("open the browser: %w", err)
	}
	return nil
}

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
	if n.app != "" {
		return n.loginByLink(ctx, server)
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
		if c.server != nil && c.server.Host == server.Host {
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

// pending is where the login is kept that is under way on a phone, which may close the app in the meantime.
const pending = "pending"

// loginByLink opens the browser, and returns once Handover got what it was opened for.
func (n *Connection) loginByLink(ctx context.Context, server *url.URL) error {
	state := rand.Text()
	if err := n.client.tokens.SetToken(pending, state+" "+server.Host); err != nil {
		return err
	}
	select {
	case <-n.proof:
	default:
	}
	query := url.Values{"app": {n.app}, "state": {state}}
	if err := n.open(server.String() + "/login?" + query.Encode()); err != nil {
		return fmt.Errorf("open the browser: %w", err)
	}
	select {
	case <-n.proof:
		return nil
	case <-time.After(loginTime):
		return errors.New("nobody logged in")
	case <-ctx.Done():
		return ctx.Err()
	}
}

// handover takes the login that the browser opened the app with. Only the one that was asked for is taken, so
// nobody else can hand over a login of their own.
func (c *Client) handover(state, token string) error {
	want, host, ok := strings.Cut(c.tokens.Token(pending), " ")
	if !ok || token == "" || subtle.ConstantTimeCompare([]byte(state), []byte(want)) != 1 {
		return errors.New("this login belongs to another one. Start again")
	}
	if err := c.tokens.SetToken(pending, ""); err != nil {
		return err
	}
	if err := c.tokens.SetToken(host, token); err != nil {
		return err
	}
	c.mu.Lock()
	if c.server != nil && c.server.Host == host {
		c.token = token
	}
	c.mu.Unlock()
	c.restart()
	return nil
}

// Handover is for the app itself, and not for the screen.
//
//wails:ignore
func (n *Connection) Handover(state, token string) error {
	if err := n.client.handover(state, token); err != nil {
		return err
	}
	select {
	case n.proof <- token:
	default:
	}
	return nil
}

// Pass hands a call to the server and returns its answer, both in JSON. The screen of a phone needs it, because
// there the body of a request never gets out of the page.
func (n *Connection) Pass(ctx context.Context, body string) string {
	r, err := http.NewRequestWithContext(ctx, http.MethodPost, "/api/call", strings.NewReader(body))
	if err != nil {
		return `{"error":"this can't be sent"}`
	}
	r.Header.Set("Content-Type", "application/json")
	w := &answer{header: http.Header{}}
	n.client.pass(w, r)
	return ascii(w.body.Bytes())
}

// answer keeps what pass writes.
type answer struct {
	header http.Header
	body   bytes.Buffer
}

func (a *answer) Header() http.Header         { return a.header }
func (a *answer) WriteHeader(int)             {}
func (a *answer) Write(p []byte) (int, error) { return a.body.Write(p) }

// ascii writes JSON without a character that Java would write in a way of its own, such as an emoji.
func ascii(raw []byte) string {
	var b strings.Builder
	b.Grow(len(raw))
	for _, r := range string(raw) {
		switch {
		case r < 0x80:
			b.WriteByte(byte(r))
		case r > 0xffff:
			high, low := utf16.EncodeRune(r)
			fmt.Fprintf(&b, "\\u%04x\\u%04x", high, low)
		default:
			fmt.Fprintf(&b, "\\u%04x", r)
		}
	}
	return b.String()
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
