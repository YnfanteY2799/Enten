-- Install from a file (Sources page §4a, enten-package.md §5): the author key a manually installed `.enten` was signed
-- with, pinned on its first install (TOFU). Hex of the whole ed25519 public key; the install sheet shows its first 16
-- digits. NULL = unsigned, or not installed from a package. A package signed with another key is refused as a new
-- extension, not an update.
-- schema-v5-sources-draft.sql keeps `signer_fp` in a `source_kinds` side table, which waits for the WASM tier (M17);
-- until then it is a column of `sources`.
ALTER TABLE sources ADD COLUMN signer_fp TEXT;

-- A removed source installed again starts without a pin: the revive trigger now copies `signer_fp` too (NULL from
-- every plain insert), so an old key never outlives its source.
DROP TRIGGER sources_revive;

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
    signer_fp = NEW.signer_fp,
    deleted_at = NULL
  WHERE id = NEW.id;
  SELECT RAISE(IGNORE);
END;
