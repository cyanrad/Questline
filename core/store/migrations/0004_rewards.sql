-- Buying something is a grant of a negative amount, so awards learn one more source.
-- A CHECK can't be altered, so the table is rebuilt.
CREATE TABLE awards_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type TEXT    NOT NULL CHECK (source_type IN ('task', 'project', 'level', 'purchase')),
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

-- Purchases are final.
CREATE TRIGGER awards_reverse_once BEFORE UPDATE ON awards
WHEN OLD.source_type = 'purchase' OR OLD.reversed_at IS NOT NULL OR NEW.reversed_at IS NULL OR NEW.id <> OLD.id
  OR NEW.source_type <> OLD.source_type OR NEW.source_id <> OLD.source_id
  OR NEW.source_part <> OLD.source_part OR NEW.basis <> OLD.basis OR NEW.granted_at <> OLD.granted_at
BEGIN SELECT RAISE(ABORT, 'an award can only be reversed, once'); END;

-- Undoing a task may leave a balance below zero. Spending never can.
CREATE TRIGGER ledger_no_overdraft BEFORE INSERT ON ledger
WHEN NEW.amount < 0 AND NEW.reverses_id IS NULL AND (
  SELECT coalesce(sum(amount), 0) FROM ledger WHERE currency = NEW.currency
) + NEW.amount < 0
BEGIN SELECT RAISE(ABORT, 'not enough to pay for this'); END;

CREATE TABLE rewards (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL CHECK (length(trim(title)) > 0),
  icon        TEXT    NOT NULL,
  -- 'time' buys minutes of its target. 'item' is anything else, described only by its title.
  type        TEXT    NOT NULL CHECK (type IN ('time', 'item')),
  target      TEXT    CHECK (length(trim(target)) > 0),
  -- What makes two targets the same one. Kept by the database, so no spelling can slip past.
  target_key  TEXT    GENERATED ALWAYS AS (
    lower(replace(replace(replace(replace(replace(target, ' ', ''), '-', ''), '_', ''), '.', ''), '''', ''))
  ) STORED,
  -- The unit is always minutes, so "2 hours" and "120 minutes" can't be two different rewards.
  minutes     INTEGER CHECK (minutes > 0),
  currency    TEXT    NOT NULL CHECK (currency IN ('coin', 'gem')),
  price       INTEGER NOT NULL CHECK (price > 0),
  created_at  INTEGER NOT NULL,
  -- When it was created or last edited. The 7-day lock counts from here.
  changed_at  INTEGER NOT NULL,
  archived_at INTEGER,
  CHECK ((type = 'time') = (target IS NOT NULL) AND (type = 'time') = (minutes IS NOT NULL))
);
CREATE UNIQUE INDEX rewards_one_per_target ON rewards (type, target_key) WHERE archived_at IS NULL AND target_key IS NOT NULL;

-- The lock. 604800000 is 7 days in milliseconds, and a test keeps it equal to config.RewardLock.
CREATE TRIGGER rewards_locked_update BEFORE UPDATE ON rewards
WHEN OLD.changed_at + 604800000 > CAST(unixepoch('subsec') * 1000 AS INTEGER)
BEGIN SELECT RAISE(ABORT, 'this reward is locked for 7 days after every change'); END;

CREATE TRIGGER rewards_locked_delete BEFORE DELETE ON rewards
WHEN OLD.changed_at + 604800000 > CAST(unixepoch('subsec') * 1000 AS INTEGER)
BEGIN SELECT RAISE(ABORT, 'this reward is locked for 7 days after every change'); END;

-- Every change starts the lock again. A made-up time would be a way around it.
CREATE TRIGGER rewards_insert_now BEFORE INSERT ON rewards
WHEN abs(NEW.changed_at - CAST(unixepoch('subsec') * 1000 AS INTEGER)) > 60000
BEGIN SELECT RAISE(ABORT, 'a reward must record when it was really changed'); END;

CREATE TRIGGER rewards_update_now BEFORE UPDATE ON rewards
WHEN abs(NEW.changed_at - CAST(unixepoch('subsec') * 1000 AS INTEGER)) > 60000
BEGIN SELECT RAISE(ABORT, 'a reward must record when it was really changed'); END;

-- INSERT OR REPLACE would remove a locked reward without firing the delete trigger.
CREATE TRIGGER rewards_no_replace BEFORE INSERT ON rewards
WHEN EXISTS (
  SELECT 1 FROM rewards WHERE id = NEW.id OR (
    archived_at IS NULL AND NEW.archived_at IS NULL AND type = NEW.type AND target_key = NEW.target_key
  )
)
BEGIN SELECT RAISE(ABORT, 'there is already a reward for this'); END;

-- A purchase remembers what was bought and for how much, whatever happens to the reward later.
CREATE TABLE purchases (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  reward_id   INTEGER NOT NULL REFERENCES rewards (id) ON DELETE RESTRICT,
  title       TEXT    NOT NULL,
  icon        TEXT    NOT NULL,
  type        TEXT    NOT NULL,
  target      TEXT,
  minutes     INTEGER,
  currency    TEXT    NOT NULL,
  price       INTEGER NOT NULL,
  bought_at   INTEGER NOT NULL,
  redeemed_at INTEGER
);
CREATE INDEX purchases_open ON purchases (reward_id) WHERE redeemed_at IS NULL;

CREATE TRIGGER purchases_no_delete BEFORE DELETE ON purchases
BEGIN SELECT RAISE(ABORT, 'purchases are permanent'); END;

CREATE TRIGGER purchases_no_replace BEFORE INSERT ON purchases
WHEN EXISTS (SELECT 1 FROM purchases WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'purchases are permanent'); END;

CREATE TRIGGER purchases_redeem_once BEFORE UPDATE ON purchases
WHEN OLD.redeemed_at IS NOT NULL OR NEW.redeemed_at IS NULL OR NEW.id <> OLD.id OR NEW.reward_id <> OLD.reward_id
  OR NEW.title <> OLD.title OR NEW.icon <> OLD.icon OR NEW.type <> OLD.type OR NEW.target IS NOT OLD.target
  OR NEW.minutes IS NOT OLD.minutes OR NEW.currency <> OLD.currency OR NEW.price <> OLD.price OR NEW.bought_at <> OLD.bought_at
BEGIN SELECT RAISE(ABORT, 'a purchase can only be redeemed, once'); END;
