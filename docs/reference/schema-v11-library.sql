-- schema-v11-library.sql · migration 0018 (Milestone 08, docs v1.17; D-76, D-77)
-- Applies on top of 0001–0017. Contract: library.md. Never edit a migration that shipped.

-- ── what a download is for ──────────────────────────────────────────────
-- The series it was got for. Without one, filing matches the release name (F2).
ALTER TABLE torrents ADD COLUMN series_id INTEGER REFERENCES series(id) ON DELETE SET NULL;
ALTER TABLE http_transfers ADD COLUMN series_id INTEGER REFERENCES series(id) ON DELETE SET NULL;
-- Share after it finishes: NULL follows downloads.shareWhenDone, 0 never, 1 always.
ALTER TABLE torrents ADD COLUMN share INTEGER CHECK (share IS NULL OR share IN (0, 1));

-- ── files ───────────────────────────────────────────────────────────────
-- Which file of which torrent this is. Sharing reads the torrent's bytes from files.path through it (D-76).
ALTER TABLE files ADD COLUMN torrent_file_id INTEGER REFERENCES torrent_files(id) ON DELETE SET NULL;
-- The last unit in a file that holds several ("E01-E02"). unit_id is the first. NULL for one unit.
ALTER TABLE files ADD COLUMN unit_to REAL;
-- When a scan first failed to find it, or while filing has not moved it here yet. NULL while it is there.
-- A missing file keeps its row.
ALTER TABLE files ADD COLUMN missing_at INTEGER;
-- Where a direct download ended up.
ALTER TABLE http_transfers ADD COLUMN file_id INTEGER REFERENCES files(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX files_torrent_file ON files(torrent_file_id) WHERE torrent_file_id IS NOT NULL;
CREATE INDEX files_unmatched ON files(path) WHERE series_id IS NULL;

-- ── progress ────────────────────────────────────────────────────────────
-- F160: the picture of the exact stop point, relative to <app data>/images. NULL when there is none.
ALTER TABLE progress ADD COLUMN frame_path TEXT;

-- ── per series ──────────────────────────────────────────────────────────
-- F124 "Open with": the player for this series. No row, or NULL, follows player.external.
CREATE TABLE series_prefs (
  series_id    INTEGER PRIMARY KEY REFERENCES series(id) ON DELETE CASCADE,
  player_kind  TEXT CHECK (player_kind IS NULL OR player_kind IN ('mpv','vlc','mpc-hc','potplayer','iina','custom')),
  updated_at   INTEGER NOT NULL
) STRICT;

-- F67 Plan to Watch / Read: the user's own order. "Planned" itself is library_items.list_status = 'planning'.
CREATE TABLE plan_order (
  series_id  INTEGER PRIMARY KEY REFERENCES series(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  starred    INTEGER NOT NULL DEFAULT 0 CHECK (starred IN (0, 1))
) STRICT;

-- ── favorites (D-67) ────────────────────────────────────────────────────
-- M08 writes only kind = 'series'. The rest of F157 needs no new table. library_items.favourite is no longer read.
CREATE TABLE favorites (
  mode           TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  kind           TEXT NOT NULL CHECK (kind IN ('series','character','studio','staff','author')),
  ref            INTEGER NOT NULL,           -- series.id or people.id
  position       INTEGER NOT NULL DEFAULT 0,
  synced_anilist INTEGER,
  synced_mal     INTEGER,
  created_at     INTEGER NOT NULL,
  PRIMARY KEY (mode, kind, ref),
  CHECK (kind <> 'studio' OR mode = 'anime')
) STRICT;

-- ── people (F149, D-66) ─────────────────────────────────────────────────
-- Following a person and its alerts (people_follows) come with M09.
CREATE TABLE people (
  id           INTEGER PRIMARY KEY,
  mode         TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  kind         TEXT NOT NULL CHECK (kind IN ('studio','staff','author','artist','character','va')),
  anilist_id   INTEGER,
  mal_id       INTEGER,
  name         TEXT NOT NULL,
  name_native  TEXT,
  role         TEXT,
  bio          TEXT,
  fetched_at   INTEGER,
  -- With mode: the same person can write a manga and direct an anime, and the modes never mix.
  UNIQUE (mode, kind, anilist_id)
) STRICT;

CREATE TABLE people_credits (
  person_id    INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  series_id    INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  role         TEXT NOT NULL,
  character_id INTEGER REFERENCES people(id) ON DELETE SET NULL,
  position     INTEGER NOT NULL DEFAULT 0
) STRICT;
-- A voice actor can have two characters in one series.
CREATE UNIQUE INDEX people_credits_once ON people_credits(person_id, series_id, role, ifnull(character_id, 0));
CREATE INDEX people_credits_series ON people_credits(series_id, position);
