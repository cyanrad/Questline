//go:build !android

package client

import (
	"errors"
	"fmt"

	"github.com/zalando/go-keyring"
)

// Keychain keeps the proof of a login in the keychain of the system, by the host that it is for.
type Keychain struct{ App string }

func (k Keychain) Token(host string) string {
	token, err := keyring.Get(k.App, "access "+host)
	if err != nil {
		return "" // Without one, or without a keychain, the user logs in again.
	}
	return token
}

func (k Keychain) SetToken(host, token string) error {
	if token == "" {
		if err := keyring.Delete(k.App, "access "+host); err != nil && !errors.Is(err, keyring.ErrNotFound) {
			return fmt.Errorf("log out: %w", err)
		}
		return nil
	}
	if err := keyring.Set(k.App, "access "+host, token); err != nil {
		return fmt.Errorf("keep the login in the keychain: %w", err)
	}
	return nil
}
