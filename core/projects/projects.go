// Package projects owns projects. Phase 1 only needs to list them and create one by name.
package projects

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"questline/core/store"
)

const (
	statusIndefinite  = "indefinite"
	defaultImportance = 3
)

var ErrTitle = errors.New("a project needs a title")

type Project struct {
	ID          int64  `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Importance  int    `json:"importance"`
	Scale       *int   `json:"scale"`
	Status      string `json:"status"`
	CreatedAt   int64  `json:"createdAt"`
	UpdatedAt   int64  `json:"updatedAt"`
}

type Service struct {
	db  *store.Store
	now func() time.Time
}

func New(db *store.Store) *Service {
	return &Service{db: db, now: time.Now}
}

func (s *Service) List(ctx context.Context) ([]Project, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, title, description, importance, scale, status, created_at, updated_at
		FROM projects ORDER BY title COLLATE NOCASE, id`)
	if err != nil {
		return nil, fmt.Errorf("read projects: %w", err)
	}
	defer rows.Close()
	list := []Project{}
	for rows.Next() {
		var p Project
		err := rows.Scan(&p.ID, &p.Title, &p.Description, &p.Importance, &p.Scale, &p.Status, &p.CreatedAt, &p.UpdatedAt)
		if err != nil {
			return nil, err
		}
		list = append(list, p)
	}
	return list, rows.Err()
}

// Create adds a project from just a title. With no scale it is Indefinite and earns no gems.
func (s *Service) Create(ctx context.Context, title string) (Project, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return Project{}, ErrTitle
	}
	now := s.now().UnixMilli()
	p := Project{Title: title, Importance: defaultImportance, Status: statusIndefinite, CreatedAt: now, UpdatedAt: now}
	err := s.db.QueryRowContext(ctx, `
		INSERT INTO projects (title, importance, status, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?) RETURNING id`,
		p.Title, p.Importance, p.Status, now, now).Scan(&p.ID)
	if err != nil {
		return Project{}, fmt.Errorf("create project: %w", err)
	}
	return p, nil
}
