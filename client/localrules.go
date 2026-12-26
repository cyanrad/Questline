package client

import "context"

// LocalRules is what the screen can ask of the computer it runs on, to set up the restrictors there. It is device
// setup only: neither a server nor the robot can turn it on. How it is done is up to the desktop app.
type LocalRules struct{ device Device }

// Device sets up the restrictors of one computer.
type Device interface {
	Status(ctx context.Context) string
	Enable(ctx context.Context) error
	Extension() error
}

func NewLocalRules(d Device) *LocalRules { return &LocalRules{d} }

// Status says how far this computer is set up.
func (l *LocalRules) Status(ctx context.Context) string { return l.device.Status(ctx) }

// Enable starts the helper now and with every login.
func (l *LocalRules) Enable(ctx context.Context) error { return l.device.Enable(ctx) }

// Extension opens the folder that the browsers load.
func (l *LocalRules) Extension() error { return l.device.Extension() }
