package drawing

import (
	"strings"
	"testing"
)

func cabin() Room {
	return Room{
		Wall:    Wall{Material: "paper", Color: "#6f9587", Second: "#5a7a6e", Trim: "#e9d6b0", Motif: `<circle r="3" fill="#ffffff"/>`, Step: 40, Panels: true, Far: `<rect x="10" y="10" width="40" height="40" fill="#aabbcc"/>`},
		Floor:   Floor{Material: "planks", Color: "#b9783f", Second: "#8f5b3d"},
		Ceiling: Roof{Color: "#e9d6b0", Beams: "#7a4a30"},
		Window:  Window{Shape: "square", Width: 180, Height: 140, Frame: "#e9d6b0", Curtain: "#c0583a", Columns: 3, Rows: 1},
	}
}

func TestEveryMaterialMakesARoom(t *testing.T) {
	for _, wall := range WallMaterials {
		for _, floor := range FloorMaterials {
			for _, window := range WindowShapes {
				r := cabin()
				r.Wall.Material, r.Floor.Material, r.Window.Shape = wall, floor, window
				parts, err := r.Build(5)
				if err != nil {
					t.Fatal(err)
				}
				if _, ok := parts["window"]; ok == (window == "none") {
					t.Errorf("a room with window %q has parts %d", window, len(parts))
				}
				for _, part := range []string{"wall", "side", "floor", "ceiling"} {
					wellFormed(t, parts[part])
				}
				if !strings.Contains(parts["wall"], "#aabbcc") || strings.Contains(parts["side"], "#aabbcc") {
					t.Error("the drawing for the far wall isn't on the far wall alone")
				}
			}
		}
	}
}

// Nothing to repeat means that how often doesn't matter.
func TestPlainWall(t *testing.T) {
	r := cabin()
	r.Wall.Motif, r.Wall.Step = " ", 0
	if _, err := r.Build(1); err != nil {
		t.Error(err)
	}
}

func TestBadRooms(t *testing.T) {
	for name, spoil := range map[string]func(*Room){
		"color":    func(r *Room) { r.Wall.Color = "red" },
		"material": func(r *Room) { r.Floor.Material = "lava" },
		"script":   func(r *Room) { r.Wall.Far = "<script/>" },
		"motif":    func(r *Room) { r.Wall.Step = 1 },
		"window":   func(r *Room) { r.Window.Width = 900 },
		"glass":    func(r *Room) { r.Window.Columns = 99 },
		"curtain":  func(r *Room) { r.Window.Curtain = `"/><script/>` },
		"beams":    func(r *Room) { r.Ceiling.Beams = "oak" },
	} {
		r := cabin()
		spoil(&r)
		if _, err := r.Build(1); err == nil {
			t.Errorf("a room with a bad %s was built", name)
		}
	}
}
