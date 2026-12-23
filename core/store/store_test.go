package store

import (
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
