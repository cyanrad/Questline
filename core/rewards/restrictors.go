package rewards

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"regexp"
	"slices"
	"strings"
	"time"

	"questline/core/config"
	"questline/core/store"
)

// Targets are identifiers only. A suggestion never contains executable instructions.
type Targets struct {
	Sites   []string `json:"sites"`
	Windows []string `json:"windows"`
	Android []string `json:"android"`
}

type RestrictorInput struct {
	Name string `json:"name"`
	Targets
	RewardID int64 `json:"rewardId"`
}

type Restrictor struct {
	RestrictorInput
	ID          int64 `json:"id"`
	LockedUntil int64 `json:"lockedUntil"`
	LeftMS      int64 `json:"leftMs"`
}

type Policy struct {
	Rules          []Restrictor `json:"rules"`
	Now            int64        `json:"now"`
	EmergencyUntil int64        `json:"emergencyUntil"`
}

var (
	domain = regexp.MustCompile(`^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$`)
	exe    = regexp.MustCompile(`^[a-z0-9][a-z0-9._ -]{0,90}\.exe$`)
	pkg    = regexp.MustCompile(`^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$`)
)

func (in *RestrictorInput) Check() error {
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len([]rune(in.Name)) > 60 || strings.ContainsAny(in.Name, "\n\r\t") {
		return errors.New("give this restrictor a short name")
	}
	n := len(in.Sites) + len(in.Windows) + len(in.Android)
	if n < 1 || n > 32 {
		return errors.New("choose 1 to 32 targets")
	}
	for _, list := range [][]string{in.Sites, in.Windows, in.Android} {
		for i, s := range list {
			list[i] = strings.ToLower(strings.TrimSpace(s))
			if len(s) > 253 || slices.Contains(list[:i], list[i]) {
				return errors.New("invalid or repeated target")
			}
		}
	}
	for _, s := range in.Sites {
		if !domain.MatchString(s) || s == "wails.localhost" {
			return errors.New("use a bare domain such as youtube.com")
		}
	}
	for _, s := range in.Windows {
		if !exe.MatchString(s) || strings.HasPrefix(s, "questline") || slices.Contains([]string{"explorer.exe", "taskmgr.exe", "systemsettings.exe", "winlogon.exe", "cmd.exe", "powershell.exe", "pwsh.exe", "regedit.exe", "mmc.exe", "msedgewebview2.exe", "dwm.exe", "conhost.exe", "consent.exe", "securityhealthsystray.exe"}, s) {
			return errors.New("choose a Windows app executable")
		}
	}
	for _, s := range in.Android {
		if !pkg.MatchString(s) || strings.HasPrefix(s, "com.questline.") || strings.HasPrefix(s, "com.android.") || strings.Contains(s, "launcher") || strings.Contains(s, "settings") || strings.Contains(s, "dialer") || strings.Contains(s, "emergency") || strings.HasPrefix(s, "com.google.android.permissioncontroller") {
			return errors.New("choose an Android app package")
		}
	}
	return nil
}

func AddRestrictor(ctx context.Context, tx *sql.Tx, in RestrictorInput, now int64) error {
	if err := in.Check(); err != nil {
		return err
	}
	raw, err := json.Marshal(in.Targets)
	if err != nil {
		return err
	}
	var id int64
	if err = tx.QueryRowContext(ctx, "INSERT INTO restrictors(name,targets) VALUES(?,?) RETURNING id", in.Name, string(raw)).Scan(&id); err != nil {
		return err
	}
	if in.RewardID == 0 {
		return nil
	}
	return bind(ctx, tx, id, in.RewardID, now)
}

func bind(ctx context.Context, tx *sql.Tx, id, rewardID, now int64) error {
	if rewardID != 0 {
		rules, err := policy(ctx, tx, now)
		if err != nil {
			return err
		}
		var target Targets
		for _, r := range rules.Rules {
			if r.ID == id {
				target = r.Targets
			}
		}
		for _, r := range rules.Rules {
			if r.ID == id || r.RewardID == 0 {
				continue
			}
			if r.RewardID == rewardID || overlaps(target, r.Targets) {
				return errors.New("another restrictor already uses this reward or target")
			}
		}
	}
	res, err := tx.ExecContext(ctx, "UPDATE restrictors SET reward_id=nullif(?,0),changed_at=? WHERE id=?", rewardID, now, id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return errors.New("this restrictor is gone")
	}
	return nil
}

func overlaps(a, b Targets) bool {
	for _, s := range a.Sites {
		for _, t := range b.Sites {
			if s == t || strings.HasSuffix(s, "."+t) || strings.HasSuffix(t, "."+s) {
				return true
			}
		}
	}
	for _, s := range a.Windows {
		if slices.Contains(b.Windows, s) {
			return true
		}
	}
	for _, s := range a.Android {
		if slices.Contains(b.Android, s) {
			return true
		}
	}
	return false
}

func (s *Service) Attach(ctx context.Context, id, rewardID int64) error {
	return s.db.Tx(ctx, func(tx *sql.Tx) error { return bind(ctx, tx, id, rewardID, s.now().UnixMilli()) })
}

func (s *Service) RemoveRestrictor(ctx context.Context, id int64) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM restrictors WHERE id=?", id)
	return err
}

func (s *Service) Emergency(ctx context.Context) error {
	return s.db.Tx(ctx, func(tx *sql.Tx) error {
		now := s.now().UnixMilli()
		if _, err := tx.ExecContext(ctx, "UPDATE emergency SET until_ms=? WHERE until_ms<=?", now+(10*time.Minute).Milliseconds(), now); err != nil {
			return err
		}
		// Return the unused fraction of an active interval immediately.
		_, err := tx.ExecContext(ctx, "UPDATE access_time SET remaining=remaining+(paid_until-?),paid_until=0 WHERE paid_until>?", now, now)
		return err
	})
}

// Access prepays short intervals only while a target is in front. Overlapping reports from
// another device spend the same interval, and retries cannot charge it twice.
func (s *Service) Access(ctx context.Context, active []int64) (Policy, error) {
	var out Policy
	err := s.db.Tx(ctx, func(tx *sql.Tx) error {
		now := s.now().UnixMilli()
		if len(active) > 32 {
			return errors.New("too many active targets")
		}
		for _, id := range active {
			_, err := tx.ExecContext(ctx, `UPDATE access_time SET
    remaining=remaining-min(remaining,? - max(?,paid_until)),
    paid_until=max(?,paid_until)+min(remaining,? - max(?,paid_until))
    WHERE reward_id=(SELECT reward_id FROM restrictors WHERE id=?) AND remaining>0
    AND paid_until<? AND (SELECT until_ms FROM emergency)<=?`,
				now+2000, now, now, now+2000, now, id, now+2000, now)
			if err != nil {
				return err
			}
		}
		var err error
		out, err = policy(ctx, tx, now)
		return err
	})
	return out, err
}

func policy(ctx context.Context, q store.Querier, now int64) (Policy, error) {
	out := Policy{Now: now, Rules: []Restrictor{}}
	if err := q.QueryRowContext(ctx, "SELECT until_ms FROM emergency").Scan(&out.EmergencyUntil); err != nil {
		return out, err
	}
	rows, err := q.QueryContext(ctx, `SELECT id,name,targets,coalesce(r.reward_id,0),changed_at,
 coalesce(remaining+max(0,paid_until-?),0) FROM restrictors r LEFT JOIN access_time a ON a.reward_id=r.reward_id ORDER BY id`, now)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var r Restrictor
		var raw string
		if err = rows.Scan(&r.ID, &r.Name, &raw, &r.RewardID, &r.LockedUntil, &r.LeftMS); err != nil {
			return out, err
		}
		if err = json.Unmarshal([]byte(raw), &r.Targets); err != nil {
			return out, err
		}
		r.LockedUntil += config.RewardLock.Milliseconds()
		out.Rules = append(out.Rules, r)
	}
	return out, rows.Err()
}
