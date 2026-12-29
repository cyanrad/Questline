// Package agent talks to a language model. The model works through the command line program of its maker, with
// everything switched off that it could act with. All it can do is talk, look at pictures it was given, and use
// the tools that it is handed.
//
// How the programs are found, started and read follows Steel, the coding harness of the same author.
package agent

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"questline/core/settings"
	"questline/core/store"
)

type Provider string

const (
	Claude Provider = "claude"
	OpenAI Provider = "openai"
)

type Effort string

const (
	Low    Effort = "low"
	Medium Effort = "medium"
	High   Effort = "high"
	XHigh  Effort = "xhigh"
	Max    Effort = "max"
)

type Model struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	Efforts []Effort `json:"efforts"`
}

// maker is one provider: its program, its models, and how it is told a key.
type maker struct {
	provider Provider
	name     string
	program  string
	keyEnv   string
	models   []Model
}

// makers are tried in this order when the user hasn't chosen. The first model of each is its best. What
// belongs in here can neither run commands nor touch files once its own tools are switched off, which is why
// not every program that Steel knows is on the list.
var makers = []maker{
	{Claude, "Claude", "claude", "ANTHROPIC_API_KEY", []Model{
		{"claude-opus-5-6", "Opus", []Effort{Low, Medium, High, XHigh, Max}},
		{"claude-sonnet-5-6", "Sonnet", []Effort{Low, Medium, High, XHigh}},
		{"claude-haiku-5-5", "Haiku", []Effort{Low, Medium, High}},
	}},
	{OpenAI, "OpenAI", "codex", "CODEX_API_KEY", []Model{
		{"gpt-6.3-astra", "GPT-6.3 Astra", []Effort{Low, Medium, High, XHigh, Max}},
		{"gpt-6.2-sol", "GPT-6.2 Sol", []Effort{Low, Medium, High, XHigh, Max}},
		{"gpt-6.2-astra", "GPT-6.2 Astra", []Effort{Low, Medium, High, XHigh, Max}},
		{"gpt-6.1-terra", "GPT-6.1 Terra", []Effort{Low, Medium, High, XHigh, Max}},
		{"gpt-6-luna", "GPT-6 Luna", []Effort{Low, Medium, High, XHigh, Max}},
	}},
}

var (
	ErrChoice  = errors.New("there is no such model")
	ErrMissing = errors.New("neither Claude Code nor Codex is installed")
)

// Command makes a program ready to run. The caller decides how, because hiding its window is up to the system.
type Command func(ctx context.Context, name string, args ...string) *exec.Cmd

// Choice is who the user talks to.
type Choice struct {
	Provider Provider `json:"provider"`
	Model    string   `json:"model"`
	Effort   Effort   `json:"effort"`
}

// Status is one provider as the user sees it.
type Status struct {
	Provider  Provider `json:"provider"`
	Name      string   `json:"name"`
	Installed bool     `json:"installed"`
	// HasKey tells whether there is an API key. Without one, the program's own login is used.
	HasKey bool    `json:"hasKey"`
	Models []Model `json:"models"`
}

type Agent struct {
	db    *store.Store
	vault Vault
	// folder is where the programs work. It stays empty, so that there is nothing around them to pick up. It has
	// to stay the same one, because Claude Code keeps its conversations by folder.
	folder  string
	command Command
	find    func(program string) string

	// The search for programs is slow, so what it found is kept.
	mu    sync.Mutex
	paths map[string]string
}

func New(db *store.Store, vault Vault, folder string, command Command) *Agent {
	return &Agent{db: db, vault: vault, folder: folder, command: command, find: find, paths: map[string]string{}}
}

func makerOf(p Provider) (maker, bool) {
	i := slices.IndexFunc(makers, func(m maker) bool { return m.provider == p })
	if i < 0 {
		return maker{}, false
	}
	return makers[i], true
}

func (c Choice) check() error {
	m, _ := makerOf(c.Provider)
	for _, model := range m.models {
		if model.ID == c.Model && slices.Contains(model.Efforts, c.Effort) {
			return nil
		}
	}
	return ErrChoice
}

// ModelName is what the user calls the model.
func (c Choice) ModelName() string {
	m, _ := makerOf(c.Provider)
	for _, model := range m.models {
		if model.ID == c.Model {
			return model.Name
		}
	}
	return c.Model
}

func (a *Agent) Status() ([]Status, error) {
	list := []Status{}
	for _, m := range makers {
		key, err := a.key(m)
		if err != nil {
			return nil, err
		}
		list = append(list, Status{Provider: m.provider, Name: m.name, Installed: a.path(m) != "", HasKey: key != "", Models: m.models})
	}
	return list, nil
}

// Choice returns who the user picked, or else the best model of the first provider that is installed.
func (a *Agent) Choice(ctx context.Context) (Choice, error) {
	var saved Choice
	if err := settings.Agent(ctx, a.db, settings.KeyAgent, &saved); err != nil {
		return saved, err
	}
	if saved.check() == nil {
		return saved, nil
	}
	best := makers[0]
	for _, m := range makers {
		if a.path(m) != "" {
			best = m
			break
		}
	}
	return Choice{best.provider, best.models[0].ID, Medium}, nil
}

// Choose picks who to talk to from now on.
func (a *Agent) Choose(ctx context.Context, c Choice) error {
	if err := c.check(); err != nil {
		return err
	}
	return settings.SaveAgent(ctx, a.db, settings.KeyAgent, c)
}

// Quick is the same agent for small jobs that the user waits for. It remembers a choice of its own.
type Quick struct{ *Agent }

// Choice returns who the user picked, or else a faster model from whoever they talk to otherwise.
func (q Quick) Choice(ctx context.Context) (Choice, error) {
	var saved Choice
	if err := settings.Agent(ctx, q.db, settings.KeyQuick, &saved); err != nil {
		return saved, err
	}
	if saved.check() == nil {
		return saved, nil
	}
	main, err := q.Agent.Choice(ctx)
	if err != nil {
		return main, err
	}
	m, _ := makerOf(main.Provider)
	return Choice{m.provider, m.models[1].ID, Low}, nil
}

func (q Quick) Choose(ctx context.Context, c Choice) error {
	if err := c.check(); err != nil {
		return err
	}
	return settings.SaveAgent(ctx, q.db, settings.KeyQuick, c)
}

// SaveKey keeps an API key. An empty one removes it.
func (a *Agent) SaveKey(p Provider, key string) error {
	if _, ok := makerOf(p); !ok {
		return ErrChoice
	}
	key = strings.TrimSpace(key)
	if strings.ContainsFunc(key, func(r rune) bool { return r <= ' ' || r > '~' }) {
		return errors.New("this isn't an API key")
	}
	return a.vault.Set(string(p), key)
}

// key returns the one that the user gave, or else the one that the server was started with.
func (a *Agent) key(m maker) (string, error) {
	key, err := a.vault.Get(string(m.provider))
	if key == "" && err == nil {
		key = os.Getenv(m.keyEnv)
	}
	return key, err
}

func (a *Agent) path(m maker) string {
	a.mu.Lock()
	defer a.mu.Unlock()
	// Only what was found is kept, so that installing it later is noticed.
	if a.paths[m.program] == "" {
		a.paths[m.program] = a.find(m.program)
	}
	return a.paths[m.program]
}

// nativeCodex is where the real program is below a folder that npm installed Codex into. What npm puts on the
// path is a script around it, and when that is far from the root, Windows finds the paths behind it too long.
var nativeCodex = []string{
	filepath.Join("node_modules", "@openai", "codex-win32-x64", "vendor", "x86_64-pc-windows-msvc", "bin", "codex.exe"),
	filepath.Join("node_modules", "@openai", "codex", "node_modules", "@openai", "codex-win32-x64", "vendor", "x86_64-pc-windows-msvc", "bin", "codex.exe"),
}

// maxPath is how long a path can be on Windows.
const maxPath = 255

// find looks for a program on the path, and where the installers put it when the path doesn't know yet.
func find(program string) string {
	home, _ := os.UserHomeDir()
	data, _ := os.UserConfigDir()
	onPath, _ := exec.LookPath(program)
	if program == "codex" {
		folders := []string{os.Getenv("CODEX_HOME"), filepath.Join(home, ".codex"), filepath.Dir(onPath), filepath.Join(data, "npm")}
		for _, folder := range folders {
			for _, inside := range nativeCodex {
				for _, path := range []string{filepath.Join(folder, "cli", inside), filepath.Join(folder, inside)} {
					if info, err := os.Stat(path); err == nil && !info.IsDir() && len(filepath.Dir(path))+len("codex-code-mode-host.exe") < maxPath {
						return path
					}
				}
			}
		}
	}
	if onPath != "" {
		return onPath
	}
	for _, path := range []string{
		filepath.Join(home, ".local", "bin", program), filepath.Join(data, "npm", program),
		filepath.Join("/opt/homebrew/bin", program), filepath.Join("/usr/local/bin", program),
	} {
		if found, err := exec.LookPath(path); err == nil {
			return found
		}
	}
	return ""
}
