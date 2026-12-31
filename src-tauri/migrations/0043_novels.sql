-- M10, step 3 (docs/reference/novel.md §7): where a novel was left. `progress` has how much of it was read; this is the paragraph, of this file.
CREATE TABLE novel_places (
  file_id     INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  part        INTEGER NOT NULL CHECK (part >= 0),
  block       INTEGER NOT NULL CHECK (block >= 0),
  at          INTEGER NOT NULL
) STRICT;

-- The bookmarks of a volume. `file_id`, `part` and `block` are where it was put; in another copy of the volume `fraction` and `words` find it.
CREATE TABLE novel_marks (
  id          INTEGER PRIMARY KEY,
  unit_id     INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  file_id     INTEGER REFERENCES files(id) ON DELETE SET NULL,
  part        INTEGER NOT NULL CHECK (part >= 0),
  block       INTEGER NOT NULL CHECK (block >= 0),
  fraction    REAL NOT NULL CHECK (fraction BETWEEN 0 AND 1),
  words       TEXT NOT NULL,
  at          INTEGER NOT NULL
) STRICT;
CREATE INDEX novel_marks_unit ON novel_marks (unit_id);
CREATE INDEX novel_marks_file ON novel_marks (file_id);
