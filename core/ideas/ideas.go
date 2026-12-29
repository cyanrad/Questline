// Package ideas holds what the robot comes up with. It writes suggestions and nothing else: whatever it makes
// is checked, kept apart, and only becomes real when the user approves it.
package ideas

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"sync"
	"time"

	"questline/core/config"
	"questline/core/drawing"
	"questline/core/event"
	"questline/core/home"
	"questline/core/mastery"
	"questline/core/rewards"
	"questline/core/store"
)

type Kind string

const (
	Reward     Kind = "reward"
	Restrictor Kind = "restrictor"
	Mastery    Kind = "mastery"
	Furniture  Kind = "furniture"
	Medal      Kind = "medal"
	Room       Kind = "room"
	Theme      Kind = "theme"
)

// main is the part that the only drawing of something shows.
const mainPart = "main"

var (
	ErrNotFound = errors.New("this idea is gone")
	ErrSkills   = errors.New("make a skill first")
)

// Idea is one suggestion. Only what belongs to its kind is set.
type Idea struct {
	ID       int64  `json:"id"`
	Kind     Kind   `json:"kind"`
	Name     string `json:"name"`
	Decided  bool   `json:"decided"`
	Approved bool   `json:"approved"`

	Reward     *rewards.Input           `json:"reward"`
	Restrictor *rewards.RestrictorInput `json:"restrictor"`
	Mastery    *MasteryIdea             `json:"mastery"`
	Furniture  *home.Furniture          `json:"furniture"`
	Medal      *home.Medal              `json:"medal"`
	Theme      *home.Theme              `json:"theme"`
	Room       *home.Room               `json:"room"`
	// Window is the one that comes with a room, if it has one.
	Window *home.Furniture `json:"window"`
	// Dungeon is set for everything that belongs into the game.
	Dungeon *DungeonIdea `json:"dungeon"`
}

type MasteryIdea struct {
	mastery.Input
	Skill  string `json:"skill"`
	Pearls int64  `json:"pearls"`
}

type Service struct {
	db   *store.Store
	home *home.Service
	emit event.Emitter
	now  func() time.Time
	// roll returns a number from 0 up to n.
	roll func(n int) int
	// patience is how long the app gets to paint a picture for the robot, and trialPatience to try out something for
	// the dungeon as well.
	patience      time.Duration
	trialPatience time.Duration

	mu sync.Mutex
	// painting are the pictures that were asked for, by a number of their own.
	painting map[int64]chan answer
	asked    int64
	// read is what the robot knows of its skills in each conversation.
	read map[string]map[string]bool
}

func New(db *store.Store, house *home.Service, emit event.Emitter) *Service {
	return &Service{db: db, home: house, emit: emit, now: time.Now, roll: rand.IntN, patience: 12 * time.Second, trialPatience: 40 * time.Second, painting: map[int64]chan answer{}, read: map[string]map[string]bool{}}
}

// List returns every idea there ever was, in the form in which the user would see the real thing.
func (s *Service) List(ctx context.Context) ([]Idea, error) { return s.list(ctx) }

// draft is an idea that passed every check. Its art goes from the part it shows to its shapes.
type draft struct {
	kind    Kind
	content any
	art     map[string]string
}

// keep writes ideas down and tells the app. The one that they take the place of is turned down.
func (s *Service) keep(ctx context.Context, replaces int64, drafts ...draft) ([]int64, error) {
	var ids []int64
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		now := s.now().UnixMilli()
		if replaces != 0 {
			if err := decide(ctx, tx, replaces, false, now); err != nil {
				return err
			}
		}
		for _, d := range drafts {
			content, err := json.Marshal(d.content)
			if err != nil {
				return err
			}
			if d.art == nil {
				d.art = map[string]string{}
			}
			art, err := json.Marshal(d.art)
			if err != nil {
				return err
			}
			var id int64
			err = tx.QueryRowContext(ctx, `INSERT INTO ideas (kind, source, content, art, created_at) VALUES (?, 'robot', ?, ?, ?) RETURNING id`,
				d.kind, string(content), string(art), now).Scan(&id)
			if err != nil {
				return fmt.Errorf("keep idea: %w", err)
			}
			ids = append(ids, id)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return ids, s.announce(ctx)
}

func (s *Service) announce(ctx context.Context) error {
	list, err := s.list(ctx)
	if err == nil {
		s.emit(event.Ideas, list)
	}
	return err
}

// Approve makes an idea real. From here on it follows the same rules as everything the user makes.
func (s *Service) Approve(ctx context.Context, id int64) ([]Idea, error) {
	grown := false
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		r, err := s.open(ctx, tx, id)
		if err != nil {
			return err
		}
		now := s.now()
		switch r.kind {
		case Restrictor:
			var in rewards.RestrictorInput
			if err := json.Unmarshal(r.content, &in); err != nil {
				return err
			}
			err = rewards.AddRestrictor(ctx, tx, in, now.UnixMilli())
		case Reward:
			var in rewards.Input
			if err := json.Unmarshal(r.content, &in); err != nil {
				return err
			}
			_, err = rewards.Add(ctx, tx, in, false, now.UnixMilli())
		case Mastery:
			var in mastery.Input
			if err := json.Unmarshal(r.content, &in); err != nil {
				return err
			}
			_, err = mastery.Add(ctx, tx, in, now)
		case Furniture:
			var c furnitureContent
			if err := json.Unmarshal(r.content, &c); err != nil {
				return err
			}
			grown = true
			err = s.create(ctx, tx, home.KindFurniture, c.Name, c.FurnitureEntry, r.art, now)
		case Room:
			var c roomContent
			if err := json.Unmarshal(r.content, &c); err != nil {
				return err
			}
			grown = true
			err = s.create(ctx, tx, home.KindRoom, c.Name, c.RoomEntry, r.art, now)
		case Theme:
			var c home.ThemeEntry
			if err := json.Unmarshal(r.content, &c); err != nil {
				return err
			}
			grown = true
			err = s.create(ctx, tx, home.KindTheme, c.Name, c, r.art, now)
		case Medal:
			var c home.MedalEntry
			if err := json.Unmarshal(r.content, &c); err != nil {
				return err
			}
			grown = true
			err = s.create(ctx, tx, home.KindMedal, c.Name, c, r.art, now)
		case Class, Item, Node, Chamber, Enemy, Boss, Resource, Consumable, World:
			grown = true // Classes have a price in the house.
			return s.approveThing(ctx, tx, r, now)
		}
		if err != nil {
			return err
		}
		return decide(ctx, tx, id, true, now.UnixMilli())
	})
	if err != nil {
		return nil, err
	}
	if grown {
		if err := s.home.Reload(ctx); err != nil {
			return nil, err
		}
	}
	return s.list(ctx)
}

func (s *Service) create(ctx context.Context, tx *sql.Tx, kind home.Kind, name string, entry any, art json.RawMessage, now time.Time) error {
	raw, err := json.Marshal(entry)
	if err != nil {
		return err
	}
	_, err = s.home.Create(ctx, tx, kind, name, raw, art, now.UnixMilli())
	return err
}

// Dismiss turns an idea down. The robot is told not to come up with it again.
func (s *Service) Dismiss(ctx context.Context, id int64) ([]Idea, error) {
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		if _, err := s.open(ctx, tx, id); err != nil {
			return err
		}
		return decide(ctx, tx, id, false, s.now().UnixMilli())
	})
	if err != nil {
		return nil, err
	}
	return s.list(ctx)
}

// Art returns one drawing of an idea.
func (s *Service) Art(ctx context.Context, id int64, part string) (string, error) {
	if part == "" {
		part = mainPart
	}
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT art FROM ideas WHERE id = ?`, id).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", err
	}
	parts := map[string]string{}
	if err := json.Unmarshal([]byte(raw), &parts); err != nil {
		return "", err
	}
	if parts[part] == "" {
		return "", ErrNotFound
	}
	return parts[part], nil
}

type record struct {
	id       int64
	kind     Kind
	content  json.RawMessage
	art      json.RawMessage
	decided  bool
	approved bool
}

func (s *Service) open(ctx context.Context, tx *sql.Tx, id int64) (record, error) {
	found, err := records(ctx, tx, `WHERE decided_at IS NULL AND id = ?`, id)
	if err != nil {
		return record{}, err
	}
	if len(found) == 0 {
		return record{}, ErrNotFound
	}
	return found[0], nil
}

func records(ctx context.Context, q store.Querier, where string, args ...any) ([]record, error) {
	rows, err := q.QueryContext(ctx, `SELECT id, kind, content, art, decided_at IS NOT NULL, approved FROM ideas `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("read ideas: %w", err)
	}
	defer rows.Close()
	var list []record
	for rows.Next() {
		var r record
		var content, art string
		if err := rows.Scan(&r.id, &r.kind, &content, &art, &r.decided, &r.approved); err != nil {
			return nil, err
		}
		r.content, r.art = json.RawMessage(content), json.RawMessage(art)
		list = append(list, r)
	}
	return list, rows.Err()
}

func decide(ctx context.Context, tx *sql.Tx, id int64, approved bool, now int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE ideas SET decided_at = ?, approved = ? WHERE id = ? AND decided_at IS NULL`, now, approved, id); err != nil {
		return fmt.Errorf("decide on idea: %w", err)
	}
	return nil
}

// title is what an idea of any kind is called.
func (r record) title() string {
	var named struct{ Title, Name string }
	_ = json.Unmarshal(r.content, &named) // Written by keep. Without a name there is just nothing to compare.
	return named.Title + named.Name
}

func (s *Service) list(ctx context.Context) ([]Idea, error) {
	all, err := records(ctx, s.db, `ORDER BY id`)
	if err != nil {
		return nil, err
	}
	list := []Idea{}
	if len(all) == 0 {
		return list, nil
	}
	house, err := s.home.State(ctx)
	if err != nil {
		return nil, err
	}
	for _, r := range all {
		idea := Idea{ID: r.id, Kind: r.kind, Name: r.title(), Decided: r.decided, Approved: r.approved}
		key := fmt.Sprintf("idea-%d", r.id)
		switch r.kind {
		case Reward:
			err = json.Unmarshal(r.content, &idea.Reward)
		case Restrictor:
			err = json.Unmarshal(r.content, &idea.Restrictor)
		case Mastery:
			var in mastery.Input
			err = json.Unmarshal(r.content, &in)
			skill, readErr := s.skillName(ctx, in.TagID)
			if readErr != nil {
				return nil, readErr
			}
			if skill == "" {
				continue // The skill was deleted in the meantime.
			}
			idea.Mastery = &MasteryIdea{Input: in, Skill: skill, Pearls: config.MasteryPrice(in.Level)}
		case Furniture:
			var c furnitureContent
			err = json.Unmarshal(r.content, &c)
			f := house.PreviewFurniture(c.FurnitureEntry, key)
			idea.Furniture = &f
		case Medal:
			var c home.MedalEntry
			err = json.Unmarshal(r.content, &c)
			m := house.PreviewMedal(c, key)
			idea.Medal = &m
		case Room:
			var c roomContent
			err = json.Unmarshal(r.content, &c)
			room, window := house.PreviewRoom(c.RoomEntry, key)
			idea.Room, idea.Window = &room, window
		case Theme:
			var c home.ThemeEntry
			err = json.Unmarshal(r.content, &c)
			t := home.PreviewTheme(c, key)
			idea.Theme = &t
		case Class, Item, Node, Chamber, Enemy, Boss, Resource, Consumable, World:
			c, readErr := r.dungeon()
			idea.Dungeon, err = &c.DungeonIdea, readErr
		}
		if err != nil {
			return nil, fmt.Errorf("read idea %d: %w", r.id, err)
		}
		list = append(list, idea)
	}
	return list, nil
}

func (s *Service) skillName(ctx context.Context, id int64) (string, error) {
	var name string
	err := s.db.QueryRowContext(ctx, `SELECT name FROM tags WHERE id = ? AND deleted_at IS NULL`, id).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return name, err
}

// refused lists what the user turned down lately, so that it doesn't come back.
func refused(ctx context.Context, q store.Querier) ([]string, error) {
	found, err := records(ctx, q, `WHERE decided_at IS NOT NULL AND approved = 0 ORDER BY decided_at DESC, id DESC LIMIT 40`)
	if err != nil {
		return nil, err
	}
	names := []string{}
	for _, r := range found {
		if name := r.title(); !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	return names, nil
}

// Decided says in words what the user decided since a moment, for whoever made the suggestions. Ideas hang on the
// same wall no matter which conversation they come from.
func (s *Service) Decided(ctx context.Context, _, since int64) ([]string, error) {
	found, err := records(ctx, s.db, `WHERE decided_at > ? ORDER BY decided_at, id`, since)
	if err != nil {
		return nil, err
	}
	var list []string
	for _, r := range found {
		verdict := "turned down"
		if r.approved {
			verdict = "approved"
		}
		list = append(list, fmt.Sprintf("idea %d (%s, %s) was %s", r.id, r.kind, r.title(), verdict))
	}
	return list, nil
}

// furnitureContent keeps the shapes as they were drawn, so that they can be drawn over.
type furnitureContent struct {
	home.FurnitureEntry
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Shapes string `json:"shapes"`
}

// roomContent keeps what the sheets were built from.
type roomContent struct {
	home.RoomEntry
	Plan drawing.Room `json:"plan"`
}

func (s *Service) seed() int { return 1 + s.roll(9999) }
