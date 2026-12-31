-- Files the user said are no series (library.md 6.18). They are not matched and not listed until they are put back, or get a series after all.
ALTER TABLE files ADD COLUMN left_out_at INTEGER;
