package agent

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// Image is a picture that goes along with a message.
type Image struct {
	Path string
	Mime string
}

// Turn is one message to the model, and everything it needs for an answer.
type Turn struct {
	Choice Choice
	// System tells it who it is. It is sent once per session.
	System string
	Prompt string
	Images []Image
	// Session continues an earlier conversation with the same provider.
	Session string
	Tools   []Tool
}

type EventKind string

const (
	// Session tells under which name the conversation can be continued.
	Session EventKind = "session"
	Text    EventKind = "text"
	Thought EventKind = "thought"
	// ToolUse is a tool the model has begun to use, and ToolDone that it is through.
	ToolUse  EventKind = "tool"
	ToolDone EventKind = "tool-done"
)

// Event is something that happened during a turn. Events with the same ID belong to one piece of the answer.
type Event struct {
	Kind   EventKind
	ID     string
	Text   string // What to add to it. For a tool it is the name.
	Failed bool
}

// reader turns the lines that a program prints into events. A failure ends the turn.
type reader func(line []byte, on func(Event)) error

// Run sends a turn and reports what comes back until the model is done.
func (a *Agent) Run(ctx context.Context, t Turn, on func(Event)) error {
	if err := t.Choice.check(); err != nil {
		return err
	}
	m, _ := makerOf(t.Choice.Provider)
	path := a.path(m)
	if path == "" {
		if !slices.ContainsFunc(makers, func(m maker) bool { return a.path(m) != "" }) {
			return ErrMissing
		}
		return fmt.Errorf("%s isn't installed", m.name)
	}
	key, err := a.key(m.provider)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(a.folder, 0o700); err != nil {
		return fmt.Errorf("make a place for the agent: %w", err)
	}
	// What only this turn needs, and the token of the tools with it, is gone afterward.
	scratch, err := os.MkdirTemp("", "questline-agent-")
	if err != nil {
		return fmt.Errorf("make a place for the agent: %w", err)
	}
	defer os.RemoveAll(scratch)
	server, err := serveTools(ctx, t.Tools)
	if err != nil {
		return err
	}
	defer server.close()

	prepare := claudeTurn
	if m.provider == OpenAI {
		prepare = codexTurn
	}
	args, stdin, read, err := prepare(t, server, scratch)
	if err != nil {
		return err
	}

	// Ending the context ends the program, so it also ends if the reading fails.
	running, stop := context.WithCancel(ctx)
	defer stop()
	cmd := a.command(running, path, args...)
	cmd.Dir = a.folder
	// Questline may itself have been started by one of them, and must not look like a part of that session.
	cmd.Env = slices.DeleteFunc(os.Environ(), func(v string) bool {
		name, _, _ := strings.Cut(v, "=")
		return slices.Contains(sessionEnv, name)
	})
	if key != "" {
		cmd.Env = append(cmd.Env, m.keyEnv+"="+key)
	}
	cmd.Stdin = strings.NewReader(stdin)
	var complaints strings.Builder
	cmd.Stderr = &complaints
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("start %s: %w", m.name, err)
	}

	// A line can hold a whole drawing, and more than one.
	lines := bufio.NewScanner(out)
	lines.Buffer(make([]byte, 64<<10), 16<<20)
	var trouble error
	for lines.Scan() {
		line := lines.Bytes()
		if len(line) == 0 || line[0] != '{' {
			continue
		}
		if err := read(line, on); err != nil && trouble == nil {
			trouble = err
		}
	}
	if err := lines.Err(); err != nil && trouble == nil {
		trouble = err
		stop()
	}
	ended := cmd.Wait()
	switch {
	case ctx.Err() != nil:
		return ctx.Err()
	case trouble != nil:
		return fmt.Errorf("%s: %w", m.name, trouble)
	case ended != nil:
		if said := brief(lastLine(complaints.String())); said != "" {
			ended = errors.New(said)
		}
		return fmt.Errorf("%s: %w", m.name, ended)
	}
	return nil
}

// sessionEnv is what Claude Code sets for the programs that it starts.
var sessionEnv = []string{"CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_CHILD_SESSION", "CLAUDE_CODE_SSE_PORT"}

func writeJSON(folder, name string, value any) (string, error) {
	raw, err := json.Marshal(value)
	if err != nil {
		return "", err
	}
	return writeFile(folder, name, raw)
}

func writeFile(folder, name string, content []byte) (string, error) {
	path := filepath.Join(folder, name)
	if err := os.WriteFile(path, content, 0o600); err != nil {
		return "", fmt.Errorf("prepare the agent: %w", err)
	}
	return path, nil
}

func lastLine(s string) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	return strings.TrimPrefix(strings.TrimSpace(lines[len(lines)-1]), "ERROR: ")
}

func brief(s string) string {
	r := []rune(strings.Join(strings.Fields(s), " "))
	if len(r) > 240 {
		return string(r[:240]) + "..."
	}
	return string(r)
}
