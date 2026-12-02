-- schema-v4-polished-draft.sql · Enten schema for F35–F63 (DRAFT, docs v1.0)
--
-- NOT a migration. Do not apply during the MVP milestones (the only MVP additions
-- are in schema-v4-mvp-additions.sql). Real migrations are cut
-- per feature, in the order of docs/human/ROADMAP-PHASES.md, numbered after the
-- last shipped one (0004+). This file shows the target shape so that
--   * every new per-user table already carries profile_id (F63), and
--   * nothing in the MVP schema has to be rewritten later except the old
--     per-profile tables listed at the bottom.
-- Conventions follow schema-v1.sql: INTEGER unix seconds, JSON as TEXT with
-- json_valid(), no secrets (only *_ref keychain handles).
-- Verified: loads cleanly on top of schema-v1/v2/v3 (sqlite 3.46, FTS5).

PRAGMA foreign_keys = ON;

-- ── F63 profiles (created by the first Polished migration) ─────────────────
CREATE TABLE profiles (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  color       TEXT,
  pin_ref     TEXT,                         -- keychain handle; PIN is a convenience gate, not encryption
  created_at  INTEGER NOT NULL,
  archived_at INTEGER
);
INSERT INTO profiles (id, name, created_at) VALUES (1, 'Me', 0);

-- ── per-series, per-profile preferences (F8, F27, F37, F44, F46) ───────────
CREATE TABLE series_prefs (
  profile_id      INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  series_id       INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  audio_langs     TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(audio_langs)),
  sub_langs       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(sub_langs)),
  sub_delay_ms    INTEGER NOT NULL DEFAULT 0,
  audio_delay_ms  INTEGER NOT NULL DEFAULT 0,
  sub_style_json  TEXT CHECK (sub_style_json IS NULL OR json_valid(sub_style_json)),
  canon_only      INTEGER NOT NULL DEFAULT 0,                   -- F27
  spoiler_shield  INTEGER CHECK (spoiler_shield IN (0,1)),      -- F46, NULL = follow global
  reader_mode     TEXT CHECK (reader_mode IN ('paged','webtoon')),   -- F8
  reader_direction TEXT CHECK (reader_direction IN ('rtl','ltr')),
  spread_offset   INTEGER NOT NULL DEFAULT 0,
  updated_at      INTEGER NOT NULL,
  PRIMARY KEY (profile_id, series_id)
);

-- ── [MVP] F35 import_runs and F3 intake_items are in schema-v4-mvp-additions.sql
--    (migration 0004). F63 adds profile_id to import_runs when profiles ship.

-- ── F38 statistics ─────────────────────────────────────────────────────────
CREATE TABLE stats_daily (
  profile_id INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  day        TEXT NOT NULL,                 -- YYYY-MM-DD, local
  mode       TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  seconds    INTEGER NOT NULL DEFAULT 0,
  units      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (profile_id, day, mode)
);

-- ── F39 collections, tags ──────────────────────────────────────────────────
CREATE TABLE collections (
  id          INTEGER PRIMARY KEY,
  profile_id  INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  mode        TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  name        TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'manual' CHECK (kind IN ('manual','smart')),
  filter_json TEXT CHECK (filter_json IS NULL OR json_valid(filter_json)),
  sort        TEXT,
  created_at  INTEGER NOT NULL
);
CREATE TABLE collection_items (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  series_id     INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, series_id)
);
CREATE TABLE tags (
  id         INTEGER PRIMARY KEY,
  profile_id INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  mode       TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  name       TEXT NOT NULL,
  color      TEXT,
  UNIQUE (profile_id, mode, name)
);
CREATE TABLE series_tags (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  tag_id    INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (series_id, tag_id)
);

-- ── F40 cleanup ────────────────────────────────────────────────────────────
CREATE TABLE cleanup_keep (
  unit_id    INTEGER PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);

-- ── F41 mobile remote ──────────────────────────────────────────────────────
CREATE TABLE paired_devices (
  id           INTEGER PRIMARY KEY,
  name         TEXT NOT NULL,
  public_key   TEXT NOT NULL,
  scopes       TEXT NOT NULL DEFAULT '["view"]' CHECK (json_valid(scopes)),
  paired_at    INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at   INTEGER
);

-- ── F42 skip markers ───────────────────────────────────────────────────────
CREATE TABLE skip_markers (
  id         INTEGER PRIMARY KEY,
  unit_id    INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('op','ed','recap','mixed-op','mixed-ed')),
  start_s    REAL NOT NULL,
  end_s      REAL NOT NULL CHECK (end_s > start_s),
  origin     TEXT NOT NULL CHECK (origin IN ('chapters','user','aniskip','detected')),
  confirmed  INTEGER NOT NULL DEFAULT 0,
  fetched_at INTEGER NOT NULL
);
CREATE INDEX skip_markers_unit ON skip_markers(unit_id, type);

-- ── F45 captures ───────────────────────────────────────────────────────────
CREATE TABLE captures (
  id         INTEGER PRIMARY KEY,
  profile_id INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  series_id  INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  unit_id    INTEGER REFERENCES units(id) ON DELETE SET NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('still','clip','gif')),
  path       TEXT NOT NULL,
  position_s REAL,
  duration_s REAL,
  note       TEXT,
  created_at INTEGER NOT NULL
);

-- ── F48 season alerts (dedupe) ─────────────────────────────────────────────
CREATE TABLE season_alerts_seen (
  profile_id INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  series_id  INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,                 -- sequel | movie | airing_date | adaptation
  key        TEXT NOT NULL,                 -- e.g. the related AniList id
  seen_at    INTEGER NOT NULL,
  PRIMARY KEY (profile_id, series_id, kind, key)
);

-- ── F49 reader image tools ─────────────────────────────────────────────────
CREATE TABLE page_crops (                   -- rebuildable cache, normalised 0..1
  unit_id INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  page    INTEGER NOT NULL,
  x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL, h REAL NOT NULL,
  PRIMARY KEY (unit_id, page)
);

-- ── F50 bookmarks & panel notes ────────────────────────────────────────────
CREATE TABLE bookmarks (
  id         INTEGER PRIMARY KEY,
  profile_id INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  series_id  INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  unit_id    INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  page       INTEGER NOT NULL,
  y_offset   REAL,                          -- webtoon scroll offset
  rect_x REAL, rect_y REAL, rect_w REAL, rect_h REAL,   -- panel rectangle, normalised
  note       TEXT NOT NULL DEFAULT '',
  thumb      BLOB,                          -- WebP ≤ 40 KB
  created_at INTEGER NOT NULL
);
CREATE VIRTUAL TABLE bookmarks_fts USING fts5(note, content='bookmarks', content_rowid='id');

-- ── F51 catch-up plan ──────────────────────────────────────────────────────
CREATE TABLE catchup_plans (
  id             INTEGER PRIMARY KEY,
  profile_id     INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  mode           TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  weekly_minutes INTEGER NOT NULL,
  target_at      INTEGER,
  items_json     TEXT NOT NULL CHECK (json_valid(items_json)),
  created_at     INTEGER NOT NULL
);

-- ── F52 journal ────────────────────────────────────────────────────────────
CREATE TABLE journal_entries (
  id         INTEGER PRIMARY KEY,
  profile_id INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  series_id  INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  unit_id    INTEGER REFERENCES units(id) ON DELETE CASCADE,   -- NULL = series-level
  rating     REAL CHECK (rating IS NULL OR rating BETWEEN 0 AND 100),
  body       TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  synced_at  INTEGER
);
CREATE VIRTUAL TABLE journal_fts USING fts5(body, content='journal_entries', content_rowid='id');

-- ── F53 anime ↔ manga link-up (two series ids and a number; libraries stay separate)
CREATE TABLE series_links (
  anime_series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  manga_series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  relation        TEXT NOT NULL CHECK (relation IN ('ADAPTATION','SOURCE')),
  covered_through REAL,                     -- manga chapter the anime covers up to
  origin          TEXT NOT NULL CHECK (origin IN ('user','community','estimate')),
  updated_at      INTEGER NOT NULL,
  PRIMARY KEY (anime_series_id, manga_series_id)
);

-- ── F54 relation map, F55 characters/staff, F57 recommendations (AniList cache)
CREATE TABLE relation_edges (
  from_anilist_id INTEGER NOT NULL,
  to_anilist_id   INTEGER NOT NULL,
  relation_type   TEXT NOT NULL,
  fetched_at      INTEGER NOT NULL,
  PRIMARY KEY (from_anilist_id, to_anilist_id, relation_type)
);
CREATE TABLE anilist_cache (
  kind       TEXT NOT NULL CHECK (kind IN ('characters','staff','recommendations','order')),
  key        TEXT NOT NULL,
  json       TEXT NOT NULL CHECK (json_valid(json)),
  fetched_at INTEGER NOT NULL,
  PRIMARY KEY (kind, key)
);
CREATE TABLE reco_dismissals (
  profile_id   INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  mode         TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  anilist_id   INTEGER NOT NULL,
  dismissed_at INTEGER NOT NULL,
  PRIMARY KEY (profile_id, mode, anilist_id)
);

-- ── F58 Create Source drafts ───────────────────────────────────────────────
CREATE TABLE source_drafts (
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga','both')),
  name          TEXT NOT NULL,
  manifest_json TEXT NOT NULL CHECK (json_valid(manifest_json)),
  step          TEXT NOT NULL DEFAULT 'template',
  updated_at    INTEGER NOT NULL
);

-- ── F59 travel packs ───────────────────────────────────────────────────────
CREATE TABLE packs (
  id             INTEGER PRIMARY KEY,
  mode           TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  path           TEXT NOT NULL,
  created_at     INTEGER NOT NULL,
  last_synced_at INTEGER
);
CREATE TABLE pack_items (
  pack_id   INTEGER NOT NULL REFERENCES packs(id) ON DELETE CASCADE,
  unit_id   INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  rel_path  TEXT NOT NULL,
  size      INTEGER NOT NULL,
  fast_hash TEXT NOT NULL,
  PRIMARY KEY (pack_id, unit_id)
);

-- ── F60 repair ─────────────────────────────────────────────────────────────
CREATE TABLE repairs (
  id          INTEGER PRIMARY KEY,
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  unit_id     INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  method      TEXT NOT NULL CHECK (method IN ('torrent','search')),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','done','failed')),
  started_at  INTEGER, finished_at INTEGER, note TEXT
);

-- ── F62 remote engines ─────────────────────────────────────────────────────
CREATE TABLE remote_engines (
  id             INTEGER PRIMARY KEY,
  kind           TEXT NOT NULL CHECK (kind IN ('qbittorrent','transmission','enten-daemon')),
  name           TEXT NOT NULL,
  base_url       TEXT NOT NULL,
  credential_ref TEXT,                      -- keychain handle
  path_map_json  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(path_map_json)),
  enabled        INTEGER NOT NULL DEFAULT 1,
  created_at     INTEGER NOT NULL
);

-- ── F14 permission audit, F25 group trust ──────────────────────────────────
CREATE TABLE source_requests (               -- ring buffer: last 500 per source + retention days
  id            INTEGER PRIMARY KEY,
  source_id     INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  at            INTEGER NOT NULL,
  host          TEXT NOT NULL,
  method        TEXT NOT NULL,
  status        INTEGER,                    -- NULL = blocked before sending
  bytes         INTEGER,
  purpose       TEXT NOT NULL CHECK (purpose IN ('search','test','health','details','update')),
  declared_host INTEGER NOT NULL             -- 0 = host not in the manifest → blocked
);
CREATE INDEX source_requests_src ON source_requests(source_id, at DESC);

CREATE TABLE group_stats (
  profile_id    INTEGER NOT NULL DEFAULT 1 REFERENCES profiles(id),
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  group_name    TEXT NOT NULL,
  samples       INTEGER NOT NULL DEFAULT 0,
  kept          INTEGER NOT NULL DEFAULT 0,
  finished      INTEGER NOT NULL DEFAULT 0,
  replaced      INTEGER NOT NULL DEFAULT 0,
  deleted_early INTEGER NOT NULL DEFAULT 0,
  updated_at    INTEGER NOT NULL,
  PRIMARY KEY (profile_id, mode, group_name)
);

-- ── column additions to existing tables ────────────────────────────────────
ALTER TABLE units          ADD COLUMN cover_path TEXT;      -- F7 volume cover, rebuildable
ALTER TABLE files          ADD COLUMN stored_as TEXT NOT NULL DEFAULT 'primary'
                             CHECK (stored_as IN ('primary','hardlink','reflink','copy'));   -- F61
ALTER TABLE files          ADD COLUMN link_target TEXT;                                       -- F61
ALTER TABLE torrents       ADD COLUMN engine_id INTEGER REFERENCES remote_engines(id);        -- F62, NULL = local
ALTER TABLE community_lists ADD COLUMN kind TEXT NOT NULL DEFAULT 'filler'
                             CHECK (kind IN ('filler','adaptation'));                          -- F27, F53

-- ── F63: tables that gain profile_id when profiles ship (table rebuilds) ───
-- import_runs, progress, history, follow_rules, release_prefs, sync_accounts, sync_mappings,
-- sync_entries, sync_queue, sync_conflicts, sync_log, notifications, home_blocks,
-- home_cache. series.incognito moves to a per-profile table at the same time.
-- Shared: series, units, files, torrents, torrent_files, sources, repos,
-- source_health, search_cache, safety_*, community_lists, app_state.
-- docs v1.0.1: every rebuild above MUST carry over the schema-v1 pieces added in the repo:
-- COLLATE ENTEN_PATH on path columns, the *_revive triggers (library_items,
-- follow_rules, repos, sources) and sync_queue_replace, the json_valid CHECKs on
-- sync_conflicts, and the unique (mode, mal_id) / (mode, kitsu_id) series indexes.
