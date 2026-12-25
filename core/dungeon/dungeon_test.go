package dungeon

import (
	"fmt"
	"path/filepath"
	"slices"
	"testing"

	"questline/core/store"
)

func service(t *testing.T) *Service {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	return New(db)
}

func (s *Service) must(t *testing.T, id, base string) State {
	t.Helper()
	state, err := s.Save(t.Context(), Version{ID: id, Base: base, Device: "here", Data: `{"level":3}`})
	if err != nil {
		t.Fatal(err)
	}
	return state
}

func TestOnlyWhatContinuesTheLatestIsKept(t *testing.T) {
	s := service(t)
	if state, err := s.State(t.Context(), []string{"a"}); err != nil || state.Latest != nil || len(state.Known) != 0 {
		t.Fatalf("an empty server says %+v (%v)", state, err)
	}
	if state := s.must(t, "a", ""); state.Latest.ID != "a" || state.Latest.SavedAt == 0 {
		t.Fatalf("the first one became %+v", state.Latest)
	}
	if state := s.must(t, "b", "a"); state.Latest.ID != "b" {
		t.Fatalf("the next one became %+v", state.Latest)
	}
	// Another device also went on from the first, and has to hear about it.
	if state := s.must(t, "c", "a"); state.Latest.ID != "b" || !slices.Contains(state.Known, "a") || slices.Contains(state.Known, "c") {
		t.Fatalf("somebody who played apart got %+v", state)
	}
	// An answer that got lost is asked for again.
	if state := s.must(t, "b", "a"); state.Latest.ID != "b" {
		t.Fatalf("the same one again became %+v", state.Latest)
	}
	state, err := s.State(t.Context(), []string{"a", "c", "b"})
	if err != nil || state.Latest.Data != `{"level":3}` || !slices.Equal(state.Known, []string{"a", "b"}) {
		t.Fatalf("got %+v (%v)", state, err)
	}
}

func TestOldVersionsGo(t *testing.T) {
	s := service(t)
	base := ""
	for i := range keep + 10 {
		id := fmt.Sprint(i)
		s.must(t, id, base)
		base = id
	}
	var left int
	if err := s.db.QueryRow(`SELECT count(*) FROM dungeon_saves`).Scan(&left); err != nil || left != keep {
		t.Fatalf("%d are left (%v), want %d", left, err, keep)
	}
}

func TestNonsenseIsTurnedAway(t *testing.T) {
	s := service(t)
	for name, v := range map[string]Version{"no id": {Data: "{}"}, "no JSON": {ID: "a", Data: "{"}, "nothing": {ID: "a"}} {
		if _, err := s.Save(t.Context(), v); err == nil {
			t.Errorf("%s was kept", name)
		}
	}
}
