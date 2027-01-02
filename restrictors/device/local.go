package device

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"questline/restrictors"
)

const (
	// A page and everything that it is made of is smaller than this.
	maxPart, maxParts = 4 << 20, 40
)

// placeOf returns what has to be known about the page at an address: its host, or where it is on this computer. It
// returns nothing for what a browser shows of itself.
func placeOf(address string) string {
	u, err := url.Parse(strings.TrimPrefix(address, "view-source:"))
	if err != nil {
		return ""
	}
	u.Fragment = ""
	switch {
	case u.Scheme == "file" && u.Host == "":
		u.RawQuery = ""
		return u.String()
	case (u.Scheme == "http" || u.Scheme == "https") && own(u.Hostname()):
		// It is the same program on all of its pages.
		return u.Scheme + "://" + u.Host + "/"
	}
	return hostOf(address)
}

func own(host string) bool {
	ip := net.ParseIP(host)
	return host == "localhost" || strings.HasSuffix(host, ".localhost") || ip != nil && ip.IsLoopback()
}

// local tells the two kinds of places apart.
func local(place string) bool { return strings.Contains(place, "://") }

// The browser is only asked to show things, and so is a program. Nothing leads anywhere else from here.
var reader = &http.Client{Timeout: 4 * time.Second, CheckRedirect: func(r *http.Request, _ []*http.Request) error {
	if !own(r.URL.Hostname()) {
		return http.ErrUseLastResponse
	}
	return nil
}}

var linked = regexp.MustCompile(`(?i)(?:src|href)=["']([^"'#?]+\.(?:m?js|css))["'?]`)

// readLocal returns the reward of a page on this computer, by looking at what it is made of.
func readLocal(ctx context.Context, place string) (string, error) {
	base, err := url.Parse(place)
	if err != nil {
		return "", err
	}
	page, err := part(ctx, base)
	if err != nil {
		return "", err
	}
	parts := [][]byte{page}
	if reward := restrictors.Text(parts...); reward != "" {
		return reward, nil
	}
	for i, m := range linked.FindAllSubmatch(page, maxParts) {
		to, err := base.Parse(string(m[1]))
		if err != nil || to.Scheme != base.Scheme || to.Host != base.Host || i >= maxParts {
			continue
		}
		if more, err := part(ctx, to); err == nil {
			parts = append(parts, more)
		}
	}
	return restrictors.Text(parts...), nil
}

func part(ctx context.Context, at *url.URL) ([]byte, error) {
	if at.Scheme == "file" {
		name := filepath.FromSlash(strings.TrimPrefix(path.Clean(at.Path), "/"))
		if os.PathSeparator == '/' {
			name = path.Clean(at.Path)
		}
		info, err := os.Stat(name)
		if err != nil {
			return nil, err
		}
		if !info.Mode().IsRegular() {
			return nil, errors.New("this is no page")
		}
		f, err := os.Open(name)
		if err != nil {
			return nil, err
		}
		defer f.Close()
		return io.ReadAll(io.LimitReader(f, maxPart))
	}
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, at.String(), nil)
	if err != nil {
		return nil, err
	}
	res, err := reader.Do(r)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	return io.ReadAll(io.LimitReader(res.Body, maxPart))
}
