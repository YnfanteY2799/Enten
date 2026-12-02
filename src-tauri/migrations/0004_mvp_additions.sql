-- 0004_mvp_additions.sql · Enten schema v4 (MVP additions)
-- F35 tracker list import and F3 open-in-Enten / drop folder.
-- schema-v4-polished-draft.sql is not applied here.

CREATE TABLE import_runs (
  id           INTEGER PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('anilist_user','anilist_account','mal_xml','tachibk')),
  mode         TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  source_ref   TEXT,                        -- username or file name, never a token
  started_at   INTEGER NOT NULL,
  finished_at  INTEGER,
  summary_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(summary_json)),
  backup_path  TEXT                         -- enten.db.pre-import
) STRICT;

CREATE TABLE intake_items (
  id         INTEGER PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('magnet','torrent')),
  ref        TEXT NOT NULL,                 -- infohash or file name; no full path in logs
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','added','rejected')),
  created_at INTEGER NOT NULL
) STRICT;
