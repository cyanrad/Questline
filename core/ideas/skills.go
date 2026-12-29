package ideas

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"questline/core/agent"
	"questline/core/config"
)

// skills are what the robot reads before it makes something: how it has to look and sound.
//
//go:embed skills
var skills embed.FS

// skill can be made of several files, because some things have a lot in common.
type skill struct {
	name string
	// shared are files that other skills have as well, and nobody has to read twice.
	shared []string
}

var skillList = []skill{
	{name: string(Furniture), shared: []string{"house"}},
	{name: string(Room), shared: []string{"house"}},
	{name: string(Medal)},
	{name: string(Theme)},
	{name: "rewards"},
	{name: "restrictor"},
}

func skillNames() []string {
	names := []string{}
	for _, s := range skillList {
		names = append(names, s.name)
	}
	return names
}

// readFiles remembers what the robot has read in a conversation. After a restart it reads things again.
func (s *Service) readFiles(conversation string) map[string]bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.read[conversation] == nil {
		s.read[conversation] = map[string]bool{}
	}
	return s.read[conversation]
}

func (s *Service) mark(conversation string, files ...string) {
	seen := s.readFiles(conversation)
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, file := range files {
		seen[file] = true
	}
}

func (s *Service) knows(conversation, file string) bool {
	seen := s.readFiles(conversation)
	s.mu.Lock()
	defer s.mu.Unlock()
	return seen[file]
}

// needsSkill refuses to make anything before the skill for it was read.
func (s *Service) needsSkill(conversation, name string) error {
	if s.knows(conversation, "skill "+name) {
		return nil
	}
	return fmt.Errorf("read the skill %s first", name)
}

func (s *Service) readSkill(conversation string) agent.Tool {
	properties := object{"name": oneOf(skillNames())}
	return agent.Tool{Name: "read_skill", Description: "Tells you how one kind of thing has to be made: its style and its rules. Read it before you make the first one of its kind in a conversation.", Schema: shape(properties), Call: func(_ context.Context, raw json.RawMessage) agent.Result {
		var in struct{ Name string }
		if err := json.Unmarshal(raw, &in); err != nil {
			return agent.Failure(err)
		}
		i := slices.IndexFunc(skillList, func(k skill) bool { return k.name == in.Name })
		if i < 0 {
			return agent.Failure(fmt.Errorf("there is no such skill, only %s", strings.Join(skillNames(), ", ")))
		}
		text, files, err := skillList[i].text(func(file string) bool { return s.knows(conversation, file) })
		if err != nil {
			return agent.Failure(err)
		}
		s.mark(conversation, append(files, "skill "+in.Name)...)
		return agent.Result{Text: text}
	}}
}

// text puts a skill together, without what was read already.
func (k skill) text(known func(file string) bool) (string, []string, error) {
	var out strings.Builder
	var files []string
	for _, file := range append(slices.Clone(k.shared), k.name) {
		if file != k.name && known(file) {
			continue
		}
		raw, err := skills.ReadFile("skills/" + file + ".md")
		if err != nil {
			return "", nil, err
		}
		files = append(files, file)
		out.WriteString(limits.Replace(string(raw)))
		out.WriteString("\n")
	}
	return out.String(), files, nil
}

// limits are the numbers in the skills that the program decides on.
var limits = strings.NewReplacer(
	"{maxRewardMinutes}", fmt.Sprint(config.MaxRewardMinutes), "{minCoinsPerMinute}", fmt.Sprint(config.MinCoinsPerMinute), "{maxCoinsPerMinute}", fmt.Sprint(config.MaxCoinsPerMinute),
	"{minItemCoins}", fmt.Sprint(config.MinItemCoins), "{maxItemCoins}", fmt.Sprint(config.MaxItemCoins), "{minGems}", fmt.Sprint(config.MinGems), "{maxGems}", fmt.Sprint(config.MaxGems),
)
