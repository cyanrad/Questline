package restrictors

import "regexp"

// youtube is the site, its players on other pages, and the apps that show it. YouTube Music is an app of its own,
// and stays open.
var youtube = Restrictor{
	Reward:  "youtube",
	Sites:   []string{"youtube.com", "youtu.be", "youtube-nocookie.com"},
	Streams: []string{"googlevideo.com"},
	Android: []string{
		"com.google.android.youtube", "app.revanced.android.youtube", "app.rvx.android.youtube",
		"org.schabi.newpipe", "org.polymorphicshade.tubular", "com.github.libretube",
	},
	Windows: []string{"freetube.exe"},
	Title:   regexp.MustCompile(`(?:^|\) | - )YouTube$`),
}
