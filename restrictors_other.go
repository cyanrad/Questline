//go:build !windows && !android

package main

import (
	"context"
	"errors"

	"questline/client"
)

var errWindows = errors.New("this needs Windows")

func runRestrictors() error { return errWindows }

func setUpRestrictors(string) error { return errWindows }

// computer is this one, for client.LocalRules.
type computer struct{}

func (computer) Status(context.Context) client.Helper { return client.Helper{State: client.HelperNone} }
func (computer) Enable(context.Context) error         { return errWindows }
