-- The robot makes rooms and themes too, and one thing can take several drawings. A drawing is now a JSON object
-- from the part it shows to its shapes. What takes only one has it under "main".
CREATE TABLE ideas_new (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT    NOT NULL CHECK (kind IN ('reward', 'mastery', 'furniture', 'medal', 'room', 'theme')),
  source     TEXT    NOT NULL,
  content    TEXT    NOT NULL,
  art        TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(art)),
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  approved   INTEGER NOT NULL DEFAULT 0
);
INSERT INTO ideas_new
  SELECT id, kind, source, content, iif(art = '', '{}', json_object('main', art)), created_at, decided_at, approved FROM ideas;
DROP TABLE ideas;
ALTER TABLE ideas_new RENAME TO ideas;

CREATE TABLE creations_new (
  key        TEXT PRIMARY KEY CHECK (key GLOB 'my-*'),
  kind       TEXT NOT NULL CHECK (kind IN ('furniture', 'medal', 'room', 'theme')),
  entry      TEXT NOT NULL,
  art        TEXT NOT NULL CHECK (json_valid(art)),
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
INSERT INTO creations_new SELECT key, kind, entry, json_object('main', art), created_at FROM creations;
DROP TABLE creations;
ALTER TABLE creations_new RENAME TO creations;

CREATE TRIGGER creations_no_delete BEFORE DELETE ON creations
BEGIN SELECT RAISE(ABORT, 'what was approved stays in the catalog'); END;

CREATE TRIGGER creations_no_update BEFORE UPDATE ON creations
BEGIN SELECT RAISE(ABORT, 'what was approved never changes'); END;

CREATE TRIGGER creations_no_replace BEFORE INSERT ON creations
WHEN EXISTS (SELECT 1 FROM creations WHERE key = NEW.key)
BEGIN SELECT RAISE(ABORT, 'what was approved never changes'); END;

-- Conversations with the robot.
CREATE TABLE chats (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT    NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE chat_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id    INTEGER NOT NULL REFERENCES chats (id) ON DELETE RESTRICT,
  role       TEXT    NOT NULL CHECK (role IN ('user', 'robot')),
  -- What was said, thought and made, in order.
  parts      TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(parts)),
  -- Names of the attached files.
  images     TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(images)),
  model      TEXT    NOT NULL DEFAULT '',
  trouble    TEXT    NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  -- Empty while the robot is still at it.
  ended_at   INTEGER
);
CREATE INDEX chat_messages_by_chat ON chat_messages (chat_id, id);

-- Each provider remembers a conversation by itself, up to the last message it took part in.
CREATE TABLE chat_sessions (
  chat_id   INTEGER NOT NULL REFERENCES chats (id) ON DELETE RESTRICT,
  provider  TEXT    NOT NULL,
  session   TEXT    NOT NULL,
  seen      INTEGER NOT NULL,
  PRIMARY KEY (chat_id, provider)
) WITHOUT ROWID;
