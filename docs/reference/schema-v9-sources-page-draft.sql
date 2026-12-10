-- schema-v9-sources-page-draft.sql
-- Draft (docs v1.8, RC-13), not a migration yet. Applies on top of schema-v1 … v8 drafts. Schema v1 rules hold: ids are INTEGER or the manifest id TEXT, times are unix ms INTEGER.
-- Title → source choices need no new table: "Move titles" rewrites follow_rules.source_ids (schema-v1) for the chosen titles.

-- Per-source preferences set in the source sheet (F86). profile_id 0 = the device default; a row with a profile id overrides it for that profile (language and quality are per profile; pin, use and rate are device-wide and stored with profile_id 0).
CREATE TABLE source_prefs (
  source_id   TEXT    NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  profile_id  INTEGER NOT NULL DEFAULT 0,
  pin         INTEGER NOT NULL DEFAULT 0,                              -- "Always ask" in 'ordered' search (F84)
  use_for     TEXT    NOT NULL DEFAULT 'both' CHECK (use_for IN ('both','search','auto')),
  lang        TEXT    NOT NULL DEFAULT 'any'  CHECK (lang IN ('any','en','es','ja')),
  quality     TEXT    NOT NULL DEFAULT 'any',                          -- anime: any|720p|1080p|4K; manga: any|digital|scans
  groups_json TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(groups_json)),   -- preferred release / scan groups
  allow_nsfw  INTEGER NOT NULL DEFAULT 0,                              -- ignored while security.hide18 or the profile limit applies
  rate_rps    INTEGER CHECK (rate_rps IS NULL OR rate_rps BETWEEN 1 AND 10),   -- NULL = sources.rate
  PRIMARY KEY (source_id, profile_id)
);

-- Health history (F83): the last 24 checks per source are kept; older rows are deleted by the same statement that inserts.
CREATE TABLE source_health (
  id          INTEGER PRIMARY KEY,
  source_id   TEXT    NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  checked_at  INTEGER NOT NULL,
  ok          INTEGER NOT NULL,
  latency_ms  INTEGER,                                                 -- NULL when it did not answer
  error       TEXT                                                     -- plain words, never a secret or a full URL with a key
);
CREATE INDEX source_health_recent ON source_health(source_id, checked_at DESC);
-- After each insert: DELETE FROM source_health WHERE source_id = :id AND id NOT IN (SELECT id FROM source_health WHERE source_id = :id ORDER BY checked_at DESC LIMIT 24);

-- Per-repository choices (F85).
CREATE TABLE repo_prefs (
  repo_url      TEXT PRIMARY KEY REFERENCES repos(url) ON DELETE CASCADE,
  auto_update   INTEGER,                                               -- NULL = follow sources.autoUpdate
  trusted_at    INTEGER,                                               -- when the user ticked the trust box (the TOFU key is repos.public_key)
  trusted_fp    TEXT                                                   -- key fingerprint the user saw in the preview
);

-- Which updates are waiting for the user because their permissions changed (never applied by auto-update).
CREATE TABLE source_update_pending (
  source_id     TEXT PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  to_version    TEXT NOT NULL,
  new_hosts     TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(new_hosts)),
  package_sha256 TEXT,                                                 -- v1.9: new .enten hash (was script_sha256)
  seen_at       INTEGER NOT NULL
);

-- sources.settings_json (schema-v1) keeps categories, trusted_only and min_seeders as before; the share format of F88 is built from sources + source_prefs (profile_id 0) + repos and never reads secret_ref.
