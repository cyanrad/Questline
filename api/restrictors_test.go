package api

import (
	"encoding/json"
	"fmt"
	"testing"

	"questline/client"
	"questline/core/projects"
	"questline/core/rewards"
	"questline/core/tasks"
)

type testVault struct{}

func (testVault) Token(string) string           { return "" }
func (testVault) SetToken(string, string) error { return nil }

// Two independent clients, a real server, and a tool call just as the robot sends it.
func TestSharedRestrictor(t *testing.T) {
	f := setup(t, &Access{})
	ctx := t.Context()
	device := func() *client.Guard {
		c := client.New(&client.Config{Servers: []string{f.server.URL}}, testVault{}, nil, func(string, any) {})
		return client.NewGuard(c, t.TempDir())
	}
	pc, phone := device(), device()
	minutes := 1
	reward, err := f.core.Rewards.Create(ctx, rewards.Input{Title: "YouTube", Icon: "gamepad", Price: 1, Currency: rewards.Coin, Minutes: &minutes}, false)
	if err != nil {
		t.Fatal(err)
	}
	project, err := f.core.Projects.Create(ctx, projects.Input{Title: "Study", Vertical: projects.Tech, Importance: 1, Status: projects.Indefinite})
	if err != nil {
		t.Fatal(err)
	}
	duration := 60
	if _, err = f.core.Tasks.Create(ctx, tasks.Input{ProjectID: project.ID, Title: "Read", Status: tasks.Done, Importance: 3, Impedance: 3, ActualMinutes: &duration}); err != nil {
		t.Fatal(err)
	}
	var ids []int64
	tools := f.core.Ideas.Tools("restrictor", func(made []int64) { ids = made })
	run := func(name, body string) {
		t.Helper()
		for _, tool := range tools {
			if tool.Name == name {
				if out := tool.Call(ctx, json.RawMessage(body)); out.Failed {
					t.Fatal(out.Text)
				}
				return
			}
		}
		t.Fatal("missing tool", name)
	}
	run("read_skill", `{"name":"restrictor"}`)
	run("suggest_restrictor", fmt.Sprintf(`{"name":"YouTube","windows":[],"sites":["youtube.com"],"android":["com.google.android.youtube"],"rewardId":%d,"replaces":0}`, reward.ID))
	if p := pc.Sync(ctx, nil); !p.Online || len(p.Rules) != 0 {
		t.Fatalf("unapproved policy %+v", p)
	}
	call := func(method, args string) {
		t.Helper()
		if code, body := f.call(fmt.Sprintf(`{"method":%q,"args":[%s]}`, method, args)); code != 200 {
			t.Fatalf("%s: %d %s", method, code, body)
		}
	}
	call("Ideas.Approve", fmt.Sprint(ids[0]))
	for _, g := range []*client.Guard{pc, phone} {
		p := g.Sync(ctx, nil)
		if !p.Online || len(p.Rules) != 1 || p.Rules[0].LeftMS != 0 || p.Rules[0].RewardID != reward.ID {
			t.Fatalf("expected lock %+v", p)
		}
	}
	call("Rewards.Buy", fmt.Sprint(reward.ID))
	for _, g := range []*client.Guard{pc, phone} {
		p := g.Sync(ctx, nil)
		if !p.Online || p.Rules[0].LeftMS != 60000 {
			t.Fatalf("expected a shared minute %+v", p)
		}
	}
	call("Rewards.Emergency", "")
	a, b := pc.Sync(ctx, []int64{1}), phone.Sync(ctx, []int64{1})
	if !a.Online || !b.Online || a.EmergencyUntil != b.EmergencyUntil || a.EmergencyUntil <= a.Now || b.Rules[0].LeftMS != 60000 {
		t.Fatalf("emergency %+v %+v", a, b)
	}
}
