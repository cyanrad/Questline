//go:build !production

package main

import "os"

// Dev builds keep their own settings and run alongside the installed app.
const (
	appName    = "Questline Dev"
	instanceID = "com.questline.app.dev"
	production = false
)

func settingsFolderOverride() string { return os.Getenv("QUESTLINE_HOME") }

// openBrowser lets end-to-end tests see which page would be opened, instead of opening it on somebody's screen.
func openBrowser(open func(url string) error) func(url string) error {
	if file := os.Getenv("QUESTLINE_BROWSER_FILE"); file != "" {
		return func(url string) error { return os.WriteFile(file, []byte(url), 0o600) }
	}
	return open
}

// browserArgs lets end-to-end tests attach to the webview of a dev build.
func browserArgs() []string {
	if port := os.Getenv("QUESTLINE_DEBUG_PORT"); port != "" {
		return []string{"--remote-debugging-port=" + port}
	}
	return nil
}
