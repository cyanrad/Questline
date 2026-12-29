// Package tasks owns the task board.
package tasks

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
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
)

var (
	ErrNotFound       = errors.New("this task no longer exists")
	ErrTitle          = errors.New("a task needs a title")
	ErrProject        = errors.New("a task needs a project")
	ErrRating         = fmt.Errorf("importance and impedance go from %d to %d", config.MinRating, config.MaxRating)
	ErrStatus         = errors.New("unknown status")
	ErrExpected       = errors.New("a task needs an expected duration")
	ErrActual         = errors.New("a finished task needs its actual duration")
	ErrDurationTooBig = fmt.Errorf("a task can take at most %d hours", config.MaxTaskMinutes/60)
	ErrMoment         = errors.New("this isn't a time of day")
	ErrTags           = fmt.Errorf("a task can have at most %d different tags", config.MaxTagsPerTask)
	ErrTagGone        = errors.New("one of these skills no longer exists")
)

// Input is everything the user can set on a task.
type Input struct {
	ProjectID       int64  `json:"projectId"`
	Title           string `json:"title"`
	Description     string `json:"description"`
	Importance      int    `json:"importance"`
	Impedance       int    `json:"impedance"`
	Status          Status `json:"status"`
	ExpectedMinutes int    `json:"expectedMinutes"`
	ActualMinutes   *int   `json:"actualMinutes"`
	// SpentMinutes is what the user says an unfinished task took so far. Without it, the calendar tells.
	SpentMinutes *int `json:"spentMinutes"`
	// CountedUntil is the local moment up to which the calendar tells what a finished task took. Without it, the user
	// said so.
	CountedUntil *string `json:"countedUntil"`
	TagIDs       []int64 `json:"tagIds"`
}

type Task struct {
	Input
	ID int64 `json:"id"`
	// Coins is what a Done task earned, or what an unfinished one is expected to earn.
	Coins int64 `json:"coins"`
	Bonus int   `json:"bonus"`
	// Shine is how much the coin value shows off. Finished tasks have had their moment, so theirs is 0.
	Shine int `json:"shine"`
	// XP is what the task's skills earned, or are expected to earn, in whole points. Untagged tasks have none.
	XP        int         `json:"xp"`
	Boss      config.Boss `json:"boss"`
	CreatedAt int64       `json:"createdAt"`
	UpdatedAt int64       `json:"updatedAt"`
}

// Worth is what an unfinished task is expected to earn once it took longer than its estimate.
type Worth struct {
	Coins int64         `json:"coins"`
	Shine int           `json:"shine"`
	XP    int           `json:"xp"`
	Boss  config.Boss   `json:"boss"`
	Gains []ledger.Gain `json:"gains"`
}

// Preview is what a task would earn as it is being edited.
type Preview struct {
	Coins int64 `json:"coins"`
	// Bonus is the percentage the description adds.
	Bonus int `json:"bonus"`
	// Words is the length of the description, as the bonus counts it.
	Words int           `json:"words"`
	XP    int           `json:"xp"`
	Gains []ledger.Gain `json:"gains"`
}

type Service struct {
	db   *store.Store
	emit event.Emitter
	now  func() time.Time
}

func New(db *store.Store, emit event.Emitter) *Service {
	return &Service{db: db, emit: emit, now: time.Now}
}

func (s *Service) List(ctx context.Context) ([]Task, error) {
	return query(ctx, s.db, `WHERE t.deleted_at IS NULL ORDER BY t.created_at DESC, t.id DESC`)
}

// Preview tells what a task would earn. A new task has ID 0.
func (s *Service) Preview(ctx context.Context, id int64, in Input) (Preview, error) {
	minutes := in.likely()
	if in.Status == Done {
		minutes = 0
		if in.ActualMinutes != nil {
			minutes = *in.ActualMinutes
		}
	}
	length := words.Count(in.Description)
	p := Preview{Bonus: config.LengthBonus(length), Words: length, Gains: []ledger.Gain{}}
	if minutes <= 0 || minutes > config.MaxTaskMinutes {
		return p, nil
	}
	p.Coins = config.Coins(in.Importance, in.Impedance, minutes, p.Bonus)
	p.XP = xp(minutes, config.XPBonus(p.Bonus), in.TagIDs)

	// A task that is already Done has given its levels.
	var done bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM tasks WHERE id = ? AND status = 'done')`, id).Scan(&done)
	if err != nil || done || len(in.TagIDs) == 0 {
		return p, err
	}
	skills, err := ledger.ReadSkills(ctx, s.db)
	if err != nil {
		return p, err
	}
	p.Gains = skills.Gains(minutes, config.XPBonus(p.Bonus), in.TagIDs)
	return p, nil
}

// Gains lists the levels each unfinished task would bring if it were the next one finished.
// Tasks that wouldn't bring any are left out.
func (s *Service) Gains(ctx context.Context) (map[int64][]ledger.Gain, error) {
	open, err := query(ctx, s.db, `WHERE t.deleted_at IS NULL AND t.status <> 'done'
		AND EXISTS (SELECT 1 FROM task_tags WHERE task_id = t.id)`)
	if err != nil {
		return nil, err
	}
	skills, err := ledger.ReadSkills(ctx, s.db)
	if err != nil {
		return nil, err
	}
	all := map[int64][]ledger.Gain{}
	for _, t := range open {
		bonus := config.XPBonus(config.LengthBonus(words.Count(t.Description)))
		if gains := skills.Gains(t.likely(), bonus, t.TagIDs); len(gains) > 0 {
			all[t.ID] = gains
		}
	}
	return all, nil
}

// Worth tells what unfinished tasks are worth by a moment. Only those that the calendar says took longer than their
// estimate are in it, because all others are still worth what List says.
func (s *Service) Worth(ctx context.Context, until string) (map[int64]Worth, error) {
	if _, err := time.Parse(moment, until); err != nil {
		return nil, ErrMoment
	}
	all := map[int64]Worth{}
	took, err := overdue(ctx, s.db, until)
	if err != nil || len(took) == 0 {
		return all, err
	}
	open, err := query(ctx, s.db, `WHERE t.deleted_at IS NULL AND t.status <> 'done'`)
	if err != nil {
		return nil, err
	}
	skills, err := ledger.ReadSkills(ctx, s.db)
	if err != nil {
		return nil, err
	}
	for _, t := range open {
		minutes, ok := took[t.ID]
		if !ok {
			continue
		}
		t.SpentMinutes = &minutes
		t.forecast()
		w := Worth{Coins: t.Coins, Shine: t.Shine, XP: t.XP, Boss: t.Boss, Gains: []ledger.Gain{}}
		if len(t.TagIDs) > 0 {
			w.Gains = skills.Gains(minutes, config.XPBonus(t.Bonus), t.TagIDs)
		}
		all[t.ID] = w
	}
	return all, nil
}

// likely is how long an unfinished task will have taken at the end: its estimate, or what it already took if that is
// longer.
func (in *Input) likely() int {
	if in.SpentMinutes != nil {
		return max(in.ExpectedMinutes, *in.SpentMinutes)
	}
	return in.ExpectedMinutes
}

// forecast works out what an unfinished task is worth. Its bonus has to be known.
func (t *Task) forecast() {
	minutes := t.likely()
	t.Coins = config.Coins(t.Importance, t.Impedance, minutes, t.Bonus)
	t.Shine = config.Shine(t.Coins)
	t.XP = xp(minutes, config.XPBonus(t.Bonus), t.TagIDs)
	t.Boss = config.BossFor(t.Importance, t.Impedance, minutes)
}

func xp(minutes, bonus int, tagIDs []int64) int {
	if len(tagIDs) == 0 {
		return 0
	}
	return int(config.TaskXP(minutes, bonus) / config.XPScale)
}

func (s *Service) Create(ctx context.Context, in Input) (Task, error) {
	return s.CreateLinked(ctx, in, nil)
}

// CreateLinked lets a caller attach the new task to an existing record in the
// same transaction. A failed link rolls back the task, its tags and any award.
func (s *Service) CreateLinked(ctx context.Context, in Input, link func(*sql.Tx, int64) error) (Task, error) {
	if err := in.normalize(); err != nil {
		return Task{}, err
	}
	return s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) {
		if err := in.checkLinks(ctx, tx, 0); err != nil {
			return 0, err
		}
		res, err := tx.ExecContext(ctx, `
			INSERT INTO tasks (project_id, title, description, importance, impedance, status,
			                   expected_minutes, actual_minutes, spent_minutes, counted_until, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			in.ProjectID, in.Title, in.Description, in.Importance, in.Impedance, in.Status,
			in.ExpectedMinutes, in.ActualMinutes, in.SpentMinutes, in.CountedUntil, now, now)
		if err != nil {
			return 0, fmt.Errorf("create task: %w", err)
		}
		id, err := res.LastInsertId()
		if err != nil {
			return 0, err
		}
		if link != nil {
			if err := link(tx, id); err != nil {
				return 0, err
			}
		}
		return id, setTags(ctx, tx, id, in.TagIDs)
	})
}

func (s *Service) Update(ctx context.Context, id int64, in Input) (Task, error) {
	if err := in.normalize(); err != nil {
		return Task{}, err
	}
	return s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) {
		if err := in.checkLinks(ctx, tx, id); err != nil {
			return 0, err
		}
		res, err := tx.ExecContext(ctx, `
			UPDATE tasks SET project_id = ?, title = ?, description = ?, importance = ?, impedance = ?,
			                 status = ?, expected_minutes = ?, actual_minutes = ?, spent_minutes = ?, counted_until = ?, updated_at = ?
			WHERE id = ? AND deleted_at IS NULL`,
			in.ProjectID, in.Title, in.Description, in.Importance, in.Impedance,
			in.Status, in.ExpectedMinutes, in.ActualMinutes, in.SpentMinutes, in.CountedUntil, now, id)
		if err := changedOne(res, err); err != nil {
			return 0, err
		}
		return id, setTags(ctx, tx, id, in.TagIDs)
	})
}

// Move changes a task's status. Done needs what the user says it took, and Finish is for when they don't say. Moving
// back out keeps what was learned: the task is now expected to take as long as it did. How long it really takes
// is open again.
func (s *Service) Move(ctx context.Context, id int64, status Status, actualMinutes *int) (Task, error) {
	return s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) {
		actual, err := checkStatus(status, actualMinutes)
		if err != nil {
			return 0, err
		}
		res, err := tx.ExecContext(ctx, `
			UPDATE tasks SET status = ?1, actual_minutes = ?2, updated_at = ?3, counted_until = NULL,
			                 spent_minutes = CASE WHEN ?1 <> 'done' THEN spent_minutes END,
			                 expected_minutes = CASE WHEN ?1 <> 'done' THEN coalesce(actual_minutes, expected_minutes) ELSE expected_minutes END
			WHERE id = ?4 AND deleted_at IS NULL`, status, actual, now, id)
		return id, changedOne(res, err)
	})
}

// Delete hides a task and takes back anything it earned. Its history stays in the ledger.
func (s *Service) Delete(ctx context.Context, id int64) error {
	_, err := s.write(ctx, func(tx *sql.Tx, now int64) (int64, error) {
		res, err := tx.ExecContext(ctx,
			`UPDATE tasks SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL`, now, id)
		return id, changedOne(res, err)
	})
	return err
}

// write applies a change and brings the ledger in line with it.
func (s *Service) write(ctx context.Context, change func(tx *sql.Tx, now int64) (int64, error)) (Task, error) {
	var task Task
	err := ledger.Apply(ctx, s.db, s.emit, func(tx *sql.Tx) (*event.Award, error) {
		now := s.now().UnixMilli()
		id, err := change(tx, now)
		if err != nil {
			return nil, err
		}
		if _, err := recount(ctx, tx); err != nil {
			return nil, err
		}
		// Once a task is reopened, it lets go of skills that no longer exist.
		_, err = tx.ExecContext(ctx, `
			DELETE FROM task_tags WHERE task_id = ?1 AND tag_id IN (SELECT id FROM tags WHERE deleted_at IS NOT NULL)
			  AND EXISTS (SELECT 1 FROM tasks WHERE id = ?1 AND status <> 'done')`, id)
		if err != nil {
			return nil, fmt.Errorf("drop deleted skills: %w", err)
		}
		award, err := ledger.SyncTask(ctx, tx, id, now)
		if err != nil {
			return nil, err
		}
		found, err := query(ctx, tx, `WHERE t.id = ?`, id)
		if err != nil {
			return nil, err
		}
		task = found[0]
		return award, nil
	})
	return task, err
}

func (in *Input) normalize() error {
	in.Title = strings.TrimSpace(in.Title)
	actual, err := checkStatus(in.Status, in.ActualMinutes)
	if err == nil && actual != nil && in.ExpectedMinutes == 0 {
		// Work logged after the fact was never estimated. Its real duration is the best estimate if it is reopened.
		in.ExpectedMinutes = *actual
	}
	rated := func(n int) bool { return n >= config.MinRating && n <= config.MaxRating }
	switch {
	case in.Title == "":
		return ErrTitle
	case in.ProjectID == 0:
		return ErrProject
	case !rated(in.Importance) || !rated(in.Impedance):
		return ErrRating
	case err != nil:
		return err
	case in.ExpectedMinutes <= 0:
		return ErrExpected
	case in.ExpectedMinutes > config.MaxTaskMinutes:
		return ErrDurationTooBig
	case len(in.TagIDs) > config.MaxTagsPerTask || hasDuplicates(in.TagIDs):
		return ErrTags
	}
	in.ActualMinutes = actual
	if in.Status == Done {
		in.SpentMinutes = nil
	} else {
		in.CountedUntil = nil
	}
	if in.SpentMinutes != nil && *in.SpentMinutes <= 0 {
		in.SpentMinutes = nil
	}
	if in.SpentMinutes != nil && *in.SpentMinutes > config.MaxTaskMinutes {
		return ErrDurationTooBig
	}
	if in.CountedUntil != nil {
		if _, err := time.Parse(moment, *in.CountedUntil); err != nil {
			return ErrMoment
		}
	}
	return nil
}

// checkLinks makes sure the project and skills still exist. Deleted ones are only hidden, so foreign keys allow them.
// A finished task may keep a skill that was deleted after it earned XP there.
func (in *Input) checkLinks(ctx context.Context, tx *sql.Tx, taskID int64) error {
	ids, err := json.Marshal(append([]int64{}, in.TagIDs...))
	if err != nil {
		return err
	}
	var project bool
	var skills int
	err = tx.QueryRowContext(ctx, `
		SELECT EXISTS (SELECT 1 FROM projects WHERE id = ? AND deleted_at IS NULL),
		       (SELECT count(*) FROM tags WHERE id IN (SELECT value FROM json_each(?))
		         AND (deleted_at IS NULL OR id IN (SELECT tag_id FROM task_tags WHERE task_id = ?)))`,
		in.ProjectID, string(ids), taskID).Scan(&project, &skills)
	switch {
	case err != nil:
		return fmt.Errorf("check task: %w", err)
	case !project:
		return ErrProject
	case skills != len(in.TagIDs):
		return ErrTagGone
	}
	return nil
}

// checkStatus validates a status and returns the actual duration that belongs with it.
func checkStatus(status Status, actual *int) (*int, error) {
	switch status {
	case Todo, Blocked, InProgress:
		return nil, nil
	case Done:
		if actual == nil || *actual <= 0 {
			return nil, ErrActual
		}
		if *actual > config.MaxTaskMinutes {
			return nil, ErrDurationTooBig
		}
		return actual, nil
	}
	return nil, ErrStatus
}

func hasDuplicates(ids []int64) bool {
	sorted := slices.Sorted(slices.Values(ids))
	return len(slices.Compact(sorted)) != len(ids)
}

func setTags(ctx context.Context, tx *sql.Tx, taskID int64, tagIDs []int64) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM task_tags WHERE task_id = ?`, taskID); err != nil {
		return fmt.Errorf("clear tags: %w", err)
	}
	for i, tagID := range tagIDs {
		_, err := tx.ExecContext(ctx,
			`INSERT INTO task_tags (task_id, tag_id, position) VALUES (?, ?, ?)`, taskID, tagID, i)
		if err != nil {
			return fmt.Errorf("tag task: %w", err)
		}
	}
	return nil
}

func changedOne(res sql.Result, err error) error {
	if err != nil {
		return fmt.Errorf("save task: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func query(ctx context.Context, q store.Querier, where string, args ...any) ([]Task, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT t.id, t.project_id, t.title, t.description, t.importance, t.impedance, t.status,
		       t.expected_minutes, t.actual_minutes, t.spent_minutes, t.counted_until, t.created_at, t.updated_at,
		       (SELECT json_group_array(tag_id ORDER BY position) FROM task_tags WHERE task_id = t.id),
		       (SELECT sum(l.amount) FROM awards a JOIN ledger l ON l.award_id = a.id
		        WHERE a.source_type = 'task' AND a.source_id = t.id AND a.reversed_at IS NULL
		          AND l.currency = 'coin'),
		       (SELECT sum(l.amount) FROM awards a JOIN ledger l ON l.award_id = a.id
		        WHERE a.source_type = 'task' AND a.source_id = t.id AND a.reversed_at IS NULL
		          AND l.currency = 'xp')
		FROM tasks t `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("read tasks: %w", err)
	}
	defer rows.Close()

	list := []Task{}
	for rows.Next() {
		var t Task
		var tags string
		var earned, learned sql.NullInt64
		err := rows.Scan(&t.ID, &t.ProjectID, &t.Title, &t.Description, &t.Importance, &t.Impedance, &t.Status,
			&t.ExpectedMinutes, &t.ActualMinutes, &t.SpentMinutes, &t.CountedUntil, &t.CreatedAt, &t.UpdatedAt, &tags, &earned, &learned)
		if err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(tags), &t.TagIDs); err != nil {
			return nil, fmt.Errorf("read task tags: %w", err)
		}
		t.Coins, t.XP = earned.Int64, int(learned.Int64/config.XPScale)
		t.Bonus = config.LengthBonus(words.Count(t.Description))
		if t.Status == Done {
			t.Boss = config.BossFor(t.Importance, t.Impedance, *t.ActualMinutes)
		} else {
			t.forecast()
		}
		list = append(list, t)
	}
	return list, rows.Err()
}
