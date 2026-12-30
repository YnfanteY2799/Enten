-- schema-v18-library-four.sql · migrations 0036, 0037 and 0038 (F46, F27, F76, F53; D-98)
-- Applies on top of 0001–0035. Contract: library.md §6.17. Never edit a migration that shipped.
-- Favorite people (F157) needed none: `favorites` had their kinds since 0018.

-- ---------- 0036_spoiler_shield.sql ----------
-- 0036: the spoiler shield of one series (F46, D-98). Contract: docs/reference/library.md §6.17.
-- NULL, or no row, follows spoilers.enabled.
ALTER TABLE series_prefs ADD COLUMN spoiler_shield INTEGER CHECK (spoiler_shield IS NULL OR spoiler_shield IN (0, 1));

-- ---------- 0037_filler.sql ----------
-- 0037: filler and recaps are passed over (F27, F76, D-98). Contract: docs/reference/library.md §6.17.
-- NULL, or no row, follows filler.skip.
ALTER TABLE series_prefs ADD COLUMN canon_only INTEGER CHECK (canon_only IS NULL OR canon_only IN (0, 1));

CREATE INDEX units_marked ON units(series_id) WHERE marker IS NOT NULL;

-- The episodes that are not asked for: not next, not missing, not in the way of finishing. They stay where they are.
-- `filler.skip` in app_state is a copy of the setting, written by library/filler.rs.
CREATE VIEW skipped AS
SELECT u.id AS unit_id FROM units u LEFT JOIN series_prefs p ON p.series_id = u.series_id
WHERE u.marker IN ('filler', 'recap')
  AND COALESCE(p.canon_only, (SELECT value = '1' FROM app_state WHERE key = 'filler.skip'), 0) = 1;

-- ---------- 0038_series_links.sql ----------
-- 0038: where an anime ends in its manga (F53, D-98). Contract: docs/reference/library.md §6.17.
-- Two ids and a number, and nothing else of the other mode. Nobody publishes this: the user says it.
CREATE TABLE series_links (
  anime_series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  manga_series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  covered_through REAL NOT NULL CHECK (covered_through > 0),   -- the last chapter the anime tells
  origin          TEXT NOT NULL DEFAULT 'user' CHECK (origin IN ('user', 'community', 'estimate')),
  updated_at      INTEGER NOT NULL,
  PRIMARY KEY (anime_series_id, manga_series_id)
) STRICT;
CREATE INDEX series_links_manga ON series_links(manga_series_id);
