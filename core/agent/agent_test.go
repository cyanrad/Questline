package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"questline/core/store"
)

// The test binary plays the part of the command line programs when this is set.
const actEnv = "QUESTLINE_ACT"

func TestMain(m *testing.M) {
	if act := os.Getenv(actEnv); act != "" {
		perform(act, os.Args[1:])
		return
	}
	os.Exit(m.Run())
}

func argument(args []string, name string) string {
	if i := slices.Index(args, name); i >= 0 {
		return args[i+1]
	}
	return ""
}

// use calls the tool of the test the way a program does, and returns what it said.
func use(url, authorization, name string) string {
	req, _ := http.NewRequest("POST", url, strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"`+name+`","arguments":{"n":2}}}`))
	req.Header.Set("Authorization", authorization)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err.Error()
	}
	raw, _ := io.ReadAll(res.Body)
	return string(raw)
}

func perform(act string, args []string) {
	stdin, _ := io.ReadAll(os.Stdin)
	seen, _ := json.Marshal(map[string]any{"stdin": string(stdin), "args": args, "claude": os.Getenv("ANTHROPIC_API_KEY"), "codex": os.Getenv("CODEX_API_KEY"), "nested": os.Getenv("CLAUDECODE")})
	quoted, _ := json.Marshal(string(seen))
	switch act {
	case "claude":
		raw, _ := os.ReadFile(argument(args, "--mcp-config"))
		var tools struct {
			Servers map[string]struct {
				URL     string            `json:"url"`
				Headers map[string]string `json:"headers"`
			} `json:"mcpServers"`
		}
		json.Unmarshal(raw, &tools)
		server := tools.Servers["questline"]
		fmt.Println(`{"type":"system","subtype":"init","session_id":"s1"}`)
		fmt.Println(`{"type":"stream_event","event":{"type":"message_start"}}`)
		fmt.Println(`{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"hm"}}}`)
		fmt.Println(`{"type":"stream_event","event":{"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"t1","name":"mcp__questline__double"}}}`)
		result, _ := json.Marshal(use(server.URL, server.Headers["Authorization"], "double"))
		fmt.Println(`{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","is_error":false}]}}`)
		fmt.Println(`{"type":"stream_event","event":{"type":"message_start"}}`)
		fmt.Printf(`{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":%s}}}`+"\n", result)
		fmt.Printf(`{"type":"stream_event","event":{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":%s}}}`+"\n", quoted)
		fmt.Println(`{"type":"result","is_error":false}`)
	case "claude-logged-out":
		fmt.Println(`{"type":"result","is_error":true,"result":"Not logged in"}`)
		os.Exit(1)
	case "codex":
		fmt.Println(`{"type":"thread.started","thread_id":"th"}`)
		fmt.Println(`{"type":"item.started","item":{"id":"i0","type":"mcp_tool_call","tool":"double","status":"in_progress","error":null}}`)
		fmt.Println(`{"type":"item.completed","item":{"id":"i0","type":"mcp_tool_call","tool":"double","status":"failed","error":{"message":"no"}}}`)
		fmt.Println(`{"type":"item.updated","item":{"id":"i1","type":"agent_message","text":"Hel"}}`)
		fmt.Println(`{"type":"item.completed","item":{"id":"i1","type":"agent_message","text":"Hello"}}`)
		fmt.Printf(`{"type":"item.completed","item":{"id":"i2","type":"agent_message","text":%s}}`+"\n", quoted)
		fmt.Println(`{"type":"turn.completed"}`)
	case "codex-limit":
		fmt.Println(`{"type":"turn.failed","error":{"message":"You've hit your usage limit"}}`)
		os.Exit(1)
	case "broken":
		fmt.Fprint(os.Stderr, "warming up\nERROR: the network is down\n")
		os.Exit(1)
	case "slow":
		fmt.Println(`{"type":"system","subtype":"init","session_id":"s1"}`)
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
	a := New(db, &FileVault{Path: filepath.Join(t.TempDir(), "keys.json")}, filepath.Join(t.TempDir(), "agent"), exec.CommandContext)
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	a.find = func(string) string { return self }
	return a
}

var (
	opus  = Choice{Claude, "claude-opus-5-6", Medium}
	astra = Choice{OpenAI, "gpt-6.3-astra", Low}
)

var double = Tool{Name: "double", Description: "Doubles n", Schema: object{"type": "object"}, Call: func(_ context.Context, input json.RawMessage) Result {
	var in struct{ N int }
	if err := json.Unmarshal(input, &in); err != nil {
		return Failure(err)
	}
	return Result{Text: fmt.Sprint("it is ", in.N*2), Picture: []byte("\x89PNG\r\n\x1a\n")}
}}

// ran is what came of a turn, with the pieces put together.
type ran struct {
	order   []string
	pieces  map[string]string
	session string
	failed  []string
}

func (a *Agent) mustRun(t *testing.T, turn Turn) ran {
	t.Helper()
	r := ran{pieces: map[string]string{}}
	err := a.Run(t.Context(), turn, func(e Event) {
		switch e.Kind {
		case Session:
			r.session = e.Text
		case ToolDone:
			if e.Failed {
				r.failed = append(r.failed, e.ID)
			}
		default:
			key := string(e.Kind) + " " + e.ID
			if _, ok := r.pieces[key]; !ok {
				r.order = append(r.order, key)
			}
			r.pieces[key] += e.Text
		}
	})
	if err != nil {
		t.Fatal(err)
	}
	return r
}

// last reads what the stand-in saw, which it says at the end.
func (r ran) last(t *testing.T) (seen struct {
	Stdin                 string
	Args                  []string
	Claude, Codex, Nested string
}) {
	t.Helper()
	if err := json.Unmarshal([]byte(r.pieces[r.order[len(r.order)-1]]), &seen); err != nil {
		t.Fatal(err)
	}
	return seen
}

func picture(t *testing.T) Image {
	path := filepath.Join(t.TempDir(), "p.png")
	if err := os.WriteFile(path, []byte("picture"), 0o600); err != nil {
		t.Fatal(err)
	}
	return Image{path, "image/png"}
}

func TestClaude(t *testing.T) {
	t.Setenv("CLAUDECODE", "1")
	a := setup(t, "claude")
	if err := a.SaveKey(Claude, " sk-1 "); err != nil {
		t.Fatal(err)
	}
	r := a.mustRun(t, Turn{Choice: opus, System: "You are a robot", Prompt: "hello", Images: []Image{picture(t)}, Session: "s0", Tools: []Tool{double}})
	if want := []string{"thought 1.0", "tool t1", "text 2.0", "text 2.1"}; !slices.Equal(r.order, want) || r.session != "s1" {
		t.Errorf("got %q in session %q", r.order, r.session)
	}
	if r.pieces["tool t1"] != "double" || !strings.Contains(r.pieces["text 2.0"], "it is 4") || !strings.Contains(r.pieces["text 2.0"], "image/png") {
		t.Errorf("the tool gave %q", r.pieces["text 2.0"])
	}
	seen := r.last(t)
	if !strings.Contains(seen.Stdin, `"hello"`) || !strings.Contains(seen.Stdin, "cGljdHVyZQ==") || seen.Claude != "sk-1" || seen.Nested != "" {
		t.Errorf("it saw %+v", seen)
	}
	if i := slices.Index(seen.Args, "--tools"); i < 0 || seen.Args[i+1] != "" || argument(seen.Args, "--resume") != "s0" {
		t.Errorf("it ran with %q", seen.Args)
	}
	if strings.Contains(strings.Join(seen.Args, " "), "sk-1") {
		t.Error("the key is on the command line, where every program can read it")
	}
}

func TestCodex(t *testing.T) {
	a := setup(t, "codex")
	image := picture(t)
	r := a.mustRun(t, Turn{Choice: astra, System: "You are a robot", Prompt: "hello", Images: []Image{image}, Tools: []Tool{double}})
	if want := []string{"tool i0", "text i1", "text i2"}; !slices.Equal(r.order, want) || r.session != "th" || r.pieces["text i1"] != "Hello" || !slices.Equal(r.failed, []string{"i0"}) {
		t.Errorf("got %+v", r)
	}
	seen := r.last(t)
	if seen.Stdin != "You are a robot\n\nhello" || argument(seen.Args, "-i") != image.Path {
		t.Errorf("it saw %+v", seen)
	}
	if !slices.Contains(seen.Args, "sandbox_mode=read-only") || !slices.Contains(seen.Args, "features.shell_tool=false") {
		t.Errorf("it could act: %q", seen.Args)
	}
	// It already knows who it is when a conversation goes on.
	seen = a.mustRun(t, Turn{Choice: astra, System: "You are a robot", Prompt: "more", Session: "th"}).last(t)
	if seen.Stdin != "more" || !slices.Equal(seen.Args[:2], []string{"exec", "resume"}) || !slices.Equal(seen.Args[len(seen.Args)-2:], []string{"th", "-"}) {
		t.Errorf("it went on with %+v", seen)
	}
}

func TestTrouble(t *testing.T) {
	for act, want := range map[string]struct {
		who  Choice
		said string
	}{
		"claude-logged-out": {opus, "Claude: Not logged in"}, "codex-limit": {astra, "OpenAI: You've hit your usage limit"}, "broken": {opus, "Claude: the network is down"},
	} {
		if err := setup(t, act).Run(t.Context(), Turn{Choice: want.who}, func(Event) {}); err == nil || err.Error() != want.said {
			t.Errorf("%s: %v", act, err)
		}
	}
	a := setup(t, "claude")
	if err := a.Run(t.Context(), Turn{Choice: Choice{Claude, "gpt-6.3-astra", Low}}, func(Event) {}); !errors.Is(err, ErrChoice) {
		t.Errorf("a model of somebody else: %v", err)
	}
	a.find = func(string) string { return "" }
	if err := a.Run(t.Context(), Turn{Choice: opus}, func(Event) {}); !errors.Is(err, ErrMissing) {
		t.Errorf("without any program: %v", err)
	}
}

func TestStop(t *testing.T) {
	a := setup(t, "slow")
	ctx, cancel := context.WithCancel(t.Context())
	start := time.Now()
	// It is stopped as soon as it has said something.
	if err := a.Run(ctx, Turn{Choice: opus}, func(Event) { cancel() }); !errors.Is(err, context.Canceled) {
		t.Errorf("got %v", err)
	}
	if time.Since(start) > 10*time.Second {
		t.Error("it kept going")
	}
}

// The tools are open to nobody but the program they were made for.
func TestToolsAreGuarded(t *testing.T) {
	s, err := serveTools(t.Context(), []Tool{double})
	if err != nil {
		t.Fatal(err)
	}
	defer s.close()
	if !strings.HasPrefix(s.url, "http://127.0.0.1:") {
		t.Errorf("they are at %s", s.url)
	}
	if got := use(s.url, "Bearer guess", "double"); strings.Contains(got, "it is") {
		t.Errorf("a stranger got %s", got)
	}
	if got := use(s.url, "Bearer "+s.token, "delete_everything"); !strings.Contains(got, "no such tool") {
		t.Errorf("an unknown tool gave %s", got)
	}
	req, _ := http.NewRequest("POST", s.url, bytes.NewReader([]byte(`{"jsonrpc":"2.0","method":"notifications/initialized"}`)))
	req.Header.Set("Authorization", "Bearer "+s.token)
	if res, err := http.DefaultClient.Do(req); err != nil || res.StatusCode != http.StatusAccepted {
		t.Errorf("a notification gave %v, %v", res, err)
	}
}

// Small jobs go to a faster model of the same provider, until the user picks another one just for them.
func TestQuickChoice(t *testing.T) {
	a := setup(t, "claude")
	quick := Quick{a}
	if err := a.Choose(t.Context(), opus); err != nil {
		t.Fatal(err)
	}
	if got, err := quick.Choice(t.Context()); err != nil || got.Provider != Claude || got.Model == opus.Model || got.Effort != Low || got.check() != nil {
		t.Errorf("by itself it picks %+v, %v", got, err)
	}
	luna := Choice{OpenAI, "gpt-6-luna", High}
	if err := quick.Choose(t.Context(), luna); err != nil {
		t.Fatal(err)
	}
	if got, _ := quick.Choice(t.Context()); got != luna {
		t.Errorf("chose %+v", got)
	}
	if got, _ := a.Choice(t.Context()); got != opus {
		t.Errorf("the other choice became %+v", got)
	}
	if quick.Choose(t.Context(), Choice{Claude, "claude-haiku-5-5", Max}) == nil {
		t.Error("took nonsense")
	}
}

func TestChoiceAndKeys(t *testing.T) {
	a := setup(t, "claude")
	a.find = func(program string) string {
		if program == "codex" {
			return "codex"
		}
		return ""
	}
	if got, err := a.Choice(t.Context()); err != nil || got.Provider != OpenAI || got.check() != nil {
		t.Errorf("by itself it picks %+v, %v", got, err)
	}
	// What an older version kept is no reason to fail.
	if _, err := a.db.Exec(`INSERT INTO settings (key, value) VALUES ('agent', '"claude"')`); err != nil {
		t.Fatal(err)
	}
	if got, err := a.Choice(t.Context()); err != nil || got.Provider != OpenAI {
		t.Errorf("with an old choice it picks %+v, %v", got, err)
	}
	if err := a.Choose(t.Context(), opus); err != nil {
		t.Fatal(err)
	}
	if got, _ := a.Choice(t.Context()); got != opus {
		t.Errorf("chose %+v", got)
	}
	if a.Choose(t.Context(), Choice{Claude, "claude-haiku-5-5", Max}) == nil || a.SaveKey(Claude, "two words") == nil || a.SaveKey("gemini", "key") == nil {
		t.Error("took nonsense")
	}
	if err := a.SaveKey(OpenAI, "secret"); err != nil {
		t.Fatal(err)
	}
	list, err := a.Status()
	if err != nil || list[0].Installed || !list[1].Installed || !list[1].HasKey || list[0].HasKey {
		t.Errorf("status is %+v, %v", list, err)
	}
	for range 2 {
		if err := a.SaveKey(OpenAI, ""); err != nil {
			t.Errorf("removing a key: %v", err)
		}
	}
	var leaked int
	if err := a.db.QueryRow(`SELECT count(*) FROM settings WHERE value LIKE '%secret%'`).Scan(&leaked); err != nil || leaked != 0 {
		t.Errorf("the key is in the database: %d, %v", leaked, err)
	}
}
