//go:build !production

package main

import "os"

// Dev builds keep their own data and run alongside the installed app.
const (
	appName    = "Questline Dev"
	instanceID = "com.questline.app.dev"
	production = false
)

func dataFolderOverride() string { return os.Getenv("QUESTLINE_HOME") }

// browserArgs lets end-to-end tests attach to the webview of a dev build.
func browserArgs() []string {
	if port := os.Getenv("QUESTLINE_DEBUG_PORT"); port != "" {
		return []string{"--remote-debugging-port=" + port}
	}
	return nil
}
