-- schema-v13-shared-files.sql · migration 0021 (Milestone 08, docs v1.26; D-87)
-- Applies on top of 0001–0020. Contract: library.md §6.12-7. Never edit a migration that shipped.

-- What a link that Enten made for several files has in it. files.torrent_file_id stays what brought the file.
CREATE TABLE shared_files (
  torrent_file_id INTEGER PRIMARY KEY REFERENCES torrent_files(id) ON DELETE CASCADE,
  -- NULL once the library forgot the file: the link is not whole any more, and is not shared again.
  file_id         INTEGER REFERENCES files(id) ON DELETE SET NULL
) STRICT;
CREATE INDEX idx_shared_files_file ON shared_files(file_id);
