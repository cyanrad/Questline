-- Times are Unix milliseconds. XP amounts are thousandths of a point.

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE projects (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL CHECK (length(trim(title)) > 0),
  description TEXT    NOT NULL DEFAULT '',
  importance  INTEGER NOT NULL CHECK (importance BETWEEN 1 AND 5),
  scale       INTEGER CHECK (scale BETWEEN 1 AND 5),
  status      TEXT    NOT NULL CHECK (status IN ('todo', 'blocked', 'in_progress', 'done', 'indefinite')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  CHECK (scale IS NOT NULL OR status = 'indefinite')
);

CREATE TABLE tags (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL COLLATE NOCASE UNIQUE CHECK (length(trim(name)) > 0),
  parent_id  INTEGER REFERENCES tags (id) ON DELETE RESTRICT CHECK (parent_id <> id),
  x          REAL    NOT NULL DEFAULT 0,
  y          REAL    NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX tags_parent ON tags (parent_id);

CREATE TABLE tasks (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id       INTEGER NOT NULL REFERENCES projects (id) ON DELETE RESTRICT,
  title            TEXT    NOT NULL CHECK (length(trim(title)) > 0),
  description      TEXT    NOT NULL DEFAULT '',
  importance       INTEGER NOT NULL CHECK (importance BETWEEN 1 AND 5),
  impedance        INTEGER NOT NULL CHECK (impedance BETWEEN 1 AND 5),
  status           TEXT    NOT NULL CHECK (status IN ('todo', 'blocked', 'in_progress', 'done')),
  expected_minutes INTEGER NOT NULL CHECK (expected_minutes > 0),
  actual_minutes   INTEGER CHECK (actual_minutes > 0),
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  deleted_at       INTEGER,
  CHECK ((status = 'done') = (actual_minutes IS NOT NULL))
);
CREATE INDEX tasks_project ON tasks (project_id, status);

CREATE TABLE task_tags (
  task_id  INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  tag_id   INTEGER NOT NULL REFERENCES tags (id) ON DELETE RESTRICT,
  position INTEGER NOT NULL,
  PRIMARY KEY (task_id, tag_id)
) WITHOUT ROWID;
CREATE INDEX task_tags_tag ON task_tags (tag_id);

CREATE TRIGGER task_tags_limit BEFORE INSERT ON task_tags
WHEN (SELECT count(*) FROM task_tags WHERE task_id = NEW.task_id) >= 3
BEGIN SELECT RAISE(ABORT, 'a task can have at most 3 tags'); END;

-- One row per grant. The partial unique index is what makes double awards impossible.
-- source_part is the level for level-ups and 0 otherwise.
-- basis records the exact inputs, so a later correction can reuse the original tag ancestry.
CREATE TABLE awards (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type TEXT    NOT NULL CHECK (source_type IN ('task', 'project', 'level')),
  source_id   INTEGER NOT NULL,
  source_part INTEGER NOT NULL DEFAULT 0,
  basis       TEXT    NOT NULL DEFAULT '{}',
  granted_at  INTEGER NOT NULL,
  reversed_at INTEGER
);
CREATE UNIQUE INDEX awards_active ON awards (source_type, source_id, source_part) WHERE reversed_at IS NULL;

CREATE TABLE ledger (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  award_id    INTEGER NOT NULL REFERENCES awards (id) ON DELETE RESTRICT,
  currency    TEXT    NOT NULL CHECK (currency IN ('coin', 'gem', 'pearl', 'xp')),
  tag_id      INTEGER REFERENCES tags (id) ON DELETE RESTRICT,
  amount      INTEGER NOT NULL CHECK (amount <> 0),
  reverses_id INTEGER UNIQUE REFERENCES ledger (id) ON DELETE RESTRICT,
  created_at  INTEGER NOT NULL,
  CHECK ((currency = 'xp') = (tag_id IS NOT NULL))
);
CREATE INDEX ledger_award ON ledger (award_id);
CREATE INDEX ledger_balance ON ledger (currency, amount) WHERE currency <> 'xp';
CREATE INDEX ledger_xp ON ledger (tag_id, amount) WHERE currency = 'xp';

CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger
BEGIN SELECT RAISE(ABORT, 'the ledger is append-only'); END;

CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger
BEGIN SELECT RAISE(ABORT, 'the ledger is append-only'); END;

-- INSERT OR REPLACE removes the old row without firing delete triggers, so block it here.
CREATE TRIGGER ledger_no_replace BEFORE INSERT ON ledger
WHEN EXISTS (SELECT 1 FROM ledger WHERE id = NEW.id OR reverses_id = NEW.reverses_id)
BEGIN SELECT RAISE(ABORT, 'the ledger is append-only'); END;

CREATE TRIGGER ledger_exact_reversal BEFORE INSERT ON ledger
WHEN NEW.reverses_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM ledger o
  WHERE o.id = NEW.reverses_id AND o.reverses_id IS NULL AND o.award_id = NEW.award_id
    AND o.currency = NEW.currency AND o.tag_id IS NEW.tag_id AND o.amount = -NEW.amount
)
BEGIN SELECT RAISE(ABORT, 'a reversal must exactly negate its original entry'); END;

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

CREATE TRIGGER awards_reverse_once BEFORE UPDATE ON awards
WHEN OLD.reversed_at IS NOT NULL OR NEW.reversed_at IS NULL OR NEW.id <> OLD.id
  OR NEW.source_type <> OLD.source_type OR NEW.source_id <> OLD.source_id
  OR NEW.source_part <> OLD.source_part OR NEW.basis <> OLD.basis OR NEW.granted_at <> OLD.granted_at
BEGIN SELECT RAISE(ABORT, 'an award can only be reversed, once'); END;
