-- F70 saved searches: a query and its filters, per mode. One row per query in a mode; saving it again replaces the filters.
-- `filters_json` is the Search page's filter state as the page wrote it (quality, kind, trusted, seeders, group, sort, sources).
-- `notify` is the bell. Nothing reads it until the F5 poll runs saved searches.
CREATE TABLE saved_searches (
  id           INTEGER PRIMARY KEY,
  mode         TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  query        TEXT NOT NULL,
  filters_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(filters_json)),
  notify       INTEGER NOT NULL DEFAULT 0 CHECK (notify IN (0, 1)),
  last_seen_at INTEGER,
  created_at   INTEGER NOT NULL,
  UNIQUE (mode, query)
) STRICT;
