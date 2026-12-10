-- no-transaction
-- Rename source type 'extension' -> 'wasm' (docs v1.9, D-37).
-- SQLite cannot ALTER a CHECK constraint, so rebuild `sources` with
-- SQLite's 12-step table-rebuild procedure (requires foreign_keys = OFF
-- outside a transaction).

PRAGMA foreign_keys = OFF;

BEGIN;

CREATE TABLE sources_new (
  id            TEXT PRIMARY KEY,
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga','both')),
  type          TEXT NOT NULL CHECK (type IN ('rss','torznab','json','html','wasm')),
  name          TEXT NOT NULL,
  version       TEXT,
  repo_url      TEXT REFERENCES repos(url) ON DELETE SET NULL,
  manifest_json TEXT NOT NULL CHECK (json_valid(manifest_json)),
  manifest_sha  TEXT,
  enabled       INTEGER NOT NULL DEFAULT 1,
  priority      INTEGER NOT NULL,
  settings_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json)),
  secret_ref    TEXT,
  installed_at  INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  deleted_at    INTEGER
) STRICT;

INSERT INTO sources_new (
  id, mode, type, name, version, repo_url, manifest_json, manifest_sha,
  enabled, priority, settings_json, secret_ref, installed_at, updated_at, deleted_at
)
SELECT
  id,
  mode,
  CASE type WHEN 'extension' THEN 'wasm' ELSE type END,
  name, version, repo_url, manifest_json, manifest_sha,
  enabled, priority, settings_json, secret_ref, installed_at, updated_at, deleted_at
FROM sources;

DROP TABLE sources;

ALTER TABLE sources_new RENAME TO sources;

CREATE INDEX sources_mode_priority ON sources(mode, priority) WHERE deleted_at IS NULL;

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

COMMIT;

PRAGMA foreign_keys = ON;
