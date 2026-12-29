-- 0033: a picture out of each video. docs/reference/library.md §6.14, "Pictures of the episodes".

CREATE TABLE file_frames (              -- the picture itself is in images/frames. A row counts while size and date are those of the file
  file_id    INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  size_bytes INTEGER NOT NULL,
  mtime      INTEGER NOT NULL,
  found      INTEGER NOT NULL CHECK (found IN (0, 1))                          -- 0: there is none to be had
) STRICT;
