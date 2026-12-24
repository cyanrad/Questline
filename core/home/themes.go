package home

import (
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"

	"questline/core/config"
)

// ThemeEntry is a theme as it was made up: a few colors and choices, from which every token follows. The
// built-in ones are stylesheets instead, and only have a price here.
type ThemeEntry struct {
	Name string    `json:"name"`
	Tier int       `json:"tier"`
	Look ThemeLook `json:"look"`
}

type ThemeLook struct {
	Light     bool              `json:"light"`
	Font      string            `json:"font"`
	TitleFont string            `json:"titleFont"`
	Radius    int               `json:"radius"`
	Colors    map[string]string `json:"colors"`
	// Ratings go from low to high.
	Importance []string `json:"importance"`
	Impedance  []string `json:"impedance"`
	Scale      []string `json:"scale"`
	// Top and Bottom are what the page fades between.
	Top    string `json:"top"`
	Bottom string `json:"bottom"`
	// Pattern tells whether a drawing is repeated over the page.
	Pattern bool `json:"pattern"`
}

// cheapestTheme is the lowest tier of a theme. A whole new look is never a trifle.
const cheapestTheme = 3

// fonts are those that come with the app: what they are called in a stylesheet, and how tall their lowercase
// letters are, which keeps every font the same size to the eye.
var fonts = map[string][2]string{
	"Space Grotesk": {"'Space Grotesk Variable', system-ui, sans-serif", "none"},
	"Archivo":       {"'Archivo Variable', system-ui, sans-serif", "0.5"},
	"Jost":          {"'Jost Variable', system-ui, sans-serif", "0.47"},
	"Alegreya Sans": {"'Alegreya Sans', system-ui, sans-serif", "0.5"},
	"Alegreya":      {"'Alegreya Variable', Georgia, serif", "0.46"},
	"VT323":         {"'VT323', Consolas, monospace", "0.53"},
	"Monocraft":     {"'Monocraft', Consolas, monospace", "0.486"},
}

// Fonts lists the names of all fonts that a theme can use.
var Fonts = []string{"Space Grotesk", "Archivo", "Jost", "Alegreya Sans", "Alegreya", "VT323", "Monocraft"}

// themeColors are the colors that a theme chooses, and the tokens they are for.
var themeColors = map[string][]string{
	"background": {"--bg"}, "plate": {"--plate"}, "well": {"--well"}, "edge": {"--edge"}, "groove": {"--groove", "--thumb"},
	"text": {"--text"}, "textSoft": {"--text-soft"}, "textFaint": {"--text-faint"},
	"accent": {"--led"}, "accentOff": {"--led-off"}, "ember": {"--ember"},
	"coin": {"--coin", "--gold"}, "gem": {"--gem"}, "pearl": {"--pearl"}, "danger": {"--danger", "--status-blocked"},
	"todo": {"--status-todo"}, "inProgress": {"--status-in-progress"}, "done": {"--status-done"}, "indefinite": {"--status-indefinite"},
	"life": {"--vertical-life"}, "work": {"--vertical-work"}, "tech": {"--vertical-tech"},
}

// ThemeColors lists the names of all colors that a theme has to choose.
func ThemeColors() []string {
	names := make([]string, 0, len(themeColors))
	for name := range themeColors {
		names = append(names, name)
	}
	return names
}

// legible are the pairs that have to be told apart, by how much. The numbers are contrast ratios as the web uses them.
var legible = []struct {
	front, back string
	least       float64
}{
	{"text", "background", 7}, {"text", "plate", 7}, {"text", "well", 6}, {"textSoft", "background", 4}, {"textSoft", "plate", 4}, {"textSoft", "well", 4},
	{"textFaint", "plate", 2}, {"groove", "plate", 2.2}, {"groove", "background", 2}, {"accent", "plate", 3}, {"accent", "well", 3}, {"coin", "plate", 3}, {"gem", "plate", 3}, {"pearl", "plate", 3}, {"danger", "plate", 3},
	{"coin", "background", 3}, {"gem", "background", 3}, {"pearl", "background", 3},
}

func (t ThemeEntry) check() error {
	l := t.Look
	switch {
	case t.Name == "" || len([]rune(t.Name)) > maxNameLength:
		return fmt.Errorf("a theme needs a name of at most %d characters", maxNameLength)
	case t.Tier < cheapestTheme || t.Tier >= len(config.TierPrices):
		return fmt.Errorf("the tier of a theme goes from %d to %d", cheapestTheme, len(config.TierPrices)-1)
	case fonts[l.Font][0] == "" || fonts[l.TitleFont][0] == "":
		return errors.New("there is no such font")
	case l.Radius < 0 || l.Radius > 28:
		return errors.New("the radius goes from 0 to 28")
	case !colorPattern.MatchString(l.Top) || !colorPattern.MatchString(l.Bottom):
		return errors.New("the page fades between two 6-digit hex colors")
	}
	for name := range themeColors {
		if !colorPattern.MatchString(l.Colors[name]) {
			return fmt.Errorf("the color %s has to be 6-digit hex in lowercase", name)
		}
	}
	for name, ramp := range map[string][]string{"importance": l.Importance, "impedance": l.Impedance, "scale": l.Scale} {
		if len(ramp) != config.MaxRating {
			return fmt.Errorf("%s needs exactly %d colors", name, config.MaxRating)
		}
		for _, c := range ramp {
			if !colorPattern.MatchString(c) {
				return fmt.Errorf("%s needs 6-digit hex colors in lowercase", name)
			}
		}
	}
	for _, p := range legible {
		if got := contrast(l.Colors[p.front], l.Colors[p.back]); got < p.least {
			return fmt.Errorf("%s (%s) can't be told from %s (%s): their contrast is %.1f, and it has to be %g", p.front, l.Colors[p.front], p.back, l.Colors[p.back], got, p.least)
		}
	}
	if (luminance(l.Colors["background"]) > 0.4) != l.Light {
		return errors.New("light has to say whether the background is light")
	}
	for _, c := range []string{l.Top, l.Bottom} {
		if got := contrast(l.Colors["text"], c); got < 5 {
			return fmt.Errorf("text can't be read on the page color %s", c)
		}
	}
	return nil
}

// tokens are what the frontend sets. The key names the drawing of the pattern.
func (t ThemeEntry) tokens(key string) map[string]string {
	l := t.Look
	out := map[string]string{
		"--font": fonts[l.Font][0], "--font-height": fonts[l.Font][1], "--font-title": fonts[l.TitleFont][0], "--title-weight": "600",
		"--line": l.Colors["groove"] + "47", "--line-strong": l.Colors["accent"] + "8c", "--scrim": l.Colors["edge"] + "c4", "--bevel": "transparent",
		"--tint": l.Colors["accent"] + "1c", "--tint-strong": l.Colors["accent"] + "4d", "--dots": l.Colors["groove"] + "38", "--halo": l.Colors["plate"],
		"--page": fmt.Sprintf("linear-gradient(%s, %s)", l.Top, l.Bottom),
	}
	if l.Pattern {
		out["--page"] = fmt.Sprintf(`url("/art/%s.webp"), %s`, key, out["--page"])
	}
	for name, tokens := range themeColors {
		for _, token := range tokens {
			out[token] = l.Colors[name]
		}
	}
	for name, ramp := range map[string][]string{"importance": l.Importance, "impedance": l.Impedance, "scale": l.Scale} {
		for i, c := range ramp {
			out[fmt.Sprintf("--%s-%d", name, i+1)] = c
		}
	}
	for name, share := range map[string]float64{"s": 0.5, "m": 0.72, "l": 1, "xl": 1.15} {
		out["--radius-"+name] = strconv.Itoa(int(math.Round(float64(l.Radius)*share))) + "px"
	}
	return out
}

func luminance(hex string) float64 {
	n, _ := strconv.ParseUint(strings.TrimPrefix(hex, "#"), 16, 32)
	sum := 0.0
	for i, weight := range []float64{0.2126, 0.7152, 0.0722} {
		v := float64(n>>(16-8*i)&255) / 255
		if v <= 0.03928 {
			v /= 12.92
		} else {
			v = math.Pow((v+0.055)/1.055, 2.4)
		}
		sum += v * weight
	}
	return sum
}

func contrast(a, b string) float64 {
	x, y := luminance(a), luminance(b)
	return (max(x, y) + 0.05) / (min(x, y) + 0.05)
}
