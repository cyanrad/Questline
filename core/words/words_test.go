package words

import "testing"

func TestCount(t *testing.T) {
	for text, want := range map[string]int{
		"":                                       0,
		"one two  three\nfour":                   4,
		"# Plan\n- [ ] buy **milk** & eggs":      4,
		"---\n> * -":                             0,
		"it's a well-known e.g. 42":              5,
		"كلمة واحدة":                             2,
		"see `core/enforce` now":                 3,
		"a\n```go\nfunc main() {}\n```\nb":       2,
		"a\n~~~\nx y\n```\nz\n~~~\nb":            2,
		"a\n````\n```\nx\n```\n````\nb c":        3,
		"never closed\n```\nall of this is code": 2,
		"[site](https://x.y) link":               2,
		"1. We need [this](https://x.y)\n2. ":    3,
		"> 3) quoted\n   10. nested one":         3,
		"2 apples, version 1.5\n2026. A year":    6,
	} {
		if got := Count(text); got != want {
			t.Errorf("Count(%q) = %d, want %d", text, got, want)
		}
	}
}
