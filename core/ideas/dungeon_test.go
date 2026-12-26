package ideas

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"

	"questline/core/event"
	"questline/core/home"
)

// examples are in the order in which they refer to each other.
var examples = []struct {
	name string
	kind Kind
}{
	{"resource", Resource}, {"consumable", Consumable}, {"enemy", Enemy}, {"boss", Boss}, {"chamber", Chamber}, {"chamber-start", Chamber},
	{"chamber-hall", Chamber}, {"item", Item}, {"node", Node}, {"class", Class}, {"world", World},
}

func example(t *testing.T, name string) string {
	t.Helper()
	raw, err := skills.ReadFile("skills/examples/" + name + ".json")
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func forDungeon(kind Kind, content string, replaces int64) string {
	return fmt.Sprintf(`{"kind":%q,"content":%s,"replaces":%d}`, kind, content, replaces)
}

// everything makes all the examples and returns their ideas by name.
func everything(f *fixture) map[string]Idea {
	f.Helper()
	made := map[string]Idea{}
	for i, e := range examples {
		idea := f.must("make_for_dungeon", forDungeon(e.kind, example(f.T, e.name), 0))
		if idea.Dungeon == nil || idea.Dungeon.Key != int64(i+1) || idea.Name == "" {
			f.Fatalf("%s became %+v, %+v", e.name, idea, idea.Dungeon)
		}
		made[e.name] = idea
	}
	return made
}

func TestSkills(t *testing.T) {
	t.Parallel()
	f := setup(t)
	for _, k := range skillList {
		text, files, err := k.text(func(string) bool { return false })
		if err != nil {
			t.Fatal(err)
		}
		if len(files) != len(k.shared)+1 || strings.Contains(text, "—") {
			t.Errorf("%s was put together from %v", k.name, files)
		}
		if k.name == "rewards" && strings.Contains(text, "{m") {
			t.Error("the numbers are missing for rewards")
		}
		if Kind(k.name).inDungeon() != strings.Contains(text, "# The form of content") || Kind(k.name).inDungeon() != (len(k.examples) > 0) {
			t.Errorf("%s doesn't say what form it has", k.name)
		}
	}
	for _, kind := range dungeonKinds {
		if !slices.Contains(skillNames(), string(kind)) {
			t.Errorf("there is no skill for %s", kind)
		}
	}

	// Nothing is made without its skill, and what two skills share is only told once.
	f.read = map[string]map[string]bool{}
	if r := f.use("make_medal", medal); !r.Failed || !strings.Contains(r.Text, "read the skill medal") {
		t.Errorf("got %+v", r)
	}
	if r := f.use("make_for_dungeon", forDungeon(Resource, example(t, "resource"), 0)); !r.Failed || !strings.Contains(r.Text, "read the skill resource") {
		t.Errorf("got %+v", r)
	}
	first, second := f.use("read_skill", `{"name":"resource"}`), f.use("read_skill", `{"name":"enemy"}`)
	if first.Failed || second.Failed || !strings.Contains(first.Text, "# The dungeon") || strings.Contains(second.Text, "# The dungeon") {
		t.Error("the common part has to be told exactly once")
	}
	f.must("make_for_dungeon", forDungeon(Resource, example(t, "resource"), 0))
	if r := f.use("read_skill", `{"name":"cooking"}`); !r.Failed {
		t.Error("there is a skill for cooking")
	}
}

func TestDungeonIsTriedOut(t *testing.T) {
	t.Parallel()
	f := setup(t)
	var asked event.Painting
	f.painter = func(p event.Painting) {
		asked = p
		go f.Tried(p.ID, nil, []string{"it is too strong", "it has no name"})
	}
	r := f.use("make_for_dungeon", forDungeon(Resource, example(t, "resource"), 0))
	if !r.Failed || len(f.made) != 0 || !strings.Contains(r.Text, "- it is too strong\n- it has no name") {
		t.Errorf("got %+v", r)
	}
	if asked.Kind != "dungeon" || asked.Dungeon.Kind != "resource" || asked.Dungeon.Key != 0 || !json.Valid(asked.Dungeon.Content) {
		t.Errorf("asked for %+v", asked)
	}
	f.painter, f.trialPatience = func(event.Painting) {}, 1
	if r := f.use("make_for_dungeon", forDungeon(Resource, example(t, "resource"), 0)); !r.Failed || len(f.made) != 0 {
		t.Error("something came into the game that nobody tried out")
	}
}

func TestDungeonInput(t *testing.T) {
	t.Parallel()
	f := setup(t)
	resource := example(t, "resource")
	for name, input := range map[string]string{
		"a sofa":            forDungeon(Furniture, resource, 0),
		"a list":            forDungeon(Resource, `[]`, 0),
		"nothing":           forDungeon(Resource, `null`, 0),
		"replacing nothing": forDungeon(Resource, resource, 99),
		"without its parts": forDungeon(Consumable, example(t, "consumable"), 0),
	} {
		if r := f.use("make_for_dungeon", input); !r.Failed || len(f.made) != 0 {
			t.Errorf("%s was accepted: %s", name, r.Text)
		}
	}
	// As text it is just as good.
	quoted, _ := json.Marshal(resource)
	idea := f.must("make_for_dungeon", forDungeon(Resource, string(quoted), 0))
	if !strings.HasPrefix(strings.TrimSpace(string(idea.Dungeon.Content)), "{") {
		t.Errorf("kept %s", idea.Dungeon.Content)
	}
	if r := f.use("make_for_dungeon", forDungeon(Enemy, example(t, "enemy"), idea.ID)); !r.Failed {
		t.Error("an enemy took the place of a resource")
	}
}

func TestDungeonGrows(t *testing.T) {
	t.Parallel()
	f := setup(t)
	made := everything(f)
	world := made["world"]
	if len(world.Dungeon.Needs) == 0 {
		t.Fatal("the world needs nothing")
	}
	// Whatever the world can't be without comes with it, and nothing else.
	if _, err := f.Approve(t.Context(), world.ID); err != nil {
		t.Fatal(err)
	}
	needed := map[int64]bool{}
	var need func(key int64)
	need = func(key int64) {
		if needed[key] {
			return
		}
		needed[key] = true
		for _, k := range f.idea(key).Dungeon.Needs {
			need(k)
		}
	}
	need(world.ID)
	for name, idea := range made {
		if f.idea(idea.ID).Approved != needed[idea.ID] {
			t.Errorf("%s is approved: %v", name, !needed[idea.ID])
		}
	}

	// What is in use stays, and what isn't goes with all of its versions.
	if _, err := f.Withdraw(t.Context(), made["boss"].ID); err == nil || !strings.Contains(err.Error(), "can't be without it") {
		t.Errorf("took the boss out of its hall: %v", err)
	}
	again := f.must("make_for_dungeon", forDungeon(World, example(t, "world"), world.ID))
	if again.Dungeon.Key != world.Dungeon.Key || again.Decided || !f.idea(world.ID).Approved {
		t.Fatalf("the new version is %+v", again)
	}
	if _, err := f.Approve(t.Context(), again.ID); err != nil {
		t.Fatal(err)
	}
	third := f.must("make_for_dungeon", forDungeon(World, example(t, "world"), again.ID))
	if third.Dungeon.Key != world.Dungeon.Key {
		t.Errorf("the third version has the key %d", third.Dungeon.Key)
	}
	if _, err := f.Dismiss(t.Context(), third.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Withdraw(t.Context(), again.ID); err != nil {
		t.Fatal(err)
	}
	if f.idea(world.ID).Approved || f.idea(again.ID).Approved {
		t.Error("a version of the world is still there")
	}
	if _, err := f.Withdraw(t.Context(), again.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("took it out twice: %v", err)
	}
	if _, err := f.Withdraw(t.Context(), made["chamber-hall"].ID); err != nil {
		t.Errorf("nothing needs the hall any more: %v", err)
	}
}

func TestDungeonNeedsSomethingRefused(t *testing.T) {
	t.Parallel()
	f := setup(t)
	made := everything(f)
	if _, err := f.Dismiss(t.Context(), made["resource"].ID); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Approve(t.Context(), made["consumable"].ID); err == nil || !strings.Contains(err.Error(), "Ember Moss") {
		t.Errorf("a brew without its moss: %v", err)
	}
	if f.idea(made["consumable"].ID).Decided {
		t.Error("it was decided anyway")
	}
	if r := f.use("make_for_dungeon", forDungeon(Consumable, example(t, "consumable"), 0)); !r.Failed || !strings.Contains(r.Text, "made-1") {
		t.Errorf("got %+v", r)
	}
}

func TestMadeClassHasAPrice(t *testing.T) {
	t.Parallel()
	f := setup(t)
	made := everything(f)
	class := made["class"]
	key := fmt.Sprintf("made-%d", class.Dungeon.Key)
	if state, _ := f.home.State(t.Context()); len(state.Classes) != 1 {
		t.Errorf("for sale are %v", state.Classes)
	}
	if _, err := f.Approve(t.Context(), class.ID); err != nil {
		t.Fatal(err)
	}
	state, err := f.home.State(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if offer, ok := state.Classes[key]; !ok || offer.Owned || offer.Price != state.Classes["wizard"].Price {
		t.Fatalf("for sale are %v", state.Classes)
	}
	if _, err := f.db.Exec(`INSERT INTO awards (source_type, source_id, granted_at) VALUES ('project', 77, 0)`); err != nil {
		t.Fatal(err)
	}
	if _, err := f.db.Exec(`INSERT INTO ledger (award_id, currency, amount, created_at) SELECT max(id), 'pearl', 50, 0 FROM awards`); err != nil {
		t.Fatal(err)
	}
	if _, err := f.home.Buy(t.Context(), home.KindClass, key); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Withdraw(t.Context(), class.ID); !errors.Is(err, ErrWorn) {
		t.Errorf("a class that was paid for went away: %v", err)
	}
	// A better version is the same class.
	next := f.must("make_for_dungeon", forDungeon(Class, example(t, "class"), class.ID))
	if _, err := f.Approve(t.Context(), next.ID); err != nil {
		t.Fatal(err)
	}
	if state, _ := f.home.State(t.Context()); len(state.Classes) != 2 || !state.Classes[key].Owned {
		t.Errorf("for sale are %v", state.Classes)
	}
}

func TestLookCloser(t *testing.T) {
	t.Parallel()
	f := setup(t)
	everything(f)
	if seen := f.use("look_around", `{}`); !strings.Contains(seen.Text, `"key":"made-3","kind":"enemy","name":"Cinder Toad","state":"waits for the user"`) {
		t.Errorf("it knows %s", seen.Text)
	}
	if r := f.use("look_closer", `{"what":"made-3"}`); r.Failed || !strings.Contains(r.Text, "Cinder Toad") {
		t.Errorf("got %+v", r)
	}
	for number := range 30 {
		if r := f.use("look_closer", fmt.Sprintf(`{"what":"%d"}`, number)); r.Failed || !json.Valid([]byte(r.Text)) {
			t.Fatalf("room %d is %.80s", number, r.Text)
		}
	}
	for _, what := range []string{"made-99", "the king", "-1", "300"} {
		if r := f.use("look_closer", fmt.Sprintf(`{"what":%q}`, what)); !r.Failed {
			t.Errorf("%s is %s", what, r.Text)
		}
	}
}
