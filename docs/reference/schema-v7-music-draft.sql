-- Draft (docs v1.6, RC-11; v1.12: profiles removed, D-55): music (F80) and playlists (F81). Not a migration yet.
-- Single user: no profile_id anywhere. (This file was schema-v7-profiles-music-draft.sql until v1.11.)

CREATE TABLE music_themes (
  id INTEGER PRIMARY KEY, series_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('OP','ED','IN','OST')),
  sequence INTEGER NOT NULL, season INTEGER NOT NULL DEFAULT 1, title TEXT NOT NULL, artists TEXT NOT NULL,
  ep_from INTEGER, ep_to INTEGER, album TEXT, duration_s INTEGER, nsfw INTEGER NOT NULL DEFAULT 0, spoiler INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL CHECK (source IN ('animethemes','musicbrainz','user','files')), external_slug TEXT, fetched_at INTEGER
);
CREATE TABLE music_local (            -- where a theme sits in the user's own files
  theme_id INTEGER NOT NULL REFERENCES music_themes(id) ON DELETE CASCADE, file_id INTEGER NOT NULL,
  start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, method TEXT NOT NULL CHECK (method IN ('chapters','audio_match','user')),
  PRIMARY KEY (theme_id, file_id)
);
CREATE TABLE playlists (id INTEGER PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE playlist_items (playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE, theme_id INTEGER NOT NULL, pos INTEGER NOT NULL, PRIMARY KEY (playlist_id, pos));
CREATE TABLE theme_likes (theme_id INTEGER NOT NULL PRIMARY KEY);
