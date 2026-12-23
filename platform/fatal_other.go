//go:build !windows

package platform

import (
	"fmt"
	"os"
)

func ShowFatal(title, message string) { fmt.Fprintf(os.Stderr, "%s: %s\n", title, message) }
