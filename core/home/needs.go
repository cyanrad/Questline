package home

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"questline/core/config"
	"questline/core/ledger"
	"questline/core/store"
)

// Metric is something the user does that can be counted.
type Metric string

const (
	MetricTasks     Metric = "tasks"
	MetricHours     Metric = "hours"
	MetricProjects  Metric = "projects"
	MetricCoins     Metric = "coins"
	MetricGems      Metric = "gems"
	MetricStreak    Metric = "streak"    // Days in a row with a finished task.
	MetricDawn      Metric = "dawn"      // Tasks finished early in the morning.
	MetricNight     Metric = "night"     // Tasks finished after midnight.
	MetricBoss      Metric = "boss"      // Bosses of one kind beaten.
	MetricSkills    Metric = "skills"    // Skills at a level.
	MetricRooms     Metric = "rooms"     // Rooms owned.
	MetricFurniture Metric = "furniture" // Furniture bought.
)

// Need is what has to be done before something can be bought. It is data rather than code, so that
// whoever writes a catalog can combine what is counted but never invent a new way of counting.
type Need struct {
	Metric Metric      `json:"metric"`
	Goal   int         `json:"goal"`
	Level  int         `json:"level,omitempty"` // Only for skills.
	Boss   config.Boss `json:"boss,omitempty"`  // Only for bosses.
}

var bossNames = map[config.Boss][2]string{
	config.Bomb: {"a bomb", "bombs"}, config.Brute: {"a golem", "golems"}, config.Demon: {"a demon", "demons"},
	config.Elder: {"an elder", "elders"}, config.King: {"a king", "kings"},
}

func (n *Need) check() error {
	if n == nil {
		return nil
	}
	if n.Goal < 1 {
		return errors.New("the goal has to be at least 1")
	}
	if (n.Metric == MetricSkills) != (n.Level > 0) {
		return errors.New("skills, and nothing else, need a level")
	}
	if _, ok := bossNames[n.Boss]; ok != (n.Metric == MetricBoss) || !ok && n.Boss != "" {
		return errors.New("bosses, and nothing else, need a kind of boss")
	}
	if n.Describe() == "" {
		return fmt.Errorf("nothing counts %q", n.Metric)
	}
	return nil
}

// Describe says what has to be done. It always says what is really counted, whoever wrote the catalog.
func (n *Need) Describe() string {
	if n == nil {
		return ""
	}
	count := func(one, many string) string {
		if n.Goal == 1 {
			return one
		}
		return fmt.Sprintf(many, thousands(n.Goal))
	}
	switch n.Metric {
	case MetricTasks:
		return count("Finish a task", "Finish %s tasks")
	case MetricHours:
		return count("Work for an hour", "Work for %s hours")
	case MetricProjects:
		return count("Finish a project", "Finish %s projects")
	case MetricCoins:
		return count("Earn a coin", "Earn %s coins")
	case MetricGems:
		return count("Earn a gem", "Earn %s gems")
	case MetricStreak:
		return count("Finish a task in a day", "Finish tasks %s days in a row")
	case MetricDawn:
		return fmt.Sprintf(count("Finish a task before %d am", "Finish %s tasks before %%d am"), config.DawnEnds)
	case MetricNight:
		return count("Finish a task after midnight", "Finish %s tasks after midnight")
	case MetricBoss:
		names := bossNames[n.Boss]
		return count("Defeat "+names[0], "Defeat %s "+names[1])
	case MetricSkills:
		return fmt.Sprintf(count("Reach level %d in a skill", "Reach level %%d in %s skills"), n.Level)
	case MetricRooms:
		return count("Own a room", "Own %s rooms")
	case MetricFurniture:
		return count("Buy a piece of furniture", "Buy %s pieces of furniture")
	}
	return ""
}

func thousands(n int) string {
	if n < 1000 {
		return fmt.Sprint(n)
	}
	return fmt.Sprintf("%s,%03d", thousands(n/1000), n%1000)
}

// record is everything the user has done that a need can ask for.
type record struct {
	counts map[Metric]int
	bosses map[config.Boss]int
	levels []int // From high to low.
}

// done returns how far along a need is, as a count and the count it takes.
func (r record) done(n *Need) (have, goal int) {
	if n == nil {
		return 0, 0
	}
	switch n.Metric {
	case MetricBoss:
		return min(r.bosses[n.Boss], n.Goal), n.Goal
	case MetricSkills:
		// Every level counts, so that a single skill on its way up is progress too.
		for _, level := range r.levels[:min(n.Goal, len(r.levels))] {
			have += min(level, n.Level)
		}
		return have, n.Goal * n.Level
	}
	return min(r.counts[n.Metric], n.Goal), n.Goal
}

// goal is a need as the user sees it, with how far along they are.
func (r record) goal(n *Need) *Goal {
	if n == nil {
		return nil
	}
	have, want := r.done(n)
	return &Goal{Text: n.Describe(), Have: have, Goal: want, Met: have >= want}
}

func readRecord(ctx context.Context, q store.Querier, zone *time.Location) (record, error) {
	r := record{counts: map[Metric]int{}, bosses: map[config.Boss]int{}}
	var coins, gems, projects int
	err := q.QueryRowContext(ctx, `
		SELECT coalesce(sum(l.amount) FILTER (WHERE l.currency = 'coin'), 0),
		       coalesce(sum(l.amount) FILTER (WHERE l.currency = 'gem'), 0),
		       count(DISTINCT a.source_id) FILTER (WHERE a.source_type = 'project')
		FROM awards a JOIN ledger l ON l.award_id = a.id
		WHERE a.reversed_at IS NULL AND a.source_type IN ('task', 'project')`).Scan(&coins, &gems, &projects)
	if err != nil {
		return r, fmt.Errorf("read earnings: %w", err)
	}
	r.counts[MetricCoins], r.counts[MetricGems], r.counts[MetricProjects] = coins, gems, projects

	// Correcting a finished task grants its award again, but it was still finished when it first was.
	rows, err := q.QueryContext(ctx, `
		SELECT a.basis, (SELECT min(granted_at) FROM awards f WHERE f.source_type = 'task' AND f.source_id = a.source_id)
		FROM awards a WHERE a.source_type = 'task' AND a.reversed_at IS NULL`)
	if err != nil {
		return r, fmt.Errorf("read finished tasks: %w", err)
	}
	defer rows.Close()
	minutes := 0
	var days []int
	for rows.Next() {
		var raw string
		var at int64
		if err := rows.Scan(&raw, &at); err != nil {
			return r, err
		}
		var task struct{ Importance, Impedance, Minutes int }
		if err := json.Unmarshal([]byte(raw), &task); err != nil {
			return r, fmt.Errorf("read finished task: %w", err)
		}
		r.counts[MetricTasks]++
		minutes += task.Minutes
		r.bosses[config.BossFor(task.Importance, task.Impedance, task.Minutes)]++
		when := time.UnixMilli(at).In(zone)
		switch hour := when.Hour(); {
		case hour < config.NightEnds:
			r.counts[MetricNight]++
		case hour < config.DawnEnds:
			r.counts[MetricDawn]++
		}
		// Counted on the calendar, because a day isn't always 24 hours long.
		days = append(days, int(time.Date(when.Year(), when.Month(), when.Day(), 0, 0, 0, 0, time.UTC).Unix()/86400))
	}
	if err := rows.Err(); err != nil {
		return r, err
	}
	r.counts[MetricHours] = minutes / 60
	r.counts[MetricStreak] = longestRun(days)

	skills, err := ledger.ReadSkills(ctx, q)
	if err != nil {
		return r, err
	}
	for _, skill := range skills {
		r.levels = append(r.levels, config.LevelFor(skill.XP).Level)
	}
	slices.SortFunc(r.levels, func(a, b int) int { return b - a })
	return r, nil
}

func longestRun(days []int) int {
	slices.Sort(days)
	days = slices.Compact(days)
	longest, run := 0, 0
	for i, day := range days {
		if i > 0 && day == days[i-1]+1 {
			run++
		} else {
			run = 1
		}
		longest = max(longest, run)
	}
	return longest
}
