-- Every task has a timer that runs while the task is in progress. What it shows is timer_ms, plus the time since
-- timer_since if it is running. Being a moment rather than a count, it keeps running while the app is closed.
ALTER TABLE tasks ADD COLUMN timer_ms INTEGER NOT NULL DEFAULT 0 CHECK (timer_ms >= 0);
ALTER TABLE tasks ADD COLUMN timer_since INTEGER CHECK (timer_since IS NULL OR (status = 'in_progress' AND deleted_at IS NULL));

-- A finished task's timer shows what it really took, so that reopening it carries on from there.
UPDATE tasks SET timer_ms = actual_minutes * 60000 WHERE status = 'done';
