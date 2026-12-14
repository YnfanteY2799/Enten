-- schema-v6-planner-stats-draft.sql · SeaDex, planner, watch order, filler skip, calendar delays, tracker stats (F73–F79) (DRAFT, docs v1.2)
--
-- NOT a migration. Cut real migrations when each feature is scheduled (ROADMAP-PHASES.md).
-- Applies on top of schema-v1 … v5 drafts. Conventions as schema-v1.sql (unix seconds, json_valid checks).
-- Verified 3 Dec 2026: loads cleanly after v1, v2, v3, v4-mvp, v4-polished, v5 (Python sqlite3, ENTEN_PATH stubbed).
-- F79 needs no table: it reuses v5 (source_kinds, host_resolvers, http_transfers) on the Series page.
-- F76 reuses units.marker / units.marker_src (v1) and community_lists (v1 + v4 kind); marker_src gains 'suggested'.

PRAGMA foreign_keys = ON;

-- ── F73 SeaDex (releases.moe) ──────────────────────────────────────────────
-- One row per series per lookup; refreshed at most every 7 days; never a bulk mirror.
CREATE TABLE seadex_cache (
  anilist_id    INTEGER PRIMARY KEY,
  fetched_at    INTEGER NOT NULL,
  found         INTEGER NOT NULL DEFAULT 0,               -- 0 = SeaDex has no entry
  incomplete    INTEGER NOT NULL DEFAULT 0,
  notes         TEXT,
  entry_json    TEXT CHECK (entry_json IS NULL OR json_valid(entry_json))   -- raw entry for debugging, trimmed
);

CREATE TABLE seadex_releases (
  anilist_id    INTEGER NOT NULL REFERENCES seadex_cache(anilist_id) ON DELETE CASCADE,
  infohash      TEXT,                                      -- lowercase hex; NULL when redacted (private tracker)
  release_group TEXT,
  tracker       TEXT,                                      -- 'Nyaa', 'AB', … as SeaDex reports it
  is_best       INTEGER NOT NULL DEFAULT 0,
  dual_audio    INTEGER NOT NULL DEFAULT 0,
  tags_json     TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags_json)),
  files_json    TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(files_json))  -- [{name,length}] for name matching
);
CREATE INDEX seadex_releases_hash ON seadex_releases(infohash) WHERE infohash IS NOT NULL;
CREATE INDEX seadex_releases_series ON seadex_releases(anilist_id, is_best DESC);

-- Upgrade suggestions shown on the Series page (F73) — dismissals are remembered.
CREATE TABLE upgrade_suggestions (
  series_id     INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  infohash      TEXT NOT NULL,
  reason        TEXT NOT NULL CHECK (reason IN ('seadex_best','higher_group','bd')),
  created_at    INTEGER NOT NULL,
  state         TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','queued','dismissed','done')),
  PRIMARY KEY (series_id, infohash)
);

-- Rule options (F73, F76). SQLite ADD COLUMN with constant defaults is fine.
ALTER TABLE follow_rules ADD COLUMN prefer_seadex INTEGER NOT NULL DEFAULT 1;   -- batches / BD upgrades only
ALTER TABLE follow_rules ADD COLUMN skip_filler   INTEGER NOT NULL DEFAULT 0;   -- NULL-free; global default in settings

-- ── F74 season planner ─────────────────────────────────────────────────────
CREATE TABLE season_picks (
  season        TEXT NOT NULL CHECK (season IN ('WINTER','SPRING','SUMMER','FALL')),
  season_year   INTEGER NOT NULL,
  anilist_id    INTEGER NOT NULL,                          -- may not be in `series` yet
  pick          TEXT NOT NULL CHECK (pick IN ('keep','maybe','skip')),
  position      INTEGER NOT NULL DEFAULT 0,                -- planner order → plan_order on send
  decided_at    INTEGER NOT NULL,
  followed_at   INTEGER,                                   -- auto-follow fired on premiere
  outcome       TEXT CHECK (outcome IN ('finished','behind','dropped','not_started','carried')),
  PRIMARY KEY (season, season_year, anilist_id)
);

-- ── F75 franchise watch order ──────────────────────────────────────────────
CREATE TABLE franchise_order (
  root_anilist_id INTEGER NOT NULL,                        -- earliest entry of the franchise graph
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  anilist_id    INTEGER NOT NULL,
  relation      TEXT NOT NULL,                             -- PREQUEL, SEQUEL, SIDE_STORY, SPIN_OFF, SUMMARY…
  release_pos   INTEGER NOT NULL,
  chrono_pos    INTEGER,                                   -- NULL until a list or the user provides it
  optional      INTEGER NOT NULL DEFAULT 0,
  source        TEXT NOT NULL DEFAULT 'anilist',           -- 'anilist' | 'user' | community_lists.url
  updated_at    INTEGER NOT NULL,
  PRIMARY KEY (root_anilist_id, mode, anilist_id)
);
-- community_lists.kind gains 'chrono' (real migration rebuilds the CHECK: kind IN ('filler','adaptation','chrono')).

-- ── F77 calendar: learned group delays ─────────────────────────────────────
CREATE TABLE release_delays (                              -- ring buffer: last 8 samples per series × group
  series_id     INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  release_group TEXT NOT NULL,
  unit_number   REAL NOT NULL,
  aired_at      INTEGER NOT NULL,                          -- AniList airingSchedule.airingAt
  seen_at       INTEGER NOT NULL,                          -- first time a source returned the file
  PRIMARY KEY (series_id, release_group, unit_number)
);
CREATE INDEX release_delays_group ON release_delays(release_group, seen_at DESC);
-- median per group = view below (SQLite has no MEDIAN; the app computes it, the view gives the samples)
CREATE VIEW release_delay_samples AS
  SELECT release_group, series_id, (seen_at - aired_at) / 60 AS delay_min, seen_at
  FROM release_delays WHERE seen_at >= aired_at;

-- Manga chapter schedule estimates (F77 manga) are computed from history + source results; cache only.
CREATE TABLE chapter_cadence (
  series_id     INTEGER PRIMARY KEY REFERENCES series(id) ON DELETE CASCADE,
  rhythm        TEXT NOT NULL CHECK (rhythm IN ('weekly','biweekly','monthly','irregular','hiatus')),
  weekday       INTEGER CHECK (weekday BETWEEN 0 AND 6),
  next_estimate INTEGER,
  confidence    REAL NOT NULL DEFAULT 0 CHECK (confidence BETWEEN 0 AND 1),
  computed_at   INTEGER NOT NULL
);

-- ── F78 stats profile ──────────────────────────────────────────────────────
CREATE TABLE tracker_stats_cache (
  service       TEXT NOT NULL CHECK (service IN ('anilist','mal','kitsu')),
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  fetched_at    INTEGER NOT NULL,
  stats_json    TEXT NOT NULL CHECK (json_valid(stats_json)),   -- service-native shape, rendered with its own labels
  PRIMARY KEY (service, mode)
);

CREATE TABLE stats_discrepancies (                         -- produced by each sync, resolved by the user
  id            INTEGER PRIMARY KEY,
  series_id     INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  service       TEXT NOT NULL CHECK (service IN ('anilist','mal','kitsu')),
  field         TEXT NOT NULL CHECK (field IN ('progress','score','status','missing')),
  local_value   TEXT,
  remote_value  TEXT,
  found_at      INTEGER NOT NULL,
  resolution    TEXT CHECK (resolution IN ('push_local','pull_remote','unify','ignore')),
  resolved_at   INTEGER
);
CREATE INDEX stats_discrepancies_open ON stats_discrepancies(service) WHERE resolution IS NULL;

CREATE TABLE milestones (
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  kind          TEXT NOT NULL,                             -- 'units_total','completed_total','season_100','seeded_tb'…
  value         INTEGER NOT NULL,
  series_id     INTEGER REFERENCES series(id) ON DELETE SET NULL,
  reached_at    INTEGER NOT NULL,
  UNIQUE (mode, kind, value)
);
