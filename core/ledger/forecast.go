package ledger

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"

	"questline/core/config"
	"questline/core/store"
)

// Skill is what a forecast needs to know about a tag.
type Skill struct {
	Name     string
	ParentID *int64
	XP       int64
}

type Skills map[int64]Skill

// Gain is how many levels a skill would go up.
type Gain struct {
	TagID  int64  `json:"tagId"`
	Name   string `json:"name"`
	Levels int    `json:"levels"`
}

func ReadSkills(ctx context.Context, q store.Querier) (Skills, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT t.id, t.name, t.parent_id, coalesce(sum(l.amount), 0)
		FROM tags t LEFT JOIN ledger l ON l.tag_id = t.id AND l.currency = 'xp'
		WHERE t.deleted_at IS NULL GROUP BY t.id`)
	if err != nil {
		return nil, fmt.Errorf("read skills: %w", err)
	}
	defer rows.Close()
	skills := Skills{}
	for rows.Next() {
		var id int64
		var s Skill
		if err := rows.Scan(&id, &s.Name, &s.ParentID, &s.XP); err != nil {
			return nil, err
		}
		skills[id] = s
	}
	return skills, rows.Err()
}

func (s Skills) lineage(id int64) config.Lineage {
	line := config.Lineage{id}
	for len(line) < 3 {
		parent := s[line[len(line)-1]].ParentID
		if parent == nil {
			break
		}
		line = append(line, *parent)
	}
	return line
}

// Gains lists the skills that would level up if a task with these tags were finished, biggest gain first.
// The bonus is the percentage added to its XP.
func (s Skills) Gains(minutes, bonus int, tagIDs []int64) []Gain {
	var lineages []config.Lineage
	for _, id := range tagIDs {
		if _, ok := s[id]; ok {
			lineages = append(lineages, s.lineage(id))
		}
	}
	gains := []Gain{}
	for _, share := range config.SplitXP(minutes, bonus, lineages) {
		skill := s[share.TagID]
		if up := config.LevelFor(skill.XP+share.XP).Level - config.LevelFor(skill.XP).Level; up > 0 {
			gains = append(gains, Gain{TagID: share.TagID, Name: skill.Name, Levels: up})
		}
	}
	slices.SortStableFunc(gains, func(a, b Gain) int { return b.Levels - a.Levels })
	return gains
}

// Contribution is the XP one finished task gave to one skill.
type Contribution struct {
	TaskID int64
	Title  string
	XP     int64
	// From says which of the task's tags the XP came through, in thousandths each.
	From map[int64]int64
}

// Contributions lists every task that currently gives a skill XP, latest first.
func Contributions(ctx context.Context, q store.Querier, tagID int64) ([]Contribution, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT t.id, t.title, a.basis
		FROM ledger l JOIN awards a ON a.id = l.award_id JOIN tasks t ON t.id = a.source_id
		WHERE l.currency = 'xp' AND l.tag_id = ? AND l.reverses_id IS NULL
		  AND a.source_type = 'task' AND a.reversed_at IS NULL
		ORDER BY a.granted_at DESC, a.id DESC`, tagID)
	if err != nil {
		return nil, fmt.Errorf("read contributions: %w", err)
	}
	defer rows.Close()
	var list []Contribution
	for rows.Next() {
		c := Contribution{From: map[int64]int64{}}
		var raw string
		var basis taskBasis
		if err := rows.Scan(&c.TaskID, &c.Title, &raw); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(raw), &basis); err != nil {
			return nil, fmt.Errorf("read award basis: %w", err)
		}
		for i, shares := range config.SplitByTag(basis.Minutes, basis.XPBonus, basis.Lineages) {
			for _, share := range shares {
				if share.TagID == tagID {
					c.XP += share.XP
					c.From[basis.Lineages[i][0]] += share.XP
				}
			}
		}
		list = append(list, c)
	}
	return list, rows.Err()
}
