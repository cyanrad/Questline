// Package offers makes a few things cheaper for a day or a week.
package offers

import (
	"context"
	"database/sql"
	"fmt"
	"math/rand/v2"
	"slices"
	"time"

	"questline/core/config"
	"questline/core/store"
)

// Thing is anything that can be on offer.
type Thing struct {
	Kind string `json:"kind"`
	Item string `json:"item"`
}

type Offer struct {
	Thing
	ID      int64 `json:"id"`
	Weekly  bool  `json:"weekly"`
	Percent int   `json:"percent"`
	EndsAt  int64 `json:"endsAt"`
	Taken   bool  `json:"taken"`
}

// Candidate is something that could be bought right now, at its full price in pearls.
type Candidate struct {
	Thing
	Price int64
}

type period struct {
	name    string
	starts  string
	ends    time.Time
	count   int
	percent int
}

// periods returns the day and the week that a moment is in, where the user is. Weeks start on Monday.
func periods(now time.Time) []period {
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	week := day.AddDate(0, 0, -(int(day.Weekday())+6)%7)
	return []period{
		{"day", day.Format(time.DateOnly), day.AddDate(0, 0, 1), config.DailyOffers, config.DailyPercent},
		{"week", week.Format(time.DateOnly), week.AddDate(0, 0, 7), config.WeeklyOffers, config.WeeklyPercent},
	}
}

// Current lists the offers of today and this week, today's first. Without any, or with offers switched off, it is empty.
func Current(ctx context.Context, q store.Querier, now time.Time) ([]Offer, error) {
	list := []Offer{}
	if !config.OffersOn {
		return list, nil
	}
	for _, p := range periods(now) {
		err := func() error {
			rows, err := q.QueryContext(ctx,
				`SELECT id, kind, item, percent, taken_at IS NOT NULL FROM offers WHERE period = ? AND starts = ? ORDER BY slot`, p.name, p.starts)
			if err != nil {
				return fmt.Errorf("read offers: %w", err)
			}
			defer rows.Close()
			for rows.Next() {
				o := Offer{Weekly: p.name == "week", EndsAt: p.ends.UnixMilli()}
				if err := rows.Scan(&o.ID, &o.Kind, &o.Item, &o.Percent, &o.Taken); err != nil {
					return err
				}
				list = append(list, o)
			}
			return rows.Err()
		}()
		if err != nil {
			return nil, err
		}
	}
	return list, nil
}

// Percent returns how much cheaper something is right now. The better of two offers counts.
func Percent(list []Offer, kind, item string) int {
	percent := 0
	for _, o := range list {
		if o.Kind == kind && o.Item == item && !o.Taken {
			percent = max(percent, o.Percent)
		}
	}
	return percent
}

// Take uses up the offer that something was bought with, if there was one.
func Take(ctx context.Context, tx *sql.Tx, kind, item string, now time.Time) error {
	list, err := Current(ctx, tx, now)
	if err != nil {
		return err
	}
	percent := Percent(list, kind, item)
	for _, o := range list {
		if percent > 0 && o.Kind == kind && o.Item == item && o.Percent == percent && !o.Taken {
			if _, err := tx.ExecContext(ctx, `UPDATE offers SET taken_at = ? WHERE id = ?`, now.UnixMilli(), o.ID); err != nil {
				return fmt.Errorf("take offer: %w", err)
			}
			break
		}
	}
	return nil
}

// Missing reports whether today or this week has no offers yet.
func Missing(list []Offer) bool {
	return !slices.ContainsFunc(list, func(o Offer) bool { return o.Weekly }) || !slices.ContainsFunc(list, func(o Offer) bool { return !o.Weekly })
}

// Rotate draws the offers of today and this week if that hasn't happened yet. They stay as they are until
// the time is up, whatever is bought in the meantime.
func Rotate(ctx context.Context, tx *sql.Tx, now time.Time, pool []Candidate, shuffle func(n int, swap func(i, j int))) error {
	if shuffle == nil {
		shuffle = rand.Shuffle
	}
	current, err := Current(ctx, tx, now)
	if err != nil {
		return err
	}
	pool = slices.DeleteFunc(slices.Clone(pool), func(c Candidate) bool {
		return slices.ContainsFunc(current, func(o Offer) bool { return o.Thing == c.Thing })
	})
	shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
	have := map[bool]bool{}
	for _, o := range current {
		have[o.Weekly] = true
	}
	// The week goes first, and gets the pricier things, since it has to be worth waiting for.
	for _, p := range slices.Backward(periods(now)) {
		weekly := p.name == "week"
		if have[weekly] {
			continue
		}
		if weekly {
			slices.SortStableFunc(pool, func(a, b Candidate) int { return bracket(b.Price) - bracket(a.Price) })
		} else {
			shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
		}
		n := min(p.count, len(pool))
		for slot, c := range pool[:n] {
			_, err := tx.ExecContext(ctx, `INSERT INTO offers (period, starts, slot, kind, item, percent) VALUES (?, ?, ?, ?, ?, ?)`,
				p.name, p.starts, slot, c.Kind, c.Item, p.percent)
			if err != nil {
				return fmt.Errorf("make offer: %w", err)
			}
		}
		pool = pool[n:]
	}
	return nil
}

// bracket sorts prices roughly, so that chance still decides between things that cost about the same.
func bracket(price int64) int {
	switch {
	case price >= 40:
		return 2
	case price >= 15:
		return 1
	}
	return 0
}
