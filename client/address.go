package client

import (
	"errors"
	"net/url"
	"strings"
)

var errAddress = errors.New("this isn't an address. It looks like example.com/questline")

// addresses turns what somebody typed into what to try, the best first. Without a scheme, it is worth looking
// for a safe connection before an open one.
func addresses(typed string) ([]*url.URL, error) {
	typed = strings.TrimSpace(typed)
	if typed == "" || strings.ContainsAny(typed, " \t\n\\") {
		return nil, errAddress
	}
	schemes := []string{""}
	if !strings.Contains(typed, "://") {
		schemes = []string{"https://", "http://"}
	}
	var list []*url.URL
	for _, scheme := range schemes {
		u, err := url.Parse(scheme + typed)
		if err != nil || u.Host == "" || u.User != nil || u.Scheme != "https" && u.Scheme != "http" {
			return nil, errAddress
		}
		u.RawQuery, u.Fragment = "", ""
		u.Path = strings.TrimSuffix(u.Path, "/")
		u.RawPath = ""
		list = append(list, u)
	}
	return list, nil
}

// private tells whether what is sent there can't be read on the way: it is encrypted, or never leaves this computer.
func private(u *url.URL) bool {
	host := u.Hostname()
	return u.Scheme == "https" || host == "localhost" || host == "127.0.0.1" || host == "::1"
}
