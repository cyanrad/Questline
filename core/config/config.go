// Package config holds every formula and tunable constant in Questline.
// Nothing else in the codebase may hardcode an award, level or price rule.
package config

import (
	"math"
	"time"
)

const (
	// Ratings (importance, impedance, scale) all share this range.
	MinRating = 1
	MaxRating = 5

	// Coins = (importance + impedance * multiplier) * (minutes / CoinMinutesPerUnit).
	CoinImpedanceMultiplier    = 2
	CoinMaxImpedanceMultiplier = 4 // Used when impedance is MaxRating.
	CoinMinutesPerUnit         = 10

	// XP is stored in thousandths so tag and ancestor splits always add up exactly.
	XPScale     = 1000
	XPPerMinute = 1

	// Level n costs LevelBaseXP + LevelStepXP * (n - 1) XP.
	LevelBaseXP = 180
	LevelStepXP = 30

	// Reaching level n earns PearlBase + floor(n / PearlLevelStep) pearls.
	PearlBase      = 1
	PearlLevelStep = 10

	// Percentage of a tag's XP shared with its ancestors. The tag keeps the rest.
	ParentSharePercent      = 25
	GrandparentSharePercent = 5

	// Gems = (importance + scale) * done tickets * GemRatePercent / 100.
	// At 25, a 20-ticket project rated 4 and 4 pays 40 gems, or $40.
	GemRatePercent = 25

	MaxTagsPerTask = 3

	// Every WordsPerBonus words in a description add a percentage to the award, up to a limit.
	WordsPerBonus        = 100
	TaskBonusPercent     = 10
	TaskBonusMaxWords    = 1000
	ProjectBonusPercent  = 5
	ProjectBonusMaxWords = 2000

	// A single task can't claim more than a week of time. Guards against typos.
	MaxTaskMinutes = 7 * 24 * 60

	// A reward can't be edited or deleted for this long after it was last changed. The database enforces it.
	RewardLock = 7 * 24 * time.Hour

	MaxRewardPrice = 1_000_000

	// Starting something new costs this many pearls, doubled for every pursuit already going on.
	ExplorePrice = 2
	// A pursuit lasts at least this long, so the price can't be dodged by ending one right away. The database enforces it.
	MinPursuit = 7 * 24 * time.Hour

	// The first room of the gallery has this many stands, and each room after it a few more, up to a limit.
	FirstRoomSize = 3
	RoomSizeStep  = 2
	LargestRoom   = 9

	// How important a side project is until the user says otherwise.
	SideProjectImportance = 3
)

// Rarity is what an artifact is made of, which decides what it costs.
type Rarity string

const (
	Iron    Rarity = "iron"
	Bronze  Rarity = "bronze"
	Silver  Rarity = "silver"
	Gold    Rarity = "gold"
	Crystal Rarity = "crystal"
	Mythic  Rarity = "mythic"
)

// ArtifactPrices are in pearls. A pearl takes roughly five hours of work.
var ArtifactPrices = map[Rarity]int64{Iron: 1, Bronze: 2, Silver: 3, Gold: 5, Crystal: 8, Mythic: 12}

// ExploreCost returns the pearls it takes to start something new while others are going on.
func ExploreCost(active int) int64 { return ExplorePrice << min(active, 20) }

// Rooms returns the size of every open room. Another one opens once all the others are full,
// for as long as there is something left to put in it.
func Rooms(owned, total int) []int {
	var sizes []int
	for space := 0; space <= owned && space < total || len(sizes) == 0; {
		size := min(FirstRoomSize+RoomSizeStep*len(sizes), LargestRoom)
		sizes = append(sizes, size)
		space += size
	}
	return sizes
}

// Boss names the kind of boss battle a task is. Most tasks aren't one.
type Boss string

const (
	NoBoss Boss = ""
	Bomb   Boss = "bomb"  // Top importance: a ticking time bomb.
	Brute  Boss = "brute" // Top impedance: raw muscle in the way.
	Demon  Boss = "demon" // Both.
	Elder  Boss = "elder" // Longer than BossMinutes: old, patient and evil.
	King   Boss = "king"  // All three: he will not leave his throne.

	// A task must be longer than this to be an endurance boss.
	BossMinutes = 24 * 60
)

// BossFor decides which boss a task is.
func BossFor(importance, impedance, minutes int) Boss {
	important, impeded, long := importance == MaxRating, impedance == MaxRating, minutes > BossMinutes
	switch {
	case important && impeded && long:
		return King
	case long:
		return Elder
	case important && impeded:
		return Demon
	case important:
		return Bomb
	case impeded:
		return Brute
	}
	return NoBoss
}

var (
	// shineSteps are the coin values at which an unfinished task's coin gets fancier.
	shineSteps = []int64{50, 150, 500}
	// Rewards play one of five animations. These are the first amounts of the second to the fifth.
	coinTiers = []int64{21, 150, 500, 1000}
	gemTiers  = []int64{6, 16, 41, 81}
)

// Shine is how much a coin value shows off, from 0 to 3.
func Shine(coins int64) int { return stepsReached(coins, shineSteps) }

// CoinTier is the size of the celebration for an amount of coins, from 1 to 5.
func CoinTier(coins int64) int { return 1 + stepsReached(coins, coinTiers) }

// GemTier is the size of the celebration for an amount of gems, from 1 to 5.
func GemTier(gems int64) int { return 1 + stepsReached(gems, gemTiers) }

func stepsReached(amount int64, steps []int64) int {
	n := 0
	for n < len(steps) && amount >= steps[n] {
		n++
	}
	return n
}

// TaskBonus returns the percentage a task's description adds to its coins.
func TaskBonus(words int) int {
	return min(words, TaskBonusMaxWords) / WordsPerBonus * TaskBonusPercent
}

// ProjectBonus returns the percentage a project's description adds to its gems.
func ProjectBonus(words int) int {
	return min(words, ProjectBonusMaxWords) / WordsPerBonus * ProjectBonusPercent
}

// Coins returns the award for a task, rounded to the nearest whole coin. The bonus is a percentage.
func Coins(importance, impedance, minutes, bonus int) int64 {
	m := CoinImpedanceMultiplier
	if impedance == MaxRating {
		m = CoinMaxImpedanceMultiplier
	}
	return divRound(int64(importance+impedance*m)*int64(minutes)*int64(100+bonus), CoinMinutesPerUnit*100)
}

// Gems returns the award for a finished project, rounded to the nearest whole gem. The bonus is a percentage.
func Gems(importance, scale, doneTickets, bonus int) int64 {
	return divRound(int64(importance+scale)*int64(doneTickets)*GemRatePercent*int64(100+bonus), 100*100)
}

// LevelCost returns the XP, in thousandths, needed to go from level n-1 to level n.
func LevelCost(n int) int64 {
	return (LevelBaseXP + LevelStepXP*int64(n-1)) * XPScale
}

// PearlsForLevel returns the pearls earned for reaching level n.
func PearlsForLevel(n int) int64 {
	return PearlBase + int64(n/PearlLevelStep)
}

// Progress describes where an XP total sits on the level curve. XP is in thousandths.
type Progress struct {
	Level int   `json:"level"`
	Into  int64 `json:"into"`
	Next  int64 `json:"next"`
}

// LevelFor converts a total in thousandths of XP to a level and progress to the next one.
func LevelFor(totalXP int64) Progress {
	p := Progress{Into: max(totalXP, 0), Next: LevelCost(1)}
	for p.Into >= p.Next {
		p.Into -= p.Next
		p.Level++
		p.Next = LevelCost(p.Level + 1)
	}
	return p
}

// Lineage is a tag followed by up to two ancestors, nearest first.
type Lineage []int64

// Share is an amount of XP, in thousandths, owed to one tag.
type Share struct {
	TagID int64
	XP    int64
}

// SplitByTag divides a task's XP evenly between its tags, then shares each part with that tag's
// parent and grandparent. It returns one list of shares per tag, in order. Together they always
// sum to exactly minutes * XPPerMinute.
func SplitByTag(minutes int, lineages []Lineage) [][]Share {
	total := int64(minutes) * XPPerMinute * XPScale
	count := int64(len(lineages))
	split := make([][]Share, len(lineages))
	for i, line := range lineages {
		part := total / count
		if int64(i) < total%count {
			part++
		}
		var parent, grandparent int64
		if len(line) > 1 {
			parent = part * ParentSharePercent / 100
		}
		if len(line) > 2 {
			grandparent = part * GrandparentSharePercent / 100
		}
		split[i] = []Share{{TagID: line[0], XP: part - parent - grandparent}}
		if parent > 0 {
			split[i] = append(split[i], Share{TagID: line[1], XP: parent})
		}
		if grandparent > 0 {
			split[i] = append(split[i], Share{TagID: line[2], XP: grandparent})
		}
	}
	return split
}

// SplitXP is SplitByTag with one combined share for a tag that is owed XP by several routes.
func SplitXP(minutes int, lineages []Lineage) []Share {
	var shares []Share
	index := map[int64]int{}
	for _, split := range SplitByTag(minutes, lineages) {
		for _, s := range split {
			if i, ok := index[s.TagID]; ok {
				shares[i].XP += s.XP
			} else if s.XP != 0 {
				index[s.TagID] = len(shares)
				shares = append(shares, s)
			}
		}
	}
	return shares
}

func divRound(n, d int64) int64 {
	return int64(math.Round(float64(n) / float64(d)))
}
