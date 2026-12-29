-- Conversations about the calendar have a list of their own.
ALTER TABLE chats ADD COLUMN about TEXT NOT NULL DEFAULT 'robot';

-- What the agent did to the calendar, or would like to do.
CREATE TABLE plans (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id    INTEGER NOT NULL REFERENCES chats (id) ON DELETE RESTRICT,
  -- A plan that is open waits for the user. Another one can take its place before they decide.
  status     TEXT    NOT NULL CHECK (status IN ('open', 'done', 'discarded', 'replaced')),
  -- What it changes, for people to read.
  lines      TEXT    NOT NULL CHECK (json_valid(lines)),
  -- The changes, and those that take them back. The latter also tell whether the calendar is still as it was.
  changes    TEXT    NOT NULL CHECK (json_valid(changes)),
  inverse    TEXT    NOT NULL CHECK (json_valid(inverse)),
  created_at INTEGER NOT NULL,
  -- Empty if there was nothing to decide.
  decided_at INTEGER
);
CREATE INDEX plans_by_chat ON plans (chat_id, id);
