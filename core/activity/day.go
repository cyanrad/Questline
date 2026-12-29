package activity

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
)

// record is something that the user did.
type record struct {
	at, seconds  int64
	what, detail string
}

// source is one kind of record. Its query gives when something began in seconds since 1970, how many seconds it
// took, what it was and more about it. Clock times in the warehouse aren't always those of the user, so they are
// only used where there is nothing else. It refuses every query with a word in it that could change something, even REPLACE.
type source struct {
	name  string
	query string
	// long is what takes its time and is told on its own, instead of in steps with everything else.
	long bool
}

// In the queries, $from and $to are the time that is asked for, and $zone is how far the user is ahead of UTC.
var sources = []source{
	{name: "computer", query: `SELECT epoch_s, duration_s, app_name, coalesce(window_title, '')
		FROM clean.fact_focus_timeline WHERE duration_s > 0 AND epoch_s < $to AND epoch_s + duration_s > $from ORDER BY 1`},
	{name: "phone", query: `SELECT epoch_s, CAST(round(duration_s) AS BIGINT), coalesce(label, package) || ' on the phone', coalesce(title, '')
		FROM clean.fact_phone_app_sessions WHERE duration_s >= 1 AND package NOT ILIKE '%launcher%' AND epoch_s < $to AND epoch_s + duration_s > $from ORDER BY 1`},
	{name: "prompts", query: `SELECT CAST(epoch(event_time_local) AS BIGINT) - $zone AS began, 0, coalesce(workspace, ''), coalesce(prompt_preview, '')
		FROM clean.fact_agent_requests WHERE NOT is_subagent AND began >= $from AND began < $to ORDER BY 1`},
	// Not every coding agent keeps its prompts, and its window rarely says more than its name. Whatever is typed
	// anywhere else stays private.
	{name: "typing", query: `SELECT epoch_s, 0, app_name, coalesce("text", '')
		FROM clean.fact_typed WHERE regexp_matches(app_name, '^(steel|t3_code|cursor|cardivore|claude|codex)') AND epoch_s >= $from AND epoch_s < $to ORDER BY 1`},
	{name: "meetings", long: true, query: `SELECT DISTINCT epoch_s, duration_min * 60, 'invited to', coalesce(summary, '')
		FROM clean.fact_calendar_events WHERE NOT is_all_day AND NOT is_cancelled AND coalesce(my_rsvp, '') <> 'declined'
		AND epoch_s < $to AND epoch_s + duration_min * 60 > $from ORDER BY 1`},
	{name: "calls", long: true, query: `SELECT epoch_s, call_duration_s, 'phone call', coalesce(contact_name, '')
		FROM clean.fact_phone_calls WHERE event_type = 'call' AND call_duration_s > 0 AND epoch_s < $to AND epoch_s + call_duration_s > $from ORDER BY 1`},
	{name: "workouts", long: true, query: `SELECT epoch_s, CAST(duration_s AS BIGINT), 'workout', coalesce(workout_type, '')
		FROM clean.fact_watch_workouts WHERE epoch_s < $to AND epoch_s + duration_s > $from ORDER BY 1`},
	{name: "sleep", long: true, query: `SELECT epoch_s, total_in_bed_s, 'in bed', ''
		FROM clean.fact_watch_sleep WHERE epoch_s < $to AND epoch_s + total_in_bed_s > $from ORDER BY 1`},
	// Whoever sits still for hours seems to walk a little all the time.
	{name: "trips", long: true, query: `SELECT epoch_s, CAST(duration_s AS BIGINT), 'on the way', mode
		FROM clean.fact_phone_trips WHERE mode <> 'walk' AND epoch_s < $to AND epoch_s + duration_s > $from ORDER BY 1`},
}

func (w *Warehouse) records(ctx context.Context, s source, from, to int64, zone int) (list []record, all bool, err error) {
	number := func(n int64) string { return strconv.FormatInt(n, 10) }
	sql := strings.NewReplacer("$from", number(from), "$to", number(to), "$zone", number(int64(zone))).Replace(s.query)
	said, err := w.call(ctx, "query", object{"sql": sql, "limit": maxRows})
	if err != nil {
		return nil, false, err
	}
	var table struct {
		Rows      [][]any `json:"rows"`
		Truncated bool    `json:"truncated"`
	}
	// What goes wrong in a query is told in plain words.
	if err := json.Unmarshal([]byte(said), &table); err != nil {
		return nil, false, errors.New(shorten(said, 300))
	}
	for _, row := range table.Rows {
		if len(row) != 4 {
			return nil, false, errors.New("their records look different than expected")
		}
		at, ok := row[0].(float64)
		seconds, ok2 := row[1].(float64)
		if !ok || !ok2 {
			return nil, false, errors.New("their records look different than expected")
		}
		// Now and then something has no name.
		what, _ := row[2].(string)
		detail, _ := row[3].(string)
		list = append(list, record{int64(at), int64(seconds), what, detail})
	}
	return list, !table.Truncated, nil
}

const (
	// step is how finely a day is told, in seconds. Blocks in the calendar go in the same steps.
	step = 5 * 60
	// What took less of a step isn't worth mentioning, unless there was nothing else.
	fleeting = 15
	maxApps  = 3
	maxNames = 2
	maxName  = 70
	// What they asked for says the most about their work, so there is more room for it.
	maxAsked = 200
)

// Day tells what the user did between two minutes of a day, for a model to read. The day is given by its midnight,
// in the zone of the user.
func (w *Warehouse) Day(ctx context.Context, midnight time.Time, from, to int) (string, error) {
	begin := midnight.Add(time.Duration(from) * time.Minute).Unix()
	end := midnight.Add(time.Duration(to) * time.Minute).Unix()
	_, zone := midnight.Zone()

	found := make([][]record, len(sources))
	complete := make([]bool, len(sources))
	failed := make([]error, len(sources))
	var asking sync.WaitGroup
	for i, s := range sources {
		asking.Go(func() { found[i], complete[i], failed[i] = w.records(ctx, s, begin, end, zone) })
	}
	asking.Wait()
	// Without these two there is nothing to go by. Anything else may be missing.
	if failed[0] != nil && failed[1] != nil {
		return "", failed[0]
	}

	clock := func(at int64) string { return time.Unix(at, 0).In(midnight.Location()).Format("15:04") }
	steps := map[int64]*moment{}
	latest := int64(0)
	var long, trouble []string
	for i, s := range sources {
		if failed[i] != nil {
			trouble = append(trouble, fmt.Sprintf("The %s couldn't be read: %v", s.name, failed[i]))
		} else if !complete[i] {
			trouble = append(trouble, fmt.Sprintf("There was more from the %s than fits. Read a shorter time to see it.", s.name))
		}
		for _, r := range found[i] {
			first, last := max(r.at, begin), min(r.at+r.seconds, end)
			if s.long {
				line := "  " + clock(first) + "-" + until(clock(last)) + " " + r.what
				if name := tidy(strings.ReplaceAll(r.detail, "_", " "), ""); name != "" {
					line += " " + strconv.Quote(name)
				}
				long = append(long, line)
				continue
			}
			latest = max(latest, last)
			if s.name == "prompts" || s.name == "typing" {
				say := prompt
				if s.name == "typing" {
					say = typed
				}
				if asked, ok := say(r); ok {
					at(steps, begin, first).asked = append(at(steps, begin, first).asked, asked)
				}
				continue
			}
			for first < last {
				next := min(begin+((first-begin)/step+1)*step, last)
				at(steps, begin, first).add(r, next-first)
				first = next
			}
		}
	}

	var b strings.Builder
	if len(steps) == 0 {
		b.WriteString("Nothing was recorded on their computers and phone.\n")
	} else {
		fmt.Fprintf(&b, "Every five minutes, with how long each thing was in front of them. The last record is from %s.\n", clock(latest))
		times := make([]int64, 0, len(steps))
		for t := range steps {
			times = append(times, t)
		}
		slices.Sort(times)
		for _, t := range times {
			if said := steps[t].String(); said != "" {
				b.WriteString("  " + clock(t) + " " + said + "\n")
			}
		}
	}
	if len(long) > 0 {
		slices.Sort(long)
		b.WriteString("Besides:\n" + strings.Join(long, "\n") + "\n")
	}
	for _, t := range trouble {
		b.WriteString(t + "\n")
	}
	return b.String(), nil
}

// until says midnight as the end of a day.
func until(clock string) string {
	if clock == "00:00" {
		return "24:00"
	}
	return clock
}

// moment is what went on during one step.
type moment struct {
	apps  map[string]map[string]int64
	asked []string
}

func at(steps map[int64]*moment, begin, t int64) *moment {
	t = begin + (t-begin)/step*step
	if steps[t] == nil {
		steps[t] = &moment{apps: map[string]map[string]int64{}}
	}
	return steps[t]
}

func (m *moment) add(r record, seconds int64) {
	app := r.what
	if app == "lock_app" {
		app, r.detail = "locked computer", ""
	}
	if app == "" {
		app = "something"
	}
	if m.apps[app] == nil {
		m.apps[app] = map[string]int64{}
	}
	m.apps[app][tidy(r.detail, strings.TrimSuffix(app, " on the phone"))] += seconds
}

// most sorts names by how long they took, the longest first.
func most(took map[string]int64) []string {
	names := make([]string, 0, len(took))
	for name := range took {
		names = append(names, name)
	}
	slices.SortFunc(names, func(a, b string) int { return cmp.Or(cmp.Compare(took[b], took[a]), cmp.Compare(a, b)) })
	return names
}

func (m *moment) String() string {
	took := map[string]int64{}
	for app, names := range m.apps {
		for _, seconds := range names {
			took[app] += seconds
		}
	}
	var said []string
	for i, app := range most(took) {
		if i == maxApps || i > 0 && took[app] < fleeting {
			break
		}
		line := app + " " + length(took[app])
		var names []string
		for _, name := range most(m.apps[app]) {
			if name != "" && len(names) < maxNames && (len(names) == 0 || m.apps[app][name] >= fleeting) {
				names = append(names, strconv.Quote(name))
			}
		}
		if len(names) > 0 {
			line += " (" + strings.Join(names, ", ") + ")"
		}
		said = append(said, line)
	}
	slices.Sort(m.asked)
	return strings.Join(append(said, slices.Compact(m.asked)...), "; ")
}

func length(seconds int64) string {
	if seconds < 60 {
		return fmt.Sprintf("%ds", seconds)
	}
	return fmt.Sprintf("%dm", (seconds+30)/60)
}

// browsers put their own name behind that of the page.
var browsers = []string{" - Google Chrome", " - Brave", " - Microsoft Edge"}

// tidy takes out of the title of a window what says nothing about it.
func tidy(title, app string) string {
	title = plain(title)
	for _, name := range browsers {
		title = strings.TrimSuffix(title, name)
	}
	if i := strings.LastIndex(title, " - "); i >= 0 && strings.EqualFold(title[i+3:], app) {
		title = title[:i]
	}
	if strings.EqualFold(title, app) {
		return ""
	}
	return shorten(title, maxName)
}

// plain puts a text on one line, without marks that nobody sees.
func plain(text string) string {
	return strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Cf, r) {
			return -1
		}
		return r
	}, text)), " ")
}

// What programs put into a prompt by themselves says nothing about what the user wanted.
const steelEnds = "Never bypass."

var automatic = []string{"<", "[", "This session is being continued", "Concurrent threads"}

// typed says what the user wrote to a coding agent, with every slip of the keyboard. Single words say nothing.
func typed(r record) (string, bool) {
	text := shorten(plain(r.detail), maxAsked)
	if len(strings.Fields(text)) < 3 {
		return "", false
	}
	return "typed to an AI " + strconv.Quote(text), true
}

// prompt says what the user asked a coding agent for. Questline's own agent doesn't count.
func prompt(r record) (string, bool) {
	text := r.detail
	if i := strings.LastIndex(text, steelEnds); i >= 0 {
		text = text[i+len(steelEnds):]
	}
	text = shorten(plain(text), maxAsked)
	if strings.HasPrefix(text, "<calendar>") {
		return "", false
	}
	if slices.ContainsFunc(automatic, func(start string) bool { return strings.HasPrefix(text, start) }) {
		text = ""
	}
	switch {
	case r.what == "" && text == "":
		return "", false
	case text == "":
		return "had an AI work on " + strconv.Quote(r.what), true
	case r.what == "":
		return "asked an AI " + strconv.Quote(text), true
	}
	return fmt.Sprintf("asked an AI in %q %q", r.what, text), true
}
