package ideas

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"questline/core/agent"
	"questline/core/config"
	"questline/core/home"
	"questline/core/ledger"
	"questline/core/rewards"
)

// roomLooks describes the built-in rooms for someone who can't see them.
var roomLooks = map[string]string{
	"studio":      "Sage green wallpaper, honey oak floor, a sofa in rust, mustard cushions and a teal armchair.",
	"kitchen":     "Mustard yellow wallpaper, cream trim, checkered tiles, cupboards in deep blue and accents in tomato red.",
	"bedroom":     "Dusky blue wallpaper with small stars, pale lilac trim, wooden floor, soft and sleepy.",
	"library":     "Burgundy wallpaper, dark oak panels, herringbone floor and touches of old gold.",
	"workshop":    "Brick walls, worn planks, steel, and tools in red and yellow.",
	"arcade":      "Deep violet walls, neon in pink, cyan and yellow, playful and dim.",
	"music":       "Striped caramel wallpaper, cream trim, dark wood panels, herringbone floor and brass.",
	"greenhouse":  "Glass walls in a pale green frame, leaves everywhere, terracotta pots.",
	"bath":        "Cedar walls, teal tiles, steam and lantern light.",
	"observatory": "Night blue walls with gold stars, dark wood, brass instruments.",
}

type skillNote struct {
	Name  string `json:"name"`
	Level int    `json:"level"`
}

type pieceNote struct {
	Name  string    `json:"name"`
	At    home.Spot `json:"at"`
	Owned bool      `json:"owned"`
}

type roomNote struct {
	Key       string      `json:"key"`
	Name      string      `json:"name"`
	Owned     bool        `json:"owned"`
	Look      string      `json:"look"`
	Furniture []pieceNote `json:"furniture"`
}

// lookAround is what the robot gets to know about the user.
func (s *Service) lookAround(ctx context.Context, _ json.RawMessage) agent.Result {
	house, err := s.home.State(ctx)
	if err != nil {
		return agent.Failure(err)
	}
	contents := s.home.Contents()
	var notes struct {
		Balances ledger.Balances `json:"balances"`
		Skills   []skillNote     `json:"skills"`
		Projects []string        `json:"projects"`
		Finished []string        `json:"latelyFinished"`
		Rooms    []roomNote      `json:"rooms"`
		Medals   []string        `json:"medals"`
		Themes   []string        `json:"themes"`
		Rewards  []string        `json:"rewards"`
		Refused  []string        `json:"turnedDown"`
		Needs    []home.Target   `json:"needs"`
		Dungeon  []thingNote     `json:"dungeon"`
	}
	notes.Themes = contents.Themes
	for _, m := range contents.Medals {
		notes.Medals = append(notes.Medals, m.Name)
	}
	for _, r := range contents.Rooms {
		n := roomNote{Key: r.Key, Name: r.Name, Look: r.Look, Furniture: []pieceNote{}}
		if n.Look == "" {
			n.Look = roomLooks[r.Key]
		}
		n.Owned = slices.ContainsFunc(house.Rooms, func(room home.Room) bool { return room.Key == r.Key && room.Owned })
		for _, f := range house.Furniture {
			if f.Room == r.Key {
				n.Furniture = append(n.Furniture, pieceNote{f.Name, f.Place, f.Owned})
			}
		}
		notes.Rooms = append(notes.Rooms, n)
	}
	fail := func(err error) agent.Result { return agent.Failure(fmt.Errorf("look around: %w", err)) }
	if notes.Balances, err = ledger.ReadBalances(ctx, s.db); err != nil {
		return fail(err)
	}
	skills, err := ledger.ReadSkills(ctx, s.db)
	if err != nil {
		return fail(err)
	}
	for _, skill := range skills {
		notes.Skills = append(notes.Skills, skillNote{skill.Name, config.LevelFor(skill.XP).Level})
	}
	slices.SortFunc(notes.Skills, func(a, b skillNote) int {
		if a.Level != b.Level {
			return b.Level - a.Level
		}
		return strings.Compare(a.Name, b.Name)
	})
	if notes.Projects, err = s.titles(ctx, `SELECT title FROM projects WHERE deleted_at IS NULL ORDER BY status = 'done', updated_at DESC LIMIT 12`); err != nil {
		return fail(err)
	}
	if notes.Finished, err = s.titles(ctx, `SELECT title FROM tasks WHERE deleted_at IS NULL AND status = 'done' ORDER BY updated_at DESC LIMIT 15`); err != nil {
		return fail(err)
	}
	market, err := rewards.Market(ctx, s.db)
	if err != nil {
		return fail(err)
	}
	for _, r := range market {
		title := fmt.Sprintf("%s: %d %ss", r.Title, r.Price, r.Currency)
		if r.Minutes != nil {
			title += fmt.Sprintf(" for %d minutes", *r.Minutes)
			title += fmt.Sprintf(" (rewardId %d)", r.ID)
		}
		notes.Rewards = append(notes.Rewards, title)
	}
	if notes.Refused, err = refused(ctx, s.db); err != nil {
		return fail(err)
	}
	if notes.Needs, err = house.Targets(); err != nil {
		return fail(err)
	}
	if notes.Dungeon, err = thingNotes(ctx, s.db); err != nil {
		return fail(err)
	}
	raw, err := json.Marshal(notes)
	if err != nil {
		return fail(err)
	}
	return agent.Result{Text: string(raw)}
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
		list = append(list, brief(title, 100))
	}
	return list, rows.Err()
}
