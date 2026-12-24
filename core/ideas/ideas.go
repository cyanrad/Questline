// Package ideas lets the agent suggest new things to earn. It writes suggestions and nothing else: what it
// comes up with is checked, kept apart, and only becomes real when the user approves it.
package ideas

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
	"sync"
	"time"

	"questline/core/agent"
	"questline/core/config"
	"questline/core/event"
	"questline/core/home"
	"questline/core/mastery"
	"questline/core/rewards"
	"questline/core/store"
)

type Kind string

const (
	Reward    Kind = "reward"
	Mastery   Kind = "mastery"
	Furniture Kind = "furniture"
	Medal     Kind = "medal"
)

const (
	// BuiltIn is the source of what didn't come from a model.
	BuiltIn = "built-in"
	// The model gets this long for everything, including one more try.
	patience = 8 * time.Minute
	attempts = 2

	maxRemark = 300
)

var (
	ErrBusy     = errors.New("it is still thinking about the last one")
	ErrNotFound = errors.New("this idea is gone")
	ErrAsk      = errors.New("there is nothing like that to ask for")
	ErrSkills   = errors.New("make a skill first")
)

// Ask is what the user wants ideas for.
type Ask struct {
	Kind Kind `json:"kind"`
	// Currency is only for rewards, Room only for furniture, and TagID, if it isn't 0, only for mastery.
	Currency rewards.Currency `json:"currency"`
	Room     string           `json:"room"`
	TagID    int64            `json:"tagId"`
	// Remark is what the user has to say about it.
	Remark string `json:"remark"`
	// Again is an idea to do over, following the remark.
	Again int64 `json:"again"`
}

// Idea is one suggestion. Only what belongs to its kind is set.
type Idea struct {
	ID        int64           `json:"id"`
	Kind      Kind            `json:"kind"`
	Source    string          `json:"source"`
	Reward    *rewards.Input  `json:"reward"`
	Mastery   *MasteryIdea    `json:"mastery"`
	Furniture *home.Furniture `json:"furniture"`
	Medal     *home.Medal     `json:"medal"`
}

type MasteryIdea struct {
	mastery.Input
	Skill  string `json:"skill"`
	Pearls int64  `json:"pearls"`
}

type State struct {
	Ideas []Idea `json:"ideas"`
	// Busy is what is being worked on, if anything.
	Busy *Ask `json:"busy"`
	// Trouble is what went wrong with the last ask, and TroubleKind what that was for.
	Trouble     string `json:"trouble"`
	TroubleKind Kind   `json:"troubleKind"`
}

// Asker is whoever answers prompts. It is an agent.Agent, except in tests.
type Asker interface {
	Ask(ctx context.Context, prompt string, schema json.RawMessage) (json.RawMessage, agent.Provider, error)
}

type Service struct {
	db    *store.Store
	home  *home.Service
	asker Asker
	emit  event.Emitter
	now   func() time.Time
	// roll returns a number from 0 up to n.
	roll func(n int) int

	mu          sync.Mutex
	busy        *Ask
	cancel      context.CancelFunc
	trouble     string
	troubleKind Kind
	working     sync.WaitGroup
}

func New(db *store.Store, house *home.Service, asker Asker, emit event.Emitter) *Service {
	return &Service{db: db, home: house, asker: asker, emit: emit, now: time.Now, roll: rand.IntN}
}

func (s *Service) State(ctx context.Context) (State, error) {
	s.mu.Lock()
	state := State{Busy: s.busy, Trouble: s.trouble, TroubleKind: s.troubleKind}
	s.mu.Unlock()
	var err error
	state.Ideas, err = s.list(ctx)
	return state, err
}

// Ask starts to look for ideas and returns right away. What comes of it is announced with event.Ideas.
func (s *Service) Ask(ctx context.Context, ask Ask) (State, error) {
	ask.Remark = strings.TrimSpace(ask.Remark)
	if r := []rune(ask.Remark); len(r) > maxRemark {
		ask.Remark = string(r[:maxRemark])
	}
	job, err := s.prepare(ctx, ask)
	if err != nil {
		return State{}, err
	}
	s.mu.Lock()
	if s.busy != nil {
		s.mu.Unlock()
		return State{}, ErrBusy
	}
	// It outlives the call, but not the app.
	work, cancel := context.WithTimeout(context.WithoutCancel(ctx), patience)
	s.busy, s.cancel, s.trouble, s.troubleKind = &ask, cancel, "", ""
	s.working.Add(1)
	s.mu.Unlock()

	go func() {
		defer s.working.Done()
		defer cancel()
		err := s.work(work, job)
		s.mu.Lock()
		s.busy = nil
		switch {
		case errors.Is(err, context.DeadlineExceeded):
			s.trouble, s.troubleKind = "it took too long", ask.Kind
		case err != nil && !errors.Is(err, context.Canceled):
			s.trouble, s.troubleKind = err.Error(), ask.Kind
		}
		s.mu.Unlock()
		if state, err := s.State(context.WithoutCancel(work)); err == nil {
			s.emit(event.Ideas, state)
		}
	}()
	return s.State(ctx)
}

// Stop gives up on what is being worked on.
func (s *Service) Stop() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.busy != nil {
		s.cancel()
	}
}

// Close stops, and waits until nothing uses the database any more.
func (s *Service) Close() {
	s.Stop()
	s.working.Wait()
}

// work asks the model until its answer holds, and writes down what came of it.
func (s *Service) work(ctx context.Context, j job) error {
	prompt := j.prompt
	var trouble error
	for range attempts {
		answer, by, err := s.asker.Ask(ctx, prompt, j.schema)
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if err != nil {
			trouble = err
			break
		}
		drafts, err := j.read(ctx, answer)
		if err == nil {
			return s.keep(ctx, j, drafts, string(by))
		}
		trouble = fmt.Errorf("the idea didn't work out: %w", err)
		prompt = j.prompt + "\n\nYour last answer was refused, because " + err.Error() + ". Answer again, with that fixed."
	}
	if j.spare == nil {
		return trouble
	}
	drafts, err := j.spare(ctx)
	if err != nil {
		return err
	}
	if len(drafts) == 0 {
		return trouble
	}
	if err := s.keep(ctx, j, drafts, BuiltIn); err != nil {
		return err
	}
	return trouble
}

// draft is an idea that passed every check.
type draft struct {
	content any
	art     string
}

// keep writes ideas down. Those that they take the place of are turned down.
func (s *Service) keep(ctx context.Context, j job, drafts []draft, source string) error {
	return s.db.Tx(ctx, func(tx *sql.Tx) error {
		open, err := records(ctx, tx, `WHERE decided_at IS NULL`)
		if err != nil {
			return err
		}
		now := s.now().UnixMilli()
		for _, r := range open {
			if j.replaces(r) {
				if err := decide(ctx, tx, r.id, false, now); err != nil {
					return err
				}
			}
		}
		for _, d := range drafts {
			content, err := json.Marshal(d.content)
			if err != nil {
				return err
			}
			_, err = tx.ExecContext(ctx, `INSERT INTO ideas (kind, source, content, art, created_at) VALUES (?, ?, ?, ?, ?)`,
				j.ask.Kind, source, string(content), d.art, now)
			if err != nil {
				return fmt.Errorf("keep idea: %w", err)
			}
		}
		return nil
	})
}

// Approve makes an idea real. From here on it follows the same rules as everything the user makes.
func (s *Service) Approve(ctx context.Context, id int64) (State, error) {
	grown := false
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		r, err := s.open(ctx, tx, id)
		if err != nil {
			return err
		}
		now := s.now()
		switch r.kind {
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
		case Medal:
			var c home.MedalEntry
			if err := json.Unmarshal(r.content, &c); err != nil {
				return err
			}
			grown = true
			err = s.create(ctx, tx, home.KindMedal, c.Name, c, r.art, now)
		}
		if err != nil {
			return err
		}
		return decide(ctx, tx, id, true, now.UnixMilli())
	})
	if err != nil {
		return State{}, err
	}
	if grown {
		if err := s.home.Reload(ctx); err != nil {
			return State{}, err
		}
	}
	return s.State(ctx)
}

func (s *Service) create(ctx context.Context, tx *sql.Tx, kind home.Kind, name string, entry any, art string, now time.Time) error {
	raw, err := json.Marshal(entry)
	if err != nil {
		return err
	}
	_, err = s.home.Create(ctx, tx, kind, name, raw, art, now.UnixMilli())
	return err
}

// Dismiss turns an idea down. The agent is told not to come up with it again.
func (s *Service) Dismiss(ctx context.Context, id int64) (State, error) {
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		if _, err := s.open(ctx, tx, id); err != nil {
			return err
		}
		return decide(ctx, tx, id, false, s.now().UnixMilli())
	})
	if err != nil {
		return State{}, err
	}
	return s.State(ctx)
}

// Art returns the drawing of an idea.
func (s *Service) Art(ctx context.Context, id int64) (string, error) {
	var art string
	err := s.db.QueryRowContext(ctx, `SELECT art FROM ideas WHERE id = ? AND art <> ''`, id).Scan(&art)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	return art, err
}

type record struct {
	id      int64
	kind    Kind
	source  string
	content json.RawMessage
	art     string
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
	rows, err := q.QueryContext(ctx, `SELECT id, kind, source, content, art FROM ideas `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("read ideas: %w", err)
	}
	defer rows.Close()
	var list []record
	for rows.Next() {
		var r record
		var content string
		if err := rows.Scan(&r.id, &r.kind, &r.source, &content, &r.art); err != nil {
			return nil, err
		}
		r.content = json.RawMessage(content)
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

// list returns every open idea in the form in which the user would see the real thing.
func (s *Service) list(ctx context.Context) ([]Idea, error) {
	open, err := records(ctx, s.db, `WHERE decided_at IS NULL ORDER BY id`)
	if err != nil {
		return nil, err
	}
	list := []Idea{}
	if len(open) == 0 {
		return list, nil
	}
	house, err := s.home.State(ctx)
	if err != nil {
		return nil, err
	}
	for _, r := range open {
		idea := Idea{ID: r.id, Kind: r.kind, Source: r.source}
		key := fmt.Sprintf("idea-%d", r.id)
		switch r.kind {
		case Reward:
			err = json.Unmarshal(r.content, &idea.Reward)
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
func refused(ctx context.Context, q store.Querier, kind Kind) ([]string, error) {
	found, err := records(ctx, q, `WHERE decided_at IS NOT NULL AND approved = 0 AND kind = ? ORDER BY decided_at DESC, id DESC LIMIT 40`, kind)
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

// furnitureContent keeps the shapes as they were drawn, so that they can be drawn over.
type furnitureContent struct {
	home.FurnitureEntry
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Shapes string `json:"shapes"`
}

func (s *Service) seed() int { return 1 + s.roll(9999) }
