-- schema-v15-player.sql · migration 0023 (Milestone 18; D-92)
-- Applies on top of 0001–0022. Contract: player.md §5. Never edit a migration that shipped.


-- "Open with" can also say Enten, and what was picked is remembered. SQLite cannot change a CHECK, so the table is made again.
CREATE TABLE series_prefs_new (
  series_id    INTEGER PRIMARY KEY REFERENCES series(id) ON DELETE CASCADE,
  player_kind  TEXT CHECK (player_kind IS NULL OR player_kind IN ('enten','mpv','vlc','mpc-hc','potplayer','iina','custom')),
  -- {"lang","title"} or {"off":true}. NULL: nothing was picked.
  audio_track  TEXT CHECK (audio_track IS NULL OR json_valid(audio_track)),
  sub_track    TEXT CHECK (sub_track IS NULL OR json_valid(sub_track)),
  updated_at   INTEGER NOT NULL
) STRICT;
INSERT INTO series_prefs_new (series_id, player_kind, updated_at) SELECT series_id, player_kind, updated_at FROM series_prefs;
DROP TABLE series_prefs;
ALTER TABLE series_prefs_new RENAME TO series_prefs;

-- F42. M18 writes only origin = 'user'; what the chapters of a file say is read from the file.
CREATE TABLE skip_markers (
  id         INTEGER PRIMARY KEY,
  unit_id    INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('op','ed','recap','mixed-op','mixed-ed')),
  start_s    REAL NOT NULL,
  end_s      REAL NOT NULL CHECK (end_s > start_s),
  origin     TEXT NOT NULL CHECK (origin IN ('chapters','user','aniskip','detected')),
  confirmed  INTEGER NOT NULL DEFAULT 0,
  fetched_at INTEGER NOT NULL
) STRICT;
CREATE INDEX skip_markers_unit ON skip_markers(unit_id, type);

-- Videos outside the Library: where each was left. Only the 200 opened last are kept.
CREATE TABLE opened_videos (
  path_key    TEXT PRIMARY KEY,
  position_s  REAL NOT NULL DEFAULT 0,
  duration_s  REAL,
  audio_track TEXT CHECK (audio_track IS NULL OR json_valid(audio_track)),
  sub_track   TEXT CHECK (sub_track IS NULL OR json_valid(sub_track)),
  opened_at   INTEGER NOT NULL
) STRICT;
