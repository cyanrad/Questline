-- The robot makes things for the dungeon too. What kinds there are is up to the program from here on.
CREATE TABLE ideas_new (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT    NOT NULL,
  source     TEXT    NOT NULL,
  content    TEXT    NOT NULL,
  art        TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(art)),
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  approved   INTEGER NOT NULL DEFAULT 0
);
INSERT INTO ideas_new SELECT id, kind, source, content, art, created_at, decided_at, approved FROM ideas;
-- Numbers of ideas are names of things in the game, so none may ever be given out twice.
UPDATE sqlite_sequence SET seq = max(seq, coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'ideas'), 0)) WHERE name = 'ideas_new';
DROP TABLE ideas;
ALTER TABLE ideas_new RENAME TO ideas;
