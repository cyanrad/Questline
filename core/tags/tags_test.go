package tags

import (
	"errors"
	"math"
	"path/filepath"
	"strings"
	"testing"

	"questline/core/store"
	"questline/core/tasks"
)

func setup(t *testing.T) (*Service, func(name string, parent *Tag) Tag) {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	s := New(db)
	return s, func(name string, parent *Tag) Tag {
		t.Helper()
		var id *int64
		if parent != nil {
			id = &parent.ID
		}
		tag, err := s.Create(t.Context(), name, id, 10, -20.5)
		if err != nil {
			t.Fatal(err)
		}
		return tag
	}
}

func earn(t *testing.T, s *Service, tag Tag, minutes int) (undo func()) {
	t.Helper()
	if _, err := s.db.Exec(`INSERT OR IGNORE INTO projects (id, title, importance, status, created_at, updated_at)
		VALUES (1, 'P', 3, 'indefinite', 0, 0)`); err != nil {
		t.Fatal(err)
	}
	ts := tasks.New(s.db, func(string, any) {})
	task, err := ts.Create(t.Context(), tasks.Input{ProjectID: 1, Title: "T", Importance: 1, Impedance: 1,
		Status: tasks.Done, ActualMinutes: &minutes, TagIDs: []int64{tag.ID}})
	if err != nil {
		t.Fatal(err)
	}
	return func() {
		if _, err := ts.Move(t.Context(), task.ID, tasks.Todo, nil); err != nil {
			t.Fatal(err)
		}
	}
}

func TestTree(t *testing.T) {
	s, add := setup(t)
	a := add("Engineering", nil)
	b := add(" Go ", &a)
	if b.Name != "Go" || *b.ParentID != a.ID || b.X != 10 || b.Y != -20.5 {
		t.Errorf("created %+v", b)
	}
	if _, err := s.Place(t.Context(), b.ID, 300, 40); err != nil {
		t.Fatal(err)
	}
	earn(t, s, b, 300) // 225 XP for Go, 75 for Engineering.
	list, err := s.List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 2 || list[1].X != 300 || list[1].Level != 1 || list[1].Into != 45_000 || list[1].Next != 210_000 || list[0].Into != 75_000 {
		t.Errorf("listed %+v", list)
	}
}

func TestReparentRejectsCycles(t *testing.T) {
	s, add := setup(t)
	a := add("a", nil)
	b := add("b", &a)
	c := add("c", &b)
	for _, parent := range []Tag{a, b, c} {
		if _, err := s.Reparent(t.Context(), a.ID, &parent.ID); !errors.Is(err, ErrCycle) {
			t.Errorf("moving a under %s gave %v", parent.Name, err)
		}
	}
	if got, err := s.Reparent(t.Context(), c.ID, &a.ID); err != nil || *got.ParentID != a.ID {
		t.Errorf("moving c under a gave %+v, %v", got, err)
	}
	if got, err := s.Reparent(t.Context(), b.ID, nil); err != nil || got.ParentID != nil {
		t.Errorf("making b a root gave %+v, %v", got, err)
	}
	missing := int64(99)
	if _, err := s.Reparent(t.Context(), b.ID, &missing); !errors.Is(err, ErrNotFound) {
		t.Errorf("moving under a missing skill gave %v", err)
	}
}

func TestNames(t *testing.T) {
	s, add := setup(t)
	a := add("Go", nil)
	add("Rust", nil)
	for name, want := range map[string]error{"  ": ErrName, "rust": ErrTaken, strings.Repeat("é", 41): ErrLongName} {
		if _, err := s.Rename(t.Context(), a.ID, name); !errors.Is(err, want) {
			t.Errorf("renaming to %q gave %v, want %v", name, err, want)
		}
	}
	if got, err := s.Rename(t.Context(), a.ID, "GO"); err != nil || got.Name != "GO" {
		t.Errorf("changing only case gave %+v, %v", got, err)
	}
	if _, err := s.Place(t.Context(), a.ID, math.NaN(), 0); !errors.Is(err, ErrPosition) {
		t.Errorf("placing at NaN gave %v", err)
	}
}

func TestDelete(t *testing.T) {
	s, add := setup(t)
	a := add("a", nil)
	b := add("b", &a)
	c := add("c", &b)
	undo := earn(t, s, b, 100)
	if err := s.Delete(t.Context(), b.ID); !errors.Is(err, ErrHasXP) {
		t.Errorf("deleting a skill with XP gave %v", err)
	}
	undo()
	if err := s.Delete(t.Context(), b.ID); err != nil {
		t.Fatal(err)
	}
	list, err := s.List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 2 || list[1].ID != c.ID || *list[1].ParentID != a.ID {
		t.Errorf("left %+v, want c under a", list)
	}
	add("b", nil) // The name is free again.
}
