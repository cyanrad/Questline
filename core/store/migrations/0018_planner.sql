-- A session follows its task, including edits to its title, project and status.
-- Other blocks are independent of the reward ledger. Dates and minutes are local wall time.
CREATE TABLE planner_revision (version INTEGER NOT NULL);
INSERT INTO planner_revision VALUES (0);

CREATE TABLE time_blocks (
    id TEXT PRIMARY KEY NOT NULL,
    day TEXT NOT NULL,
    start INTEGER NOT NULL CHECK(start BETWEEN 0 AND 1435 AND start % 5 = 0),
    minutes INTEGER NOT NULL CHECK(minutes > 0 AND minutes % 5 = 0 AND start + minutes <= 1440),
    task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    note TEXT NOT NULL,
    color TEXT NOT NULL,
    checkable INTEGER NOT NULL,
    checked INTEGER NOT NULL CHECK(NOT checked OR checkable),
    series TEXT NOT NULL,
    cron TEXT NOT NULL,
    until_day TEXT NOT NULL,
    minimum INTEGER NOT NULL,
    origin TEXT NOT NULL,
    skipped INTEGER NOT NULL
);
CREATE INDEX time_blocks_day ON time_blocks(day);
CREATE INDEX time_blocks_task ON time_blocks(task_id) WHERE task_id IS NOT NULL;
CREATE INDEX time_blocks_origin ON time_blocks(origin) WHERE origin <> '';
CREATE INDEX time_blocks_rules ON time_blocks(series) WHERE cron <> '';

CREATE TRIGGER time_blocks_for_deleted_task AFTER UPDATE OF deleted_at ON tasks
WHEN NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND EXISTS(SELECT 1 FROM time_blocks WHERE task_id = NEW.id)
BEGIN
    DELETE FROM time_blocks WHERE task_id = NEW.id;
    UPDATE planner_revision SET version = version + 1;
END;
