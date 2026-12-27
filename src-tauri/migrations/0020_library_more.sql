-- Seven more things for the Library (D-87). Contract: docs/reference/library.md §6.12. Copy: docs/reference/schema-v12-library-more.sql.

-- F128: the user's own covers. In the database, so that a backup has them.
CREATE TABLE series_covers (
  series_id  INTEGER PRIMARY KEY REFERENCES series(id) ON DELETE CASCADE,
  -- A JPEG of at most 600 x 900.
  image      BLOB NOT NULL,
  -- '#rrggbb', for spines and backgrounds, as series.cover_color. NULL takes that one.
  color      TEXT,
  -- Also the version in the picture's address: a new picture is a new address.
  updated_at INTEGER NOT NULL
) STRICT;

-- F40: *Keep both*. The files of these units are not offered as duplicates.
CREATE TABLE cleanup_keep (
  unit_id    INTEGER PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
) STRICT;

-- Part of F51: the date the user wants to be done by. NULL for none.
ALTER TABLE library_items ADD COLUMN finish_by INTEGER;
