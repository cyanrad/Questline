-- The color the user chose for a skill. An empty one follows its parent, or its place among the roots.
ALTER TABLE tags ADD COLUMN color TEXT NOT NULL DEFAULT '' CHECK (color IN (
  '', 'red', 'orange', 'yellow', 'lime', 'green', 'teal', 'sky', 'blue', 'violet', 'magenta', 'pink', 'silver'
));
