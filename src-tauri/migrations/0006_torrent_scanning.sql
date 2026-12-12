-- no-transaction
-- Download finished, Safety Check not passed yet. SQLite cannot ALTER a
-- CHECK constraint, so rebuild `torrents` (foreign_keys = OFF outside a transaction).

PRAGMA foreign_keys = OFF;

BEGIN;

CREATE TABLE torrents_new (
  id            INTEGER PRIMARY KEY,
  infohash      TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  magnet        TEXT,
  source_id     TEXT REFERENCES sources(id) ON DELETE SET NULL,
  release_title TEXT,
  parsed_json   TEXT CHECK (parsed_json IS NULL OR json_valid(parsed_json)),
  save_path     TEXT NOT NULL COLLATE ENTEN_PATH,
  state         TEXT NOT NULL CHECK (state IN ('metadata','queued','downloading','paused','seeding','scanning','completed','error')),
  queue_pos     INTEGER,
  size_bytes    INTEGER,
  done_bytes    INTEGER NOT NULL DEFAULT 0,
  uploaded_bytes INTEGER NOT NULL DEFAULT 0,
  seed_ratio    REAL,
  seed_hours    REAL,
  rule_id       INTEGER REFERENCES follow_rules(id) ON DELETE SET NULL,
  error         TEXT,
  added_at      INTEGER NOT NULL,
  completed_at  INTEGER
) STRICT;

INSERT INTO torrents_new (
  id, infohash, name, magnet, source_id, release_title, parsed_json, save_path,
  state, queue_pos, size_bytes, done_bytes, uploaded_bytes, seed_ratio, seed_hours,
  rule_id, error, added_at, completed_at
)
SELECT
  id, infohash, name, magnet, source_id, release_title, parsed_json, save_path,
  state, queue_pos, size_bytes, done_bytes, uploaded_bytes, seed_ratio, seed_hours,
  rule_id, error, added_at, completed_at
FROM torrents;

DROP TABLE torrents;

ALTER TABLE torrents_new RENAME TO torrents;

CREATE INDEX torrents_state ON torrents(state, queue_pos);

COMMIT;

PRAGMA foreign_keys = ON;
