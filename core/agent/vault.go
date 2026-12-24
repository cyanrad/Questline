package agent

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sync"
)

// Vault keeps API keys. A key that isn't there is empty.
type Vault interface {
	Get(name string) (string, error)
	// Set keeps a key. An empty one removes it.
	Set(name, key string) error
}

// FileVault keeps keys in a file that only its owner can read, for a server that has no keychain.
type FileVault struct {
	Path string
	mu   sync.Mutex
}

func (v *FileVault) Get(name string) (string, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	keys, err := v.read()
	return keys[name], err
}

func (v *FileVault) Set(name, key string) error {
	v.mu.Lock()
	defer v.mu.Unlock()
	keys, err := v.read()
	if err != nil {
		return err
	}
	if delete(keys, name); key != "" {
		keys[name] = key
	}
	raw, err := json.Marshal(keys)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(v.Path), 0o700); err != nil {
		return fmt.Errorf("keep the key: %w", err)
	}
	// Written beside it first, so that a crash never leaves half a file.
	next := v.Path + ".new"
	if err := os.WriteFile(next, raw, 0o600); err != nil {
		return fmt.Errorf("keep the key: %w", err)
	}
	if err := os.Rename(next, v.Path); err != nil {
		return fmt.Errorf("keep the key: %w", err)
	}
	return nil
}

func (v *FileVault) read() (map[string]string, error) {
	keys := map[string]string{}
	raw, err := os.ReadFile(v.Path)
	if errors.Is(err, fs.ErrNotExist) {
		return keys, nil
	}
	if err != nil {
		return keys, fmt.Errorf("read the keys: %w", err)
	}
	if err := json.Unmarshal(raw, &keys); err != nil {
		return map[string]string{}, fmt.Errorf("read the keys: %w", err)
	}
	return keys, nil
}
