// Package words counts the words a person wrote in a markdown description.
package words

import (
	"regexp"
	"strings"
	"unicode"
)

// listNumber is the marker of a numbered list item, which may be inside quotes.
var listNumber = regexp.MustCompile(`^[>\s]*\d{1,9}[.)](\s|$)`)

// Count returns the number of words outside fenced code blocks. Markdown syntax isn't a word.
func Count(markdown string) int {
	n := 0
	fence := ""
	for line := range strings.Lines(markdown) {
		trimmed := strings.TrimSpace(line)
		if mark := fenceMark(trimmed); mark != "" {
			switch {
			case fence == "":
				fence = mark
				continue
			case mark[0] == fence[0] && len(mark) >= len(fence) && strings.Trim(trimmed, mark[:1]) == "":
				fence = ""
				continue
			}
		}
		if fence != "" {
			continue
		}
		for word := range strings.FieldsSeq(listNumber.ReplaceAllString(trimmed, "")) {
			if strings.ContainsFunc(word, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsNumber(r) }) {
				n++
			}
		}
	}
	return n
}

// fenceMark returns the run of backticks or tildes that opens or closes a code block, if a line starts with one.
func fenceMark(line string) string {
	for _, mark := range []string{"`", "~"} {
		if run := len(line) - len(strings.TrimLeft(line, mark)); run >= 3 {
			return line[:run]
		}
	}
	return ""
}
