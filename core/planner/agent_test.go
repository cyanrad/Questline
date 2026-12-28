package planner

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"questline/core/agent"
	"questline/core/tasks"
)

type testAssistant func(agent.Turn, func(agent.Event))

func (testAssistant) Choice(context.Context) (agent.Choice, error) {
	return agent.Choice{}, nil
}

func (f testAssistant) Run(_ context.Context, turn agent.Turn, on func(agent.Event)) error {
	f(turn, on)
	return nil
}

func TestAgentCanOnlyPropose(t *testing.T) {
	s := open(t)
	ctx := t.Context()
	if _, err := s.db.Exec("INSERT INTO projects (id,title,importance,status,created_at,updated_at) VALUES (1,'P',3,'indefinite',0,0)"); err != nil {
		t.Fatal(err)
	}
	board := tasks.New(s.db, func(string, any) {})
	task, err := board.Create(ctx, tasks.Input{ProjectID: 1, Title: "Slides", Description: "Private details", Importance: 3, Impedance: 2, ExpectedMinutes: 45, Status: tasks.Todo})
	if err != nil {
		t.Fatal(err)
	}
	apply(t, s, 0, Change{Block{ID: "first", TaskID: task.ID, Day: monday, Start: 540, Minutes: 15, Note: "Private note"}, "put"})
	r := Request{Today: monday, Focus: monday, Now: 480, Projects: []int64{1}, Messages: []Message{{"user", "Organize my day"}}}
	model := testAssistant(func(turn agent.Turn, on func(agent.Event)) {
		if turn.Session != "" || len(turn.Tools) != 2 || turn.Tools[0].Name != "read_week" || turn.Tools[1].Name != "preview_blocks" {
			t.Fatal("unexpected agent capabilities")
		}
		if !strings.Contains(turn.Prompt, `"remainingMinutes":30`) || strings.Contains(turn.Prompt, "Private") {
			t.Fatal(turn.Prompt)
		}
		if _, err := json.Marshal(turn.Tools[1].Schema); err != nil {
			t.Fatal(err)
		}
		if got := turn.Tools[0].Call(ctx, json.RawMessage(`{"day":"2026-12-28"}`)); got.Failed || !strings.Contains(got.Text, "09:00-09:15 Slides") {
			t.Fatal(got)
		}
		preview := turn.Tools[1].Call
		for _, bad := range []string{
			`{"blocks":[]}`,
			`{"blocks":[{"day":"2026-12-28","start":"12:04","minutes":15,"title":"Off grid"}]}`,
			`{"blocks":[{"day":"2026-12-28","start":"23:55","minutes":10,"taskId":1}]}`,
			`{"blocks":[{"day":"2026-12-28","start":"12:05","minutes":15,"id":"first","title":"Overwrite"}]}`,
			`{"blocks":[{"day":"2026-12-28","start":"12:05","minutes":15,"taskId":98}]}`,
		} {
			if got := preview(ctx, json.RawMessage(bad)); !got.Failed {
				t.Fatal("accepted", bad)
			}
		}
		result := preview(ctx, json.RawMessage(`{"blocks":[{"day":"2026-12-28","start":"12:05","minutes":30,"taskId":1},{"day":"2026-12-28","start":"12:35","minutes":15,"title":"Walk"}]}`))
		if result.Failed {
			t.Fatal(result.Text)
		}
		on(agent.Event{Kind: agent.Text, Text: "Review this plan."})
	})
	out, err := s.Suggest(ctx, model, r)
	if err != nil || out.Revision != 1 || len(out.Blocks) != 2 || out.Blocks[0].Start != 725 || out.Blocks[0].TaskID != task.ID {
		t.Fatal(out, err)
	}
	if before := week(t, s, monday); before.Revision != 1 || len(before.Blocks) != 1 {
		t.Fatal("proposal wrote to the calendar", before)
	}
	changes := []Change{{out.Blocks[0], "put"}, {out.Blocks[1], "put"}}
	undo := apply(t, s, out.Revision, changes...)
	if _, err := s.Apply(ctx, out.Revision, changes); err == nil {
		t.Fatal("accepted the same proposal twice")
	}
	apply(t, s, 2, undo...)
	if got := week(t, s, monday); len(got.Blocks) != 1 || got.Blocks[0].ID != "first" {
		t.Fatal("undo did not restore calendar", got)
	}
}

func TestAgentClarification(t *testing.T) {
	s := open(t)
	r := Request{Today: monday, Focus: monday, Messages: []Message{{"user", "Schedule that task"}}}
	model := testAssistant(func(turn agent.Turn, on func(agent.Event)) {
		on(agent.Event{Kind: agent.Text, Text: "Which task?"})
	})
	out, err := s.Suggest(t.Context(), model, r)
	if err != nil || out.Text != "Which task?" || len(out.Blocks) != 0 || week(t, s, monday).Revision != 0 {
		t.Fatal(out, err)
	}
}
