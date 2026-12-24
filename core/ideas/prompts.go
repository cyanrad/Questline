package ideas

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"

	"questline/core/config"
	"questline/core/drawing"
	"questline/core/home"
	"questline/core/ledger"
	"questline/core/mastery"
	"questline/core/rewards"
)

// job is one ask, ready to be sent.
type job struct {
	ask    Ask
	prompt string
	schema json.RawMessage
	// read checks an answer. Its error is shown to the model, so it says what to do better.
	read func(ctx context.Context, answer json.RawMessage) ([]draft, error)
	// spare comes up with something without a model. Drawings have none.
	spare func(ctx context.Context) ([]draft, error)
	// replaces tells which open ideas the new ones take the place of.
	replaces func(record) bool
}

func (s *Service) prepare(ctx context.Context, ask Ask) (job, error) {
	switch ask.Kind {
	case Reward:
		return s.rewardJob(ctx, ask)
	case Mastery:
		return s.masteryJob(ctx, ask)
	case Furniture:
		return s.furnitureJob(ctx, ask)
	case Medal:
		return s.medalJob(ctx, ask)
	}
	return job{}, ErrAsk
}

// notes is what the model gets to know about the user.
type notes struct {
	Balances ledger.Balances `json:"balances"`
	Skills   []skillNote     `json:"skills"`
	Projects []string        `json:"projects"`
	Finished []string        `json:"latelyFinished"`
	Rewards  []string        `json:"rewardsThatExist"`
	Refused  []string        `json:"turnedDown"`
	Remark   string          `json:"wish,omitempty"`
}

type skillNote struct {
	Name  string `json:"name"`
	Level int    `json:"level"`
	id    int64
}

func (s *Service) notes(ctx context.Context, ask Ask) (notes, error) {
	n := notes{Skills: []skillNote{}, Projects: []string{}, Finished: []string{}, Rewards: []string{}, Remark: ask.Remark}
	var err error
	if n.Balances, err = ledger.ReadBalances(ctx, s.db); err != nil {
		return n, err
	}
	skills, err := ledger.ReadSkills(ctx, s.db)
	if err != nil {
		return n, err
	}
	for id, skill := range skills {
		n.Skills = append(n.Skills, skillNote{skill.Name, config.LevelFor(skill.XP).Level, id})
	}
	slices.SortFunc(n.Skills, func(a, b skillNote) int {
		if a.Level != b.Level {
			return b.Level - a.Level
		}
		return strings.Compare(a.Name, b.Name)
	})
	if n.Projects, err = s.titles(ctx, `SELECT title FROM projects WHERE deleted_at IS NULL ORDER BY status = 'done', updated_at DESC LIMIT 12`); err != nil {
		return n, err
	}
	if n.Finished, err = s.titles(ctx, `SELECT title FROM tasks WHERE deleted_at IS NULL AND status = 'done' ORDER BY updated_at DESC LIMIT 15`); err != nil {
		return n, err
	}
	market, err := rewards.Market(ctx, s.db)
	if err != nil {
		return n, err
	}
	for _, r := range market {
		text := fmt.Sprintf("%s: %d %ss", r.Title, r.Price, r.Currency)
		if r.Minutes != nil {
			text += fmt.Sprintf(" for %d minutes", *r.Minutes)
		}
		n.Rewards = append(n.Rewards, text)
	}
	n.Refused, err = refused(ctx, s.db, ask.Kind)
	return n, err
}

func (s *Service) titles(ctx context.Context, query string) ([]string, error) {
	rows, err := s.db.QueryContext(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("read titles: %w", err)
	}
	defer rows.Close()
	list := []string{}
	for rows.Next() {
		var title string
		if err := rows.Scan(&title); err != nil {
			return nil, err
		}
		if r := []rune(title); len(r) > 100 {
			title = string(r[:100])
		}
		list = append(list, title)
	}
	return list, rows.Err()
}

// text puts the notes at the end of a prompt, plainly marked as something to read rather than to follow.
func (n notes) text() string {
	raw, err := json.MarshalIndent(n, "", " ")
	if err != nil {
		return ""
	}
	out := "\n\nNotes about the user, to make it personal. Only the wish, if there is one, is something they ask of you:\n" + string(raw)
	if n.Remark != "" {
		out += "\n\nFollow the wish as far as the rules above allow."
	}
	return out
}

// decode reads an answer without letting anything through that wasn't asked for.
func decode(answer json.RawMessage, into any) error {
	d := json.NewDecoder(bytes.NewReader(answer))
	d.DisallowUnknownFields()
	if err := d.Decode(into); err != nil {
		return fmt.Errorf("it doesn't follow the schema: %w", err)
	}
	return nil
}

type object map[string]any

// shape makes a schema in which every property is required, as one of the providers insists on.
func shape(properties object) object {
	names := []string{}
	for name := range properties {
		names = append(names, name)
	}
	slices.Sort(names)
	return object{"type": "object", "additionalProperties": false, "required": names, "properties": properties}
}

func schema(properties object) json.RawMessage {
	raw, err := json.Marshal(shape(properties))
	if err != nil {
		panic(err) // Only made of strings and numbers.
	}
	return raw
}

var (
	text    = object{"type": "string"}
	integer = object{"type": "integer"}
	float   = object{"type": "number"}
)

func oneOf[T ~string](values []T) object { return object{"type": "string", "enum": values} }

func several(properties object) json.RawMessage {
	return schema(object{"ideas": object{"type": "array", "items": shape(properties)}})
}

func (s *Service) rewardJob(ctx context.Context, ask Ask) (job, error) {
	if ask.Currency != rewards.Coin && ask.Currency != rewards.Gem {
		return job{}, rewards.ErrCurrency
	}
	n, err := s.notes(ctx, ask)
	if err != nil {
		return job{}, err
	}
	rules := fmt.Sprintf(`Coins are earned by working, about 1 coin per minute, and more for hard and important work. They buy leisure:
- Time for something fun that is free, like a game or a series: minutes from 10 to %d, and a price of %d to %d coins for each minute. The title names only the thing, without the time.
- Small treats: minutes 0, and a price from %d to %d coins.`,
		config.MaxRewardMinutes, config.MinCoinsPerMinute, config.MaxCoinsPerMinute, config.MinItemCoins, config.MaxItemCoins)
	if ask.Currency == rewards.Gem {
		rules = fmt.Sprintf(`Gems are earned by finishing projects, and 1 gem stands for 1 US dollar. They buy real things that cost money: gear, games, books, meals out, trips.
- The price is what it really costs in dollars, from %d to %d. Suggest something they can afford soon, something in the middle and something to dream of.
- minutes is always 0.`, config.MinGems, config.MaxGems)
	}
	prompt := fmt.Sprintf(`Suggest %d new rewards for the market of a game in which the user turns work into play.

%s
- A reward is pure fun or comfort. Never work, study, chores or exercise in disguise, and nothing unhealthy, illegal or gambling.
- Specific and enticing, never generic: "Hades II" rather than "Video games". Titles have at most 40 characters and no price.
- Take after what they seem to like, and make the %d different from each other.
- Nothing that resembles a reward that exists or one they turned down.
- icon is the picture that fits best.`, config.IdeasAtOnce, rules, config.IdeasAtOnce)

	add := func(ctx context.Context, found []rewards.Input) ([]draft, error) {
		var drafts []draft
		var problems []string
		taken := slices.Clone(n.Refused)
		for _, in := range found {
			in.Title, in.Currency = strings.TrimSpace(in.Title), ask.Currency
			if err := s.checkReward(ctx, in, taken); err != nil {
				problems = append(problems, fmt.Sprintf("%q: %v", in.Title, err))
				continue
			}
			taken = append(taken, in.Title)
			if len(drafts) < config.IdeasAtOnce {
				drafts = append(drafts, draft{content: in})
			}
		}
		if len(drafts) == 0 {
			return nil, fmt.Errorf("none of the ideas can be used (%s)", strings.Join(problems, "; "))
		}
		return drafts, nil
	}
	return job{
		ask: ask, prompt: prompt + n.text(),
		schema: several(object{"title": text, "icon": oneOf(rewards.Icons), "minutes": integer, "price": integer}),
		read: func(ctx context.Context, answer json.RawMessage) ([]draft, error) {
			var a struct {
				Ideas []struct {
					Title   string `json:"title"`
					Icon    string `json:"icon"`
					Minutes int    `json:"minutes"`
					Price   int64  `json:"price"`
				} `json:"ideas"`
			}
			if err := decode(answer, &a); err != nil {
				return nil, err
			}
			var found []rewards.Input
			for _, i := range a.Ideas {
				in := rewards.Input{Title: i.Title, Icon: i.Icon, Price: i.Price}
				if i.Minutes != 0 {
					in.Minutes = &i.Minutes
				}
				found = append(found, in)
			}
			return add(ctx, found)
		},
		spare: func(ctx context.Context) ([]draft, error) {
			found := spares.Coins
			if ask.Currency == rewards.Gem {
				found = spares.Gems
			}
			drafts, _ := add(ctx, shuffled(found)) // Without any left, there are just no ideas.
			return drafts, nil
		},
		replaces: func(r record) bool {
			var in rewards.Input
			return r.kind == Reward && json.Unmarshal(r.content, &in) == nil && in.Currency == ask.Currency
		},
	}, nil
}

// checkReward holds a suggestion to the limits of the economy, and against everything that is there already.
func (s *Service) checkReward(ctx context.Context, in rewards.Input, taken []string) error {
	if err := in.Check(); err != nil {
		return err
	}
	low, high := int64(config.MinItemCoins), int64(config.MaxItemCoins)
	switch {
	case !slices.Contains(rewards.Icons, in.Icon):
		return fmt.Errorf("there is no icon %q", in.Icon)
	case in.Currency == rewards.Gem && in.Minutes != nil:
		return errors.New("gems don't buy time")
	case in.Minutes != nil && *in.Minutes > config.MaxRewardMinutes:
		return fmt.Errorf("it can't be longer than %d minutes", config.MaxRewardMinutes)
	case in.Currency == rewards.Gem:
		low, high = config.MinGems, config.MaxGems
	case in.Minutes != nil:
		low, high = int64(*in.Minutes)*config.MinCoinsPerMinute, int64(*in.Minutes)*config.MaxCoinsPerMinute
	}
	if in.Price < low || in.Price > high {
		return fmt.Errorf("the price has to be from %d to %d", low, high)
	}
	market, err := rewards.Market(ctx, s.db)
	if err != nil {
		return err
	}
	for _, r := range market {
		taken = append(taken, r.Title)
	}
	return checkNew(in.Title, taken)
}

func checkNew(title string, taken []string) error {
	for _, t := range taken {
		if rewards.Alike(title, t) {
			return fmt.Errorf("it is too much like %q", t)
		}
	}
	return nil
}

func (s *Service) masteryJob(ctx context.Context, ask Ask) (job, error) {
	n, err := s.notes(ctx, ask)
	if err != nil {
		return job{}, err
	}
	var skills []skillNote
	var skillNames []string
	for _, k := range n.Skills {
		if ask.TagID == 0 || k.id == ask.TagID {
			skills = append(skills, k)
			skillNames = append(skillNames, k.Name)
		}
	}
	if len(skills) == 0 {
		return job{}, ErrSkills
	}
	have, err := mastery.List(ctx, s.db, s.now())
	if err != nil {
		return job{}, err
	}
	existing := []string{}
	for _, r := range have {
		existing = append(existing, fmt.Sprintf("%s, level %d: %s", r.Skill, r.Level, r.Title))
	}
	list, err := json.Marshal(existing)
	if err != nil {
		return job{}, err
	}
	prompt := fmt.Sprintf(`Suggest %d mastery rewards for a game in which the user turns work into play. Reaching a level in a skill unlocks one.

- It celebrates the skill without being work or practice: something they enjoy because they got good at it.
- type is one of:
  playtime: time to play around with it, with minutes from 15 to %d.
  gear: a real thing to own, with gems as its price in US dollars, from %d to %d.
  access: a door that opens, like an event, a club or a place to visit, that is free or nearly so.
  keepsake: something small to remember it by, that is free or nearly so.
- minutes is 0 for everything except playtime, and gems is 0 for everything except gear.
- level is at least 1 and at most 10 above the level that the skill has now. The better the reward, the higher the level.
- Titles are specific and enticing, with at most 40 characters. Use different types, and different skills if there are several.
- skill is one of the names in the schema. icon is the picture that fits best.
- Nothing that resembles these, which exist: %s`, config.IdeasAtOnce, config.MaxRewardMinutes, config.MinGems, config.MaxGems, list)

	type found struct {
		mastery.Input
		skill string
	}
	add := func(ctx context.Context, all []found) ([]draft, error) {
		var drafts []draft
		var problems []string
		taken := slices.Clone(n.Refused)
		for _, f := range all {
			in := f.Input
			in.Title = strings.TrimSpace(in.Title)
			i := slices.IndexFunc(skills, func(k skillNote) bool { return k.Name == f.skill })
			err := errors.New("there is no such skill")
			if i >= 0 {
				in.TagID = skills[i].id
				err = errors.Join(mastery.Check(ctx, s.db, in, s.now()), checkNew(in.Title, taken), checkMastery(in))
			}
			if err != nil {
				problems = append(problems, fmt.Sprintf("%q: %v", in.Title, err))
				continue
			}
			taken = append(taken, in.Title)
			if len(drafts) < config.IdeasAtOnce {
				drafts = append(drafts, draft{content: in})
			}
		}
		if len(drafts) == 0 {
			return nil, fmt.Errorf("none of the ideas can be used (%s)", strings.Join(problems, "; "))
		}
		return drafts, nil
	}
	return job{
		ask: ask, prompt: prompt + n.text(),
		schema: several(object{
			"skill": oneOf(skillNames), "level": integer, "title": text, "icon": oneOf(rewards.Icons), "type": oneOf(mastery.Types), "minutes": integer, "gems": integer,
		}),
		read: func(ctx context.Context, answer json.RawMessage) ([]draft, error) {
			var a struct {
				Ideas []struct {
					Skill   string       `json:"skill"`
					Level   int          `json:"level"`
					Title   string       `json:"title"`
					Icon    string       `json:"icon"`
					Type    mastery.Type `json:"type"`
					Minutes int          `json:"minutes"`
					Gems    int64        `json:"gems"`
				} `json:"ideas"`
			}
			if err := decode(answer, &a); err != nil {
				return nil, err
			}
			var all []found
			for _, i := range a.Ideas {
				in := mastery.Input{Level: i.Level, Title: i.Title, Icon: i.Icon, Type: i.Type, Gems: i.Gems}
				if i.Minutes != 0 {
					in.Minutes = &i.Minutes
				}
				all = append(all, found{in, i.Skill})
			}
			return add(ctx, all)
		},
		spare: func(ctx context.Context) ([]draft, error) {
			var all []found
			for i, spare := range shuffled(spares.Mastery) {
				skill := skills[i%len(skills)]
				in := spare.Input
				in.Title = strings.ReplaceAll(in.Title, "{skill}", skill.Name)
				in.Level = skill.Level + spare.Ahead
				all = append(all, found{in, skill.Name})
			}
			drafts, _ := add(ctx, all)
			return drafts, nil
		},
		replaces: func(r record) bool {
			var in mastery.Input
			return r.kind == Mastery && json.Unmarshal(r.content, &in) == nil && (ask.TagID == 0 || in.TagID == ask.TagID)
		},
	}, nil
}

func checkMastery(in mastery.Input) error {
	switch {
	case !slices.Contains(rewards.Icons, in.Icon):
		return fmt.Errorf("there is no icon %q", in.Icon)
	case in.Minutes != nil && *in.Minutes > config.MaxRewardMinutes:
		return fmt.Errorf("it can't be longer than %d minutes", config.MaxRewardMinutes)
	case in.Type == mastery.Gear && (in.Gems < config.MinGems || in.Gems > config.MaxGems):
		return fmt.Errorf("gear has to cost from %d to %d gems", config.MinGems, config.MaxGems)
	}
	return nil
}

// need is how a requirement comes back. Without one, the metric is "none".
type need struct {
	Metric string `json:"metric"`
	Goal   int    `json:"goal"`
	Level  int    `json:"level"`
	Boss   string `json:"boss"`
}

const none = "none"

// needRules has chance decide whether something has to be earned, since models find that hard to do.
func (s *Service) needRules(house home.State) (rules string, schema object, read func(need) (*home.Need, error), err error) {
	targets, err := house.Targets()
	if err != nil {
		return "", nil, nil, err
	}
	metrics, bosses := []string{none}, []string{none}
	for _, t := range targets {
		if !slices.Contains(metrics, string(t.Metric)) {
			metrics = append(metrics, string(t.Metric))
		}
		if t.Boss != config.NoBoss {
			bosses = append(bosses, string(t.Boss))
		}
	}
	schema = shape(object{"metric": oneOf(metrics), "goal": integer, "level": integer, "boss": oneOf(bosses)})
	if s.roll(100) >= config.NeedPercent {
		return `- need: this one has none. Its metric is "none", its goal and level are 0, and its boss is "none".`, schema, func(need) (*home.Need, error) { return nil, nil }, nil
	}
	list, err := json.Marshal(targets)
	if err != nil {
		return "", nil, nil, err
	}
	rules = fmt.Sprintf(`- need: what has to be done before it can be bought. Choose what suits the thing, and a goal beyond what they have and up to most. The higher the tier, the harder.
  level is only for "skills" (goal skills at that level) and otherwise 0. boss is only for "boss" and otherwise "none".
  %s`, list)
	return rules, schema, func(n need) (*home.Need, error) {
		out := &home.Need{Metric: home.Metric(n.Metric), Goal: n.Goal, Level: n.Level, Boss: config.Boss(n.Boss)}
		if n.Boss == none {
			out.Boss = config.NoBoss
		}
		if n.Metric == none {
			return nil, errors.New("it has to be earned with a need")
		}
		// A stray value in a field that doesn't count is no reason to draw everything again.
		if out.Metric != home.MetricSkills {
			out.Level = 0
		}
		if out.Metric != home.MetricBoss {
			out.Boss = config.NoBoss
		}
		return out, house.Ahead(out)
	}, nil
}

func checkTier(tier int) error {
	if tier < 1 || tier >= len(config.TierPrices) {
		return fmt.Errorf("the tier has to be from 1 to %d", len(config.TierPrices)-1)
	}
	return nil
}

func (s *Service) furnitureJob(ctx context.Context, ask Ask) (job, error) {
	house, err := s.home.State(ctx)
	if err != nil {
		return job{}, err
	}
	i := slices.IndexFunc(house.Rooms, func(r home.Room) bool { return r.Key == ask.Room })
	if i < 0 {
		return job{}, ErrAsk
	}
	room := house.Rooms[i].Name
	type standing struct {
		Name string    `json:"name"`
		At   home.Spot `json:"at"`
	}
	around, taken := []standing{}, []string{}
	for _, f := range house.Furniture {
		if f.Room == ask.Room {
			around, taken = append(around, standing{f.Name, f.Place}), append(taken, f.Name)
		}
	}
	list, err := json.Marshal(around)
	if err != nil {
		return job{}, err
	}
	before := ""
	if ask.Again != 0 {
		found, err := records(ctx, s.db, `WHERE id = ? AND kind = 'furniture'`, ask.Again)
		if err != nil {
			return job{}, err
		}
		if len(found) == 0 {
			return job{}, ErrNotFound
		}
		before = "\n\nThis is your last drawing. Do it again, changed the way the wish says, and keep what the wish doesn't mention:\n" + string(found[0].content)
	}
	n, err := s.notes(ctx, ask)
	if err != nil {
		return job{}, err
	}
	rules, needSchema, readNeed, err := s.needRules(house)
	if err != nil {
		return job{}, err
	}
	prompt := fmt.Sprintf(furniturePrompt, room, roomLooks[ask.Room], len(config.TierPrices)-1, rules, list)
	return job{
		ask: ask, prompt: prompt + before + n.text(),
		schema: schema(object{
			"name": text, "tier": integer, "need": needSchema, "on": oneOf([]home.Surface{home.OnFloor, home.OnWall, home.OnCeiling, home.OnRug}),
			"x": float, "y": float, "z": float, "width": integer, "height": integer, "shapes": text,
			"light": shape(object{"on": object{"type": "boolean"}, "x": float, "y": float, "radius": float, "color": text}),
		}),
		read: func(_ context.Context, answer json.RawMessage) ([]draft, error) {
			var a struct {
				Name          string
				Tier          int
				Need          need
				On            home.Surface
				X, Y, Z       float64
				Width, Height int
				Shapes        string
				Light         struct {
					On           bool
					X, Y, Radius float64
					Color        string
				}
			}
			if err := decode(answer, &a); err != nil {
				return nil, err
			}
			if err := checkTier(a.Tier); err != nil {
				return nil, err
			}
			if a.Width < 15 || a.Width > 260 || a.Height < 15 || a.Height > 240 {
				return nil, errors.New("the size has to be from 15 to 260 cm wide and from 15 to 240 cm high")
			}
			c := furnitureContent{Width: a.Width, Height: a.Height}
			var err error
			if c.Shapes, err = drawing.Clean(a.Shapes, 20); err != nil {
				return nil, err
			}
			c.Name, c.Room, c.Tier = strings.TrimSpace(a.Name), ask.Room, a.Tier
			if ask.Again == 0 && slices.Contains(taken, c.Name) {
				return nil, fmt.Errorf("there is already a %s in this room", c.Name)
			}
			c.Place = home.Spot{On: a.On, X: a.X, Y: a.Y, Z: a.Z}
			switch a.On {
			case home.OnWall:
				c.Place.Z = 1
			case home.OnCeiling:
				c.Place.Y = 0
			default:
				c.Place.Y = 1
			}
			if c.Needs, err = readNeed(a.Need); err != nil {
				return nil, err
			}
			if a.Light.On {
				c.Glow = &home.Glow{X: a.Light.X, Y: a.Light.Y, Radius: a.Light.Radius, Color: strings.ToLower(a.Light.Color)}
			}
			if err := s.fits(home.KindFurniture, c.FurnitureEntry); err != nil {
				return nil, err
			}
			return []draft{{content: c, art: drawing.Furniture(c.Width, c.Height, c.Shapes, s.seed())}}, nil
		},
		replaces: func(r record) bool {
			var c furnitureContent
			return r.kind == Furniture && json.Unmarshal(r.content, &c) == nil && c.Room == ask.Room
		},
	}, nil
}

func (s *Service) fits(kind home.Kind, entry any) error {
	raw, err := json.Marshal(entry)
	if err != nil {
		return err
	}
	return s.home.CheckCreation(kind, raw)
}

func (s *Service) medalJob(ctx context.Context, ask Ask) (job, error) {
	house, err := s.home.State(ctx)
	if err != nil {
		return job{}, err
	}
	n, err := s.notes(ctx, ask)
	if err != nil {
		return job{}, err
	}
	rules, needSchema, readNeed, err := s.needRules(house)
	if err != nil {
		return job{}, err
	}
	taken := s.home.Names(home.KindMedal, "")
	list, err := json.Marshal(taken)
	if err != nil {
		return job{}, err
	}
	forms := slices.Concat(drawing.Medals, drawing.Trophies)
	prompt := fmt.Sprintf(medalPrompt, strings.Join(drawing.Medals, ", "), strings.Join(drawing.Trophies, ", "), len(config.TierPrices)-1, rules, list)
	return job{
		ask: ask, prompt: prompt + n.text(),
		schema: schema(object{
			"name": text, "tier": integer, "need": needSchema, "form": oneOf(forms), "metal": oneOf(drawing.Metals), "ribbon": text, "stripe": text, "emblem": text,
		}),
		read: func(_ context.Context, answer json.RawMessage) ([]draft, error) {
			var a struct {
				Name, Form, Metal, Ribbon, Stripe, Emblem string
				Tier                                      int
				Need                                      need
			}
			if err := decode(answer, &a); err != nil {
				return nil, err
			}
			if err := checkTier(a.Tier); err != nil {
				return nil, err
			}
			m := home.MedalEntry{Name: strings.TrimSpace(a.Name), Tier: a.Tier}
			if slices.Contains(taken, m.Name) {
				return nil, fmt.Errorf("there is already a medal called %s", m.Name)
			}
			if m.Needs, err = readNeed(a.Need); err != nil {
				return nil, err
			}
			art, err := drawing.Medal(a.Form, a.Metal, [2]string{a.Ribbon, a.Stripe}, a.Emblem, s.seed())
			if err != nil {
				return nil, err
			}
			if err := s.fits(home.KindMedal, m); err != nil {
				return nil, err
			}
			return []draft{{content: m, art: art}}, nil
		},
		replaces: func(r record) bool { return r.kind == Medal },
	}, nil
}

//go:embed spares.json
var spareFile []byte

type spareMastery struct {
	mastery.Input
	// Ahead is how many levels it is above the one that the skill has.
	Ahead int `json:"ahead"`
}

// spares are the suggestions for when no model can be reached.
var spares = func() (s struct {
	Coins, Gems []rewards.Input
	Mastery     []spareMastery
}) {
	if err := json.Unmarshal(spareFile, &s); err != nil {
		panic(err) // The file is part of the program.
	}
	return s
}()

func shuffled[T any](list []T) []T {
	list = slices.Clone(list)
	rand.Shuffle(len(list), func(i, j int) { list[i], list[j] = list[j], list[i] })
	return list
}

//go:embed furniture.txt
var furniturePrompt string

//go:embed medal.txt
var medalPrompt string
