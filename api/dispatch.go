package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"strings"
)

// prefix is what the generated TypeScript puts before the name of every type in this package.
const prefix = "questline/api."

var (
	contextType = reflect.TypeFor[context.Context]()
	errorType   = reflect.TypeFor[error]()

	errNoMethod = errors.New("the server doesn't know this. It may be older or newer than the app")
)

// quiet are the calls that change nothing anybody else would want to know about. What happens in a conversation
// with the robot or the planner's agent has events of its own.
var quiet = map[string]bool{
	"Planner.View": true, "Planner.Sessions": true,
	"PlanAgent.Latest": true, "PlanAgent.Open": true, "PlanAgent.Delete": true, "PlanAgent.Say": true, "PlanAgent.Stop": true,
	"PlanAgent.Choice": true, "PlanAgent.Choose": true, "PlanAgent.Plans": true, "PlanAgent.Preview": true,
	"PlanAgent.Approve": true, "PlanAgent.Discard": true,
	"Rewards.Access": true,
	"Tasks.List":     true, "Tasks.Preview": true, "Tasks.Gains": true,
	"Projects.List": true, "Projects.Preview": true,
	"Tags.List": true, "Tags.Detail": true,
	"Rewards.List": true, "Rewards.Purchases": true, "Rewards.Similar": true,
	"Home.State": true, "Mastery.List": true, "Chests.State": true,
	"Ideas.List": true, "Ideas.Painted": true, "Ideas.Tried": true,
	"Robot.Latest": true, "Robot.Open": true, "Robot.Delete": true, "Robot.Say": true, "Robot.Stop": true, "Robot.Attach": true,
	"Robot.Providers": true, "Robot.Choice": true, "Robot.Choose": true, "Robot.SaveKey": true,
	"Player.Balances": true, "Computer.Slept": true, "Computer.Back": true,
	"Dungeon.State": true, "Dungeon.Save": true,
}

// methods finds everything that can be called, by names like "Tasks.List".
func methods(services ...any) map[string]reflect.Value {
	all := map[string]reflect.Value{}
	for _, s := range services {
		v := reflect.ValueOf(s)
		for i := range v.NumMethod() {
			all[v.Type().Elem().Name()+"."+v.Type().Method(i).Name] = v.Method(i)
		}
	}
	return all
}

// call runs a method with arguments in JSON. The error is what the user gets to read.
func (s *Server) call(ctx context.Context, name string, args []json.RawMessage) (result any, err error) {
	method, ok := s.methods[strings.TrimPrefix(name, prefix)]
	if !ok {
		return nil, errNoMethod
	}
	defer func() {
		if p := recover(); p != nil {
			s.log.Error("a call panicked", "method", name, "panic", p)
			result, err = nil, errors.New("something went wrong on the server")
		}
	}()
	t := method.Type()
	in := []reflect.Value{}
	for i := range t.NumIn() {
		if i == 0 && t.In(0) == contextType {
			in = append(in, reflect.ValueOf(ctx))
			continue
		}
		if len(args) == 0 {
			return nil, fmt.Errorf("%s needs more arguments", name)
		}
		v := reflect.New(t.In(i))
		if err := json.Unmarshal(args[0], v.Interface()); err != nil {
			return nil, fmt.Errorf("%s got something it can't read: %w", name, err)
		}
		in, args = append(in, v.Elem()), args[1:]
	}
	if len(args) > 0 {
		return nil, fmt.Errorf("%s got too many arguments", name)
	}
	for _, out := range method.Call(in) {
		if out.Type() == errorType {
			if !out.IsNil() {
				err = out.Interface().(error)
			}
			continue
		}
		result = out.Interface()
	}
	if err != nil {
		return nil, err
	}
	return result, nil
}
