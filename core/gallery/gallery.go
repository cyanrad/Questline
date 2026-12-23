// Package gallery owns the visual record of how far the user has come. Pearls fill it with artifacts,
// titles, themes and the hobbies and side projects the user set out on.
package gallery

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"questline/core/config"
	"questline/core/event"
	"questline/core/ledger"
	"questline/core/projects"
	"questline/core/settings"
	"questline/core/store"
	"questline/core/tags"
)

type Kind string

const (
	KindArtifact Kind = "artifact"
	KindTitle    Kind = "title"
	KindTheme    Kind = "theme"
)

type PursuitKind string

const (
	Hobby       PursuitKind = "hobby"
	SideProject PursuitKind = "project"
)

var (
	ErrUnknown   = errors.New("the gallery doesn't have this")
	ErrOwned     = errors.New("this is already yours")
	ErrNotOwned  = errors.New("this isn't yours yet")
	ErrFunds     = errors.New("you don't have enough pearls yet")
	ErrUnearned  = errors.New("your skills haven't earned this title yet")
	ErrPosition  = errors.New("there is no such stand yet")
	ErrConcluded = errors.New("this has already come to an end")
	ErrTooSoon   = fmt.Errorf("give it at least %d days", int(config.MinPursuit.Hours()/24))
)

type Artifact struct {
	Key    string        `json:"key"`
	Name   string        `json:"name"`
	Rarity config.Rarity `json:"rarity"`
	Price  int64         `json:"price"`
	// Position is the stand it is on, or nil if it isn't owned.
	Position *int `json:"position"`
}

type Title struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Icon  string `json:"icon"`
	Price int64  `json:"price"`
	// It takes this many skills at this level.
	Skills int `json:"skills"`
	Level  int `json:"level"`
	// Progress goes from 0 to 1.
	Progress float64 `json:"progress"`
	Earned   bool    `json:"earned"`
	Owned    bool    `json:"owned"`
}

type Theme struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Price int64  `json:"price"`
	Owned bool   `json:"owned"`
}

// Pursuit is a hobby or side project that pearls gave permission to start.
type Pursuit struct {
	ID        int64       `json:"id"`
	Kind      PursuitKind `json:"kind"`
	Name      string      `json:"name"`
	StartedAt int64       `json:"startedAt"`
	EndedAt   *int64      `json:"endedAt"`
	// EndsFrom is the earliest it can be ended.
	EndsFrom int64 `json:"endsFrom"`
}

// State is the whole gallery and everything it could still hold.
type State struct {
	// Rooms has the number of stands in each open room.
	Rooms        []int       `json:"rooms"`
	Artifacts    []Artifact  `json:"artifacts"`
	Titles       []Title     `json:"titles"`
	Themes       []Theme     `json:"themes"`
	Pursuits     []Pursuit   `json:"pursuits"`
	ExplorePrice int64       `json:"explorePrice"`
	UI           settings.UI `json:"ui"`
}

type Service struct {
	db   *store.Store
	emit event.Emitter
	now  func() time.Time
}

func New(db *store.Store, emit event.Emitter) *Service {
	return &Service{db: db, emit: emit, now: time.Now}
}

func (s *Service) State(ctx context.Context) (State, error) { return read(ctx, s.db) }

// Buy unlocks an artifact, title or theme for good. Artifacts go on the first free stand.
func (s *Service) Buy(ctx context.Context, kind Kind, key string) (State, error) {
	return s.write(ctx, func(tx *sql.Tx, state State, now int64) error {
		price, err := state.offer(kind, key)
		if err != nil {
			return err
		}
		if err := afford(ctx, tx, price); err != nil {
			return err
		}
		var position *int
		if kind == KindArtifact {
			free := state.freeStand()
			position = &free
		}
		var id int64
		err = tx.QueryRowContext(ctx,
			`INSERT INTO unlocks (kind, item, price, position, bought_at) VALUES (?, ?, ?, ?, ?) RETURNING id`,
			kind, key, price, position, now).Scan(&id)
		if err != nil {
			return fmt.Errorf("unlock: %w", err)
		}
		return ledger.Spend(ctx, tx, ledger.Unlock, id, "pearl", price, now)
	})
}

// Place moves an artifact to a stand, swapping it with whatever is there.
func (s *Service) Place(ctx context.Context, key string, position int) (State, error) {
	return s.write(ctx, func(tx *sql.Tx, state State, _ int64) error {
		if position < 0 || position >= state.stands() {
			return ErrPosition
		}
		at := func(match func(Artifact) bool) *Artifact {
			i := slices.IndexFunc(state.Artifacts, func(a Artifact) bool { return a.Position != nil && match(a) })
			if i < 0 {
				return nil
			}
			return &state.Artifacts[i]
		}
		moved := at(func(a Artifact) bool { return a.Key == key })
		if moved == nil {
			return ErrNotOwned
		}
		if *moved.Position == position {
			return nil
		}
		other := at(func(a Artifact) bool { return *a.Position == position })
		if other != nil {
			// No two artifacts may ever share a stand, so one steps aside first.
			if err := move(ctx, tx, other.Key, -1); err != nil {
				return err
			}
		}
		if err := move(ctx, tx, key, position); err != nil {
			return err
		}
		if other != nil {
			return move(ctx, tx, other.Key, *moved.Position)
		}
		return nil
	})
}

func move(ctx context.Context, tx *sql.Tx, key string, position int) error {
	_, err := tx.ExecContext(ctx, `UPDATE unlocks SET position = ? WHERE kind = ? AND item = ?`, position, KindArtifact, key)
	if err != nil {
		return fmt.Errorf("move artifact: %w", err)
	}
	return nil
}

// Wear puts on a title that is owned. An empty one takes it off.
func (s *Service) Wear(ctx context.Context, key string) (State, error) {
	return s.write(ctx, func(tx *sql.Tx, state State, _ int64) error {
		if key != "" && !slices.ContainsFunc(state.Titles, func(t Title) bool { return t.Key == key && t.Owned }) {
			return ErrNotOwned
		}
		return settings.EditUI(ctx, tx, func(ui *settings.UI) { ui.Title = key })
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

// Explore pays to start something new. A hobby takes root in the skill tree, and a side project joins the projects.
func (s *Service) Explore(ctx context.Context, kind PursuitKind, name string) (State, error) {
	return s.write(ctx, func(tx *sql.Tx, state State, now int64) error {
		if err := afford(ctx, tx, state.ExplorePrice); err != nil {
			return err
		}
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
			made, err = projects.Add(ctx, tx, projects.Input{Title: name, Importance: config.SideProjectImportance, Status: projects.Indefinite}, now)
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
		return ledger.Spend(ctx, tx, ledger.Pursuit, id, "pearl", state.ExplorePrice, now)
	})
}

// Conclude puts out a pursuit's lantern, which makes the next one cheaper. Its skill or project stays.
func (s *Service) Conclude(ctx context.Context, id int64) (State, error) {
	return s.write(ctx, func(tx *sql.Tx, state State, now int64) error {
		i := slices.IndexFunc(state.Pursuits, func(p Pursuit) bool { return p.ID == id })
		switch {
		case i < 0:
			return ErrUnknown
		case state.Pursuits[i].EndedAt != nil:
			return ErrConcluded
		case now < state.Pursuits[i].EndsFrom:
			return ErrTooSoon
		}
		if _, err := tx.ExecContext(ctx, `UPDATE pursuits SET ended_at = ? WHERE id = ?`, now, id); err != nil {
			return fmt.Errorf("end pursuit: %w", err)
		}
		return nil
	})
}

// write makes a change based on the current state and returns the new one.
func (s *Service) write(ctx context.Context, change func(tx *sql.Tx, state State, now int64) error) (State, error) {
	var after State
	err := ledger.Apply(ctx, s.db, s.emit, func(tx *sql.Tx) (*event.Award, error) {
		before, err := read(ctx, tx)
		if err != nil {
			return nil, err
		}
		if err := change(tx, before, s.now().UnixMilli()); err != nil {
			return nil, err
		}
		after, err = read(ctx, tx)
		return nil, err
	})
	return after, err
}

func afford(ctx context.Context, tx *sql.Tx, price int64) error {
	b, err := ledger.ReadBalances(ctx, tx)
	if err != nil {
		return err
	}
	if b.Pearls < price {
		return ErrFunds
	}
	return nil
}

// offer returns the price of something that can be bought now.
func (s *State) offer(kind Kind, key string) (int64, error) {
	switch kind {
	case KindArtifact:
		for _, a := range s.Artifacts {
			if a.Key == key {
				return a.Price, taken(a.Position != nil)
			}
		}
	case KindTitle:
		for _, t := range s.Titles {
			if t.Key == key {
				if !t.Owned && !t.Earned {
					return 0, ErrUnearned
				}
				return t.Price, taken(t.Owned)
			}
		}
	case KindTheme:
		for _, t := range s.Themes {
			if t.Key == key {
				return t.Price, taken(t.Owned)
			}
		}
	}
	return 0, ErrUnknown
}

func taken(owned bool) error {
	if owned {
		return ErrOwned
	}
	return nil
}

func (s *State) stands() int {
	n := 0
	for _, size := range s.Rooms {
		n += size
	}
	return n
}

// freeStand returns the first empty stand. There always is one, because a room opens as soon as the rest are full.
func (s *State) freeStand() int {
	used := map[int]bool{}
	for _, a := range s.Artifacts {
		if a.Position != nil {
			used[*a.Position] = true
		}
	}
	n := 0
	for used[n] {
		n++
	}
	return n
}

func read(ctx context.Context, q store.Querier) (State, error) {
	state := State{Artifacts: []Artifact{}, Titles: []Title{}, Themes: []Theme{}}
	owned, positions, err := unlocked(ctx, q)
	if err != nil {
		return state, err
	}
	for _, a := range artifacts {
		artifact := Artifact{Key: a.key, Name: a.name, Rarity: a.rarity, Price: config.ArtifactPrices[a.rarity]}
		if position, ok := positions[a.key]; ok {
			artifact.Position = &position
		}
		state.Artifacts = append(state.Artifacts, artifact)
	}
	state.Rooms = config.Rooms(len(positions), len(artifacts))

	skills, err := ledger.ReadSkills(ctx, q)
	if err != nil {
		return state, err
	}
	var levels []int
	for _, skill := range skills {
		levels = append(levels, config.LevelFor(skill.XP).Level)
	}
	slices.SortFunc(levels, func(a, b int) int { return b - a })
	for _, t := range titles {
		progress := progress(levels, t.skills, t.level)
		state.Titles = append(state.Titles, Title{
			Key: t.key, Name: t.name, Icon: t.icon, Price: t.price, Skills: t.skills, Level: t.level,
			Progress: progress, Earned: progress == 1, Owned: owned[unlock{KindTitle, t.key}],
		})
	}
	for _, t := range themes {
		state.Themes = append(state.Themes, Theme{Key: t.key, Name: t.name, Price: t.price, Owned: t.price == 0 || owned[unlock{KindTheme, t.key}]})
	}

	if state.Pursuits, err = pursuits(ctx, q); err != nil {
		return state, err
	}
	active := 0
	for _, p := range state.Pursuits {
		if p.EndedAt == nil {
			active++
		}
	}
	state.ExplorePrice = config.ExploreCost(active)
	state.UI, err = settings.ReadUI(ctx, q)
	return state, err
}

// progress tells how close the best skills are to a number of them being at a level. Levels go from high to low.
func progress(levels []int, skills, level int) float64 {
	have := 0
	for _, l := range levels[:min(skills, len(levels))] {
		have += min(l, level)
	}
	return float64(have) / float64(skills*level)
}

type unlock struct {
	kind Kind
	item string
}

func unlocked(ctx context.Context, q store.Querier) (map[unlock]bool, map[string]int, error) {
	rows, err := q.QueryContext(ctx, `SELECT kind, item, position FROM unlocks`)
	if err != nil {
		return nil, nil, fmt.Errorf("read unlocks: %w", err)
	}
	defer rows.Close()
	owned, positions := map[unlock]bool{}, map[string]int{}
	for rows.Next() {
		var u unlock
		var position *int
		if err := rows.Scan(&u.kind, &u.item, &position); err != nil {
			return nil, nil, err
		}
		owned[u] = true
		if position != nil {
			positions[u.item] = *position
		}
	}
	return owned, positions, rows.Err()
}

func pursuits(ctx context.Context, q store.Querier) ([]Pursuit, error) {
	rows, err := q.QueryContext(ctx, `SELECT id, kind, name, started_at, ended_at FROM pursuits ORDER BY id`)
	if err != nil {
		return nil, fmt.Errorf("read pursuits: %w", err)
	}
	defer rows.Close()
	list := []Pursuit{}
	for rows.Next() {
		var p Pursuit
		if err := rows.Scan(&p.ID, &p.Kind, &p.Name, &p.StartedAt, &p.EndedAt); err != nil {
			return nil, err
		}
		p.EndsFrom = p.StartedAt + config.MinPursuit.Milliseconds()
		list = append(list, p)
	}
	return list, rows.Err()
}
