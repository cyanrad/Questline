package rewards

import (
	"slices"
	"strings"
	"unicode"
)

// filler words say nothing about what a reward is.
var filler = map[string]bool{
	"a": true, "an": true, "the": true, "of": true, "for": true, "to": true, "and": true, "or": true, "with": true, "my": true,
	"new": true, "some": true, "more": true, "extra": true, "another": true, "one": true, "two": true, "buy": true, "get": true,
	"play": true, "watch": true, "time": true, "session": true, "break": true, "minute": true, "minutes": true, "min": true,
	"mins": true, "hour": true, "hours": true, "hr": true, "hrs": true, "day": true, "days": true,
}

// alike guesses whether two titles name the same thing: "Minecraft", "30 min of mine-craft" and "Minecaft" do.
func alike(a, b string) bool {
	wa, wb := meaning(a), meaning(b)
	if len(wa) == 0 || len(wb) == 0 {
		return strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(b))
	}
	if near(strings.Join(wa, ""), strings.Join(wb, "")) {
		return true
	}
	// Everything the shorter title says is also in the longer one.
	if len(wa) > len(wb) {
		wa, wb = wb, wa
	}
	for _, w := range wa {
		if !slices.ContainsFunc(wb, func(other string) bool { return near(w, other) }) {
			return false
		}
	}
	return true
}

// meaning splits a title into lowercase words, without filler or numbers.
func meaning(title string) []string {
	// A hyphen joins a word that is often written without one.
	title = strings.NewReplacer("-", "", "'", "", "’", "").Replace(strings.ToLower(title))
	var words []string
	for _, w := range strings.FieldsFunc(title, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsNumber(r) }) {
		if !filler[w] && strings.ContainsFunc(w, unicode.IsLetter) {
			words = append(words, w)
		}
	}
	return words
}

// near allows for a plural or a typo: one slip in a word of 5 letters or more, two from 9.
func near(a, b string) bool {
	ra, rb := []rune(strings.TrimSuffix(a, "s")), []rune(strings.TrimSuffix(b, "s"))
	allowed := 0
	switch n := min(len(ra), len(rb)); {
	case n >= 9:
		allowed = 2
	case n >= 5:
		allowed = 1
	}
	return distance(ra, rb) <= allowed
}

// distance is the number of single-letter edits between two words.
func distance(a, b []rune) int {
	row := make([]int, len(b)+1)
	for j := range row {
		row[j] = j
	}
	for i := range a {
		diagonal := row[0]
		row[0] = i + 1
		for j := range b {
			cost := 1
			if a[i] == b[j] {
				cost = 0
			}
			diagonal, row[j+1] = row[j+1], min(row[j+1]+1, row[j]+1, diagonal+cost)
		}
	}
	return row[len(b)]
}
