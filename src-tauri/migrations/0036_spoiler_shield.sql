-- 0036: the spoiler shield of one series (F46, D-98). Contract: docs/reference/library.md §6.17.
-- NULL, or no row, follows spoilers.enabled.
ALTER TABLE series_prefs ADD COLUMN spoiler_shield INTEGER CHECK (spoiler_shield IS NULL OR spoiler_shield IN (0, 1));
