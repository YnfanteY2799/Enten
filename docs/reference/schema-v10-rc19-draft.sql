-- schema-v10-rc19-draft.sql · proposed migration 0007 (docs v1.16, RC-19; D-66, D-67, D-73)
-- Applies on top of 0001–0006 and the earlier drafts. Never edit 0001–0006. Single user: no profile columns.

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
  image_url    TEXT,
  fetched_at   INTEGER,
  UNIQUE (kind, anilist_id)
) STRICT;
CREATE INDEX people_mode_kind ON people(mode, kind);

CREATE TABLE people_credits (
  person_id    INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  series_id    INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  role         TEXT NOT NULL,
  character_id INTEGER REFERENCES people(id) ON DELETE SET NULL,
  PRIMARY KEY (person_id, series_id, role)
) STRICT;

CREATE TABLE people_follows (
  person_id       INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  alerts          INTEGER NOT NULL DEFAULT 1 CHECK (alerts IN (0,1)),
  followed_at     INTEGER NOT NULL,
  last_checked_at INTEGER
) STRICT;

CREATE TABLE favorites (
  mode           TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  kind           TEXT NOT NULL CHECK (kind IN ('series','character','studio','staff','author')),
  ref            TEXT NOT NULL,              -- series.id or people.id as text
  position       INTEGER NOT NULL DEFAULT 0,
  synced_anilist INTEGER,                    -- unix time of the last push / pull
  synced_mal     INTEGER,
  created_at     INTEGER NOT NULL,
  PRIMARY KEY (mode, kind, ref),
  CHECK (kind <> 'studio' OR mode = 'anime')
) STRICT;
-- Music favourites stay in theme_likes (F81, schema-v7 draft).

-- F169 inbox: the existing notifications table gets a mode and an archive time.
ALTER TABLE notifications ADD COLUMN mode TEXT CHECK (mode IS NULL OR mode IN ('anime','manga'));
ALTER TABLE notifications ADD COLUMN archived_at INTEGER;
CREATE INDEX notifications_inbox ON notifications(mode, read_at, created_at DESC);
