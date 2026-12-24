// Package drawing turns shapes written by a model into pictures in the house style. A drawing is data from
// outside, so it is taken apart and put together again from the few things that are allowed in it.
package drawing

import (
	_ "embed"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"
)

const (
	// Density is how many pixels a centimeter has in every picture of the home.
	Density = 4
	// Margin is the empty rim around a picture, in centimeters, for edges that wander outward.
	Margin = 3

	maxLength   = 60_000
	maxElements = 500
	maxDepth    = 8
)

const (
	number = `-?(\d+\.?\d*|\.\d+)([eE]-?\d+)?`
	list   = `[-+\d.eE,\s]+`
)

func exactly(pattern string) *regexp.Regexp { return regexp.MustCompile(`^(` + pattern + `)$`) }

var (
	isNumber = exactly(number)
	isColor  = exactly(`#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}|none`)

	// What every attribute may say. Whatever isn't in here can't be drawn with, so neither links, styles,
	// scripts nor references to anything else can come in.
	attributes = map[string]*regexp.Regexp{
		"d": exactly(`[MmLlHhVvCcSsQqTtAaZz\d.,+\-\seE]+`), "points": exactly(list), "transform": exactly(`((translate|rotate|scale|skewX|skewY|matrix)\(` + list + `\)[\s,]*){1,6}`),
		"x": isNumber, "y": isNumber, "width": isNumber, "height": isNumber, "rx": isNumber, "ry": isNumber, "cx": isNumber, "cy": isNumber, "r": isNumber,
		"x1": isNumber, "y1": isNumber, "x2": isNumber, "y2": isNumber, "stroke-width": isNumber, "opacity": isNumber, "fill-opacity": isNumber, "stroke-opacity": isNumber,
		"fill": isColor, "stroke": isColor, "stroke-linecap": exactly(`round|butt|square`), "stroke-linejoin": exactly(`round|miter|bevel`), "fill-rule": exactly(`evenodd|nonzero`),
	}
	elements = map[string]bool{"path": true, "rect": true, "circle": true, "ellipse": true, "polygon": true, "polyline": true, "line": true, "g": true}
)

// Clean checks a drawing and returns it with nothing in it but plain shapes.
func Clean(shapes string, least int) (string, error) {
	if len(shapes) > maxLength {
		return "", errors.New("the drawing is too large")
	}
	in := xml.NewDecoder(strings.NewReader("<g>" + shapes + "</g>"))
	var out strings.Builder
	depth, count := 0, 0
	for {
		token, err := in.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return "", fmt.Errorf("the drawing can't be read: %w", err)
		}
		switch t := token.(type) {
		case xml.StartElement:
			if !elements[t.Name.Local] || t.Name.Space != "" {
				return "", fmt.Errorf("a drawing can't contain <%s>", t.Name.Local)
			}
			if depth++; depth > maxDepth {
				return "", errors.New("the drawing is nested too deeply")
			}
			if t.Name.Local != "g" {
				count++
			}
			out.WriteString("<" + t.Name.Local)
			for _, a := range t.Attr {
				allowed := attributes[a.Name.Local]
				value := strings.TrimSpace(a.Value)
				if allowed == nil || a.Name.Space != "" || !allowed.MatchString(value) {
					return "", fmt.Errorf("a drawing can't have %s=%q", a.Name.Local, truncate(a.Value))
				}
				// Nothing that is allowed needs escaping.
				out.WriteString(" " + a.Name.Local + `="` + value + `"`)
			}
			out.WriteString(">")
		case xml.EndElement:
			depth--
			out.WriteString("</" + t.Name.Local + ">")
		case xml.CharData:
			if strings.TrimSpace(string(t)) != "" {
				return "", errors.New("a drawing can't contain text")
			}
		case xml.Comment:
		default:
			return "", errors.New("a drawing can only contain shapes")
		}
	}
	if count < least {
		return "", fmt.Errorf("the drawing has only %d shapes", count)
	}
	if count > maxElements {
		return "", fmt.Errorf("the drawing has more than %d shapes", maxElements)
	}
	return out.String(), nil
}

func truncate(s string) string {
	if len(s) > 40 {
		return s[:40] + "..."
	}
	return s
}

// Ink gives a clean drawing of some centimeters the rough edges, the wash and the specks of the house style.
// It is the same filter as in art/ink.mjs, which made the built-in pictures.
func Ink(width, height int, shapes string, seed int, rough float64, margin int) string {
	w, h := width+margin*2, height+margin*2
	return fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="%d %d %d %d">
<filter id="ink" x="0" y="0" width="1" height="1" filterUnits="objectBoundingBox" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".085" numOctaves="3" seed="%d" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="%s" xChannelSelector="R" yChannelSelector="G" result="cut"/>
<feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="3" seed="%d"/>
<feColorMatrix values="0 0 0 0 .16 0 0 0 0 .09 0 0 0 0 .2 1.5 0 0 0 -.72" result="wash"/>
<feTurbulence type="fractalNoise" baseFrequency=".5 .3" numOctaves="2" seed="%d"/>
<feColorMatrix values="0 0 0 0 .16 0 0 0 0 .09 0 0 0 0 .2 0 5 0 0 -3.05" result="speck"/>
<feTurbulence type="fractalNoise" baseFrequency=".34 .22" numOctaves="2" seed="%d"/>
<feColorMatrix values="0 0 0 0 1 0 0 0 0 .92 0 0 0 0 .8 0 0 4 0 -2.5" result="dust"/>
<feMerge result="paint"><feMergeNode in="wash"/><feMergeNode in="speck"/><feMergeNode in="dust"/></feMerge>
<feComponentTransfer in="paint" result="thin"><feFuncA type="linear" slope=".26"/></feComponentTransfer>
<feComposite in="thin" in2="cut" operator="in" result="on"/>
<feMerge><feMergeNode in="cut"/><feMergeNode in="on"/></feMerge>
</filter>
<g filter="url(#ink)"><rect x="%d" y="%d" width="%d" height="%d" fill="#000" fill-opacity="0"/>%s</g></svg>`,
		w*Density, h*Density, -margin, -margin, w, h, seed, strconv.FormatFloat(rough*2, 'f', -1, 64), seed+40, seed+9, seed+17, -margin, -margin, w, h, shapes)
}

// Furniture draws a clean drawing as something that can stand in a room.
func Furniture(width, height int, shapes string, seed int) string {
	return Ink(width, height, shapes, seed, 2.1, Margin)
}

//go:embed medals.json
var blanks []byte

type blank struct {
	Shape  string              `json:"shape"`
	Metals map[string][]string `json:"metals"`
}

var forms = func() map[string]blank {
	all := map[string]blank{}
	if err := json.Unmarshal(blanks, &all); err != nil {
		panic(err) // The file is part of the program.
	}
	return all
}()

var (
	Medals   = []string{"round", "scallop", "star", "cross", "shield", "hex"}
	Trophies = []string{"cup", "winged", "spire", "orb"}
	Metals   = []string{"iron", "bronze", "silver", "gold", "crystal", "amethyst", "rose", "jade"}

	placeholder = regexp.MustCompile(`\{(\w+)\}`)
	solidColor  = exactly(`#[0-9a-fA-F]{6}`)
	emblemPath  = attributes["d"]
)

// Medal strikes an emblem, given as one path on a square of 512, onto a medal or a trophy.
func Medal(form, metal string, ribbon [2]string, emblem string, seed int) (string, error) {
	b, ok := forms[form]
	colors, known := b.Metals[metal]
	if !ok || !known {
		return "", fmt.Errorf("there is no %s medal of %s", form, metal)
	}
	emblem = strings.TrimSpace(emblem)
	if !emblemPath.MatchString(emblem) || len(emblem) < 20 {
		return "", errors.New("the emblem isn't a path")
	}
	for _, c := range ribbon {
		if !solidColor.MatchString(c) {
			return "", fmt.Errorf("a ribbon can't be %q", truncate(c))
		}
	}
	named := map[string]string{"a": ribbon[0], "A": shade(ribbon[0]), "b": ribbon[1], "B": shade(ribbon[1])}
	shapes := placeholder.ReplaceAllStringFunc(b.Shape, func(m string) string {
		name := m[1 : len(m)-1]
		if c, ok := named[name]; ok {
			return c
		}
		if i, err := strconv.Atoi(name); err == nil && i < len(colors) {
			return colors[i]
		}
		return "#000000"
	})
	return Ink(110, 140, strings.ReplaceAll(shapes, "EMBLEM", emblem), seed, 1.7, 14), nil
}

// shade is a color with a bit of the dark plum that all shadows lean toward.
func shade(color string) string {
	plum := [3]int64{0x2a, 0x1a, 0x2e}
	out := "#"
	for i := range 3 {
		v, _ := strconv.ParseInt(color[1+i*2:3+i*2], 16, 32)
		out += fmt.Sprintf("%02x", int(float64(v)+float64(plum[i]-v)*0.26+0.5))
	}
	return out
}
