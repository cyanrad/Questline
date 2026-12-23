// Package tags owns the skill tree. Phase 1 only needs to read it.
package tags

import (
	"context"
	"fmt"

	"questline/core/config"
	"questline/core/store"
)

type Tag struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	ParentID *int64 `json:"parentId"`
	Level    int    `json:"level"`
}

type Service struct{ db *store.Store }

func New(db *store.Store) *Service { return &Service{db: db} }

func (s *Service) List(ctx context.Context) ([]Tag, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT t.id, t.name, t.parent_id, coalesce(sum(l.amount), 0)
		FROM tags t LEFT JOIN ledger l ON l.tag_id = t.id AND l.currency = 'xp'
		GROUP BY t.id ORDER BY t.name`)
	if err != nil {
		return nil, fmt.Errorf("read tags: %w", err)
	}
	defer rows.Close()
	list := []Tag{}
	for rows.Next() {
		var t Tag
		var xp int64
		if err := rows.Scan(&t.ID, &t.Name, &t.ParentID, &xp); err != nil {
			return nil, err
		}
		t.Level = config.LevelFor(xp).Level
		list = append(list, t)
	}
	return list, rows.Err()
}
