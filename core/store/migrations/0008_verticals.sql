-- Every project belongs to one part of life. Those from before this existed start under Work, until the user says otherwise.
ALTER TABLE projects ADD COLUMN vertical TEXT NOT NULL DEFAULT 'work' CHECK (vertical IN ('life', 'work', 'tech'));
