package client

import (
	"context"

	"questline/restrictors"
)

// LocalRules is what the screen can ask of the computer it runs on, to set up the restrictors there. It is device
// setup only: neither a server nor the robot can turn it on. How it is done is up to the desktop app.
type LocalRules struct{ device Device }

type HelperState string

const (
	// HelperNone means that this app can't have a helper, because it isn't a release or this isn't Windows.
	HelperNone    HelperState = "none"
	HelperOff     HelperState = "off"
	HelperOffline HelperState = "offline"
	HelperOn      HelperState = "on"
)

// Helper is how far this computer is set up.
type Helper struct {
	State HelperState `json:"state"`
	// Network is set if sites that are closed have no address on this computer, whatever program asks.
	Network bool `json:"network"`
}

// Device sets up the restrictors of one computer.
type Device interface {
	Status(ctx context.Context) Helper
	Enable(ctx context.Context) error
	Policy(ctx context.Context) (restrictors.Policy, error)
	Emergency(ctx context.Context) error
}

func NewLocalRules(d Device) *LocalRules { return &LocalRules{d} }

// Status says how far this computer is set up.
func (l *LocalRules) Status(ctx context.Context) Helper { return l.device.Status(ctx) }

// Enable installs the helper, which runs from then on. The system asks for an administrator first.
func (l *LocalRules) Enable(ctx context.Context) error { return l.device.Enable(ctx) }

// Policy is what this computer goes by, for when the server can't be asked.
func (l *LocalRules) Policy(ctx context.Context) (restrictors.Policy, error) {
	return l.device.Policy(ctx)
}

// Emergency opens everything on this computer for a while, without the server.
func (l *LocalRules) Emergency(ctx context.Context) error { return l.device.Emergency(ctx) }
