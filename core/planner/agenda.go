package planner

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"questline/core/tasks"
)

// Where is what the user has in front of them while they talk to the agent. The time is theirs, because the server
// may be somewhere else in the world.
type Where struct {
	Today string `json:"today"`
	Now   int    `json:"now"`
	// First is the first day of the week on their screen.
	First    string   `json:"first"`
	Selected []string `json:"selected"`
	// Projects are those that they don't hide.
	Projects []int64 `json:"projects"`
}

func (w Where) check() error {
	_, err := date(w.Today)
	_, err2 := date(w.First)
	if err != nil || err2 != nil || w.Now < 0 || w.Now >= 1440 {
		return errors.New("tell what day and time it is")
	}
	return nil
}

const (
	// Nothing is planned into the night by itself.
	dayStarts = 8 * 60
	dayEnds   = 22 * 60
	// Shorter gaps aren't worth mentioning.
	shortest = 15
	maxTasks = 150
)

func wall(m int) string { return fmt.Sprintf("%02d:%02d", m/60, m%60) }

func span(start, minutes int) string { return wall(start) + "-" + wall(start+minutes) }

func saidDay(day string) string {
	d, err := date(day)
	if err != nil {
		return day
	}
	return d.Format("Mon ") + day
}

// titles are the names of all tasks, because sessions don't have one of their own.
func titles(ctx context.Context, tx *sql.Tx) (map[int64]string, error) {
	rows, err := tx.QueryContext(ctx, `SELECT id, title FROM tasks WHERE deleted_at IS NULL`)
	if err != nil {
		return nil, fmt.Errorf("read tasks: %w", err)
	}
	defer rows.Close()
	names := map[int64]string{}
	for rows.Next() {
		var id int64
		var title string
		if err := rows.Scan(&id, &title); err != nil {
			return nil, err
		}
		names[id] = title
	}
	return names, rows.Err()
}

func (b Block) name(names map[int64]string) string {
	if b.TaskID != 0 {
		return names[b.TaskID]
	}
	return b.Title
}

// eachWeek reads the calendar from one day through another, seven days at a time.
func eachWeek(ctx context.Context, tx *sql.Tx, from, to, today string, use func(first time.Time, v View)) error {
	first, err := date(from)
	if err != nil {
		return err
	}
	for ; first.Format(time.DateOnly) <= to; first = first.AddDate(0, 0, 7) {
		v, err := view(ctx, tx, first.Format(time.DateOnly), today)
		if err != nil {
			return err
		}
		use(first, v)
	}
	return nil
}

// writeDays writes down what is in the calendar and what is still free, for a model to read.
func writeDays(ctx context.Context, tx *sql.Tx, b *strings.Builder, from, to string, w Where, names map[int64]string) error {
	return eachWeek(ctx, tx, from, to, w.Today, func(first time.Time, v View) {
		repeats := map[string]Block{}
		for _, r := range v.Rules {
			repeats[r.ID] = r
		}
		slices.SortFunc(v.Blocks, func(a, b Block) int { return a.Start - b.Start })
		for i := range 7 {
			day := first.AddDate(0, 0, i).Format(time.DateOnly)
			if day > to {
				return
			}
			b.WriteString(saidDay(day))
			if day == w.Today {
				b.WriteString(" (today)")
			}
			b.WriteString("\n")
			free := dayStarts
			if day == w.Today {
				free = max(free, (w.Now+4)/5*5)
			}
			var gaps []string
			gap := func(until int) {
				if day >= w.Today && until-free >= shortest {
					gaps = append(gaps, wall(free)+"-"+wall(until))
				}
			}
			for _, block := range v.Blocks {
				if block.Day != day {
					continue
				}
				fmt.Fprintf(b, "  %s %q id=%s", span(block.Start, block.Minutes), block.name(names), block.ID)
				if block.TaskID != 0 {
					fmt.Fprintf(b, " session of task %d", block.TaskID)
				} else {
					b.WriteString(" " + block.Color)
				}
				if r, ok := repeats[block.Series]; ok {
					b.WriteString(", " + saidDays(r.Cron))
				}
				if block.Checked {
					b.WriteString(", done")
				}
				if block.Note != "" {
					b.WriteString(", has a note")
				}
				b.WriteString("\n")
				gap(min(block.Start, dayEnds))
				free = max(free, block.Start+block.Minutes)
			}
			gap(dayEnds)
			if len(gaps) > 0 {
				b.WriteString("  free: " + strings.Join(gaps, ", ") + "\n")
			}
		}
	})
}

// writeTasks writes down what there is to do. Descriptions stay where they are.
func writeTasks(ctx context.Context, tx *sql.Tx, b *strings.Builder, w Where, sessions []Session) error {
	rows, err := tx.QueryContext(ctx, `SELECT t.id, p.id, p.title, t.title, t.status, t.importance,
		t.expected_minutes, t.spent_minutes
		FROM tasks t JOIN projects p ON p.id = t.project_id
		WHERE t.deleted_at IS NULL AND t.status <> 'done' ORDER BY t.importance DESC, t.id`)
	if err != nil {
		return fmt.Errorf("read tasks: %w", err)
	}
	defer rows.Close()
	b.WriteString("Open tasks:\n")
	count := 0
	for rows.Next() {
		var id, project int64
		var said *int
		var importance, expected int
		var home, title, status string
		if err := rows.Scan(&id, &project, &home, &title, &status, &importance, &expected, &said); err != nil {
			return err
		}
		if !slices.Contains(w.Projects, project) {
			continue
		}
		if count++; count > maxTasks {
			b.WriteString("  and more that matter less\n")
			break
		}
		ahead, behind := 0, 0
		var planned, missed []string
		for _, s := range sessions {
			if s.TaskID != id {
				continue
			}
			end := s.Start + s.Minutes
			// Unless somebody works on the task, a session that went by was missed.
			if status == string(tasks.InProgress) {
				if s.Day < w.Today {
					behind += s.Minutes
				} else if s.Day == w.Today {
					behind += min(s.Minutes, max(0, w.Now-s.Start))
				}
			}
			at := saidDay(s.Day) + " " + span(s.Start, s.Minutes)
			switch {
			case s.Day > w.Today:
				ahead += s.Minutes
				planned = append(planned, at)
			case s.Day == w.Today && end > w.Now:
				ahead += end - max(s.Start, w.Now)
				planned = append(planned, at)
			default:
				missed = append(missed, at)
			}
		}
		if said != nil {
			behind = *said
		}
		left := max(0, expected-behind)
		fmt.Fprintf(b, "  task %d %q of %q, %s, importance %d of 5, %d minutes left", id, title, home, strings.ReplaceAll(status, "_", " "), importance, left)
		if len(planned) > 0 {
			b.WriteString(", planned " + strings.Join(planned, " and "))
			// A few minutes more or less are no reason to touch it again.
			if more := left - ahead; more >= shortest {
				fmt.Fprintf(b, ", %d minutes not planned yet", more)
			} else {
				b.WriteString(", fully planned")
			}
		} else if len(missed) > 0 {
			b.WriteString(", its session went by on " + missed[len(missed)-1])
		}
		b.WriteString("\n")
	}
	if count == 0 {
		b.WriteString("  none\n")
	}
	return rows.Err()
}

// around writes down how things are right now, for a message to the agent.
func around(ctx context.Context, tx *sql.Tx, w Where) (string, error) {
	names, err := titles(ctx, tx)
	if err != nil {
		return "", err
	}
	v, err := view(ctx, tx, w.First, w.Today)
	if err != nil {
		return "", err
	}
	plus := func(day string, n int) string {
		d, _ := date(day)
		return d.AddDate(0, 0, n).Format(time.DateOnly)
	}
	var b strings.Builder
	fmt.Fprintf(&b, "<calendar>\nIt is %s %s. The user looks at the week from %s.\n", saidDay(w.Today), wall(w.Now), saidDay(w.First))
	if len(w.Selected) > 0 {
		var ids []string
		for _, id := range w.Selected {
			ids = append(ids, strconv.Quote(id))
		}
		b.WriteString("They selected these blocks: " + strings.Join(ids, ", ") + "\n")
	}
	// The week on the screen and the next seven days, which mostly are the same.
	from, to := w.First, plus(w.First, 6)
	soon := plus(w.Today, 6)
	if to < w.Today || from > soon {
		if err := writeDays(ctx, tx, &b, w.Today, soon, w, names); err != nil {
			return "", err
		}
	} else {
		from, to = min(from, w.Today), max(to, soon)
	}
	if err := writeDays(ctx, tx, &b, from, to, w, names); err != nil {
		return "", err
	}
	if len(v.Rules) > 0 {
		b.WriteString("Repeats:\n")
		for _, r := range v.Rules {
			fmt.Fprintf(&b, "  %q id=%s, %s from %s%s\n", r.Title, r.ID, saidDays(r.Cron), span(r.Start, r.Minutes), habitWords(r))
		}
	}
	if err := writeTasks(ctx, tx, &b, w, v.Sessions); err != nil {
		return "", err
	}
	b.WriteString("</calendar>")
	return b.String(), nil
}
