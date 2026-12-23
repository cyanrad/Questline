package gallery

import (
	"errors"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"questline/core/config"
	"questline/core/ledger"
	"questline/core/settings"
	"questline/core/store"
	"questline/core/tags"
	"questline/core/tasks"
)

type fixture struct {
	*testing.T
	*Service
	tasks *tasks.Service
	tags  *tags.Service
}

func setup(t *testing.T) *fixture {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	emit := func(string, any) {}
	f := &fixture{t, New(db, emit), tasks.New(db, emit), tags.New(db)}
	f.exec(`INSERT INTO projects (id, title, importance, status, created_at, updated_at) VALUES (1, 'P', 3, 'indefinite', 0, 0)`)
	return f
}

func (f *fixture) exec(sql string, args ...any) {
	f.Helper()
	if _, err := f.db.Exec(sql, args...); err != nil {
		f.Fatal(err)
	}
}

// skill raises a new skill to a level by finishing one long task, and returns a way to undo it.
func (f *fixture) skill(name string, level int) (undo func()) {
	f.Helper()
	tag, err := f.tags.Create(f.Context(), name, nil, 0, 0)
	if err != nil {
		f.Fatal(err)
	}
	var xp int64
	for n := 1; n <= level; n++ {
		xp += config.LevelCost(n)
	}
	var undos []func()
	for left := int(xp / config.XPScale / config.XPPerMinute); left > 0; left -= config.MaxTaskMinutes {
		minutes := min(left, config.MaxTaskMinutes)
		task, err := f.tasks.Create(f.Context(), tasks.Input{
			ProjectID: 1, Title: "T", Importance: 1, Impedance: 1, Status: tasks.Done, ActualMinutes: &minutes, TagIDs: []int64{tag.ID},
		})
		if err != nil {
			f.Fatal(err)
		}
		undos = append(undos, func() {
			if _, err := f.tasks.Move(f.Context(), task.ID, tasks.Todo, nil); err != nil {
				f.Fatal(err)
			}
		})
	}
	return func() {
		for _, undo := range undos {
			undo()
		}
	}
}

func (f *fixture) pearls() int64 {
	f.Helper()
	b, err := ledger.ReadBalances(f.Context(), f.db)
	if err != nil {
		f.Fatal(err)
	}
	return b.Pearls
}

// must returns the state after something that has to work.
func (f *fixture) must(state State, err error) State {
	f.Helper()
	if err != nil {
		f.Fatal(err)
	}
	return state
}

// age makes a pursuit look as if it started that long ago, which the triggers would never allow.
func (f *fixture) age(by time.Duration) {
	f.Helper()
	var sql string
	if err := f.db.QueryRow(`SELECT sql FROM sqlite_schema WHERE name = 'pursuits_end_once'`).Scan(&sql); err != nil {
		f.Fatal(err)
	}
	f.exec(`DROP TRIGGER pursuits_end_once`)
	f.exec(`UPDATE pursuits SET started_at = started_at - ?`, by.Milliseconds())
	f.exec(sql)
}

func positions(s State) map[string]int {
	found := map[string]int{}
	for _, a := range s.Artifacts {
		if a.Position != nil {
			found[a.Key] = *a.Position
		}
	}
	return found
}

func TestCatalogIsConsistent(t *testing.T) {
	seen := map[unlock]bool{}
	add := func(kind Kind, key, name string) {
		if key == "" || name == "" || seen[unlock{kind, key}] {
			t.Errorf("%s %q is missing something or listed twice", kind, key)
		}
		seen[unlock{kind, key}] = true
	}
	for _, a := range artifacts {
		add(KindArtifact, a.key, a.name)
		if config.ArtifactPrices[a.rarity] <= 0 {
			t.Errorf("%s has no price", a.name)
		}
	}
	for _, x := range titles {
		add(KindTitle, x.key, x.name)
		if x.price <= 0 || x.skills <= 0 || x.level <= 0 || x.icon == "" {
			t.Errorf("%s is incomplete", x.name)
		}
	}
	for i, x := range themes {
		add(KindTheme, x.key, x.name)
		if (x.price == 0) != (i == 0) {
			t.Errorf("only the first theme is free, not %s", x.name)
		}
	}
	if themes[0].key != settings.DefaultTheme {
		t.Errorf("the free theme is %s", themes[0].key)
	}
	// The last room fills up exactly, so the collection never ends with a bare stand.
	stands := 0
	for _, size := range config.Rooms(len(artifacts), len(artifacts)) {
		stands += size
	}
	if stands != len(artifacts) {
		t.Errorf("%d stands for %d artifacts", stands, len(artifacts))
	}
}

func TestBuyingFillsRoomsAndOpensNewOnes(t *testing.T) {
	f := setup(t)
	if s := f.must(f.State(t.Context())); !slices.Equal(s.Rooms, []int{3}) || len(positions(s)) != 0 {
		t.Errorf("a new gallery has rooms %v and holds %v", s.Rooms, positions(s))
	}
	if _, err := f.Buy(t.Context(), KindArtifact, "anvil"); !errors.Is(err, ErrFunds) {
		t.Errorf("buying with nothing gave %v", err)
	}
	f.skill("Go", 5) // 5 pearls.
	f.must(f.Buy(t.Context(), KindArtifact, "anvil"))
	f.must(f.Buy(t.Context(), KindArtifact, "boar"))
	if _, err := f.Buy(t.Context(), KindArtifact, "anvil"); !errors.Is(err, ErrOwned) {
		t.Errorf("buying the same thing again gave %v", err)
	}
	if _, err := f.Buy(t.Context(), KindArtifact, "crown"); !errors.Is(err, ErrFunds) {
		t.Errorf("buying gold with 2 pearls gave %v", err)
	}
	if _, err := f.Buy(t.Context(), KindArtifact, "nonsense"); !errors.Is(err, ErrUnknown) {
		t.Errorf("buying nonsense gave %v", err)
	}
	s := f.must(f.Buy(t.Context(), KindArtifact, "key"))
	if !slices.Equal(s.Rooms, []int{3, 5}) {
		t.Errorf("filling the first room left rooms %v", s.Rooms)
	}
	if got := f.pearls(); got != 1 {
		t.Errorf("%d pearls are left, want 1", got)
	}
}

func TestMovingArtifacts(t *testing.T) {
	f := setup(t)
	f.skill("Go", 5)
	f.must(f.Buy(t.Context(), KindArtifact, "anvil"))
	f.must(f.Buy(t.Context(), KindArtifact, "key"))
	s := f.must(f.Place(t.Context(), "anvil", 1))
	if got := positions(s); got["anvil"] != 1 || got["key"] != 0 {
		t.Errorf("after swapping they stand at %v", got)
	}
	s = f.must(f.Place(t.Context(), "anvil", 2))
	s = f.must(f.Place(t.Context(), "anvil", 2))
	// The gap that is left is where the next one goes.
	s = f.must(f.Buy(t.Context(), KindArtifact, "gears"))
	if got := positions(s); got["anvil"] != 2 || got["key"] != 0 || got["gears"] != 1 {
		t.Errorf("they stand at %v", got)
	}
	for position, want := range map[int]error{-1: ErrPosition, 8: ErrPosition} {
		if _, err := f.Place(t.Context(), "anvil", position); !errors.Is(err, want) {
			t.Errorf("moving to %d gave %v", position, err)
		}
	}
	if _, err := f.Place(t.Context(), "crown", 1); !errors.Is(err, ErrNotOwned) {
		t.Errorf("moving something else's artifact gave %v", err)
	}
}

func TestTitlesFollowTheSkillTree(t *testing.T) {
	f := setup(t)
	find := func(s State, key string) Title {
		return s.Titles[slices.IndexFunc(s.Titles, func(t Title) bool { return t.Key == key })]
	}
	undo := f.skill("Go", 20)
	if _, err := f.Buy(t.Context(), KindTitle, "duelist"); !errors.Is(err, ErrUnearned) {
		t.Errorf("claiming an unearned title gave %v", err)
	}
	if got := find(f.must(f.State(t.Context())), "duelist"); got.Progress != 0.5 || got.Earned {
		t.Errorf("one of two skills gives %+v", got)
	}
	if _, err := f.Wear(t.Context(), "adept"); !errors.Is(err, ErrNotOwned) {
		t.Errorf("wearing an unclaimed title gave %v", err)
	}
	f.skill("Rust", 20)
	f.must(f.Buy(t.Context(), KindTitle, "duelist"))
	if s := f.must(f.Wear(t.Context(), "duelist")); s.UI.Title != "duelist" {
		t.Errorf("wearing %q", s.UI.Title)
	}
	// Losing the levels takes back pearls, but never a title.
	undo()
	if got := find(f.must(f.State(t.Context())), "duelist"); !got.Owned || got.Earned {
		t.Errorf("after losing the levels it is %+v", got)
	}
	if s := f.must(f.Wear(t.Context(), "")); s.UI.Title != "" {
		t.Errorf("still wearing %q", s.UI.Title)
	}
}

func TestPolymath(t *testing.T) {
	levels := make([]int, 10)
	for i := range levels {
		levels[i] = 30
	}
	if progress(levels, 10, 30) != 1 || progress(levels[:9], 10, 30) != 0.9 || progress(append([]int{100}, levels[:8]...), 10, 30) != 0.9 {
		t.Error("a polymath has ten skills at level 30, however good the best one is")
	}
}

func TestThemesMustBeOwned(t *testing.T) {
	f := setup(t)
	f.skill("Go", 6)
	if _, err := f.UseTheme(t.Context(), "ember"); !errors.Is(err, ErrNotOwned) {
		t.Errorf("using a theme before buying it gave %v", err)
	}
	if _, err := f.Buy(t.Context(), KindTheme, "steel"); !errors.Is(err, ErrOwned) {
		t.Errorf("buying the free theme gave %v", err)
	}
	f.must(f.Buy(t.Context(), KindTheme, "ember"))
	if s := f.must(f.UseTheme(t.Context(), "ember")); s.UI.Theme != "ember" {
		t.Errorf("using %q", s.UI.Theme)
	}
	// Saving how a column is sorted leaves the theme alone.
	if err := settings.New(f.db).SaveSort(t.Context(), map[string]string{"todo": "coins"}); err != nil {
		t.Fatal(err)
	}
	if s := f.must(f.UseTheme(t.Context(), "steel")); s.UI.Theme != "steel" || s.UI.Sort["todo"] != "coins" {
		t.Errorf("settings are %+v", s.UI)
	}
}

func TestExploringGetsHarderTheMoreIsGoingOn(t *testing.T) {
	f := setup(t)
	f.skill("Go", 12) // 9 + 2 * 3 = 15 pearls.
	s := f.must(f.Explore(t.Context(), Hobby, " Chess "))
	if s.ExplorePrice != 4 {
		t.Errorf("a second pursuit costs %d", s.ExplorePrice)
	}
	s = f.must(f.Explore(t.Context(), SideProject, "Game engine"))
	if got := f.pearls(); got != 9 || s.ExplorePrice != 8 {
		t.Errorf("%d pearls are left, and a third costs %d", got, s.ExplorePrice)
	}
	var kinds int
	if err := f.db.QueryRow(`SELECT (SELECT count(*) FROM tags WHERE name = 'Chess' AND parent_id IS NULL) +
		(SELECT count(*) FROM projects WHERE title = 'Game engine' AND status = 'indefinite')`).Scan(&kinds); err != nil || kinds != 2 {
		t.Errorf("they made %d of 2 things (%v)", kinds, err)
	}

	// Something that can't be started costs nothing.
	for name, err := range map[string]error{"Chess": tags.ErrTaken, "": tags.ErrName} {
		if _, got := f.Explore(t.Context(), Hobby, name); !errors.Is(got, err) {
			t.Errorf("starting %q gave %v", name, got)
		}
	}
	if got := f.pearls(); got != 9 {
		t.Errorf("failing cost pearls: %d", got)
	}

	id := s.Pursuits[0].ID
	if _, err := f.Conclude(t.Context(), id); !errors.Is(err, ErrTooSoon) {
		t.Errorf("ending it right away gave %v", err)
	}
	f.age(config.MinPursuit - time.Minute)
	if _, err := f.db.Exec(`UPDATE pursuits SET ended_at = 1 WHERE id = ?`, id); err == nil {
		t.Error("raw SQL could end it a minute early")
	}
	f.age(2 * time.Minute)
	if s = f.must(f.Conclude(t.Context(), id)); s.ExplorePrice != 4 || s.Pursuits[0].EndedAt == nil {
		t.Errorf("after ending one the next costs %d", s.ExplorePrice)
	}
	if _, err := f.Conclude(t.Context(), id); !errors.Is(err, ErrConcluded) {
		t.Errorf("ending it twice gave %v", err)
	}
}

func TestDebtBlocksPearls(t *testing.T) {
	f := setup(t)
	undo := f.skill("Go", 5)
	f.must(f.Buy(t.Context(), KindTheme, "ember"))
	undo()
	if got := f.pearls(); got != -4 {
		t.Errorf("undoing spent levels leaves %d", got)
	}
	f.skill("Rust", 4)
	if _, err := f.Buy(t.Context(), KindArtifact, "anvil"); !errors.Is(err, ErrFunds) {
		t.Errorf("buying with a paid-off debt gave %v", err)
	}
	f.skill("Zig", 1)
	f.must(f.Buy(t.Context(), KindArtifact, "anvil"))
}

func TestDatabaseRejectsRewrittenHistory(t *testing.T) {
	f := setup(t)
	f.skill("Go", 8)
	f.must(f.Buy(t.Context(), KindArtifact, "anvil"))
	f.must(f.Buy(t.Context(), KindArtifact, "key"))
	f.must(f.Explore(t.Context(), Hobby, "Chess"))
	before := f.pearls()
	for name, sql := range map[string]string{
		"refund an unlock":  `UPDATE awards SET reversed_at = 1 WHERE source_type = 'unlock'`,
		"refund a pursuit":  `UPDATE awards SET reversed_at = 1 WHERE source_type = 'pursuit'`,
		"cheaper unlock":    `UPDATE unlocks SET price = 9`,
		"another artifact":  `UPDATE unlocks SET item = 'hydra' WHERE item = 'key'`,
		"delete unlock":     `DELETE FROM unlocks`,
		"replace unlock":    `INSERT OR REPLACE INTO unlocks (kind, item, price, position, bought_at) VALUES ('artifact', 'hydra', 1, 0, 0)`,
		"push off a stand":  `UPDATE OR REPLACE unlocks SET position = 0 WHERE item = 'key'`,
		"title on a stand":  `INSERT INTO unlocks (kind, item, price, position, bought_at) VALUES ('title', 'legend', 1, 7, 0)`,
		"free theme":        `INSERT INTO unlocks (kind, item, price, bought_at) VALUES ('theme', 'ember', 0, 0)`,
		"end too soon":      `UPDATE pursuits SET ended_at = 1`,
		"backdate and end":  `UPDATE pursuits SET started_at = 0, ended_at = 1`,
		"backdated pursuit": `INSERT INTO pursuits (kind, name, price, tag_id, started_at) SELECT 'hobby', 'x', 1, tag_id, 0 FROM pursuits`,
		"ended pursuit":     `INSERT INTO pursuits (kind, name, price, tag_id, started_at, ended_at) SELECT 'hobby', 'x', 1, tag_id, started_at, 1 FROM pursuits`,
		"delete pursuit":    `DELETE FROM pursuits`,
		"replace pursuit":   `INSERT OR REPLACE INTO pursuits SELECT id, kind, name, 1, tag_id, project_id, started_at, NULL FROM pursuits`,
		"spend too much":    `INSERT INTO ledger (award_id, currency, amount, created_at) SELECT max(id), 'pearl', -99, 0 FROM awards`,
	} {
		if _, err := f.db.Exec(sql); err == nil {
			t.Errorf("%s was allowed", name)
		}
	}
	if got := f.pearls(); got != before {
		t.Errorf("the balance went from %d to %d", before, got)
	}
}
