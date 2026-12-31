-- schema-v21-trackers.sql · migration 0048 (D-103, D-115)
-- Applies on top of the migrations before it. Contract: trackers-rules.md §4 and §10. Never edit a migration that shipped.

-- ---------- 0048_tracker_providers.sql ----------
-- 0048: the IDs a series has at each tracker, instead of one column for each. Contract: docs/reference/trackers-rules.md §4, §10.
-- `series.anilist_id`, `mal_id` and `kitsu_id` stay for now as a copy that only `trackers::ids` writes and nothing reads.
CREATE TABLE series_external_ids (
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  provider    TEXT NOT NULL,                 -- 'anilist' | 'mal' | 'kitsu', later others
  mode        TEXT NOT NULL CHECK (mode IN ('anime','manga')),   -- the one of the series: MyAnimeList and Kitsu count each apart
  external_id TEXT NOT NULL,
  origin      TEXT NOT NULL CHECK (origin IN ('user','provider','map','title')),
  PRIMARY KEY (series_id, provider),
  UNIQUE (provider, mode, external_id)
) STRICT;

INSERT INTO series_external_ids (series_id, provider, mode, external_id, origin)
  SELECT id, 'anilist', mode, CAST(anilist_id AS TEXT), 'provider' FROM series WHERE anilist_id IS NOT NULL
  UNION ALL
  SELECT id, 'mal', mode, CAST(mal_id AS TEXT), 'provider' FROM series WHERE mal_id IS NOT NULL
  UNION ALL
  SELECT id, 'kitsu', mode, CAST(kitsu_id AS TEXT), 'provider' FROM series WHERE kitsu_id IS NOT NULL;

-- Which ID of one tracker is which of another. Anime only, empty until the user says yes, and it can be fetched again.
CREATE TABLE id_map (
  anilist_id INTEGER,
  mal_id     INTEGER,
  kitsu_id   INTEGER
) STRICT;
CREATE INDEX id_map_anilist ON id_map(anilist_id) WHERE anilist_id IS NOT NULL;
CREATE INDEX id_map_mal     ON id_map(mal_id)     WHERE mal_id IS NOT NULL;
CREATE INDEX id_map_kitsu   ON id_map(kitsu_id)   WHERE kitsu_id IS NOT NULL;

-- Who said what is in `metadata_json`. Until now it was always AniList.
ALTER TABLE series ADD COLUMN metadata_from TEXT;
UPDATE series SET metadata_from = 'anilist' WHERE metadata_json IS NOT NULL OR metadata_at IS NOT NULL;
