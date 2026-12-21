-- Options of one transfer (F82) and "boost what's next" (F166).
-- `seed_ratio` and `seed_hours` are already there: both NULL means the global goal, 0 means that rule never stops it.
ALTER TABLE torrents ADD COLUMN limit_kbps INTEGER CHECK (limit_kbps IS NULL OR limit_kbps > 0);
ALTER TABLE torrents ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('high','normal','low'));
-- The user put this row where it is. Boost and priorities leave it there.
ALTER TABLE torrents ADD COLUMN hand_placed INTEGER NOT NULL DEFAULT 0 CHECK (hand_placed IN (0, 1));
-- What's next of its series, with more of that series behind it. The engine keeps it up to date.
ALTER TABLE torrents ADD COLUMN boosted INTEGER NOT NULL DEFAULT 0 CHECK (boosted IN (0, 1));
