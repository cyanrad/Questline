package ideas

import (
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"questline/core/agent"
	"questline/core/config"
	"questline/core/event"
	"questline/core/home"
	"questline/core/ledger"
	"questline/core/mastery"
	"questline/core/rewards"
	"questline/core/store"
	"questline/core/tags"
)

type fixture struct {
	*testing.T
	*Service
	home    *home.Service
	rewards *rewards.Service
	made    []int64
	// painter answers when the robot wants to see something.
	painter func(event.Painting)
}

func setup(t *testing.T) *fixture {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	quiet := func(string, any) {}
	house, err := home.New(t.Context(), db, quiet)
	if err != nil {
		t.Fatal(err)
	}
	f := &fixture{T: t, home: house, rewards: rewards.New(db, quiet)}
	f.painter = func(p event.Painting) {
		if p.Dungeon != nil {
			go f.Tried(p.ID, []byte("picture of a "+p.Dungeon.Kind), nil)
			return
		}
		go f.Painted(p.ID, []byte("picture of "+p.Art[0]))
	}
	f.Service = New(db, house, func(name string, data any) {
		if name == event.Paint {
			f.painter(data.(event.Painting))
		}
	})
	f.roll = func(int) int { return 0 } // Everything has to be earned.
	for _, name := range skillNames() {
		f.mark("test", "skill "+name)
	}
	if _, err := tags.New(db, quiet).Create(t.Context(), "Chess", nil, 0, 0); err != nil {
		t.Fatal(err)
	}
	return f
}

// use calls a tool the way the robot does.
func (f *fixture) use(name, input string) agent.Result {
	f.Helper()
	f.made = nil
	for _, tool := range f.Tools("test", func(ids []int64) { f.made = append(f.made, ids...) }) {
		if tool.Name == name {
			return tool.Call(f.Context(), json.RawMessage(input))
		}
	}
	f.Fatalf("there is no tool %s", name)
	return agent.Result{}
}

// must returns the idea that a tool made.
func (f *fixture) must(name, input string) Idea {
	f.Helper()
	if r := f.use(name, input); r.Failed || len(f.made) == 0 {
		f.Fatalf("%s: %s", name, r.Text)
	}
	return f.idea(f.made[0])
}

func (f *fixture) idea(id int64) Idea {
	f.Helper()
	list, err := f.List(f.Context())
	if err != nil {
		f.Fatal(err)
	}
	return list[slices.IndexFunc(list, func(i Idea) bool { return i.ID == id })]
}

// change sets one field of an input, along a path like "wall.color".
func change(input, path, value string) string {
	var root map[string]any
	if err := json.Unmarshal([]byte(input), &root); err != nil {
		panic(err)
	}
	at := root
	steps := strings.Split(path, ".")
	for _, step := range steps[:len(steps)-1] {
		at = at[step].(map[string]any)
	}
	at[steps[len(steps)-1]] = json.RawMessage(value)
	raw, err := json.Marshal(root)
	if err != nil {
		panic(err)
	}
	return string(raw)
}

func shapes(n int) string {
	return strings.Repeat(`<rect x='1' y='1' width='20' height='20' fill='#c0583a'/>`, n)
}

const (
	tenTasks = `{"metric":"tasks","goal":10,"level":3,"boss":"none"}`
	medal    = `{"name":"Grandmaster","story":"You beat your old teacher.","tier":4,"need":{"metric":"boss","goal":3,"level":0,"boss":"brute"},"form":"star","metal":"gold","ribbon":"#3f7f7a","stripe":"#e9cf98","emblem":"M100 100L400 100L250 400Z","replaces":0}`
	cabin    = `{"name":"Cabin","look":"Logs and snow","wall":{"material":"boards","color":"#8a5a3a","second":"#7a4a30","trim":"#e9d6b0","panels":false,"motif":"","step":0,"far":"<circle cx='90' cy='80' r='30' fill='#c0583a'/>","side":""},` +
		`"floor":{"material":"planks","color":"#b9783f","second":"#8f5b3d","shapes":""},"ceiling":{"color":"#e9d6b0","beams":"#7a4a30","shapes":""},` +
		`"window":{"shape":"round","x":0.98,"y":0.4,"width":120,"height":120,"frame":"#7a4a30","curtain":"","columns":2,"rows":2,"view":""},"replaces":0}`
	night = `{"name":"Night Train","tier":4,"light":false,"font":"Jost","titleFont":"Alegreya","radius":12,` +
		`"colors":{"background":"#10141f","plate":"#1a2030","well":"#0b0e17","edge":"#05070c","groove":"#66708a","text":"#f2f0e6","textSoft":"#aeb6c8","textFaint":"#74809a","accent":"#ffcf6a","accentOff":"#2c3348","ember":"#ff8a4a","coin":"#f0c060","gem":"#6fd0f0","pearl":"#e6d8f4","danger":"#ff7a70","todo":"#aeb6c8","inProgress":"#6fa8ff","done":"#7fe08a","indefinite":"#7fe0d0","life":"#7fe08a","work":"#6fa8ff","tech":"#b090ff"},` +
		`"importance":["#50586c","#70798f","#949db2","#c0c7d6","#ffffff"],"impedance":["#4b8bff","#8a78f7","#c463d4","#ee5583","#ff3b3b"],"scale":["#35637a","#437f9c","#529bbe","#61b3d8","#6fc7ee"],"top":"#0b0f1a","bottom":"#1a2030","pattern":{"width":64,"height":64,"shapes":"<circle cx='9' cy='9' r='1' fill='#ffffff'/>"},"replaces":0}`
)

var chair = fmt.Sprintf(`{"name":"Chess Chair","room":"studio","tier":2,"need":%s,"on":"floor","x":0.2,"y":0.3,"z":0.8,"width":60,"height":90,"shapes":%q,"light":{"on":true,"x":0.5,"y":0.1,"radius":60,"color":"#FFCF7A"},"replaces":0}`, tenTasks, shapes(30))

func TestFurniture(t *testing.T) {
	t.Parallel()
	f := setup(t)
	idea := f.must("make_furniture", chair)
	c := idea.Furniture
	if idea.Name != "Chess Chair" || c.Price != config.TierPrices[2] || c.Needs == nil || c.Needs.Text != "Finish 10 tasks" || c.Place.Y != 1 || c.Glow == nil || idea.Decided {
		t.Fatalf("got %+v, %+v", idea, c)
	}
	art, err := f.Art(t.Context(), idea.ID, "")
	if err != nil || !strings.HasPrefix(art, "<svg") || !strings.Contains(art, "#c0583a") {
		t.Fatalf("drawn as %.80s, %v", art, err)
	}

	// The robot gets to see it, and can do it over.
	r := f.use("make_furniture", change(change(chair, "replaces", fmt.Sprint(idea.ID)), "name", `"Blue Chair"`))
	if r.Failed || !strings.Contains(string(r.Picture), "picture of idea-") {
		t.Fatalf("got %+v", r)
	}
	if old := f.idea(idea.ID); !old.Decided || old.Approved {
		t.Errorf("the old one is still open: %+v", old)
	}

	// Whether it has to be earned is up to chance, so the robot has to hear about it.
	if !strings.Contains(r.Text, "they have to: Finish 10 tasks.") {
		t.Errorf("said %s", r.Text)
	}

	id := f.made[0]
	if _, err := f.Approve(t.Context(), id); err != nil {
		t.Fatal(err)
	}
	house, err := f.home.State(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	i := slices.IndexFunc(house.Furniture, func(p home.Furniture) bool { return p.Key == "my-blue-chair" })
	if i < 0 || house.Furniture[i].Owned || house.Furniture[i].Needs.Met {
		t.Fatal("the chair isn't for sale")
	}
	if picture, mime, ok := f.home.Art(house.Furniture[i].Art); !ok || mime != "image/svg+xml" || !strings.HasPrefix(string(picture), "<svg") {
		t.Error("the chair has no picture")
	}
	if _, err := f.home.Buy(t.Context(), home.KindFurniture, "my-blue-chair"); err == nil {
		t.Error("bought it without earning it")
	}
	if _, err := f.Approve(t.Context(), id); !errors.Is(err, ErrNotFound) {
		t.Errorf("approved twice: %v", err)
	}
	if r := f.use("make_furniture", change(change(chair, "replaces", fmt.Sprint(id)), "name", `"Red Chair"`)); !r.Failed {
		t.Error("replaced something that was approved")
	}
	// It is still there the next time.
	again, err := home.New(t.Context(), f.db, func(string, any) {})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(again.Contents().Furniture, func(e home.FurnitureEntry) bool { return e.Name == "Blue Chair" }) {
		t.Error("the chair is gone after a restart")
	}
}

func TestRoom(t *testing.T) {
	t.Parallel()
	f := setup(t)
	idea := f.must("make_room", cabin)
	if idea.Room.Name != "Cabin" || idea.Room.Price != config.RoomPrice(1) || idea.Window == nil || idea.Window.Sky != "round" || idea.Window.Place.X > 0.9 {
		t.Fatalf("got %+v, %+v", idea.Room, idea.Window)
	}
	for _, part := range []string{"wall", "side", "floor", "ceiling", "window"} {
		if art, err := f.Art(t.Context(), idea.ID, part); err != nil || !strings.HasPrefix(art, "<svg") {
			t.Errorf("the %s is %.40q, %v", part, art, err)
		}
	}
	if _, err := f.Approve(t.Context(), idea.ID); err != nil {
		t.Fatal(err)
	}
	// It can be bought and lived in like any other, window included.
	if _, err := f.db.Exec(`INSERT INTO awards (source_type, source_id, granted_at) VALUES ('project', 77, 0)`); err != nil {
		t.Fatal(err)
	}
	if _, err := f.db.Exec(`INSERT INTO ledger (award_id, currency, amount, created_at) SELECT max(id), 'pearl', 500, 0 FROM awards`); err != nil {
		t.Fatal(err)
	}
	house, err := f.home.Buy(t.Context(), home.KindRoom, "my-cabin")
	if err != nil {
		t.Fatal(err)
	}
	if last := house.Rooms[len(house.Rooms)-1]; last.Key != "my-cabin" || !last.Owned {
		t.Errorf("the last room is %+v", last)
	}
	if i := slices.IndexFunc(house.Furniture, func(p home.Furniture) bool { return p.Key == "my-cabin-window" }); i < 0 || !house.Furniture[i].Owned || !house.Furniture[i].Fixture {
		t.Error("the window is missing")
	}
	for _, name := range []string{"my-cabin-wall", "my-cabin-side", "my-cabin-floor", "my-cabin-ceiling", "my-cabin-window"} {
		if _, _, ok := f.home.Art(name); !ok {
			t.Errorf("there is no picture %s", name)
		}
	}
	// The robot can furnish it from now on.
	if piece := f.must("make_furniture", change(chair, "room", `"my-cabin"`)); piece.Furniture.Room != "my-cabin" {
		t.Errorf("the chair stands in %s", piece.Furniture.Room)
	}
}

func TestMedal(t *testing.T) {
	t.Parallel()
	f := setup(t)
	idea := f.must("make_medal", medal)
	if m := idea.Medal; m.Needs.Text != "Defeat 3 golems" || m.Story != "You beat your old teacher." {
		t.Fatalf("got %+v", m)
	}
	if _, err := f.Approve(t.Context(), idea.ID); err != nil {
		t.Fatal(err)
	}
	if _, _, ok := f.home.Art("medal-my-grandmaster"); !ok {
		t.Error("the medal has no picture")
	}
	// One in five needs nothing, whatever the robot says.
	f.roll = func(n int) int { return n - 1 }
	if idea := f.must("make_medal", change(medal, "name", `"Free Spirit"`)); idea.Medal.Needs != nil {
		t.Errorf("got %+v", idea.Medal)
	}
}

func TestTheme(t *testing.T) {
	t.Parallel()
	f := setup(t)
	idea := f.must("make_theme", night)
	theme := idea.Theme
	key := fmt.Sprintf("idea-%d", idea.ID)
	if theme.Price != config.TierPrices[4] || theme.Tokens["--bg"] != "#10141f" || !strings.Contains(theme.Tokens["--page"], "/art/"+key+".webp") || theme.Tokens["--impedance-5"] != "#ff3b3b" {
		t.Fatalf("got %+v", theme)
	}
	if _, err := f.Approve(t.Context(), idea.ID); err != nil {
		t.Fatal(err)
	}
	house, err := f.home.State(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	last := house.Themes[len(house.Themes)-1]
	if last.Key != "my-night-train" || last.Owned || !strings.Contains(last.Tokens["--page"], "/art/my-night-train.webp") {
		t.Errorf("for sale is %+v", last)
	}
	if _, err := f.home.UseTheme(t.Context(), last.Key); !errors.Is(err, home.ErrNotOwned) {
		t.Errorf("wore a theme without buying it: %v", err)
	}
}

func TestWhatIsRefused(t *testing.T) {
	t.Parallel()
	good := map[string]string{"make_furniture": chair, "make_room": cabin, "make_medal": medal, "make_theme": night}
	for name, c := range map[string]struct{ tool, path, value string }{
		"need already met":  {"make_furniture", "need", `{"metric":"skills","goal":1,"level":0,"boss":"none"}`},
		"need too far":      {"make_furniture", "need", `{"metric":"tasks","goal":10000000,"level":0,"boss":"none"}`},
		"need invented":     {"make_furniture", "need", `{"metric":"steps","goal":5,"level":0,"boss":"none"}`},
		"free furniture":    {"make_furniture", "tier", `0`},
		"too precious":      {"make_furniture", "tier", `7`},
		"no name":           {"make_furniture", "name", `" "`},
		"a name twice":      {"make_furniture", "name", `"Rust Sofa"`},
		"no such room":      {"make_furniture", "room", `"dungeon"`},
		"a price":           {"make_furniture", "price", `1`},
		"a script":          {"make_furniture", "shapes", `"<script>alert(1)</script>"`},
		"a link":            {"make_furniture", "shapes", `"<image href='http://example.com/x.png'/>"`},
		"hardly a drawing":  {"make_furniture", "shapes", `"<rect x='1' y='1' width='2' height='2'/>"`},
		"replacing nothing": {"make_furniture", "replaces", `99`},
		"a room twice":      {"make_room", "name", `"Library"`},
		"a wall of script":  {"make_room", "wall.far", `"<script/>"`},
		"a wall of lava":    {"make_room", "wall.material", `"lava"`},
		"no story":          {"make_medal", "story", `""`},
		"no emblem":         {"make_medal", "emblem", `"M0 0"`},
		"a theme twice":     {"make_theme", "name", `"Abyss"`},
		"a cheap theme":     {"make_theme", "tier", `1`},
		"unreadable text":   {"make_theme", "colors.text", `"#333333"`},
		"styles in a color": {"make_theme", "colors.gem", `"red;background:url(//x)"`},
		"a color missing":   {"make_theme", "importance", `["#111111"]`},
		"a light lie":       {"make_theme", "light", `true`},
		"unknown font":      {"make_theme", "font", `"Comic Sans"`},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			f := setup(t)
			if r := f.use(c.tool, change(good[c.tool], c.path, c.value)); !r.Failed || len(f.made) != 0 {
				t.Errorf("it was accepted: %s", r.Text)
			}
		})
	}
}

func TestRestrictorApproval(t *testing.T) {
	f := setup(t)
	ctx := t.Context()
	for _, input := range []string{
		`{"name":"System","windows":["explorer.exe"]}`,
		`{"name":"Bad","sites":["*.com"]}`,
		`{"name":"Bad","windows":["game.exe /run"]}`,
		`{"name":"Bad","android":["com.android.settings"]}`,
		`{"name":"Bad","sites":["youtube.com"],"rewardId":99}`,
	} {
		if !f.use("suggest_restrictor", input).Failed {
			t.Fatal(input)
		}
	}
	f.must("suggest_restrictor", `{"name":"YouTube","sites":["YouTube.com","youtu.be"],"windows":[],"android":["com.google.android.youtube"],"rewardId":0,"replaces":0}`)
	if p, err := f.rewards.Access(ctx, nil); err != nil || len(p.Rules) != 0 {
		t.Fatalf("unapproved %+v %v", p, err)
	}
	list, err := f.Approve(ctx, f.made[0])
	if err != nil || len(list) != 1 || list[0].Restrictor == nil || list[0].Name != "YouTube" {
		t.Fatalf("idea %+v %v", list, err)
	}
	p, err := f.rewards.Access(ctx, nil)
	if err != nil || len(p.Rules) != 1 || p.Rules[0].Sites[0] != "youtube.com" || p.Rules[0].RewardID != 0 {
		t.Fatalf("approved %+v %v", p, err)
	}
}

func TestRewards(t *testing.T) {
	t.Parallel()
	f := setup(t)
	if _, err := f.rewards.Create(t.Context(), rewards.Input{Title: "Minecraft", Icon: "mining", Currency: rewards.Coin, Price: 50}, false); err != nil {
		t.Fatal(err)
	}
	suggest := func(currency, title string, minutes, price int) string {
		return fmt.Sprintf(`{"currency":%q,"ideas":[{"title":"Cat Cafe","icon":"coffee-cup","minutes":0,"price":150},{"title":%q,"icon":"gamepad","minutes":%d,"price":%d}],"replaces":0}`, currency, title, minutes, price)
	}
	for name, input := range map[string]string{
		"exists already": suggest("coin", "Mine-craft", 30, 60), "too expensive": suggest("coin", "Stray", 60, 9999), "time for gems": suggest("gem", "Stray", 60, 100), "twice the same": suggest("coin", "Cat Café", 0, 100),
	} {
		if r := f.use("suggest_rewards", input); !r.Failed || len(f.made) != 0 {
			t.Errorf("%s was accepted", name)
		}
	}
	f.must("suggest_rewards", suggest("coin", "Hades II", 60, 120))
	ids := f.made
	if len(ids) != 2 {
		t.Fatalf("made %v", ids)
	}
	// Nothing is on the market before it is approved, and then the usual rules hold.
	if market, _ := f.rewards.List(t.Context()); len(market) != 1 {
		t.Fatalf("on the market: %+v", market)
	}
	if _, err := f.Approve(t.Context(), ids[1]); err != nil {
		t.Fatal(err)
	}
	market, _ := f.rewards.List(t.Context())
	if len(market) != 2 || market[1].Title != "Hades II" || *market[1].Minutes != 60 {
		t.Fatalf("on the market: %+v", market)
	}
	if err := f.rewards.Delete(t.Context(), market[1].ID); err == nil {
		t.Error("an approved reward isn't locked")
	}
	if _, err := f.rewards.Create(t.Context(), rewards.Input{Title: "Cat Cafes", Icon: "coffee-cup", Currency: rewards.Coin, Price: 5}, false); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Approve(t.Context(), ids[0]); err == nil || f.idea(ids[0]).Decided {
		t.Errorf("approved a duplicate: %v", err)
	}
	if _, err := f.Dismiss(t.Context(), ids[0]); err != nil {
		t.Fatal(err)
	}
	decided, err := f.Decided(t.Context(), 1, 0)
	if err != nil || len(decided) != 2 || !strings.Contains(decided[0], "Hades II) was approved") || !strings.Contains(decided[1], "turned down") {
		t.Errorf("decided %q, %v", decided, err)
	}
	if seen := f.use("look_around", `{}`); !strings.Contains(seen.Text, `"turnedDown":["Cat Cafe"]`) || !strings.Contains(seen.Text, "Hades II: 120 coins for 60 minutes") {
		t.Errorf("it knows %s", seen.Text)
	}
}

func TestMasteryIsPutAway(t *testing.T) {
	f := setup(t)
	has := func() bool {
		return slices.ContainsFunc(f.Tools("test", nil), func(tool agent.Tool) bool { return tool.Name == "suggest_mastery" })
	}
	if has() {
		t.Error("the robot suggests mastery rewards although they are switched off")
	}
	config.MasteryOn = true
	t.Cleanup(func() { config.MasteryOn = false })
	if !has() {
		t.Fatal("switching them on doesn't bring them back")
	}
	board := `{"skill":"Chess","level":5,"title":"Walnut Board","icon":"chess-knight","type":"gear","minutes":0,"gems":90,"replaces":0}`
	if idea := f.must("suggest_mastery", board); idea.Mastery.Pearls != config.MasteryPrice(5) {
		t.Errorf("got %+v", idea.Mastery)
	}
	if _, err := f.Approve(t.Context(), f.made[0]); err != nil {
		t.Fatal(err)
	}
	if have, err := mastery.List(t.Context(), f.db, f.now()); err != nil || len(have) != 1 {
		t.Errorf("have %+v, %v", have, err)
	}
	if r := f.use("suggest_mastery", change(board, "level", `99`)); !r.Failed {
		t.Error("suggested something for a level that is out of reach")
	}
}

func TestLookAround(t *testing.T) {
	t.Parallel()
	f := setup(t)
	seen := f.use("look_around", `{}`)
	for _, want := range []string{`"name":"Chess","level":0`, `"key":"studio"`, "Rust Sofa", "Sage green", "Seahorse", "Overworld", `"metric":"tasks"`} {
		if !strings.Contains(seen.Text, want) {
			t.Errorf("it doesn't know %s", want)
		}
	}
}

// When nobody is there to paint, the robot goes on without having seen it.
func TestNobodyPaints(t *testing.T) {
	t.Parallel()
	f := setup(t)
	f.painter = func(event.Painting) {}
	f.patience = 1
	if r := f.use("make_medal", medal); r.Failed || r.Picture != nil {
		t.Errorf("got %+v", r)
	}
	f.Painted(1, []byte("too late")) // Must neither block nor panic.
}

func TestIdeasChangeNothing(t *testing.T) {
	t.Parallel()
	f := setup(t)
	before, _ := ledger.ReadBalances(t.Context(), f.db)
	house, _ := f.home.State(t.Context())
	f.must("make_medal", medal)
	f.must("make_room", cabin)
	f.must("make_theme", night)
	after, _ := ledger.ReadBalances(t.Context(), f.db)
	still, _ := f.home.State(t.Context())
	if after != before || len(still.Rooms) != len(house.Rooms) || len(still.Medals) != len(house.Medals) || len(still.Themes) != len(house.Themes) {
		t.Error("an idea changed something before it was approved")
	}
}

// Both providers want every property of a schema listed as required.
func TestSchemas(t *testing.T) {
	config.MasteryOn = true
	t.Cleanup(func() { config.MasteryOn = false })
	for _, tool := range setup(t).Tools("test", nil) {
		raw, err := json.Marshal(tool.Schema)
		if err != nil {
			t.Fatal(err)
		}
		var root any
		if err := json.Unmarshal(raw, &root); err != nil {
			t.Fatal(err)
		}
		var walk func(any)
		walk = func(node any) {
			if list, ok := node.([]any); ok {
				for _, child := range list {
					walk(child)
				}
			}
			o, ok := node.(map[string]any)
			if !ok {
				return
			}
			if properties, ok := o["properties"].(map[string]any); ok && o["type"] == "object" {
				if required, _ := o["required"].([]any); len(required) != len(properties) || o["additionalProperties"] != false {
					t.Errorf("%s has a loose schema: %v", tool.Name, o)
				}
			}
			for _, child := range o {
				walk(child)
			}
		}
		walk(root)
	}
}

// The descriptions have to know every room, and the robot has to know the rules of the house.
func TestWhatItIsTold(t *testing.T) {
	t.Parallel()
	for _, r := range setup(t).home.Contents().Rooms {
		if roomLooks[r.Key] == "" {
			t.Errorf("nobody described the %s", r.Name)
		}
	}
	if !strings.Contains(System, "replaces") || strings.Contains(System, "—") {
		t.Error("the robot was told the wrong things")
	}
}
