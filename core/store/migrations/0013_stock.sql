-- What is left of everything bought: minutes of a reward that buys time, and pieces of one that doesn't.
-- Buying adds to it, and the user corrects it as they use it up. It takes the place of redeeming purchases one by one.
CREATE TABLE stock (
  reward_id INTEGER NOT NULL REFERENCES rewards (id) ON DELETE RESTRICT,
  type      TEXT    NOT NULL CHECK (type IN ('time', 'item')),
  amount    INTEGER NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (reward_id, type)
) WITHOUT ROWID;

INSERT INTO stock (reward_id, type, amount)
  SELECT reward_id, type, sum(coalesce(minutes, 1)) FROM purchases
  WHERE redeemed_at IS NULL AND reward_id IS NOT NULL GROUP BY reward_id, type;
