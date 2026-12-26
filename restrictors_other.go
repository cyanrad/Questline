//go:build !windows && !android

package main

import "errors"

func runRestrictors() error { return errors.New("desktop restrictors require Windows") }
