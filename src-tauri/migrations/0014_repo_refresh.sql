-- Repositories tab (Sources page §4, F85): why a repository's last refresh failed, so its row can say so and, for a
-- changed signing key, ask again ("A later key change blocks updates and asks again"). A good refresh, trusting the
-- new key (`repos_trust_key`) and adding the repository again all clear these.
--   refresh_kind       'key_changed' (signed with another key that verifies its own index), 'unsigned_now' (was
--                      signed, is not), 'bad_signature' (a signature that matches no key), 'failing' (not fetched or
--                      not a valid index); NULL = the last refresh was good.
--   refresh_error      the raw text of the newest failure (shown on hover).
--   refresh_failed_at  when this run of failures began, in Unix seconds.
--   offered_key        for 'key_changed': the public key the new index carries (`ed25519:…`).
ALTER TABLE repos ADD COLUMN refresh_kind TEXT CHECK (refresh_kind IS NULL OR refresh_kind IN ('key_changed','unsigned_now','bad_signature','failing'));
ALTER TABLE repos ADD COLUMN refresh_error TEXT;
ALTER TABLE repos ADD COLUMN refresh_failed_at INTEGER;
ALTER TABLE repos ADD COLUMN offered_key TEXT;

-- A removed repository added again starts without an old failure: the revive trigger clears them.
DROP TRIGGER repos_revive;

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
    refresh_kind = NULL,
    refresh_error = NULL,
    refresh_failed_at = NULL,
    offered_key = NULL,
    deleted_at = NULL
  WHERE url = NEW.url;
  SELECT RAISE(IGNORE);
END;
