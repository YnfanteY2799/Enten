-- Draft (docs v1.6, RC-11): profiles (F63), music (F80) and playlists (F81). Not a migration yet.
-- Progress, follows, rules, history and playlists also gain profile_id INTEGER NOT NULL DEFAULT 1.

CREATE TABLE profiles (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, glyph TEXT NOT NULL, hue INTEGER NOT NULL,
  has_pin INTEGER NOT NULL DEFAULT 0,             -- hash lives in the keychain
  kids INTEGER NOT NULL DEFAULT 0, max_rating TEXT NOT NULL DEFAULT '18+',
  hide_nsfw INTEGER NOT NULL DEFAULT 0, library TEXT NOT NULL DEFAULT 'shared' CHECK (library IN ('shared','separate')),
  created_at INTEGER NOT NULL
);
CREATE TABLE library_membership (profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, series_id INTEGER NOT NULL, PRIMARY KEY (profile_id, series_id));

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
CREATE TABLE playlists (id INTEGER PRIMARY KEY, profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, name TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE playlist_items (playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE, theme_id INTEGER NOT NULL, pos INTEGER NOT NULL, PRIMARY KEY (playlist_id, pos));
CREATE TABLE theme_likes (profile_id INTEGER NOT NULL, theme_id INTEGER NOT NULL, PRIMARY KEY (profile_id, theme_id));
