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
