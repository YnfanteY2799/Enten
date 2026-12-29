-- 0029: seen again, and how it was before. docs/reference/library.md §6.14, "Watched again".

CREATE TABLE rewatches (                 -- one row each time a series is begun again; library_items.repeat_count is how often it was finished again
  id          INTEGER PRIMARY KEY,
  series_id   INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  started_at  INTEGER NOT NULL,
  finished_at INTEGER,                   -- NULL: going on
  before      TEXT NOT NULL CHECK (json_valid(before))   -- { status, units: [{ unit, positionS, page, pages, fraction, completed, completedAt, updatedAt }] }
) STRICT;
CREATE UNIQUE INDEX rewatches_open ON rewatches(series_id) WHERE finished_at IS NULL;
CREATE INDEX rewatches_series ON rewatches(series_id, started_at);

-- What was done before the series was begun again. It still counts as done in the numbers and in an export.
CREATE VIEW done_before AS
SELECT r.series_id, j.value ->> 'unit' AS unit_id, j.value ->> 'completedAt' AS completed_at
FROM rewatches r, json_each(r.before, '$.units') j
WHERE r.finished_at IS NULL AND j.value ->> 'completed' = 1;
