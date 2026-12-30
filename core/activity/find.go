package activity

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

const (
	// How long a server may take to pick up, and to say what it is.
	pickup = 4 * time.Second
	hello  = 10 * time.Second
	// host is what containers call the computer that they run on.
	host = "host.containers.internal"
)

var (
	errAddress = errors.New("this isn't an address")
	errNobody  = errors.New("the server gets no answer there")
	errOther   = errors.New("something else is at this address")
)

// line is shared, so that asking again doesn't connect again.
var line = func() *http.Transport {
	t := http.DefaultTransport.(*http.Transport).Clone()
	t.DialContext = dial(&net.Dialer{Timeout: pickup}, host)
	return t
}()

// dial makes the address of this very computer work from inside a container, where it leads back into the container
// and nobody answers. The connection stays as it is otherwise: a certificate still has to be for the name that was
// asked for.
func dial(d *net.Dialer, host string) func(context.Context, string, string) (net.Conn, error) {
	return func(ctx context.Context, network, address string) (net.Conn, error) {
		conn, err := d.DialContext(ctx, network, address)
		if err == nil {
			return conn, nil
		}
		if _, port, wrong := net.SplitHostPort(address); wrong == nil {
			if conn, second := d.DialContext(ctx, network, net.JoinHostPort(host, port)); second == nil {
				return conn, nil
			}
		}
		return nil, err
	}
}

// Find turns what the user typed into the address of a warehouse that answers. They may leave out how it begins, and
// that its tools are at /mcp. The token of a host is the login there. If one is needed, the error is a wall.
func Find(ctx context.Context, typed string, token func(host string) string) (string, error) {
	list, err := candidates(typed)
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, hello)
	defer cancel()
	troubles := make([]chan error, len(list))
	for i, address := range list {
		troubles[i] = make(chan error, 1)
		go func() { troubles[i] <- Open(address, token(hostOf(address))).check(ctx) }()
	}
	// Of all that went wrong, the user hears what is the most use to them.
	worst, found := 0, []error{errNobody, errOther, errDown, errLogin}
	var before *wall
	for i, address := range list {
		err := <-troubles[i]
		if err == nil {
			return address, nil
		}
		if errors.As(err, new(*wall)) {
			if before == nil {
				errors.As(err, &before)
			}
			continue
		}
		rank := slices.IndexFunc(found, func(known error) bool { return errors.Is(err, known) })
		var silent *url.Error
		if rank < 0 && !errors.As(err, &silent) {
			rank = 1
		}
		worst = max(worst, rank)
	}
	if before != nil {
		return "", before
	}
	return "", found[worst]
}

// candidates are the addresses that somebody could have meant, the likeliest first.
func candidates(typed string) ([]string, error) {
	typed = strings.TrimPrefix(strings.TrimSpace(typed), "http://")
	starts := []string{typed}
	if !strings.Contains(typed, "://") {
		starts = []string{"https://" + typed, "http://" + typed}
	}
	var list []string
	for _, start := range starts {
		u, err := url.Parse(start)
		if err != nil || u.Hostname() == "" || (u.Scheme != "https" && u.Scheme != "http") {
			return nil, errAddress
		}
		u.Fragment = ""
		list = append(list, u.String())
		if strings.HasSuffix(strings.TrimRight(u.Path, "/"), "/mcp") {
			continue
		}
		list = append(list, u.JoinPath("mcp").String())
	}
	return list, nil
}

// check makes sure that somebody answers, and that it is a warehouse.
func (w *Warehouse) check(ctx context.Context) error {
	var said struct {
		Tools []struct {
			Name string `json:"name"`
		} `json:"tools"`
	}
	if err := w.ask(ctx, "tools/list", object{}, &said); err != nil {
		return err
	}
	for _, needed := range []string{"query", "search", "describe_table"} {
		if !slices.ContainsFunc(said.Tools, func(t struct {
			Name string `json:"name"`
		}) bool {
			return t.Name == needed
		}) {
			return errOther
		}
	}
	return nil
}
