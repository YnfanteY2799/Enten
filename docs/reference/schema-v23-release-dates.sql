-- schema-v23-release-dates.sql · migration 0050 (D-115)
-- Applies on top of the migrations before it. Contract: trackers-rules.md §10. Never edit a migration that shipped.

-- ---------- 0050_release_dates.sql ----------
-- 0050: when an episode or chapter of a followed series first came out at a source (M09 step 4). No tracker dates manga, and
-- in Local nobody dates anything: the usual gap between these says when the next one comes. trackers-rules.md §9, §10.
CREATE TABLE release_dates (
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  kind      TEXT NOT NULL CHECK (kind IN ('episode','chapter','volume','special')),
  number    REAL NOT NULL,
  out_at    INTEGER NOT NULL,
  PRIMARY KEY (series_id, kind, number)
) STRICT;
