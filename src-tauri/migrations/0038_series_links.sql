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
