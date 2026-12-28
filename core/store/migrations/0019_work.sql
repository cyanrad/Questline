-- The timer of a task only knows how much, and a calendar also has to know when. Each row is one stretch that a
-- timer ran without a break, in milliseconds. What is still running is on the task itself.
CREATE TABLE work (
    id INTEGER PRIMARY KEY,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    since INTEGER NOT NULL,
    until INTEGER NOT NULL CHECK (until > since)
);
CREATE INDEX work_until ON work(until);
