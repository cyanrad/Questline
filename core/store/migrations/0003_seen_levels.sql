-- The level of each skill that the user has already been shown on the skill tree.
ALTER TABLE tags ADD COLUMN seen_level INTEGER NOT NULL DEFAULT 0;

-- Levels from before this existed have been seen.
UPDATE tags SET seen_level = coalesce((
  SELECT max(source_part) FROM awards WHERE source_type = 'level' AND source_id = tags.id AND reversed_at IS NULL
), 0);
