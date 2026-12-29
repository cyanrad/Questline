-- The dungeon is a game of its own now. Its saves and what the robot made for it go, and whoever bought a class gets
-- the pearls back.
DROP TABLE dungeon_saves;
DELETE FROM ideas WHERE kind IN ('class', 'item', 'node', 'chamber', 'enemy', 'boss', 'resource', 'consumable', 'world');

DROP TRIGGER awards_reverse_once;
UPDATE awards SET reversed_at = CAST(unixepoch('subsec') * 1000 AS INTEGER)
  WHERE source_type = 'unlock' AND reversed_at IS NULL AND source_id IN (SELECT id FROM unlocks WHERE kind = 'class');
INSERT INTO ledger (award_id, currency, tag_id, amount, reverses_id, created_at)
  SELECT l.award_id, l.currency, l.tag_id, -l.amount, l.id, a.reversed_at
  FROM ledger l JOIN awards a ON a.id = l.award_id
  WHERE a.source_type = 'unlock' AND a.source_id IN (SELECT id FROM unlocks WHERE kind = 'class') AND l.reverses_id IS NULL;

-- Whatever was paid for is final.
CREATE TRIGGER awards_reverse_once BEFORE UPDATE ON awards
WHEN OLD.source_type NOT IN ('task', 'project', 'level')
  OR OLD.reversed_at IS NOT NULL OR NEW.reversed_at IS NULL OR NEW.id <> OLD.id
  OR NEW.source_type <> OLD.source_type OR NEW.source_id <> OLD.source_id
  OR NEW.source_part <> OLD.source_part OR NEW.basis <> OLD.basis OR NEW.granted_at <> OLD.granted_at
BEGIN SELECT RAISE(ABORT, 'an award can only be reversed, once'); END;

CREATE TABLE unlocks_new (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  kind      TEXT    NOT NULL CHECK (kind IN ('room', 'furniture', 'medal', 'theme')),
  item      TEXT    NOT NULL,
  price     INTEGER NOT NULL CHECK (price > 0),
  bought_at INTEGER NOT NULL,
  UNIQUE (kind, item)
);
INSERT INTO unlocks_new SELECT id, kind, item, price, bought_at FROM unlocks WHERE kind <> 'class';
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
