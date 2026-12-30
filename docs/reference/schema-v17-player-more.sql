-- schema-v17-player-more.sql · migrations 0034 and 0035 (F42, F123; D-95)
-- Applies on top of 0001–0033. Contract: player.md §3 and §5. Never edit a migration that shipped.

-- ---------- 0034_skip_finding.sql ----------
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

-- ---------- 0035_file_delays.sql ----------
-- 0035: subtitles that come too early or too late in one file only. Contract: docs/reference/player.md §3, "Extras".
-- series_prefs.sub_delay_ms (0024) counts for every other file of the series.
CREATE TABLE file_delays (
  file_id      INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  sub_delay_ms INTEGER NOT NULL          -- more: later. 0 counts too: this file is right and the others are not
) STRICT;
