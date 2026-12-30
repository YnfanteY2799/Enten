-- 0034: finding the opening and the ending by itself (F42). Contract: docs/reference/player.md §3 and §5.
-- What is found goes into skip_markers (0023), as 'aniskip' or 'detected'.

-- Both ends of a file as numbers that stand for their sound (Chromaprint), so that it is read once. They can be made again.
-- A row counts while size and date are those of the file.
CREATE TABLE sound_prints (
  file_id     INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  size_bytes  INTEGER NOT NULL,
  mtime       INTEGER NOT NULL,
  head        BLOB NOT NULL,             -- 32 bits each, the lowest byte first
  tail        BLOB NOT NULL,
  tail_from_s REAL NOT NULL
) STRICT;

-- What the user said of a part that was found by its sound. It counts for every part of the series that is about as long.
CREATE TABLE skip_verdicts (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  type      TEXT NOT NULL CHECK (type IN ('op','ed')),
  length_s  REAL NOT NULL,
  yes       INTEGER NOT NULL CHECK (yes IN (0, 1)),
  PRIMARY KEY (series_id, type, length_s)
) STRICT;

-- When AniSkip was asked for an episode, so that it is not asked again for a while.
CREATE TABLE skip_lookups (
  unit_id    INTEGER PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
  duration_s REAL NOT NULL,              -- of the file: another release can be cut differently
  looked_at  INTEGER NOT NULL
) STRICT;
