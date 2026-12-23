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

	// A single task can't claim more than a week of time. Guards against typos.
	MaxTaskMinutes = 7 * 24 * 60

	RewardLock = 7 * 24 * time.Hour
)

// Coins returns the award for a task, rounded to the nearest whole coin.
func Coins(importance, impedance, minutes int) int64 {
	m := CoinImpedanceMultiplier
	if impedance == MaxRating {
		m = CoinMaxImpedanceMultiplier
	}
	return divRound(int64(importance+impedance*m)*int64(minutes), CoinMinutesPerUnit)
}

// Gems returns the award for a finished project, rounded to the nearest whole gem.
func Gems(importance, scale, doneTickets int) int64 {
	return divRound(int64(importance+scale)*int64(doneTickets)*GemRatePercent, 100)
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

// SplitXP divides a task's XP evenly between its tags, then shares each part with
// that tag's parent and grandparent. The shares always sum to exactly minutes * XPPerMinute.
// A tag that is owed XP by several routes gets one combined share.
func SplitXP(minutes int, lineages []Lineage) []Share {
	if len(lineages) == 0 {
		return nil
	}
	var shares []Share
	index := map[int64]int{}
	add := func(tagID, xp int64) {
		if xp == 0 {
			return
		}
		if i, ok := index[tagID]; ok {
			shares[i].XP += xp
			return
		}
		index[tagID] = len(shares)
		shares = append(shares, Share{TagID: tagID, XP: xp})
	}

	total := int64(minutes) * XPPerMinute * XPScale
	count := int64(len(lineages))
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
		add(line[0], part-parent-grandparent)
		if parent > 0 {
			add(line[1], parent)
		}
		if grandparent > 0 {
			add(line[2], grandparent)
		}
	}
	return shares
}

func divRound(n, d int64) int64 {
	return int64(math.Round(float64(n) / float64(d)))
}
