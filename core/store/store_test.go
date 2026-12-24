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

func TestMovingFromTheGalleryRefundsWhatIsGone(t *testing.T) {
	ctx, path := t.Context(), filepath.Join(t.TempDir(), "q.db")
	all, err := fs.Sub(embedded, "migrations")
	if err != nil {
		t.Fatal(err)
	}
	old := fstest.MapFS{}
	names, _ := fs.Glob(all, "*.sql")
	for _, name := range names[:5] {
		raw, err := fs.ReadFile(all, name)
		if err != nil {
			t.Fatal(err)
		}
		old[name] = &fstest.MapFile{Data: raw}
	}
	s, err := open(ctx, path, old)
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.Exec(`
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
