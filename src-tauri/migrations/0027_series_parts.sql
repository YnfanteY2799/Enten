-- D-93: AniList entries that are one series here, and series that hold another one on disk. Every row says where the
-- numbers of `from_id` belong, so that the files that come later go there too.
CREATE TABLE series_parts (
  id             INTEGER PRIMARY KEY,
  kind           TEXT NOT NULL CHECK (kind IN ('merge', 'split')),
  from_id        INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  into_id        INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  -- The kind that is counted: 'episode', 'chapter' or 'volume'.
  unit           TEXT NOT NULL CHECK (unit IN ('episode', 'chapter', 'volume')),
  -- merge: the first and last number they have in `into_id`. split: the ones they had in `from_id`. No `last`: to the end.
  first          REAL NOT NULL,
  last           REAL,
  -- Added to a number of `from_id`.
  shift          INTEGER NOT NULL,
  shift_volumes  INTEGER NOT NULL DEFAULT 0,
  shift_specials INTEGER NOT NULL DEFAULT 0,
  -- merge: what AniList says of `into_id` alone.
  own            TEXT CHECK (own IS NULL OR json_valid(own)),
  created_at     INTEGER NOT NULL,
  CHECK (from_id <> into_id)
) STRICT;
CREATE UNIQUE INDEX series_parts_merged ON series_parts(from_id) WHERE kind = 'merge';
CREATE INDEX series_parts_from ON series_parts(from_id);
CREATE INDEX series_parts_into ON series_parts(into_id);
