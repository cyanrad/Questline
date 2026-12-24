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
		if got := Coins(c.importance, c.impedance, c.minutes, 0); got != c.want {
			t.Errorf("Coins(%d, %d, %d) = %d, want %d", c.importance, c.impedance, c.minutes, got, c.want)
		}
	}
}

func TestGems(t *testing.T) {
	for _, c := range []struct {
		importance, scale, tickets int
		want                       int64
	}{
		{4, 4, 20, 40},
		{5, 5, 0, 0},
		{1, 2, 1, 1}, // 0.75 rounds up
		{3, 1, 7, 7},
	} {
		if got := Gems(c.importance, c.scale, c.tickets, 0); got != c.want {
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

func TestBossFor(t *testing.T) {
	const day = BossMinutes
	for _, c := range []struct {
		importance, impedance, minutes int
		want                           Boss
	}{
		{4, 4, day, NoBoss},
		{5, 4, 60, Bomb},
		{4, 5, 60, Brute},
		{5, 5, day, Demon},
		{1, 1, day + 1, Elder},
		{5, 1, day + 1, Elder},
		{1, 5, day + 1, Elder},
		{5, 5, day + 1, King},
	} {
		if got := BossFor(c.importance, c.impedance, c.minutes); got != c.want {
			t.Errorf("BossFor(%d, %d, %d) = %q, want %q", c.importance, c.impedance, c.minutes, got, c.want)
		}
	}
}

func TestShineAndTiers(t *testing.T) {
	for coins, want := range map[int64][2]int{
		0: {0, 1}, 20: {0, 1}, 21: {0, 2}, 49: {0, 2}, 50: {1, 2}, 149: {1, 2}, 150: {2, 3},
		499: {2, 3}, 500: {3, 4}, 999: {3, 4}, 1000: {3, 5}, 50_000: {3, 5},
	} {
		if got := [2]int{Shine(coins), CoinTier(coins)}; got != want {
			t.Errorf("%d coins: shine and tier are %v, want %v", coins, got, want)
		}
	}
	if GemTier(5) != 1 || GemTier(40) != 3 || GemTier(100) != 5 {
		t.Error("gem tiers are off")
	}
}

func TestDescriptionBonus(t *testing.T) {
	for words, want := range map[int]int{
		0: 0, 24: 0, 25: 10, 74: 10, 75: 20, 149: 20, 150: 40, 299: 40, 300: 50, 499: 50, 500: 70, 749: 70,
		750: 80, 899: 80, 900: 90, 999: 90, 1000: 100, 9999: 100,
	} {
		if got := LengthBonus(words); got != want {
			t.Errorf("%d words give %d%%, want %d%%", words, got, want)
		}
	}
	// The bonus applies before rounding.
	if got := Coins(1, 2, 20, 10); got != 11 {
		t.Errorf("10 coins with 25 words = %d, want 11", got)
	}
	if got := Coins(3, 3, 25, 10); got != 25 { // 22.5 * 1.1 = 24.75
		t.Errorf("got %d, want 25", got)
	}
	if got := Gems(4, 4, 20, 100); got != 80 {
		t.Errorf("got %d gems, want 80", got)
	}
}

func TestRoomsCostMoreAndMore(t *testing.T) {
	for owned, want := range map[int]int64{1: 25, 2: 40, 9: 145} {
		if got := RoomPrice(owned); got != want {
			t.Errorf("RoomPrice(%d) = %d, want %d", owned, got, want)
		}
	}
}

func TestTheFirstTenSkillsAreFree(t *testing.T) {
	for skills, want := range map[int]int64{0: 0, 9: 0, 10: 10, 40: 10} {
		if got := SkillCost(skills); got != want {
			t.Errorf("SkillCost(%d) = %d, want %d", skills, got, want)
		}
	}
}

func TestTimerMinutesRoundsToTheNearest(t *testing.T) {
	for ms, want := range map[int64]int{0: 0, 29_999: 0, 30_000: 1, 89_999: 1, 90_000: 2, 3_600_000: 60} {
		if got := TimerMinutes(ms); got != want {
			t.Errorf("TimerMinutes(%d) = %d, want %d", ms, got, want)
		}
	}
}

func TestTicketWeight(t *testing.T) {
	for _, c := range []struct {
		coins int64
		boss  Boss
		want  int
	}{{0, NoBoss, 1}, {500, NoBoss, 1}, {501, NoBoss, 2}, {9000, NoBoss, 2}, {10, Bomb, 3}, {9000, King, 3}} {
		if got := TicketWeight(c.coins, c.boss); got != c.want {
			t.Errorf("a ticket of %d coins (boss %q) weighs %d, want %d", c.coins, c.boss, got, c.want)
		}
	}
}

func TestDiscounted(t *testing.T) {
	for _, c := range []struct {
		price   int64
		percent int
		want    int64
	}{{20, 25, 15}, {5, 25, 4}, {15, 40, 9}, {1, 40, 1}, {10, 0, 10}, {0, 40, 0}} {
		if got := Discounted(c.price, c.percent); got != c.want {
			t.Errorf("%d%% off %d is %d, want %d", c.percent, c.price, got, c.want)
		}
	}
}

func TestRaritiesAddUp(t *testing.T) {
	total := 0
	for _, r := range Rarities {
		total += r.Share
	}
	if total != 100 {
		t.Errorf("the shares of the rarities add up to %d", total)
	}
}

func TestMasteryPrice(t *testing.T) {
	for level, want := range map[int]int64{1: 3, 5: 5, 10: 8, 50: 28} {
		if got := MasteryPrice(level); got != want {
			t.Errorf("MasteryPrice(%d) = %d, want %d", level, got, want)
		}
	}
}
