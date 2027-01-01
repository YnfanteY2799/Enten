-- schema-v16-library-twelve.sql · migrations 0026–0033 (Milestone 08; D-93)
-- Applies on top of 0001–0024 (0025 belongs to M19). Contract: library.md §6.14. Never edit a migration that shipped.

-- ---------- 0026_file_media.sql ----------
-- D-93: what a file is and whether all of it is there, as far as Enten looked. A row counts while the size and date are
-- those of the file.
CREATE TABLE file_media (
  file_id INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  size_bytes INTEGER NOT NULL,
  mtime INTEGER NOT NULL,
  looked_at INTEGER NOT NULL,
  -- `unread`: a kind of file Enten cannot look into.
  whole TEXT NOT NULL CHECK (whole IN ('ok', 'broken', 'cut', 'holes', 'unread')),
  error TEXT,
  duration_s REAL,
  width INTEGER,
  height INTEGER,
  codec TEXT,
  depth INTEGER,
  hdr TEXT,
  audio TEXT NOT NULL DEFAULT '[]',
  subs TEXT NOT NULL DEFAULT '[]',
  -- The user said that it is fine as it is.
  fine_at INTEGER
) STRICT;

-- ---------- 0027_series_parts.sql ----------
-- D-93: AniList entries that are one series here, and series that hold another one on disk. Every row says where the
-- numbers of `from_id` belong, so that the files that come later go there too.
CREATE TABLE series_parts (
  id             INTEGER PRIMARY KEY,
  kind           TEXT NOT NULL CHECK (kind IN ('merge', 'split')),
  from_id        INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  into_id        INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  -- The kind that is counted: 'episode', 'chapter' or 'volume'.
  unit           TEXT NOT NULL CHECK (unit IN ('episode', 'chapter', 'volume')),
  -- merge: the first and last number they have in `into_id`. split: the ones they had in `from_id`. No `last`: to the end.
  first          REAL NOT NULL,
  last           REAL,
  -- Added to a number of `from_id`.
  shift          INTEGER NOT NULL,
  shift_volumes  INTEGER NOT NULL DEFAULT 0,
  shift_specials INTEGER NOT NULL DEFAULT 0,
  -- merge: what AniList says of `into_id` alone.
  own            TEXT CHECK (own IS NULL OR json_valid(own)),
  created_at     INTEGER NOT NULL,
  CHECK (from_id <> into_id)
) STRICT;
CREATE UNIQUE INDEX series_parts_merged ON series_parts(from_id) WHERE kind = 'merge';
CREATE INDEX series_parts_from ON series_parts(from_id);
CREATE INDEX series_parts_into ON series_parts(into_id);

-- ---------- 0028_hidden_categories.sql ----------
-- 0028: categories that stay out of sight until the PIN or Windows Hello. docs/reference/library.md §6.14, "Hidden categories".

ALTER TABLE collections ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1));

-- The series nobody is to see now. Every list of the library leaves them out. `veil` is written by library/hidden.rs.
CREATE VIEW veiled AS
SELECT ci.series_id FROM collection_items ci JOIN collections c ON c.id = ci.collection_id
WHERE c.hidden = 1 AND EXISTS (SELECT 1 FROM app_state WHERE key = 'veil' AND value = '1');

-- ---------- 0029_rewatches.sql ----------
-- 0029: seen again, and how it was before. docs/reference/library.md §6.14, "Watched again".

CREATE TABLE rewatches (                 -- one row each time a series is begun again; library_items.repeat_count is how often it was finished again
  id          INTEGER PRIMARY KEY,
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  started_at  INTEGER NOT NULL,
  finished_at INTEGER,                   -- NULL: going on
  before      TEXT NOT NULL CHECK (json_valid(before))   -- { status, units: [{ unit, positionS, page, pages, fraction, completed, completedAt, updatedAt }] }
) STRICT;
CREATE UNIQUE INDEX rewatches_open ON rewatches(series_id) WHERE finished_at IS NULL;
CREATE INDEX rewatches_series ON rewatches(series_id, started_at);

-- What was done before the series was begun again. It still counts as done in the numbers and in an export.
CREATE VIEW done_before AS
SELECT r.series_id, j.value ->> 'unit' AS unit_id, j.value ->> 'completedAt' AS completed_at
FROM rewatches r, json_each(r.before, '$.units') j
WHERE r.finished_at IS NULL AND j.value ->> 'completed' = 1;

-- ---------- 0030_placements.sql ----------
-- 0030: where a special or an OVA goes. docs/reference/library.md §6.14, "Specials and OVAs in their place".

CREATE TABLE placements (
  id        INTEGER PRIMARY KEY,
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,          -- the series it goes in
  after     REAL NOT NULL CHECK (after >= 0),                                  -- the episode, chapter or volume before it; 0: before the first
  unit_id   INTEGER UNIQUE REFERENCES units(id) ON DELETE CASCADE,             -- a special of that series, or
  guest_id  INTEGER UNIQUE REFERENCES series(id) ON DELETE CASCADE,            -- another series
  CHECK ((unit_id IS NULL) <> (guest_id IS NULL)),
  CHECK (guest_id IS NULL OR guest_id <> series_id)
) STRICT;
CREATE INDEX placements_series ON placements(series_id, after);

-- ---------- 0031_cleanup_rules.sql ----------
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

-- ---------- 0032_play_queue.sql ----------
-- 0032: the play queue. docs/reference/library.md §6.14, "Play queue".

CREATE TABLE play_queue (
  unit_id  INTEGER PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  added_at INTEGER NOT NULL
) STRICT;

-- What was watched leaves it, whoever says so.
CREATE TRIGGER play_queue_done AFTER INSERT ON progress WHEN NEW.completed = 1
BEGIN
  DELETE FROM play_queue WHERE unit_id = NEW.unit_id;
END;
CREATE TRIGGER play_queue_done_now AFTER UPDATE OF completed ON progress WHEN NEW.completed = 1 AND OLD.completed = 0
BEGIN
  DELETE FROM play_queue WHERE unit_id = NEW.unit_id;
END;
-- One that was watched before, and now again.
CREATE TRIGGER play_queue_again AFTER INSERT ON history WHEN NEW.event = 'completed'
BEGIN
  DELETE FROM play_queue WHERE unit_id = NEW.unit_id;
END;

-- ---------- 0033_file_frames.sql ----------
-- 0033: a picture out of each video. docs/reference/library.md §6.14, "Pictures of the episodes".

CREATE TABLE file_frames (              -- the picture itself is in images/frames. A row counts while size and date are those of the file
  file_id    INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  size_bytes INTEGER NOT NULL,
  mtime      INTEGER NOT NULL,
  found      INTEGER NOT NULL CHECK (found IN (0, 1))                          -- 0: there is none to be had
) STRICT;
