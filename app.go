package main

import (
	"embed"

	"questline/client"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:frontend/dist
var assets embed.FS

func init() { application.RegisterEvent[client.State](client.Event) }
