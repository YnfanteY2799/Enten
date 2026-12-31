-- schema-v20-player-lines.sql · migrations 0044 and 0045 (F123, F44; D-102)
-- Applies on top of the migrations before them. Contract: player.md §3 and §5. Never edit a migration that shipped.

-- ---------- 0044_file_prefs.sql ----------
-- 0044: how a file of the Library that belongs to no series is watched. Contract: docs/reference/player.md §5.
-- An episode goes by its series (`series_prefs`), a video outside the Library by its place (`opened_videos`). NULL: as usual.
CREATE TABLE file_prefs (
  file_id        INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  audio_track    TEXT CHECK (audio_track IS NULL OR json_valid(audio_track)),
  sub_track      TEXT CHECK (sub_track IS NULL OR json_valid(sub_track)),
  speed          REAL CHECK (speed IS NULL OR speed BETWEEN 0.25 AND 4),
  audio_delay_ms INTEGER,
  sub_delay_ms   INTEGER,
  picture        TEXT CHECK (picture IS NULL OR json_valid(picture)),
  updated_at     INTEGER NOT NULL
) STRICT;

-- ---------- 0045_sub_fits.sql ----------
-- 0045: subtitles that were fitted to the sound (F44). Contract: docs/reference/player.md §3, "Subtitles as you like them".
-- JSON [{"lang","title","beside","ms","stretch"}], one for each of the subtitles of this video. An episode has its own too: its series does not get them.
ALTER TABLE file_prefs ADD COLUMN sub_fits TEXT CHECK (sub_fits IS NULL OR json_valid(sub_fits));
ALTER TABLE opened_videos ADD COLUMN sub_fits TEXT CHECK (sub_fits IS NULL OR json_valid(sub_fits));
