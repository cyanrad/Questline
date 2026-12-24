package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/coreos/go-oidc/v3/oidc"
)

// Access makes sure that whoever comes through Cloudflare was let in by Cloudflare Access. Whoever comes from
// the local network doesn't pass through it, and isn't asked for anything.
type Access struct {
	verifier *oidc.IDTokenVerifier
}

const (
	assertionHeader = "Cf-Access-Jwt-Assertion"
	accessCookie    = "CF_Authorization"
)

var (
	errNotSetUp = errors.New("this server isn't set up for Cloudflare yet: tell it the team with QUESTLINE_ACCESS_TEAM")
	errNoLogin  = errors.New("log in first")
)

// NewAccess takes the team in any of the forms in which people write it: "name", "name.cloudflareaccess.com"
// or the whole address. Without one, nobody gets in through Cloudflare. The application is its audience tag, or
// nothing if any application of the team will do.
func NewAccess(team, application string) (*Access, error) {
	team = strings.TrimSuffix(strings.TrimSpace(team), "/")
	if team == "" {
		return &Access{}, nil
	}
	if !strings.Contains(team, "://") {
		if !strings.Contains(team, ".") {
			team += ".cloudflareaccess.com"
		}
		team = "https://" + team
	}
	u, err := url.Parse(team)
	if err != nil || u.Host == "" || u.Path != "" {
		return nil, fmt.Errorf("%q isn't the address of a Cloudflare team", team)
	}
	// The keys are fetched when they are first needed, and again when Cloudflare changes them.
	keys := oidc.NewRemoteKeySet(context.Background(), team+"/cdn-cgi/access/certs")
	application = strings.TrimSpace(application)
	return &Access{oidc.NewVerifier(team, keys, &oidc.Config{ClientID: application, SkipClientIDCheck: application == ""})}, nil
}

// check returns the proof of who is there, if there is one. Every request that Cloudflare passes on carries
// headers that nobody outside can take off, so those can't be mistaken for one from the local network.
func (a *Access) check(r *http.Request) (token string, err error) {
	if r.Header.Get("Cf-Ray") == "" && r.Header.Get("Cf-Connecting-Ip") == "" && r.Header.Get(assertionHeader) == "" {
		return "", nil
	}
	if a.verifier == nil {
		return "", errNotSetUp
	}
	assertion := r.Header.Get(assertionHeader)
	if assertion == "" {
		return "", errNoLogin
	}
	if _, err := a.verifier.Verify(r.Context(), assertion); err != nil {
		return "", fmt.Errorf("the login isn't valid: %w", err)
	}
	// What the browser holds is made for coming back with. It says the same as the header.
	if cookie, err := r.Cookie(accessCookie); err == nil {
		if _, err := a.verifier.Verify(r.Context(), cookie.Value); err == nil {
			return cookie.Value, nil
		}
	}
	return assertion, nil
}
