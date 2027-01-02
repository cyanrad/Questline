package store

import (
	"io/fs"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

func file(s string) *fstest.MapFile { return &fstest.MapFile{Data: []byte(s)} }

func TestPragmas(t *testing.T) {
	// Spaces, # and % would corrupt a naively built connection string.
	s, err := Open(t.Context(), filepath.Join(t.TempDir(), "a b#c%20d", "q.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	for pragma, want := range map[string]string{"journal_mode": "wal", "foreign_keys": "1", "recursive_triggers": "1"} {
		var got string
		if err := s.QueryRow("PRAGMA " + pragma).Scan(&got); err != nil || got != want {
			t.Errorf("%s = %q (%v), want %q", pragma, got, err, want)
		}
	}
	var dbFile string
	if err := s.QueryRow("SELECT file FROM pragma_database_list").Scan(&dbFile); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(dbFile, "a b#c%20d") {
		t.Errorf("database opened at %q", dbFile)
	}
}

func TestMigrationBacksUpFirstAndKeepsData(t *testing.T) {
	ctx, path := t.Context(), filepath.Join(t.TempDir(), "q.db")
	v1 := fstest.MapFS{"0001.sql": file(`CREATE TABLE a (n); INSERT INTO a VALUES (7);`)}
	s, err := open(ctx, path, v1)
	if err != nil {
		t.Fatal(err)
	}
	s.Close()
	if found, _ := filepath.Glob(filepath.Join(filepath.Dir(path), "backups", "*")); len(found) != 0 {
		t.Fatalf("a new database should not be backed up, got %v", found)
	}

	v2 := fstest.MapFS{"0001.sql": v1["0001.sql"], "0002.sql": file(`UPDATE a SET n = 8;`)}
	if s, err = open(ctx, path, v2); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := s.QueryRow("SELECT n FROM a").Scan(&n); err != nil || n != 8 {
		t.Fatalf("after migration n = %d (%v)", n, err)
	}
	s.Close()

	found, _ := filepath.Glob(filepath.Join(filepath.Dir(path), "backups", "*.db"))
	if len(found) != 1 {
		t.Fatalf("want one backup, got %v", found)
	}
	backup, err := open(ctx, found[0], v1)
	if err != nil {
		t.Fatal(err)
	}
	defer backup.Close()
	if err := backup.QueryRow("SELECT n FROM a").Scan(&n); err != nil || n != 7 {
		t.Fatalf("backup has n = %d (%v), want 7", n, err)
	}
}

func TestFailedMigrationLeavesDatabaseUntouched(t *testing.T) {
	ctx, path := t.Context(), filepath.Join(t.TempDir(), "q.db")
	v1 := fstest.MapFS{"0001.sql": file(`CREATE TABLE a (n);`)}
	s, err := open(ctx, path, v1)
	if err != nil {
		t.Fatal(err)
	}
	s.Close()

	broken := fstest.MapFS{"0001.sql": v1["0001.sql"], "0002.sql": file(`CREATE TABLE b (n); SELECT nope;`)}
	if _, err := open(ctx, path, broken); err == nil {
		t.Fatal("a broken migration should fail")
	}
	if s, err = open(ctx, path, v1); err != nil {
		t.Fatalf("the old version should still open: %v", err)
	}
	defer s.Close()
	var n int
	if err := s.QueryRow("SELECT count(*) FROM sqlite_schema WHERE name = 'b'").Scan(&n); err != nil || n != 0 {
		t.Errorf("half a migration was kept: %d (%v)", n, err)
	}
}

func TestRefusesNewerDatabase(t *testing.T) {
	ctx, path := t.Context(), filepath.Join(t.TempDir(), "q.db")
	one, two := file(`CREATE TABLE a (n);`), file(`CREATE TABLE b (n);`)
	s, err := open(ctx, path, fstest.MapFS{"0001.sql": one, "0002.sql": two})
	if err != nil {
		t.Fatal(err)
	}
	s.Close()
	if _, err := open(ctx, path, fstest.MapFS{"0001.sql": one}); err == nil {
		t.Fatal("opening a newer database should fail")
	}
}

func TestMigrationCanRebuildReferencedTables(t *testing.T) {
	ctx, path := t.Context(), filepath.Join(t.TempDir(), "q.db")
	v1 := fstest.MapFS{"0001.sql": file(`
		CREATE TABLE parent (id INTEGER PRIMARY KEY);
		CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parent (id) ON DELETE RESTRICT);
		INSERT INTO parent VALUES (1); INSERT INTO child VALUES (1, 1);`)}
	s, err := open(ctx, path, v1)
	if err != nil {
		t.Fatal(err)
	}
	s.Close()

	rebuild := "CREATE TABLE p2 (id INTEGER PRIMARY KEY, extra); INSERT INTO p2 (id) SELECT id FROM parent%s; DROP TABLE parent; ALTER TABLE p2 RENAME TO parent;"
	lossy := fstest.MapFS{"0001.sql": v1["0001.sql"], "0002.sql": file(strings.Replace(rebuild, "%s", " WHERE false", 1))}
	if _, err := open(ctx, path, lossy); err == nil {
		t.Fatal("a rebuild that orphans rows should fail")
	}
	good := fstest.MapFS{"0001.sql": v1["0001.sql"], "0002.sql": file(strings.Replace(rebuild, "%s", "", 1))}
	if s, err = open(ctx, path, good); err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	// Foreign keys are back on for every connection.
	for range 5 {
		conn, err := s.Conn(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		if _, err := conn.ExecContext(ctx, "INSERT INTO child VALUES (9, 99)"); err == nil {
			t.Fatal("foreign keys are off after a migration")
		}
	}
}

// openOld opens a database the way it was after the first migrations.
func openOld(t *testing.T, path string, version int) *Store {
	all, err := fs.Sub(embedded, "migrations")
	if err != nil {
		t.Fatal(err)
	}
	old := fstest.MapFS{}
	names, _ := fs.Glob(all, "*.sql")
	for _, name := range names[:version] {
		raw, err := fs.ReadFile(all, name)
		if err != nil {
			t.Fatal(err)
		}
		old[name] = &fstest.MapFile{Data: raw}
	}
	s, err := open(t.Context(), path, old)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestMovingFromTheGalleryRefundsWhatIsGone(t *testing.T) {
	ctx, path := t.Context(), filepath.Join(t.TempDir(), "q.db")
	s := openOld(t, path, 5)
	_, err := s.Exec(`
		INSERT INTO unlocks (id, kind, item, price, position, bought_at) VALUES (1, 'theme', 'parchment', 6, NULL, 0), (2, 'artifact', 'hydra', 12, 0, 0), (3, 'title', 'adept', 2, NULL, 0);
		INSERT INTO awards (id, source_type, source_id, granted_at) VALUES (1, 'project', 1, 0), (2, 'unlock', 1, 0), (3, 'unlock', 2, 0), (4, 'unlock', 3, 0);
		INSERT INTO ledger (award_id, currency, amount, created_at) VALUES (1, 'pearl', 30, 0), (2, 'pearl', -6, 0), (3, 'pearl', -12, 0), (4, 'pearl', -2, 0);
		INSERT INTO tags (id, name, created_at, updated_at) VALUES (1, 'Chess', 0, 0);
		INSERT INTO pursuits (kind, name, price, tag_id, started_at) VALUES ('hobby', 'Chess', 2, 1, unixepoch() * 1000);
		INSERT INTO settings (key, value) VALUES ('ui', '{"theme":"parchment","sort":{"todo":"coins"}}');`)
	if err != nil {
		t.Fatal(err)
	}
	s.Close()

	if s, err = Open(ctx, path); err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	var pearls, unlocks, pursuits int
	var item, theme string
	err = s.QueryRow(`SELECT (SELECT sum(amount) FROM ledger), (SELECT count(*) FROM unlocks), (SELECT count(*) FROM pursuits),
		(SELECT item FROM unlocks), (SELECT json_extract(value, '$.theme') FROM settings)`).Scan(&pearls, &unlocks, &pursuits, &item, &theme)
	if err != nil {
		t.Fatal(err)
	}
	if pearls != 24 || unlocks != 1 || pursuits != 1 || item != "atlas" || theme != "atlas" {
		t.Errorf("%d pearls, %d unlocks, %d pursuits, owns %s, uses %s", pearls, unlocks, pursuits, item, theme)
	}
	// A number the ledger knows is never used again, or the next purchase couldn't be paid for.
	var id int
	if err := s.QueryRow(`INSERT INTO unlocks (kind, item, price, bought_at) VALUES ('room', 'kitchen', 25, 0) RETURNING id`).Scan(&id); err != nil || id != 4 {
		t.Errorf("the next unlock is number %d (%v)", id, err)
	}
}

func TestLeavingTheDungeonRefundsClasses(t *testing.T) {
	ctx, path := t.Context(), filepath.Join(t.TempDir(), "q.db")
	s := openOld(t, path, 20)
	_, err := s.Exec(`
		INSERT INTO dungeon_saves (id, base, device, data, saved_at) VALUES ('a', '', 'PC', '{}', 0);
		INSERT INTO ideas (id, kind, source, content, created_at) VALUES (1, 'medal', 'robot', '{}', 0), (2, 'world', 'robot', '{}', 0), (3, 'class', 'robot', '{}', 0);
		INSERT INTO awards (id, source_type, source_id, granted_at) VALUES (1, 'project', 1, 0);
		INSERT INTO ledger (award_id, currency, amount, created_at) VALUES (1, 'pearl', 60, 0);
		INSERT INTO unlocks (id, kind, item, price, bought_at) VALUES (1, 'room', 'kitchen', 25, 0), (2, 'class', 'wizard', 5, 0);
		INSERT INTO awards (id, source_type, source_id, granted_at) VALUES (2, 'unlock', 1, 0), (3, 'unlock', 2, 0);
		INSERT INTO ledger (award_id, currency, amount, created_at) VALUES (2, 'pearl', -25, 0), (3, 'pearl', -5, 0);`)
	if err != nil {
		t.Fatal(err)
	}
	s.Close()

	if s, err = Open(ctx, path); err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	var pearls, saves int
	var ideas, unlocks string
	err = s.QueryRow(`SELECT (SELECT sum(amount) FROM ledger), (SELECT count(*) FROM sqlite_master WHERE name LIKE 'dungeon%'),
		(SELECT group_concat(kind) FROM ideas), (SELECT group_concat(item) FROM unlocks)`).Scan(&pearls, &saves, &ideas, &unlocks)
	if err != nil {
		t.Fatal(err)
	}
	if pearls != 35 || saves != 0 || ideas != "medal" || unlocks != "kitchen" {
		t.Errorf("%d pearls, %d tables of the dungeon, ideas %s, owns %s", pearls, saves, ideas, unlocks)
	}
	// Numbers are never used again, and what was paid for stays final.
	var idea, unlock int
	if err := s.QueryRow(`INSERT INTO ideas (kind, source, content, created_at) VALUES ('medal', 'robot', '{}', 0) RETURNING id`).Scan(&idea); err != nil || idea != 4 {
		t.Errorf("the next idea is number %d (%v)", idea, err)
	}
	if err := s.QueryRow(`INSERT INTO unlocks (kind, item, price, bought_at) VALUES ('room', 'library', 40, 0) RETURNING id`).Scan(&unlock); err != nil || unlock != 3 {
		t.Errorf("the next unlock is number %d (%v)", unlock, err)
	}
	for _, sql := range []string{`UPDATE awards SET reversed_at = 1 WHERE id = 2`, `DELETE FROM unlocks`} {
		if _, err := s.Exec(sql); err == nil {
			t.Errorf("%s was allowed", sql)
		}
	}
}

// Whoever had restrictors keeps the time they bought, and nothing else of them.
func TestFixedRewardsKeepBoughtTime(t *testing.T) {
	ctx, path := t.Context(), filepath.Join(t.TempDir(), "q.db")
	s := openOld(t, path, 22)
	_, err := s.Exec(`
		INSERT INTO rewards (id, title, icon, type, target, minutes, currency, price, created_at, changed_at)
			VALUES (2, 'Youtube', 'tv', 'time', 'Youtube', 30, 'coin', 50, 0, unixepoch() * 1000);
		INSERT INTO restrictors (name, targets, reward_id, changed_at) VALUES ('YouTube', '{"sites":["youtube.com"]}', 2, unixepoch() * 1000), ('Spare', '{}', NULL, 0);
		INSERT INTO purchases (origin, reward_id, title, icon, type, target, minutes, currency, price, bought_at) VALUES ('market', 2, 'Youtube', 'tv', 'time', 'Youtube', 30, 'coin', 50, 0);
		UPDATE access_time SET remaining = remaining - 60000, paid_until = unixepoch() * 1000 - 5000;
		INSERT INTO ideas (kind, source, content, created_at) VALUES ('restrictor', 'robot', '{}', 0), ('reward', 'robot', '{}', 0), ('medal', 'robot', '{}', 0);`)
	if err != nil {
		t.Fatal(err)
	}
	s.Close()

	if s, err = Open(ctx, path); err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	var restrictors, left int
	var ideas string
	err = s.QueryRow(`SELECT (SELECT count(*) FROM sqlite_master WHERE name LIKE '%restrictor%'), (SELECT remaining FROM access_time WHERE reward_id = 2),
		(SELECT group_concat(kind) FROM ideas)`).Scan(&restrictors, &left, &ideas)
	if err != nil || restrictors != 0 || left != 29*60_000 || ideas != "medal" {
		t.Errorf("%d leftovers, %d ms left, ideas %s (%v)", restrictors, left, ideas, err)
	}
	// Nothing is locked any more, because only the program changes it.
	if _, err := s.Exec(`UPDATE rewards SET price = 60, key = 'youtube'`); err != nil {
		t.Error(err)
	}
}
