-- The save of the dungeon game. The game is worked out by the client, and all that happens here is keeping it.
-- Each version says which one it continues, which is how two devices that played apart are noticed.
CREATE TABLE dungeon_saves (
  number   INTEGER PRIMARY KEY,
  id       TEXT    NOT NULL UNIQUE,
  base     TEXT    NOT NULL,
  device   TEXT    NOT NULL,
  data     TEXT    NOT NULL,
  saved_at INTEGER NOT NULL
);
