-- 0031: rules that clean up what was watched. docs/reference/library.md §6.14, "Cleanup rules".

CREATE TABLE cleanup_rules (            -- of a series, of a category, or of the whole mode when neither is there
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  series_id     INTEGER UNIQUE REFERENCES series(id) ON DELETE CASCADE,
  collection_id INTEGER UNIQUE REFERENCES collections(id) ON DELETE CASCADE,
  never         INTEGER NOT NULL DEFAULT 0 CHECK (never IN (0, 1)),            -- nothing of it goes, whatever a wider rule says
  days          INTEGER NOT NULL DEFAULT 7 CHECK (days BETWEEN 0 AND 3650),    -- after it was watched
  keep          INTEGER NOT NULL DEFAULT 2 CHECK (keep BETWEEN 0 AND 999),     -- the last ones watched stay
  CHECK (series_id IS NULL OR collection_id IS NULL)
) STRICT;
CREATE UNIQUE INDEX cleanup_rules_mode ON cleanup_rules(mode) WHERE series_id IS NULL AND collection_id IS NULL;

CREATE TABLE cleaned_files (            -- what they sent to the recycle bin, for the weekly note
  id        INTEGER PRIMARY KEY,
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  bytes     INTEGER NOT NULL,
  at        INTEGER NOT NULL,
  told      INTEGER NOT NULL DEFAULT 0 CHECK (told IN (0, 1))
) STRICT;
CREATE INDEX cleaned_files_series ON cleaned_files(series_id);

-- A file that came after its episode was watched is there to be watched again: its days count from when it came.
-- NULL: it was here before this.
ALTER TABLE files ADD COLUMN added_at INTEGER;
CREATE TRIGGER files_added AFTER INSERT ON files WHEN NEW.added_at IS NULL
BEGIN
  UPDATE files SET added_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE id = NEW.id;
END;
