//go:build !windows

package platform

import "time"

var started = time.Now()

// Uptime returns how long the app has been running. Sleep is only noticed by the app standing still.
func Uptime() (total, slept time.Duration) { return time.Since(started), 0 }
