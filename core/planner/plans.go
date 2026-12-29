package planner

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"questline/core/event"
	"questline/core/store"
)

type PlanStatus string

const (
	Open      PlanStatus = "open"
	Done      PlanStatus = "done"
	Discarded PlanStatus = "discarded"
	// Replaced is a plan that the agent made another version of.
	Replaced PlanStatus = "replaced"
)

// Plan is what the agent did to the calendar in one go, or would like to do.
type Plan struct {
	ID     int64      `json:"id"`
	ChatID int64      `json:"chatId"`
	Status PlanStatus `json:"status"`
	Lines  []Line     `json:"lines"`

	changes, inverse string
}

// Planned announces a plan that is new or was decided on. If it changed the calendar, it comes with the revision
// after that and the changes that take it back.
type Planned struct {
	Plan     Plan     `json:"plan"`
	Revision int64    `json:"revision"`
	Undo     []Change `json:"undo"`
}

var (
	errDecided = errors.New("this plan was already decided on")
	errMoved   = errors.New("what this plan changes has changed since. Ask for a new one")
)

func plans(ctx context.Context, q store.Querier, where string, args ...any) ([]Plan, error) {
	rows, err := q.QueryContext(ctx, `SELECT id, chat_id, status, lines, changes, inverse FROM plans `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("read plans: %w", err)
	}
	defer rows.Close()
	list := []Plan{}
	for rows.Next() {
		var p Plan
		var lines string
		if err := rows.Scan(&p.ID, &p.ChatID, &p.Status, &lines, &p.changes, &p.inverse); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(lines), &p.Lines); err != nil {
			return nil, fmt.Errorf("read plan %d: %w", p.ID, err)
		}
		list = append(list, p)
	}
	return list, rows.Err()
}

func openPlan(ctx context.Context, tx *sql.Tx, id int64) (Plan, error) {
	found, err := plans(ctx, tx, `WHERE id = ? AND status = 'open'`, id)
	if err != nil {
		return Plan{}, err
	}
	if len(found) == 0 {
		return Plan{}, errDecided
	}
	return found[0], nil
}

// carryOut makes the changes of a plan, but only if they still do what the user saw. Whatever else changed in the
// calendar doesn't matter.
func (p Plan) carryOut(ctx context.Context, tx *sql.Tx) ([]Change, error) {
	var changes []Change
	if err := json.Unmarshal([]byte(p.changes), &changes); err != nil {
		return nil, fmt.Errorf("read plan %d: %w", p.ID, err)
	}
	undo, err := change(ctx, tx, changes)
	if err != nil {
		return nil, err
	}
	if written(undo) != p.inverse {
		return nil, errMoved
	}
	return undo, nil
}

func written(v any) string {
	raw, err := json.Marshal(v)
	if err != nil {
		panic(err) // There are only plain values in these.
	}
	return string(raw)
}

func step(ctx context.Context, tx *sql.Tx) (revision int64, err error) {
	err = tx.QueryRowContext(ctx, `UPDATE planner_revision SET version = version + 1 RETURNING version`).Scan(&revision)
	return revision, err
}

// Plans lists the plans of a conversation.
func (a *Agent) Plans(ctx context.Context, chat int64) ([]Plan, error) {
	return plans(ctx, a.db, `WHERE chat_id = ? ORDER BY id`, chat)
}

// Preview shows a week as it would be with a plan that is still open.
func (a *Agent) Preview(ctx context.Context, id int64, first, today string) ([]Block, error) {
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	p, err := openPlan(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	if _, err := p.carryOut(ctx, tx); err != nil {
		return nil, err
	}
	v, err := view(ctx, tx, first, today)
	return v.Blocks, err
}

// Approve carries out a plan.
func (a *Agent) Approve(ctx context.Context, id int64) error {
	var done Planned
	err := write(ctx, a.db, a.emit, func(tx *sql.Tx) (err error) {
		if done.Plan, err = openPlan(ctx, tx, id); err != nil {
			return err
		}
		if done.Undo, err = done.Plan.carryOut(ctx, tx); err != nil {
			return err
		}
		if done.Revision, err = step(ctx, tx); err != nil {
			return err
		}
		done.Plan.Status = Done
		return a.decide(ctx, tx, id, Done)
	})
	if err == nil {
		a.emit(event.Plan, done)
	}
	return err
}

func (a *Agent) Discard(ctx context.Context, id int64) error {
	var p Plan
	err := a.db.Tx(ctx, func(tx *sql.Tx) (err error) {
		if p, err = openPlan(ctx, tx, id); err != nil {
			return err
		}
		p.Status = Discarded
		return a.decide(ctx, tx, id, Discarded)
	})
	if err == nil {
		a.emit(event.Plan, Planned{Plan: p, Undo: []Change{}})
	}
	return err
}

func (a *Agent) decide(ctx context.Context, tx *sql.Tx, id int64, status PlanStatus) error {
	_, err := tx.ExecContext(ctx, `UPDATE plans SET status = ?, decided_at = ? WHERE id = ?`, status, a.now().UnixMilli(), id)
	return err
}

// Decided says in words what became of the plans of a conversation since a moment.
func (a *Agent) Decided(ctx context.Context, chat, since int64) ([]string, error) {
	found, err := plans(ctx, a.db, `WHERE chat_id = ? AND decided_at > ? AND status IN ('done', 'discarded') ORDER BY decided_at, id`, chat, since)
	if err != nil {
		return nil, err
	}
	var list []string
	for _, p := range found {
		verdict := "discarded"
		if p.Status == Done {
			verdict = "approved, so it is in the calendar"
		}
		list = append(list, fmt.Sprintf("plan %d was %s", p.ID, verdict))
	}
	return list, nil
}

// edit works out what some edits do. It makes them, or keeps them as a plan for the user to approve, which takes
// the place of the one that was open before. If that is the plan with the number given, it only gets new content.
// It also returns what the agent should know about the result. Whether something is over already is only worth
// knowing if it isn't about the past anyway.
func (a *Agent) edit(ctx context.Context, chat int64, w Where, edits []Edit, propose bool, drafted int64, past bool) (Plan, []string, error) {
	var warnings []string
	var news []Planned
	now := Planned{Plan: Plan{ChatID: chat, Status: Done}, Undo: []Change{}}
	err := write(ctx, a.db, a.emit, func(tx *sql.Tx) error {
		names, err := titles(ctx, tx)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `SAVEPOINT calendar`); err != nil {
			return err
		}
		var undo []Change
		touched := map[string]bool{}
		for i, e := range edits {
			list, line, err := e.changes(ctx, tx, w.Today)
			if err != nil {
				return fmt.Errorf("change %d: %w", i+1, err)
			}
			back, err := change(ctx, tx, list)
			if err != nil {
				return fmt.Errorf("change %d: %w", i+1, err)
			}
			undo = append(back, undo...)
			for _, c := range list {
				if c.Action == "put" && !c.Block.Skipped || c.Action == "revise" {
					touched[c.Block.ID] = true
				}
			}
			if line.TaskID != 0 {
				line.Title = names[line.TaskID]
			}
			now.Plan.Lines = append(now.Plan.Lines, line)
		}
		if warnings, err = clashes(ctx, tx, w, now.Plan.Lines, touched, names, past); err != nil {
			return err
		}
		// Going back and forth once leaves only plain changes, with ids and all. Made later on, they do the same.
		forth, err := change(ctx, tx, undo)
		if err != nil {
			return err
		}
		if now.Undo, err = change(ctx, tx, forth); err != nil {
			return err
		}
		if len(forth) == 0 {
			return errors.New("this changes nothing")
		}
		now.Plan.changes, now.Plan.inverse = written(forth), written(now.Undo)
		if !propose {
			if now.Revision, err = step(ctx, tx); err != nil {
				return err
			}
			return a.keep(ctx, tx, &now.Plan)
		}

		if _, err := tx.ExecContext(ctx, `ROLLBACK TO calendar`); err != nil {
			return err
		}
		now.Plan.Status, now.Undo = Open, []Change{}
		before, err := plans(ctx, tx, `WHERE chat_id = ? AND status = 'open'`, chat)
		if err != nil {
			return err
		}
		for _, p := range before {
			if p.ID == drafted {
				now.Plan.ID = p.ID
				continue
			}
			p.Status = Replaced
			if err := a.decide(ctx, tx, p.ID, Replaced); err != nil {
				return err
			}
			news = append(news, Planned{Plan: p, Undo: []Change{}})
		}
		return a.keep(ctx, tx, &now.Plan)
	})
	if err != nil {
		return Plan{}, nil, err
	}
	for _, p := range append(news, now) {
		a.emit(event.Plan, p)
	}
	return now.Plan, warnings, nil
}

func (a *Agent) keep(ctx context.Context, tx *sql.Tx, p *Plan) error {
	if p.ID != 0 {
		_, err := tx.ExecContext(ctx, `UPDATE plans SET lines = ?, changes = ?, inverse = ? WHERE id = ?`, written(p.Lines), p.changes, p.inverse, p.ID)
		return err
	}
	return tx.QueryRowContext(ctx, `INSERT INTO plans (chat_id, status, lines, changes, inverse, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
		p.ChatID, p.Status, written(p.Lines), p.changes, p.inverse, a.now().UnixMilli()).Scan(&p.ID)
}

// clashes tells which of the blocks that were just put somewhere overlap others, or are over already. Of a repeat
// it only looks at the first days.
func clashes(ctx context.Context, tx *sql.Tx, w Where, lines []Line, touched map[string]bool, names map[int64]string, past bool) ([]string, error) {
	var days []string
	for _, l := range lines {
		if l.Do != "remove" {
			days = append(days, l.Day)
		}
	}
	slices.Sort(days)
	var list []string
	seen := ""
	for _, day := range days {
		if day <= seen {
			continue
		}
		first, err := date(day)
		if err != nil {
			return nil, err
		}
		seen = first.AddDate(0, 0, 6).Format(time.DateOnly)
		v, err := view(ctx, tx, day, w.Today)
		if err != nil {
			return nil, err
		}
		for i, b := range v.Blocks {
			mine := touched[b.ID] || touched[b.Series]
			if mine && !past && (b.Day < w.Today || b.Day == w.Today && b.Start+b.Minutes <= w.Now) && !b.Checked && b.Series == "" {
				list = append(list, fmt.Sprintf("%q on %s at %s is already over", b.name(names), saidDay(b.Day), span(b.Start, b.Minutes)))
			}
			for _, o := range v.Blocks[i+1:] {
				if (mine || touched[o.ID] || touched[o.Series]) && b.Day == o.Day && b.Start < o.Start+o.Minutes && o.Start < b.Start+b.Minutes {
					list = append(list, fmt.Sprintf("on %s, %q %s overlaps %q %s", saidDay(b.Day), b.name(names), span(b.Start, b.Minutes), o.name(names), span(o.Start, o.Minutes)))
				}
			}
		}
	}
	return list, nil
}
