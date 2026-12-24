-- Two more things to pay for: opening a chest and claiming a mastery reward.
CREATE TABLE awards_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type TEXT    NOT NULL CHECK (source_type IN (
    'task', 'project', 'level', 'purchase', 'unlock', 'pursuit', 'skill', 'chest', 'mastery'
  )),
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

-- Only what was earned can be taken back. Whatever was paid for is final.
CREATE TRIGGER awards_reverse_once BEFORE UPDATE ON awards
WHEN OLD.source_type NOT IN ('task', 'project', 'level')
  OR OLD.reversed_at IS NOT NULL OR NEW.reversed_at IS NULL OR NEW.id <> OLD.id
  OR NEW.source_type <> OLD.source_type OR NEW.source_id <> OLD.source_id
  OR NEW.source_part <> OLD.source_part OR NEW.basis <> OLD.basis OR NEW.granted_at <> OLD.granted_at
BEGIN SELECT RAISE(ABORT, 'an award can only be reversed, once'); END;

-- Things to redeem now also come out of chests and from mastering a skill, and those were never on the market.
CREATE TABLE purchases_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  origin      TEXT    NOT NULL CHECK (origin IN ('market', 'chest', 'mastery')),
  reward_id   INTEGER REFERENCES rewards (id) ON DELETE RESTRICT,
  title       TEXT    NOT NULL,
  icon        TEXT    NOT NULL,
  type        TEXT    NOT NULL,
  target      TEXT,
  minutes     INTEGER,
  currency    TEXT    NOT NULL,
  -- What was paid for this very thing. What comes out of a chest was paid for with the chest.
  price       INTEGER NOT NULL CHECK (price > 0 OR origin = 'chest'),
  bought_at   INTEGER NOT NULL,
  redeemed_at INTEGER,
  CHECK ((origin = 'mastery') = (reward_id IS NULL))
);
INSERT INTO purchases_new
  SELECT id, 'market', reward_id, title, icon, type, target, minutes, currency, price, bought_at, redeemed_at FROM purchases;
DROP TABLE purchases;
ALTER TABLE purchases_new RENAME TO purchases;
CREATE INDEX purchases_open ON purchases (reward_id) WHERE redeemed_at IS NULL;

CREATE TRIGGER purchases_no_delete BEFORE DELETE ON purchases
BEGIN SELECT RAISE(ABORT, 'purchases are permanent'); END;

CREATE TRIGGER purchases_no_replace BEFORE INSERT ON purchases
WHEN EXISTS (SELECT 1 FROM purchases WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'purchases are permanent'); END;

CREATE TRIGGER purchases_redeem_once BEFORE UPDATE ON purchases
WHEN OLD.redeemed_at IS NOT NULL OR NEW.redeemed_at IS NULL OR NEW.id <> OLD.id OR NEW.origin <> OLD.origin
  OR NEW.reward_id IS NOT OLD.reward_id
  OR NEW.title <> OLD.title OR NEW.icon <> OLD.icon OR NEW.type <> OLD.type OR NEW.target IS NOT OLD.target
  OR NEW.minutes IS NOT OLD.minutes OR NEW.currency <> OLD.currency OR NEW.price <> OLD.price OR NEW.bought_at <> OLD.bought_at
BEGIN SELECT RAISE(ABORT, 'a purchase can only be redeemed, once'); END;

-- What a skill gives back once it reaches a level. The user approved each of them, and can claim it once.
CREATE TABLE masteries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tag_id     INTEGER NOT NULL REFERENCES tags (id) ON DELETE RESTRICT,
  level      INTEGER NOT NULL CHECK (level > 0),
  title      TEXT    NOT NULL CHECK (length(trim(title)) > 0),
  icon       TEXT    NOT NULL,
  type       TEXT    NOT NULL CHECK (type IN ('playtime', 'gear', 'access', 'keepsake')),
  minutes    INTEGER CHECK (minutes > 0),
  pearls     INTEGER NOT NULL CHECK (pearls > 0),
  gems       INTEGER NOT NULL CHECK (gems >= 0),
  created_at INTEGER NOT NULL,
  claimed_at INTEGER,
  removed_at INTEGER,
  CHECK ((type = 'gear') = (gems > 0)),
  CHECK (minutes IS NULL OR type = 'playtime'),
  CHECK (claimed_at IS NULL OR removed_at IS NULL)
);

CREATE TRIGGER masteries_no_delete BEFORE DELETE ON masteries
BEGIN SELECT RAISE(ABORT, 'mastery rewards are permanent'); END;

CREATE TRIGGER masteries_insert_now BEFORE INSERT ON masteries
WHEN NEW.claimed_at IS NOT NULL OR NEW.removed_at IS NOT NULL OR EXISTS (SELECT 1 FROM masteries WHERE id = NEW.id)
  OR abs(NEW.created_at - CAST(unixepoch('subsec') * 1000 AS INTEGER)) > 60000
BEGIN SELECT RAISE(ABORT, 'a mastery reward starts unclaimed'); END;

-- It never changes. It can be claimed once, or removed once it isn't locked any more.
-- 604800000 is 7 days in milliseconds, and a test keeps it equal to config.RewardLock.
CREATE TRIGGER masteries_settle_once BEFORE UPDATE ON masteries
WHEN OLD.claimed_at IS NOT NULL OR OLD.removed_at IS NOT NULL OR (NEW.claimed_at IS NULL AND NEW.removed_at IS NULL)
  OR (NEW.removed_at IS NOT NULL AND OLD.created_at + 604800000 > CAST(unixepoch('subsec') * 1000 AS INTEGER))
  OR NEW.id <> OLD.id OR NEW.tag_id <> OLD.tag_id OR NEW.level <> OLD.level OR NEW.title <> OLD.title OR NEW.icon <> OLD.icon
  OR NEW.type <> OLD.type OR NEW.minutes IS NOT OLD.minutes OR NEW.pearls <> OLD.pearls OR NEW.gems <> OLD.gems
  OR NEW.created_at <> OLD.created_at
BEGIN SELECT RAISE(ABORT, 'a mastery reward can only be claimed, or removed after 7 days'); END;

-- Every chest ever opened. What was in it is decided and written down before the lid moves.
CREATE TABLE chests (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  price     INTEGER NOT NULL CHECK (price > 0),
  rarity    TEXT    NOT NULL CHECK (rarity IN ('common', 'rare', 'epic', 'legendary')),
  kind      TEXT    NOT NULL CHECK (kind IN ('reward', 'furniture', 'medal', 'theme')),
  item      TEXT    NOT NULL,
  opened_at INTEGER NOT NULL
);

CREATE TRIGGER chests_no_delete BEFORE DELETE ON chests
BEGIN SELECT RAISE(ABORT, 'a chest stays opened'); END;

CREATE TRIGGER chests_no_update BEFORE UPDATE ON chests
BEGIN SELECT RAISE(ABORT, 'a chest stays opened'); END;

CREATE TRIGGER chests_no_replace BEFORE INSERT ON chests
WHEN EXISTS (SELECT 1 FROM chests WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'a chest stays opened'); END;

-- What is cheaper for a day or a week. Starts is the first day of it, as YYYY-MM-DD where the user is.
CREATE TABLE offers (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  period   TEXT    NOT NULL CHECK (period IN ('day', 'week')),
  starts   TEXT    NOT NULL,
  slot     INTEGER NOT NULL,
  kind     TEXT    NOT NULL,
  item     TEXT    NOT NULL,
  percent  INTEGER NOT NULL CHECK (percent BETWEEN 1 AND 90),
  taken_at INTEGER,
  UNIQUE (period, starts, slot)
);

CREATE TRIGGER offers_no_delete BEFORE DELETE ON offers
BEGIN SELECT RAISE(ABORT, 'offers are permanent'); END;

CREATE TRIGGER offers_no_replace BEFORE INSERT ON offers
WHEN EXISTS (SELECT 1 FROM offers WHERE id = NEW.id OR (period = NEW.period AND starts = NEW.starts AND slot = NEW.slot))
BEGIN SELECT RAISE(ABORT, 'offers are permanent'); END;

CREATE TRIGGER offers_take_once BEFORE UPDATE ON offers
WHEN OLD.taken_at IS NOT NULL OR NEW.taken_at IS NULL OR NEW.id <> OLD.id OR NEW.period <> OLD.period OR NEW.starts <> OLD.starts
  OR NEW.slot <> OLD.slot OR NEW.kind <> OLD.kind OR NEW.item <> OLD.item OR NEW.percent <> OLD.percent
BEGIN SELECT RAISE(ABORT, 'an offer can only be taken, once'); END;

-- What the agent came up with. None of it means anything until the user approves it.
CREATE TABLE ideas (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT    NOT NULL CHECK (kind IN ('reward', 'mastery', 'furniture', 'medal')),
  source     TEXT    NOT NULL,
  content    TEXT    NOT NULL,
  -- The finished drawing, for what has one.
  art        TEXT    NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  approved   INTEGER NOT NULL DEFAULT 0
);

-- Furniture and medals the user approved. They join the built-in catalog.
CREATE TABLE creations (
  key        TEXT PRIMARY KEY CHECK (key GLOB 'my-*'),
  kind       TEXT NOT NULL CHECK (kind IN ('furniture', 'medal')),
  entry      TEXT NOT NULL,
  art        TEXT NOT NULL CHECK (length(art) > 0),
  created_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TRIGGER creations_no_delete BEFORE DELETE ON creations
BEGIN SELECT RAISE(ABORT, 'what was approved stays in the catalog'); END;

CREATE TRIGGER creations_no_update BEFORE UPDATE ON creations
BEGIN SELECT RAISE(ABORT, 'what was approved never changes'); END;

CREATE TRIGGER creations_no_replace BEFORE INSERT ON creations
WHEN EXISTS (SELECT 1 FROM creations WHERE key = NEW.key)
BEGIN SELECT RAISE(ABORT, 'what was approved never changes'); END;
