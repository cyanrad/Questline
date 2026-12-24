package projects

import (
	"errors"
	"path/filepath"
	"testing"

	"questline/core/event"
	"questline/core/ledger"
	"questline/core/store"
	"questline/core/tasks"
)

type fixture struct {
	*testing.T
	*Service
	tasks  *tasks.Service
	awards []event.Award
}

func setup(t *testing.T) *fixture {
	f := &fixture{T: t}
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	emit := func(_ string, data any) {
		if a, ok := data.(event.Award); ok && a.Gems != 0 {
			f.awards = append(f.awards, a)
		}
	}
	f.Service, f.tasks = New(db, emit), tasks.New(db, emit)
	return f
}

func n(i int) *int { return &i }

func (f *fixture) create(scale *int) Project {
	f.Helper()
	p, err := f.Create(f.Context(), Input{Title: "P", Importance: 4, Scale: scale, Status: InProgress, Vertical: Work})
	if err != nil {
		f.Fatal(err)
	}
	return p
}

func (f *fixture) update(p Project) Project {
	f.Helper()
	p, err := f.Update(f.Context(), p.ID, p.Input)
	if err != nil {
		f.Fatal(err)
	}
	return p
}

// addTasks adds finished tasks and returns the last one.
func (f *fixture) addTasks(project int64, count int) (last tasks.Task) {
	f.Helper()
	for range count {
		var err error
		last, err = f.tasks.Create(f.Context(), tasks.Input{
			ProjectID: project, Title: "T", Importance: 1, Impedance: 1, Status: tasks.Done, ActualMinutes: n(10),
		})
		if err != nil {
			f.Fatal(err)
		}
	}
	return last
}

func (f *fixture) wantGems(want int64) {
	f.Helper()
	b, err := ledger.ReadBalances(f.Context(), f.db)
	if err != nil {
		f.Fatal(err)
	}
	if b.Gems != want {
		f.Errorf("balance is %d gems, want %d", b.Gems, want)
	}
}

func (f *fixture) read(id int64) Project {
	f.Helper()
	list, err := query(f.Context(), f.db, `WHERE p.id = ?`, id)
	if err != nil {
		f.Fatal(err)
	}
	return list[0]
}

func TestDoneProjectEarnsGemsForDoneTasksOnly(t *testing.T) {
	f := setup(t)
	p := f.create(n(4))
	f.addTasks(p.ID, 20)
	if _, err := f.tasks.Create(t.Context(), tasks.Input{
		ProjectID: p.ID, Title: "open", Importance: 1, Impedance: 1, Status: tasks.Todo, ExpectedMinutes: 10,
	}); err != nil {
		t.Fatal(err)
	}
	if p = f.read(p.ID); p.Tickets != 20 || p.Gems != 40 {
		t.Errorf("projected %d gems for %d tickets, want 40 for 20", p.Gems, p.Tickets)
	}
	f.wantGems(0)

	p.Status = Done
	p = f.update(p)
	p = f.update(p)
	f.wantGems(40)
	if len(f.awards) != 1 || f.awards[0].Gems != 40 {
		t.Errorf("announced %+v, want one award of 40 gems", f.awards)
	}

	p.Status = InProgress
	f.update(p)
	f.wantGems(0)
}

func TestDoneProjectIgnoresLaterTasks(t *testing.T) {
	f := setup(t)
	p := f.create(n(4))
	last := f.addTasks(p.ID, 4)
	p.Status = Done
	p = f.update(p)
	f.wantGems(8)

	f.addTasks(p.ID, 10)
	if _, err := f.tasks.Move(t.Context(), last.ID, tasks.Todo, nil); err != nil {
		t.Fatal(err)
	}
	f.wantGems(8)
	if p = f.read(p.ID); p.Status != Done || p.Gems != 8 {
		t.Errorf("project is %s with %d gems, want done with 8", p.Status, p.Gems)
	}

	// Correcting a rating uses the tickets it was paid for, not the ones added since.
	p.Scale = n(2)
	preview, err := f.Preview(t.Context(), p.ID, p.Input)
	if err != nil || preview.Gems != 6 {
		t.Errorf("preview is %+v (%v), want 6", preview, err)
	}
	f.update(p)
	f.wantGems(6)
	if len(f.awards) != 1 {
		t.Errorf("a correction should be silent, announced %d awards", len(f.awards))
	}
}

func TestNoScaleIsAlwaysIndefinite(t *testing.T) {
	f := setup(t)
	p := f.create(nil)
	f.addTasks(p.ID, 5)
	p.Status = Done
	if p = f.update(p); p.Status != Indefinite || p.Gems != 0 {
		t.Errorf("project is %s with %d gems, want indefinite with none", p.Status, p.Gems)
	}

	// Removing the scale from a Done project takes its gems back.
	p.Scale, p.Status = n(4), Done
	p = f.update(p)
	f.wantGems(10)
	p.Scale = nil
	f.update(p)
	f.wantGems(0)
}

func TestDelete(t *testing.T) {
	f := setup(t)
	p := f.create(n(4))
	task := f.addTasks(p.ID, 1)
	p.Status = Done
	f.update(p)
	f.wantGems(2)
	if err := f.Delete(t.Context(), p.ID); !errors.Is(err, ErrHasTasks) {
		t.Errorf("deleting a project with tasks gave %v", err)
	}
	if err := f.tasks.Delete(t.Context(), task.ID); err != nil {
		t.Fatal(err)
	}
	if err := f.Delete(t.Context(), p.ID); err != nil {
		t.Fatal(err)
	}
	f.wantGems(0)
	if list, err := f.List(t.Context()); err != nil || len(list) != 0 {
		t.Errorf("still listed: %v (%v)", list, err)
	}
	if err := f.Delete(t.Context(), p.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("deleting twice gave %v", err)
	}
	if _, err := f.tasks.Create(t.Context(), tasks.Input{
		ProjectID: p.ID, Title: "T", Importance: 1, Impedance: 1, Status: tasks.Todo, ExpectedMinutes: 10,
	}); !errors.Is(err, tasks.ErrProject) {
		t.Errorf("adding a task to a deleted project gave %v", err)
	}
}

func TestValidation(t *testing.T) {
	f := setup(t)
	for want, in := range map[error]Input{
		ErrTitle:  {Title: " ", Importance: 3},
		ErrRating: {Title: "P", Importance: 3, Scale: n(6)},
		ErrStatus: {Title: "P", Importance: 3, Scale: n(1), Status: "nope", Vertical: Work},
	} {
		if _, err := f.Create(t.Context(), in); !errors.Is(err, want) {
			t.Errorf("got %v, want %v", err, want)
		}
	}
}

func TestVerticals(t *testing.T) {
	f := setup(t)
	p := f.create(n(3))
	for _, v := range []Vertical{Life, Tech, Work} {
		p.Vertical = v
		if p = f.update(p); p.Vertical != v {
			t.Errorf("it belongs to %q, want %q", p.Vertical, v)
		}
	}
	for _, v := range []Vertical{"", "play"} {
		in := p.Input
		in.Vertical = v
		if _, err := f.Update(t.Context(), p.ID, in); !errors.Is(err, ErrVertical) {
			t.Errorf("vertical %q gave %v", v, err)
		}
	}
	if _, err := f.db.Exec(`UPDATE projects SET vertical = 'play'`); err == nil {
		t.Error("raw SQL could make up a vertical")
	}
}

func TestBigTicketsAndBossesCountForMore(t *testing.T) {
	f := setup(t)
	p := f.create(n(4)) // Each ordinary ticket is worth 2 gems.
	add := func(importance, impedance, minutes int) tasks.Task {
		t.Helper()
		task, err := f.tasks.Create(t.Context(), tasks.Input{
			ProjectID: p.ID, Title: "T", Importance: importance, Impedance: impedance, Status: tasks.Done, ActualMinutes: &minutes,
		})
		if err != nil {
			t.Fatal(err)
		}
		return task
	}
	add(3, 3, 60)         // 54 coins.
	add(4, 4, 420)        // 504 coins.
	bomb := add(5, 1, 10) // 7 coins, but a bomb.
	if p = f.read(p.ID); p.Tickets != 3 || p.Gems != 2+4+6 {
		t.Errorf("%d tickets are worth %d gems, want 3 worth 12", p.Tickets, p.Gems)
	}
	if preview, err := f.Preview(t.Context(), p.ID, p.Input); err != nil || preview.Gems != 12 {
		t.Errorf("preview is %+v (%v), want 12", preview, err)
	}
	// It is the finished task that counts, as it is now.
	minutes := 10
	bomb.Importance, bomb.ActualMinutes = 4, &minutes
	if _, err := f.tasks.Update(t.Context(), bomb.ID, bomb.Input); err != nil {
		t.Fatal(err)
	}
	if p = f.read(p.ID); p.Gems != 2+4+2 {
		t.Errorf("without the bomb it is worth %d gems, want 8", p.Gems)
	}
	bomb.Importance = 5
	if _, err := f.tasks.Update(t.Context(), bomb.ID, bomb.Input); err != nil {
		t.Fatal(err)
	}
	p.Status = Done
	p = f.update(p)
	f.wantGems(12)
	// Correcting it later uses the same weights.
	p.Scale = n(2)
	f.update(p)
	f.wantGems(9)
}
