package restrictors

import (
	_ "embed"
	"strings"
)

// funTimes has too many sites to name, so they are kept as digests in fun.txt. A resolver knows the rest.
var funTimes = Restrictor{Reward: "fun-times", Digests: read(funList), Sorted: true, Android: []string{"local.captions"}}

//go:embed fun.txt
var funList string

func read(list string) map[string]bool {
	all := map[string]bool{}
	for line := range strings.FieldsSeq(list) {
		all[line] = true
	}
	return all
}
