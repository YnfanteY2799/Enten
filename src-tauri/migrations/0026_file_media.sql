-- D-93: what a file is and whether all of it is there, as far as Enten looked. A row counts while the size and date are
-- those of the file.
CREATE TABLE file_media (
  file_id INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  size_bytes INTEGER NOT NULL,
  mtime INTEGER NOT NULL,
  looked_at INTEGER NOT NULL,
  -- `unread`: a kind of file Enten cannot look into.
  whole TEXT NOT NULL CHECK (whole IN ('ok', 'broken', 'cut', 'holes', 'unread')),
  error TEXT,
  duration_s REAL,
  width INTEGER,
  height INTEGER,
  codec TEXT,
  depth INTEGER,
  hdr TEXT,
  audio TEXT NOT NULL DEFAULT '[]',
  subs TEXT NOT NULL DEFAULT '[]',
  -- The user said that it is fine as it is.
  fine_at INTEGER
) STRICT;
