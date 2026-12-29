-- What a task took is the time that the calendar has for it, unless the user says otherwise. Timers are gone. What they
-- measured stays where it is, in timer_ms and in work, but nothing reads it any more.
UPDATE tasks SET timer_ms = timer_ms + max(0, CAST(unixepoch('subsec') * 1000 AS INTEGER) - timer_since), timer_since = NULL
  WHERE timer_since IS NOT NULL;

-- What the user says an unfinished task took so far.
ALTER TABLE tasks ADD COLUMN spent_minutes INTEGER CHECK (spent_minutes IS NULL OR (spent_minutes > 0 AND status <> 'done'));
-- The local moment, such as 2026-12-29T14:30, up to which the calendar counts for a finished task. Without it the user
-- said what it took. That goes for everything finished until now, so nothing that was earned changes.
ALTER TABLE tasks ADD COLUMN counted_until TEXT CHECK (counted_until IS NULL OR status = 'done');
