package activity

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

var dubai = time.FixedZone("", 4*3600)

// midnight is when the day of these tests begins for the user.
var midnight = time.Date(2026, 12, 29, 0, 0, 0, 0, dubai)

func unix(hour, minute, second int) int64 {
	return midnight.Add(time.Duration(hour*3600+minute*60+second) * time.Second).Unix()
}

// warehouse answers queries with rows, by a table that they read. What isn't there is empty.
func warehouse(t *testing.T, tables map[string]string) (*Warehouse, func() []string) {
	var mu sync.Mutex
	var asked []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Method string
			Params struct {
				Name      string
				Arguments struct{ SQL string }
			}
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Method != "tools/call" {
			t.Errorf("asked %+v, %v", req, err)
		}
		mu.Lock()
		asked = append(asked, req.Params.Name+" "+req.Params.Arguments.SQL)
		mu.Unlock()
		said := `{"rows":[],"truncated":false}`
		for table, rows := range tables {
			if strings.Contains(req.Params.Arguments.SQL, table) {
				said = rows
			}
		}
		json.NewEncoder(w).Encode(object{"result": object{"content": []object{{"type": "text", "text": said}}}})
	}))
	t.Cleanup(server.Close)
	return Open(server.URL, ""), func() []string { return asked }
}

func rows(list ...string) string {
	return `{"rows":[` + strings.Join(list, ",") + `],"truncated":false}`
}

func row(at, seconds int64, what, detail string) string {
	return fmt.Sprintf("[%d,%d,%q,%q]", at, seconds, what, detail)
}

func TestDay(t *testing.T) {
	w, asked := warehouse(t, map[string]string{
		"fact_focus_timeline": rows(
			row(unix(9, 58, 0), 240, "ardia", "Exterior \u200bwood\n stain - Ardia"), // Over two steps, and begun before what is asked for.
			row(unix(10, 2, 0), 10, "slack", "Slack"),
			row(unix(10, 2, 10), 20, "steel", "Steel"),
			row(unix(10, 2, 30), 140, "chrome", "Payment - Google Chrome"),
			row(unix(10, 20, 0), 5, "slack", "Abbas (DM) - Slack"),
			row(unix(10, 25, 0), 300, "lock_app", "Windows Default Lock Screen")),
		"fact_phone_app_sessions": rows(row(unix(10, 26, 0), 200, "Instagram on the phone", "Instagram"), fmt.Sprintf("[%d,30,null,null]", unix(10, 15, 0))),
		"fact_agent_requests": rows(
			row(unix(10, 21, 0), 0, "Questline", "Disabled: #Computer. Never bypass. ship it"),
			row(unix(10, 21, 5), 0, "Game", "[Image: original 1x1]"),
			row(unix(10, 21, 9), 0, "agent", "<calendar> It is Tue")),
		"fact_typed": rows(
			row(unix(10, 22, 0), 0, "steel", "make the main\tmenu 3D"),
			row(unix(10, 23, 0), 0, "steel", "continue")),
		"fact_calendar_events": rows(row(unix(10, 0, 0), 3000, "invited to", "Sprint planning")),
		"fact_watch_workouts":  rows(row(unix(10, 5, 0), 600, "workout", "strength_training")),
		"fact_watch_sleep":     "Binder Error: no such column",
	})
	got, err := w.Day(t.Context(), midnight, 600, 630)
	if err != nil {
		t.Fatal(err)
	}
	want := `Every five minutes, with how long each thing was in front of them. The last record is from 10:30.
  10:00 chrome 2m ("Payment"); ardia 2m ("Exterior wood stain"); steel 20s
  10:15 something 30s
  10:20 slack 5s ("Abbas (DM)"); asked an AI in "Questline" "ship it"; had an AI work on "Game"; typed to an AI "make the main menu 3D"
  10:25 locked computer 5m; Instagram on the phone 3m
Besides:
  10:00-10:30 invited to "Sprint planning"
  10:05-10:15 workout "strength training"
The sleep couldn't be read: Binder Error: no such column
`
	if got != want {
		t.Errorf("got\n%s", got)
	}
	if all := strings.Join(asked(), "\n"); len(asked()) != len(sources) || strings.Contains(all, "$") || !strings.Contains(all, fmt.Sprint(unix(10, 0, 0))) || !strings.Contains(all, "- 14400 AS began") {
		t.Error(all)
	}

	w, _ = warehouse(t, nil)
	if got, err := w.Day(t.Context(), midnight, 0, 1440); err != nil || !strings.Contains(got, "Nothing was recorded") {
		t.Error(got, err)
	}
	// Without the computer and the phone there is nothing to go by, however much else there is.
	w, _ = warehouse(t, map[string]string{"fact_focus_timeline": "Catalog Error: gone", "fact_phone_app_sessions": "[[1]]"})
	if _, err := w.Day(t.Context(), midnight, 0, 1440); err == nil || !strings.Contains(err.Error(), "Catalog Error") {
		t.Error(err)
	}
}

func TestTrouble(t *testing.T) {
	for name, c := range map[string]struct {
		status     int
		body, want string
	}{
		"login":   {403, "", "asks for a login"},
		"moved":   {302, "", "leads somewhere else"},
		"down":    {502, "", "502"},
		"page":    {200, "<html>", "read their records"},
		"refused": {200, `{"error":{"message":"Invalid request"}}`, "Invalid request"},
		"failed":  {200, `{"result":{"isError":true,"content":[{"text":"no such table"}]}}`, "no such table"},
	} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if c.status == 302 {
				w.Header().Set("Location", "/login")
			}
			w.WriteHeader(c.status)
			fmt.Fprint(w, c.body)
		}))
		if _, err := Open(server.URL, "").Query(t.Context(), "SELECT 1"); err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: %v", name, err)
		}
		server.Close()
	}
}

func TestLongAnswersAreCut(t *testing.T) {
	w, asked := warehouse(t, map[string]string{"SELECT": strings.Repeat("é", maxTold)})
	said, err := w.Query(t.Context(), "SELECT 1")
	if err != nil || len(said) > maxTold+100 || !strings.Contains(said, "There is more") || asked()[0] != "query SELECT 1" {
		t.Error(len(said), err, asked())
	}
}
