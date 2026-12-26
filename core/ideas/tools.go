package ideas

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"questline/core/agent"
	"questline/core/config"
	"questline/core/drawing"
	"questline/core/event"
	"questline/core/home"
	"questline/core/ledger"
	"questline/core/mastery"
	"questline/core/rewards"
)

// System tells the robot who it is.
//
//go:embed robot.txt
var System string

// Tools are all that the robot can do. What it has read is remembered for each conversation, and made is told about
// every idea that comes of it.
func (s *Service) Tools(conversation string, made func(ids []int64)) []agent.Tool {
	list := []agent.Tool{
		s.readSkill(conversation),
		{Name: "look_around", Description: "Tells you about the user, their house, what exists already, what they turned down, and what a need can ask for.", Schema: shape(object{}), Call: s.lookAround},
		tool(s, made, conversation, "furniture", "make_furniture", "Draws one new piece of furniture and shows it to the user as an idea.", object{
			"name": text, "room": note(text, "The key of the room that it is for, from look_around"), "tier": tier, "need": needShape(), "on": oneOf([]home.Surface{home.OnFloor, home.OnWall, home.OnCeiling, home.OnRug}),
			"x": share, "y": share, "z": share, "width": note(integer, "in cm, from 15 to 260"), "height": note(integer, "in cm, from 15 to 240"), "shapes": note(text, "The drawing"),
			"light": shape(object{"on": truth, "x": share, "y": share, "radius": number, "color": text}), "replaces": replaces,
		}, s.makeFurniture),
		tool(s, made, conversation, "room", "make_room", "Builds a new room of the house and shows it to the user as an idea.", object{
			"name": text, "look": note(text, "One sentence on colors, materials and mood, for whoever draws furniture for it later"),
			"wall": shape(object{
				"material": oneOf(drawing.WallMaterials), "color": text, "second": note(text, "The other stripe or tile, or the grout"), "trim": note(text, "Panels, skirting board and molding"), "panels": note(truth, "Wooden panels along the foot of the wall"),
				"motif": note(text, "A small drawing around 0,0 that is repeated over the wall, or empty"), "step": note(integer, "How far apart the motif is, from 14 to 200 cm"),
				"far": note(text, "Shapes on the far wall, 570 by 270, or empty"), "side": note(text, "Shapes on both side walls, 324 by 270, or empty"),
			}),
			"floor":   shape(object{"material": oneOf(drawing.FloorMaterials), "color": text, "second": text, "shapes": note(text, "Shapes on the floor from straight above, 570 by 324 with the far wall at the top, or empty")}),
			"ceiling": shape(object{"color": text, "beams": note(text, "Their color, or empty for none"), "shapes": note(text, "Shapes on the ceiling, 570 by 324, or empty")}),
			"window": shape(object{
				"shape": oneOf(drawing.WindowShapes), "x": share, "y": share, "width": integer, "height": integer, "frame": text, "curtain": note(text, "Its color, or empty for none"),
				"columns": note(integer, "Panes side by side, from 1"), "rows": note(integer, "Panes above each other, from 1"), "view": note(text, "What is outside, drawn on a field of the window's size with the sky left empty, or empty"),
			}),
			"replaces": replaces,
		}, s.makeRoom),
		tool(s, made, conversation, "medal", "make_medal", "Strikes a new medal or trophy and shows it to the user as an idea.", object{
			"name": text, "story": note(text, "At most 140 characters"), "tier": tier, "need": needShape(), "form": oneOf(slices.Concat(drawing.Medals, drawing.Trophies)), "metal": oneOf(drawing.Metals),
			"ribbon": note(text, "Its main color"), "stripe": note(text, "Its second color"), "emblem": note(text, "The d attribute of one path on a square of 512"), "replaces": replaces,
		}, s.makeMedal),
		tool(s, made, conversation, "theme", "make_theme", "Makes a new look for the whole app and shows it to the user as an idea, which they can try on.", themeShape(), s.makeTheme),
		tool(s, made, conversation, "restrictor", "suggest_restrictor", "Propose a restrictor for apps and websites on all devices.", object{
			"name": text, "sites": object{"type": "array", "items": text}, "windows": object{"type": "array", "items": text}, "android": object{"type": "array", "items": text},
			"rewardId": note(integer, "Existing time reward ID or 0 to attach later"), "replaces": replaces,
		}, s.suggestRestrictor),
		tool(s, made, conversation, "rewards", "suggest_rewards", "Suggests rewards for the market, as ideas for the user.", object{
			"currency": oneOf([]rewards.Currency{rewards.Coin, rewards.Gem}),
			"ideas":    object{"type": "array", "minItems": 1, "maxItems": 5, "items": shape(object{"title": text, "icon": oneOf(rewards.Icons), "minutes": integer, "price": integer})},
			"replaces": replaces,
		}, s.suggestRewards),
		s.makeForDungeon(conversation, made),
		s.lookCloser(),
	}
	if config.MasteryOn {
		list = append(list, tool(s, made, conversation, "", "suggest_mastery", masteryHelp, object{
			"skill": note(text, "The name of a skill, from look_around"), "level": integer, "title": text, "icon": oneOf(rewards.Icons), "type": oneOf(mastery.Types), "minutes": integer, "gems": integer, "replaces": replaces,
		}, s.suggestMastery))
	}
	return list
}

const masteryHelp = `Suggests something that a skill gives back at a level, as an idea for the user. It celebrates the skill without being work or practice. type is playtime (with minutes), gear (with gems as its price in US dollars), access (an event, a club or a place) or keepsake. level is above what the skill has now, by 10 at most. minutes is 0 except for playtime, and gems is 0 except for gear.`

// Schemas

type object = map[string]any

var (
	text     = object{"type": "string"}
	integer  = object{"type": "integer"}
	number   = object{"type": "number"}
	truth    = object{"type": "boolean"}
	share    = object{"type": "number", "minimum": 0, "maximum": 1}
	tier     = object{"type": "integer", "minimum": 1, "maximum": len(config.TierPrices) - 1}
	replaces = note(integer, "The number of the idea that this one takes the place of, or 0")
)

func note(schema object, description string) object {
	out := object{"description": description}
	for k, v := range schema {
		out[k] = v
	}
	return out
}

// shape makes a schema in which every property is required, so that nothing is left out by accident.
func shape(properties object) object {
	names := []string{}
	for name := range properties {
		names = append(names, name)
	}
	slices.Sort(names)
	return object{"type": "object", "additionalProperties": false, "required": names, "properties": properties}
}

func oneOf[T ~string](values []T) object { return object{"type": "string", "enum": values} }

func needShape() object {
	metrics := []string{}
	bosses := []string{none}
	if targets, err := (home.State{}).Targets(); err == nil {
		for _, t := range targets {
			if !slices.Contains(metrics, string(t.Metric)) {
				metrics = append(metrics, string(t.Metric))
			}
			if t.Boss != config.NoBoss {
				bosses = append(bosses, string(t.Boss))
			}
		}
	}
	return shape(object{
		"metric": oneOf(metrics), "goal": integer, "level": note(integer, "Only for skills: goal skills at that level. Otherwise 0"), "boss": note(oneOf(bosses), "Only for boss. Otherwise none"),
	})
}

func themeShape() object {
	colors := object{}
	for _, name := range home.ThemeColors() {
		colors[name] = text
	}
	ramp := object{"type": "array", "items": text, "minItems": config.MaxRating, "maxItems": config.MaxRating}
	return object{
		"name": text, "tier": tier, "light": note(truth, "Whether the background is light"), "font": oneOf(home.Fonts), "titleFont": oneOf(home.Fonts), "radius": note(integer, "How round corners are, from 0 to 28 pixels"),
		"colors": shape(colors), "importance": ramp, "impedance": ramp, "scale": ramp, "top": text, "bottom": text,
		"pattern": shape(object{"width": integer, "height": integer, "shapes": text}), "replaces": replaces,
	}
}

// Calls

// tool wraps what makes something: it insists on its skill, reads the input strictly, and shows the robot what came
// of it.
func tool[In any](s *Service, made func([]int64), conversation, skill, name, help string, properties object, build func(ctx context.Context, in In) ([]draft, int64, error)) agent.Tool {
	return agent.Tool{Name: name, Description: help, Schema: shape(properties), Call: func(ctx context.Context, raw json.RawMessage) agent.Result {
		if skill != "" {
			if err := s.needsSkill(conversation, skill); err != nil {
				return agent.Failure(err)
			}
		}
		var in In
		d := json.NewDecoder(bytes.NewReader(raw))
		d.DisallowUnknownFields()
		if err := d.Decode(&in); err != nil {
			return agent.Failure(fmt.Errorf("this doesn't follow the schema: %w", err))
		}
		drafts, replaces, err := build(ctx, in)
		if err != nil {
			return agent.Failure(err)
		}
		if replaces != 0 {
			if err := s.checkReplaces(ctx, replaces, drafts[0].kind); err != nil {
				return agent.Failure(err)
			}
		}
		ids, err := s.keep(ctx, replaces, drafts...)
		if err != nil {
			return agent.Failure(err)
		}
		made(ids)
		result := agent.Result{Text: fmt.Sprintf("The user sees it now, as idea %s.", strings.Trim(fmt.Sprint(ids), "[]"))}
		result.Text += asked(drafts[0].content)
		if len(drafts[0].art) > 0 {
			if result.Picture = s.paint(ctx, ids[0], drafts[0]); result.Picture != nil {
				result.Text += " This is how it came out."
			}
		}
		return result
	}}
}

// asked says what the user has to do for something, because chance may have left out what the robot chose.
func asked(content any) string {
	var needs *home.Need
	switch c := content.(type) {
	case furnitureContent:
		needs = c.Needs
	case home.MedalEntry:
		needs = c.Needs
	default:
		return ""
	}
	if needs == nil {
		return " Nothing has to be done before it can be bought, because chance left that out."
	}
	return fmt.Sprintf(" Before it can be bought they have to: %s.", needs.Describe())
}

func (s *Service) checkReplaces(ctx context.Context, id int64, kind Kind) error {
	found, err := records(ctx, s.db, `WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if len(found) == 0 || found[0].kind != kind {
		return fmt.Errorf("there is no %s with the number %d to replace", kind, id)
	}
	if found[0].approved {
		return fmt.Errorf("idea %d was approved and can't be replaced any more, so make a new one with replaces 0", id)
	}
	return nil
}

// paint asks the app for a picture of an idea. Without one, for example because nobody is there to paint it,
// the robot just doesn't get to see it.
func (s *Service) paint(ctx context.Context, id int64, d draft) []byte {
	p := event.Painting{Kind: string(d.kind)}
	key := fmt.Sprintf("idea-%d", id)
	switch c := d.content.(type) {
	case roomContent:
		p.Art = []string{key + "-wall", key + "-floor", key + "-ceiling", key + "-side"}
		if c.Place != nil {
			p.Art = append(p.Art, key+"-window")
			p.X, p.Y = c.Place.X, c.Place.Y
		}
	case home.MedalEntry:
		p.Art = []string{"medal-" + key}
	case furnitureContent:
		p.Art = []string{key}
	default:
		return nil
	}
	answer, err := s.ask(ctx, p, s.patience)
	if err != nil {
		return nil
	}
	return answer.picture
}

// answer is what the app says about something that it was shown.
type answer struct {
	picture []byte
	// complaints are why the game doesn't take something.
	complaints []string
}

var errNoAnswer = errors.New("the app didn't answer")

// ask has the app paint something, and waits for it.
func (s *Service) ask(ctx context.Context, p event.Painting, patience time.Duration) (answer, error) {
	done := make(chan answer, 1)
	s.mu.Lock()
	s.asked++
	p.ID = s.asked
	s.painting[p.ID] = done
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		delete(s.painting, p.ID)
		s.mu.Unlock()
	}()
	s.emit(event.Paint, p)
	select {
	case a := <-done:
		return a, nil
	case <-time.After(patience):
	case <-ctx.Done():
	}
	return answer{}, errNoAnswer
}

// Painted hands over a picture that was asked for.
func (s *Service) Painted(id int64, picture []byte) {
	if len(picture) > 0 {
		s.hear(id, answer{picture: picture})
	}
}

// Tried says what the game thinks of something that it was asked to try out.
func (s *Service) Tried(id int64, picture []byte, complaints []string) {
	s.hear(id, answer{picture, complaints})
}

func (s *Service) hear(id int64, a answer) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if done, ok := s.painting[id]; ok {
		delete(s.painting, id)
		done <- a
	}
}

// need is how a requirement comes in.
type need struct {
	Metric string `json:"metric"`
	Goal   int    `json:"goal"`
	Level  int    `json:"level"`
	Boss   string `json:"boss"`
}

const none = "none"

// read has chance decide whether something has to be earned at all, since models find that hard to do.
func (n need) read(s *Service, house home.State) (*home.Need, error) {
	out := &home.Need{Metric: home.Metric(n.Metric), Goal: n.Goal, Level: n.Level, Boss: config.Boss(n.Boss)}
	// A stray value in a field that doesn't count is no reason to draw everything again.
	if out.Metric != home.MetricSkills {
		out.Level = 0
	}
	if out.Metric != home.MetricBoss {
		out.Boss = config.NoBoss
	}
	if err := house.Ahead(out); err != nil {
		return nil, fmt.Errorf("the need: %w", err)
	}
	if s.roll(100) >= config.NeedPercent {
		return nil, nil
	}
	return out, nil
}

func checkTier(tier int) error {
	if tier < 1 || tier >= len(config.TierPrices) {
		return fmt.Errorf("the tier has to be from 1 to %d", len(config.TierPrices)-1)
	}
	return nil
}

func (s *Service) fits(kind home.Kind, entry any) error {
	raw, err := json.Marshal(entry)
	if err != nil {
		return err
	}
	return s.home.CheckCreation(kind, raw)
}

type furnitureInput struct {
	Name     string       `json:"name"`
	Room     string       `json:"room"`
	Tier     int          `json:"tier"`
	Need     need         `json:"need"`
	On       home.Surface `json:"on"`
	X        float64      `json:"x"`
	Y        float64      `json:"y"`
	Z        float64      `json:"z"`
	Width    int          `json:"width"`
	Height   int          `json:"height"`
	Shapes   string       `json:"shapes"`
	Replaces int64        `json:"replaces"`
	Light    struct {
		On     bool    `json:"on"`
		X      float64 `json:"x"`
		Y      float64 `json:"y"`
		Radius float64 `json:"radius"`
		Color  string  `json:"color"`
	} `json:"light"`
}

func (s *Service) makeFurniture(ctx context.Context, in furnitureInput) ([]draft, int64, error) {
	house, err := s.home.State(ctx)
	if err != nil {
		return nil, 0, err
	}
	if err := checkTier(in.Tier); err != nil {
		return nil, 0, err
	}
	if in.Width < 15 || in.Width > 260 || in.Height < 15 || in.Height > 240 {
		return nil, 0, errors.New("the size has to be from 15 to 260 cm wide and from 15 to 240 cm high")
	}
	c := furnitureContent{Width: in.Width, Height: in.Height}
	if c.Shapes, err = drawing.Clean(in.Shapes, 12); err != nil {
		return nil, 0, err
	}
	c.Name, c.Room, c.Tier = strings.TrimSpace(in.Name), in.Room, in.Tier
	for _, f := range s.home.Contents().Furniture {
		if f.Room == c.Room && strings.EqualFold(f.Name, c.Name) {
			return nil, 0, fmt.Errorf("there is already a %s in this room", c.Name)
		}
	}
	c.Place = home.Spot{On: in.On, X: in.X, Y: in.Y, Z: in.Z}
	switch in.On {
	case home.OnWall:
		c.Place.Z = 1
	case home.OnCeiling:
		c.Place.Y = 0
	case home.OnFloor, home.OnRug:
		c.Place.Y = 1
	default:
		return nil, 0, errors.New("it stands on the floor, wall or ceiling, or is a rug")
	}
	if c.Needs, err = in.Need.read(s, house); err != nil {
		return nil, 0, err
	}
	if in.Light.On {
		c.Glow = &home.Glow{X: in.Light.X, Y: in.Light.Y, Radius: in.Light.Radius, Color: strings.ToLower(in.Light.Color)}
	}
	if err := s.fits(home.KindFurniture, c.FurnitureEntry); err != nil {
		return nil, 0, err
	}
	return []draft{{Furniture, c, map[string]string{mainPart: drawing.Furniture(c.Width, c.Height, c.Shapes, s.seed())}}}, in.Replaces, nil
}

type roomInput struct {
	Name    string        `json:"name"`
	Look    string        `json:"look"`
	Wall    drawing.Wall  `json:"wall"`
	Floor   drawing.Floor `json:"floor"`
	Ceiling drawing.Roof  `json:"ceiling"`
	Window  struct {
		drawing.Window
		X float64 `json:"x"`
		Y float64 `json:"y"`
	} `json:"window"`
	Replaces int64 `json:"replaces"`
}

func (s *Service) makeRoom(_ context.Context, in roomInput) ([]draft, int64, error) {
	c := roomContent{Plan: drawing.Room{Wall: in.Wall, Floor: in.Floor, Ceiling: in.Ceiling, Window: in.Window.Window}}
	c.Name, c.Look = strings.TrimSpace(in.Name), brief(in.Look, 300)
	for _, r := range s.home.Contents().Rooms {
		if strings.EqualFold(r.Name, c.Name) {
			return nil, 0, fmt.Errorf("there is already a room called %s", c.Name)
		}
	}
	parts, err := c.Plan.Build(s.seed())
	if err != nil {
		return nil, 0, err
	}
	if parts["window"] != "" {
		// It has to stay on the wall, whatever its size.
		half := func(size, whole int) float64 { return float64(size)/2/float64(whole) + 0.03 }
		keep := func(at, edge float64) float64 { return math.Min(math.Max(at, edge), 1-edge) }
		c.Window = in.Window.Shape
		c.Place = &home.Spot{On: home.OnWall, X: keep(in.Window.X, half(in.Window.Width, drawing.Wide)), Y: keep(in.Window.Y, half(in.Window.Height, drawing.High)), Z: 1}
	}
	if err := s.fits(home.KindRoom, c.RoomEntry); err != nil {
		return nil, 0, err
	}
	return []draft{{Room, c, parts}}, in.Replaces, nil
}

type medalInput struct {
	Name     string `json:"name"`
	Story    string `json:"story"`
	Tier     int    `json:"tier"`
	Need     need   `json:"need"`
	Form     string `json:"form"`
	Metal    string `json:"metal"`
	Ribbon   string `json:"ribbon"`
	Stripe   string `json:"stripe"`
	Emblem   string `json:"emblem"`
	Replaces int64  `json:"replaces"`
}

func (s *Service) makeMedal(ctx context.Context, in medalInput) ([]draft, int64, error) {
	house, err := s.home.State(ctx)
	if err != nil {
		return nil, 0, err
	}
	if err := checkTier(in.Tier); err != nil {
		return nil, 0, err
	}
	m := home.MedalEntry{Name: strings.TrimSpace(in.Name), Story: strings.TrimSpace(in.Story), Tier: in.Tier}
	if m.Story == "" {
		return nil, 0, errors.New("a medal needs a story")
	}
	for _, other := range s.home.Contents().Medals {
		if strings.EqualFold(other.Name, m.Name) {
			return nil, 0, fmt.Errorf("there is already a medal called %s", m.Name)
		}
	}
	if m.Needs, err = in.Need.read(s, house); err != nil {
		return nil, 0, err
	}
	art, err := drawing.Medal(in.Form, in.Metal, [2]string{in.Ribbon, in.Stripe}, in.Emblem, s.seed())
	if err != nil {
		return nil, 0, err
	}
	if err := s.fits(home.KindMedal, m); err != nil {
		return nil, 0, err
	}
	return []draft{{Medal, m, map[string]string{mainPart: art}}}, in.Replaces, nil
}

type themeInput struct {
	Name       string            `json:"name"`
	Tier       int               `json:"tier"`
	Light      bool              `json:"light"`
	Font       string            `json:"font"`
	TitleFont  string            `json:"titleFont"`
	Radius     int               `json:"radius"`
	Colors     map[string]string `json:"colors"`
	Importance []string          `json:"importance"`
	Impedance  []string          `json:"impedance"`
	Scale      []string          `json:"scale"`
	Top        string            `json:"top"`
	Bottom     string            `json:"bottom"`
	Pattern    struct {
		Width  int    `json:"width"`
		Height int    `json:"height"`
		Shapes string `json:"shapes"`
	} `json:"pattern"`
	Replaces int64 `json:"replaces"`
}

func (s *Service) makeTheme(_ context.Context, in themeInput) ([]draft, int64, error) {
	t := home.ThemeEntry{Name: strings.TrimSpace(in.Name), Tier: in.Tier, Look: home.ThemeLook{
		Light: in.Light, Font: in.Font, TitleFont: in.TitleFont, Radius: in.Radius, Colors: in.Colors,
		Importance: in.Importance, Impedance: in.Impedance, Scale: in.Scale, Top: in.Top, Bottom: in.Bottom, Pattern: in.Pattern.Shapes != "",
	}}
	for _, name := range s.home.Contents().Themes {
		if strings.EqualFold(name, t.Name) {
			return nil, 0, fmt.Errorf("there is already a theme called %s", t.Name)
		}
	}
	if err := s.fits(home.KindTheme, t); err != nil {
		return nil, 0, err
	}
	d := draft{kind: Theme, content: t}
	if t.Look.Pattern {
		tile, err := drawing.Tile(in.Pattern.Width, in.Pattern.Height, in.Pattern.Shapes)
		if err != nil {
			return nil, 0, err
		}
		d.art = map[string]string{mainPart: tile}
	}
	return []draft{d}, in.Replaces, nil
}

type restrictorInput struct {
	rewards.RestrictorInput
	Replaces int64 `json:"replaces"`
}

func (s *Service) suggestRestrictor(ctx context.Context, in restrictorInput) ([]draft, int64, error) {
	if err := in.Check(); err != nil {
		return nil, 0, err
	}
	if in.RewardID != 0 {
		market, err := rewards.Market(ctx, s.db)
		if err != nil {
			return nil, 0, err
		}
		if !slices.ContainsFunc(market, func(r rewards.Reward) bool { return r.ID == in.RewardID && r.Minutes != nil }) {
			return nil, 0, errors.New("choose a time reward from look_around or 0")
		}
	}
	return []draft{{kind: Restrictor, content: in.RestrictorInput}}, in.Replaces, nil
}

type rewardsInput struct {
	Currency rewards.Currency `json:"currency"`
	Ideas    []struct {
		Title   string `json:"title"`
		Icon    string `json:"icon"`
		Minutes int    `json:"minutes"`
		Price   int64  `json:"price"`
	} `json:"ideas"`
	Replaces int64 `json:"replaces"`
}

func (s *Service) suggestRewards(ctx context.Context, in rewardsInput) ([]draft, int64, error) {
	var drafts []draft
	var taken []string
	for _, i := range in.Ideas {
		r := rewards.Input{Title: strings.TrimSpace(i.Title), Icon: i.Icon, Currency: in.Currency, Price: i.Price}
		if i.Minutes != 0 {
			r.Minutes = &i.Minutes
		}
		if err := s.checkReward(ctx, r, taken); err != nil {
			return nil, 0, fmt.Errorf("%q: %w", r.Title, err)
		}
		taken = append(taken, r.Title)
		drafts = append(drafts, draft{kind: Reward, content: r})
	}
	if len(drafts) == 0 {
		return nil, 0, errors.New("there are no ideas in it")
	}
	return drafts, in.Replaces, nil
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
	for _, t := range taken {
		if rewards.Alike(in.Title, t) {
			return fmt.Errorf("it is too much like %q", t)
		}
	}
	return nil
}

type masteryInput struct {
	Skill    string       `json:"skill"`
	Level    int          `json:"level"`
	Title    string       `json:"title"`
	Icon     string       `json:"icon"`
	Type     mastery.Type `json:"type"`
	Minutes  int          `json:"minutes"`
	Gems     int64        `json:"gems"`
	Replaces int64        `json:"replaces"`
}

func (s *Service) suggestMastery(ctx context.Context, in masteryInput) ([]draft, int64, error) {
	skills, err := ledger.ReadSkills(ctx, s.db)
	if err != nil {
		return nil, 0, err
	}
	m := mastery.Input{Level: in.Level, Title: strings.TrimSpace(in.Title), Icon: in.Icon, Type: in.Type, Gems: in.Gems}
	for id, skill := range skills {
		if skill.Name == in.Skill {
			m.TagID = id
		}
	}
	if in.Minutes != 0 {
		m.Minutes = &in.Minutes
	}
	if err := mastery.Check(ctx, s.db, m, s.now()); err != nil {
		return nil, 0, err
	}
	switch {
	case !slices.Contains(rewards.Icons, m.Icon):
		return nil, 0, fmt.Errorf("there is no icon %q", m.Icon)
	case m.Minutes != nil && *m.Minutes > config.MaxRewardMinutes:
		return nil, 0, fmt.Errorf("it can't be longer than %d minutes", config.MaxRewardMinutes)
	case m.Type == mastery.Gear && (m.Gems < config.MinGems || m.Gems > config.MaxGems):
		return nil, 0, fmt.Errorf("gear has to cost from %d to %d gems", config.MinGems, config.MaxGems)
	}
	return []draft{{kind: Mastery, content: m}}, in.Replaces, nil
}

func brief(s string, most int) string {
	if r := []rune(strings.TrimSpace(s)); len(r) > most {
		return string(r[:most])
	}
	return strings.TrimSpace(s)
}
