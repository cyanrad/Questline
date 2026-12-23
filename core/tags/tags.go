// Package tags owns the skill tree.
package tags

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"questline/core/config"
	"questline/core/ledger"
	"questline/core/store"
)

const maxName = 40

var (
	ErrNotFound = errors.New("this skill no longer exists")
	ErrName     = errors.New("a skill needs a name")
	ErrLongName = fmt.Errorf("a skill's name can have at most %d characters", maxName)
	ErrTaken    = errors.New("there is already a skill with this name")
	ErrCycle    = errors.New("a skill can't grow from itself or from one of its own branches")
	ErrPosition = errors.New("a skill needs a position")
	ErrHasXP    = errors.New("this skill has earned XP, so it can't be deleted")
)

type Tag struct {
	ID       int64   `json:"id"`
	Name     string  `json:"name"`
	ParentID *int64  `json:"parentId"`
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	// Level, and progress toward the next one in thousandths of XP.
	config.Progress
}

type Service struct {
	db  *store.Store
	now func() time.Time
}

func New(db *store.Store) *Service { return &Service{db: db, now: time.Now} }

func (s *Service) List(ctx context.Context) ([]Tag, error) {
	return query(ctx, s.db, `WHERE t.deleted_at IS NULL`)
}

func (s *Service) Create(ctx context.Context, name string, parentID *int64, x, y float64) (Tag, error) {
	return s.write(ctx, func(tx *sql.Tx, now int64) (id int64, err error) {
		if name, err = checkName(ctx, tx, 0, name); err != nil {
			return 0, err
		}
		if err := checkPosition(x, y); err != nil {
			return 0, err
		}
		if err := checkParent(ctx, tx, 0, parentID); err != nil {
			return 0, err
		}
		err = tx.QueryRowContext(ctx, `
			INSERT INTO tags (name, parent_id, x, y, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?) RETURNING id`, name, parentID, x, y, now, now).Scan(&id)
		return id, err
	})
}

func (s *Service) Rename(ctx context.Context, id int64, name string) (Tag, error) {
	return s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) {
		name, err := checkName(ctx, tx, id, name)
		if err != nil {
			return 0, err
		}
		return id, set(ctx, tx, id, `name = ?, updated_at = ?`, name, now)
	})
}

// Reparent moves a skill, with its branches, under another one. A nil parent makes it a root.
// XP that was already shared stays where it is.
func (s *Service) Reparent(ctx context.Context, id int64, parentID *int64) (Tag, error) {
	return s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) {
		if err := checkParent(ctx, tx, id, parentID); err != nil {
			return 0, err
		}
		return id, set(ctx, tx, id, `parent_id = ?, updated_at = ?`, parentID, now)
	})
}

// Place saves where a skill sits in the tree.
func (s *Service) Place(ctx context.Context, id int64, x, y float64) (Tag, error) {
	return s.write(ctx, func(tx *sql.Tx, _ int64) (int64, error) {
		if err := checkPosition(x, y); err != nil {
			return 0, err
		}
		return id, set(ctx, tx, id, `x = ?, y = ?`, x, y)
	})
}

// Delete removes a skill that holds no XP. Its branches move up to its parent.
func (s *Service) Delete(ctx context.Context, id int64) error {
	return s.db.Tx(ctx, func(tx *sql.Tx) error {
		xp, err := ledger.TagXP(ctx, tx, id)
		if err != nil {
			return err
		}
		if xp != 0 {
			return ErrHasXP
		}
		now := s.now().UnixMilli()
		// Names are unique, so a deleted skill gives its name back.
		if err := set(ctx, tx, id, `deleted_at = ?, name = name || ' (deleted ' || id || ')'`, now); err != nil {
			return err
		}
		for _, q := range []string{
			`UPDATE tags SET parent_id = (SELECT parent_id FROM tags WHERE id = ?1), updated_at = ?2 WHERE parent_id = ?1`,
			`DELETE FROM task_tags WHERE tag_id = ?1 AND ?2 > 0`,
		} {
			if _, err := tx.ExecContext(ctx, q, id, now); err != nil {
				return fmt.Errorf("delete skill: %w", err)
			}
		}
		return nil
	})
}

func (s *Service) write(ctx context.Context, change func(tx *sql.Tx, now int64) (int64, error)) (Tag, error) {
	var tag Tag
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		id, err := change(tx, s.now().UnixMilli())
		if err != nil {
			return err
		}
		found, err := query(ctx, tx, `WHERE t.id = ?`, id)
		if err != nil {
			return err
		}
		tag = found[0]
		return nil
	})
	return tag, err
}

func set(ctx context.Context, tx *sql.Tx, id int64, assignments string, args ...any) error {
	res, err := tx.ExecContext(ctx,
		`UPDATE tags SET `+assignments+` WHERE id = ? AND deleted_at IS NULL`, append(args, id)...)
	if err != nil {
		return fmt.Errorf("save skill: %w", err)
	}
	n, err := res.RowsAffected()
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}

func checkName(ctx context.Context, tx *sql.Tx, id int64, name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", ErrName
	}
	if len([]rune(name)) > maxName {
		return "", ErrLongName
	}
	var taken bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM tags WHERE name = ? AND id <> ?)`, name, id).Scan(&taken)
	if err == nil && taken {
		err = ErrTaken
	}
	return name, err
}

func checkPosition(x, y float64) error {
	if math.IsNaN(x+y) || math.IsInf(x+y, 0) {
		return ErrPosition
	}
	return nil
}

// checkParent makes sure a parent exists and isn't the skill itself or anything below it.
func checkParent(ctx context.Context, tx *sql.Tx, id int64, parentID *int64) error {
	if parentID == nil {
		return nil
	}
	var exists, cycle bool
	err := tx.QueryRowContext(ctx, `
		WITH RECURSIVE up (id, parent_id) AS (
			SELECT id, parent_id FROM tags WHERE id = ? AND deleted_at IS NULL
			UNION
			SELECT t.id, t.parent_id FROM tags t JOIN up ON t.id = up.parent_id
		)
		SELECT EXISTS (SELECT 1 FROM up), EXISTS (SELECT 1 FROM up WHERE id = ?)`, *parentID, id).Scan(&exists, &cycle)
	switch {
	case err != nil:
		return fmt.Errorf("check parent: %w", err)
	case !exists:
		return ErrNotFound
	case cycle:
		return ErrCycle
	}
	return nil
}

func query(ctx context.Context, q store.Querier, where string, args ...any) ([]Tag, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT t.id, t.name, t.parent_id, t.x, t.y, coalesce(sum(l.amount), 0)
		FROM tags t LEFT JOIN ledger l ON l.tag_id = t.id AND l.currency = 'xp'
		`+where+` GROUP BY t.id ORDER BY t.name`, args...)
	if err != nil {
		return nil, fmt.Errorf("read skills: %w", err)
	}
	defer rows.Close()
	list := []Tag{}
	for rows.Next() {
		var t Tag
		var xp int64
		if err := rows.Scan(&t.ID, &t.Name, &t.ParentID, &t.X, &t.Y, &xp); err != nil {
			return nil, err
		}
		t.Progress = config.LevelFor(xp)
		list = append(list, t)
	}
	return list, rows.Err()
}
