-- The picture of a reward is only for show, so the lock doesn't hold it. A change of anything else, or of the
-- time that the lock counts from, is refused as before.
DROP TRIGGER rewards_locked_update;
CREATE TRIGGER rewards_locked_update BEFORE UPDATE ON rewards
WHEN OLD.changed_at + 604800000 > CAST(unixepoch('subsec') * 1000 AS INTEGER) AND (
  NEW.id <> OLD.id OR NEW.title <> OLD.title OR NEW.type <> OLD.type OR NEW.target IS NOT OLD.target
  OR NEW.minutes IS NOT OLD.minutes OR NEW.currency <> OLD.currency OR NEW.price <> OLD.price
  OR NEW.created_at <> OLD.created_at OR NEW.changed_at <> OLD.changed_at OR NEW.archived_at IS NOT OLD.archived_at
)
BEGIN SELECT RAISE(ABORT, 'this reward is locked for 7 days after every change'); END;

DROP TRIGGER rewards_update_now;
CREATE TRIGGER rewards_update_now BEFORE UPDATE ON rewards
WHEN abs(NEW.changed_at - CAST(unixepoch('subsec') * 1000 AS INTEGER)) > 60000 AND (
  NEW.id <> OLD.id OR NEW.title <> OLD.title OR NEW.type <> OLD.type OR NEW.target IS NOT OLD.target
  OR NEW.minutes IS NOT OLD.minutes OR NEW.currency <> OLD.currency OR NEW.price <> OLD.price
  OR NEW.created_at <> OLD.created_at OR NEW.changed_at <> OLD.changed_at OR NEW.archived_at IS NOT OLD.archived_at
)
BEGIN SELECT RAISE(ABORT, 'a reward must record when it was really changed'); END;
