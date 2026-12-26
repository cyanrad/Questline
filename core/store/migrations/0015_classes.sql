-- Class purchases use the same immutable receipts as the gallery.
CREATE TABLE unlocks_new (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  kind      TEXT    NOT NULL CHECK (kind IN ('room', 'furniture', 'medal', 'theme', 'class')),
  item      TEXT    NOT NULL,
  price     INTEGER NOT NULL CHECK (price > 0),
  bought_at INTEGER NOT NULL,
  UNIQUE (kind, item)
);
INSERT INTO unlocks_new SELECT id, kind, item, price, bought_at FROM unlocks;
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
