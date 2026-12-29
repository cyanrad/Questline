// Package planner owns the calendar. A task session reserves time only.
// Starting work and earning rewards always go through the task board's service.
package planner

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"questline/core/event"
	"questline/core/ledger"
	"questline/core/store"
	"questline/core/tasks"
)

type Service struct {
	db   *store.Store
	emit event.Emitter
}

func New(db *store.Store, emit event.Emitter) *Service { return &Service{db, emit} }

// write changes the calendar, and finished tasks follow it.
func write(ctx context.Context, db *store.Store, emit event.Emitter, action func(*sql.Tx) error) error {
	var paid *ledger.Balances
	err := db.Tx(ctx, func(tx *sql.Tx) (err error) {
		if err = action(tx); err != nil {
			return err
		}
		paid, err = tasks.Follow(ctx, tx, time.Now().UnixMilli())
		return err
	})
	if err == nil && paid != nil {
		emit(event.Retimed, true)
		emit(event.Balances, *paid)
	}
	return err
}

// A rule has Cron and an exclusive Until (empty while active). Occurrences
// are virtual until touched. Their identity follows the original day and
// ordinal within it, even if moved to a different week or the rule changes time.
type Block struct {
	ID        string `json:"id"`
	Day       string `json:"day"`
	Start     int    `json:"start"`
	Minutes   int    `json:"minutes"`
	TaskID    int64  `json:"taskId"`
	Title     string `json:"title"`
	Note      string `json:"note"`
	Color     string `json:"color"`
	Checkable bool   `json:"checkable"`
	Checked   bool   `json:"checked"`
	Series    string `json:"series"`
	Cron      string `json:"cron"`
	Until     string `json:"until"`
	Minimum   int    `json:"minimum"`
	Origin    string `json:"origin"`
	Skipped   bool   `json:"skipped"`
}

type Change struct {
	Block  Block  `json:"block"`
	Action string `json:"action"` // put, remove, revise or stop
}

var (
	errChanged = errors.New("the calendar changed elsewhere. Try again on the refreshed week")
	key        = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)
)

func date(day string) (time.Time, error) {
	d, err := time.Parse(time.DateOnly, day)
	if err != nil || d.Year() < 1 {
		return time.Time{}, errors.New("choose a valid date")
	}
	return d, nil
}

func (b *Block) validate(ctx context.Context, tx *sql.Tx) error {
	if _, err := date(b.Day); err != nil {
		return err
	}
	if b.Start < 0 || b.Start >= 1440 || b.Minutes < 5 || b.Minutes > 1440-b.Start || b.Start%5 != 0 || b.Minutes%5 != 0 {
		return errors.New("use five-minute steps and end by midnight")
	}
	b.Title, b.Note = strings.TrimSpace(b.Title), strings.TrimSpace(b.Note)
	if len(b.Title) > 1024 || len(b.Note) > 32768 {
		return errors.New("shorten the block title or notes")
	}
	if b.Series != "" && !key.MatchString(b.Series) {
		return errors.New("invalid series")
	}
	switch {
	case b.Cron != "":
		if b.Series == "" || b.Origin != "" || b.Checked || b.Skipped || b.Minimum < 0 || b.Minimum > 1440 || b.Minimum > 0 && !b.Checkable {
			return errors.New("a habit needs a checkable repeat and a daily minimum of 1–1440 minutes")
		}
		if b.Until != "" {
			if _, err := date(b.Until); err != nil || b.Until <= b.Day || b.ID != b.Series+"~"+b.Day {
				return errors.New("invalid repeat dates")
			}
		} else if b.ID != b.Series {
			return errors.New("invalid repeat")
		}
		r, err := parseRule(*b)
		if err != nil {
			return err
		}
		b.Start = r.starts[0]
	case b.Minimum != 0 || b.Until != "":
		return errors.New("only a repeat can have a daily minimum or end date")
	case b.Series != "":
		if _, err := date(b.Origin); err != nil || !strings.HasPrefix(b.ID, b.Series+"/"+b.Origin+"/") || len(b.ID) > 90 {
			return errors.New("invalid occurrence")
		}
	case !key.MatchString(b.ID) || b.Origin != "" || b.Skipped:
		return errors.New("invalid block")
	}
	if b.TaskID != 0 {
		if b.Series != "" || b.Checked || b.Checkable {
			return errors.New("finish a task on its card")
		}
		var found bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM tasks WHERE id=? AND deleted_at IS NULL)`, b.TaskID).Scan(&found); err != nil {
			return err
		}
		if !found {
			return errors.New("this task no longer exists")
		}
		b.Title, b.Color = "", ""
		return nil
	}
	if b.Title == "" || b.Checked && !b.Checkable {
		return errors.New("give the block a title and only tick checkable blocks")
	}
	switch b.Color {
	case "rest", "travel", "meeting", "urgent", "life", "work", "tech":
		return nil
	}
	return errors.New("choose a block color")
}

const columns = `id, day, start, minutes, task_id, title, note, color, checkable, checked, series, cron, until_day, minimum, origin, skipped`

func scan(row interface{ Scan(...any) error }) (Block, error) {
	var b Block
	var task sql.NullInt64
	err := row.Scan(&b.ID, &b.Day, &b.Start, &b.Minutes, &task, &b.Title, &b.Note, &b.Color, &b.Checkable,
		&b.Checked, &b.Series, &b.Cron, &b.Until, &b.Minimum, &b.Origin, &b.Skipped)
	b.TaskID = task.Int64
	return b, err
}

func advance(ctx context.Context, tx *sql.Tx, revision int64) error {
	res, err := tx.ExecContext(ctx, `UPDATE planner_revision SET version=version+1 WHERE version=?`, revision)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n != 1 {
		return errChanged
	}
	return nil
}

// Schedule adds a task together with the time that is set aside for it. Neither exists without the other.
func Schedule(ctx context.Context, board *tasks.Service, revision int64, slot Block, in tasks.Input) (tasks.Task, error) {
	return board.CreateLinked(ctx, in, func(tx *sql.Tx, id int64) error {
		if err := advance(ctx, tx, revision); err != nil {
			return err
		}
		return insert(ctx, tx, Block{ID: slot.ID, Day: slot.Day, Start: slot.Start, Minutes: slot.Minutes, Note: slot.Note, TaskID: id})
	})
}

// Convert keeps the original slot as the task's first session. Only an
// independent block can be converted, even if the caller lost track of a
// change to the block while the task editor was open.
func Convert(ctx context.Context, board *tasks.Service, revision int64, draft Block, in tasks.Input) (tasks.Task, error) {
	return board.CreateLinked(ctx, in, func(tx *sql.Tx, id int64) error {
		if err := advance(ctx, tx, revision); err != nil {
			return err
		}
		session := Block{ID: draft.ID, Day: draft.Day, Start: draft.Start, Minutes: draft.Minutes, Note: draft.Note, TaskID: id}
		if err := session.validate(ctx, tx); err != nil {
			return err
		}
		res, err := tx.ExecContext(ctx, `UPDATE time_blocks
			SET day=?, start=?, minutes=?, note=?, task_id=?, title='', color='', checkable=0, checked=0
			WHERE id=? AND task_id IS NULL AND series=''`,
			session.Day, session.Start, session.Minutes, session.Note, id, session.ID)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n != 1 {
			return errors.New("only a saved, non-repeating personal block can become a task")
		}
		return nil
	})
}

// Apply either commits the whole gesture and returns its inverse or changes
// nothing. The revision also guards undo against edits from another device.
func (s *Service) Apply(ctx context.Context, revision int64, changes []Change) ([]Change, error) {
	if len(changes) == 0 {
		return nil, errors.New("no blocks selected")
	}
	var undo []Change
	err := write(ctx, s.db, s.emit, func(tx *sql.Tx) error {
		if err := advance(ctx, tx, revision); err != nil {
			return err
		}
		var err error
		undo, err = change(ctx, tx, changes)
		return err
	})
	if err != nil {
		return nil, err
	}
	return undo, nil
}

// change makes changes one after the other, and returns those that take them back.
func change(ctx context.Context, tx *sql.Tx, changes []Change) ([]Change, error) {
	undo := []Change{}
	for _, change := range changes {
		b := change.Block
		old, err := scan(tx.QueryRowContext(ctx, "SELECT "+columns+" FROM time_blocks WHERE id=?", b.ID))
		exists := err == nil
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
		if exists {
			undo = append(undo, Change{old, "put"})
			if _, err := tx.ExecContext(ctx, "DELETE FROM time_blocks WHERE id=?", old.ID); err != nil {
				return nil, err
			}
		} else {
			undo = append(undo, Change{Block{ID: b.ID}, "remove"})
		}
		switch change.Action {
		case "remove":
			// An occurrence that was never touched has nothing to remove. It follows its repeat already.
			if !exists {
				undo = undo[:len(undo)-1]
			}
			continue
		case "revise", "stop":
			if old.Cron == "" || old.Until != "" || b.Series != old.Series || b.Day < old.Day || b.Cron == "" {
				return nil, errors.New("choose a date in the current repeat")
			}
			if b.Day > old.Day {
				old.Until, old.ID = b.Day, old.Series+"~"+old.Day
				if err := insert(ctx, tx, old); err != nil {
					return nil, err
				}
				undo = append(undo, Change{Block{ID: old.ID}, "remove"})
			}
			if change.Action == "stop" {
				continue
			}
		case "put":
		default:
			return nil, errors.New("unknown calendar action")
		}
		if err := insert(ctx, tx, b); err != nil {
			return nil, err
		}
	}
	slices.Reverse(undo)
	return undo, nil
}

func insert(ctx context.Context, tx *sql.Tx, b Block) error {
	if err := b.validate(ctx, tx); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `INSERT INTO time_blocks (`+columns+`)
		VALUES(?,?,?,?,NULLIF(?,0),?,?,?,?,?,?,?,?,?,?,?)`, b.ID, b.Day, b.Start, b.Minutes, b.TaskID,
		b.Title, b.Note, b.Color, b.Checkable, b.Checked, b.Series, b.Cron, b.Until, b.Minimum, b.Origin, b.Skipped)
	if err != nil {
		return fmt.Errorf("save block: %w", err)
	}
	return nil
}
