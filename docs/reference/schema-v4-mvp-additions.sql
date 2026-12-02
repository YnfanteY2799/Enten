-- 0004_mvp_additions.sql · Enten schema v4 (MVP additions, docs v1.0)
-- The only schema the MVP gains from docs v1.0: F35 tracker list import and
-- F3 open-in-Enten / drop folder. Everything else for F36+ is in
-- schema-v4-polished-draft.sql and is NOT built during the MVP.
-- No profile_id here: F63 (household profiles) adds it to import_runs by table rebuild.
PRAGMA foreign_keys = ON;

CREATE TABLE import_runs (                  -- F35
  id           INTEGER PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('anilist_user','anilist_account','mal_xml','tachibk')),
  mode         TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  source_ref   TEXT,                        -- username or file name, never a token
  started_at   INTEGER NOT NULL,
  finished_at  INTEGER,
  summary_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(summary_json)),
  backup_path  TEXT                         -- enten.db.pre-import
);

CREATE TABLE intake_items (                 -- F3 open-in-Enten + drop folder Inbox
  id         INTEGER PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('magnet','torrent')),
  ref        TEXT NOT NULL,                 -- infohash or file name; no full path in logs
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','added','rejected')),
  created_at INTEGER NOT NULL
);
