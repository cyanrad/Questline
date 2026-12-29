package planner

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
)

// diary stands in for the records of the user.
type diary struct {
	midnight time.Time
	from, to int
	asked    string
	err      error
}

func (d *diary) Day(_ context.Context, midnight time.Time, from, to int) (string, error) {
	d.midnight, d.from, d.to = midnight, from, to
	return "09:00 steel 5m", d.err
}
func (d *diary) Search(_ context.Context, text string) (string, error) {
	d.asked = "search " + text
	return "tables", d.err
}
func (d *diary) Describe(_ context.Context, table string) (string, error) {
	d.asked = "describe " + table
	return "columns", d.err
}
func (d *diary) Query(_ context.Context, sql string) (string, error) {
	d.asked = "query " + sql
	return "rows", d.err
}

func recorded(t *testing.T) (*desk, *diary) {
	d, records := setup(t), &diary{}
	d.agent.open = func(context.Context) (Records, error) { return records, nil }
	// It is 10:05 for the user, four hours ahead of UTC. Clocks are never quite the same.
	d.agent.now = func() time.Time { return time.Date(2026, 12, 29, 6, 6, 10, 0, time.UTC) }
	return d, records
}

func (d *desk) tools() []string {
	if _, err := d.agent.Around(d.Context(), d.where, d.says); err != nil {
		d.Fatal(err)
	}
	var names []string
	for _, t := range d.agent.Tools("4 claude", func([]int64) {}) {
		names = append(names, t.Name)
	}
	return names
}

func TestReadActivity(t *testing.T) {
	d, records := recorded(t)
	apply(t, d.Service, 0,
		Change{Block{ID: "a", Title: "Sleep", Color: "rest", Day: "2026-12-29", Start: 0, Minutes: 480}, "put"},
		Change{Block{ID: "b", Title: "Call", Color: "meeting", Day: "2026-12-29", Start: 540, Minutes: 20}, "put"},
		Change{Block{ID: "c", Title: "Mail", Color: "work", Day: "2026-12-29", Start: 550, Minutes: 15}, "put"},
		Change{Block{ID: "d", Title: "Lunch", Color: "rest", Day: "2026-12-29", Start: 600, Minutes: 60}, "put"})
	got := d.use("read_activity", `{"day":"2026-12-29"}`)
	for _, want := range []string{"Tue 2026-12-29 from 00:00 to 10:05.", "Empty in the calendar: 08:00-09:00, 09:25-10:00\n", "09:00 steel 5m", "No notes."} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %q in\n%s", want, got)
		}
	}
	// It sees how they name things, but nothing of a project that they hide.
	d.task(1, "Write the pricing email", 3, 30)
	d.task(2, "Secret", 3, 30)
	old := d.task(1, "Ancient", 3, 30)
	if _, err := d.db.Exec(`UPDATE tasks SET status='done', actual_minutes=5, updated_at=0 WHERE id=?`, old); err != nil {
		t.Fatal(err)
	}
	got = d.use("read_activity", `{"day":"2026-12-29"}`)
	if !strings.Contains(got, `finished lately: "Write the pricing email" of "Talk"`+"\n") || !strings.Contains(got, `call their blocks: "Call", "Lunch", "Mail", "Sleep"`) {
		t.Error(got)
	}
	if !records.midnight.Equal(time.Date(2026, 12, 28, 20, 0, 0, 0, time.UTC)) || records.from != 0 || records.to != 605 {
		t.Errorf("%+v", records)
	}
	if got := d.use("read_activity", `{"day":"2026-12-28","from":"22:03"}`); !strings.Contains(got, "Empty in the calendar: 22:00-24:00") || records.to != 1440 {
		t.Error(got)
	}
	if got := d.use("read_activity", `{"day":"2026-12-29","from":"09:00","to":"09:20"}`); !strings.Contains(got, "Empty in the calendar: none") {
		t.Error(got)
	}
	d.refuse("read_activity", `{"day":"2026-12-30"}`, "nobody knows")
	d.refuse("read_activity", `{"day":"2026-12-29","from":"11:00"}`, "nothing between")
	d.refuse("read_activity", `{"day":"2026-12-29","from":"noon"}`, "HH:MM")
	records.err = errors.New("out of reach")
	d.refuse("read_activity", `{"day":"2026-12-29"}`, "out of reach")
}

func TestBlocksFromRecords(t *testing.T) {
	d, _ := recorded(t)
	_, use := d.turn()
	const long = `{"changes":[{"do":"add","day":"2026-12-29","start":"09:00","minutes":10,"title":"Reviewing the shop 0.1.22 release","kind":"tech"}]}`
	const noted = `{"changes":[{"do":"add","day":"2026-12-29","start":"09:00","minutes":10,"title":"Reviewing the shop","note":"0.1.22"}]}`
	// By themselves, notes and long titles are fine.
	if r := use("propose_plan", noted); r.Failed || !strings.Contains(r.Text, "already over") {
		t.Error(r)
	}
	use("read_activity", `{"day":"2026-12-29"}`)
	if r := use("propose_plan", noted); !r.Failed || !strings.Contains(r.Text, "no notes") {
		t.Error(r)
	}
	if r := use("propose_plan", long); r.Failed || !strings.Contains(r.Text, "is too long") || strings.Contains(r.Text, "already over") {
		t.Error(r)
	}
	if r := use("propose_plan", strings.Replace(long, "Reviewing the shop 0.1.22 release", "Working on the shop", 1)); r.Failed || !strings.Contains(r.Text, "doesn't say what they did") {
		t.Error(r)
	}
	if r := use("propose_plan", strings.Replace(long, " 0.1.22 release", "", 1)); r.Failed || strings.Contains(r.Text, "But look") {
		t.Error(r)
	}
}

func TestSlashData(t *testing.T) {
	d, records := recorded(t)
	const add = `{"changes":[{"do":"add","day":"2026-12-29","start":"12:00","minutes":60,"title":"Gym"}]}`
	d.says = "Gym at 12, see /data"
	if names := d.tools(); !slices.Contains(names, "read_activity") || slices.Contains(names, "query_data") {
		t.Error(names)
	}
	d.use("change_calendar", add)

	d.says = " /Data when did I last work out?"
	if names := d.tools(); !slices.Contains(names, "query_data") {
		t.Error(names)
	}
	told, use := d.turn()
	if !strings.HasSuffix(told, dataHint) {
		t.Error(told)
	}
	d.refuse("propose_plan", add, "look at their records first")
	// Looking without an answer isn't enough.
	records.err = errors.New("out of reach")
	if use("search_data", `{"text":"workout"}`); !use("change_calendar", add).Failed {
		t.Error("changed the calendar without having seen anything")
	}
	records.err = nil
	for input, asked := range map[string]string{`search_data {"text":"workout"}`: "search workout", `describe_data {"table":"t"}`: "describe t", `query_data {"sql":"SELECT 1"}`: "query SELECT 1"} {
		tool, input, _ := strings.Cut(input, " ")
		if r := use(tool, input); r.Failed || records.asked != asked {
			t.Error(r, records.asked)
		}
	}
	if r := use("query_data", `{"sql":" "}`); !r.Failed {
		t.Error(r)
	}
	if r := use("change_calendar", add); r.Failed {
		t.Error(r)
	}

	// A server without records says so, and has no tools for them.
	d.agent.open = func(context.Context) (Records, error) { return nil, nil }
	if _, err := d.agent.Around(t.Context(), d.where, d.says); err != errNoRecords {
		t.Error(err)
	}
	d.says = "/database backup at 3"
	if names := d.tools(); slices.Contains(names, "read_activity") {
		t.Error(names)
	}
}
