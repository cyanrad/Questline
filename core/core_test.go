package core

import (
	"os/exec"
	"strings"
	"testing"

	"questline/core/projects"
	"questline/core/tasks"
)

func TestCoreDoesNotImportWails(t *testing.T) {
	out, err := exec.Command("go", "list", "-deps", "./...").CombinedOutput()
	if err != nil {
		t.Fatalf("go list: %v\n%s", err, out)
	}
	for dep := range strings.FieldsSeq(string(out)) {
		if strings.Contains(dep, "wailsapp") || dep == "questline/services" {
			t.Errorf("core depends on %s", dep)
		}
	}
}

// A new version may ask less XP for a level than the one before, and then some skills are there at once.
func TestLevelsThatBecameCheaperArePaid(t *testing.T) {
	folder := t.TempDir()
	open := func() *Core {
		t.Helper()
		c, err := Open(t.Context(), Options{Folder: folder, Emit: func(string, any) {}, Command: exec.CommandContext})
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	c := open()
	skill, err := c.Tags.Create(t.Context(), "Programming", nil, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	project, err := c.Projects.Create(t.Context(), projects.Input{Title: "P", Vertical: projects.Tech, Importance: 3, Status: projects.Indefinite})
	if err != nil {
		t.Fatal(err)
	}
	minutes := 60
	if _, err := c.Tasks.Create(t.Context(), tasks.Input{ProjectID: project.ID, Title: "T", Importance: 1, Impedance: 1,
		Status: tasks.Done, ActualMinutes: &minutes, TagIDs: []int64{skill.ID}}); err != nil {
		t.Fatal(err)
	}
	// XP that no level was looked up for is the same as XP that wasn't enough for one at the time.
	if _, err := c.db.Exec(`
		INSERT INTO ledger (award_id, currency, tag_id, amount, created_at)
		SELECT award_id, currency, tag_id, 65000, created_at FROM ledger WHERE currency = 'xp'`); err != nil {
		t.Fatal(err)
	}
	if b, err := c.Balances(t.Context()); err != nil || b.Pearls != 0 {
		t.Fatalf("there are %d pearls (%v) before the update, want 0", b.Pearls, err)
	}
	for range 2 { // The second start has nothing left to pay.
		if err := c.Close(); err != nil {
			t.Fatal(err)
		}
		c = open()
		if b, err := c.Balances(t.Context()); err != nil || b.Pearls != 1 {
			t.Errorf("there are %d pearls (%v), want 1", b.Pearls, err)
		}
	}
	if err := c.Close(); err != nil {
		t.Fatal(err)
	}
}
