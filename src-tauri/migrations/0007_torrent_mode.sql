-- The torrent list is per mode. Existing rows predate the column and stay anime.
ALTER TABLE torrents ADD COLUMN mode TEXT NOT NULL DEFAULT 'anime'
  CHECK (mode IN ('anime', 'manga'));
