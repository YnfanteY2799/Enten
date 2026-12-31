-- M10, step 2 (docs/reference/reader.md §7): whose copy of a chapter is read, and how fast it goes on by itself.
ALTER TABLE series_prefs ADD COLUMN reader_group TEXT;
ALTER TABLE series_prefs ADD COLUMN reader_scroll_speed INTEGER CHECK (reader_scroll_speed IS NULL OR reader_scroll_speed BETWEEN 1 AND 40);
ALTER TABLE series_prefs ADD COLUMN reader_turn_seconds INTEGER CHECK (reader_turn_seconds IS NULL OR reader_turn_seconds BETWEEN 3 AND 120);

-- How far a book was read while it still arrived (F120). It becomes the progress of its chapter when it is filed, and goes with the download.
CREATE TABLE arriving_pages (
  torrent_id  INTEGER NOT NULL REFERENCES torrents(id) ON DELETE CASCADE,
  file_index  INTEGER NOT NULL,
  page        INTEGER NOT NULL,
  pages       INTEGER NOT NULL,
  completed   INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  PRIMARY KEY (torrent_id, file_index)
) STRICT;
