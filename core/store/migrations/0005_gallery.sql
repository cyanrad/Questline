-- Pearls pay for two more kinds of things, so awards learn two more sources.
CREATE TABLE awards_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type TEXT    NOT NULL CHECK (source_type IN ('task', 'project', 'level', 'purchase', 'unlock', 'pursuit')),
  source_id   INTEGER NOT NULL,
  source_part INTEGER NOT NULL DEFAULT 0,
  basis       TEXT    NOT NULL DEFAULT '{}',
  granted_at  INTEGER NOT NULL,
  reversed_at INTEGER
);
INSERT INTO awards_new SELECT id, source_type, source_id, source_part, basis, granted_at, reversed_at FROM awards;
DROP TABLE awards;
ALTER TABLE awards_new RENAME TO awards;

CREATE UNIQUE INDEX awards_active ON awards (source_type, source_id, source_part) WHERE reversed_at IS NULL;

CREATE TRIGGER awards_no_delete BEFORE DELETE ON awards
BEGIN SELECT RAISE(ABORT, 'awards are permanent'); END;

CREATE TRIGGER awards_no_replace BEFORE INSERT ON awards
WHEN EXISTS (
  SELECT 1 FROM awards WHERE id = NEW.id OR (
    reversed_at IS NULL AND NEW.reversed_at IS NULL AND source_type = NEW.source_type
    AND source_id = NEW.source_id AND source_part = NEW.source_part
  )
)
BEGIN SELECT RAISE(ABORT, 'already awarded'); END;

-- Whatever was paid for is final.
CREATE TRIGGER awards_reverse_once BEFORE UPDATE ON awards
WHEN OLD.source_type IN ('purchase', 'unlock', 'pursuit')
  OR OLD.reversed_at IS NOT NULL OR NEW.reversed_at IS NULL OR NEW.id <> OLD.id
  OR NEW.source_type <> OLD.source_type OR NEW.source_id <> OLD.source_id
  OR NEW.source_part <> OLD.source_part OR NEW.basis <> OLD.basis OR NEW.granted_at <> OLD.granted_at
BEGIN SELECT RAISE(ABORT, 'an award can only be reversed, once'); END;

-- Everything bought for the gallery. The catalog itself is in the code.
CREATE TABLE unlocks (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  kind      TEXT    NOT NULL CHECK (kind IN ('artifact', 'title', 'theme')),
  item      TEXT    NOT NULL,
  price     INTEGER NOT NULL CHECK (price > 0),
  -- The stand an artifact is on, counted from the first room. Only negative while two are being swapped.
  position  INTEGER UNIQUE,
  bought_at INTEGER NOT NULL,
  UNIQUE (kind, item),
  CHECK ((kind = 'artifact') = (position IS NOT NULL))
);

CREATE TRIGGER unlocks_no_delete BEFORE DELETE ON unlocks
BEGIN SELECT RAISE(ABORT, 'what was unlocked stays unlocked'); END;

CREATE TRIGGER unlocks_no_replace BEFORE INSERT ON unlocks
WHEN EXISTS (SELECT 1 FROM unlocks WHERE id = NEW.id OR (kind = NEW.kind AND item = NEW.item) OR position = NEW.position)
BEGIN SELECT RAISE(ABORT, 'already unlocked'); END;

CREATE TRIGGER unlocks_only_move BEFORE UPDATE ON unlocks
WHEN NEW.id <> OLD.id OR NEW.kind <> OLD.kind OR NEW.item <> OLD.item OR NEW.price <> OLD.price OR NEW.bought_at <> OLD.bought_at
  OR EXISTS (SELECT 1 FROM unlocks WHERE position = NEW.position AND id <> OLD.id)
BEGIN SELECT RAISE(ABORT, 'an artifact can only be moved to a free stand'); END;

-- A hobby or side project that pearls gave permission to start.
CREATE TABLE pursuits (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT    NOT NULL CHECK (kind IN ('hobby', 'project')),
  name       TEXT    NOT NULL CHECK (length(trim(name)) > 0),
  price      INTEGER NOT NULL CHECK (price > 0),
  tag_id     INTEGER REFERENCES tags (id) ON DELETE RESTRICT,
  project_id INTEGER REFERENCES projects (id) ON DELETE RESTRICT,
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,
  CHECK ((kind = 'hobby') = (tag_id IS NOT NULL) AND (kind = 'project') = (project_id IS NOT NULL))
);

CREATE TRIGGER pursuits_no_delete BEFORE DELETE ON pursuits
BEGIN SELECT RAISE(ABORT, 'pursuits are permanent'); END;

CREATE TRIGGER pursuits_no_replace BEFORE INSERT ON pursuits
WHEN EXISTS (SELECT 1 FROM pursuits WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'pursuits are permanent'); END;

CREATE TRIGGER pursuits_insert_now BEFORE INSERT ON pursuits
WHEN NEW.ended_at IS NOT NULL OR abs(NEW.started_at - CAST(unixepoch('subsec') * 1000 AS INTEGER)) > 60000
BEGIN SELECT RAISE(ABORT, 'a pursuit starts now'); END;

-- 604800000 is 7 days in milliseconds, and a test keeps it equal to config.MinPursuit.
CREATE TRIGGER pursuits_end_once BEFORE UPDATE ON pursuits
WHEN OLD.ended_at IS NOT NULL OR NEW.ended_at IS NULL OR NEW.id <> OLD.id OR NEW.kind <> OLD.kind OR NEW.name <> OLD.name
  OR NEW.price <> OLD.price OR NEW.tag_id IS NOT OLD.tag_id OR NEW.project_id IS NOT OLD.project_id
  OR NEW.started_at <> OLD.started_at OR OLD.started_at + 604800000 > CAST(unixepoch('subsec') * 1000 AS INTEGER)
BEGIN SELECT RAISE(ABORT, 'a pursuit can only be ended, once, after 7 days'); END;
