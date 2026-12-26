package ideas

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"questline/core/agent"
	"questline/core/config"
)

// skills are what the robot reads before it makes something: how it has to look, sound and play, and an example that
// passed every check. The forms and facts are written by frontend/scripts/dungeon-forms.ts.
//
//go:embed skills
var skills embed.FS

// skill is made of several files, because some things have a lot in common.
type skill struct {
	name string
	// shared are files that other skills have as well, and nobody has to read twice.
	shared   []string
	examples []string
}

var skillList = []skill{
	{name: string(Furniture), shared: []string{"house"}},
	{name: string(Room), shared: []string{"house"}},
	{name: string(Medal)},
	{name: string(Theme)},
	{name: "rewards"},
	{name: "restrictor"},
	{name: string(Class), shared: []string{"dungeon", "effects", "node", "item"}, examples: []string{"class"}},
	{name: string(Item), shared: []string{"dungeon", "effects"}, examples: []string{"item"}},
	{name: string(Node), shared: []string{"dungeon", "effects"}, examples: []string{"node"}},
	{name: string(Chamber), shared: []string{"dungeon"}, examples: []string{"chamber", "chamber-start", "chamber-hall"}},
	{name: string(Enemy), shared: []string{"dungeon"}, examples: []string{"enemy"}},
	{name: string(Boss), shared: []string{"dungeon"}, examples: []string{"boss"}},
	{name: string(Consumable), shared: []string{"dungeon", "effects"}, examples: []string{"consumable"}},
	{name: string(Resource), shared: []string{"dungeon"}, examples: []string{"resource"}},
	{name: string(World), shared: []string{"dungeon"}, examples: []string{"world"}},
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
	return agent.Tool{Name: "read_skill", Description: "Tells you how one kind of thing has to be made: its style, its rules, what exists, and an example. Read it before you make the first one of its kind in a conversation.", Schema: shape(properties), Call: func(_ context.Context, raw json.RawMessage) agent.Result {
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
	if form, err := skills.ReadFile("skills/forms/" + k.name + ".txt"); err == nil {
		fmt.Fprintf(&out, "# The form of content\n\nEverything in it is always there: 0, false, an empty text or an empty list where there is nothing.\n\n%s\n", form)
	}
	if facts, err := skills.ReadFile("skills/facts/" + k.name + ".txt"); err == nil {
		fmt.Fprintf(&out, "# What exists already\n\n%s\n", facts)
	}
	for i, name := range k.examples {
		raw, err := skills.ReadFile("skills/examples/" + name + ".json")
		if err != nil {
			return "", nil, err
		}
		if i == 0 {
			out.WriteString("# An example that is good enough\n\nIt shows the form and the level of detail. Never hand in the same idea again. A key like made-1 stands for something that was made before.\n\n")
		}
		fmt.Fprintf(&out, "%s\n\n", strings.TrimSpace(string(raw)))
	}
	return out.String(), files, nil
}

// limits are the numbers in the skills that the program decides on.
var limits = strings.NewReplacer(
	"{maxRewardMinutes}", fmt.Sprint(config.MaxRewardMinutes), "{minCoinsPerMinute}", fmt.Sprint(config.MinCoinsPerMinute), "{maxCoinsPerMinute}", fmt.Sprint(config.MaxCoinsPerMinute),
	"{minItemCoins}", fmt.Sprint(config.MinItemCoins), "{maxItemCoins}", fmt.Sprint(config.MaxItemCoins), "{minGems}", fmt.Sprint(config.MinGems), "{maxGems}", fmt.Sprint(config.MaxGems),
)

// villageRoom returns one of the built-in rooms of the dungeon, in the form that a made one has.
func villageRoom(number int) (json.RawMessage, error) {
	raw, err := skills.ReadFile("skills/facts/rooms.json")
	if err != nil {
		return nil, err
	}
	var rooms []json.RawMessage
	if err := json.Unmarshal(raw, &rooms); err != nil {
		return nil, err
	}
	if number < 0 || number >= len(rooms) {
		return nil, errors.New("there is no room with this number")
	}
	return rooms[number], nil
}
