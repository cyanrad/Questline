-- A rule can be prepared in the robot's workshop before it is bound to a reward.
CREATE TABLE restrictors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  targets TEXT NOT NULL CHECK(json_valid(targets)),
  reward_id INTEGER UNIQUE REFERENCES rewards(id),
  changed_at INTEGER NOT NULL DEFAULT 0
);

CREATE TRIGGER restrictors_no_replace BEFORE INSERT ON restrictors
WHEN EXISTS(SELECT 1 FROM restrictors WHERE id=NEW.id OR name=NEW.name OR reward_id=NEW.reward_id)
BEGIN SELECT RAISE(ABORT, 'this restrictor or reward is already in use'); END;

CREATE TRIGGER restrictors_no_update_replace BEFORE UPDATE ON restrictors
WHEN NEW.id <> OLD.id OR EXISTS(
  SELECT 1 FROM restrictors WHERE id<>OLD.id AND (name=NEW.name OR reward_id=NEW.reward_id))
BEGIN SELECT RAISE(ABORT, 'this restrictor or reward is already in use'); END;

CREATE TRIGGER restrictors_locked BEFORE UPDATE ON restrictors
WHEN OLD.changed_at + 604800000 > CAST(unixepoch('subsec')*1000 AS INTEGER)
  OR abs(NEW.changed_at - CAST(unixepoch('subsec')*1000 AS INTEGER)) > 60000
BEGIN SELECT RAISE(ABORT, 'this restrictor is locked for 7 days after every change'); END;

CREATE TRIGGER restrictors_delete BEFORE DELETE ON restrictors
WHEN OLD.changed_at + 604800000 > CAST(unixepoch('subsec')*1000 AS INTEGER)
BEGIN SELECT RAISE(ABORT, 'this restrictor is locked for 7 days after every change'); END;

CREATE TRIGGER restrictors_bind BEFORE UPDATE OF reward_id ON restrictors
WHEN NEW.reward_id IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM rewards WHERE id=NEW.reward_id AND type='time' AND archived_at IS NULL)
BEGIN SELECT RAISE(ABORT, 'choose a time reward'); END;

CREATE TRIGGER restrictors_keep_reward BEFORE UPDATE OF type, archived_at ON rewards
WHEN (NEW.type <> 'time' OR NEW.archived_at IS NOT NULL)
  AND EXISTS(SELECT 1 FROM restrictors WHERE reward_id=OLD.id)
BEGIN SELECT RAISE(ABORT, 'detach the restrictor first'); END;

-- Only purchases made while bound buy access. A manually editable stock count cannot mint time.
CREATE TABLE access_time (
  reward_id INTEGER PRIMARY KEY REFERENCES rewards(id),
  remaining INTEGER NOT NULL DEFAULT 0 CHECK(remaining>=0),
  paid_until INTEGER NOT NULL DEFAULT 0
);
CREATE TRIGGER restrictors_credit AFTER INSERT ON purchases
WHEN NEW.type='time' AND EXISTS(SELECT 1 FROM restrictors WHERE reward_id=NEW.reward_id)
BEGIN
  INSERT INTO access_time (reward_id,remaining) VALUES(NEW.reward_id,NEW.minutes*60000)
  ON CONFLICT(reward_id) DO UPDATE SET remaining=remaining+excluded.remaining;
END;

CREATE TABLE emergency (
  id INTEGER PRIMARY KEY CHECK(id=1),
  until_ms INTEGER NOT NULL
);
INSERT INTO emergency VALUES(1,0);
