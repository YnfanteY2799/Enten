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
