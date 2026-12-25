-- Which sources find what you download (25 Dec 2026): a lasting tally per source. torrent_add tags a new
-- download with the search result's source (torrents.source_id) and counts it here once; removing the
-- download keeps the count.
ALTER TABLE source_prefs ADD COLUMN found_count INTEGER NOT NULL DEFAULT 0 CHECK (found_count >= 0);
ALTER TABLE source_prefs ADD COLUMN found_at INTEGER;
