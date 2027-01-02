package api

import (
	"fmt"
	"slices"
	"testing"

	"questline/client"
	"questline/core/projects"
	"questline/core/rewards"
	"questline/core/tasks"
	"questline/restrictors"
)

type testVault struct{}

func (testVault) Token(string) string           { return "" }
func (testVault) SetToken(string, string) error { return nil }

// Two independent devices, and a real server with the real market.
func TestSharedTime(t *testing.T) {
	f := setup(t, &Access{})
	ctx := t.Context()
	device := func() *client.Client {
		return client.New(&client.Config{Servers: []string{f.server.URL}}, testVault{}, nil, func(string, any) {})
	}
	pc, phone := device(), device()
	left := func(c *client.Client, used ...restrictors.Span) (restrictors.Allowance, restrictors.Policy) {
		t.Helper()
		p, err := c.Meter(ctx, used)
		if err != nil || len(p.Allowances) != len(restrictors.All) {
			t.Fatalf("the device hears %+v (%v)", p, err)
		}
		return p.Allowances[slices.IndexFunc(p.Allowances, func(a restrictors.Allowance) bool { return a.Reward == "youtube" })], p
	}
	call := func(method, args string) {
		t.Helper()
		if code, body := f.call(fmt.Sprintf(`{"method":%q,"args":[%s]}`, method, args)); code != 200 {
			t.Fatalf("%s: %d %s", method, code, body)
		}
	}
	project, err := f.core.Projects.Create(ctx, projects.Input{Title: "Study", Vertical: projects.Tech, Importance: 1, Status: projects.Indefinite})
	if err != nil {
		t.Fatal(err)
	}
	duration := 240
	if _, err = f.core.Tasks.Create(ctx, tasks.Input{ProjectID: project.ID, Title: "Read", Status: tasks.Done, Importance: 3, Impedance: 3, ActualMinutes: &duration}); err != nil {
		t.Fatal(err)
	}
	locked, _ := left(pc)
	if locked.LeftMS != 0 {
		t.Fatalf("there is time before any was bought: %+v", locked)
	}
	call("Rewards.Buy", fmt.Sprint(locked.RewardID))
	a, p := left(pc)
	b, _ := left(phone)
	if a.LeftMS != 30*60_000 || b != a {
		t.Fatalf("the computer has %+v, and the phone %+v", a, b)
	}
	minute := restrictors.Span{Reward: "youtube", From: p.Now - 60_000, To: p.Now}
	a, _ = left(pc, minute)
	if b, _ = left(phone, minute); a.LeftMS != 29*60_000 || b != a {
		t.Fatalf("after a minute at once the computer has %+v, and the phone %+v", a, b)
	}
	call("Rewards.Emergency", "")
	_, p = left(pc)
	if _, q := left(phone); p.EmergencyUntil <= p.Now || q.EmergencyUntil != p.EmergencyUntil {
		t.Errorf("the emergency ends at %d and %d", p.EmergencyUntil, q.EmergencyUntil)
	}
	// Nobody makes or changes any of it.
	for _, method := range []string{"Rewards.Create", "Rewards.Update", "Rewards.Delete", "Rewards.Attach", "Rewards.RemoveRestrictor"} {
		if code, _ := f.call(fmt.Sprintf(`{"method":%q,"args":[]}`, method)); code == 200 {
			t.Errorf("%s is still there", method)
		}
	}
	market, err := f.core.Rewards.List(ctx)
	if catalog, _ := rewards.Catalog(); err != nil || len(market) != len(catalog) {
		t.Errorf("for sale are %+v (%v)", market, err)
	}
}
