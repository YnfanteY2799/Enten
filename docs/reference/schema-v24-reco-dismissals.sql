-- 0051: what the user said is not for them on For you (F57, M09 step 7). trackers-rules.md §15.
-- A series by what its tracker calls it, because most picks have no row here. 'local' is the id of a series that no tracker knows.
CREATE TABLE reco_dismissals (
  mode         TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  provider     TEXT NOT NULL,                -- 'anilist' | 'mal' | 'kitsu' | 'local'
  external_id  TEXT NOT NULL,
  dismissed_at INTEGER NOT NULL,
  PRIMARY KEY (mode, provider, external_id)
) STRICT;
