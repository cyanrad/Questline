-- Rewards and restrictors are part of the program now. Nobody makes, changes or removes one any more, so there is
-- nothing left to lock. Every restrictor that was made goes, and so does what the robot suggested.
DROP TRIGGER restrictors_keep_reward;
DROP TRIGGER restrictors_credit;
DROP TABLE restrictors;
DROP TRIGGER rewards_locked_update;
DROP TRIGGER rewards_locked_delete;
DROP TRIGGER rewards_insert_now;
DROP TRIGGER rewards_update_now;
DELETE FROM ideas WHERE kind IN ('reward', 'restrictor');

-- What a reward is called in core/rewards/rewards.json. One without a key is from before, and is only still here
-- because something of it may be left.
ALTER TABLE rewards ADD COLUMN key TEXT;
CREATE UNIQUE INDEX rewards_by_key ON rewards (key) WHERE key IS NOT NULL;

-- Time that was bought stays bought. Until now it was taken a few seconds ahead, and that goes back.
UPDATE access_time SET remaining = remaining + max(0, paid_until - CAST(unixepoch('subsec') * 1000 AS INTEGER));
ALTER TABLE access_time DROP COLUMN paid_until;

-- When the time of a reward was used, or was free. Spans of one reward never overlap, so what two devices did at
-- once counts once, and hearing about the same minute again costs nothing.
CREATE TABLE used_time (
  reward_id  INTEGER NOT NULL REFERENCES rewards (id),
  started_at INTEGER NOT NULL,
  ended_at   INTEGER NOT NULL CHECK (ended_at > started_at),
  PRIMARY KEY (reward_id, started_at)
) WITHOUT ROWID;
