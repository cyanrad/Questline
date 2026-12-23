package gallery

import "questline/core/config"

// artifact is one sculpture that can be collected. Its key is also the name of its outline.
type artifact struct {
	key, name string
	rarity    config.Rarity
}

var artifacts = []artifact{
	{"anvil", "Anvil", config.Iron},
	{"horseshoe", "Horseshoe", config.Iron},
	{"gears", "Gears", config.Iron},
	{"key", "Key", config.Iron},
	{"old-lantern", "Old Lantern", config.Iron},
	{"thor-hammer", "Hammer", config.Iron},
	{"checked-shield", "Shield", config.Iron},
	{"visored-helm", "Visored Helm", config.Iron},
	{"plain-dagger", "Dagger", config.Iron},
	{"anchor", "Anchor", config.Iron},

	{"viking-helmet", "Viking Helmet", config.Bronze},
	{"ringing-bell", "Bell", config.Bronze},
	{"amphora", "Amphora", config.Bronze},
	{"scales", "Scales", config.Bronze},
	{"discobolus", "Discobolus", config.Bronze},
	{"drakkar", "Longship", config.Bronze},
	{"boar", "Boar", config.Bronze},
	{"mammoth", "Mammoth", config.Bronze},
	{"spartan-helmet", "Spartan Helmet", config.Bronze},
	{"ammonite-fossil", "Ammonite", config.Bronze},

	{"skeleton-key", "Skeleton Key", config.Silver},
	{"wolf-howl", "Howling Wolf", config.Silver},
	{"owl", "Owl", config.Silver},
	{"swan", "Swan", config.Silver},
	{"harp", "Harp", config.Silver},
	{"deer-head", "Stag", config.Silver},
	{"astrolabe", "Astrolabe", config.Silver},
	{"raven", "Raven", config.Silver},
	{"winged-sword", "Winged Sword", config.Silver},
	{"samurai-helmet", "Samurai Helmet", config.Silver},

	{"hourglass", "Hourglass", config.Gold},
	{"pegasus", "Pegasus", config.Gold},
	{"scarab-beetle", "Scarab", config.Gold},
	{"lion", "Lion", config.Gold},
	{"sun", "Sun", config.Gold},
	{"crown", "Crown", config.Gold},
	{"greek-sphinx", "Sphinx", config.Gold},
	{"eagle-emblem", "Eagle", config.Gold},
	{"tiger-head", "Tiger", config.Gold},

	{"crystal-growth", "Geode", config.Crystal},
	{"lotus", "Lotus", config.Crystal},
	{"butterfly", "Butterfly", config.Crystal},
	{"snowflake-2", "Snowflake", config.Crystal},
	{"seahorse", "Seahorse", config.Crystal},
	{"hummingbird", "Hummingbird", config.Crystal},

	{"wyvern", "Wyvern", config.Mythic},
	{"spiked-dragon-head", "Dragon", config.Mythic},
	{"hydra", "Hydra", config.Mythic},
	{"atlas", "Atlas", config.Mythic},
	{"ringed-planet", "Ringed Planet", config.Mythic},
	{"black-hole-bolas", "Black Hole", config.Mythic},
}

// title is earned by reaching a level in a number of skills, and then claimed for a few pearls.
type title struct {
	key, name, icon string
	price           int64
	skills, level   int
}

var titles = []title{
	{"apprentice", "Apprentice", "quill-ink", 1, 1, 5},
	{"explorer", "Explorer", "compass", 2, 5, 5},
	{"adept", "Adept", "beveled-star", 2, 1, 15},
	{"jack", "Jack of All Trades", "card-joker", 3, 5, 10},
	{"duelist", "Duelist", "crossed-swords", 3, 2, 20},
	{"voyager", "Voyager", "galleon", 4, 12, 10},
	{"expert", "Expert", "eagle-head", 4, 1, 30},
	{"ranger", "Ranger", "bow-arrow", 5, 3, 25},
	{"sage", "Sage", "oak", 6, 5, 25},
	{"master", "Master", "trophy-cup", 8, 1, 50},
	{"polymath", "Polymath", "orbital", 10, 10, 30},
	{"warlord", "Warlord", "castle", 12, 3, 50},
	{"ascendant", "Ascendant", "feathered-wing", 15, 1, 75},
	{"legend", "Legend", "infinity", 20, 1, 100},
}

// theme changes how the whole app looks. The first one is free, and everybody has it.
type theme struct {
	key, name string
	price     int64
}

var themes = []theme{
	{"steel", "Steel", 0},
	{"ember", "Ember", 4},
	{"parchment", "Parchment", 6},
	{"abyss", "Abyss", 6},
	{"phosphor", "Phosphor", 8},
	{"overworld", "Overworld", 12},
}
