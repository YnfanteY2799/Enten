-- 0001_init.sql · Enten schema v1
-- Timestamps are INTEGER unix milliseconds (UTC). JSON columns are TEXT checked with json_valid.
-- Every table is STRICT: queries are runtime-checked, so SQLite rejects wrongly typed values at write time.
-- Secrets never live here, only keychain references (secret_ref).
-- ENTEN_PATH is registered by db::open before this file runs. It is the path-equality collation.

-- ── catalogue ───────────────────────────────────────────────────────────
CREATE TABLE series (
  id              INTEGER PRIMARY KEY,
  mode            TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  anilist_id      INTEGER UNIQUE,
  mal_id          INTEGER,
  kitsu_id        INTEGER,
  format          TEXT,                     -- TV, ONA, MOVIE, MANGA, ONE_SHOT…
  title_romaji    TEXT NOT NULL,
  title_english   TEXT,
  title_native    TEXT,
  title_user      TEXT,                     -- user override, shown first if set
  synonyms        TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(synonyms)),
  status          TEXT,                     -- RELEASING, FINISHED, NOT_YET_RELEASED, HIATUS, CANCELLED
  season          TEXT,
  season_year     INTEGER,
  total_units     INTEGER,                  -- episodes or chapters, if known
  total_volumes   INTEGER,
  cover_url       TEXT,
  banner_url      TEXT,
  cover_color     TEXT,
  palette         TEXT CHECK (palette IS NULL OR json_valid(palette)),   -- art palette for Ambient
  country         TEXT,                     -- JP, KR, CN… (reader default)
  next_airing_at  INTEGER,
  next_airing_unit REAL,
  incognito       INTEGER NOT NULL DEFAULT 0,          -- F30
  metadata_json   TEXT CHECK (metadata_json IS NULL OR json_valid(metadata_json)),
  metadata_at     INTEGER,                  -- AniList cache time (24 h TTL)
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
) STRICT;
CREATE INDEX series_mode_title ON series(mode, title_romaji);
-- MAL and Kitsu number anime and manga separately, so the same integer is two different works.
CREATE UNIQUE INDEX series_mal_mode ON series(mode, mal_id) WHERE mal_id IS NOT NULL;
CREATE UNIQUE INDEX series_kitsu_mode ON series(mode, kitsu_id) WHERE kitsu_id IS NOT NULL;

CREATE TABLE series_aliases (               -- title-matching overrides (F2)
  normalized  TEXT NOT NULL,
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  source      TEXT NOT NULL DEFAULT 'user', -- user | auto
  PRIMARY KEY (normalized, series_id)
) STRICT;

CREATE TABLE units (                        -- episodes, chapters, volumes
  id          INTEGER PRIMARY KEY,
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('episode','chapter','volume','special')),
  number      REAL NOT NULL,                -- 170.5 allowed
  volume      INTEGER,                      -- chapter → volume link when known
  title       TEXT,
  aired_at    INTEGER,
  duration_s  INTEGER,
  marker      TEXT CHECK (marker IN ('canon','filler','recap','mixed')),   -- F27, NULL = unknown
  marker_src  TEXT,                         -- 'user' | community-list id
  UNIQUE (series_id, kind, number)
) STRICT;

-- ── library & files ─────────────────────────────────────────────────────
CREATE TABLE library_items (
  id            INTEGER PRIMARY KEY,
  series_id     INTEGER NOT NULL UNIQUE REFERENCES series(id) ON DELETE CASCADE,
  list_status   TEXT NOT NULL DEFAULT 'current'
                CHECK (list_status IN ('current','planning','completed','paused','dropped','repeating')),
  favourite     INTEGER NOT NULL DEFAULT 0,
  folder        TEXT COLLATE ENTEN_PATH,    -- absolute path or SAF URI
  score         REAL,                       -- 0–10 internal scale
  started_at    INTEGER,
  completed_at  INTEGER,
  repeat_count  INTEGER NOT NULL DEFAULT 0,
  tags          TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags)),
  on_disk_units INTEGER NOT NULL DEFAULT 0,
  on_disk_bytes INTEGER NOT NULL DEFAULT 0, -- on_disk_* are rebuildable (F21)
  added_at      INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  deleted_at    INTEGER
) STRICT;
CREATE INDEX library_status ON library_items(list_status) WHERE deleted_at IS NULL;

-- A soft-deleted row keeps series_id. Inserting that series again clears the tombstone
-- and keeps the original id. RAISE(IGNORE) skips the new row, so RETURNING is empty.
CREATE TRIGGER library_items_revive
BEFORE INSERT ON library_items
WHEN EXISTS (
  SELECT 1 FROM library_items WHERE series_id = NEW.series_id AND deleted_at IS NOT NULL
)
BEGIN
  UPDATE library_items SET
    list_status = NEW.list_status,
    favourite = NEW.favourite,
    folder = NEW.folder,
    score = NEW.score,
    started_at = NEW.started_at,
    completed_at = NEW.completed_at,
    repeat_count = NEW.repeat_count,
    tags = NEW.tags,
    on_disk_units = NEW.on_disk_units,
    on_disk_bytes = NEW.on_disk_bytes,
    added_at = NEW.added_at,
    updated_at = NEW.updated_at,
    deleted_at = NULL
  WHERE series_id = NEW.series_id;
  SELECT RAISE(IGNORE);
END;

CREATE TABLE torrents (
  id            INTEGER PRIMARY KEY,
  infohash      TEXT NOT NULL UNIQUE,       -- lower-case hex v1 (40) or v2 (64)
  name          TEXT NOT NULL,
  magnet        TEXT,
  source_id     TEXT REFERENCES sources(id) ON DELETE SET NULL,
  release_title TEXT,                       -- raw title as found
  parsed_json   TEXT CHECK (parsed_json IS NULL OR json_valid(parsed_json)),
  save_path     TEXT NOT NULL COLLATE ENTEN_PATH,
  state         TEXT NOT NULL CHECK (state IN ('metadata','queued','downloading','paused','seeding','completed','error')),
  queue_pos     INTEGER,
  size_bytes    INTEGER,
  done_bytes    INTEGER NOT NULL DEFAULT 0,
  uploaded_bytes INTEGER NOT NULL DEFAULT 0,
  seed_ratio    REAL,                       -- per-torrent overrides
  seed_hours    REAL,
  rule_id       INTEGER REFERENCES follow_rules(id) ON DELETE SET NULL,
  error         TEXT,
  added_at      INTEGER NOT NULL,
  completed_at  INTEGER
) STRICT;
CREATE INDEX torrents_state ON torrents(state, queue_pos);

CREATE TABLE files (
  id            INTEGER PRIMARY KEY,
  path          TEXT NOT NULL UNIQUE COLLATE ENTEN_PATH, -- absolute path or SAF document URI
  size_bytes    INTEGER NOT NULL,
  mtime         INTEGER NOT NULL,
  hash          TEXT,                       -- fast hash (xxh3 of first/last 1 MiB + size) for move detection
  series_id     INTEGER REFERENCES series(id) ON DELETE SET NULL,
  unit_id       INTEGER REFERENCES units(id) ON DELETE SET NULL,
  torrent_id    INTEGER REFERENCES torrents(id) ON DELETE SET NULL,
  quality       TEXT CHECK (quality IS NULL OR json_valid(quality)),   -- {res, codec, group, version, bd}
  superseded_by INTEGER REFERENCES files(id) ON DELETE SET NULL,       -- F25 upgrades
  origin        TEXT NOT NULL DEFAULT 'download' CHECK (origin IN ('download','manual','import')),
  seen_at       INTEGER NOT NULL            -- last scan that saw it
) STRICT;
CREATE INDEX files_unit   ON files(unit_id);
CREATE INDEX files_series ON files(series_id);
CREATE INDEX files_torrent ON files(torrent_id) WHERE torrent_id IS NOT NULL;
CREATE INDEX files_hash   ON files(hash);

-- ── progress & history ──────────────────────────────────────────────────
CREATE TABLE progress (                     -- authoritative per-unit state
  unit_id      INTEGER PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
  position_s   REAL,                        -- anime: seconds
  page         INTEGER,                     -- manga
  pages        INTEGER,
  fraction     REAL NOT NULL DEFAULT 0 CHECK (fraction BETWEEN 0 AND 1),
  completed    INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER,
  updated_at   INTEGER NOT NULL
) STRICT;

CREATE TABLE history (                      -- F19
  id          INTEGER PRIMARY KEY,
  unit_id     INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  event       TEXT NOT NULL CHECK (event IN ('started','completed','storage_deleted','upgraded')),
  at          INTEGER NOT NULL,
  device      TEXT,
  player      TEXT,                         -- mpv | vlc | mpc-hc | reader | android:<pkg>
  deleted_at  INTEGER
) STRICT;
CREATE INDEX history_at ON history(at DESC) WHERE deleted_at IS NULL;
CREATE INDEX history_series ON history(series_id, at DESC);

-- ── following, rules & release preferences ─────────────────────────────
CREATE TABLE release_prefs (                -- NULL series_id = global defaults per mode (F25)
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  series_id     INTEGER UNIQUE REFERENCES series(id) ON DELETE CASCADE,
  groups        TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(groups)),   -- [{name, fallback_after_min}]
  resolution    TEXT,
  codec_include TEXT,
  codec_exclude TEXT,
  audio         TEXT,                       -- 'any' | 'dual' | 'jp'
  sub_lang      TEXT,
  keywords_in   TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(keywords_in)),
  keywords_out  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(keywords_out)),
  min_seeders   INTEGER,
  trusted_only  INTEGER,
  batch_policy  TEXT CHECK (batch_policy IN ('never','when_behind','prefer_finished')),
  upgrade_v2    INTEGER NOT NULL DEFAULT 1,
  upgrade_group INTEGER NOT NULL DEFAULT 1,
  upgrade_bd    INTEGER NOT NULL DEFAULT 0,
  upgrade_window_h INTEGER NOT NULL DEFAULT 6,
  prefer_volumes INTEGER                    -- manga
) STRICT;
CREATE UNIQUE INDEX release_prefs_global ON release_prefs(mode) WHERE series_id IS NULL;

CREATE TABLE follow_rules (
  id            INTEGER PRIMARY KEY,
  series_id     INTEGER NOT NULL UNIQUE REFERENCES series(id) ON DELETE CASCADE,
  enabled       INTEGER NOT NULL DEFAULT 1,
  search_terms  TEXT NOT NULL CHECK (json_valid(search_terms)),
  source_ids    TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(source_ids)),  -- [] = all auto-download sources
  start_from    REAL,
  save_template TEXT,
  last_poll_at  INTEGER,
  last_grab_at  INTEGER,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  deleted_at    INTEGER
) STRICT;
CREATE INDEX rules_enabled ON follow_rules(enabled) WHERE deleted_at IS NULL;

-- See library_items_revive. Same tombstone rule, keyed by series_id.
CREATE TRIGGER follow_rules_revive
BEFORE INSERT ON follow_rules
WHEN EXISTS (
  SELECT 1 FROM follow_rules WHERE series_id = NEW.series_id AND deleted_at IS NOT NULL
)
BEGIN
  UPDATE follow_rules SET
    enabled = NEW.enabled,
    search_terms = NEW.search_terms,
    source_ids = NEW.source_ids,
    start_from = NEW.start_from,
    save_template = NEW.save_template,
    last_poll_at = NEW.last_poll_at,
    last_grab_at = NEW.last_grab_at,
    created_at = NEW.created_at,
    updated_at = NEW.updated_at,
    deleted_at = NULL
  WHERE series_id = NEW.series_id;
  SELECT RAISE(IGNORE);
END;

CREATE TABLE rule_decisions (               -- dry run / "why did it skip?" log, 14-day retention
  id        INTEGER PRIMARY KEY,
  rule_id   INTEGER NOT NULL REFERENCES follow_rules(id) ON DELETE CASCADE,
  infohash  TEXT,
  title     TEXT NOT NULL,
  decision  TEXT NOT NULL CHECK (decision IN ('grab','skip','upgrade')),
  reason    TEXT NOT NULL,
  at        INTEGER NOT NULL
) STRICT;
CREATE INDEX rule_decisions_rule ON rule_decisions(rule_id, at DESC);
CREATE INDEX rule_decisions_at ON rule_decisions(at);

-- ── sources ─────────────────────────────────────────────────────────────
CREATE TABLE repos (
  url          TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  public_key   TEXT,                        -- pinned on first add (TOFU); NULL = unsigned
  signed       INTEGER NOT NULL DEFAULT 0,
  index_json   TEXT CHECK (index_json IS NULL OR json_valid(index_json)),
  etag         TEXT,
  fetched_at   INTEGER,
  added_at     INTEGER NOT NULL,
  deleted_at   INTEGER
) STRICT;

-- See library_items_revive. Keyed by the repo URL.
CREATE TRIGGER repos_revive
BEFORE INSERT ON repos
WHEN EXISTS (SELECT 1 FROM repos WHERE url = NEW.url AND deleted_at IS NOT NULL)
BEGIN
  UPDATE repos SET
    name = NEW.name,
    public_key = NEW.public_key,
    signed = NEW.signed,
    index_json = NEW.index_json,
    etag = NEW.etag,
    fetched_at = NEW.fetched_at,
    added_at = NEW.added_at,
    deleted_at = NULL
  WHERE url = NEW.url;
  SELECT RAISE(IGNORE);
END;

CREATE TABLE sources (
  id            TEXT PRIMARY KEY,           -- manifest id, e.g. "example.hikari" or "user.rss.<hash>"
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga','both')),
  type          TEXT NOT NULL CHECK (type IN ('rss','torznab','json','html','extension')),
  name          TEXT NOT NULL,
  version       TEXT,
  repo_url      TEXT REFERENCES repos(url) ON DELETE SET NULL,   -- NULL = user-added
  manifest_json TEXT NOT NULL CHECK (json_valid(manifest_json)),
  manifest_sha  TEXT,
  enabled       INTEGER NOT NULL DEFAULT 1,
  priority      INTEGER NOT NULL,           -- drag order within mode, 0 = top
  settings_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json)),  -- categories, trusted_only, min_seeders, auto_download…
  secret_ref    TEXT,                       -- keychain key; never the secret itself
  installed_at  INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  deleted_at    INTEGER
) STRICT;
CREATE INDEX sources_mode_priority ON sources(mode, priority) WHERE deleted_at IS NULL;

-- See library_items_revive. Keyed by the manifest id.
CREATE TRIGGER sources_revive
BEFORE INSERT ON sources
WHEN EXISTS (SELECT 1 FROM sources WHERE id = NEW.id AND deleted_at IS NOT NULL)
BEGIN
  UPDATE sources SET
    mode = NEW.mode,
    type = NEW.type,
    name = NEW.name,
    version = NEW.version,
    repo_url = NEW.repo_url,
    manifest_json = NEW.manifest_json,
    manifest_sha = NEW.manifest_sha,
    enabled = NEW.enabled,
    priority = NEW.priority,
    settings_json = NEW.settings_json,
    secret_ref = NEW.secret_ref,
    installed_at = NEW.installed_at,
    updated_at = NEW.updated_at,
    deleted_at = NULL
  WHERE id = NEW.id;
  SELECT RAISE(IGNORE);
END;

CREATE TABLE source_health (                -- ring buffer: keep last 24 per source
  id          INTEGER PRIMARY KEY,
  source_id   TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  at          INTEGER NOT NULL,
  ok          INTEGER NOT NULL,
  latency_ms  INTEGER,
  http_status INTEGER,
  error       TEXT
) STRICT;
CREATE INDEX source_health_src ON source_health(source_id, at DESC);

CREATE TABLE search_cache (
  source_id   TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  query_key   TEXT NOT NULL,                -- sha256(normalized query + category + page)
  results     TEXT NOT NULL CHECK (json_valid(results)),
  fetched_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  PRIMARY KEY (source_id, query_key)
) STRICT;
CREATE INDEX search_cache_exp ON search_cache(expires_at);

-- ── sync / tracking (§12) ───────────────────────────────────────────────
CREATE TABLE sync_accounts (                -- tokens live in the keychain, never here
  service          TEXT PRIMARY KEY CHECK (service IN ('anilist','mal','kitsu')),
  user_id          TEXT,
  username         TEXT,
  score_format     TEXT,                    -- e.g. POINT_100
  is_primary       INTEGER NOT NULL DEFAULT 0,
  secret_ref       TEXT NOT NULL,
  token_expires_at INTEGER,
  connected_at     INTEGER NOT NULL,
  last_sync_at     INTEGER
) STRICT;
CREATE UNIQUE INDEX sync_one_primary ON sync_accounts(is_primary) WHERE is_primary = 1;

CREATE TABLE sync_mappings (                -- which mode goes to which service (per-series remote ids live in sync_entries)
  mode     TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  service  TEXT NOT NULL REFERENCES sync_accounts(service) ON DELETE CASCADE,
  PRIMARY KEY (mode, service)
) STRICT;

CREATE TABLE sync_entries (                 -- last known remote state per series per service (for 3-way diff)
  series_id    INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  service      TEXT NOT NULL REFERENCES sync_accounts(service) ON DELETE CASCADE,
  remote_id    TEXT NOT NULL,
  synced_json  TEXT NOT NULL CHECK (json_valid(synced_json)),  -- {progress, status, score, started, completed, repeat}
  synced_at    INTEGER NOT NULL,
  PRIMARY KEY (series_id, service)
) STRICT;

CREATE TABLE sync_queue (
  id           INTEGER PRIMARY KEY,
  service      TEXT NOT NULL REFERENCES sync_accounts(service) ON DELETE CASCADE,
  series_id    INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  field        TEXT NOT NULL,               -- progress | status | score | dates | repeat
  value_json   TEXT NOT NULL CHECK (json_valid(value_json)),
  attempts     INTEGER NOT NULL DEFAULT 0,
  next_try_at  INTEGER NOT NULL,
  last_error   TEXT,
  created_at   INTEGER NOT NULL,
  UNIQUE (service, series_id, field)
) STRICT;
CREATE INDEX sync_queue_due ON sync_queue(next_try_at);

-- The unique key rejects a second insert. This trigger makes that insert replace the queued payload.
CREATE TRIGGER sync_queue_replace
BEFORE INSERT ON sync_queue
WHEN EXISTS (
  SELECT 1 FROM sync_queue
  WHERE service = NEW.service AND series_id = NEW.series_id AND field = NEW.field
)
BEGIN
  UPDATE sync_queue SET
    value_json = NEW.value_json,
    attempts = NEW.attempts,
    next_try_at = NEW.next_try_at,
    last_error = NEW.last_error,
    created_at = NEW.created_at
  WHERE service = NEW.service AND series_id = NEW.series_id AND field = NEW.field;
  SELECT RAISE(IGNORE);
END;

CREATE TABLE sync_conflicts (
  id           INTEGER PRIMARY KEY,
  service      TEXT NOT NULL REFERENCES sync_accounts(service) ON DELETE CASCADE,
  series_id    INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  field        TEXT NOT NULL,
  local_json   TEXT NOT NULL CHECK (json_valid(local_json)),
  local_at     INTEGER NOT NULL,
  remote_json  TEXT NOT NULL CHECK (json_valid(remote_json)),
  remote_at    INTEGER NOT NULL,
  resolution   TEXT CHECK (resolution IN ('local','remote','dismissed')),
  resolved_at  INTEGER,
  created_at   INTEGER NOT NULL
) STRICT;
CREATE INDEX sync_conflicts_open ON sync_conflicts(created_at) WHERE resolution IS NULL;

CREATE TABLE sync_log (                     -- Activity tab, 90-day retention; no FKs so entries outlive the rows they mention
  id         INTEGER PRIMARY KEY,
  service    TEXT NOT NULL,
  series_id  INTEGER,
  what       TEXT NOT NULL,
  ok         INTEGER NOT NULL,
  at         INTEGER NOT NULL
) STRICT;
CREATE INDEX sync_log_at ON sync_log(at);

-- ── notifications & misc ────────────────────────────────────────────────
CREATE TABLE notifications (
  id          INTEGER PRIMARY KEY,
  kind        TEXT NOT NULL,                -- release_grabbed | download_done | source_unhealthy | disk_low | sync_conflict | update_available | backup_failed
  series_id   INTEGER REFERENCES series(id) ON DELETE CASCADE,
  payload     TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload)),
  read_at     INTEGER,
  created_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX notifications_recent ON notifications(created_at DESC);

CREATE TABLE community_lists (              -- F27 optional filler/recap lists, same trust model as repos
  url         TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  public_key  TEXT,
  fetched_at  INTEGER,
  added_at    INTEGER NOT NULL
) STRICT;

CREATE TABLE app_state (                    -- small internal key/values (cursors, last-run times); user prefs stay in settings.json
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  INTEGER NOT NULL
) STRICT;
