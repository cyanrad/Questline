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
	// A description adds this many times as much to the XP of a task as to its coins.
	XPBonusFactor = 2

	// Level n costs LevelBaseXP + LevelStepXP * (n - 1) XP.
	LevelBaseXP = 90
	LevelStepXP = 15

	// Reaching level n earns PearlBase + floor(n / PearlLevelStep) pearls.
	PearlBase      = 1
	PearlLevelStep = 10

	// Percentage of a tag's XP shared with its ancestors. The tag keeps the rest.
	ParentSharePercent      = 25
	GrandparentSharePercent = 5

	// Gems = (importance + scale) * ticket weights * GemRatePercent / 100.
	// At 25, a 20-ticket project rated 4 and 4 pays 40 gems, or $40.
	GemRatePercent = 25

	// A finished ticket weighs 1. One that earned more than BigTicketCoins weighs more, and a boss the most.
	BigTicketCoins   = 500
	BigTicketWeight  = 2
	BossTicketWeight = 3

	MaxTagsPerTask = 3

	// A single task can't claim more than a week of time. Guards against typos.
	MaxTaskMinutes = 7 * 24 * 60

	// A reward can't be edited or deleted for this long after it was last changed. The database enforces it.
	RewardLock = 7 * 24 * time.Hour

	MaxRewardPrice = 1_000_000

	// MaxLeft is how many minutes or pieces of a reward the user can say are left. Guards against typos.
	MaxLeft = 1_000_000

	// Starting a hobby or a side project costs this many pearls.
	ExplorePrice = 10

	// Every class of the dungeon beyond the first one costs this many pearls.
	ClassPrice = 5

	// This many skills are free. Every one made while there are that many costs pearls.
	FreeSkills = 10
	SkillPrice = 10

	// How important a side project is until the user says otherwise.
	SideProjectImportance = 3

	// The first room beyond the free one costs FirstRoomPrice pearls, and each one after it RoomPriceStep more.
	FirstRoomPrice = 25
	RoomPriceStep  = 15

	// Offers: how many there are of each kind, and how much cheaper they are, in percent.
	DailyOffers   = 2
	DailyPercent  = 25
	WeeklyOffers  = 3
	WeeklyPercent = 40

	// A chest costs this many pearls. After ChestPity common ones in a row, the next is something better.
	ChestPrice = 20
	ChestPity  = 4

	// A mastery reward has to be for a level that is still ahead, but not by more than this.
	MasteryReach = 20

	// What the agent may ask for a reward. Coins for time are per minute, and gems are roughly dollars.
	MinCoinsPerMinute = 1
	MaxCoinsPerMinute = 5
	MinItemCoins      = 20
	MaxItemCoins      = 3000
	MinGems           = 5
	MaxGems           = 1500
	// How many suggestions it makes at once, and the share of furniture and medals that have to be earned.
	IdeasAtOnce = 3
	NeedPercent = 80
	// The longest stretch of time that it may offer at once.
	MaxRewardMinutes = 240

	// A task counts as finished at night before NightEnds, and at dawn from then until DawnEnds.
	NightEnds = 5
	DawnEnds  = 8
)

// Switches for what is finished but put away for now. Turning one on brings back everything about it: the
// shelf in the Home, and what it does to prices. They are variables only so that tests can turn them on.
var (
	ChestsOn  = false
	OffersOn  = false
	MasteryOn = false
)

// TierPrices are what furniture and medals cost in pearls, by how special they are. Tier 0 comes with its room.
// A pearl takes roughly five hours of work.
var TierPrices = [...]int64{0, 5, 10, 15, 25, 40, 60}

// TimerMinutes rounds what a timer shows to the nearest minute, which is what a finished task is paid for.
func TimerMinutes(ms int64) int {
	return int((ms + time.Minute.Milliseconds()/2) / time.Minute.Milliseconds())
}

// MasteryPrice returns the pearls it takes to claim what a skill gives at a level.
func MasteryPrice(level int) int64 { return 3 + int64(level/2) }

// Discounted takes a percentage off a price. Something is never free, and halves stay with the shop.
func Discounted(price int64, percent int) int64 {
	if percent <= 0 || price <= 0 {
		return price
	}
	return max((price*int64(100-percent)+99)/100, 1)
}

// Rarity is how lucky something out of a chest is.
type Rarity string

const (
	Common    Rarity = "common"
	Rare      Rarity = "rare"
	Epic      Rarity = "epic"
	Legendary Rarity = "legendary"
)

// Rarities go from the most ordinary to the luckiest, with their share of all chests in percent.
var Rarities = []struct {
	Rarity Rarity
	Share  int
}{{Common, 60}, {Rare, 27}, {Epic, 10}, {Legendary, 3}}

// RarityOfTier is how rare furniture and medals are.
func RarityOfTier(tier int) Rarity {
	switch {
	case tier <= 2:
		return Common
	case tier == 3:
		return Rare
	case tier <= 5:
		return Epic
	}
	return Legendary
}

// RarityOfCoins is how rare something from the coin market is.
func RarityOfCoins(price int64) Rarity {
	switch {
	case price <= 100:
		return Common
	case price <= 400:
		return Rare
	case price <= 1500:
		return Epic
	}
	return Legendary
}

// RarityOfPearls is how rare something else that costs pearls is.
func RarityOfPearls(price int64) Rarity {
	switch {
	case price <= 10:
		return Common
	case price <= 30:
		return Rare
	case price <= 50:
		return Epic
	}
	return Legendary
}

// SkillCost returns the pearls it takes to make another skill.
func SkillCost(skills int) int64 {
	if skills < FreeSkills {
		return 0
	}
	return SkillPrice
}

// RoomPrice returns the pearls the next room costs. The first one is free.
func RoomPrice(owned int) int64 { return FirstRoomPrice + RoomPriceStep*int64(max(owned-1, 0)) }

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

// lengthSteps are the lengths at which a description pays more, and by how many percent. They add up.
var lengthSteps = []struct{ words, percent int }{
	{25, 10}, {75, 10}, {150, 20}, {300, 10}, {500, 20}, {750, 10}, {900, 10}, {1000, 10},
}

// LengthBonus returns the percentage a description adds to the coins of a task or the gems of a project.
func LengthBonus(words int) int {
	bonus := 0
	for _, step := range lengthSteps {
		if words >= step.words {
			bonus += step.percent
		}
	}
	return bonus
}

// XPBonus returns the percentage a description adds to the XP of a task that gets this length bonus.
func XPBonus(lengthBonus int) int { return lengthBonus * XPBonusFactor }

// TaskXP returns what a task gives in total, in thousandths. The bonus is a percentage.
func TaskXP(minutes, bonus int) int64 {
	return int64(minutes) * XPPerMinute * int64(100+bonus) * XPScale / 100
}

// Coins returns the award for a task, rounded to the nearest whole coin. The bonus is a percentage.
func Coins(importance, impedance, minutes, bonus int) int64 {
	m := CoinImpedanceMultiplier
	if impedance == MaxRating {
		m = CoinMaxImpedanceMultiplier
	}
	return divRound(int64(importance+impedance*m)*int64(minutes)*int64(100+bonus), CoinMinutesPerUnit*100)
}

// TicketWeight returns how many ordinary tickets a finished task counts for when its project is paid.
func TicketWeight(coins int64, boss Boss) int {
	switch {
	case boss != NoBoss:
		return BossTicketWeight
	case coins > BigTicketCoins:
		return BigTicketWeight
	}
	return 1
}

// Gems returns the award for a finished project, rounded to the nearest whole gem. The tickets are the sum
// of their weights, and the bonus is a percentage.
func Gems(importance, scale, tickets, bonus int) int64 {
	return divRound(int64(importance+scale)*int64(tickets)*GemRatePercent*int64(100+bonus), 100*100)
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
// sum to exactly TaskXP.
func SplitByTag(minutes, bonus int, lineages []Lineage) [][]Share {
	total := TaskXP(minutes, bonus)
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
func SplitXP(minutes, bonus int, lineages []Lineage) []Share {
	var shares []Share
	index := map[int64]int{}
	for _, split := range SplitByTag(minutes, bonus, lineages) {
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
