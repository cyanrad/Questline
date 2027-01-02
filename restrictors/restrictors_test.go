package restrictors

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"
)

func TestSites(t *testing.T) {
	for host, want := range map[string]string{
		"youtube.com": "youtube", "WWW.YouTube.com.": "youtube", "m.youtube.com": "youtube", "youtu.be": "youtube", "www.youtube-nocookie.com": "youtube",
		"www.instagram.com": "instagram", "notyoutube.com": "", "youtube.com.example.org": "", "minecraft.net": "", "netflix.com": "", "": "", "com": "",
	} {
		if got := Site(host); got != want {
			t.Errorf("%q needs %q, want %q", host, got, want)
		}
	}
	// A digest works like a name, for everything below it too.
	funTimes.Digests[digest("somewhere.test")] = true
	t.Cleanup(func() { delete(funTimes.Digests, digest("somewhere.test")) })
	for host, want := range map[string]string{"somewhere.test": funTimes.Reward, "a.b.somewhere.test": funTimes.Reward, "elsewhere.test": ""} {
		if got := Site(host); got != want {
			t.Errorf("%q needs %q, want %q", host, got, want)
		}
	}
	if len(funTimes.Digests) < 500 {
		t.Errorf("the list has only %d entries", len(funTimes.Digests))
	}
}

func TestPrograms(t *testing.T) {
	for _, c := range []struct {
		w    Window
		want string
	}{
		{Window{"javaw.exe", "Minecraft 1.21.4 - Singleplayer", "GLFW30"}, "minecraft"},
		{Window{"javaw.exe", "All the Mods 10", "GLFW30"}, "minecraft"},
		{Window{"javaw.exe", "Minecraft 1.8.9", "LWJGL"}, "minecraft"},
		{Window{"minecraft.windows.exe", "Minecraft", ""}, "minecraft"},
		{Window{"minecraftlauncher.exe", "Minecraft Launcher", ""}, ""},
		{Window{"javaw.exe", "Some editor", "SunAwtFrame"}, ""},
		{Window{"code.exe", "Minecraft notes", ""}, ""},
		{Window{"freetube.exe", "", ""}, "youtube"},
	} {
		if got := Program(c.w); got != c.want {
			t.Errorf("%+v needs %q, want %q", c.w, got, c.want)
		}
	}
	for name, want := range map[string]string{"com.google.android.youtube": "youtube", "com.google.android.apps.youtube.music": "", "com.instagram.android": "instagram", "com.mojang.minecraftpe": "minecraft"} {
		if got := App(name); got != want {
			t.Errorf("%s needs %q, want %q", name, got, want)
		}
	}
}

func TestTitles(t *testing.T) {
	for title, want := range map[string]string{
		"YouTube - Google Chrome":                                        "youtube",
		"(3) A song - live - YouTube - Brave":                            "youtube",
		"A song - YouTube and 4 more pages - Personal - Microsoft​ Edge": "youtube",
		"A song - YouTube — Mozilla Firefox":                             "youtube",
		"youtube - Google Search - Google Chrome":                        "",
		"How YouTube works - Wikipedia - Brave":                          "",
		"Instagram - Brave":                                              "instagram",
		"(1) Instagram - Google Chrome":                                  "instagram",
		"Somebody (@some.body) • Instagram photos and videos - Brave":    "instagram",
		"Delete Instagram today - A blog - Google Chrome":                "",
		"notes about YouTube.txt - Notepad":                              "",
		"A song - YouTube - Audio playing - Memory usage - 120 MB":       "youtube",
		"YouTube - (2) A song - YouTube":                                 "youtube",
		"Instagram - Audio playing":                                      "instagram",
	} {
		if got := Page(title); got != want {
			t.Errorf("%q needs %q, want %q", title, got, want)
		}
	}
}

func TestPlays(t *testing.T) {
	for name, want := range map[string]bool{"A - Audio playing": true, "A - Audio playing - Memory usage - 19.1 MB": true, "A - Video playing in picture-in-picture mode": true, "A - Audio muted": true, "A": false, "Audio playing tips": false} {
		if Plays(name) != want {
			t.Errorf("%q plays: %v", name, !want)
		}
	}
}

func TestSorter(t *testing.T) {
	now := time.Now()
	var asked []string
	out := map[string]bool{sorting + " odd.org": true, sorting + " bad.org": true, plain + " bad.org": true}
	var broken error
	s := NewSorter()
	s.now = func() time.Time { return now }
	s.left = func(_ context.Context, resolver, host string) (bool, error) {
		asked = append(asked, host)
		return out[resolver+" "+host], broken
	}
	for host, want := range map[string]string{"odd.org": funTimes.Reward, "bad.org": "", "fine.org": "", "www.youtube.com": "youtube"} {
		if got := s.Site(t.Context(), host); got != want {
			t.Errorf("%s needs %q, want %q", host, got, want)
		}
	}
	// Nobody has to know what is only in this network, and nothing is asked twice.
	asked = nil
	for _, host := range []string{"odd.org", "192.168.1.4", "[::1]", "printer", "nas.local", "wails.localhost", "www.youtube.com"} {
		s.Site(t.Context(), host)
	}
	if len(asked) != 0 {
		t.Errorf("asked about %v", asked)
	}
	// Without an answer a host is free, and asked about again soon.
	broken = errors.New("offline")
	if got := s.Site(t.Context(), "odd.net"); got != "" {
		t.Errorf("without an answer it needs %q", got)
	}
	broken, out[sorting+" odd.net"] = nil, true
	now = now.Add(unsortedFor + time.Second)
	if got := s.Sites(t.Context(), []string{"odd.net", "fine.org"}); len(got) != 1 || got["odd.net"] != funTimes.Reward {
		t.Errorf("found %v", got)
	}
}

func TestNames(t *testing.T) {
	// What is kept as digests can't be named, and so it never shows up anywhere.
	if got := Names(Rewards()...); !slices.Equal(got, append(slices.Clone(youtube.Sites), instagram.Sites...)) {
		t.Errorf("names are %v", got)
	}
}
