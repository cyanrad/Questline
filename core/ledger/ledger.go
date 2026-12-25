// Package ledger grants and reverses awards. Every balance and level is derived from its entries.
package ledger

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"reflect"
	"slices"

	"questline/core/config"
	"questline/core/event"
	"questline/core/store"
	"questline/core/words"
)

const (
	sourceTask    = "task"
	sourceProject = "project"
	sourceLevel   = "level"
)

// Source says what a payment was for.
type Source string

const (
	ForPurchase Source = "purchase"
	ForUnlock   Source = "unlock"
	ForPursuit  Source = "pursuit"
	ForSkill    Source = "skill"
	ForChest    Source = "chest"
	ForMastery  Source = "mastery"
)

type Balances struct {
	Coins  int64 `json:"coins"`
	Gems   int64 `json:"gems"`
	Pearls int64 `json:"pearls"`
}

func ReadBalances(ctx context.Context, q store.Querier) (Balances, error) {
	var b Balances
	err := q.QueryRowContext(ctx, `
		SELECT coalesce(sum(amount) FILTER (WHERE currency = 'coin'), 0),
		       coalesce(sum(amount) FILTER (WHERE currency = 'gem'), 0),
		       coalesce(sum(amount) FILTER (WHERE currency = 'pearl'), 0)
		FROM ledger WHERE currency <> 'xp'`).Scan(&b.Coins, &b.Gems, &b.Pearls)
	if err != nil {
		return b, fmt.Errorf("read balances: %w", err)
	}
	return b, nil
}

// TagXP returns a tag's lifetime XP in thousandths.
func TagXP(ctx context.Context, q store.Querier, tagID int64) (int64, error) {
	var xp int64
	err := q.QueryRowContext(ctx,
		`SELECT coalesce(sum(amount), 0) FROM ledger WHERE currency = 'xp' AND tag_id = ?`, tagID).Scan(&xp)
	return xp, err
}

// Apply runs a change in a transaction, then announces the balances and any award it earned.
func Apply(ctx context.Context, db *store.Store, emit event.Emitter, change func(*sql.Tx) (*event.Award, error)) error {
	var award *event.Award
	var balances Balances
	err := db.Tx(ctx, func(tx *sql.Tx) (err error) {
		if award, err = change(tx); err != nil {
			return err
		}
		balances, err = ReadBalances(ctx, tx)
		return err
	})
	if err != nil {
		return err
	}
	// The award goes first so the UI can hold the old balance until its animation lands.
	if award != nil && (award.Coins != 0 || award.Gems != 0) {
		emit(event.Awarded, *award)
	}
	emit(event.Balances, balances)
	return nil
}

// taskBasis is everything a task's award was calculated from.
type taskBasis struct {
	Importance int `json:"importance"`
	Impedance  int `json:"impedance"`
	Minutes    int `json:"minutes"`
	Bonus      int `json:"bonus,omitempty"`
	// Older awards omit XPBonus until startup applies the description bonus.
	XPBonus  int              `json:"xpBonus,omitempty"`
	Lineages []config.Lineage `json:"lineages,omitempty"`
}

// entry is one ledger line waiting to be written.
type entry struct {
	currency string
	tagID    *int64
	amount   int64
}

// SyncTask makes the ledger agree with a task's current state. It is safe to call after any change:
// a Done task ends up with exactly one award, and any other task, or a deleted one, with none.
//
// The returned award is non-nil only when a task newly earned one, not when an existing one was corrected.
func SyncTask(ctx context.Context, tx *sql.Tx, taskID, now int64) (*event.Award, error) {
	var done bool
	var description string
	var actual sql.NullInt64
	var want taskBasis
	err := tx.QueryRowContext(ctx,
		`SELECT status = 'done' AND deleted_at IS NULL, importance, impedance, actual_minutes, description FROM tasks WHERE id = ?`, taskID,
	).Scan(&done, &want.Importance, &want.Impedance, &actual, &description)
	if err != nil {
		return nil, fmt.Errorf("read task %d: %w", taskID, err)
	}
	want.Minutes = int(actual.Int64)
	want.Bonus = config.LengthBonus(words.Count(description))

	var held taskBasis
	awardID, err := activeAward(ctx, tx, sourceTask, taskID, &held)
	if err != nil {
		return nil, err
	}

	if done {
		if want.Lineages, err = taskLineages(ctx, tx, taskID, held.Lineages); err != nil {
			return nil, err
		}
		want.XPBonus = config.XPBonus(want.Bonus)
		if awardID != 0 && reflect.DeepEqual(want, held) {
			return nil, nil
		}
	} else if awardID == 0 {
		return nil, nil
	}

	var touched []int64
	if awardID != 0 {
		if err := reverse(ctx, tx, awardID, now); err != nil {
			return nil, err
		}
		touched = append(touched, tagsIn(held.Lineages)...)
	}

	coins := config.Coins(want.Importance, want.Impedance, want.Minutes, want.Bonus)
	if done {
		entries := []entry{{currency: "coin", amount: coins}}
		for _, s := range config.SplitXP(want.Minutes, want.XPBonus, want.Lineages) {
			entries = append(entries, entry{currency: "xp", tagID: &s.TagID, amount: s.XP})
		}
		if err := grant(ctx, tx, sourceTask, taskID, 0, want, entries, now); err != nil {
			return nil, err
		}
		touched = append(touched, tagsIn(want.Lineages)...)
	}

	// Levels settle once, after both halves of a correction, so an unchanged level is left alone.
	slices.Sort(touched)
	levelUps := []event.LevelUp{}
	for _, tagID := range slices.Compact(touched) {
		ups, err := settleLevels(ctx, tx, tagID, now)
		if err != nil {
			return nil, err
		}
		levelUps = append(levelUps, ups...)
	}

	if !done || awardID != 0 {
		return nil, nil
	}
	return &event.Award{
		Coins:      coins,
		LevelUps:   levelUps,
		Tier:       config.CoinTier(coins),
		Importance: want.Importance,
		Impedance:  want.Impedance,
		Boss:       config.BossFor(want.Importance, want.Impedance, want.Minutes),
	}, nil
}

func tagsIn(lineages []config.Lineage) []int64 {
	var ids []int64
	for _, line := range lineages {
		ids = append(ids, line...)
	}
	return ids
}

// projectBasis is everything a project's award was calculated from.
type projectBasis struct {
	Importance int `json:"importance"`
	Scale      int `json:"scale"`
	// Tickets is the sum of their weights. For projects paid before there were any, it is how many there were.
	Tickets int `json:"tickets"`
	Bonus   int `json:"bonus,omitempty"`
}

// SyncProject makes the ledger agree with a project's current state, like SyncTask.
//
// What the tickets count for is fixed when the project is marked Done. Tasks added, reopened or deleted later
// stand on their own, so correcting a Done project never picks up extra gems.
func SyncProject(ctx context.Context, tx *sql.Tx, projectID, now int64) (*event.Award, error) {
	var done bool
	var description string
	var scale sql.NullInt64
	var want projectBasis
	err := tx.QueryRowContext(ctx,
		`SELECT status = 'done' AND deleted_at IS NULL, importance, scale, description FROM projects WHERE id = ?`, projectID,
	).Scan(&done, &want.Importance, &scale, &description)
	if err != nil {
		return nil, fmt.Errorf("read project %d: %w", projectID, err)
	}
	want.Scale = int(scale.Int64)
	want.Bonus = config.LengthBonus(words.Count(description))

	var held projectBasis
	awardID, err := activeAward(ctx, tx, sourceProject, projectID, &held)
	if err != nil {
		return nil, err
	}
	if awardID != 0 {
		want.Tickets = held.Tickets
		if done && want == held {
			return nil, nil
		}
		if err := reverse(ctx, tx, awardID, now); err != nil {
			return nil, err
		}
	} else {
		weights, err := TicketWeights(ctx, tx)
		if err != nil {
			return nil, err
		}
		want.Tickets = weights[projectID]
	}
	if !done {
		return nil, nil
	}

	gems := config.Gems(want.Importance, want.Scale, want.Tickets, want.Bonus)
	if err := grant(ctx, tx, sourceProject, projectID, 0, want, []entry{{currency: "gem", amount: gems}}, now); err != nil {
		return nil, err
	}
	if awardID != 0 {
		return nil, nil
	}
	return &event.Award{Gems: gems, Tier: config.GemTier(gems), Importance: want.Importance, Impedance: config.MinRating}, nil
}

// TicketWeights adds up what the finished tasks of each project count for if it were paid now.
func TicketWeights(ctx context.Context, q store.Querier) (map[int64]int, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT t.project_id, a.basis FROM tasks t
		JOIN awards a ON a.source_type = 'task' AND a.source_id = t.id AND a.reversed_at IS NULL
		WHERE t.status = 'done' AND t.deleted_at IS NULL`)
	if err != nil {
		return nil, fmt.Errorf("read tickets: %w", err)
	}
	defer rows.Close()
	weights := map[int64]int{}
	for rows.Next() {
		var projectID int64
		var raw string
		if err := rows.Scan(&projectID, &raw); err != nil {
			return nil, err
		}
		var t taskBasis
		if err := json.Unmarshal([]byte(raw), &t); err != nil {
			return nil, fmt.Errorf("read award basis: %w", err)
		}
		weights[projectID] += config.TicketWeight(
			config.Coins(t.Importance, t.Impedance, t.Minutes, t.Bonus), config.BossFor(t.Importance, t.Impedance, t.Minutes))
	}
	return weights, rows.Err()
}

// PaidTickets returns the ticket weight a project was or would be paid for.
func PaidTickets(ctx context.Context, q store.Querier, projectID int64) (int, error) {
	var held projectBasis
	id, err := activeAward(ctx, q, sourceProject, projectID, &held)
	if err != nil {
		return 0, err
	}
	if id != 0 {
		return held.Tickets, nil
	}
	weights, err := TicketWeights(ctx, q)
	return weights[projectID], err
}

// activeAward finds the award a source currently holds and reads its basis. The ID is 0 if there is none.
func activeAward(ctx context.Context, q store.Querier, source string, sourceID int64, basis any) (int64, error) {
	var id int64
	var raw string
	err := q.QueryRowContext(ctx, `
		SELECT id, basis FROM awards
		WHERE source_type = ? AND source_id = ? AND source_part = 0 AND reversed_at IS NULL`,
		source, sourceID).Scan(&id, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("read award: %w", err)
	}
	if err := json.Unmarshal([]byte(raw), basis); err != nil {
		return 0, fmt.Errorf("read award basis: %w", err)
	}
	return id, nil
}

// taskLineages returns each tag on a task with its parent and grandparent. Lineages already used
// by the held award are kept as they were, because re-parenting must only affect future XP.
func taskLineages(ctx context.Context, tx *sql.Tx, taskID int64, held []config.Lineage) ([]config.Lineage, error) {
	rows, err := tx.QueryContext(ctx, `
		SELECT t.id, p.id, p.parent_id
		FROM task_tags tt
		JOIN tags t ON t.id = tt.tag_id
		LEFT JOIN tags p ON p.id = t.parent_id
		WHERE tt.task_id = ? ORDER BY tt.position`, taskID)
	if err != nil {
		return nil, fmt.Errorf("read tags: %w", err)
	}
	defer rows.Close()

	var lineages []config.Lineage
	for rows.Next() {
		var tag int64
		var parent, grandparent sql.NullInt64
		if err := rows.Scan(&tag, &parent, &grandparent); err != nil {
			return nil, err
		}
		line := config.Lineage{tag}
		if parent.Valid {
			line = append(line, parent.Int64)
		}
		if grandparent.Valid {
			line = append(line, grandparent.Int64)
		}
		if i := slices.IndexFunc(held, func(l config.Lineage) bool { return l[0] == tag }); i >= 0 {
			line = held[i]
		}
		lineages = append(lineages, line)
	}
	return lineages, rows.Err()
}

// Old awards can predate either bonus. Use the saved description and actual time,
// keeping the original tag paths. SyncTask reverses and replaces each award atomically.
func applyMissingBonuses(ctx context.Context, tx *sql.Tx, now int64) error {
	rows, err := tx.QueryContext(ctx, `
		SELECT t.id, t.description FROM tasks t JOIN awards a ON a.source_id = t.id
		WHERE a.source_type = 'task' AND a.source_part = 0 AND a.reversed_at IS NULL
		  AND t.status = 'done' AND t.deleted_at IS NULL AND t.description <> ''
		  AND json_extract(a.basis, '$.xpBonus') IS NULL
		ORDER BY a.id`)
	if err != nil {
		return err
	}
	defer rows.Close()
	var ids []int64
	for rows.Next() {
		var id int64
		var description string
		if err := rows.Scan(&id, &description); err != nil {
			return err
		}
		if config.LengthBonus(words.Count(description)) > 0 {
			ids = append(ids, id)
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for _, id := range ids {
		if _, err := SyncTask(ctx, tx, id, now); err != nil {
			return fmt.Errorf("update task %d bonus: %w", id, err)
		}
	}
	return nil
}

// SettleSkills settles the levels of every skill. Skills do that whenever their XP changes, but a new version can
// also change how much XP a level takes.
func SettleSkills(ctx context.Context, db *store.Store, now int64) error {
	return db.Tx(ctx, func(tx *sql.Tx) error {
		if err := applyMissingBonuses(ctx, tx, now); err != nil {
			return err
		}
		skills, err := ReadSkills(ctx, tx)
		if err != nil {
			return err
		}
		for _, id := range slices.Sorted(maps.Keys(skills)) {
			if _, err := settleLevels(ctx, tx, id, now); err != nil {
				return err
			}
		}
		return nil
	})
}

// settleLevels grants or takes back level-up pearls until they match the tag's XP.
func settleLevels(ctx context.Context, tx *sql.Tx, tagID, now int64) ([]event.LevelUp, error) {
	xp, err := TagXP(ctx, tx, tagID)
	if err != nil {
		return nil, fmt.Errorf("read tag XP: %w", err)
	}
	level := config.LevelFor(xp).Level

	var name string
	if err := tx.QueryRowContext(ctx, `SELECT name FROM tags WHERE id = ?`, tagID).Scan(&name); err != nil {
		return nil, fmt.Errorf("read tag %d: %w", tagID, err)
	}
	held, err := heldLevels(ctx, tx, tagID)
	if err != nil {
		return nil, err
	}

	for n, awardID := range held {
		if n > level {
			if err := reverse(ctx, tx, awardID, now); err != nil {
				return nil, err
			}
		}
	}
	// A level that was lost and earned again deserves to be shown again.
	if _, err := tx.ExecContext(ctx, `UPDATE tags SET seen_level = ?1 WHERE id = ?2 AND seen_level > ?1`, level, tagID); err != nil {
		return nil, fmt.Errorf("update seen level: %w", err)
	}
	var ups []event.LevelUp
	for n := 1; n <= level; n++ {
		if _, ok := held[n]; ok {
			continue
		}
		pearls := config.PearlsForLevel(n)
		basis := map[string]int64{"xp": xp}
		if err := grant(ctx, tx, sourceLevel, tagID, n, basis, []entry{{currency: "pearl", amount: pearls}}, now); err != nil {
			return nil, err
		}
		ups = append(ups, event.LevelUp{TagID: tagID, Name: name, Level: n, Pearls: pearls})
	}
	return ups, nil
}

// heldLevels maps each level a tag currently holds to its award.
func heldLevels(ctx context.Context, tx *sql.Tx, tagID int64) (map[int]int64, error) {
	rows, err := tx.QueryContext(ctx, `
		SELECT source_part, id FROM awards
		WHERE source_type = ? AND source_id = ? AND reversed_at IS NULL`, sourceLevel, tagID)
	if err != nil {
		return nil, fmt.Errorf("read levels: %w", err)
	}
	defer rows.Close()
	held := map[int]int64{}
	for rows.Next() {
		var n int
		var id int64
		if err := rows.Scan(&n, &id); err != nil {
			return nil, err
		}
		held[n] = id
	}
	return held, rows.Err()
}

func grant(ctx context.Context, tx *sql.Tx, source string, id int64, part int, basis any, entries []entry, now int64) error {
	raw, err := json.Marshal(basis)
	if err != nil {
		return err
	}
	res, err := tx.ExecContext(ctx,
		`INSERT INTO awards (source_type, source_id, source_part, basis, granted_at) VALUES (?, ?, ?, ?, ?)`,
		source, id, part, string(raw), now)
	if err != nil {
		return fmt.Errorf("grant %s award: %w", source, err)
	}
	awardID, err := res.LastInsertId()
	if err != nil {
		return err
	}
	for _, e := range entries {
		if e.amount == 0 {
			continue
		}
		_, err := tx.ExecContext(ctx,
			`INSERT INTO ledger (award_id, currency, tag_id, amount, created_at) VALUES (?, ?, ?, ?, ?)`,
			awardID, e.currency, e.tagID, e.amount, now)
		if err != nil {
			return fmt.Errorf("record %s: %w", e.currency, err)
		}
	}
	return nil
}

// ErrPearls is what everything that costs pearls says when there are too few.
var ErrPearls = errors.New("you don't have enough pearls yet")

// ErrGems is the same for gems.
var ErrGems = errors.New("you don't have enough gems yet")

// SpendPearls is Spend with a readable refusal, for everything that costs pearls.
func SpendPearls(ctx context.Context, tx *sql.Tx, source Source, id int64, price, now int64) error {
	return SpendPearlsAndGems(ctx, tx, source, id, price, 0, now)
}

// SpendPearlsAndGems takes both at once, or neither.
func SpendPearlsAndGems(ctx context.Context, tx *sql.Tx, source Source, id int64, pearls, gems, now int64) error {
	b, err := ReadBalances(ctx, tx)
	switch {
	case err != nil:
		return err
	case b.Pearls < pearls:
		return ErrPearls
	case b.Gems < gems:
		return ErrGems
	}
	return grant(ctx, tx, string(source), id, 0, struct{}{}, []entry{{currency: "pearl", amount: -pearls}, {currency: "gem", amount: -gems}}, now)
}

// Spend takes the price of something bought. The database refuses to let it take a balance below zero.
func Spend(ctx context.Context, tx *sql.Tx, source Source, id int64, currency string, price, now int64) error {
	return grant(ctx, tx, string(source), id, 0, struct{}{}, []entry{{currency: currency, amount: -price}}, now)
}

func reverse(ctx context.Context, tx *sql.Tx, awardID, now int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE awards SET reversed_at = ? WHERE id = ?`, now, awardID); err != nil {
		return fmt.Errorf("reverse award: %w", err)
	}
	_, err := tx.ExecContext(ctx, `
		INSERT INTO ledger (award_id, currency, tag_id, amount, reverses_id, created_at)
		SELECT award_id, currency, tag_id, -amount, id, ? FROM ledger
		WHERE award_id = ? AND reverses_id IS NULL ORDER BY id`, now, awardID)
	if err != nil {
		return fmt.Errorf("record reversal: %w", err)
	}
	return nil
}
