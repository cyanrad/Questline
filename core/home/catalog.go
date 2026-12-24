package home

import (
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"regexp"

	"questline/core/config"
)

// The built-in catalog and its pictures. Another one can be laid over it in the same form: a catalog.json
// beside an art folder. Whatever makes such a catalog, Load holds it to the same rules.
//
//go:embed catalog.json art/*.webp
var builtin embed.FS

// Surface is what a piece of furniture is fixed to.
type Surface string

const (
	OnFloor   Surface = "floor"
	OnRug     Surface = "rug" // Lies flat on the floor.
	OnWall    Surface = "wall"
	OnLeft    Surface = "left"
	OnRight   Surface = "right"
	OnCeiling Surface = "ceiling"
)

// Spot is a place in a room. Each number is a share of the room's width, height and depth.
type Spot struct {
	On Surface `json:"on"`
	X  float64 `json:"x"`
	Y  float64 `json:"y"`
	Z  float64 `json:"z"`
}

// Glow is the light something gives off, placed on its picture. The radius is in centimeters.
type Glow struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Radius float64 `json:"radius"`
	Color  string  `json:"color"`
}

// RoomEntry is a room as a catalog lists it.
type RoomEntry struct {
	Key  string `json:"key"`
	Name string `json:"name"`
	// Look describes the room for someone who can't see it, such as whoever draws furniture for it.
	Look string `json:"look,omitempty"`
	// Window is what the sky is seen through, in a room that was made up: "square", "round" or nothing.
	Window string `json:"window,omitempty"`
	// Place is where that window is.
	Place *Spot `json:"place,omitempty"`
}

// FurnitureEntry is a piece of furniture as a catalog lists it.
type FurnitureEntry struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Room  string `json:"room"`
	Tier  int    `json:"tier"` // 0 comes with the room.
	Place Spot   `json:"place"`
	Needs *Need  `json:"needs"`
	Glow  *Glow  `json:"glow"`
	// Sky is the shape of an opening that shows the sky: "square" or "round".
	Sky string `json:"sky,omitempty"`
	// Art is the picture to use when it isn't named after the key.
	Art string `json:"art,omitempty"`
	// Until makes it leave once this many pieces were bought for its room.
	Until int `json:"until,omitempty"`
}

// MedalEntry is a medal or a trophy as a catalog lists it.
type MedalEntry struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Tier  int    `json:"tier"`
	Needs *Need  `json:"needs"`
	// Story is the moment that it stands for.
	Story string `json:"story"`
}

// Catalog is everything there is to unlock.
type Catalog struct {
	Rooms     []RoomEntry      `json:"rooms"`
	Furniture []FurnitureEntry `json:"furniture"`
	Medals    []MedalEntry     `json:"medals"`
	// Themes are only the made-up ones.
	Themes map[string]ThemeEntry `json:"-"`
	// themeKeys keeps them in the order they were made.
	themeKeys []string
}

var (
	keyPattern   = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	colorPattern = regexp.MustCompile(`^#[0-9a-f]{6}$`)
)

const (
	maxNameLength  = 24
	maxStoryLength = 140
)

// Load reads a catalog and checks that everything in it can be drawn, priced and earned.
func Load(files fs.FS) (Catalog, error) {
	var c Catalog
	raw, err := fs.ReadFile(files, "catalog.json")
	if err != nil {
		return c, fmt.Errorf("read the catalog: %w", err)
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return c, fmt.Errorf("read the catalog: %w", err)
	}
	return c, c.check(func(art string) bool {
		_, err := fs.Stat(files, "art/"+art+".webp")
		return err == nil
	})
}

func (c Catalog) check(hasArt func(name string) bool) error {
	var problems []error
	seen := map[string]bool{}
	item := func(kind Kind, key, name string, tier int, needs *Need, art ...string) {
		complain := func(format string, args ...any) {
			problems = append(problems, fmt.Errorf("%s %q "+format, append([]any{kind, key}, args...)...))
		}
		if !keyPattern.MatchString(key) || seen[string(kind)+key] {
			complain("needs a key of its own, in lowercase letters")
		}
		seen[string(kind)+key] = true
		if name == "" || len([]rune(name)) > maxNameLength {
			complain("needs a name of at most %d characters", maxNameLength)
		}
		if tier < 0 || tier >= len(config.TierPrices) {
			complain("has no such tier as %d", tier)
		}
		if err := needs.check(); err != nil {
			complain("can't be earned: %w", err)
		}
		for _, name := range art {
			if !hasArt(name) {
				complain("has no picture %s", name)
			}
		}
	}
	for _, r := range c.Rooms {
		item(KindRoom, r.Key, r.Name, 0, nil, r.Key+"-wall", r.Key+"-side", r.Key+"-floor", r.Key+"-ceiling")
	}
	for _, f := range c.Furniture {
		item(KindFurniture, f.Key, f.Name, f.Tier, f.Needs, f.art())
		if !seen[string(KindRoom)+f.Room] {
			problems = append(problems, fmt.Errorf("%s is for a room that doesn't exist: %q", f.Key, f.Room))
		}
		if err := f.Place.check(); err != nil {
			problems = append(problems, fmt.Errorf("%s: %w", f.Key, err))
		}
		if f.Glow != nil && (!colorPattern.MatchString(f.Glow.Color) || f.Glow.Radius <= 0 || f.Glow.Radius > 200) {
			problems = append(problems, fmt.Errorf("%s has a glow that can't be drawn", f.Key))
		}
	}
	for _, m := range c.Medals {
		item(KindMedal, m.Key, m.Name, m.Tier, m.Needs, "medal-"+m.Key)
		if m.Tier == 0 {
			problems = append(problems, fmt.Errorf("medal %q can't be free", m.Key))
		}
		if m.Story == "" || len([]rune(m.Story)) > maxStoryLength {
			problems = append(problems, fmt.Errorf("medal %q needs a story of at most %d characters", m.Key, maxStoryLength))
		}
	}
	return errors.Join(problems...)
}

func (f FurnitureEntry) art() string {
	if f.Art != "" {
		return f.Art
	}
	return f.Key
}

func (s Spot) check() error {
	switch s.On {
	case OnFloor, OnRug, OnWall, OnLeft, OnRight, OnCeiling:
	default:
		return fmt.Errorf("nothing can stand on %q", s.On)
	}
	for _, v := range []float64{s.X, s.Y, s.Z} {
		// Written this way around so that NaN is refused too.
		if !(v >= 0 && v <= 1) {
			return ErrPosition
		}
	}
	return nil
}

// theme changes how the whole app looks. The first one is free, and everybody has it.
type theme struct {
	key, name string
	price     int64
}

var themes = []theme{
	{"steel", "Steel", 0},
	{"ember", "Ember", 20},
	{"atlas", "Atlas", 30},
	{"abyss", "Abyss", 30},
	{"phosphor", "Phosphor", 40},
	{"overworld", "Overworld", 60},
}
