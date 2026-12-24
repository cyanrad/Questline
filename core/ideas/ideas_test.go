package ideas

import (
	"context"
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

// model answers with what a test prepared, one after the other.
type model struct {
	answers []string
	err     error
	hang    bool
	prompts []string
	schemas []string
}

func (m *model) Ask(ctx context.Context, prompt string, schema json.RawMessage) (json.RawMessage, agent.Provider, error) {
	m.prompts, m.schemas = append(m.prompts, prompt), append(m.schemas, string(schema))
	if m.hang {
		<-ctx.Done()
		return nil, agent.Claude, ctx.Err()
	}
	if m.err != nil {
		return nil, agent.Claude, m.err
	}
	answer := m.answers[0]
	m.answers = m.answers[1:]
	return json.RawMessage(answer), agent.Claude, nil
}

type fixture struct {
	*testing.T
	*Service
	model   *model
	home    *home.Service
	rewards *rewards.Service
	skill   int64
	done    chan State
}

func setup(t *testing.T) *fixture {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	quiet := func(string, any) {}
	house, err := home.New(t.Context(), db, quiet)
	if err != nil {
		t.Fatal(err)
	}
	f := &fixture{T: t, model: &model{}, home: house, rewards: rewards.New(db, quiet), done: make(chan State, 9)}
	f.Service = New(db, house, f.model, func(name string, data any) {
		if name == event.Ideas {
			f.done <- data.(State)
		}
	})
	t.Cleanup(func() { f.Close(); db.Close() })
	f.roll = func(int) int { return 0 } // Everything has to be earned.
	skill, err := tags.New(db, quiet).Create(t.Context(), "Chess", nil, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	f.skill = skill.ID
	return f
}

// ask waits for what comes of it.
func (f *fixture) ask(ask Ask, answers ...string) State {
	f.Helper()
	f.model.answers = answers
	state, err := f.Ask(f.Context(), ask)
	if err != nil {
		f.Fatal(err)
	}
	if state.Busy == nil {
		// The goroutine may already be through, but then its event is on the way.
		f.Log("it was quick")
	}
	return <-f.done
}

func reward(title string, minutes int, price int64) string {
	return fmt.Sprintf(`{"title":%q,"icon":"gamepad","minutes":%d,"price":%d}`, title, minutes, price)
}

func list(ideas ...string) string { return `{"ideas":[` + strings.Join(ideas, ",") + `]}` }

func titles(s State) (names []string) {
	for _, i := range s.Ideas {
		switch i.Kind {
		case Reward:
			names = append(names, i.Reward.Title)
		case Mastery:
			names = append(names, i.Mastery.Title)
		case Furniture:
			names = append(names, i.Furniture.Name)
		case Medal:
			names = append(names, i.Medal.Name)
		}
	}
	return names
}

func TestRewards(t *testing.T) {
	f := setup(t)
	if _, err := f.rewards.Create(t.Context(), rewards.Input{Title: "Minecraft", Icon: "mining", Currency: rewards.Coin, Price: 50}, false); err != nil {
		t.Fatal(err)
	}
	state := f.ask(Ask{Kind: Reward, Currency: rewards.Coin, Remark: "something with cats"}, list(
		reward("Mine-craft", 30, 60), // Exists.
		reward("Stray", 60, 9999),    // Far too expensive.
		reward("Cat Cafe", 0, 150),
		reward("Hades II", 60, 120),
	))
	if got := titles(state); !slices.Equal(got, []string{"Cat Cafe", "Hades II"}) || state.Busy != nil || state.Trouble != "" {
		t.Fatalf("got %v, %+v", got, state)
	}
	if p := f.model.prompts[0]; !strings.Contains(p, "something with cats") || !strings.Contains(p, "Minecraft: 50 coins") || !strings.Contains(p, "Chess") {
		t.Errorf("the prompt leaves something out: %s", p)
	}

	// Nothing is on the market before it is approved.
	if market, _ := f.rewards.List(t.Context()); len(market) != 1 {
		t.Fatalf("on the market: %+v", market)
	}
	after, err := f.Approve(t.Context(), state.Ideas[1].ID)
	if err != nil {
		t.Fatal(err)
	}
	market, _ := f.rewards.List(t.Context())
	if len(after.Ideas) != 1 || len(market) != 2 || market[1].Title != "Hades II" || *market[1].Minutes != 60 || market[1].Currency != rewards.Coin {
		t.Fatalf("after approving: %+v, %+v", after, market)
	}
	if err := f.rewards.Delete(t.Context(), market[1].ID); err == nil {
		t.Error("an approved reward isn't locked")
	}
	if _, err := f.Approve(t.Context(), state.Ideas[1].ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("approved twice: %v", err)
	}

	// What was turned down doesn't come back, and new ideas take the place of old ones.
	if _, err := f.Dismiss(t.Context(), state.Ideas[0].ID); err != nil {
		t.Fatal(err)
	}
	state = f.ask(Ask{Kind: Reward, Currency: rewards.Coin}, list(reward("Cat Café", 0, 150), reward("Cat Cafe", 0, 150), reward("Pizza", 0, 200)))
	state = f.ask(Ask{Kind: Reward, Currency: rewards.Gem}, list(reward("Telescope", 0, 200)))
	state = f.ask(Ask{Kind: Reward, Currency: rewards.Coin}, list(reward("Sushi", 0, 300)))
	if got := titles(state); !slices.Equal(got, []string{"Telescope", "Sushi"}) {
		t.Errorf("open ideas: %v", got)
	}
}

// An idea that was fine when it was made may clash with what the user added since.
func TestApproveFollowsTheRules(t *testing.T) {
	f := setup(t)
	state := f.ask(Ask{Kind: Reward, Currency: rewards.Coin}, list(reward("Hades II", 60, 120)))
	if _, err := f.rewards.Create(t.Context(), rewards.Input{Title: "Hades 2", Icon: "gamepad", Currency: rewards.Coin, Price: 5}, false); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Approve(t.Context(), state.Ideas[0].ID); err == nil {
		t.Error("approved a duplicate")
	}
	if state, _ := f.State(t.Context()); len(state.Ideas) != 1 {
		t.Error("the idea is gone although it wasn't approved")
	}
}

func TestSecondTry(t *testing.T) {
	f := setup(t)
	state := f.ask(Ask{Kind: Reward, Currency: rewards.Coin}, `{"ideas":[],"balance":1000}`, list(reward("Hades II", 60, 120)))
	if len(state.Ideas) != 1 || state.Ideas[0].Source != "claude" || !strings.Contains(f.model.prompts[1], "refused") {
		t.Errorf("got %+v", state)
	}
}

func TestWithoutAModel(t *testing.T) {
	f := setup(t)
	f.model.err = errors.New("Claude: Not logged in")
	for _, ask := range []Ask{{Kind: Reward, Currency: rewards.Coin}, {Kind: Reward, Currency: rewards.Gem}, {Kind: Mastery}} {
		state := f.ask(ask)
		var got []Idea
		for _, i := range state.Ideas {
			if i.Kind == ask.Kind && (i.Reward == nil || i.Reward.Currency == ask.Currency) {
				got = append(got, i)
			}
		}
		if len(got) != config.IdeasAtOnce || got[0].Source != BuiltIn || state.Trouble == "" || state.TroubleKind != ask.Kind {
			t.Errorf("%+v: got %+v, trouble %q", ask, got, state.Trouble)
		}
		for _, i := range got {
			if _, err := f.Approve(t.Context(), i.ID); err != nil {
				t.Errorf("%+v: %v", i, err)
			}
		}
	}
	state := f.ask(Ask{Kind: Medal})
	if len(state.Ideas) != 0 || state.Trouble != "Claude: Not logged in" {
		t.Errorf("got %+v", state)
	}
}

// Every built-in suggestion has to keep the limits.
func TestSpares(t *testing.T) {
	f := setup(t)
	for currency, found := range map[rewards.Currency][]rewards.Input{rewards.Coin: spares.Coins, rewards.Gem: spares.Gems} {
		if len(found) < 10 {
			t.Errorf("only %d for %ss", len(found), currency)
		}
		var taken []string
		for _, in := range found {
			in.Currency = currency
			if err := f.checkReward(t.Context(), in, taken); err != nil {
				t.Errorf("%s: %v", in.Title, err)
			}
			taken = append(taken, in.Title)
		}
	}
	for _, spare := range spares.Mastery {
		in := spare.Input
		in.TagID, in.Level, in.Title = f.skill, spare.Ahead, strings.ReplaceAll(in.Title, "{skill}", "Chess")
		if err := errors.Join(mastery.Check(t.Context(), f.db, in, f.now()), checkMastery(in)); err != nil {
			t.Errorf("%s: %v", in.Title, err)
		}
	}
}

func TestMastery(t *testing.T) {
	f := setup(t)
	idea := func(title string, level int, kind string, minutes, gems int) string {
		return fmt.Sprintf(`{"skill":"Chess","level":%d,"title":%q,"icon":"chess-knight","type":%q,"minutes":%d,"gems":%d}`, level, title, kind, minutes, gems)
	}
	state := f.ask(Ask{Kind: Mastery}, list(
		idea("Blitz Marathon", 2, "playtime", 60, 0), idea("Free Board", 2, "gear", 0, 0), idea("Walnut Board", 5, "gear", 0, 90), idea("Someday", 50, "access", 0, 0),
	))
	if got := titles(state); !slices.Equal(got, []string{"Blitz Marathon", "Walnut Board"}) {
		t.Fatalf("got %v, trouble %q", got, state.Trouble)
	}
	board := state.Ideas[1].Mastery
	if board.Skill != "Chess" || board.Pearls != config.MasteryPrice(5) || board.Gems != 90 {
		t.Errorf("got %+v", board)
	}
	if _, err := f.Approve(t.Context(), state.Ideas[1].ID); err != nil {
		t.Fatal(err)
	}
	have, err := mastery.List(t.Context(), f.db, f.now())
	if err != nil || len(have) != 1 || have[0].Title != "Walnut Board" || have[0].Unlocked {
		t.Errorf("have %+v, %v", have, err)
	}
}

func shapes(n int) string {
	return strings.Repeat(`<rect x='1' y='1' width='20' height='20' fill='#c0583a'/>`, n)
}

func chair(name string, tier int, need, drawing string) string {
	return fmt.Sprintf(`{"name":%q,"tier":%d,"need":%s,"on":"floor","x":0.2,"y":0.3,"z":0.8,"width":60,"height":90,"shapes":%q,"light":{"on":true,"x":0.5,"y":0.1,"radius":60,"color":"#FFCF7A"}}`, name, tier, need, drawing)
}

const tenTasks = `{"metric":"tasks","goal":10,"level":3,"boss":"none"}`

func TestFurniture(t *testing.T) {
	f := setup(t)
	ask := Ask{Kind: Furniture, Room: "studio"}
	state := f.ask(ask, chair("Chess Chair", 2, tenTasks, shapes(5)), chair("Chess Chair", 2, tenTasks, shapes(30)))
	if len(state.Ideas) != 1 {
		t.Fatalf("got %+v", state)
	}
	idea := state.Ideas[0]
	c := idea.Furniture
	if c.Name != "Chess Chair" || c.Price != config.TierPrices[2] || c.Needs == nil || c.Needs.Goal != 10 || c.Needs.Text != "Finish 10 tasks" || c.Place.Y != 1 || c.Glow == nil {
		t.Fatalf("got %+v", c)
	}
	art, err := f.Art(t.Context(), idea.ID)
	if err != nil || !strings.HasPrefix(art, "<svg") || !strings.Contains(art, "#c0583a") {
		t.Fatalf("drawn as %.80s, %v", art, err)
	}

	// Doing it over sends the drawing back along with what should change.
	f.model.prompts = nil
	state = f.ask(Ask{Kind: Furniture, Room: "studio", Remark: "make it teal", Again: idea.ID}, chair("Chess Chair", 2, tenTasks, shapes(31)))
	if len(state.Ideas) != 1 || state.Ideas[0].ID == idea.ID || !strings.Contains(f.model.prompts[0], "make it teal") || !strings.Contains(f.model.prompts[0], "your last drawing") {
		t.Fatalf("got %+v", state)
	}

	if _, err := f.Approve(t.Context(), state.Ideas[0].ID); err != nil {
		t.Fatal(err)
	}
	house, err := f.home.State(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	i := slices.IndexFunc(house.Furniture, func(p home.Furniture) bool { return p.Key == "my-chess-chair" })
	if i < 0 || house.Furniture[i].Owned || house.Furniture[i].Needs.Met {
		t.Fatal("the chair isn't for sale")
	}
	if picture, mime, ok := f.home.Art(house.Furniture[i].Art); !ok || mime != "image/svg+xml" || !strings.HasPrefix(string(picture), "<svg") {
		t.Error("the chair has no picture")
	}
	if _, err := f.home.Buy(t.Context(), home.KindFurniture, "my-chess-chair"); err == nil {
		t.Error("bought it without earning it")
	}
	// It is still there the next time.
	again, err := home.New(t.Context(), f.db, func(string, any) {})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(again.Names(home.KindFurniture, "studio"), "Chess Chair") {
		t.Error("the chair is gone after a restart")
	}
}

func TestBadFurniture(t *testing.T) {
	good := shapes(30)
	for name, answer := range map[string]string{
		"already done":  chair("A", 2, `{"metric":"skills","goal":1,"level":0,"boss":"none"}`, good),
		"too far":       chair("A", 2, `{"metric":"tasks","goal":10000000,"level":0,"boss":"none"}`, good),
		"free of needs": chair("A", 2, `{"metric":"none","goal":0,"level":0,"boss":"none"}`, good),
		"invented":      chair("A", 2, `{"metric":"steps","goal":5,"level":0,"boss":"none"}`, good),
		"free":          chair("A", 0, tenTasks, good),
		"priceless":     chair("A", 7, tenTasks, good),
		"nameless":      chair(" ", 2, tenTasks, good),
		"script":        chair("A", 2, tenTasks, good+`<script>alert(1)</script>`),
		"link":          chair("A", 2, tenTasks, good+`<image href='http://example.com/x.png'/>`),
		"taken":         chair("Rust Sofa", 2, tenTasks, good),
		"price":         strings.Replace(chair("A", 2, tenTasks, good), `{"name"`, `{"price":1,"name"`, 1),
	} {
		f := setup(t)
		if state := f.ask(Ask{Kind: Furniture, Room: "studio"}, answer, answer); len(state.Ideas) != 0 || state.Trouble == "" || state.TroubleKind != Furniture {
			t.Errorf("%s: got %+v", name, state)
		}
	}
	f := setup(t)
	if _, err := f.Ask(t.Context(), Ask{Kind: Furniture, Room: "dungeon"}); !errors.Is(err, ErrAsk) {
		t.Errorf("a room that doesn't exist: %v", err)
	}
}

func TestMedal(t *testing.T) {
	f := setup(t)
	medal := `{"name":"Grandmaster","tier":4,"need":{"metric":"boss","goal":3,"level":0,"boss":"brute"},"form":"star","metal":"gold","ribbon":"#3f7f7a","stripe":"#e9cf98","emblem":"M100 100L400 100L250 400Z"}`
	state := f.ask(Ask{Kind: Medal}, medal)
	if len(state.Ideas) != 1 || state.Ideas[0].Medal.Needs.Text != "Defeat 3 golems" {
		t.Fatalf("got %+v", state)
	}
	if _, err := f.Approve(t.Context(), state.Ideas[0].ID); err != nil {
		t.Fatal(err)
	}
	if _, _, ok := f.home.Art("medal-my-grandmaster"); !ok {
		t.Error("the medal has no picture")
	}

	// One in five needs nothing, whatever the model says.
	f.roll = func(n int) int { return n - 1 }
	state = f.ask(Ask{Kind: Medal}, strings.Replace(medal, "Grandmaster", "Free Spirit", 1))
	if len(state.Ideas) != 1 || state.Ideas[0].Medal.Needs != nil {
		t.Errorf("got %+v", state)
	}
}

func TestStop(t *testing.T) {
	f := setup(t)
	f.model.hang = true
	state, err := f.Ask(t.Context(), Ask{Kind: Medal})
	if err != nil || state.Busy == nil || state.Busy.Kind != Medal {
		t.Fatalf("got %+v, %v", state, err)
	}
	if _, err := f.Ask(t.Context(), Ask{Kind: Medal}); !errors.Is(err, ErrBusy) {
		t.Errorf("did two things at once: %v", err)
	}
	f.Stop()
	if state := <-f.done; state.Busy != nil || state.Trouble != "" {
		t.Errorf("after stopping: %+v", state)
	}
}

func TestIdeasChangeNothing(t *testing.T) {
	f := setup(t)
	before, _ := ledger.ReadBalances(t.Context(), f.db)
	f.ask(Ask{Kind: Medal}, `{"name":"A Medal","tier":4,"need":`+tenTasks+`,"form":"star","metal":"gold","ribbon":"#3f7f7a","stripe":"#e9cf98","emblem":"M100 100L400 100L250 400Z"}`)
	if after, _ := ledger.ReadBalances(t.Context(), f.db); after != before {
		t.Errorf("the balances went from %+v to %+v", before, after)
	}
	for _, sql := range []string{`UPDATE creations SET entry = '{}'`, `DELETE FROM creations`} {
		if _, err := f.db.Exec(`INSERT OR IGNORE INTO creations VALUES ('my-x', 'medal', '{}', '<svg/>', 0)`); err != nil {
			continue
		}
		if _, err := f.db.Exec(sql); err == nil {
			t.Errorf("raw SQL could run %s", sql)
		}
	}
}

// Both providers want every property of a schema listed as required.
func TestSchemas(t *testing.T) {
	f := setup(t)
	for _, ask := range []Ask{{Kind: Reward, Currency: rewards.Coin}, {Kind: Mastery}, {Kind: Furniture, Room: "studio"}, {Kind: Medal}} {
		j, err := f.prepare(t.Context(), ask)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(j.prompt, "%!") {
			t.Errorf("the prompt for a %s has a hole: %s", ask.Kind, j.prompt)
		}
		var root map[string]any
		if err := json.Unmarshal(j.schema, &root); err != nil {
			t.Fatal(err)
		}
		var walk func(any)
		walk = func(node any) {
			object, ok := node.(map[string]any)
			if !ok {
				return
			}
			if properties, ok := object["properties"].(map[string]any); ok {
				required, _ := object["required"].([]any)
				if len(required) != len(properties) || object["additionalProperties"] != false {
					t.Errorf("loose schema for a %s: %v", ask.Kind, object)
				}
			}
			for _, child := range object {
				walk(child)
			}
		}
		walk(root)
	}
}

// The descriptions have to know every room.
func TestRoomLooks(t *testing.T) {
	f := setup(t)
	house, err := f.home.State(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range house.Rooms {
		if roomLooks[r.Key] == "" {
			t.Errorf("nobody described the %s", r.Name)
		}
	}
}
