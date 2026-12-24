package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"questline/core/store"

	"github.com/zalando/go-keyring"
)

// The test binary plays the part of the command line programs when this is set.
const actEnv = "QUESTLINE_ACT"

func TestMain(m *testing.M) {
	if act := os.Getenv(actEnv); act != "" {
		perform(act, os.Args[1:])
		return
	}
	keyring.MockInit()
	os.Exit(m.Run())
}

func perform(act string, args []string) {
	prompt, _ := io.ReadAll(os.Stdin)
	seen, _ := json.Marshal(map[string]any{"prompt": string(prompt), "args": args, "claude": os.Getenv("ANTHROPIC_API_KEY"), "codex": os.Getenv("CODEX_API_KEY"), "nested": os.Getenv("CLAUDECODE")})
	switch act {
	case "claude":
		fmt.Printf(`{"is_error":false,"result":"","structured_output":%s}`, seen)
	case "claude-text":
		text, _ := json.Marshal("```json\n" + string(seen) + "\n```")
		fmt.Printf(`{"is_error":false,"result":%s}`, text)
	case "claude-logged-out":
		fmt.Print(`{"is_error":true,"result":"Not logged in"}`)
		os.Exit(1)
	case "codex":
		if _, err := os.Stat("schema.json"); err != nil {
			os.Exit(3)
		}
		os.WriteFile("answer.json", seen, 0o600)
	case "broken":
		fmt.Fprint(os.Stderr, "warming up\nthe network is down\n")
		os.Exit(1)
	case "chatty":
		os.WriteFile("answer.json", []byte("Sure! Here you go."), 0o600)
	case "slow":
		time.Sleep(time.Minute)
	}
}

func setup(t *testing.T, act string) *Agent {
	db, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	t.Setenv(actEnv, act)
	a := New(db, "questline-test-"+t.Name(), exec.CommandContext)
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	a.find = func(string) string { return self }
	return a
}

type seen struct {
	Prompt                string
	Args                  []string
	Claude, Codex, Nested string
}

func (a *Agent) mustAsk(t *testing.T) seen {
	t.Helper()
	answer, _, err := a.Ask(t.Context(), "draw a cat", json.RawMessage(`{"type":"object"}`))
	if err != nil {
		t.Fatal(err)
	}
	var s seen
	if err := json.Unmarshal(answer, &s); err != nil {
		t.Fatal(err)
	}
	return s
}

func TestAskClaude(t *testing.T) {
	t.Setenv("CLAUDECODE", "1")
	a := setup(t, "claude")
	if err := a.SaveKey(Claude, " sk-1 "); err != nil {
		t.Fatal(err)
	}
	s := a.mustAsk(t)
	if s.Prompt != "draw a cat" || s.Claude != "sk-1" || s.Nested != "" {
		t.Errorf("it saw %+v", s)
	}
	if i := slices.Index(s.Args, "--tools"); i < 0 || s.Args[i+1] != "" {
		t.Errorf("its tools weren't switched off: %q", s.Args)
	}
	if strings.Contains(strings.Join(s.Args, " "), "sk-1") {
		t.Error("the key is on the command line, where every program can read it")
	}
	t.Setenv(actEnv, "claude-text")
	if s := a.mustAsk(t); s.Prompt != "draw a cat" {
		t.Errorf("a plain answer was read as %+v", s)
	}
}

func TestAskCodex(t *testing.T) {
	a := setup(t, "codex")
	if err := a.Choose(t.Context(), Codex); err != nil {
		t.Fatal(err)
	}
	s := a.mustAsk(t)
	if !strings.HasSuffix(s.Prompt, "draw a cat") || s.Codex != "" {
		t.Errorf("it saw %+v", s)
	}
	if !slices.Contains(s.Args, "read-only") || !slices.Contains(s.Args, "features.shell_tool=false") {
		t.Errorf("it could act: %q", s.Args)
	}
}

func TestTrouble(t *testing.T) {
	for act, want := range map[string]string{"claude-logged-out": "Claude: Not logged in", "broken": "Claude: the network is down"} {
		a := setup(t, act)
		if _, _, err := a.Ask(t.Context(), "", json.RawMessage(`{}`)); err == nil || !strings.HasPrefix(err.Error(), want) {
			t.Errorf("%s: %v", act, err)
		}
	}
	a := setup(t, "chatty")
	if err := a.Choose(t.Context(), Codex); err != nil {
		t.Fatal(err)
	}
	if _, _, err := a.Ask(t.Context(), "", json.RawMessage(`{}`)); err == nil {
		t.Error("took small talk for data")
	}
	a.find = func(string) string { return "" }
	a.paths = map[Provider]string{}
	if _, _, err := a.Ask(t.Context(), "", json.RawMessage(`{}`)); err != ErrMissing {
		t.Errorf("without any program: %v", err)
	}
}

func TestCancel(t *testing.T) {
	a := setup(t, "slow")
	ctx, cancel := context.WithTimeout(t.Context(), 300*time.Millisecond)
	defer cancel()
	start := time.Now()
	if _, _, err := a.Ask(ctx, "", json.RawMessage(`{}`)); err != context.DeadlineExceeded {
		t.Errorf("got %v", err)
	}
	if time.Since(start) > 10*time.Second {
		t.Error("it kept going")
	}
}

func TestStatus(t *testing.T) {
	a := setup(t, "claude")
	a.find = func(program string) string {
		if program == "codex" {
			return "codex"
		}
		return ""
	}
	if err := a.SaveKey(Codex, "key"); err != nil {
		t.Fatal(err)
	}
	want := []Status{{Claude, "Claude", false, false, false}, {Codex, "Codex", true, true, true}}
	if got, err := a.Status(t.Context()); err != nil || !slices.Equal(got, want) {
		t.Errorf("got %+v, %v", got, err)
	}
	if err := a.SaveKey(Codex, ""); err != nil {
		t.Fatal(err)
	}
	if err := a.SaveKey(Codex, ""); err != nil {
		t.Errorf("removing a key that isn't there: %v", err)
	}
	if got, _ := a.Status(t.Context()); got[1].HasKey {
		t.Error("the key is still there")
	}
	if a.SaveKey(Claude, "two words") == nil || a.SaveKey("gemini", "key") == nil || a.Choose(t.Context(), "gemini") == nil {
		t.Error("took nonsense")
	}
	var leaked int
	if err := a.db.QueryRow(`SELECT count(*) FROM settings WHERE value LIKE '%key%'`).Scan(&leaked); err != nil || leaked != 0 {
		t.Errorf("the key is in the database: %d, %v", leaked, err)
	}
}
