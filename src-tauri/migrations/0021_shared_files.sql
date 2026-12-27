-- Share a whole series (D-87). Contract: docs/reference/library.md §6.12-7. Copy: docs/reference/schema-v13-shared-files.sql.

-- What a link that Enten made for several files has in it. files.torrent_file_id stays what brought the file.
CREATE TABLE shared_files (
  torrent_file_id INTEGER PRIMARY KEY REFERENCES torrent_files(id) ON DELETE CASCADE,
  -- NULL once the library forgot the file: the link is not whole any more, and is not shared again.
  file_id         INTEGER REFERENCES files(id) ON DELETE SET NULL
) STRICT;
CREATE INDEX idx_shared_files_file ON shared_files(file_id);
