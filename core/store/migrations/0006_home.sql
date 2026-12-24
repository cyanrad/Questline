-- The gallery becomes a home. Its artifacts and titles are gone, so whoever bought any gets the pearls back.
CREATE TABLE awards_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type TEXT    NOT NULL CHECK (source_type IN ('task', 'project', 'level', 'purchase', 'unlock', 'pursuit', 'skill')),
  source_id   INTEGER NOT NULL,
  source_part INTEGER NOT NULL DEFAULT 0,
  basis       TEXT    NOT NULL DEFAULT '{}',
  granted_at  INTEGER NOT NULL,
  reversed_at INTEGER
);
INSERT INTO awards_new
  SELECT id, source_type, source_id, source_part, basis, granted_at,
    CASE WHEN source_type = 'unlock' AND source_id IN (SELECT id FROM unlocks WHERE kind <> 'theme')
      THEN CAST(unixepoch('subsec') * 1000 AS INTEGER) ELSE reversed_at END
  FROM awards;
DROP TABLE awards;
ALTER TABLE awards_new RENAME TO awards;

INSERT INTO ledger (award_id, currency, tag_id, amount, reverses_id, created_at)
  SELECT l.award_id, l.currency, l.tag_id, -l.amount, l.id, a.reversed_at
  FROM ledger l JOIN awards a ON a.id = l.award_id
  WHERE a.source_type = 'unlock' AND a.reversed_at IS NOT NULL AND l.reverses_id IS NULL;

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
WHEN OLD.source_type IN ('purchase', 'unlock', 'pursuit', 'skill')
  OR OLD.reversed_at IS NOT NULL OR NEW.reversed_at IS NULL OR NEW.id <> OLD.id
  OR NEW.source_type <> OLD.source_type OR NEW.source_id <> OLD.source_id
  OR NEW.source_part <> OLD.source_part OR NEW.basis <> OLD.basis OR NEW.granted_at <> OLD.granted_at
BEGIN SELECT RAISE(ABORT, 'an award can only be reversed, once'); END;

-- Everything bought for the home. What there is to buy is in the catalog, not here.
CREATE TABLE unlocks_new (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  kind      TEXT    NOT NULL CHECK (kind IN ('room', 'furniture', 'medal', 'theme')),
  item      TEXT    NOT NULL,
  price     INTEGER NOT NULL CHECK (price > 0),
  bought_at INTEGER NOT NULL,
  UNIQUE (kind, item)
);
INSERT INTO unlocks_new SELECT id, kind, iif(item = 'parchment', 'atlas', item), price, bought_at FROM unlocks WHERE kind = 'theme';
DROP TABLE unlocks;
ALTER TABLE unlocks_new RENAME TO unlocks;
-- The refunded ones are still known to the ledger by their number, which must never be given out again.
UPDATE sqlite_sequence SET seq = max(seq, (SELECT coalesce(max(source_id), 0) FROM awards WHERE source_type = 'unlock')) WHERE name = 'unlocks';
INSERT INTO sqlite_sequence (name, seq)
  SELECT 'unlocks', max(source_id) FROM awards WHERE source_type = 'unlock' HAVING count(*) > 0 AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'unlocks');

CREATE TRIGGER unlocks_no_delete BEFORE DELETE ON unlocks
BEGIN SELECT RAISE(ABORT, 'what was unlocked stays unlocked'); END;

CREATE TRIGGER unlocks_no_replace BEFORE INSERT ON unlocks
WHEN EXISTS (SELECT 1 FROM unlocks WHERE id = NEW.id OR (kind = NEW.kind AND item = NEW.item))
BEGIN SELECT RAISE(ABORT, 'already unlocked'); END;

CREATE TRIGGER unlocks_no_update BEFORE UPDATE ON unlocks
BEGIN SELECT RAISE(ABORT, 'what was unlocked never changes'); END;

UPDATE settings SET value = json_set(value, '$.theme', 'atlas') WHERE key = 'ui' AND json_extract(value, '$.theme') = 'parchment';

-- Where furniture was moved to. Anything not in here is where the catalog puts it.
-- Each number is a share of the room's width, height and depth.
CREATE TABLE placements (
  item TEXT PRIMARY KEY,
  x    REAL NOT NULL CHECK (x BETWEEN 0 AND 1),
  y    REAL NOT NULL CHECK (y BETWEEN 0 AND 1),
  z    REAL NOT NULL CHECK (z BETWEEN 0 AND 1)
) WITHOUT ROWID;

-- Every pursuit costs the same now, so there is no more reason to end one.
DROP TRIGGER pursuits_end_once;
DROP TRIGGER pursuits_insert_now;
ALTER TABLE pursuits DROP COLUMN ended_at;

CREATE TRIGGER pursuits_no_update BEFORE UPDATE ON pursuits
BEGIN SELECT RAISE(ABORT, 'pursuits are permanent'); END;
