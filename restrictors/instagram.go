package restrictors

import "regexp"

// instagram is the site and its apps.
var instagram = Restrictor{
	Reward:  "instagram",
	Sites:   []string{"instagram.com", "instagr.am", "ig.me"},
	Android: []string{"com.instagram.android", "com.instagram.lite"},
	Windows: []string{"instagram.exe"},
	Title:   regexp.MustCompile(`(?:^|\) |• | - )Instagram(?: photos and videos| • [^-]+)?$`),
}
