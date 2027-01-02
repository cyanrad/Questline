// Package restrictors has everything that only opens for time that was bought. There is one file for each of them,
// named after its reward in core/rewards/rewards.json. What a device does about them is in the folder device.
package restrictors

import (
	"regexp"
	"slices"
	"strings"
)

// Restrictor says what belongs to one reward. It only ever names things, and never says what to do with them.
type Restrictor struct {
	// Reward is the key of the reward whose time opens it.
	Reward string
	// Sites are domains. Everything below them belongs to them.
	Sites []string
	// Digests are sites too, in the form that digest gives them.
	Digests map[string]bool
	// Sorted is set if a resolver knows more of its sites. See sort.go.
	Sorted bool
	// Streams are where its pages play from. Others play from there too, so they only count where those can be left
	// out, which is on a phone.
	Streams []string
	// Android are the packages of apps.
	Android []string
	// Windows are the names of programs, in lower case.
	Windows []string
	// Window recognizes a program that shares its name with others.
	Window func(w Window) bool
	// Title recognizes one of its sites by the title of a page, where the address is out of sight.
	Title *regexp.Regexp
}

// Window is what is in front on a computer.
type Window struct {
	// Program is the name of its file, in lower case.
	Program string
	Title   string
	// Class is the kind of window that the program made.
	Class string
}

// All are in the order in which they are asked.
var All = []Restrictor{youtube, instagram, minecraft, funTimes}

// Restricts tells whether the time of a reward opens anything.
func Restricts(reward string) bool {
	return slices.ContainsFunc(All, func(r Restrictor) bool { return r.Reward == reward })
}

// Site returns the reward that a host needs, or nothing.
func Site(host string) string {
	host = Clean(host)
	for name := host; name != ""; _, name, _ = strings.Cut(name, ".") {
		for _, r := range All {
			if slices.Contains(r.Sites, name) || len(r.Digests) > 0 && r.Digests[digest(name)] {
				return r.Reward
			}
		}
	}
	return ""
}

// Stream returns the reward of a host that its pages play from, or nothing.
func Stream(host string) string {
	host = Clean(host)
	for _, r := range All {
		for _, s := range r.Streams {
			if host == s || strings.HasSuffix(host, "."+s) {
				return r.Reward
			}
		}
	}
	return ""
}

// Apart are the Android apps whose traffic says nothing about the use of a site. Those that are restricted count by
// being in front, and the rest only share a stream.
func Apart() []string {
	apps := []string{"com.google.android.apps.youtube.music", "com.google.android.apps.docs", "com.google.android.apps.photos"}
	for _, r := range All {
		apps = append(apps, r.Android...)
	}
	return apps
}

// App returns the reward that an Android app needs, or nothing.
func App(name string) string {
	for _, r := range All {
		if slices.Contains(r.Android, name) {
			return r.Reward
		}
	}
	return ""
}

// Program returns the reward that a window needs, or nothing.
func Program(w Window) string {
	for _, r := range All {
		if slices.Contains(r.Windows, w.Program) || r.Window != nil && r.Window(w) {
			return r.Reward
		}
	}
	return ""
}

// Page returns the reward that a page needs, going by its title. Browsers add things to it, in tabs and in windows.
func Page(title string) string {
	title = added.ReplaceAllString(title, "")
	for _, r := range All {
		if r.Title != nil && r.Title.MatchString(title) {
			return r.Reward
		}
	}
	return ""
}

var added = regexp.MustCompile(`( - (Audio playing|Audio muted|Video playing in picture-in-picture mode|Memory usage - .*))+$|` +
	`( and \d+ more pages?)?( - (Personal|Work|Profile \d+))? - (Google Chrome|Brave|Microsoft\x{200b}? ?Edge|Vivaldi|Opera|Chromium)$| [-—] Mozilla Firefox$`)

// Plays tells whether a tab plays something, going by its name.
func Plays(tab string) bool { return playing.MatchString(tab) }

var playing = regexp.MustCompile(` - (Audio playing|Audio muted|Video playing in picture-in-picture mode)( - |$)`)

// Names are the sites that can be named, of those that need one of these rewards.
func Names(rewards ...string) []string {
	names := []string{}
	for _, r := range All {
		if slices.Contains(rewards, r.Reward) {
			names = append(names, r.Sites...)
		}
	}
	return names
}

// Rewards are the keys of everything that is restricted.
func Rewards() []string {
	keys := []string{}
	for _, r := range All {
		keys = append(keys, r.Reward)
	}
	return keys
}

// Clean writes a host the way it is compared.
func Clean(host string) string {
	return strings.ToLower(strings.TrimSuffix(strings.TrimSpace(host), "."))
}
