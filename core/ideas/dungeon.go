package ideas

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"questline/core/agent"
	"questline/core/event"
	"questline/core/store"
)

// Things for the dungeon. What they consist of is only known to the game itself, which runs in the app: it checks
// them, and takes in those that were approved. Here they are only kept.
const (
	Class      Kind = "class"
	Item       Kind = "item"
	Node       Kind = "node"
	Chamber    Kind = "chamber"
	Enemy      Kind = "enemy"
	Boss       Kind = "boss"
	Resource   Kind = "resource"
	Consumable Kind = "consumable"
	World      Kind = "world"
)

var dungeonKinds = []Kind{Class, Item, Node, Chamber, Enemy, Boss, Resource, Consumable, World}

func (k Kind) inDungeon() bool { return slices.Contains(dungeonKinds, k) }

var (
	ErrWorn   = errors.New("this class was paid for, so it stays")
	ErrNobody = errors.New("only the app can try this out, and none answered. It has to be open, and as new as the server")
)

// DungeonIdea is something for the game. Newer versions of the same thing keep its key.
type DungeonIdea struct {
	Key int64 `json:"key"`
	// Needs are the keys of other made things that it can't be without.
	Needs   []int64         `json:"needs"`
	Content json.RawMessage `json:"content"`
}

// dungeonContent is how it is kept. The name is for title.
type dungeonContent struct {
	Name string `json:"name"`
	DungeonIdea
}

var madeKey = regexp.MustCompile(`^made-(\d+)(-.*)?$`)

// needsOf finds every made thing that something mentions.
func needsOf(content any, own int64) []int64 {
	needs := []int64{}
	var walk func(any)
	walk = func(v any) {
		switch v := v.(type) {
		case string:
			if m := madeKey.FindStringSubmatch(v); m != nil {
				if key, err := strconv.ParseInt(m[1], 10, 64); err == nil && key != own && !slices.Contains(needs, key) {
					needs = append(needs, key)
				}
			}
		case []any:
			for _, one := range v {
				walk(one)
			}
		case map[string]any:
			for _, one := range v {
				walk(one)
			}
		}
	}
	walk(content)
	slices.Sort(needs)
	return needs
}

func (r record) dungeon() (dungeonContent, error) {
	var c dungeonContent
	err := json.Unmarshal(r.content, &c)
	if c.Key == 0 {
		c.Key = r.id
	}
	return c, err
}

// things returns every version of what is in the dungeon by its key, the oldest first.
func things(ctx context.Context, q store.Querier) (map[int64][]record, error) {
	all, err := records(ctx, q, `ORDER BY id`)
	if err != nil {
		return nil, err
	}
	found := map[int64][]record{}
	for _, r := range all {
		if !r.kind.inDungeon() {
			continue
		}
		c, err := r.dungeon()
		if err != nil {
			return nil, fmt.Errorf("read idea %d: %w", r.id, err)
		}
		found[c.Key] = append(found[c.Key], r)
	}
	return found, nil
}

// alive is the version of something that counts: the newest one that wasn't turned down.
func alive(versions []record) (record, bool) {
	for _, r := range slices.Backward(versions) {
		if !r.decided || r.approved {
			return r, true
		}
	}
	return record{}, false
}

type dungeonInput struct {
	Kind     Kind            `json:"kind"`
	Content  json.RawMessage `json:"content"`
	Replaces int64           `json:"replaces"`
}

func (s *Service) makeForDungeon(conversation string, made func([]int64)) agent.Tool {
	kinds := []string{}
	for _, k := range dungeonKinds {
		kinds = append(kinds, string(k))
	}
	return agent.Tool{
		Name:        "make_for_dungeon",
		Description: "Makes one thing for the dungeon game and shows it to the user as an idea: a class, an item, a node of a skill tree, a chamber (a room of the dungeon), an enemy, a boss, a resource, a consumable or a world. The game tries it out first, and says everything that is wrong. Read the skill of its kind before.",
		Schema: shape(object{
			"kind": oneOf(kinds), "content": object{"type": "object", "description": "What it is, in the form that its skill describes"},
			"replaces": note(integer, "The number of the idea that this is a new version of, even if it was approved, or 0"),
		}),
		Call: func(ctx context.Context, raw json.RawMessage) agent.Result {
			var in dungeonInput
			if err := json.Unmarshal(raw, &in); err != nil {
				return agent.Failure(fmt.Errorf("this doesn't follow the schema: %w", err))
			}
			id, picture, err := s.addToDungeon(ctx, conversation, in)
			if err != nil {
				return agent.Failure(err)
			}
			made([]int64{id})
			text := fmt.Sprintf("The user sees it now, as idea %d.", id)
			if c, err := s.contentOf(ctx, id); err == nil {
				text += fmt.Sprintf(" Other things can refer to it as made-%d.", c.Key)
				if len(c.Needs) > 0 {
					text += " Approving it also approves everything that it is made of."
				}
			}
			if picture != nil {
				text += " This is how it came out."
			}
			return agent.Result{Text: text, Picture: picture}
		},
	}
}

func (s *Service) contentOf(ctx context.Context, id int64) (dungeonContent, error) {
	found, err := records(ctx, s.db, `WHERE id = ?`, id)
	if err != nil {
		return dungeonContent{}, err
	}
	if len(found) == 0 || !found[0].kind.inDungeon() {
		return dungeonContent{}, fmt.Errorf("there is no idea with the number %d in the dungeon", id)
	}
	return found[0].dungeon()
}

// addToDungeon lets the game try something out, and keeps it if nothing is wrong with it.
func (s *Service) addToDungeon(ctx context.Context, conversation string, in dungeonInput) (int64, []byte, error) {
	if !in.Kind.inDungeon() {
		return 0, nil, fmt.Errorf("there is nothing called %s in the dungeon", in.Kind)
	}
	if err := s.needsSkill(conversation, string(in.Kind)); err != nil {
		return 0, nil, err
	}
	// Some models hand it over as text.
	if raw := bytes.TrimSpace(in.Content); len(raw) > 0 && raw[0] == '"' {
		var text string
		if err := json.Unmarshal(raw, &text); err == nil {
			in.Content = json.RawMessage(text)
		}
	}
	var content map[string]any
	if err := json.Unmarshal(in.Content, &content); err != nil {
		return 0, nil, fmt.Errorf("content has to be an object: %w", err)
	}
	if len(content) == 0 {
		return 0, nil, errors.New("content has to be an object with something in it")
	}
	c := dungeonContent{DungeonIdea: DungeonIdea{Content: in.Content}}
	c.Name, _ = content["name"].(string)
	c.Name = strings.TrimSpace(c.Name)
	replaces := in.Replaces
	if replaces != 0 {
		found, err := records(ctx, s.db, `WHERE id = ?`, replaces)
		if err != nil {
			return 0, nil, err
		}
		if len(found) == 0 || found[0].kind != in.Kind {
			return 0, nil, fmt.Errorf("there is no %s with the number %d", in.Kind, replaces)
		}
		old, err := found[0].dungeon()
		if err != nil {
			return 0, nil, err
		}
		c.Key = old.Key
		// What is in the game stays there until the user wants the new version.
		if found[0].decided {
			replaces = 0
		}
	}
	c.Needs = needsOf(content, c.Key)
	all, err := things(ctx, s.db)
	if err != nil {
		return 0, nil, err
	}
	for _, key := range c.Needs {
		if _, ok := alive(all[key]); !ok {
			return 0, nil, fmt.Errorf("there is no made-%d, or it was turned down", key)
		}
	}
	answer, err := s.ask(ctx, event.Painting{Kind: "dungeon", Art: []string{}, Dungeon: &event.Trial{Kind: string(in.Kind), Key: c.Key, Content: in.Content}}, s.trialPatience)
	if err != nil {
		return 0, nil, ErrNobody
	}
	if len(answer.complaints) > 0 {
		return 0, nil, fmt.Errorf("the game doesn't take this:\n- %s", strings.Join(answer.complaints, "\n- "))
	}
	ids, err := s.keep(ctx, replaces, draft{kind: in.Kind, content: c})
	if err != nil {
		return 0, nil, err
	}
	return ids[0], answer.picture, nil
}

// approveThing lets something into the game, and before it whatever it can't be without.
func (s *Service) approveThing(ctx context.Context, tx *sql.Tx, r record, now time.Time) error {
	all, err := things(ctx, tx)
	if err != nil {
		return err
	}
	seen := map[int64]bool{}
	var approve func(r record) error
	approve = func(r record) error {
		if seen[r.id] {
			return nil
		}
		seen[r.id] = true
		c, err := r.dungeon()
		if err != nil {
			return err
		}
		for _, key := range c.Needs {
			if slices.ContainsFunc(all[key], func(v record) bool { return v.approved }) {
				continue
			}
			need, ok := alive(all[key])
			if !ok {
				name := "something that is gone"
				if versions := all[key]; len(versions) > 0 {
					name = versions[len(versions)-1].title()
				}
				return fmt.Errorf("it can't be without %s, which was turned down", name)
			}
			if err := approve(need); err != nil {
				return err
			}
		}
		return decide(ctx, tx, r.id, true, now.UnixMilli())
	}
	return approve(r)
}

// Withdraw takes something out of the dungeon again, in every version that it had.
func (s *Service) Withdraw(ctx context.Context, id int64) ([]Idea, error) {
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		all, err := things(ctx, tx)
		if err != nil {
			return err
		}
		for key, versions := range all {
			if !slices.ContainsFunc(versions, func(r record) bool { return r.id == id && r.approved }) {
				continue
			}
			if versions[0].kind == Class {
				var bought bool
				if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM unlocks WHERE kind = 'class' AND item = ?)`, fmt.Sprintf("made-%d", key)).Scan(&bought); err != nil {
					return err
				}
				if bought {
					return ErrWorn
				}
			}
			for other, those := range all {
				if other == key {
					continue
				}
				r, ok := alive(those)
				if !ok || !r.approved {
					continue
				}
				c, err := r.dungeon()
				if err != nil {
					return err
				}
				if slices.Contains(c.Needs, key) {
					return fmt.Errorf("%s can't be without it", r.title())
				}
			}
			for _, r := range versions {
				if _, err := tx.ExecContext(ctx, `UPDATE ideas SET approved = 0, decided_at = ? WHERE id = ? AND approved = 1`, s.now().UnixMilli(), r.id); err != nil {
					return err
				}
			}
			return nil
		}
		return ErrNotFound
	})
	if err != nil {
		return nil, err
	}
	if err := s.home.Reload(ctx); err != nil {
		return nil, err
	}
	return s.list(ctx)
}

// thingNote is what the robot reads about something in the dungeon.
type thingNote struct {
	Idea  int64  `json:"idea"`
	Key   string `json:"key"`
	Kind  Kind   `json:"kind"`
	Name  string `json:"name"`
	State string `json:"state"`
}

func thingNotes(ctx context.Context, q store.Querier) ([]thingNote, error) {
	all, err := things(ctx, q)
	if err != nil {
		return nil, err
	}
	notes := []thingNote{}
	for key, versions := range all {
		r, ok := alive(versions)
		if !ok {
			continue
		}
		state := "waits for the user"
		if r.approved {
			state = "in the game"
		}
		notes = append(notes, thingNote{r.id, fmt.Sprintf("made-%d", key), r.kind, r.title(), state})
	}
	slices.SortFunc(notes, func(a, b thingNote) int { return int(a.Idea - b.Idea) })
	return notes, nil
}

// lookCloser shows the whole content of something in the dungeon, so that it can be changed.
func (s *Service) lookCloser() agent.Tool {
	return agent.Tool{
		Name:        "look_closer",
		Description: "Shows everything about one thing in the dungeon, in the form that its skill describes: something that was made, by a key like made-12, or a room of the village, by its number.",
		Schema:      shape(object{"what": text}),
		Call: func(ctx context.Context, raw json.RawMessage) agent.Result {
			var in struct{ What string }
			if err := json.Unmarshal(raw, &in); err != nil {
				return agent.Failure(err)
			}
			if number, err := strconv.Atoi(in.What); err == nil {
				room, err := villageRoom(number)
				if err != nil {
					return agent.Failure(err)
				}
				return agent.Result{Text: string(room)}
			}
			m := madeKey.FindStringSubmatch(in.What)
			if m == nil {
				return agent.Failure(errors.New("this is neither a key like made-12 nor the number of a room"))
			}
			key, _ := strconv.ParseInt(m[1], 10, 64) // Too large a number is just not found.
			all, err := things(ctx, s.db)
			if err != nil {
				return agent.Failure(err)
			}
			r, ok := alive(all[key])
			if !ok {
				return agent.Failure(fmt.Errorf("there is no made-%d", key))
			}
			c, err := r.dungeon()
			if err != nil {
				return agent.Failure(err)
			}
			return agent.Result{Text: string(c.Content)}
		},
	}
}
