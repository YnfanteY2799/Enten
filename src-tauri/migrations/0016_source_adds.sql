-- Sources that add nothing (25 Dec 2026): per source, the searches it answered while another source answered too
-- (compared_count), and in how many of those it had a release no other source had (added_count). Counted by
-- search_query once a search is done; no table of its own.
ALTER TABLE source_prefs ADD COLUMN compared_count INTEGER NOT NULL DEFAULT 0 CHECK (compared_count >= 0);
ALTER TABLE source_prefs ADD COLUMN added_count INTEGER NOT NULL DEFAULT 0 CHECK (added_count >= 0);
