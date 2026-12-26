package home

import (
	"encoding/json"
	"errors"
	"io/fs"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"questline/core/config"
	"questline/core/ledger"
	"questline/core/projects"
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
	s, err := New(t.Context(), db, emit)
	if err != nil {
		t.Fatal(err)
	}
	f := &fixture{t, s, tasks.New(db, emit), tags.New(db, emit)}
	f.exec(`INSERT INTO projects (id, title, importance, status, created_at, updated_at) VALUES (1, 'P', 3, 'indefinite', 0, 0)`)
	return f
}

func (f *fixture) exec(sql string, args ...any) {
	f.Helper()
	if _, err := f.db.Exec(sql, args...); err != nil {
		f.Fatal(err)
	}
}

// finish completes a task and returns a way to undo it.
func (f *fixture) finish(importance, impedance, minutes int, tagIDs ...int64) (undo func()) {
	f.Helper()
	task, err := f.tasks.Create(f.Context(), tasks.Input{
		ProjectID: 1, Title: "T", Importance: importance, Impedance: impedance, Status: tasks.Done, ActualMinutes: &minutes, TagIDs: tagIDs,
	})
	if err != nil {
		f.Fatal(err)
	}
	return func() {
		if _, err := f.tasks.Move(f.Context(), task.ID, tasks.Todo, nil); err != nil {
			f.Fatal(err)
		}
	}
}

// skill raises a new skill to a level, and returns a way to undo it.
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
		undos = append(undos, f.finish(1, 1, min(left, config.MaxTaskMinutes), tag.ID))
	}
	return func() {
		for _, undo := range undos {
			undo()
		}
	}
}

// give adds pearls without any work.
func (f *fixture) give(pearls int64) {
	f.Helper()
	f.exec(`INSERT INTO awards (source_type, source_id, granted_at) VALUES ('project', abs(random() % 1000000) + 100, 0)`)
	f.exec(`INSERT INTO ledger (award_id, currency, amount, created_at) SELECT max(id), 'pearl', ?, 0 FROM awards`, pearls)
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

func piece(s State, key string) *Furniture {
	i := slices.IndexFunc(s.Furniture, func(p Furniture) bool { return p.Key == key })
	if i < 0 {
		return nil
	}
	return &s.Furniture[i]
}

func medal(s State, key string) Medal {
	return s.Medals[slices.IndexFunc(s.Medals, func(m Medal) bool { return m.Key == key })]
}

func TestCatalog(t *testing.T) {
	c, err := Load(builtin)
	if err != nil {
		t.Fatal(err)
	}
	if len(c.Rooms) != 10 {
		t.Errorf("there are %d rooms", len(c.Rooms))
	}
	// Most of it has to be earned before it can be bought.
	share := func(needs []*Need) float64 {
		earned := 0
		for _, n := range needs {
			if n != nil {
				earned++
			}
		}
		return float64(earned) / float64(len(needs))
	}
	var furniture, medals []*Need
	for _, f := range c.Furniture {
		if f.Tier > 0 {
			furniture = append(furniture, f.Needs)
		} else if f.Needs != nil {
			t.Errorf("%s comes with its room and can't need anything", f.Key)
		}
	}
	for _, m := range c.Medals {
		medals = append(medals, m.Needs)
	}
	for name, got := range map[string]float64{"furniture": share(furniture), "medals": share(medals)} {
		if got < 0.78 || got > 0.86 {
			t.Errorf("%.0f%% of %s has to be earned, want about 80%%", got*100, name)
		}
	}
	// Every picture that ships is one that something shows.
	shown := map[string]bool{}
	for _, r := range c.Rooms {
		for _, sheet := range []string{"wall", "side", "floor", "ceiling"} {
			shown[r.Key+"-"+sheet] = true
		}
	}
	for _, f := range c.Furniture {
		shown[f.art()] = true
	}
	for _, m := range c.Medals {
		shown["medal-"+m.Key] = true
	}
	files, err := fs.Glob(builtin, "art/*.webp")
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range files {
		// The chest isn't in the catalog. The app shows it by itself.
		if key := strings.TrimSuffix(strings.TrimPrefix(name, "art/"), ".webp"); !shown[key] && !strings.HasPrefix(key, "chest-") {
			t.Errorf("nothing shows %s", key)
		}
	}
	if themes[0].key != settings.DefaultTheme || themes[0].price != 0 {
		t.Errorf("the free theme is %+v", themes[0])
	}
}

// A catalog may one day be written by a model, so nothing it says is taken on trust.
func TestLoadRefusesBadCatalogs(t *testing.T) {
	base := func() map[string]any {
		return map[string]any{
			"rooms":     []any{map[string]any{"key": "den", "name": "Den"}},
			"furniture": []any{map[string]any{"key": "den-chair", "name": "Chair", "room": "den", "tier": 1, "place": map[string]any{"on": "floor", "x": 0.5, "y": 1, "z": 0.5}}},
			"medals":    []any{map[string]any{"key": "one", "name": "One", "story": "It was one.", "tier": 1, "needs": map[string]any{"metric": "tasks", "goal": 1}}},
		}
	}
	files := func(c map[string]any) fstest.MapFS {
		raw, err := json.Marshal(c)
		if err != nil {
			t.Fatal(err)
		}
		all := fstest.MapFS{"catalog.json": {Data: raw}}
		for _, name := range []string{"den-wall", "den-side", "den-floor", "den-ceiling", "den-chair", "medal-one"} {
			all["art/"+name+".webp"] = &fstest.MapFile{}
		}
		return all
	}
	if _, err := Load(files(base())); err != nil {
		t.Fatalf("a good catalog gave %v", err)
	}
	chair := func(c map[string]any) map[string]any { return c["furniture"].([]any)[0].(map[string]any) }
	one := func(c map[string]any) map[string]any { return c["medals"].([]any)[0].(map[string]any) }
	for name, spoil := range map[string]func(map[string]any){
		"no picture":       func(c map[string]any) { chair(c)["key"] = "den-table" },
		"path as key":      func(c map[string]any) { chair(c)["key"] = "../den-chair" },
		"path as art":      func(c map[string]any) { chair(c)["art"] = "../../secret" },
		"unknown room":     func(c map[string]any) { chair(c)["room"] = "cellar" },
		"no such tier":     func(c map[string]any) { chair(c)["tier"] = 7 },
		"negative tier":    func(c map[string]any) { chair(c)["tier"] = -1 },
		"outside the room": func(c map[string]any) { chair(c)["place"].(map[string]any)["x"] = 1.5 },
		"unknown surface":  func(c map[string]any) { chair(c)["place"].(map[string]any)["on"] = "roof" },
		"no name":          func(c map[string]any) { chair(c)["name"] = "" },
		"endless name":     func(c map[string]any) { chair(c)["name"] = strings.Repeat("x", 99) },
		"blinding glow":    func(c map[string]any) { chair(c)["glow"] = map[string]any{"radius": 9999, "color": "#ffffff"} },
		"styled glow":      func(c map[string]any) { chair(c)["glow"] = map[string]any{"radius": 9, "color": "red;x:url(//a)"} },
		"free medal":       func(c map[string]any) { one(c)["tier"] = 0 },
		"unknown metric":   func(c map[string]any) { one(c)["needs"] = map[string]any{"metric": "luck", "goal": 1} },
		"no story":         func(c map[string]any) { delete(one(c), "story") },
		"goal of nothing":  func(c map[string]any) { one(c)["needs"] = map[string]any{"metric": "tasks", "goal": 0} },
		"skill, no level":  func(c map[string]any) { one(c)["needs"] = map[string]any{"metric": "skills", "goal": 1} },
		"level, no skill":  func(c map[string]any) { one(c)["needs"] = map[string]any{"metric": "tasks", "goal": 1, "level": 3} },
		"unknown boss":     func(c map[string]any) { one(c)["needs"] = map[string]any{"metric": "boss", "goal": 1, "boss": "cat"} },
		"same key twice":   func(c map[string]any) { c["medals"] = append(c["medals"].([]any), one(c)) },
	} {
		c := base()
		spoil(c)
		if _, err := Load(files(c)); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestStartingOut(t *testing.T) {
	f := setup(t)
	s := f.must(f.State(t.Context()))
	if !s.Rooms[0].Owned || s.Rooms[1].Owned || s.Rooms[1].Price != 25 {
		t.Errorf("rooms are %+v", s.Rooms[:2])
	}
	if !piece(s, "studio-window").Owned || !piece(s, "studio-boxes").Owned || piece(s, "kitchen-window").Owned || piece(s, "studio-sofa").Owned {
		t.Error("only what comes with the studio should be there")
	}
	for kind, key := range map[Kind]string{KindRoom: "kitchen", KindFurniture: "studio-rug", KindMedal: "lucky", KindTheme: "ember"} {
		if _, err := f.Buy(t.Context(), kind, key); !errors.Is(err, ledger.ErrPearls) {
			t.Errorf("buying %s with nothing gave %v", key, err)
		}
	}
}

func TestBuying(t *testing.T) {
	f := setup(t)
	f.give(200)
	if _, err := f.Buy(t.Context(), KindFurniture, "kitchen-chair"); !errors.Is(err, ErrNoRoom) {
		t.Errorf("a chair without a kitchen gave %v", err)
	}
	s := f.must(f.Buy(t.Context(), KindRoom, "kitchen"))
	if !piece(s, "kitchen-window").Owned || s.Rooms[2].Price != 40 {
		t.Errorf("after a second room the next costs %d", s.Rooms[2].Price)
	}
	f.must(f.Buy(t.Context(), KindFurniture, "kitchen-chair"))
	if got := f.pearls(); got != 200-25-5 {
		t.Errorf("%d pearls are left", got)
	}
	for _, again := range []struct {
		kind Kind
		key  string
		want error
	}{
		{KindRoom, "kitchen", ErrOwned}, {KindRoom, "studio", ErrOwned}, {KindFurniture, "kitchen-chair", ErrOwned}, {KindTheme, "steel", ErrOwned},
		{KindFurniture, "studio-window", ErrUnknown}, {KindRoom, "cellar", ErrUnknown}, {"title", "legend", ErrUnknown},
	} {
		if _, err := f.Buy(t.Context(), again.kind, again.key); !errors.Is(err, again.want) {
			t.Errorf("buying %s gave %v, want %v", again.key, err, again.want)
		}
	}
	// The boxes are gone once a room is lived in.
	for _, key := range []string{"studio-rug", "studio-clock"} {
		s = f.must(f.Buy(t.Context(), KindFurniture, key))
	}
	if piece(s, "studio-boxes") == nil {
		t.Error("the boxes left too early")
	}
	for range 5 {
		f.finish(1, 1, 10)
	}
	if s = f.must(f.Buy(t.Context(), KindFurniture, "studio-print")); piece(s, "studio-boxes") != nil || piece(s, "kitchen-boxes") == nil {
		t.Error("the boxes should leave the studio, and only the studio")
	}
}

func TestNeedsHaveToBeMet(t *testing.T) {
	f := setup(t)
	f.give(50)
	var undos []func()
	for range 4 {
		undos = append(undos, f.finish(1, 1, 10))
	}
	if _, err := f.Buy(t.Context(), KindFurniture, "studio-print"); err == nil || err.Error() != "first: finish 5 tasks" {
		t.Errorf("buying it too early gave %v", err)
	}
	if got := piece(f.must(f.State(t.Context())), "studio-print").Needs; got.Have != 4 || got.Goal != 5 || got.Met {
		t.Errorf("progress is %+v", got)
	}
	undos = append(undos, f.finish(1, 1, 10))
	f.must(f.Buy(t.Context(), KindFurniture, "studio-print"))
	// What was bought stays, even if the work is undone.
	undos[0]()
	if got := piece(f.must(f.State(t.Context())), "studio-print"); !got.Owned || got.Needs.Met {
		t.Errorf("after undoing a task it is %+v", got)
	}
}

func TestWhatIsCounted(t *testing.T) {
	f := setup(t)
	f.Service.zone = time.UTC
	f.finish(5, 5, 60)                         // A demon.
	f.finish(5, 1, 30)                         // A bomb.
	f.finish(5, 5, 25*60)                      // A king.
	undo := f.finish(1, 5, 45)                 // A golem.
	undo()                                     // It got away.
	f.exec(`DROP TRIGGER awards_reverse_once`) // To choose when they were finished.
	at := func(id int, when string) {
		moment, err := time.Parse("2006-01-02 15:04", when)
		if err != nil {
			t.Fatal(err)
		}
		f.exec(`UPDATE awards SET granted_at = ? WHERE source_type = 'task' AND source_id = ?`, moment.UnixMilli(), id)
	}
	at(1, "2026-02-28 04:59")
	at(2, "2026-03-01 05:00")
	at(3, "2026-03-03 08:00")
	r, err := readRecord(t.Context(), f.db, time.UTC)
	if err != nil {
		t.Fatal(err)
	}
	for metric, want := range map[Metric]int{MetricTasks: 3, MetricHours: 26, MetricNight: 1, MetricDawn: 1, MetricStreak: 2, MetricProjects: 0} {
		if got := r.counts[metric]; got != want {
			t.Errorf("%s is %d, want %d", metric, got, want)
		}
	}
	if want := int(config.Coins(5, 5, 60, 0) + config.Coins(5, 1, 30, 0) + config.Coins(5, 5, 25*60, 0)); r.counts[MetricCoins] != want {
		t.Errorf("earned %d coins, want %d", r.counts[MetricCoins], want)
	}
	for boss, want := range map[config.Boss]int{config.Demon: 1, config.Bomb: 1, config.King: 1, config.Brute: 0} {
		if r.bosses[boss] != want {
			t.Errorf("beat %d of %s, want %d", r.bosses[boss], boss, want)
		}
	}
}

func TestCorrectingATaskKeepsItsDay(t *testing.T) {
	f := setup(t)
	f.finish(1, 1, 30)
	f.exec(`DROP TRIGGER awards_reverse_once`)
	f.exec(`UPDATE awards SET granted_at = ?`, time.Date(2026, 1, 5, 6, 0, 0, 0, time.UTC).UnixMilli())
	minutes := 90
	if _, err := f.tasks.Update(t.Context(), 1, tasks.Input{ProjectID: 1, Title: "T", Importance: 1, Impedance: 1, Status: tasks.Done, ActualMinutes: &minutes}); err != nil {
		t.Fatal(err)
	}
	r, err := readRecord(t.Context(), f.db, time.UTC)
	if err != nil || r.counts[MetricDawn] != 1 || r.counts[MetricTasks] != 1 || r.counts[MetricHours] != 1 {
		t.Errorf("after a correction the record is %v (%v)", r.counts, err)
	}
}

func TestLongestRun(t *testing.T) {
	for want, days := range map[int][]int{0: {}, 1: {5, 5, 5}, 3: {9, 1, 2, 3, 3, 7, 8}, 4: {1, 2, 4, 5, 6, 7}} {
		if got := longestRun(days); got != want {
			t.Errorf("longestRun(%v) = %d, want %d", days, got, want)
		}
	}
}

func TestSkillNeeds(t *testing.T) {
	r := record{levels: []int{100, 30, 30, 12}}
	need := &Need{Metric: MetricSkills, Goal: 3, Level: 30}
	if have, goal := r.done(need); have != 90 || goal != 90 {
		t.Errorf("three skills at 30 give %d of %d", have, goal)
	}
	// One great skill can't stand in for a missing one.
	need.Goal = 4
	if have, goal := r.done(need); have != 102 || goal != 120 {
		t.Errorf("a fourth at 12 gives %d of %d", have, goal)
	}
}

func TestDescribe(t *testing.T) {
	for want, n := range map[string]Need{
		"Finish a task":                {Metric: MetricTasks, Goal: 1},
		"Earn 25,000 coins":            {Metric: MetricCoins, Goal: 25000},
		"Reach level 5 in a skill":     {Metric: MetricSkills, Goal: 1, Level: 5},
		"Reach level 30 in 10 skills":  {Metric: MetricSkills, Goal: 10, Level: 30},
		"Defeat a king":                {Metric: MetricBoss, Goal: 1, Boss: config.King},
		"Defeat 5 golems":              {Metric: MetricBoss, Goal: 5, Boss: config.Brute},
		"Finish 5 tasks before 8 am":   {Metric: MetricDawn, Goal: 5},
		"Finish tasks 7 days in a row": {Metric: MetricStreak, Goal: 7},
	} {
		if got := n.describe(); got != want {
			t.Errorf("%+v says %q, want %q", n, got, want)
		}
	}
}

func TestMoving(t *testing.T) {
	f := setup(t)
	f.give(10)
	if _, err := f.Move(t.Context(), "studio-rug", 0.1, 1, 0.2); !errors.Is(err, ErrNotOwned) {
		t.Errorf("moving something else's rug gave %v", err)
	}
	f.must(f.Buy(t.Context(), KindFurniture, "studio-rug"))
	f.must(f.Move(t.Context(), "studio-rug", 0.1, 1, 0.2))
	s := f.must(f.Move(t.Context(), "studio-rug", 0.3, 1, 0.4))
	if got := piece(s, "studio-rug").Place; got != (Spot{OnRug, 0.3, 1, 0.4}) {
		t.Errorf("it is now at %+v", got)
	}
	f.must(f.Move(t.Context(), "studio-window", 0.2, 0.4, 1)) // What came with the room may move too.
	if _, err := f.Move(t.Context(), "studio-rug", 1.2, 1, 0); !errors.Is(err, ErrPosition) {
		t.Errorf("moving it through the wall gave %v", err)
	}
}

func TestWearingAndThemes(t *testing.T) {
	f := setup(t)
	f.give(100)
	if _, err := f.Wear(t.Context(), "lucky"); !errors.Is(err, ErrNotOwned) {
		t.Errorf("wearing someone else's medal gave %v", err)
	}
	if _, err := f.UseTheme(t.Context(), "ember"); !errors.Is(err, ErrNotOwned) {
		t.Errorf("using a theme before buying it gave %v", err)
	}
	f.must(f.Buy(t.Context(), KindMedal, "lucky"))
	f.must(f.Buy(t.Context(), KindTheme, "ember"))
	f.must(f.Wear(t.Context(), "lucky"))
	f.must(f.UseTheme(t.Context(), "ember"))
	if err := settings.New(f.db).SaveHidden(t.Context(), []string{"work"}); err != nil {
		t.Fatal(err)
	}
	if err := settings.New(f.db).SaveSort(t.Context(), map[string]string{"todo": "coins"}); err != nil {
		t.Fatal(err)
	}
	if ui := f.must(f.State(t.Context())).UI; ui.Medal != "lucky" || ui.Theme != "ember" || ui.Sort["todo"] != "coins" || !slices.Equal(ui.Hidden, []string{"work"}) {
		t.Errorf("settings are %+v", ui)
	}
	if s := f.must(f.Wear(t.Context(), "")); s.UI.Medal != "" {
		t.Errorf("still wearing %q", s.UI.Medal)
	}
}

func TestExploring(t *testing.T) {
	f := setup(t)
	f.give(25)
	f.must(f.Explore(t.Context(), Hobby, " Chess ", ""))
	s := f.must(f.Explore(t.Context(), SideProject, "Game engine", projects.Tech))
	if s.ExplorePrice != 10 || f.pearls() != 5 || len(s.Pursuits) != 2 || s.Pursuits[0].Name != "Chess" {
		t.Errorf("%d pearls are left, the next costs %d, pursuits are %+v", f.pearls(), s.ExplorePrice, s.Pursuits)
	}
	var made int
	if err := f.db.QueryRow(`SELECT (SELECT count(*) FROM tags WHERE name = 'Chess' AND parent_id IS NULL) +
		(SELECT count(*) FROM projects WHERE title = 'Game engine' AND status = 'indefinite' AND vertical = 'tech')`).Scan(&made); err != nil || made != 2 {
		t.Errorf("they made %d of 2 things (%v)", made, err)
	}
	// Something that can't be started costs nothing, and leaves nothing behind.
	f.give(20)
	for name, err := range map[string]error{"Chess": tags.ErrTaken, "": tags.ErrName} {
		if _, got := f.Explore(t.Context(), Hobby, name, ""); !errors.Is(got, err) {
			t.Errorf("starting %q gave %v", name, got)
		}
	}
	if _, err := f.Explore(t.Context(), SideProject, "Nowhere", ""); !errors.Is(err, projects.ErrVertical) {
		t.Errorf("a side project without a vertical gave %v", err)
	}
	f.must(f.Explore(t.Context(), Hobby, "Go", ""))
	f.must(f.Explore(t.Context(), Hobby, "Piano", ""))
	if _, err := f.Explore(t.Context(), Hobby, "Judo", ""); !errors.Is(err, ledger.ErrPearls) || f.pearls() != 5 {
		t.Errorf("starting without pearls gave %v and left %d", err, f.pearls())
	}
	if list, err := f.tags.List(t.Context()); err != nil || len(list) != 3 {
		t.Errorf("there are %d skills (%v)", len(list), err)
	}
}

func TestDebtBlocksPearls(t *testing.T) {
	f := setup(t)
	undo := f.skill("Go", 5)
	f.must(f.Buy(t.Context(), KindMedal, "lucky"))
	undo()
	if got := f.pearls(); got != -5 {
		t.Errorf("undoing spent levels leaves %d", got)
	}
	f.skill("Rust", 6)
	if _, err := f.Buy(t.Context(), KindFurniture, "studio-rug"); !errors.Is(err, ledger.ErrPearls) {
		t.Errorf("buying with a paid-off debt gave %v", err)
	}
}

func TestDatabaseRejectsRewrittenHistory(t *testing.T) {
	f := setup(t)
	f.give(60)
	f.must(f.Buy(t.Context(), KindFurniture, "studio-rug"))
	f.must(f.Buy(t.Context(), KindRoom, "kitchen"))
	f.must(f.Explore(t.Context(), Hobby, "Chess", ""))
	before := f.pearls()
	for name, sql := range map[string]string{
		"refund an unlock":  `UPDATE awards SET reversed_at = 1 WHERE source_type = 'unlock'`,
		"refund a pursuit":  `UPDATE awards SET reversed_at = 1 WHERE source_type = 'pursuit'`,
		"cheaper unlock":    `UPDATE unlocks SET price = 1`,
		"another item":      `UPDATE unlocks SET item = 'music-piano' WHERE kind = 'furniture'`,
		"delete unlock":     `DELETE FROM unlocks`,
		"replace unlock":    `INSERT OR REPLACE INTO unlocks (kind, item, price, bought_at) VALUES ('room', 'kitchen', 1, 0)`,
		"free theme":        `INSERT INTO unlocks (kind, item, price, bought_at) VALUES ('theme', 'ember', 0, 0)`,
		"unknown kind":      `INSERT INTO unlocks (kind, item, price, bought_at) VALUES ('title', 'legend', 1, 0)`,
		"outside the room":  `INSERT INTO placements (item, x, y, z) VALUES ('studio-rug', 2, 0, 0)`,
		"rewrite a pursuit": `UPDATE pursuits SET price = 1`,
		"delete pursuit":    `DELETE FROM pursuits`,
		"replace pursuit":   `INSERT OR REPLACE INTO pursuits SELECT id, kind, name, 1, tag_id, project_id, started_at FROM pursuits`,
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

func TestWizardUnlock(t *testing.T) {
	f := setup(t)
	f.give(4)
	if _, err := f.Buy(t.Context(), KindClass, "wizard"); !errors.Is(err, ledger.ErrPearls) || f.pearls() != 4 {
		t.Fatalf("failed purchase changed balance or returned %v", err)
	}
	f.give(1)
	s, err := f.Buy(t.Context(), KindClass, "wizard")
	if err != nil || !s.Classes["wizard"].Owned || f.pearls() != 0 {
		t.Fatalf("purchase: %v, %v, balance %d", s.Classes, err, f.pearls())
	}
	f.give(5)
	if _, err := f.Buy(t.Context(), KindClass, "wizard"); !errors.Is(err, ErrOwned) || f.pearls() != 5 {
		t.Fatalf("repeat purchase: %v", err)
	}
	if _, err := f.Buy(t.Context(), KindClass, "other"); !errors.Is(err, ErrUnknown) {
		t.Fatalf("unknown class: %v", err)
	}
	for _, query := range []string{
		"DELETE FROM unlocks WHERE kind='class'",
		"UPDATE unlocks SET price=1 WHERE kind='class'",
		"INSERT OR REPLACE INTO unlocks (kind,item,price,bought_at) VALUES ('class','wizard',1,0)",
	} {
		if _, err := f.db.Exec(query); err == nil {
			t.Errorf("allowed %s", query)
		}
	}
}
