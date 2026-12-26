package client

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestGuardSyncAndRestart(t *testing.T) {
	now := time.Now().UnixMilli()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var call struct {
			Method string
			Args   [][]int64
		}
		if err := json.NewDecoder(r.Body).Decode(&call); err != nil || call.Method != "Rewards.Access" || len(call.Args) != 1 || len(call.Args[0]) != 1 || call.Args[0][0] != 4 || r.Header.Get(markHeader) != "1" {
			t.Errorf("unexpected report %+v %v", call, err)
		}
		p := Policy{Now: now, EmergencyUntil: now + 600000, Rules: []Rule{{ID: 1}, {ID: 4, RewardID: 3, Sites: []string{"example.com"}, LeftMS: 20000}}}
		_ = json.NewEncoder(w).Encode(map[string]Policy{"result": p})
	}))
	defer server.Close()
	folder := t.TempDir()
	c := New(&Config{Servers: []string{server.URL}}, &tokens{}, nil, func(string, any) {})
	g := NewGuard(c, folder)
	p := g.Sync(t.Context(), []int64{4})
	if !p.Online || len(p.Rules) != 1 || p.Rules[0].LeftMS != 20000 {
		t.Fatalf("first sync %+v", p)
	}
	if p = g.offline(g.seen.Add(6 * time.Second)); p.Online || p.Rules[0].LeftMS != 0 || p.EmergencyUntil <= p.Now {
		t.Fatalf("offline %+v", p)
	}
	server.Close()
	p = NewGuard(c, folder).Sync(t.Context(), nil)
	if len(p.Rules) != 1 || p.Rules[0].LeftMS != 0 || p.EmergencyUntil != now+600000 {
		t.Fatalf("restart %+v", p)
	}
}
