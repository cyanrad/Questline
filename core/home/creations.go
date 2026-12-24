package home

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"sync"

	"questline/core/config"
	"questline/core/offers"
	"questline/core/store"
)

// whole returns the catalog as it is now.
func (s *Service) whole() Catalog {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.catalog
}

// Reload puts the catalog together from what is built in and what the user approved.
func (s *Service) Reload(ctx context.Context) error {
	catalog, err := Load(builtin)
	if err != nil {
		return err
	}
	drawn := map[string]string{}
	rows, err := s.db.QueryContext(ctx, `SELECT key, kind, entry, art FROM creations ORDER BY created_at, key`)
	if err != nil {
		return fmt.Errorf("read creations: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var key, entry, art string
		var kind Kind
		if err := rows.Scan(&key, &kind, &entry, &art); err != nil {
			return err
		}
		grown, name, err := catalog.with(kind, key, []byte(entry))
		if err != nil {
			// A later version may be stricter. One bad piece must not keep the house shut.
			continue
		}
		catalog, drawn[name] = grown, art
	}
	if err := rows.Err(); err != nil {
		return err
	}
	s.mu.Lock()
	s.catalog, s.drawn = catalog, drawn
	s.mu.Unlock()
	return nil
}

// with returns the catalog with one more entry in it, and the name of the picture that the entry needs.
func (c Catalog) with(kind Kind, key string, entry []byte) (Catalog, string, error) {
	single := Catalog{Rooms: c.Rooms}
	name := key
	switch kind {
	case KindFurniture:
		var f FurnitureEntry
		if err := json.Unmarshal(entry, &f); err != nil {
			return c, "", err
		}
		// What only makes sense for built-in pieces is left out.
		f.Key, f.Art, f.Sky, f.Until = key, "", "", 0
		if f.Tier == 0 {
			return c, "", errors.New("furniture has to cost something")
		}
		single.Furniture = []FurnitureEntry{f}
		c.Furniture = append(slices.Clone(c.Furniture), f)
	case KindMedal:
		var m MedalEntry
		if err := json.Unmarshal(entry, &m); err != nil {
			return c, "", err
		}
		m.Key = key
		name = "medal-" + key
		single.Medals = []MedalEntry{m}
		c.Medals = append(slices.Clone(c.Medals), m)
	default:
		return c, "", ErrUnknown
	}
	return c, name, single.check(func(string) bool { return true })
}

// CheckCreation tells whether an entry could join the catalog.
func (s *Service) CheckCreation(kind Kind, entry []byte) error {
	_, _, err := s.whole().with(kind, "my-check", entry)
	return err
}

var notInKey = regexp.MustCompile(`[^a-z0-9]+`)

// Create adds an approved piece of furniture or medal to the catalog for good. Reload shows it afterward.
func (s *Service) Create(ctx context.Context, tx *sql.Tx, kind Kind, name string, entry []byte, art string, now int64) (string, error) {
	if err := s.CheckCreation(kind, entry); err != nil {
		return "", err
	}
	slug := strings.Trim(notInKey.ReplaceAllString(strings.ToLower(name), "-"), "-")
	key := strings.Trim("my-"+slug, "-")
	var taken int
	if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM creations WHERE key = ?1 OR key GLOB ?1 || '-[0-9]*'`, key).Scan(&taken); err != nil {
		return "", fmt.Errorf("name creation: %w", err)
	}
	if taken > 0 || slug == "" {
		key = fmt.Sprintf("%s-%d", key, taken+2)
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO creations (key, kind, entry, art, created_at) VALUES (?, ?, ?, ?, ?)`, key, kind, string(entry), art, now); err != nil {
		return "", fmt.Errorf("add to the catalog: %w", err)
	}
	return key, nil
}

// Names lists what everything of a kind is called, so that nothing is made twice.
func (s *Service) Names(kind Kind, room string) []string {
	var names []string
	c := s.whole()
	if kind == KindMedal {
		for _, m := range c.Medals {
			names = append(names, m.Name)
		}
	}
	for _, f := range c.Furniture {
		if kind == KindFurniture && f.Room == room && f.Tier > 0 {
			names = append(names, f.Name)
		}
	}
	return names
}

// RoomName returns what a room is called, or nothing if there is no such room.
func (s *Service) RoomName(key string) string {
	for _, r := range s.whole().Rooms {
		if r.Key == key {
			return r.Name
		}
	}
	return ""
}

// Winnable is something that the user could buy now, and so could also win.
type Winnable struct {
	Kind   Kind
	Key    string
	Rarity config.Rarity
}

// Winnable lists furniture, medals and themes that a chest may hold. What still has to be earned isn't among them.
func (s *Service) Winnable(ctx context.Context, q store.Querier) ([]Winnable, error) {
	state, err := s.read(ctx, q)
	if err != nil {
		return nil, err
	}
	list := []Winnable{}
	for _, f := range state.Furniture {
		if _, err := state.offer(KindFurniture, f.Key); err == nil {
			list = append(list, Winnable{KindFurniture, f.Key, config.RarityOfTier(f.Tier)})
		}
	}
	for _, m := range state.Medals {
		if _, err := state.offer(KindMedal, m.Key); err == nil {
			list = append(list, Winnable{KindMedal, m.Key, config.RarityOfTier(m.Tier)})
		}
	}
	for _, t := range state.Themes {
		if !t.Owned {
			list = append(list, Winnable{KindTheme, t.Key, config.RarityOfPearls(max(t.Price, t.Was))})
		}
	}
	return list, nil
}

// Give unlocks something that came out of a chest. The price is what the chest cost.
func Give(ctx context.Context, tx *sql.Tx, kind Kind, key string, price, now int64) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO unlocks (kind, item, price, bought_at) VALUES (?, ?, ?, ?)`, kind, key, price, now)
	if err != nil {
		return fmt.Errorf("unlock what was won: %w", err)
	}
	return nil
}

// Candidates lists everything of the home that could be on offer: what can be bought right now, at its full price.
func (s *Service) Candidates(ctx context.Context, q store.Querier) ([]offers.Candidate, error) {
	state, err := s.read(ctx, q)
	if err != nil {
		return nil, err
	}
	pool := []offers.Candidate{{Thing: offers.Thing{Kind: string(KindExplore)}, Price: max(state.ExplorePrice, state.ExploreWas)}}
	add := func(kind Kind, key string, price, was int64) {
		if _, err := state.offer(kind, key); err == nil {
			pool = append(pool, offers.Candidate{Thing: offers.Thing{Kind: string(kind), Item: key}, Price: max(price, was)})
		}
	}
	for _, r := range state.Rooms {
		add(KindRoom, r.Key, r.Price, r.Was)
	}
	for _, f := range state.Furniture {
		add(KindFurniture, f.Key, f.Price, f.Was)
	}
	for _, m := range state.Medals {
		add(KindMedal, m.Key, m.Price, m.Was)
	}
	for _, t := range state.Themes {
		add(KindTheme, t.Key, t.Price, t.Was)
	}
	return pool, nil
}

// PreviewFurniture shows an entry that isn't in the catalog as if it were for sale.
func (s State) PreviewFurniture(f FurnitureEntry, key string) Furniture {
	return Furniture{
		Key: key, Name: f.Name, Room: f.Room, Art: key, Tier: f.Tier, Price: config.TierPrices[f.Tier], Needs: s.done.goal(f.Needs), Place: f.Place, Glow: f.Glow,
	}
}

// PreviewMedal is PreviewFurniture for a medal.
func (s State) PreviewMedal(m MedalEntry, key string) Medal {
	return Medal{Key: key, Name: m.Name, Tier: m.Tier, Price: config.TierPrices[m.Tier], Needs: s.done.goal(m.Needs)}
}

// Read is State as part of a larger change.
func (s *Service) Read(ctx context.Context, q store.Querier) (State, error) { return s.read(ctx, q) }

// Target is something that a need can ask for: how far the user is, and how far a goal may go.
type Target struct {
	Metric Metric      `json:"metric"`
	Boss   config.Boss `json:"boss,omitempty"`
	Have   int         `json:"have"`
	Most   int         `json:"most"`
	// Level is the highest one that may be asked of a skill.
	Level int `json:"highestLevel,omitempty"`
}

// farthest is the largest goal that the built-in catalog has for everything it counts.
var farthest = sync.OnceValues(func() ([]Target, error) {
	catalog, err := Load(builtin)
	if err != nil {
		return nil, err
	}
	var needs []*Need
	for _, f := range catalog.Furniture {
		needs = append(needs, f.Needs)
	}
	for _, m := range catalog.Medals {
		needs = append(needs, m.Needs)
	}
	var list []Target
	for _, n := range needs {
		if n == nil {
			continue
		}
		i := slices.IndexFunc(list, func(t Target) bool { return t.Metric == n.Metric && t.Boss == n.Boss })
		if i < 0 {
			i = len(list)
			list = append(list, Target{Metric: n.Metric, Boss: n.Boss})
		}
		list[i].Most, list[i].Level = max(list[i].Most, n.Goal), max(list[i].Level, n.Level)
	}
	return list, nil
})

// Targets lists everything that a need can ask for. A goal goes as far as in the built-in catalog, or to
// three times what the user has done, so that nothing is out of reach and there is always something ahead.
func (s State) Targets() ([]Target, error) {
	list, err := farthest()
	if err != nil {
		return nil, err
	}
	list = slices.Clone(list)
	for i := range list {
		t := &list[i]
		switch t.Metric {
		case MetricSkills:
			t.Have = len(s.done.levels)
			t.Most = max(t.Most, 1)
			if t.Have > 0 {
				t.Level = max(t.Level, s.done.levels[0]+config.MasteryReach)
			}
			continue
		case MetricRooms:
			t.Most = len(s.Rooms)
		}
		t.Have = s.done.counts[t.Metric]
		if t.Metric == MetricBoss {
			t.Have = s.done.bosses[t.Boss]
		}
		if t.Metric != MetricRooms {
			t.Most = max(t.Most, 3*t.Have)
		}
	}
	return list, nil
}

// Ahead refuses a need that is already met, or that is too far away.
func (s State) Ahead(n *Need) error {
	if err := n.check(); err != nil || n == nil {
		return err
	}
	targets, err := s.Targets()
	if err != nil {
		return err
	}
	i := slices.IndexFunc(targets, func(t Target) bool { return t.Metric == n.Metric && t.Boss == n.Boss })
	if i < 0 {
		return fmt.Errorf("nothing counts %q", n.Metric)
	}
	if n.Goal > targets[i].Most || n.Level > targets[i].Level {
		return fmt.Errorf("%q is too far away", n.describe())
	}
	if s.done.goal(n).Met {
		return fmt.Errorf("%q is already done", n.describe())
	}
	return nil
}
