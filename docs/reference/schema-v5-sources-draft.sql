-- schema-v5-sources-draft.sql · DDL, WASM and resolver sources (F64–F66) + RC-06 MVP additions (F67–F72) (DRAFT, docs v1.1; revised v1.9)
-- v1.9: JavaScript 'script' sources are withdrawn (DECISIONS.md D-30). Code sources are type 'wasm' in a signed .enten
--       package (enten-package.md); script_sha256 became package_sha256 and signer_fp was added.
--
-- NOT a migration. Cut real migrations when each feature is scheduled (ROADMAP-PHASES.md).
-- Applies on top of schema-v1 … v4 drafts. Conventions as schema-v1.sql.
-- Verified 3 Dec 2026: loads cleanly after v1, v2, v3, v4-mvp, v4-polished (Python sqlite3, ENTEN_PATH stubbed).

PRAGMA foreign_keys = ON;

-- 1. sources.type: the v1.9 rename migration (CHANGELOG v1.9 → Code follow-up) rebuilds the table with
--    type IN ('rss','torznab','json','html','wasm') and rewrites old 'extension' rows to 'wasm'.
--    The result kind (torrent | ddl) is NOT a type; it lives in source_kinds below.
--    Resolvers live in host_resolvers, never in sources, and are never searched.
--    Here, the allow-list and package hash live in side tables so v1 stays untouched.

CREATE TABLE source_kinds (
  source_id     TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('torrent','ddl')),
  domains_json  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(domains_json)),   -- network allow-list (= manifest permissions.hosts)
  hosts_json    TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(hosts_json)),     -- resolver ids it hands links to
  package_sha256 TEXT,                                                         -- .enten hash (wasm only)
  signer_fp     TEXT,                                                          -- pinned author key fingerprint; NULL = unsigned. Built early (24 Dec 2026) as the column sources.signer_fp, migration 0013, holding the whole key as hex
  private       INTEGER NOT NULL DEFAULT 0                                     -- user's own, never exported in share links
);

CREATE TABLE host_resolvers (
  id            TEXT PRIMARY KEY,               -- 'direct', 'mega', 'pixeldrain', …
  name          TEXT NOT NULL,
  version       TEXT,
  repo_url      TEXT REFERENCES repos(url) ON DELETE SET NULL,
  domains_json  TEXT NOT NULL CHECK (json_valid(domains_json)),
  package_sha256 TEXT,                          -- .enten hash of the WASM resolver; NULL for the built-in 'direct'
  signer_fp     TEXT,
  enabled       INTEGER NOT NULL DEFAULT 1,
  settings_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json)),
  secret_ref    TEXT,                           -- optional API key (keychain)
  installed_at  INTEGER NOT NULL, updated_at INTEGER NOT NULL
);

CREATE TABLE http_transfers (
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  source_id     TEXT REFERENCES sources(id) ON DELETE SET NULL,
  resolver_id   TEXT REFERENCES host_resolvers(id) ON DELETE SET NULL,
  page_url      TEXT NOT NULL,                  -- the link the source returned (re-resolved on resume if expired)
  file_url_hash TEXT,                           -- sha256 of the resolved URL; the URL itself is not stored (may carry tokens)
  filename      TEXT NOT NULL,
  size_bytes    INTEGER, done_bytes INTEGER NOT NULL DEFAULT 0,
  sha256        TEXT,
  state         TEXT NOT NULL CHECK (state IN ('queued','resolving','downloading','paused','checking','done','failed','refused')),
  error         TEXT,
  series_id     INTEGER, unit REAL,
  created_at    INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX http_transfers_state ON http_transfers(mode, state);

-- 2. F67 Plan to Watch / Read: ordered per mode (status 'planned' stays on library_items).
CREATE TABLE plan_order (
  mode       TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  series_id  INTEGER NOT NULL,
  position   INTEGER NOT NULL,
  priority   INTEGER NOT NULL DEFAULT 0,
  added_at   INTEGER NOT NULL,
  PRIMARY KEY (mode, series_id)
);

-- 3. F70 saved searches.
CREATE TABLE saved_searches (
  id           INTEGER PRIMARY KEY,
  mode         TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  query        TEXT NOT NULL,
  filters_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(filters_json)),  -- quality, trusted, minSeeders, sort, kind
  notify       INTEGER NOT NULL DEFAULT 0,
  last_seen_at INTEGER,
  created_at   INTEGER NOT NULL,
  UNIQUE (mode, query)
);

-- 4. F68 Home blocks: new columns live in home_blocks.config_json (schema-v3-home.sql):
--    hidden (bool), genre, seedSeriesId, filter {status, genre, minYear, sort, unwatchedOnly}.
--    New block types: plan_list, recently_added, almost_done, by_genre, because_you, custom_filter.
--    home_blocks.type has a CHECK (schema-v3-home.sql), so the migration rebuilds it with the six new values.
