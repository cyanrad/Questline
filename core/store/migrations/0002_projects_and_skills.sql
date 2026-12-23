-- Deleted projects and skills are hidden, not removed, because the ledger still refers to them.
ALTER TABLE projects ADD COLUMN deleted_at INTEGER;
ALTER TABLE tags ADD COLUMN deleted_at INTEGER;
