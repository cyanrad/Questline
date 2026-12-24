//go:build production

package main

const (
	appName    = "Questline"
	instanceID = "com.questline.app"
	production = true
)

func settingsFolderOverride() string { return "" }

func openBrowser(open func(url string) error) func(url string) error { return open }

func browserArgs() []string { return nil }
