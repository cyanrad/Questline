//go:build production

package main

const (
	appName    = "Questline"
	instanceID = "com.questline.app"
	production = true
)

func dataFolderOverride() string { return "" }

func browserArgs() []string { return nil }
