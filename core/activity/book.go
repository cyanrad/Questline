package activity

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"sync"
	"time"

	"questline/core/event"
	"questline/core/settings"
	"questline/core/store"
)

type Status string

const (
	// None means that the user has no warehouse, or didn't say where.
	None  Status = "none"
	Ready Status = "ready"
	// Login means that the last login ran out.
	Login Status = "login"
	// Waiting means that the user is logging in.
	Waiting Status = "waiting"
)

// Link is the connection to the warehouse as the user sees it.
type Link struct {
	Address string `json:"address"`
	Status  Status `json:"status"`
	// Message is why the last login came to nothing.
	Message string `json:"message"`
	// Page is where to log in. Only whoever asked to connect gets it.
	Page string `json:"page"`
}

// Vault keeps the proof of a login. One that isn't there is empty.
type Vault interface {
	Get(name string) (string, error)
	Set(name, secret string) error
}

// Book knows where the warehouse of the user is, and logs in to it.
type Book struct {
	db    *store.Store
	vault Vault
	emit  event.Emitter
	now   func() time.Time
	// from is where Cloudflare leaves a login.
	from string

	mu sync.Mutex
	// under is the login under way, if there is one, and typed the address that it is for.
	under *login
	typed string
	stop  context.CancelFunc
	// refused is set when Cloudflare didn't want a login any more that hasn't run out.
	refused bool
	message string
	working sync.WaitGroup
}

func NewBook(db *store.Store, vault Vault, emit event.Emitter) *Book {
	return &Book{db: db, vault: vault, emit: emit, now: time.Now, from: cloudflare}
}

// Close gives up on a login under way.
func (b *Book) Close() {
	b.mu.Lock()
	b.giveUp()
	b.mu.Unlock()
	b.working.Wait()
}

// giveUp needs the lock.
func (b *Book) giveUp() {
	if b.under != nil {
		b.stop()
		b.under, b.typed = nil, ""
	}
}

func hostOf(address string) string {
	u, err := url.Parse(address)
	if err != nil {
		return ""
	}
	return u.Host
}

// Each host has a login of its own, so that none is ever sent to another.
func secret(host string) string { return "access " + host }

func (b *Book) token(host string) string {
	token, err := b.vault.Get(secret(host))
	if err != nil {
		return "" // The user can log in again.
	}
	return token
}

// Warehouse is nil if the user has none.
func (b *Book) Warehouse(ctx context.Context) (*Warehouse, error) {
	address, err := settings.Data(ctx, b.db)
	if err != nil || address == "" {
		return nil, err
	}
	w := Open(address, b.token(hostOf(address)))
	w.walled = func() {
		b.mu.Lock()
		news := !b.refused
		b.refused = true
		b.mu.Unlock()
		if news {
			b.tell()
		}
	}
	return w, nil
}

// Link tells how it is right now.
func (b *Book) Link(ctx context.Context) (Link, error) {
	address, err := settings.Data(ctx, b.db)
	if err != nil {
		return Link{}, err
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	link := Link{Address: address, Status: Ready, Message: b.message}
	switch {
	case b.under != nil:
		link.Address, link.Status = b.typed, Waiting
	case address == "":
		link.Status = None
	case b.refused || over(b.token(hostOf(address)), b.now()):
		link.Status = Login
	}
	return link, nil
}

func (b *Book) tell() {
	if link, err := b.Link(context.Background()); err == nil {
		b.emit(event.Data, link)
	}
}

// Connect remembers where the warehouse is if it can be read there. If Cloudflare wants a login first, the page for it
// comes back, and the rest happens once the user was there. An empty address disconnects.
func (b *Book) Connect(ctx context.Context, typed string) (Link, error) {
	typed = strings.TrimSpace(typed)
	b.mu.Lock()
	if b.under != nil && b.typed == typed {
		link := Link{Address: typed, Status: Waiting, Page: b.under.page}
		b.mu.Unlock()
		return link, nil
	}
	b.giveUp()
	b.message = ""
	b.mu.Unlock()
	address := ""
	if typed != "" {
		var err error
		address, err = Find(ctx, typed, b.token)
		var before *wall
		if errors.As(err, &before) {
			return b.login(typed, before)
		}
		if err != nil {
			return Link{}, err
		}
	}
	if err := b.keep(ctx, address); err != nil {
		return Link{}, err
	}
	b.tell()
	return b.Link(ctx)
}

// keep remembers an address, and forgets the login of the one before.
func (b *Book) keep(ctx context.Context, address string) error {
	before, err := settings.Data(ctx, b.db)
	if err != nil {
		return err
	}
	if err := settings.SaveData(ctx, b.db, address); err != nil {
		return err
	}
	b.mu.Lock()
	b.refused = false
	b.mu.Unlock()
	if old := hostOf(before); old != "" && old != hostOf(address) {
		return b.vault.Set(secret(old), "")
	}
	return nil
}

func (b *Book) login(typed string, before *wall) (Link, error) {
	l, err := begin(before)
	if err != nil {
		return Link{}, err
	}
	// The user may have closed the app by then, so this doesn't end with what they asked.
	ctx, cancel := context.WithTimeout(context.Background(), loginTime)
	b.mu.Lock()
	b.giveUp()
	b.under, b.typed, b.stop = l, typed, cancel
	b.mu.Unlock()
	b.working.Go(func() {
		defer cancel()
		err := b.finish(ctx, l, typed)
		b.mu.Lock()
		ours := b.under == l
		if ours {
			b.under, b.typed = nil, ""
			if err != nil {
				b.message = err.Error()
			}
		}
		b.mu.Unlock()
		if ours {
			b.tell()
		}
	})
	b.tell()
	return Link{Address: typed, Status: Waiting, Page: l.page}, nil
}

// finish waits for the user, and then connects with the login that they made.
func (b *Book) finish(ctx context.Context, l *login, typed string) error {
	token, err := l.wait(ctx, b.from)
	if errors.Is(err, context.DeadlineExceeded) {
		return errors.New("nobody logged in")
	}
	if err != nil {
		return err
	}
	address, err := Find(ctx, typed, func(host string) string {
		if host == l.host {
			return token
		}
		return ""
	})
	var still *wall
	if errors.As(err, &still) {
		return errors.New("this login isn't allowed to see it")
	}
	if err != nil {
		return err
	}
	if err := b.vault.Set(secret(l.host), token); err != nil {
		return err
	}
	return b.keep(ctx, address)
}
