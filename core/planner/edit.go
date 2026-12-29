package planner

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Edit is one thing that the agent wants to be different, in terms that a model can work with. What is empty
// stays as it is.
type Edit struct {
	Do           string   `json:"do"` // add, change or remove
	ID           string   `json:"id"`
	Day          string   `json:"day"`
	Start        string   `json:"start"`
	Minutes      int      `json:"minutes"`
	TaskID       int64    `json:"taskId"`
	Title        string   `json:"title"`
	Kind         string   `json:"kind"`
	Note         *string  `json:"note"`
	Done         *bool    `json:"done"`
	Weekdays     []string `json:"weekdays"`
	HabitMinutes *int     `json:"habitMinutes"`
	AllFollowing bool     `json:"allFollowing"`
}

// Line is one change the way people read it.
type Line struct {
	Do      string `json:"do"`
	TaskID  int64  `json:"taskId"`
	Title   string `json:"title"`
	Color   string `json:"color"`
	Day     string `json:"day"`
	Start   int    `json:"start"`
	Minutes int    `json:"minutes"`
	// Was is where it stood, if it moves.
	Was *Session `json:"was"`
	// Detail is whatever else there is to say about it.
	Detail string `json:"detail"`
}

var (
	errNoBlock = errors.New("there is no such block. Read the calendar for its id")
	errEnded   = errors.New("this repeat has ended. Only single occurrences can still change")
)

var weekdays = []string{"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}

// weekly is a repeat at one time on some weekdays, where 0 is Monday.
func weekly(start int, days []int) string {
	on := "*"
	if len(days) < 7 {
		var list []string
		for _, d := range days {
			list = append(list, strconv.Itoa((d+1)%7))
		}
		on = strings.Join(list, ",")
	}
	return fmt.Sprintf("%d %d * * %s", start%60, start/60, on)
}

var simple = regexp.MustCompile(`^\d+ \d+ \* \* (\*|[0-6](,[0-6])*)$`)

// weekDays are the weekdays of a repeat with one time a day, or nothing if it is more than that.
func weekDays(cron string) []int {
	fields := strings.Fields(cron)
	if !simple.MatchString(strings.Join(fields, " ")) {
		return nil
	}
	if fields[4] == "*" {
		return []int{0, 1, 2, 3, 4, 5, 6}
	}
	var days []int
	for _, d := range strings.Split(fields[4], ",") {
		n, _ := strconv.Atoi(d)
		days = append(days, (n+6)%7)
	}
	slices.Sort(days)
	return slices.Compact(days)
}

func dayNumbers(names []string) ([]int, error) {
	var days []int
	for _, name := range names {
		i := slices.Index(weekdays, name)
		if i < 0 {
			return nil, fmt.Errorf("%q is no weekday. Use %s", name, strings.Join(weekdays, ", "))
		}
		days = append(days, i)
	}
	slices.Sort(days)
	return slices.Compact(days), nil
}

// saidDays is how often a repeat comes, in words.
func saidDays(cron string) string {
	days := weekDays(cron)
	switch len(days) {
	case 0:
		return "repeats at " + cron
	case 7:
		return "every day"
	}
	var names []string
	for _, d := range days {
		names = append(names, weekdays[d])
	}
	return "every " + strings.Join(names, ", ")
}

// firstDay is when a repeat comes for the first time. If that is more than a year away, it is when it begins.
func firstDay(b Block) string {
	r, err := parseRule(b)
	d, err2 := date(b.Day)
	if err != nil || err2 != nil {
		return b.Day // It won't be accepted anyway.
	}
	for i := range 366 {
		if next := d.AddDate(0, 0, i); r.matches(next) {
			return next.Format(time.DateOnly)
		}
	}
	return b.Day
}

// locate finds a block that is in the calendar, also an occurrence that nobody touched yet. The id of a repeat
// stands for the whole repeat.
func locate(ctx context.Context, tx *sql.Tx, id string) (Block, error) {
	b, err := scan(tx.QueryRowContext(ctx, "SELECT "+columns+" FROM time_blocks WHERE id=?", id))
	if err == nil {
		if b.Skipped || b.Until != "" {
			return b, errNoBlock
		}
		return b, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return b, err
	}
	series, rest, _ := strings.Cut(id, "/")
	day, ordinal, _ := strings.Cut(rest, "/")
	d, err := date(day)
	i, err2 := strconv.Atoi(ordinal)
	if err != nil || err2 != nil {
		return b, errNoBlock
	}
	b, err = scan(tx.QueryRowContext(ctx, "SELECT "+columns+` FROM time_blocks
		WHERE cron<>'' AND series=?1 AND day<=?2 AND (until_day='' OR ?2<until_day)`, series, day))
	if errors.Is(err, sql.ErrNoRows) {
		return b, errNoBlock
	}
	if err != nil {
		return b, err
	}
	r, err := parseRule(b)
	if err != nil {
		return b, err
	}
	if i < 0 || i >= len(r.starts) || !r.matches(d) {
		return b, errNoBlock
	}
	return r.occurrence(day, i), nil
}

func forget(b Block) Change { return Change{Block{ID: b.ID}, "remove"} }

// changes turns an edit into changes to the calendar as it is right now, and into words.
func (e Edit) changes(ctx context.Context, tx *sql.Tx, today string) ([]Change, Line, error) {
	days, err := dayNumbers(e.Weekdays)
	if err != nil {
		return nil, Line{}, err
	}
	if e.Do == "add" {
		return e.add(ctx, tx, days)
	}
	old, err := locate(ctx, tx, e.ID)
	if err != nil {
		return nil, Line{}, err
	}
	whole := old.Cron != ""
	var rule Block
	if e.AllFollowing || whole || old.Series != "" && (len(days) > 0 || e.HabitMinutes != nil) {
		if old.Series == "" {
			return nil, Line{}, errors.New("this block doesn't repeat, so nothing follows it")
		}
		rule, err = scan(tx.QueryRowContext(ctx, "SELECT "+columns+" FROM time_blocks WHERE id=? AND cron<>''", old.Series))
		if errors.Is(err, sql.ErrNoRows) {
			return nil, Line{}, errEnded
		}
		if err != nil {
			return nil, Line{}, err
		}
	}
	// What already happened stays as it was.
	from := max(old.Origin, rule.Day, today)
	switch e.Do {
	case "change":
		return e.change(old, rule, from, days)
	case "remove":
		line := lineOf("remove", old)
		if rule.ID == "" {
			if old.Origin != "" {
				old.Skipped = true
				return []Change{{old, "put"}}, line, nil
			}
			return []Change{forget(old)}, line, nil
		}
		rule.Day = from
		line.Day, line.Detail = firstDay(rule), saidDays(rule.Cron)+" from then on"
		list := []Change{{rule, "stop"}}
		if !whole && !old.Checked && old.Day >= from {
			list = append(list, forget(old))
		}
		return list, line, nil
	}
	return nil, Line{}, errors.New("do has to be add, change or remove")
}

func (e Edit) add(ctx context.Context, tx *sql.Tx, days []int) ([]Change, Line, error) {
	if e.Day == "" || e.Start == "" || e.Minutes == 0 {
		return nil, Line{}, errors.New("a new block needs a day, a start and minutes")
	}
	b := Block{ID: rand.Text(), Color: "life"}
	if err := e.patch(&b); err != nil {
		return nil, Line{}, err
	}
	if e.TaskID != 0 {
		if e.Title != "" || e.Kind != "" || len(days) > 0 || e.HabitMinutes != nil || e.Done != nil {
			return nil, Line{}, errors.New("a session has the name and color of its task, doesn't repeat and isn't ticked")
		}
		var open bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM tasks WHERE id=? AND deleted_at IS NULL AND status<>'done')`, e.TaskID).Scan(&open); err != nil {
			return nil, Line{}, err
		}
		if !open {
			return nil, Line{}, fmt.Errorf("there is no open task %d", e.TaskID)
		}
		b.TaskID, b.Color = e.TaskID, ""
	}
	if e.HabitMinutes != nil && len(days) == 0 {
		return nil, Line{}, errors.New("a habit needs the weekdays on which it is done")
	}
	line := lineOf("add", b)
	if len(days) > 0 {
		b = e.repeat(b, days)
		line.Day = firstDay(b)
		line.Detail = saidDays(b.Cron) + habitWords(b)
	}
	return []Change{{b, "put"}}, line, nil
}

func habitWords(rule Block) string {
	if rule.Minimum == 0 {
		return ""
	}
	return fmt.Sprintf(", a habit of at least %d minutes", rule.Minimum)
}

// patch takes over what a block of any kind can have.
func (e Edit) patch(b *Block) error {
	if e.Day != "" {
		b.Day = e.Day
	}
	if e.Start != "" {
		at, err := time.Parse("15:04", e.Start)
		if err != nil {
			return fmt.Errorf("%q is no time. Use HH:MM", e.Start)
		}
		b.Start = at.Hour()*60 + at.Minute()
	}
	if e.Minutes != 0 {
		b.Minutes = e.Minutes
	}
	if e.Title != "" {
		b.Title = e.Title
	}
	if e.Kind != "" {
		b.Color = e.Kind
	}
	if e.Note != nil {
		b.Note = *e.Note
	}
	if e.Done != nil {
		b.Checked = *e.Done
		b.Checkable = b.Checkable || b.Checked
	}
	return nil
}

// repeat makes a repeat out of a block, which is its first occurrence.
func (e Edit) repeat(b Block, days []int) Block {
	b.ID = rand.Text()
	b.Series, b.Cron, b.Checked, b.Checkable = b.ID, weekly(b.Start, days), false, false
	if e.HabitMinutes != nil {
		b.Minimum, b.Checkable = *e.HabitMinutes, *e.HabitMinutes > 0
	}
	return b
}

func (e Edit) change(old, rule Block, from string, days []int) ([]Change, Line, error) {
	if e.TaskID != 0 && e.TaskID != old.TaskID {
		return nil, Line{}, errors.New("remove this block and add one for the other task")
	}
	if old.TaskID != 0 && (e.Title != "" || e.Kind != "" || e.Done != nil || len(days) > 0 || e.HabitMinutes != nil) {
		return nil, Line{}, errors.New("the name, color and progress of a session belong to its task, and it can't repeat")
	}
	next := old
	if err := e.patch(&next); err != nil {
		return nil, Line{}, err
	}
	line := lineOf("change", next)
	if line.Day != old.Day || line.Start != old.Start || line.Minutes != old.Minutes {
		line.Was = &Session{old.TaskID, old.Day, old.Start, old.Minutes}
	}
	var details []string
	if next.Title != old.Title {
		details = append(details, "was "+strconv.Quote(old.Title))
	}
	if next.Color != old.Color {
		details = append(details, "now "+next.Color)
	}
	if next.Note != old.Note {
		details = append(details, "a new note")
	}
	if next.Checked != old.Checked {
		details = append(details, map[bool]string{true: "done", false: "not done"}[next.Checked])
	}
	said := func(more ...string) Line {
		line.Detail = strings.Join(append(details, more...), ", ")
		return line
	}
	if rule.ID == "" {
		if len(days) == 0 {
			if e.HabitMinutes != nil {
				return nil, Line{}, errors.New("a habit needs the weekdays on which it is done")
			}
			if next == old {
				return nil, Line{}, errors.New("this changes nothing")
			}
			return []Change{{next, "put"}}, said(), nil
		}
		next = e.repeat(next, days)
		return []Change{forget(old), {next, "put"}}, said(saidDays(next.Cron) + habitWords(next)), nil
	}

	if e.Done != nil {
		return nil, Line{}, errors.New("tick off one occurrence at a time")
	}
	if e.Day != "" && e.Day != old.Day {
		return nil, Line{}, errors.New("give the weekdays to move a repeat to other days")
	}
	revised := rule
	revised.Day, revised.Title, revised.Color, revised.Note, revised.Minutes = from, next.Title, next.Color, next.Note, next.Minutes
	if len(days) == 0 {
		days = weekDays(rule.Cron)
	}
	if len(days) > 0 {
		revised.Cron = weekly(next.Start, days)
	} else if next.Start != old.Start {
		return nil, Line{}, errors.New("this repeat has more than one time a day. Give the weekdays to replace them with a single one")
	}
	if e.HabitMinutes != nil {
		revised.Minimum = *e.HabitMinutes
	}
	revised.Checkable = revised.Minimum > 0
	rule.Day, rule.Checkable = revised.Day, revised.Checkable
	if revised == rule {
		return nil, Line{}, errors.New("this changes nothing")
	}
	list := []Change{{revised, "revise"}}
	// What is checked or over is a fact. Everything else follows the repeat again.
	if old.Cron == "" && !old.Checked && old.Day >= from {
		list = append(list, forget(old))
	}
	line.Day = firstDay(revised)
	if line.Was != nil {
		line.Was.Day = line.Day
	}
	return list, said(saidDays(revised.Cron)+habitWords(revised), "from then on"), nil
}

func lineOf(do string, b Block) Line {
	return Line{Do: do, TaskID: b.TaskID, Title: b.Title, Color: b.Color, Day: b.Day, Start: b.Start, Minutes: b.Minutes}
}
