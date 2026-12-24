package tags

import (
	"errors"
	"fmt"
	"math"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"questline/core/config"
	"questline/core/ledger"
	"questline/core/store"
	"questline/core/tasks"
)

func setup(t *testing.T) (*Service, func(name string, parent *Tag) Tag) {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	s := New(db, func(string, any) {})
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
		if _, err := s.Update(t.Context(), a.ID, name, nil, ""); !errors.Is(err, want) {
			t.Errorf("renaming to %q gave %v, want %v", name, err, want)
		}
	}
	if got, err := s.Update(t.Context(), a.ID, "GO", nil, ""); err != nil || got.Name != "GO" {
		t.Errorf("changing only case gave %+v, %v", got, err)
	}
	if _, err := s.Place(t.Context(), a.ID, math.NaN(), 0); !errors.Is(err, ErrPosition) {
		t.Errorf("placing at NaN gave %v", err)
	}
}

func TestDeleteRelocatesSubSkills(t *testing.T) {
	s, add := setup(t)
	a := add("a", nil)
	b := add("b", &a)
	c, d := add("c", &b), add("d", &b)
	e := add("e", &c)
	undo := earn(t, s, b, 200)

	for name, moves := range map[string][]Move{
		"no moves":        nil,
		"one missing":     {{c.ID, &a.ID}},
		"under itself":    {{c.ID, &b.ID}, {d.ID, nil}},
		"under its child": {{c.ID, &e.ID}, {d.ID, nil}},
	} {
		if err := s.Delete(t.Context(), b.ID, moves); err == nil {
			t.Errorf("%s was allowed", name)
		}
	}
	if err := s.Delete(t.Context(), b.ID, []Move{{c.ID, &a.ID}, {d.ID, nil}}); err != nil {
		t.Fatal(err)
	}
	list, err := s.List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	parents := map[string]*int64{}
	for _, tag := range list {
		parents[tag.Name] = tag.ParentID
	}
	if len(list) != 4 || *parents["c"] != a.ID || parents["d"] != nil || *parents["e"] != c.ID {
		t.Errorf("left %+v", list)
	}
	add("b", nil) // The name is free again.

	// The finished task that taught it keeps working, and gives everything back if undone.
	undo()
	var pearls int
	if err := s.db.QueryRow(`SELECT coalesce(sum(amount), 0) FROM ledger WHERE currency = 'pearl'`).Scan(&pearls); err != nil || pearls != 0 {
		t.Errorf("%d pearls left (%v)", pearls, err)
	}
}

func TestDetail(t *testing.T) {
	s, add := setup(t)
	a := add("a", nil)
	b := add("b", &a)
	c := add("c", &b)
	idle := add("idle", &a)
	earn(t, s, a, 100)
	earn(t, s, c, 200) // 140 stays, 50 to b, 10 to a.
	d, err := s.Detail(t.Context(), a.ID)
	if err != nil {
		t.Fatal(err)
	}
	if d.XP != 110_000 || d.Direct != 100_000 || len(d.Tasks) != 2 || d.Tasks[0].XP != 10_000 {
		t.Errorf("got %+v", d)
	}
	want := []Branch{{c.ID, "c", 0, 10_000}, {b.ID, "b", 0, 0}, {idle.ID, "idle", 0, 0}}
	if !slices.Equal(d.Branches, want) {
		t.Errorf("branches are %+v, want %+v", d.Branches, want)
	}

	// Moving c away keeps what it already gave.
	if _, err := s.Reparent(t.Context(), c.ID, nil); err != nil {
		t.Fatal(err)
	}
	if d, err = s.Detail(t.Context(), a.ID); err != nil || len(d.Branches) != 3 || d.Branches[0].XP != 10_000 {
		t.Errorf("after moving: %+v (%v)", d, err)
	}
}

func TestLevelsAreShownOnce(t *testing.T) {
	s, add := setup(t)
	a := add("a", nil)
	gained := func() int {
		t.Helper()
		list, err := s.List(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return list[0].Gained
	}
	undo := earn(t, s, a, 1600) // Level 6.
	if got := gained(); got != 6 {
		t.Errorf("gained %d, want 6", got)
	}
	if list, err := s.MarkSeen(t.Context()); err != nil || list[0].Gained != 0 {
		t.Errorf("marked %+v (%v)", list, err)
	}
	if got := gained(); got != 0 {
		t.Errorf("gained %d after being seen", got)
	}
	undo()
	earn(t, s, a, 200)
	if got := gained(); got != 1 {
		t.Errorf("gained %d after losing everything and earning a level, want 1", got)
	}
}

func TestSkillsBeyondTheFreeOnesCostPearls(t *testing.T) {
	s, create := setup(t)
	pearls := func() (n int64) {
		if err := s.db.QueryRow(`SELECT coalesce(sum(amount), 0) FROM ledger WHERE currency = 'pearl'`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	var last Tag
	for i := range config.FreeSkills {
		last = create(fmt.Sprintf("Skill %d", i), nil)
	}
	if _, err := s.Create(t.Context(), "One more", nil, 0, 0); !errors.Is(err, ledger.ErrPearls) {
		t.Errorf("an eleventh skill without pearls gave %v", err)
	}
	if list, err := s.List(t.Context()); err != nil || len(list) != config.FreeSkills {
		t.Errorf("there are %d skills after a refusal (%v)", len(list), err)
	}
	if _, err := s.db.Exec(`INSERT INTO awards (id, source_type, source_id, granted_at) VALUES (999, 'project', 999, 0);
		INSERT INTO ledger (award_id, currency, amount, created_at) VALUES (999, 'pearl', 25, 0)`); err != nil {
		t.Fatal(err)
	}
	create("Eleventh", nil)
	if got := pearls(); got != 25-config.SkillPrice {
		t.Errorf("%d pearls are left", got)
	}
	// Changing one is free, and so is one that takes the place of another among the first ten.
	if _, err := s.Update(t.Context(), last.ID, "Renamed", nil, ""); err != nil {
		t.Fatal(err)
	}
	for _, tag := range []int64{last.ID, last.ID - 1} {
		if err := s.Delete(t.Context(), tag, nil); err != nil {
			t.Fatal(err)
		}
	}
	create("Free again", nil)
	if got := pearls(); got != 25-config.SkillPrice {
		t.Errorf("%d pearls are left after a free one", got)
	}
	if _, err := s.db.Exec(`UPDATE awards SET reversed_at = 1 WHERE source_type = 'skill'`); err == nil {
		t.Error("a skill could be refunded")
	}
}

func TestColors(t *testing.T) {
	s, create := setup(t)
	tag := create("Go", nil)
	if tag.Color != "" {
		t.Errorf("a new skill is %q", tag.Color)
	}
	// The database knows the same colors as the code.
	for _, color := range append(slices.Clone(colors), "") {
		got, err := s.Update(t.Context(), tag.ID, "Go", nil, color)
		if err != nil || got.Color != color {
			t.Errorf("coloring it %q gave %q, %v", color, got.Color, err)
		}
	}
	if _, err := s.Update(t.Context(), tag.ID, "Go", nil, "mauve"); !errors.Is(err, ErrColor) {
		t.Errorf("an unknown color gave %v", err)
	}
	if _, err := s.db.Exec(`UPDATE tags SET color = 'red;x'`); err == nil {
		t.Error("raw SQL could make up a color")
	}
	// Moving it elsewhere keeps its color.
	if _, err := s.Update(t.Context(), tag.ID, "Go", nil, Teal); err != nil {
		t.Fatal(err)
	}
	parent := create("Code", nil)
	if got, err := s.Reparent(t.Context(), tag.ID, &parent.ID); err != nil || got.Color != Teal {
		t.Errorf("after moving it is %q (%v)", got.Color, err)
	}
}
