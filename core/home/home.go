// Package home owns the visual record of how far the user has come: a house that starts as one bare room.
// Pearls add rooms, furniture and medals to it, change how the app looks, and give permission to explore.
package home

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"slices"
	"strings"
	"sync"
	"time"

	"questline/core/config"
	"questline/core/event"
	"questline/core/ledger"
	"questline/core/offers"
	"questline/core/projects"
	"questline/core/settings"
	"questline/core/store"
	"questline/core/tags"
)

type Kind string

const (
	KindClass     Kind = "class"
	KindRoom      Kind = "room"
	KindFurniture Kind = "furniture"
	KindMedal     Kind = "medal"
	KindTheme     Kind = "theme"
	// KindExplore is only ever on offer. It is a permission, not a thing.
	KindExplore Kind = "explore"
)

type PursuitKind string

const (
	Hobby       PursuitKind = "hobby"
	SideProject PursuitKind = "project"
)

var (
	ErrUnknown  = errors.New("there is no such thing to unlock")
	ErrOwned    = errors.New("this is already yours")
	ErrNotOwned = errors.New("this isn't yours yet")
	ErrNoRoom   = errors.New("this belongs in a room you don't have yet")
	ErrPosition = errors.New("this doesn't fit in the room")
)

// Goal is what has to be done before something can be bought.
type Goal struct {
	Text string `json:"text"`
	Have int    `json:"have"`
	Goal int    `json:"goal"`
	Met  bool   `json:"met"`
}

// Was is the full price of something that is on offer, and 0 otherwise. It means the same everywhere.
type Room struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Price int64  `json:"price"`
	Was   int64  `json:"was"`
	Owned bool   `json:"owned"`
}

type Furniture struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Room  string `json:"room"`
	Art   string `json:"art"`
	Tier  int    `json:"tier"`
	Price int64  `json:"price"`
	Was   int64  `json:"was"`
	Needs *Goal  `json:"needs"`
	Owned bool   `json:"owned"`
	// Fixture is true for what came with the room.
	Fixture bool   `json:"fixture"`
	Place   Spot   `json:"place"`
	Glow    *Glow  `json:"glow"`
	Sky     string `json:"sky"`
}

type Medal struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Tier  int    `json:"tier"`
	Price int64  `json:"price"`
	Was   int64  `json:"was"`
	Needs *Goal  `json:"needs"`
	Owned bool   `json:"owned"`
	Story string `json:"story"`
}

type Theme struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Price int64  `json:"price"`
	Was   int64  `json:"was"`
	Owned bool   `json:"owned"`
	// Tokens is what makes up the look of a theme that was made up. The built-in ones have a stylesheet instead.
	Tokens map[string]string `json:"tokens"`
	Light  bool              `json:"light"`
}

// Pursuit is a hobby or side project that pearls gave permission to start.
type Pursuit struct {
	ID        int64       `json:"id"`
	Kind      PursuitKind `json:"kind"`
	Name      string      `json:"name"`
	StartedAt int64       `json:"startedAt"`
}

type ClassOffer struct {
	Price int64 `json:"price"`
	Owned bool  `json:"owned"`
}

// State is the whole house and everything it could still hold.
type State struct {
	// Permanent dungeon unlocks, excluded from discounts and chests.
	Classes      map[string]ClassOffer `json:"classes"`
	Rooms        []Room                `json:"rooms"`
	Furniture    []Furniture           `json:"furniture"`
	Medals       []Medal               `json:"medals"`
	Themes       []Theme               `json:"themes"`
	Pursuits     []Pursuit             `json:"pursuits"`
	ExplorePrice int64                 `json:"explorePrice"`
	ExploreWas   int64                 `json:"exploreWas"`
	// Offers are what is cheaper today and this week, wherever it is sold.
	Offers   []offers.Offer `json:"offers"`
	OffersOn bool           `json:"offersOn"`
	// MasteryOn is false while mastery rewards are switched off.
	MasteryOn bool `json:"masteryOn"`
	// SkillPrice is what another skill in the tree costs right now.
	SkillPrice int64       `json:"skillPrice"`
	UI         settings.UI `json:"ui"`

	// done is what all the needs were measured against.
	done record
}

type Service struct {
	db   *store.Store
	emit event.Emitter
	now  func() time.Time
	zone *time.Location

	// The catalog grows when the user approves something new, which can happen while it is being read.
	mu      sync.RWMutex
	catalog Catalog
	// drawn holds the pictures of approved things by name. The built-in ones are files.
	drawn map[string]string
}

func New(ctx context.Context, db *store.Store, emit event.Emitter) (*Service, error) {
	s := &Service{db: db, emit: emit, now: time.Now, zone: time.Local}
	return s, s.Reload(ctx)
}

// Art returns a picture by its name, and what kind of file it is.
func (s *Service) Art(name string) (picture []byte, mime string, ok bool) {
	s.mu.RLock()
	drawn, ok := s.drawn[name]
	s.mu.RUnlock()
	if ok {
		return []byte(drawn), "image/svg+xml", true
	}
	picture, err := fs.ReadFile(builtin, "art/"+name+".webp")
	return picture, "image/webp", err == nil
}

func (s *Service) State(ctx context.Context) (State, error) { return s.read(ctx, s.db) }

// Buy unlocks a dungeon class, a room, a medal, a theme or a piece of furniture for good.
func (s *Service) Buy(ctx context.Context, kind Kind, key string) (State, error) {
	return s.write(ctx, func(tx *sql.Tx, state State, now int64) error {
		price, err := state.offer(kind, key)
		if err != nil {
			return err
		}
		var id int64
		err = tx.QueryRowContext(ctx,
			`INSERT INTO unlocks (kind, item, price, bought_at) VALUES (?, ?, ?, ?) RETURNING id`, kind, key, price, now).Scan(&id)
		if err != nil {
			return fmt.Errorf("unlock: %w", err)
		}
		if err := offers.Take(ctx, tx, string(kind), key, s.now().In(s.zone)); err != nil {
			return err
		}
		return ledger.SpendPearls(ctx, tx, ledger.ForUnlock, id, price, now)
	})
}

// Move puts a piece of furniture somewhere else in its room. What it is fixed to never changes.
func (s *Service) Move(ctx context.Context, key string, x, y, z float64) (State, error) {
	return s.write(ctx, func(tx *sql.Tx, state State, _ int64) error {
		i := slices.IndexFunc(state.Furniture, func(f Furniture) bool { return f.Key == key })
		if i < 0 || !state.Furniture[i].Owned {
			return ErrNotOwned
		}
		if err := (Spot{state.Furniture[i].Place.On, x, y, z}).check(); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, `
			INSERT INTO placements (item, x, y, z) VALUES (?, ?, ?, ?)
			ON CONFLICT (item) DO UPDATE SET x = excluded.x, y = excluded.y, z = excluded.z`, key, x, y, z)
		if err != nil {
			return fmt.Errorf("move furniture: %w", err)
		}
		return nil
	})
}

// Wear pins on a medal that is owned. An empty one takes it off.
func (s *Service) Wear(ctx context.Context, key string) (State, error) {
	return s.write(ctx, func(tx *sql.Tx, state State, _ int64) error {
		if key != "" && !slices.ContainsFunc(state.Medals, func(m Medal) bool { return m.Key == key && m.Owned }) {
			return ErrNotOwned
		}
		return settings.EditUI(ctx, tx, func(ui *settings.UI) { ui.Medal = key })
	})
}

// UseTheme changes how the app looks to a theme that is owned.
func (s *Service) UseTheme(ctx context.Context, key string) (State, error) {
	return s.write(ctx, func(tx *sql.Tx, state State, _ int64) error {
		if !slices.ContainsFunc(state.Themes, func(t Theme) bool { return t.Key == key && t.Owned }) {
			return ErrNotOwned
		}
		return settings.EditUI(ctx, tx, func(ui *settings.UI) { ui.Theme = key })
	})
}

// Explore pays to start something new. A hobby takes root in the skill tree, and a side project joins the projects
// of a vertical, which means nothing for a hobby.
func (s *Service) Explore(ctx context.Context, kind PursuitKind, name string, vertical projects.Vertical) (State, error) {
	return s.write(ctx, func(tx *sql.Tx, state State, now int64) error {
		name = strings.TrimSpace(name)
		var tagID, projectID *int64
		var made int64
		var err error
		switch kind {
		case Hobby:
			tagID = &made
			made, err = tags.Plant(ctx, tx, name, now)
		case SideProject:
			projectID = &made
			made, err = projects.Add(ctx, tx, projects.Input{
				Title: name, Importance: config.SideProjectImportance, Status: projects.Indefinite, Vertical: vertical,
			}, now)
		default:
			err = ErrUnknown
		}
		if err != nil {
			return err
		}
		var id int64
		err = tx.QueryRowContext(ctx, `
			INSERT INTO pursuits (kind, name, price, tag_id, project_id, started_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
			kind, name, state.ExplorePrice, tagID, projectID, now).Scan(&id)
		if err != nil {
			return fmt.Errorf("start pursuit: %w", err)
		}
		if err := offers.Take(ctx, tx, string(KindExplore), "", s.now().In(s.zone)); err != nil {
			return err
		}
		return ledger.SpendPearls(ctx, tx, ledger.ForPursuit, id, state.ExplorePrice, now)
	})
}

// write makes a change based on the current state and returns the new one.
func (s *Service) write(ctx context.Context, change func(tx *sql.Tx, state State, now int64) error) (State, error) {
	var after State
	err := ledger.Apply(ctx, s.db, s.emit, func(tx *sql.Tx) (*event.Award, error) {
		before, err := s.read(ctx, tx)
		if err != nil {
			return nil, err
		}
		if err := change(tx, before, s.now().UnixMilli()); err != nil {
			return nil, err
		}
		after, err = s.read(ctx, tx)
		return nil, err
	})
	return after, err
}

// offer returns the price of something that can be bought now.
func (s *State) offer(kind Kind, key string) (int64, error) {
	check := func(owned bool, needs *Goal, price int64) (int64, error) {
		if owned {
			return 0, ErrOwned
		}
		if needs != nil && !needs.Met {
			return 0, fmt.Errorf("first: %s", strings.ToLower(needs.Text[:1])+needs.Text[1:])
		}
		return price, nil
	}
	switch kind {
	case KindClass:
		if c, ok := s.Classes[key]; ok {
			return check(c.Owned, nil, c.Price)
		}
	case KindRoom:
		for _, r := range s.Rooms {
			if r.Key == key {
				return check(r.Owned, nil, r.Price)
			}
		}
	case KindFurniture:
		for _, f := range s.Furniture {
			if f.Key == key && !f.Fixture {
				if !slices.ContainsFunc(s.Rooms, func(r Room) bool { return r.Key == f.Room && r.Owned }) {
					return 0, ErrNoRoom
				}
				return check(f.Owned, f.Needs, f.Price)
			}
		}
	case KindMedal:
		for _, m := range s.Medals {
			if m.Key == key {
				return check(m.Owned, m.Needs, m.Price)
			}
		}
	case KindTheme:
		for _, t := range s.Themes {
			if t.Key == key {
				return check(t.Owned, nil, t.Price)
			}
		}
	}
	return 0, ErrUnknown
}

// classes are those that aren't there from the start: the wizard, and whatever the robot made and the user approved.
func classes(ctx context.Context, q store.Querier) ([]string, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT DISTINCT 'made-' || iif(json_extract(content, '$.key') > 0, json_extract(content, '$.key'), id)
		FROM ideas WHERE kind = 'class' AND approved = 1`)
	if err != nil {
		return nil, fmt.Errorf("read classes: %w", err)
	}
	defer rows.Close()
	list := []string{"wizard"}
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil {
			return nil, err
		}
		list = append(list, key)
	}
	return list, rows.Err()
}

func (s *Service) read(ctx context.Context, q store.Querier) (State, error) {
	state := State{Rooms: []Room{}, Furniture: []Furniture{}, Medals: []Medal{}, Themes: []Theme{}}
	catalog := s.whole()
	current, err := offers.Current(ctx, q, s.now().In(s.zone))
	if err != nil {
		return state, err
	}
	state.Offers, state.OffersOn, state.MasteryOn = current, config.OffersOn, config.MasteryOn
	priced := func(kind Kind, key string, full int64) (price, was int64) {
		if percent := offers.Percent(current, string(kind), key); percent > 0 && full > 0 {
			return config.Discounted(full, percent), full
		}
		return full, 0
	}
	state.ExplorePrice, state.ExploreWas = priced(KindExplore, "", config.ExplorePrice)
	owned, err := unlocked(ctx, q)
	if err != nil {
		return state, err
	}
	state.Classes = map[string]ClassOffer{}
	classes, err := classes(ctx, q)
	if err != nil {
		return state, err
	}
	for _, key := range classes {
		state.Classes[key] = ClassOffer{Price: config.ClassPrice, Owned: owned[unlock{KindClass, key}]}
	}
	done, err := readRecord(ctx, q, s.zone)
	if err != nil {
		return state, err
	}

	// The first room in the catalog is where everybody starts.
	rooms := 0
	hasRoom := map[string]bool{}
	for i, r := range catalog.Rooms {
		if i == 0 || owned[unlock{KindRoom, r.Key}] {
			hasRoom[r.Key] = true
			rooms++
		}
	}
	for _, r := range catalog.Rooms {
		room := Room{Key: r.Key, Name: r.Name, Owned: hasRoom[r.Key]}
		if !room.Owned {
			room.Price, room.Was = priced(KindRoom, r.Key, config.RoomPrice(rooms))
		}
		state.Rooms = append(state.Rooms, room)
	}
	bought := map[string]int{}
	for _, f := range catalog.Furniture {
		if owned[unlock{KindFurniture, f.Key}] {
			bought[f.Room]++
			done.counts[MetricFurniture]++
		}
	}
	done.counts[MetricRooms] = rooms

	state.done = done
	spots, err := placements(ctx, q)
	if err != nil {
		return state, err
	}
	for _, f := range catalog.Furniture {
		fixture := f.Tier == 0
		piece := Furniture{
			Key: f.Key, Name: f.Name, Room: f.Room, Art: f.art(), Tier: f.Tier, Needs: done.goal(f.Needs),
			Fixture: fixture, Owned: owned[unlock{KindFurniture, f.Key}] || fixture && hasRoom[f.Room], Place: f.Place, Glow: f.Glow, Sky: f.Sky,
		}
		piece.Price, piece.Was = priced(KindFurniture, f.Key, config.TierPrices[f.Tier])
		if f.Until > 0 && bought[f.Room] >= f.Until {
			continue
		}
		if at, ok := spots[f.Key]; ok {
			piece.Place.X, piece.Place.Y, piece.Place.Z = at.X, at.Y, at.Z
		}
		state.Furniture = append(state.Furniture, piece)
	}
	for _, m := range catalog.Medals {
		medal := Medal{Key: m.Key, Name: m.Name, Tier: m.Tier, Story: m.Story, Needs: done.goal(m.Needs), Owned: owned[unlock{KindMedal, m.Key}]}
		medal.Price, medal.Was = priced(KindMedal, m.Key, config.TierPrices[m.Tier])
		state.Medals = append(state.Medals, medal)
	}
	for _, t := range themes {
		theme := Theme{Key: t.key, Name: t.name, Owned: t.price == 0 || owned[unlock{KindTheme, t.key}]}
		theme.Price, theme.Was = priced(KindTheme, t.key, t.price)
		state.Themes = append(state.Themes, theme)
	}
	for _, key := range catalog.themeKeys {
		t := catalog.Themes[key]
		theme := Theme{Key: key, Name: t.Name, Owned: owned[unlock{KindTheme, key}], Light: t.Look.Light, Tokens: t.tokens(key)}
		theme.Price, theme.Was = priced(KindTheme, key, config.TierPrices[t.Tier])
		state.Themes = append(state.Themes, theme)
	}

	if state.Pursuits, err = pursuits(ctx, q); err != nil {
		return state, err
	}
	if state.SkillPrice, err = tags.Price(ctx, q); err != nil {
		return state, err
	}
	state.UI, err = settings.ReadUI(ctx, q)
	return state, err
}

type unlock struct {
	kind Kind
	item string
}

func unlocked(ctx context.Context, q store.Querier) (map[unlock]bool, error) {
	rows, err := q.QueryContext(ctx, `SELECT kind, item FROM unlocks`)
	if err != nil {
		return nil, fmt.Errorf("read unlocks: %w", err)
	}
	defer rows.Close()
	owned := map[unlock]bool{}
	for rows.Next() {
		var u unlock
		if err := rows.Scan(&u.kind, &u.item); err != nil {
			return nil, err
		}
		owned[u] = true
	}
	return owned, rows.Err()
}

func placements(ctx context.Context, q store.Querier) (map[string]Spot, error) {
	rows, err := q.QueryContext(ctx, `SELECT item, x, y, z FROM placements`)
	if err != nil {
		return nil, fmt.Errorf("read placements: %w", err)
	}
	defer rows.Close()
	spots := map[string]Spot{}
	for rows.Next() {
		var item string
		var at Spot
		if err := rows.Scan(&item, &at.X, &at.Y, &at.Z); err != nil {
			return nil, err
		}
		spots[item] = at
	}
	return spots, rows.Err()
}

func pursuits(ctx context.Context, q store.Querier) ([]Pursuit, error) {
	rows, err := q.QueryContext(ctx, `SELECT id, kind, name, started_at FROM pursuits ORDER BY id`)
	if err != nil {
		return nil, fmt.Errorf("read pursuits: %w", err)
	}
	defer rows.Close()
	list := []Pursuit{}
	for rows.Next() {
		var p Pursuit
		if err := rows.Scan(&p.ID, &p.Kind, &p.Name, &p.StartedAt); err != nil {
			return nil, err
		}
		list = append(list, p)
	}
	return list, rows.Err()
}
