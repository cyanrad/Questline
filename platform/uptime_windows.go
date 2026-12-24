package platform

import (
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	kernel32       = windows.NewLazySystemDLL("kernel32.dll")
	tickCount      = kernel32.NewProc("GetTickCount64")
	unbiasedUptime = kernel32.NewProc("QueryUnbiasedInterruptTime")
)

// Uptime returns how long ago the computer was started, and how much of that it knows to have slept.
// Neither changes when the clock is set.
func Uptime() (total, slept time.Duration) {
	ms, _, _ := tickCount.Call()
	total = time.Duration(ms) * time.Millisecond
	var ticks uint64 // Of 100 nanoseconds.
	if ok, _, _ := unbiasedUptime.Call(uintptr(unsafe.Pointer(&ticks))); ok == 0 {
		return total, 0
	}
	return total, max(total-time.Duration(ticks)*100, 0)
}
