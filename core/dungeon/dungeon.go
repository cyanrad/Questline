// Package dungeon keeps the save of the dungeon game. What is in it only matters to the game itself, which runs on
// the client and gets along without a server.
package dungeon

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"questline/core/store"
)

const (
	// keep is how many versions stay, so that something that went wrong can be undone by hand.
	keep = 50
	// A save has a few kilobytes. This only keeps nonsense out.
	maxData = 1 << 20
	maxName = 200
)

// Version is the save as it was at some moment.
type Version struct {
	ID string `json:"id"`
	// Base is the version that this one continues, or empty for the first.
	Base string `json:"base"`
	// Device is where it was played.
	Device  string `json:"device"`
	Data    string `json:"data"`
	SavedAt int64  `json:"savedAt"`
}

// State is what a client needs to know to find out whether its save and the one here still belong together.
type State struct {
	// Latest is nil as long as nobody has played.
	Latest *Version `json:"latest"`
	// Known are those versions that the client asked about and that are here.
	Known []string `json:"known"`
}

type Service struct{ db *store.Store }

func New(db *store.Store) *Service { return &Service{db: db} }

// State tells which version is the latest, and which of some others were ever here.
func (s *Service) State(ctx context.Context, about []string) (State, error) {
	return read(ctx, s.db, about)
}

// Save takes a version if it continues the latest one, and does nothing if it doesn't. Either way it answers with
// what is there afterwards, so whoever asked sees from the latest version whether it was theirs.
func (s *Service) Save(ctx context.Context, v Version) (State, error) {
	switch {
	case v.ID == "" || len(v.ID) > maxName || len(v.Base) > maxName || len(v.Device) > maxName:
		return State{}, errors.New("this save has no proper name")
	case len(v.Data) > maxData || !json.Valid([]byte(v.Data)):
		return State{}, errors.New("this save can't be read")
	}
	var state State
	err := s.db.Tx(ctx, func(tx *sql.Tx) (err error) {
		if state, err = read(ctx, tx, []string{v.ID, v.Base}); err != nil {
			return err
		}
		if l := state.Latest; l != nil && (l.ID == v.ID || l.ID != v.Base) {
			return nil
		}
		v.SavedAt = time.Now().UnixMilli()
		if _, err := tx.ExecContext(ctx, `INSERT INTO dungeon_saves (id, base, device, data, saved_at) VALUES (?, ?, ?, ?, ?)`,
			v.ID, v.Base, v.Device, v.Data, v.SavedAt); err != nil {
			return fmt.Errorf("keep the save: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM dungeon_saves WHERE number <= (SELECT max(number) FROM dungeon_saves) - ?`, keep); err != nil {
			return fmt.Errorf("remove old saves: %w", err)
		}
		state.Latest, state.Known = &v, append(state.Known, v.ID)
		return nil
	})
	return state, err
}

func read(ctx context.Context, q store.Querier, about []string) (State, error) {
	state := State{Known: []string{}}
	var v Version
	err := q.QueryRowContext(ctx, `SELECT id, base, device, data, saved_at FROM dungeon_saves ORDER BY number DESC LIMIT 1`).
		Scan(&v.ID, &v.Base, &v.Device, &v.Data, &v.SavedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return state, nil
	}
	if err != nil {
		return state, fmt.Errorf("read the save: %w", err)
	}
	state.Latest = &v
	for _, id := range about {
		var there bool
		if err := q.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM dungeon_saves WHERE id = ?)`, id).Scan(&there); err != nil {
			return state, fmt.Errorf("look for a save: %w", err)
		}
		if there {
			state.Known = append(state.Known, id)
		}
	}
	return state, nil
}
