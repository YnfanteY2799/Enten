-- schema-v22-rules.sql · migration 0049 (D-114, D-115)
-- Applies on top of the migrations before it. Contract: trackers-rules.md §10. Never edit a migration that shipped.

-- ---------- 0049_follow_rules_v2.sql ----------
-- 0049: following a series (M09 step 3, D-114, D-115). Contract: docs/reference/trackers-rules.md §10.

ALTER TABLE follow_rules ADD COLUMN backup_source_ids TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(backup_source_ids));

-- As in 0001, with the new column.
DROP TRIGGER follow_rules_revive;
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
    backup_source_ids = NEW.backup_source_ids,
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

-- What fetched it by itself. NULL: the user did.
ALTER TABLE torrents ADD COLUMN picked_by TEXT CHECK (picked_by IS NULL OR picked_by IN ('rule','group','prefetch'));

-- What was seen and fetched by itself. Kept: it is why nothing comes twice.
CREATE TABLE auto_units (
  series_id     INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('episode','chapter','volume','special')),
  number        REAL NOT NULL,
  first_seen_at INTEGER NOT NULL,            -- the wait for a group counts from here
  state         TEXT NOT NULL CHECK (state IN ('seen','adding','taken','waiting','refused')),
  infohash      TEXT,
  release_group TEXT,
  version       INTEGER,
  tier          TEXT,                        -- 'web' | 'bd'
  tries         INTEGER NOT NULL DEFAULT 0,
  taken_at      INTEGER,
  replaced_at   INTEGER,                     -- when a better version was taken for it
  PRIMARY KEY (series_id, kind, number)
) STRICT;
CREATE INDEX auto_units_infohash ON auto_units(infohash) WHERE infohash IS NOT NULL;

CREATE TABLE followed_groups (
  id INTEGER PRIMARY KEY,
  mode       TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  name       TEXT NOT NULL,
  key        TEXT NOT NULL,                  -- the name as the parser compares it
  download   INTEGER NOT NULL DEFAULT 0 CHECK (download IN (0,1)),
  new_series INTEGER NOT NULL DEFAULT 0 CHECK (new_series IN (0,1)),   -- counts only with download
  created_at INTEGER NOT NULL,
  UNIQUE (mode, key)
) STRICT;

CREATE TABLE people_follows (
  person_id       INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  alerts          INTEGER NOT NULL DEFAULT 1 CHECK (alerts IN (0,1)),
  known           TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(known)),   -- the works that are not new any more
  followed_at     INTEGER NOT NULL,
  last_checked_at INTEGER
) STRICT;

-- Made again: until now it needed a rule and only knew grab, skip and upgrade. Kept for 14 days. Addresses are not in it:
-- they can carry a token.
CREATE TABLE rule_decisions_new (
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  origin        TEXT NOT NULL CHECK (origin IN ('rule','group','prefetch')),
  rule_id       INTEGER REFERENCES follow_rules(id) ON DELETE CASCADE,
  group_id      INTEGER REFERENCES followed_groups(id) ON DELETE CASCADE,
  series_id     INTEGER REFERENCES series(id) ON DELETE CASCADE,
  kind          TEXT,
  number        REAL,
  source_id     TEXT,
  infohash      TEXT,
  release_group TEXT,
  title         TEXT NOT NULL,
  decision      TEXT NOT NULL CHECK (decision IN ('seen','grab','skip','upgrade','wait','ask','hold')),
  reason        TEXT NOT NULL,               -- a code. The words are in locales/
  published_at  INTEGER,
  at            INTEGER NOT NULL
) STRICT;
INSERT INTO rule_decisions_new (id, mode, origin, rule_id, series_id, infohash, title, decision, reason, at)
  SELECT d.id, s.mode, 'rule', d.rule_id, fr.series_id, d.infohash, d.title, d.decision, d.reason, d.at
  FROM rule_decisions d JOIN follow_rules fr ON fr.id = d.rule_id JOIN series s ON s.id = fr.series_id;
DROP TABLE rule_decisions;
ALTER TABLE rule_decisions_new RENAME TO rule_decisions;
CREATE INDEX rule_decisions_series ON rule_decisions(series_id, id DESC);
CREATE INDEX rule_decisions_mode ON rule_decisions(mode, id DESC);
CREATE INDEX rule_decisions_at ON rule_decisions(at);
