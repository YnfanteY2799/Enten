-- F86 per-source sheet prefs (RC-13 / sources-page.md). One row per source.
CREATE TABLE source_prefs (
  source_id   TEXT    NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  pin         INTEGER NOT NULL DEFAULT 0,
  use_for     TEXT    NOT NULL DEFAULT 'both' CHECK (use_for IN ('both','search','auto')),
  lang        TEXT    NOT NULL DEFAULT 'any'  CHECK (lang IN ('any','en','es','ja')),
  quality     TEXT    NOT NULL DEFAULT 'any',
  groups_json TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(groups_json)),
  allow_nsfw  INTEGER NOT NULL DEFAULT 0,
  rate_rps    INTEGER CHECK (rate_rps IS NULL OR rate_rps BETWEEN 1 AND 10),
  PRIMARY KEY (source_id)
);
