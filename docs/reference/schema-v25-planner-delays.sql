-- 0052: the season planner (F74) and how long each group takes (F77), for the Calendar. trackers-rules.md §9, §10.
-- A series by what its tracker calls it, because most of a coming season has no row here.
CREATE TABLE season_picks (
  season      TEXT NOT NULL CHECK (season IN ('WINTER','SPRING','SUMMER','FALL')),
  year        INTEGER NOT NULL,
  provider    TEXT NOT NULL,                 -- 'anilist' | 'mal' | 'kitsu'
  external_id TEXT NOT NULL,
  pick        TEXT NOT NULL CHECK (pick IN ('keep','maybe','skip')),
  decided_at  INTEGER NOT NULL,              -- the order in which they go to the plan
  PRIMARY KEY (season, year, provider, external_id)
) STRICT;

-- When an episode was on, and when a source first had it from this group. The newest 8 of each series and group are kept.
CREATE TABLE release_delays (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  key       TEXT NOT NULL,                   -- the name of the group as it is compared
  name      TEXT NOT NULL,
  number    REAL NOT NULL,
  aired_at  INTEGER NOT NULL,
  out_at    INTEGER NOT NULL,
  PRIMARY KEY (series_id, key, number)
) STRICT;
