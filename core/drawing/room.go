package drawing

import (
	"errors"
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
)

// How large the sheets of a room are, in centimeters. The right wall is the left one mirrored.
const (
	Wide = 570
	High = 270
	Deep = 324
	// bleed is how far sheets are painted past their edges, so that a rough edge never shows.
	bleed = 4
	// Walls are seen from further away than what stands in front of them, and may be a little softer.
	sheetDensity = 3
)

// Room is what a room is built from. Walls, floor and ceiling come from a few materials that hold together, and
// whatever is special about the room is drawn on top of them.
type Room struct {
	Wall    Wall   `json:"wall"`
	Floor   Floor  `json:"floor"`
	Ceiling Roof   `json:"ceiling"`
	Window  Window `json:"window"`
}

type Wall struct {
	Material string `json:"material"`
	Color    string `json:"color"`
	// Second is the grout, or the other stripe.
	Second string `json:"second"`
	// Motif is drawn around 0,0 and repeated every Step centimeters.
	Motif string `json:"motif"`
	Step  int    `json:"step"`
	// Trim is the color of the panels, the skirting board and the molding.
	Trim   string `json:"trim"`
	Panels bool   `json:"panels"`
	// Far and Side are drawn over the far wall and over the side walls.
	Far  string `json:"far"`
	Side string `json:"side"`
}

type Floor struct {
	Material string `json:"material"`
	Color    string `json:"color"`
	Second   string `json:"second"`
	Shapes   string `json:"shapes"`
}

type Roof struct {
	Color  string `json:"color"`
	Beams  string `json:"beams"`
	Shapes string `json:"shapes"`
}

// Window is an opening onto the sky, with something in front of it.
type Window struct {
	Shape   string `json:"shape"`
	Width   int    `json:"width"`
	Height  int    `json:"height"`
	Frame   string `json:"frame"`
	Curtain string `json:"curtain"`
	Columns int    `json:"columns"`
	Rows    int    `json:"rows"`
	// View is what is outside, drawn on a field of the window's size.
	View string `json:"view"`
}

var (
	WallMaterials  = []string{"paper", "stripes", "bricks", "boards", "tiles"}
	FloorMaterials = []string{"planks", "tiles", "herringbone", "carpet"}
	WindowShapes   = []string{"none", "square", "round"}
)

// Build paints all sheets of a room, by the part they show, and the window if there is one.
func (r Room) Build(seed int) (map[string]string, error) {
	for name, c := range map[string]string{
		"wall color": r.Wall.Color, "second wall color": r.Wall.Second, "wall trim": r.Wall.Trim, "floor color": r.Floor.Color, "second floor color": r.Floor.Second, "ceiling color": r.Ceiling.Color,
	} {
		if !solidColor.MatchString(c) {
			return nil, fmt.Errorf("the %s has to be a 6-digit hex color, not %q", name, truncate(c))
		}
	}
	if r.Ceiling.Beams != "" && !solidColor.MatchString(r.Ceiling.Beams) {
		return nil, errors.New("the beams have to be a 6-digit hex color, or empty for none")
	}
	if !slices.Contains(WallMaterials, r.Wall.Material) || !slices.Contains(FloorMaterials, r.Floor.Material) {
		return nil, errors.New("there is no such material")
	}
	if r.Wall.Motif = strings.TrimSpace(r.Wall.Motif); r.Wall.Motif != "" && (r.Wall.Step < 14 || r.Wall.Step > 200) {
		return nil, errors.New("the motif has to repeat every 14 to 200 cm")
	}
	own := map[string]*string{"motif": &r.Wall.Motif, "far wall": &r.Wall.Far, "side wall": &r.Wall.Side, "floor": &r.Floor.Shapes, "ceiling": &r.Ceiling.Shapes, "view": &r.Window.View}
	for name, shapes := range own {
		if strings.TrimSpace(*shapes) == "" {
			*shapes = ""
			continue
		}
		clean, err := Clean(*shapes, 0)
		if err != nil {
			return nil, fmt.Errorf("the %s: %w", name, err)
		}
		*shapes = clean
	}
	dice := rand.New(rand.NewPCG(uint64(seed), 7))
	sheet := func(w, h int, shapes string) string { return Ink(w, h, shapes, seed, 1.6, 0, sheetDensity) }
	parts := map[string]string{
		"wall":    sheet(Wide, High, r.wall(Wide, dice)+r.Wall.Far+r.edges(Wide)),
		"side":    sheet(Deep, High, r.wall(Deep, dice)+r.Wall.Side+r.edges(Deep)),
		"floor":   sheet(Wide, Deep, r.floor(dice)+r.Floor.Shapes),
		"ceiling": sheet(Wide, Deep, r.ceiling()+r.Ceiling.Shapes),
	}
	if r.Window.Shape == "" || r.Window.Shape == "none" {
		return parts, nil
	}
	window, err := r.Window.draw()
	if err != nil {
		return nil, err
	}
	parts["window"] = Furniture(r.Window.Width, r.Window.Height, window, seed)
	return parts, nil
}

const (
	plumTone  = "#2a1a2e"
	creamTone = "#ffedcf"
)

func mix(a, b string, t float64) string {
	out := "#"
	for i := range 3 {
		var x, y int
		fmt.Sscanf(a[1+i*2:3+i*2], "%02x", &x)
		fmt.Sscanf(b[1+i*2:3+i*2], "%02x", &y)
		out += fmt.Sprintf("%02x", int(float64(x)+float64(y-x)*t+0.5))
	}
	return out
}

func dark(c string, t float64) string  { return mix(c, plumTone, t) }
func light(c string, t float64) string { return mix(c, creamTone, t) }

func rect(fill string, x, y, w, h float64) string {
	return fmt.Sprintf(`<rect fill="%s" x="%.1f" y="%.1f" width="%.1f" height="%.1f"/>`, fill, x, y, w, h)
}

func cover(fill string, w, h int) string {
	return rect(fill, -bleed, -bleed, float64(w+2*bleed), float64(h+2*bleed))
}

// wander makes a color a little darker or lighter, the way no two boards are the same.
func wander(c string, most float64, dice *rand.Rand) string {
	if dice.IntN(2) == 0 {
		return mix(c, plumTone, dice.Float64()*most)
	}
	return mix(c, "#ffcf8a", dice.Float64()*most)
}

func (r Room) wall(width int, dice *rand.Rand) string {
	c, second := r.Wall.Color, r.Wall.Second
	w := float64(width)
	var b strings.Builder
	switch r.Wall.Material {
	case "stripes":
		b.WriteString(cover(c, width, High))
		for x := 0.0; x < w; x += 24 {
			b.WriteString(rect(second, x, -bleed, 12, High+2*bleed))
		}
	case "bricks":
		b.WriteString(cover(second, width, High))
		for y, row := 0.0, 0; y < High; y, row = y+9, row+1 {
			for x := -float64(row%2) * 11; x < w; x += 22 {
				b.WriteString(rect(wander(c, 0.22, dice), x+0.7, y+0.7, 20.6, 7.6))
			}
		}
	case "boards":
		b.WriteString(cover(dark(c, 0.4), width, High))
		for x := 0.0; x < w; x += 21 {
			b.WriteString(rect(wander(c, 0.14, dice), x+0.6, -bleed, 19.8, High+2*bleed))
		}
	case "tiles":
		b.WriteString(checkered(c, second, width, High, 27, dice))
	default:
		b.WriteString(cover(c, width, High))
	}
	if r.Wall.Motif != "" {
		step := float64(r.Wall.Step)
		for y, row := step*0.5, 0; y < High; y, row = y+step*0.8, row+1 {
			for x := float64(row%2) * step * 0.5; x < w+step; x += step {
				fmt.Fprintf(&b, `<g transform="translate(%.1f %.1f)">%s</g>`, x, y, r.Wall.Motif)
			}
		}
	}
	return b.String()
}

// edges are what a wall ends in: panels along its foot if it has any, a skirting board and a molding. They lie
// over whatever was drawn on the wall, so that a drawing never hides the corner of the room.
func (r Room) edges(width int) string {
	c, w := r.Wall.Trim, float64(width+2*bleed)
	var b strings.Builder
	if r.Wall.Panels {
		top := float64(High - 82)
		b.WriteString(rect(c, -bleed, top, w, 86) + rect(light(c, 0.35), -bleed, top-3, w, 4.5) + rect(dark(c, 0.3), -bleed, top+1.6, w, 2.6))
		count := (width + 23) / 47
		for i := range count {
			each := float64(width) / float64(count)
			x := float64(i)*each + 6
			b.WriteString(rect(dark(c, 0.2), x, top+14, each-12, 42) + rect(light(c, 0.1), x+1.8, top+16.4, each-14.4, 39))
		}
	}
	b.WriteString(rect(dark(c, 0.12), -bleed, High-14, w, 18) + rect(light(c, 0.3), -bleed, High-14, w, 2.4) + rect(dark(c, 0.38), -bleed, High-3, w, 7))
	b.WriteString(rect(c, -bleed, -bleed, w, 13) + rect(light(c, 0.35), -bleed, 4, w, 2.6) + rect(dark(c, 0.32), -bleed, 9, w, 2.4))
	return b.String()
}

func checkered(a, b string, w, h int, size float64, dice *rand.Rand) string {
	var out strings.Builder
	out.WriteString(cover(dark(b, 0.3), w, h))
	for y, j := 0.0, 0; y < float64(h); y, j = y+size, j+1 {
		for x, i := 0.0, 0; x < float64(w); x, i = x+size, i+1 {
			c := a
			if (i+j)%2 == 1 {
				c = b
			}
			out.WriteString(rect(wander(c, 0.08, dice), x+0.6, y+0.6, size-1.2, size-1.2))
		}
	}
	return out.String()
}

func (r Room) floor(dice *rand.Rand) string {
	c := r.Floor.Color
	var b strings.Builder
	switch r.Floor.Material {
	case "tiles":
		return checkered(c, r.Floor.Second, Wide, Deep, 36, dice)
	case "herringbone":
		b.WriteString(cover(dark(c, 0.42), Wide, Deep))
		const long, wide = 40.0, 13.4
		for x := -long; x < Wide+long; x += long * 1.42 {
			for y := -long; y < Deep+long; y += wide * 1.42 {
				fmt.Fprintf(&b, `<g transform="translate(%.1f %.1f) rotate(45)">%s</g>`, x, y, rect(wander(c, 0.18, dice), 0, 0, long, wide-0.8))
				fmt.Fprintf(&b, `<g transform="translate(%.1f %.1f) rotate(-45)">%s</g>`, x+long*0.71, y+long*0.71, rect(wander(c, 0.18, dice), 0, 0, long, wide-0.8))
			}
		}
	case "carpet":
		b.WriteString(cover(c, Wide, Deep))
		for y := 0.0; y < Deep; y += 9 {
			b.WriteString(rect(dark(c, 0.07), -bleed, y, Wide+2*bleed, 3))
		}
	default:
		// Boards that run toward the visitor.
		b.WriteString(cover(dark(c, 0.4), Wide, Deep))
		for x := 0.0; x < Wide; x += 19 {
			for y := -dice.Float64() * 120; y < Deep; {
				length := 90 + dice.Float64()*80
				b.WriteString(rect(wander(c, 0.16, dice), x+0.5, y+0.6, 18, length-1.2))
				y += length
			}
		}
	}
	return b.String()
}

func (r Room) ceiling() string {
	art := cover(r.Ceiling.Color, Wide, Deep)
	if c := r.Ceiling.Beams; c != "" {
		for i := range 4 {
			y := (float64(i) + 0.5) * Deep / 4
			art += rect(dark(c, 0.35), -bleed, y-7, Wide+2*bleed, 18) + rect(c, -bleed, y-7, Wide+2*bleed, 12) + rect(light(c, 0.2), -bleed, y-7, Wide+2*bleed, 2.5)
		}
	}
	return art
}

// draw leaves the glass open, because the sky behind it changes with the hour.
func (w Window) draw() (string, error) {
	if !slices.Contains(WindowShapes, w.Shape) {
		return "", errors.New("a window is square or round, or there is none")
	}
	if w.Width < 60 || w.Width > 320 || w.Height < 60 || w.Height > 190 {
		return "", errors.New("a window is from 60 to 320 cm wide and from 60 to 190 cm high")
	}
	if !solidColor.MatchString(w.Frame) || w.Curtain != "" && !solidColor.MatchString(w.Curtain) {
		return "", errors.New("the window frame, and the curtain unless it is empty, need a 6-digit hex color")
	}
	if w.Columns < 1 || w.Columns > 6 || w.Rows < 1 || w.Rows > 5 {
		return "", errors.New("a window has from 1 to 6 columns and from 1 to 5 rows of glass")
	}
	width, height := float64(w.Width), float64(w.Height)
	ring := func(fill string, inset, wide float64) string {
		rx, ry := width/2-inset, height/2-inset
		return fmt.Sprintf(`<ellipse fill="none" stroke="%s" stroke-width="%.1f" cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f"/>`, fill, wide, width/2, height/2, rx, ry)
	}
	bar := func(x, y, bw, bh float64) string {
		return rect(dark(w.Frame, 0.3), x, y, bw, bh) + rect(w.Frame, x, y, max(bw-1.8, 2), max(bh-1.8, 2))
	}
	art := w.View
	if w.Shape == "round" {
		// Whatever is outside ends at the frame.
		art = fmt.Sprintf(`<clipPath id="glass"><ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f"/></clipPath><g clip-path="url(#glass)">%s</g>`, width/2, height/2, width/2-4, height/2-4, art)
	}
	for i := 1; i < w.Columns; i++ {
		art += bar(width*float64(i)/float64(w.Columns)-2.5, 4, 5, height-8)
	}
	for i := 1; i < w.Rows; i++ {
		art += bar(4, height*float64(i)/float64(w.Rows)-2, width-8, 4)
	}
	if w.Shape == "round" {
		return art + ring(dark(w.Frame, 0.3), 5, 10) + ring(w.Frame, 5.6, 7.6) + ring(light(w.Frame, 0.3), 3.4, 1.6), nil
	}
	art += bar(0, 0, width, 7) + bar(0, 0, 7, height) + bar(width-7, 0, 7, height) + bar(0, height-8, width, 8) + rect(light(w.Frame, 0.3), 0, height-8, width-2, 2)
	if w.Curtain != "" {
		for i := range 4 {
			c := w.Curtain
			if i%2 == 1 {
				c = light(c, 0.12)
			}
			x := float64(i) * 8.5
			art += rect(dark(w.Curtain, 0.24), x, 0, 9.5, height) + rect(c, x, 0, 6.8, height) + rect(dark(w.Curtain, 0.24), width-x-9.5, 0, 9.5, height) + rect(c, width-x-9.5, 0, 6.8, height)
		}
	}
	return art, nil
}

// Tile is a small drawing that is repeated behind the app. It stays crisp, unlike what is in the house.
func Tile(width, height int, shapes string) (string, error) {
	if width < 16 || width > 1200 || height < 16 || height > 1200 {
		return "", errors.New("the pattern has to be from 16 to 1200 pixels wide and high")
	}
	clean, err := Clean(shapes, 1)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">%s</svg>`, width, height, width, height, clean), nil
}
