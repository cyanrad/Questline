package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"questline/core/ledger"
	"questline/core/planner"
	"questline/core/tasks"
)

func TestConvertPersonalBlock(t *testing.T) {
	f := setup(t, &Access{})
	ctx := t.Context()
	if status, body := f.call(`{"method":"Projects.Create","args":[{"title":"P","importance":3,"scale":2,"status":"todo","vertical":"work"}]}`); status != 200 {
		t.Fatal(status, body)
	}
	b := planner.Block{ID: "walk", Day: "2026-12-28", Start: 540, Minutes: 45, Title: "Walk", Color: "life", Note: "Park", Checkable: true, Checked: true}
	rule := planner.Block{ID: "swim", Series: "swim", Day: b.Day, Title: "Swim", Color: "life", Cron: "0 7 * * 1", Minutes: 30}
	if _, err := f.core.Planner.Apply(ctx, 0, []planner.Change{{Action: "put", Block: b}, {Action: "put", Block: rule}}); err != nil {
		t.Fatal(err)
	}
	actual := 35
	in := tasks.Input{ProjectID: 1, Title: "Walk the dog", Description: b.Note, Importance: 3, Impedance: 2, Status: tasks.Done, ExpectedMinutes: 60, ActualMinutes: &actual}
	convert := func(rev int, block planner.Block, want int) {
		t.Helper()
		raw, err := json.Marshal(map[string]any{"method": "questline/api.Planner.Convert", "args": []any{rev, block, in}})
		if err != nil {
			t.Fatal(err)
		}
		if status, body := f.call(string(raw)); status != want {
			t.Fatalf("convert %s: %d %s", block.ID, status, body)
		}
	}
	convert(0, b, 422) // Stale calendar.
	convert(1, rule, 422)
	missing := b
	missing.ID = "gone"
	convert(1, missing, 422)
	bad := b
	bad.Minutes = 12
	convert(1, bad, 422)
	if list, err := f.core.Tasks.List(ctx); err != nil || len(list) != 0 {
		t.Fatal("failed conversion created a task", list, err)
	}
	if balances, err := f.core.Balances(ctx); err != nil || balances != (ledger.Balances{}) {
		t.Fatal("failed conversion paid an award", balances, err)
	}
	if v, err := f.core.Planner.View(ctx, b.Day, b.Day); err != nil || v.Revision != 1 || len(v.Blocks) != 2 || v.Blocks[0] != b {
		t.Fatal("failed conversion changed the calendar", v, err)
	}

	b.Start = 555 // Include the time edit made just before opening the task form.
	convert(1, b, 200)
	convert(1, b, 422)
	convert(2, b, 422) // Even with the current revision this is now a session.
	list, err := f.core.Tasks.List(ctx)
	if err != nil || len(list) != 1 || list[0].Title != in.Title || list[0].Description != b.Note || list[0].ExpectedMinutes != 60 {
		t.Fatal(list, err)
	}
	if balances, err := f.core.Balances(ctx); err != nil || balances.Coins <= 0 || balances.Coins != list[0].Coins {
		t.Fatal("expected one normal task award", balances, list, err)
	}
	want := planner.Block{ID: b.ID, TaskID: list[0].ID, Day: b.Day, Start: b.Start, Minutes: b.Minutes, Note: b.Note}
	v, err := f.core.Planner.View(ctx, b.Day, b.Day)
	if err != nil || v.Revision != 2 || len(v.Sessions) != 1 || len(v.Blocks) != 2 || v.Blocks[0] != want {
		t.Fatal("expected the original slot and one repeat", v, err)
	}
}

func TestPlannerCalls(t *testing.T) {
	f := setup(t, &Access{})
	const read = `{"method":"questline/api.Planner.View","args":["2026-12-28","2026-12-30"]}`
	const write = `{"method":"questline/api.Planner.Apply","args":[0,[{"action":"put","block":{"id":"session","day":"2026-12-30","start":810,"minutes":20,"taskId":1}}]]}`
	for _, call := range []string{
		`{"method":"Projects.Create","args":[{"title":"P","importance":3,"scale":2,"status":"todo","vertical":"work"}]}`,
		`{"method":"Tasks.Create","args":[{"projectId":1,"title":"T","importance":1,"impedance":1,"status":"todo","expectedMinutes":30}]}`,
		write,
	} {
		if status, body := f.call(call); status != 200 {
			t.Fatal(status, body)
		}
	}
	if status, body := f.call(read); status != 200 || !strings.Contains(body, `"revision":1`) || !strings.Contains(body, `"sessions":[{"taskId":1`) {
		t.Fatal(status, body)
	}
	if status, _ := f.call(write); status != 422 {
		t.Fatal("accepted stale revision")
	}
	if status, body := f.call(`{"method":"Tasks.Move","args":[1,"done",18]}`); status != 200 || !strings.Contains(body, `"actualMinutes":18`) {
		t.Fatal(status, body)
	}
	_, balance := f.call(`{"method":"Player.Balances","args":[]}`)
	if status, body := f.call(`{"method":"Planner.Apply","args":[1,[{"action":"remove","block":{"id":"session"}}]]}`); status != 200 {
		t.Fatal(status, body)
	}
	if _, after := f.call(`{"method":"Player.Balances","args":[]}`); balance != after {
		t.Fatal("unscheduling changed the award", balance, after)
	}
	if status, body := f.call(`{"method":"Tasks.List","args":[]}`); status != 200 || !strings.Contains(body, `"status":"done"`) {
		t.Fatal(status, body)
	}
}

func TestConnectingData(t *testing.T) {
	f := setup(t, &Access{})
	data := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/mcp" {
			http.NotFound(w, r)
			return
		}
		w.Write([]byte(`{"result":{"tools":[{"name":"query"},{"name":"search"},{"name":"describe_table"}]}}`))
	}))
	defer data.Close()
	where := func(want string) {
		t.Helper()
		if status, body := f.call(`{"method":"PlanAgent.Link","args":[]}`); status != 200 || !strings.Contains(body, `"address":"`+want+`"`) {
			t.Error(status, body)
		}
	}
	connect := func(address string) int {
		status, _ := f.call(`{"method":"PlanAgent.Connect","args":["` + address + `"]}`)
		return status
	}
	const ask = `{"method":"PlanAgent.Say","args":[0,"/data what did I do",[],{"today":"2026-12-29","now":600,"first":"2026-12-28","selected":[],"projects":[]}]}`
	if status, body := f.call(ask); status != 422 || !strings.Contains(body, "connect your data first") {
		t.Error(status, body)
	}
	where("")
	if status := connect(data.URL); status != 200 {
		t.Error(status)
	}
	where(data.URL + "/mcp")
	// What doesn't work isn't remembered, and an empty address is how to disconnect.
	if status := connect(data.URL + "/elsewhere"); status != 422 {
		t.Error(status)
	}
	where(data.URL + "/mcp")
	if status := connect(" "); status != 200 {
		t.Error(status)
	}
	where("")
}
