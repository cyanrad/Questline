package planner

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/robfig/cron/v3"
)

type View struct {
	Revision int64     `json:"revision"`
	Blocks   []Block   `json:"blocks"`
	Rules    []Block   `json:"rules"`
	Sessions []Session `json:"sessions"`
	Habits   []Habit   `json:"habits"`
	Work     []Stretch `json:"work"`
}

// Stretch is a time during which the timer of a task really ran, in milliseconds. One that is still running is
// only on its task.
type Stretch struct {
	TaskID int64 `json:"taskId"`
	Since  int64 `json:"since"`
	Until  int64 `json:"until"`
}

// The task drawer can find a task's other sessions without fetching every week.
type Session struct {
	TaskID  int64  `json:"taskId"`
	Day     string `json:"day"`
	Start   int    `json:"start"`
	Minutes int    `json:"minutes"`
}

type Habit struct {
	Series string     `json:"series"`
	Days   []HabitDay `json:"days"`
	Streak int        `json:"streak"`
	Best   int        `json:"best"`
	Done   int        `json:"done"`
	Total  int        `json:"total"`
}

type HabitDay struct {
	Day     string `json:"day"`
	Status  string `json:"status"`
	Minutes int    `json:"minutes"`
	Minimum int    `json:"minimum"`
}

type rule struct {
	Block
	schedule *cron.SpecSchedule
	starts   []int
}

var parser = cron.NewParser(cron.Minute | cron.Hour | cron.Dom | cron.Month | cron.Dow)

func parseRule(b Block) (rule, error) {
	if len(b.Cron) > 256 || len(strings.Fields(b.Cron)) != 5 || strings.ContainsAny(b.Cron, "=?@") {
		return rule{}, errors.New("use five repeat fields, from minute to weekday")
	}
	for _, field := range strings.Fields(b.Cron) {
		for _, item := range strings.Split(field, ",") {
			if item == "" || strings.HasPrefix(item, "*-") {
				return rule{}, errors.New("invalid repeat range")
			}
		}
	}
	s, err := parser.Parse(b.Cron)
	if err != nil {
		return rule{}, fmt.Errorf("invalid repeat: %w", err)
	}
	r := rule{Block: b, schedule: s.(*cron.SpecSchedule)}
	for h := range 24 {
		if r.schedule.Hour&(1<<h) == 0 {
			continue
		}
		for m := range 60 {
			if r.schedule.Minute&(1<<m) != 0 {
				if m%5 != 0 || h*60+m+b.Minutes > 1440 {
					return rule{}, errors.New("every repeat must use five-minute steps and end by midnight")
				}
				r.starts = append(r.starts, h*60+m)
			}
		}
	}
	if len(r.starts) == 0 {
		return rule{}, errors.New("choose at least one start time")
	}
	return r, nil
}

func (r rule) active(day string) bool {
	return r.Day <= day && (r.Until == "" || day < r.Until)
}

// UTC is just a calendar here. Blocks keep the same wall time across DST,
// no matter where the server is. Ask cron only whether this date matches.
func (r rule) matches(d time.Time) bool {
	return r.schedule.Next(d.Add(-time.Second)).Equal(d.Add(time.Duration(r.starts[0]) * time.Minute))
}

func (r rule) occurrence(day string, i int) Block {
	b := r.Block
	b.ID = fmt.Sprintf("%s/%s/%d", b.Series, day, i)
	b.Day, b.Origin, b.Start = day, day, r.starts[i]
	b.Cron, b.Until, b.Minimum = "", "", 0
	return b
}

// View reads the week, active repeats, task reservations and twelve weeks of
// habit history in one snapshot. Looking at a future week writes nothing.
func (s *Service) View(ctx context.Context, first, today string) (v View, err error) {
	err = s.db.Tx(ctx, func(tx *sql.Tx) error {
		v, err = view(ctx, tx, first, today)
		return err
	})
	return v, err
}

func view(ctx context.Context, tx *sql.Tx, first, today string) (View, error) {
	start, err := date(first)
	if err != nil {
		return View{}, err
	}
	now, err := date(today)
	if err != nil {
		return View{}, err
	}
	last := start.AddDate(0, 0, 6).Format(time.DateOnly)
	history := now.AddDate(0, 0, -77-(int(now.Weekday())+6)%7)
	var v View
	rules := map[string][]rule{}
	touched := map[string]bool{}
	checked := map[string]int{}
	if err := tx.QueryRowContext(ctx, "SELECT version FROM planner_revision").Scan(&v.Revision); err != nil {
		return View{}, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT `+columns+` FROM time_blocks
		WHERE cron<>'' OR task_id IS NOT NULL OR day BETWEEN ?1 AND ?2
		OR origin BETWEEN ?1 AND ?2 OR (checked AND series<>'' AND day BETWEEN ?3 AND ?4)
		ORDER BY day, start, id`, first, last, history.Format(time.DateOnly), history.AddDate(0, 0, 83).Format(time.DateOnly))
	if err != nil {
		return View{}, err
	}
	defer rows.Close()
	for rows.Next() {
		b, err := scan(rows)
		if err != nil {
			return View{}, err
		}
		if b.Cron != "" {
			r, err := parseRule(b)
			if err != nil {
				return View{}, err
			}
			rules[b.Series] = append(rules[b.Series], r)
			if b.Until == "" {
				v.Rules = append(v.Rules, b)
			}
			continue
		}
		if b.TaskID != 0 {
			v.Sessions = append(v.Sessions, Session{b.TaskID, b.Day, b.Start, b.Minutes})
		}
		if b.Series != "" {
			touched[b.ID] = true
			if b.Checked && !b.Skipped {
				checked[b.Series+"/"+b.Day] += b.Minutes
			}
		}
		if !b.Skipped && b.Day >= first && b.Day <= last {
			v.Blocks = append(v.Blocks, b)
		}
	}
	if err := rows.Err(); err != nil {
		return View{}, err
	}
	if v.Work, err = readWork(ctx, tx, start); err != nil {
		return View{}, err
	}
	for _, versions := range rules {
		for _, r := range versions {
			for i := range 7 {
				d := start.AddDate(0, 0, i)
				day := d.Format(time.DateOnly)
				if r.active(day) && r.matches(d) {
					for j := range r.starts {
						b := r.occurrence(day, j)
						if !touched[b.ID] {
							v.Blocks = append(v.Blocks, b)
						}
					}
				}
			}
		}
	}
	for _, b := range v.Rules {
		if b.Minimum > 0 {
			v.Habits = append(v.Habits, summarize(b, rules[b.Series], checked, history, now))
		}
	}
	return v, nil
}

// Sessions lists every time that is set aside for a task, first to last. The board shows them on its cards.
func (s *Service) Sessions(ctx context.Context) ([]Session, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT task_id, day, start, minutes FROM time_blocks WHERE task_id IS NOT NULL ORDER BY day, start, id`)
	if err != nil {
		return nil, fmt.Errorf("read sessions: %w", err)
	}
	defer rows.Close()
	list := []Session{}
	for rows.Next() {
		var a Session
		if err := rows.Scan(&a.TaskID, &a.Day, &a.Start, &a.Minutes); err != nil {
			return nil, err
		}
		list = append(list, a)
	}
	return list, rows.Err()
}

// readWork reads a day more on both sides of the week, because only the client knows where in the world its
// midnight is.
func readWork(ctx context.Context, tx *sql.Tx, start time.Time) ([]Stretch, error) {
	rows, err := tx.QueryContext(ctx, `
		SELECT w.task_id, w.since, w.until FROM work w JOIN tasks t ON t.id = w.task_id AND t.deleted_at IS NULL
		WHERE w.until > ? AND w.since < ? ORDER BY w.since`,
		start.AddDate(0, 0, -1).UnixMilli(), start.AddDate(0, 0, 8).UnixMilli())
	if err != nil {
		return nil, fmt.Errorf("read work: %w", err)
	}
	defer rows.Close()
	var list []Stretch
	for rows.Next() {
		var w Stretch
		if err := rows.Scan(&w.TaskID, &w.Since, &w.Until); err != nil {
			return nil, err
		}
		list = append(list, w)
	}
	return list, rows.Err()
}

func summarize(current Block, versions []rule, checked map[string]int, start, now time.Time) Habit {
	h := Habit{Series: current.Series}
	for i := range 84 {
		d := start.AddDate(0, 0, i)
		day := d.Format(time.DateOnly)
		a := HabitDay{Day: day, Minutes: checked[h.Series+"/"+day], Status: "off"}
		scheduled := false
		for _, r := range versions {
			if r.active(day) && r.Minimum > 0 {
				a.Minimum, scheduled = r.Minimum, r.matches(d)
				break
			}
		}
		if a.Minimum == 0 && a.Minutes > 0 {
			a.Minimum = current.Minimum
		}
		switch {
		case a.Minutes > 0 && a.Minutes >= a.Minimum:
			a.Status = "done"
		case d.After(now) && scheduled:
			a.Status = "planned"
		case d.Equal(now) && (scheduled || a.Minutes > 0):
			a.Status = "pending"
		case d.Before(now) && a.Minutes > 0:
			a.Status = "partial"
		case d.Before(now) && scheduled:
			a.Status = "missed"
		}
		h.Days = append(h.Days, a)
		if d.After(now) || a.Status == "off" || a.Status == "pending" {
			continue
		}
		if a.Status == "done" {
			h.Streak++
			h.Best = max(h.Best, h.Streak)
		} else {
			h.Streak = 0
		}
		if !d.Before(now.AddDate(0, 0, -29)) {
			h.Total++
			if a.Status == "done" {
				h.Done++
			}
		}
	}
	return h
}
