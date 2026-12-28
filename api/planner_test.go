package api

import (
	"strings"
	"testing"
)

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
