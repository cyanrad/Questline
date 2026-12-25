package client

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
)

// Saves keeps the dungeon game on this computer, which is played without the server.
type Saves struct {
	folder string
	mu     sync.Mutex
	// backed are the slots of which there is a copy from before this start of the app.
	backed map[string]bool
	// playing says whether a run is going on, which would be lost if the app were restarted.
	playing atomic.Bool
}

func NewSaves(folder string) *Saves { return &Saves{folder: folder, backed: map[string]bool{}} }

// slots are the real game, and one to try everything out in.
var slots = map[string]string{"real": "dungeon.json", "test": "dungeon-test.json"}

func (s *Saves) path(slot string) (string, error) {
	name, ok := slots[slot]
	if !ok {
		return "", fmt.Errorf("there is no save called %q", slot)
	}
	return filepath.Join(s.folder, name), nil
}

// Read returns what was saved last, or nothing if that never happened.
func (s *Saves) Read(slot string) (string, error) {
	path, err := s.path(slot)
	if err != nil {
		return "", err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	raw, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read the save: %w", err)
	}
	return string(raw), nil
}

// Write replaces the save. Whatever happens in the middle of it, either the old or the new one is there.
func (s *Saves) Write(slot, text string) error {
	path, err := s.path(slot)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.backed[slot] {
		// The one from before today, in case something goes wrong that the game itself doesn't notice.
		if raw, err := os.ReadFile(path); err == nil {
			if err := replace(path+".old", raw); err != nil {
				return err
			}
		}
		s.backed[slot] = true
	}
	return replace(path, []byte(text))
}

// Playing notes whether a run is going on, even if it is paused.
func (s *Saves) Playing(now bool) { s.playing.Store(now) }

// InRun tells it to whoever wants to restart the app.
func (s *Saves) InRun() bool { return s.playing.Load() }

// Device is the name of this computer, to tell two of them apart.
func (s *Saves) Device() string {
	name, err := os.Hostname()
	if err != nil {
		return "This computer"
	}
	return strings.TrimSuffix(name, ".local")
}

// replace writes a file next to the old one, and only takes its place once everything is on the disk.
func replace(path string, raw []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return fmt.Errorf("write the save: %w", err)
	}
	next, err := os.OpenFile(path+".new", os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return fmt.Errorf("write the save: %w", err)
	}
	_, err = next.Write(raw)
	if err = errors.Join(err, next.Sync(), next.Close()); err != nil {
		return fmt.Errorf("write the save: %w", err)
	}
	if err := os.Rename(path+".new", path); err != nil {
		return fmt.Errorf("write the save: %w", err)
	}
	return nil
}
