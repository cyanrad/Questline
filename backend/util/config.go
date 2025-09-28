package util

import (
	"flag"
	"path/filepath"

	"github.com/op/go-logging"
)

// global consts
// const (
// )

var (
	// API
	PORT int

	// FS
	MEDIA_PATH    string
	DATABASE_PATH string
	FRONTEND_PATH string

	// logging
	// debug - for development purposes and tracking where things are going and how they look
	// info - the default mode, has tracking of system components, usage, requests, ...
	// warn - things that are possible to happen like bad requests but nothing that would require the shut down of the system
	// err - errors that require investigation
	Log *logging.Logger
)

func InitConfig() {
	// === Flag Configs (Public Info) ===
	// Define command line flags with default values
	flag.IntVar(&PORT, "port", 8081, "Server port")
	flag.StringVar(&MEDIA_PATH, "media-path", "./files", "Base media directory path")

	// getting paths relative to media folder
	var relDBPath, relFrontendPath string
	flag.StringVar(&relDBPath, "database-path", "database.db", "SQLite database file path (relative to media-path)")
	flag.StringVar(&relFrontendPath, "frontend-path", "dist", "Frontend dist path (relative to media-path)")

	flag.Parse()

	// Convert relative paths to absolute paths based on MediaPath
	DATABASE_PATH = filepath.Join(MEDIA_PATH, relDBPath)
	FRONTEND_PATH = filepath.Join(MEDIA_PATH, relFrontendPath)

	// === Env Configs (Sensative Info) ===
	// Load .env file from MEDIA_PATH if it exists, ignore error if file doesn't exist
	// err := godotenv.Load(filepath.Join(MEDIA_PATH, ".env"))

	// === Initializing Logger ===
	logging.SetFormatter(logging.MustStringFormatter(
		`%{color}(%{level:.4s})%{shortfunc:20s} ▶ %{message}%{color:reset}`,
	))
	Log = logging.MustGetLogger("main")
}
