-- F85 per-repository choices (schema-v9 draft). `auto_update` NULL follows `sources.autoUpdate`.
-- The draft's `trusted_at` / `trusted_fp` wait for the trust record of the repository preview; nothing would write them yet.
CREATE TABLE repo_prefs (
  repo_url    TEXT    PRIMARY KEY REFERENCES repos(url) ON DELETE CASCADE,
  auto_update INTEGER CHECK (auto_update IS NULL OR auto_update IN (0, 1))
) STRICT;
