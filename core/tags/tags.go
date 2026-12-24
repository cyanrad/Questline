// Package tags owns the skill tree.
package tags

import (
	"cmp"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"questline/core/config"
	"questline/core/event"
	"questline/core/ledger"
	"questline/core/store"
)

const (
	maxName = 40
	// How far to the right of the tree a skill is planted.
	rootSpacing = 260
)

var (
	ErrNotFound = errors.New("this skill no longer exists")
	ErrName     = errors.New("a skill needs a name")
	ErrLongName = fmt.Errorf("a skill's name can have at most %d characters", maxName)
	ErrTaken    = errors.New("there is already a skill with this name")
	ErrCycle    = errors.New("a skill can't grow from itself or from one of its own branches")
	ErrPosition = errors.New("a skill needs a position")
	ErrColor    = errors.New("there is no such color")
	ErrOrphans  = errors.New("choose where every sub-skill goes first")
)

// Color is one the user chose for a skill. What it looks like is up to the theme.
type Color string

const (
	Red     Color = "red"
	Orange  Color = "orange"
	Yellow  Color = "yellow"
	Lime    Color = "lime"
	Green   Color = "green"
	Teal    Color = "teal"
	Sky     Color = "sky"
	Blue    Color = "blue"
	Violet  Color = "violet"
	Magenta Color = "magenta"
	Pink    Color = "pink"
	Silver  Color = "silver"
)

var colors = []Color{Red, Orange, Yellow, Lime, Green, Teal, Sky, Blue, Violet, Magenta, Pink, Silver}

type Tag struct {
	ID       int64   `json:"id"`
	Name     string  `json:"name"`
	ParentID *int64  `json:"parentId"`
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	// Color is empty until one is chosen. The skill then takes after its parent, or gets one by its place among the roots.
	Color Color `json:"color"`
	// Gained is how many levels it went up since the user last saw them.
	Gained int `json:"gained"`
	// Level, and progress toward the next one in thousandths of XP.
	config.Progress
}

type Service struct {
	db   *store.Store
	emit event.Emitter
	now  func() time.Time
}

func New(db *store.Store, emit event.Emitter) *Service {
	return &Service{db: db, emit: emit, now: time.Now}
}

func (s *Service) List(ctx context.Context) ([]Tag, error) {
	return query(ctx, s.db, `WHERE t.deleted_at IS NULL`)
}

// Create adds a skill. The first few are free, and after that each one costs pearls.
func (s *Service) Create(ctx context.Context, name string, parentID *int64, x, y float64) (Tag, error) {
	var made Tag
	err := ledger.Apply(ctx, s.db, s.emit, func(tx *sql.Tx) (*event.Award, error) {
		price, err := Price(ctx, tx)
		if err != nil {
			return nil, err
		}
		now := s.now().UnixMilli()
		id, err := add(ctx, tx, name, parentID, x, y, now)
		if err != nil {
			return nil, err
		}
		if price > 0 {
			if err := ledger.SpendPearls(ctx, tx, ledger.ForSkill, id, price, now); err != nil {
				return nil, err
			}
		}
		found, err := query(ctx, tx, `WHERE t.id = ?`, id)
		if err != nil {
			return nil, err
		}
		made = found[0]
		return nil, nil
	})
	return made, err
}

// Price returns the pearls another skill would cost right now.
func Price(ctx context.Context, q store.Querier) (int64, error) {
	var count int
	if err := q.QueryRowContext(ctx, `SELECT count(*) FROM tags WHERE deleted_at IS NULL`).Scan(&count); err != nil {
		return 0, fmt.Errorf("count skills: %w", err)
	}
	return config.SkillCost(count), nil
}

// Plant adds a root skill beside the rest of the tree, as part of a larger change.
func Plant(ctx context.Context, tx *sql.Tx, name string, now int64) (int64, error) {
	var x, y float64
	err := tx.QueryRowContext(ctx, `SELECT x + ?, y FROM tags WHERE deleted_at IS NULL ORDER BY x DESC LIMIT 1`, rootSpacing).Scan(&x, &y)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, fmt.Errorf("find room for a skill: %w", err)
	}
	return add(ctx, tx, name, nil, x, y, now)
}

func add(ctx context.Context, tx *sql.Tx, name string, parentID *int64, x, y float64, now int64) (id int64, err error) {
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
}

// Update renames and colors a skill, and moves it, with its branches, under another parent.
func (s *Service) Update(ctx context.Context, id int64, name string, parentID *int64, color Color) (Tag, error) {
	if color != "" && !slices.Contains(colors, color) {
		return Tag{}, ErrColor
	}
	return s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) {
		name, err := checkName(ctx, tx, id, name)
		if err != nil {
			return 0, err
		}
		if err := checkParent(ctx, tx, id, parentID); err != nil {
			return 0, err
		}
		return id, set(ctx, tx, id, `name = ?, parent_id = ?, color = ?, updated_at = ?`, name, parentID, color, now)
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

// Move says which parent a sub-skill gets. A nil parent makes it a root.
type Move struct {
	ID       int64  `json:"id"`
	ParentID *int64 `json:"parentId"`
}

// Delete hides a skill once every direct sub-skill has somewhere to go. Pearls its levels earned are kept,
// and finished tasks keep their record of it. Unfinished ones let go of it.
func (s *Service) Delete(ctx context.Context, id int64, moves []Move) error {
	return s.db.Tx(ctx, func(tx *sql.Tx) error {
		now := s.now().UnixMilli()
		for _, m := range moves {
			if m.ParentID != nil && *m.ParentID == id {
				return ErrOrphans
			}
			if err := checkParent(ctx, tx, m.ID, m.ParentID); err != nil {
				return err
			}
			if err := set(ctx, tx, m.ID, `parent_id = ?, updated_at = ?`, m.ParentID, now); err != nil {
				return err
			}
		}
		var orphans bool
		err := tx.QueryRowContext(ctx,
			`SELECT EXISTS (SELECT 1 FROM tags WHERE parent_id = ? AND deleted_at IS NULL)`, id).Scan(&orphans)
		if err != nil {
			return fmt.Errorf("check sub-skills: %w", err)
		}
		if orphans {
			return ErrOrphans
		}
		// Names are unique, so a deleted skill gives its name back.
		if err := set(ctx, tx, id, `deleted_at = ?, name = name || ' (deleted ' || id || ')'`, now); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `
			DELETE FROM task_tags WHERE tag_id = ? AND task_id IN (SELECT id FROM tasks WHERE status <> 'done')`, id)
		if err != nil {
			return fmt.Errorf("untag tasks: %w", err)
		}
		return nil
	})
}

// MarkSeen records that the user has been shown every level gained so far.
func (s *Service) MarkSeen(ctx context.Context) ([]Tag, error) {
	list, err := s.List(ctx)
	if err != nil {
		return nil, err
	}
	err = s.db.Tx(ctx, func(tx *sql.Tx) error {
		for i := range list {
			if list[i].Gained == 0 {
				continue
			}
			if _, err := tx.ExecContext(ctx, `UPDATE tags SET seen_level = ? WHERE id = ?`, list[i].Level, list[i].ID); err != nil {
				return fmt.Errorf("mark levels seen: %w", err)
			}
			list[i].Gained = 0
		}
		return nil
	})
	return list, err
}

// Branch is a skill that shares its XP with the one being looked at. XP is in thousandths.
type Branch struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Level int    `json:"level"`
	XP    int64  `json:"xp"`
}

type Source struct {
	TaskID int64  `json:"taskId"`
	Title  string `json:"title"`
	XP     int64  `json:"xp"`
}

// Detail explains where a skill's XP came from.
type Detail struct {
	XP       int64    `json:"xp"`
	Direct   int64    `json:"direct"`
	Branches []Branch `json:"branches"`
	Tasks    []Source `json:"tasks"`
}

// Detail lists the sub-skills and tasks behind a skill's level. Children and grandchildren are always
// included because they share what they earn. Others are included if they did so before being moved.
func (s *Service) Detail(ctx context.Context, id int64) (Detail, error) {
	d := Detail{Branches: []Branch{}, Tasks: []Source{}}
	contributions, err := ledger.Contributions(ctx, s.db, id)
	if err != nil {
		return d, err
	}
	from := map[int64]int64{}
	for _, c := range contributions {
		d.XP += c.XP
		d.Tasks = append(d.Tasks, Source{TaskID: c.TaskID, Title: c.Title, XP: c.XP})
		for tag, xp := range c.From {
			from[tag] += xp
		}
	}
	d.Direct = from[id]

	// A deleted skill only appears for the XP it already shared.
	all, err := query(ctx, s.db, `WHERE t.deleted_at IS NULL OR EXISTS (SELECT 1 FROM ledger WHERE tag_id = t.id)`)
	if err != nil {
		return d, err
	}
	gone, err := deleted(ctx, s.db)
	if err != nil {
		return d, err
	}
	parents := map[int64]*int64{}
	for _, t := range all {
		parents[t.ID] = t.ParentID
	}
	for _, t := range all {
		if t.ID == id {
			continue
		}
		below := !gone[t.ID] && t.ParentID != nil && (*t.ParentID == id || parents[*t.ParentID] != nil && *parents[*t.ParentID] == id)
		if below || from[t.ID] > 0 {
			d.Branches = append(d.Branches, Branch{ID: t.ID, Name: t.Name, Level: t.Level, XP: from[t.ID]})
		}
	}
	slices.SortStableFunc(d.Branches, func(a, b Branch) int { return cmp.Compare(b.XP, a.XP) })
	return d, nil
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

func deleted(ctx context.Context, q store.Querier) (map[int64]bool, error) {
	rows, err := q.QueryContext(ctx, `SELECT id FROM tags WHERE deleted_at IS NOT NULL`)
	if err != nil {
		return nil, fmt.Errorf("read deleted skills: %w", err)
	}
	defer rows.Close()
	ids := map[int64]bool{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids[id] = true
	}
	return ids, rows.Err()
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
		SELECT t.id, t.name, t.parent_id, t.x, t.y, t.color, t.seen_level, coalesce(sum(l.amount), 0)
		FROM tags t LEFT JOIN ledger l ON l.tag_id = t.id AND l.currency = 'xp'
		`+where+` GROUP BY t.id ORDER BY t.name`, args...)
	if err != nil {
		return nil, fmt.Errorf("read skills: %w", err)
	}
	defer rows.Close()
	list := []Tag{}
	for rows.Next() {
		var t Tag
		var seen int
		var xp int64
		if err := rows.Scan(&t.ID, &t.Name, &t.ParentID, &t.X, &t.Y, &t.Color, &seen, &xp); err != nil {
			return nil, err
		}
		t.Progress = config.LevelFor(xp)
		t.Gained = max(t.Level-seen, 0)
		list = append(list, t)
	}
	return list, rows.Err()
}
