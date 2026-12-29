package chat

import (
	"context"
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"questline/core/agent"
	"questline/core/event"
	"questline/core/store"
)

// robot plays a script for every turn, and notes what it was told.
type robot struct {
	choice  agent.Choice
	turns   []agent.Turn
	script  func(ctx context.Context, t agent.Turn, on func(agent.Event)) error
	decided []string
	made    func([]int64)
}

func (r *robot) Choice(context.Context) (agent.Choice, error) { return r.choice, nil }

func (r *robot) Run(ctx context.Context, t agent.Turn, on func(agent.Event)) error {
	r.turns = append(r.turns, t)
	return r.script(ctx, t, on)
}

func (r *robot) Tools(_ string, made func([]int64)) []agent.Tool { r.made = made; return nil }

func (r *robot) Decided(context.Context, int64, int64) ([]string, error) { return r.decided, nil }

var ideas = Subject{Name: "robot", System: "be a robot", Event: event.Chat, Made: Idea}

type fixture struct {
	*testing.T
	*Service
	robot  *robot
	folder string
	ended  chan Message
}

func setup(t *testing.T) *fixture {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	f := &fixture{T: t, folder: filepath.Join(t.TempDir(), "attached"), ended: make(chan Message, 20)}
	f.robot = &robot{choice: agent.Choice{Provider: agent.Claude, Model: "claude-opus-5-6", Effort: agent.Low}, script: says("Hello")}
	f.Service, err = New(t.Context(), db, f.robot, f.robot, ideas, f.folder, func(name string, data any) {
		if m := data.(Message); name == event.Chat && m.EndedAt != nil {
			f.ended <- m
		}
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { f.Close(); db.Close() })
	return f
}

func says(words string) func(context.Context, agent.Turn, func(agent.Event)) error {
	return func(_ context.Context, t agent.Turn, on func(agent.Event)) error {
		on(agent.Event{Kind: agent.Session, Text: string(t.Choice.Provider) + "-session"})
		on(agent.Event{Kind: agent.Text, ID: "1", Text: words})
		return nil
	}
}

// say waits for the answer.
func (f *fixture) say(id int64, text string, images ...string) (State, Message) {
	f.Helper()
	state, err := f.Say(f.Context(), id, text, images, "")
	if err != nil {
		f.Fatal(err)
	}
	return state, <-f.ended
}

func TestConversation(t *testing.T) {
	f := setup(t)
	f.robot.script = func(_ context.Context, _ agent.Turn, on func(agent.Event)) error {
		on(agent.Event{Kind: agent.Session, Text: "s1"})
		on(agent.Event{Kind: agent.Thought, ID: "1", Text: "a cha"})
		on(agent.Event{Kind: agent.Thought, ID: "1", Text: "ir"})
		on(agent.Event{Kind: agent.ToolUse, ID: "t1", Text: "make_furniture"})
		f.robot.made([]int64{7})
		on(agent.Event{Kind: agent.ToolDone, ID: "t1"})
		on(agent.Event{Kind: agent.Text, ID: "2", Text: "Sit down."})
		return nil
	}
	state, answer := f.say(0, "A chair, please\nwith arms")
	if state.ID == 0 || state.Busy != state.ID || len(state.Messages) != 2 || state.Chats[0].Title != "A chair, please" {
		t.Fatalf("got %+v", state)
	}
	kinds := []PartKind{}
	for _, p := range answer.Parts {
		kinds = append(kinds, p.Kind)
		if !p.Done {
			t.Errorf("%+v isn't done", p)
		}
	}
	if !slices.Equal(kinds, []PartKind{Thought, Tool, Idea, Text}) || answer.Parts[0].Text != "a chair" || answer.Parts[2].Idea != 7 || answer.Model != "Opus" || answer.Trouble != "" {
		t.Errorf("answered %+v", answer)
	}
	if turn := f.robot.turns[0]; turn.System != "be a robot" || turn.Prompt != "A chair, please\nwith arms" || turn.Session != "" {
		t.Errorf("it was told %+v", turn)
	}

	// It is all there the next time, and the next message goes on with the session.
	f.robot.decided = []string{"idea 7 (furniture, Chair) was approved"}
	f.robot.script = says("Glad you like it")
	f.say(state.ID, "thanks")
	if turn := f.robot.turns[1]; turn.Session != "s1" || turn.Prompt != "[Since then: idea 7 (furniture, Chair) was approved]\n\nthanks" {
		t.Errorf("it was told %+v", turn)
	}
	again, err := f.Latest(t.Context())
	if err != nil || len(again.Messages) != 4 || again.Messages[3].Parts[0].Text != "Glad you like it" || again.Busy != 0 {
		t.Errorf("later it says %+v, %v", again, err)
	}
}

// Another provider wasn't there for the beginning, so it is told.
func TestChangingTheModel(t *testing.T) {
	f := setup(t)
	state, _ := f.say(0, "one")
	f.robot.choice = agent.Choice{Provider: agent.OpenAI, Model: "gpt-6.3-astra", Effort: agent.Low}
	f.say(state.ID, "two")
	if turn := f.robot.turns[1]; turn.Session != "" || !strings.Contains(turn.Prompt, "user: one\nrobot: Hello\n") || !strings.HasSuffix(turn.Prompt, "\n\ntwo") {
		t.Errorf("it was told %+v", turn)
	}
	f.robot.choice.Provider = agent.Claude
	f.say(state.ID, "three")
	if turn := f.robot.turns[2]; turn.Session != "claude-session" || strings.Contains(turn.Prompt, "one") || !strings.Contains(turn.Prompt, "user: two\n") {
		t.Errorf("back at the first one, it was told %+v", turn)
	}
}

func TestStopAndTrouble(t *testing.T) {
	f := setup(t)
	begun := make(chan bool)
	f.robot.script = func(ctx context.Context, _ agent.Turn, on func(agent.Event)) error {
		on(agent.Event{Kind: agent.Text, ID: "1", Text: "Well"})
		close(begun)
		<-ctx.Done()
		return ctx.Err()
	}
	state, err := f.Say(t.Context(), 0, "hi", nil, "")
	if err != nil {
		t.Fatal(err)
	}
	<-begun
	if _, err := f.Say(t.Context(), 0, "and you?", nil, ""); !errors.Is(err, ErrBusy) {
		t.Errorf("two at once: %v", err)
	}
	if _, err := f.Delete(t.Context(), state.ID); !errors.Is(err, ErrBusy) {
		t.Errorf("deleted while it was talking: %v", err)
	}
	f.Stop()
	if m := <-f.ended; m.Trouble != "stopped" || m.Parts[0].Text != "Well" {
		t.Errorf("stopped with %+v", m)
	}
	f.robot.script = func(context.Context, agent.Turn, func(agent.Event)) error { return errors.New("Claude: Not logged in") }
	if _, m := f.say(state.ID, "again"); m.Trouble != "Claude: Not logged in" {
		t.Errorf("trouble is %+v", m)
	}
	if after, err := f.Delete(t.Context(), state.ID); err != nil || after.ID != 0 || len(after.Chats) != 0 {
		t.Errorf("after deleting: %+v, %v", after, err)
	}
	if _, err := f.Open(t.Context(), state.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("opened a deleted one: %v", err)
	}
	if _, err := f.Say(t.Context(), state.ID, "hello?", nil, ""); !errors.Is(err, ErrNotFound) {
		t.Errorf("went on with a deleted one: %v", err)
	}
	if _, err := f.Say(t.Context(), 0, "  ", nil, ""); !errors.Is(err, ErrEmpty) {
		t.Errorf("said nothing: %v", err)
	}
}

// What was cut off by closing the app doesn't look as if it were still going on.
func TestRestart(t *testing.T) {
	f := setup(t)
	state, _ := f.say(0, "hi")
	if _, err := f.db.Exec(`UPDATE chat_messages SET ended_at = NULL WHERE role = 'robot'`); err != nil {
		t.Fatal(err)
	}
	s, err := New(t.Context(), f.db, f.robot, f.robot, ideas, f.folder, func(string, any) {})
	if err != nil {
		t.Fatal(err)
	}
	again, err := s.Open(t.Context(), state.ID)
	if err != nil || again.Messages[1].Trouble != interrupted || again.Messages[1].EndedAt == nil {
		t.Errorf("after a restart: %+v, %v", again, err)
	}
}

// Conversations about something else stay out of sight.
func TestSubjects(t *testing.T) {
	f := setup(t)
	state, _ := f.say(0, "a chair")
	ended := make(chan Message, 1)
	other, err := New(t.Context(), f.db, f.robot, f.robot, Subject{Name: "planner", System: "plan", Event: event.Planning, Made: Plan}, f.folder, func(name string, data any) {
		if m := data.(Message); name == event.Planning && m.EndedAt != nil {
			ended <- m
		}
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(other.Close)
	f.robot.script = func(context.Context, agent.Turn, func(agent.Event)) error {
		f.robot.made([]int64{3})
		return nil
	}
	mine, err := other.Say(t.Context(), 0, "my day", nil, "It is noon.")
	if err != nil {
		t.Fatal(err)
	}
	if m := <-ended; len(m.Parts) != 1 || m.Parts[0].Kind != Plan || m.Parts[0].Idea != 3 {
		t.Errorf("answered %+v", m)
	}
	turn := f.robot.turns[1]
	if turn.System != "plan" || turn.Prompt != "It is noon.\n\nmy day" || mine.Messages[0].Parts[0].Text != "my day" {
		t.Errorf("it was told %+v and kept %+v", turn, mine.Messages)
	}
	if len(mine.Chats) != 1 || mine.Chats[0].Title != "my day" {
		t.Errorf("the list is %+v", mine.Chats)
	}
	if _, err := other.Open(t.Context(), state.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("opened a conversation of the robot: %v", err)
	}
	if _, err := other.Say(t.Context(), state.ID, "hello", nil, ""); !errors.Is(err, ErrNotFound) {
		t.Errorf("went on with a conversation of the robot: %v", err)
	}
	if after, err := other.Delete(t.Context(), state.ID); err != nil || len(after.Chats) != 1 {
		t.Errorf("after deleting: %+v, %v", after, err)
	}
	if _, err := f.Open(t.Context(), state.ID); err != nil {
		t.Errorf("deleted a conversation of the robot: %v", err)
	}
}

func TestImages(t *testing.T) {
	f := setup(t)
	png := "\x89PNG\r\n\x1a\n and so on"
	name, err := f.Attach("data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(png)))
	if err != nil || filepath.Ext(name) != ".png" {
		t.Fatalf("attached as %q, %v", name, err)
	}
	state, _ := f.say(0, "", name)
	if turn := f.robot.turns[0]; len(turn.Images) != 1 || turn.Images[0].Mime != "image/png" || turn.Prompt == "" {
		t.Errorf("it was told %+v", turn)
	}
	if state.Chats[0].Title != "A picture" || !slices.Equal(state.Messages[0].Images, []string{name}) {
		t.Errorf("kept as %+v", state)
	}
	for what, bad := range map[string]string{"a script": "<svg onload='alert(1)'/>", "nothing": "", "a program": "MZ\x90"} {
		if _, err := f.Attach(base64.StdEncoding.EncodeToString([]byte(bad))); !errors.Is(err, ErrImage) {
			t.Errorf("attached %s: %v", what, err)
		}
	}
	if err := os.WriteFile(filepath.Join(filepath.Dir(f.folder), "secret.png"), []byte(png), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"../secret.png", `..\secret.png`, "nope.png", "", ".", "C:secret.png"} {
		if _, err := f.Say(t.Context(), 0, "look", []string{bad}, ""); err == nil {
			t.Errorf("attached the file %q", bad)
		}
	}
}
