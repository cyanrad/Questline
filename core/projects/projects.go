// Package projects owns projects and the gems they earn.
package projects

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"questline/core/config"
	"questline/core/event"
	"questline/core/ledger"
	"questline/core/store"
	"questline/core/words"
)

type Status string

const (
	Todo       Status = "todo"
	Blocked    Status = "blocked"
	InProgress Status = "in_progress"
	Done       Status = "done"
	Indefinite Status = "indefinite"
)

// Vertical is the part of life a project belongs to.
type Vertical string

const (
	Life Vertical = "life"
	Work Vertical = "work"
	Tech Vertical = "tech"
)

var (
	ErrNotFound = errors.New("this project no longer exists")
	ErrTitle    = errors.New("a project needs a title")
	ErrRating   = fmt.Errorf("importance and scale go from %d to %d", config.MinRating, config.MaxRating)
	ErrStatus   = errors.New("unknown status")
	ErrVertical = errors.New("a project belongs to Life, Work or Tech")
	ErrHasTasks = errors.New("move or delete this project's tasks first")
)

// Input is everything the user can set on a project.
type Input struct {
	Title       string   `json:"title"`
	Description string   `json:"description"`
	Importance  int      `json:"importance"`
	Scale       *int     `json:"scale"`
	Status      Status   `json:"status"`
	Vertical    Vertical `json:"vertical"`
}

type Project struct {
	Input
	ID int64 `json:"id"`
	// Tickets counts finished tasks. Big ones and bosses still count once here, but more toward the gems.
	Tickets int `json:"tickets"`
	// Gems is what a Done project earned, or what it would earn if it were finished now.
	Gems      int64 `json:"gems"`
	CreatedAt int64 `json:"createdAt"`
	UpdatedAt int64 `json:"updatedAt"`
}

// Preview is what a project would earn. The bonus is the percentage its description adds.
type Preview struct {
	Gems  int64 `json:"gems"`
	Bonus int   `json:"bonus"`
	// Words is the length of the description, as the bonus counts it.
	Words int `json:"words"`
}

type Service struct {
	db   *store.Store
	emit event.Emitter
	now  func() time.Time
}

func New(db *store.Store, emit event.Emitter) *Service {
	return &Service{db: db, emit: emit, now: time.Now}
}

func (s *Service) List(ctx context.Context) ([]Project, error) {
	return query(ctx, s.db, `WHERE p.deleted_at IS NULL ORDER BY p.title COLLATE NOCASE, p.id`)
}

func (s *Service) Create(ctx context.Context, in Input) (Project, error) {
	return s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) { return Add(ctx, tx, in, now) })
}

// Add creates a project as part of a larger change.
func Add(ctx context.Context, tx *sql.Tx, in Input, now int64) (id int64, err error) {
	if err := in.normalize(); err != nil {
		return 0, err
	}
	err = tx.QueryRowContext(ctx, `
		INSERT INTO projects (title, description, importance, scale, status, vertical, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		in.Title, in.Description, in.Importance, in.Scale, in.Status, in.Vertical, now, now).Scan(&id)
	return id, err
}

func (s *Service) Update(ctx context.Context, id int64, in Input) (Project, error) {
	if err := in.normalize(); err != nil {
		return Project{}, err
	}
	return s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) {
		res, err := tx.ExecContext(ctx, `
			UPDATE projects SET title = ?, description = ?, importance = ?, scale = ?, status = ?, vertical = ?, updated_at = ?
			WHERE id = ? AND deleted_at IS NULL`,
			in.Title, in.Description, in.Importance, in.Scale, in.Status, in.Vertical, now, id)
		return id, changedOne(res, err)
	})
}

// Delete hides an empty project and takes back any gems it earned.
func (s *Service) Delete(ctx context.Context, id int64) error {
	_, err := s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) {
		var tasks int
		err := tx.QueryRowContext(ctx,
			`SELECT count(*) FROM tasks WHERE project_id = ? AND deleted_at IS NULL`, id).Scan(&tasks)
		if err != nil {
			return 0, err
		}
		if tasks > 0 {
			return 0, ErrHasTasks
		}
		res, err := tx.ExecContext(ctx, `UPDATE projects SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL`, now, id)
		return id, changedOne(res, err)
	})
	return err
}

// Preview tells what a project would earn as it is being edited. A new project has ID 0.
func (s *Service) Preview(ctx context.Context, id int64, in Input) (Preview, error) {
	length := words.Count(in.Description)
	p := Preview{Bonus: config.LengthBonus(length), Words: length}
	if in.Scale == nil {
		return p, nil
	}
	tickets, err := ledger.PaidTickets(ctx, s.db, id)
	if err != nil {
		return p, err
	}
	p.Gems = config.Gems(in.Importance, *in.Scale, tickets, p.Bonus)
	return p, nil
}

func (s *Service) write(ctx context.Context, change func(tx *sql.Tx, now int64) (int64, error)) (Project, error) {
	var project Project
	err := ledger.Apply(ctx, s.db, s.emit, func(tx *sql.Tx) (*event.Award, error) {
		now := s.now().UnixMilli()
		id, err := change(tx, now)
		if err != nil {
			return nil, err
		}
		award, err := ledger.SyncProject(ctx, tx, id, now)
		if err != nil {
			return nil, err
		}
		found, err := query(ctx, tx, `WHERE p.id = ?`, id)
		if err != nil {
			return nil, err
		}
		project = found[0]
		return award, nil
	})
	return project, err
}

func (in *Input) normalize() error {
	in.Title = strings.TrimSpace(in.Title)
	rated := func(n int) bool { return n >= config.MinRating && n <= config.MaxRating }
	if in.Title == "" {
		return ErrTitle
	}
	if !rated(in.Importance) || in.Scale != nil && !rated(*in.Scale) {
		return ErrRating
	}
	switch in.Vertical {
	case Life, Work, Tech:
	default:
		return ErrVertical
	}
	// Without a scale there is no finish line, so a project can't be anything but Indefinite.
	if in.Scale == nil {
		in.Status = Indefinite
	}
	switch in.Status {
	case Todo, Blocked, InProgress, Done, Indefinite:
		return nil
	}
	return ErrStatus
}

func changedOne(res sql.Result, err error) error {
	if err != nil {
		return fmt.Errorf("save project: %w", err)
	}
	n, err := res.RowsAffected()
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}

func query(ctx context.Context, q store.Querier, where string, args ...any) ([]Project, error) {
	weights, err := ledger.TicketWeights(ctx, q)
	if err != nil {
		return nil, err
	}
	rows, err := q.QueryContext(ctx, `
		SELECT p.id, p.title, p.description, p.importance, p.scale, p.status, p.vertical, p.created_at, p.updated_at,
		       (SELECT count(*) FROM tasks WHERE project_id = p.id AND status = 'done' AND deleted_at IS NULL),
		       (SELECT sum(l.amount) FROM awards a JOIN ledger l ON l.award_id = a.id
		        WHERE a.source_type = 'project' AND a.source_id = p.id AND a.reversed_at IS NULL)
		FROM projects p `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("read projects: %w", err)
	}
	defer rows.Close()

	list := []Project{}
	for rows.Next() {
		var p Project
		var earned sql.NullInt64
		err := rows.Scan(&p.ID, &p.Title, &p.Description, &p.Importance, &p.Scale, &p.Status, &p.Vertical,
			&p.CreatedAt, &p.UpdatedAt, &p.Tickets, &earned)
		if err != nil {
			return nil, err
		}
		if p.Status == Done {
			p.Gems = earned.Int64
		} else if p.Scale != nil {
			p.Gems = config.Gems(p.Importance, *p.Scale, weights[p.ID], config.LengthBonus(words.Count(p.Description)))
		}
		list = append(list, p)
	}
	return list, rows.Err()
}
