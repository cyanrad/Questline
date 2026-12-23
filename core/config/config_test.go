package config

import (
	"reflect"
	"testing"
)

func TestCoins(t *testing.T) {
	for _, c := range []struct {
		importance, impedance, minutes int
		want                           int64
	}{
		{3, 3, 60, 54},
		{3, 5, 60, 138},
		{1, 1, 10, 3},
		{5, 4, 30, 39},
		{5, 5, 480, 1200},
		{3, 3, 25, 23}, // 22.5 rounds up
		{1, 1, 1, 0},   // 0.3
		{1, 1, 2, 1},   // 0.6
	} {
		if got := Coins(c.importance, c.impedance, c.minutes); got != c.want {
			t.Errorf("Coins(%d, %d, %d) = %d, want %d", c.importance, c.impedance, c.minutes, got, c.want)
		}
	}
}

func TestGems(t *testing.T) {
	for _, c := range []struct {
		importance, scale, tickets int
		want                       int64
	}{
		{4, 4, 20, 80},
		{5, 5, 0, 0},
		{1, 2, 1, 2}, // 1.5 rounds up
		{3, 1, 7, 14},
	} {
		if got := Gems(c.importance, c.scale, c.tickets); got != c.want {
			t.Errorf("Gems(%d, %d, %d) = %d, want %d", c.importance, c.scale, c.tickets, got, c.want)
		}
	}
}

func TestLevels(t *testing.T) {
	for n, want := range map[int]int64{1: 180, 2: 210, 3: 240, 10: 450} {
		if got := LevelCost(n); got != want*XPScale {
			t.Errorf("LevelCost(%d) = %d, want %d", n, got, want*XPScale)
		}
	}
	for _, c := range []struct {
		xp   int64
		want Progress
	}{
		{0, Progress{0, 0, 180_000}},
		{179_999, Progress{0, 179_999, 180_000}},
		{180_000, Progress{1, 0, 210_000}},
		{389_999, Progress{1, 209_999, 210_000}},
		{390_000, Progress{2, 0, 240_000}},
		{-5, Progress{0, 0, 180_000}},
	} {
		if got := LevelFor(c.xp); got != c.want {
			t.Errorf("LevelFor(%d) = %+v, want %+v", c.xp, got, c.want)
		}
	}
}

func TestPearls(t *testing.T) {
	for n, want := range map[int]int64{1: 1, 9: 1, 10: 2, 19: 2, 20: 3, 30: 4} {
		if got := PearlsForLevel(n); got != want {
			t.Errorf("PearlsForLevel(%d) = %d, want %d", n, got, want)
		}
	}
}

func TestSplitXP(t *testing.T) {
	for name, c := range map[string]struct {
		minutes  int
		lineages []Lineage
		want     []Share
	}{
		"untagged":        {60, nil, nil},
		"no parent":       {60, []Lineage{{1}}, []Share{{1, 60_000}}},
		"parent":          {60, []Lineage{{1, 2}}, []Share{{1, 45_000}, {2, 15_000}}},
		"grandparent":     {60, []Lineage{{1, 2, 3}}, []Share{{1, 42_000}, {2, 15_000}, {3, 3_000}}},
		"two tags":        {60, []Lineage{{1, 2}, {3}}, []Share{{1, 22_500}, {2, 7_500}, {3, 30_000}}},
		"tag and parent":  {60, []Lineage{{1, 2}, {2}}, []Share{{1, 22_500}, {2, 37_500}}},
		"shared ancestor": {60, []Lineage{{1, 9}, {2, 9}}, []Share{{1, 22_500}, {9, 15_000}, {2, 22_500}}},
	} {
		if got := SplitXP(c.minutes, c.lineages); !reflect.DeepEqual(got, c.want) {
			t.Errorf("%s: got %v, want %v", name, got, c.want)
		}
	}
}

func TestSplitXPNeverLosesXP(t *testing.T) {
	lineages := []Lineage{{1, 2, 3}, {4, 5}, {6}}
	for minutes := 1; minutes <= 500; minutes++ {
		for n := 1; n <= len(lineages); n++ {
			var sum int64
			for _, s := range SplitXP(minutes, lineages[:n]) {
				sum += s.XP
			}
			if want := int64(minutes) * XPScale; sum != want {
				t.Fatalf("%d minutes over %d tags gave %d, want %d", minutes, n, sum, want)
			}
		}
	}
}
