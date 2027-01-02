package restrictors

import (
	_ "embed"
	"regexp"
)

// Pages from this computer have no site that anybody knows, and their files, folders and ports can be called
// anything. They are known by the words in them instead, which are kept as digests in words.txt.
//
//go:embed words.txt
var wordList string

// enough words have to be there. Each of them may be somewhere else by chance, but not this many.
const enough = 15

var (
	words = read(wordList)
	word  = regexp.MustCompile(`[A-Za-z][A-Za-z0-9_-]{7,39}`)
)

// Text returns the reward that a page needs, going by what it is made of.
func Text(parts ...[]byte) string {
	seen := map[string]bool{}
	count := 0
	for _, part := range parts {
		for _, w := range word.FindAll(part, -1) {
			if seen[string(w)] {
				continue
			}
			seen[string(w)] = true
			if words[digest("word "+string(w))] {
				if count++; count >= enough {
					return funTimes.Reward
				}
			}
		}
	}
	return ""
}
