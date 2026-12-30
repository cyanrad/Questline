package activity

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"golang.org/x/crypto/nacl/box"
)

const (
	// cloudflare is where a login waits for whoever asked for it.
	cloudflare = "https://login.cloudflareaccess.org/transfer/"
	// How long somebody has to log in, and how long one question about it may take.
	loginTime = 5 * time.Minute
	loginPoll = 60 * time.Second
)

// wall is the login of Cloudflare in front of an address.
type wall struct {
	address *url.URL
	// application is what Cloudflare calls that which is behind it.
	application string
}

func (*wall) Error() string {
	return "the login to their records ran out. They can log in again with the link button at the top of this conversation"
}

// private tells whether what is sent there can't be read on the way: it is encrypted, or never leaves this computer.
func private(u *url.URL) bool {
	return u.Scheme == "https" || u.Hostname() == "127.0.0.1" || u.Hostname() == "localhost"
}

// wallBefore tells whether an answer asks for a login at Cloudflare. It is nil if not.
func wallBefore(res *http.Response) *wall {
	to, err := res.Location()
	if err != nil || !strings.HasPrefix(to.Path, "/cdn-cgi/access/login") || !private(res.Request.URL) {
		return nil
	}
	application := to.Query().Get("kid")
	if application == "" {
		return nil
	}
	return &wall{res.Request.URL, application}
}

// login is one that is under way. It works the way cloudflared does it: a page asks the user who they are, and
// Cloudflare then leaves the proof where only the owner of a key finds it and can read it.
type login struct {
	// page is what the user has to open.
	page         string
	name         string
	public, hush *[32]byte
	host         string
}

func begin(w *wall) (*login, error) {
	public, hush, err := box.GenerateKey(rand.Reader)
	if err != nil {
		return nil, fmt.Errorf("begin the login: %w", err)
	}
	l := &login{name: base64.URLEncoding.EncodeToString(public[:]), public: public, hush: hush, host: w.address.Host}
	marks := url.Values{"token": {l.name}, "aud": {w.application}}
	back := *w.address
	back.RawQuery = marks.Encode()
	marks.Set("redirect_url", back.String())
	marks.Set("send_org_token", "true")
	marks.Set("edge_token_transfer", "true")
	marks.Set("close_interstitial", "true") // The page closes itself afterwards.
	page := url.URL{Scheme: w.address.Scheme, Host: w.address.Host, Path: "/cdn-cgi/access/cli", RawQuery: marks.Encode()}
	l.page = page.String()
	return l, nil
}

// wait returns the proof once the user has logged in.
func (l *login) wait(ctx context.Context, from string) (string, error) {
	client := &http.Client{Timeout: loginPoll}
	for {
		sealed, sender, err := l.poll(ctx, client, from)
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		// Being told nothing and not being answered both mean that it isn't there yet.
		if err == nil && len(sealed) > 0 {
			return l.unseal(sealed, sender)
		}
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(time.Second):
		}
	}
}

func (l *login) poll(ctx context.Context, client *http.Client, from string) (sealed []byte, sender string, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, from+l.name, nil)
	if err != nil {
		return nil, "", err
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, "", nil
	}
	sealed, err = io.ReadAll(io.LimitReader(res.Body, 1<<20))
	return sealed, res.Header.Get("Service-Public-Key"), err
}

var errSealed = errors.New("the login that came back can't be read")

func (l *login) unseal(sealed []byte, sender string) (string, error) {
	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(sealed)))
	key, err2 := base64.URLEncoding.DecodeString(sender)
	if err != nil || err2 != nil || len(raw) < 24 || len(key) != 32 {
		return "", errSealed
	}
	open, ok := box.Open(nil, raw[24:], (*[24]byte)(raw[:24]), (*[32]byte)(key), l.hush)
	if !ok {
		return "", errSealed
	}
	var proof struct {
		App string `json:"app_token"`
	}
	if json.Unmarshal(open, &proof) != nil || proof.App == "" {
		return "", errSealed
	}
	return proof.App, nil
}

// over tells whether a proof has run out. Only Cloudflare can tell whether it is a good one.
func over(token string, now time.Time) bool {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return false
	}
	var claims struct {
		Until int64 `json:"exp"`
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	return err == nil && json.Unmarshal(raw, &claims) == nil && claims.Until > 0 && now.Unix() >= claims.Until
}
