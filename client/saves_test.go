package client

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSavesSurviveARestart(t *testing.T) {
	folder := filepath.Join(t.TempDir(), "new")
	s := NewSaves(folder)
	if text, err := s.Read("real"); err != nil || text != "" {
		t.Fatalf("a new computer has %q (%v)", text, err)
	}
	for _, text := range []string{"1", "2", "3"} {
		if err := s.Write("real", text); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.Write("test", "other"); err != nil {
		t.Fatal(err)
	}
	s = NewSaves(folder)
	if err := s.Write("real", "4"); err != nil {
		t.Fatal(err)
	}
	if err := s.Write("real", "5"); err != nil {
		t.Fatal(err)
	}
	if text, err := s.Read("real"); err != nil || text != "5" {
		t.Errorf("read %q (%v), want 5", text, err)
	}
	// The copy is from before the start, and not from a moment ago.
	if raw, err := os.ReadFile(filepath.Join(folder, "dungeon.json.old")); err != nil || string(raw) != "3" {
		t.Errorf("the copy is %q (%v), want 3", raw, err)
	}
	if text, err := s.Read("test"); err != nil || text != "other" {
		t.Errorf("the test save is %q (%v)", text, err)
	}
	if _, err := s.Read("../client"); err == nil {
		t.Error("it read some other file")
	}
}

func TestARunHoldsUpdatesBack(t *testing.T) {
	s := NewSaves(t.TempDir())
	if s.InRun() {
		t.Error("a run is going on before the game was opened")
	}
	s.Playing(true)
	if !s.InRun() {
		t.Error("the run that was started isn't known")
	}
	s.Playing(false)
	if s.InRun() {
		t.Error("the run is over, but updates still wait for it")
	}
}
