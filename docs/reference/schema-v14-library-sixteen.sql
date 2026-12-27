-- schema-v14-library-sixteen.sql · migration 0022 (Milestone 08, docs v1.27; D-88)
-- Applies on top of 0001–0021. Contract: library.md §6.13. Never edit a migration that shipped.

CREATE TABLE collections (               -- 1. The app says "category". M21 adds the ones that fill themselves
  id         INTEGER PRIMARY KEY,
  mode       TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  name       TEXT NOT NULL COLLATE NOCASE,
  position   INTEGER NOT NULL,
  sort       TEXT NOT NULL DEFAULT 'mine',
  takes_new  INTEGER NOT NULL DEFAULT 0 CHECK (takes_new IN (0, 1)),
  created_at INTEGER NOT NULL,
  UNIQUE (mode, name)
) STRICT;
CREATE UNIQUE INDEX collections_takes_new ON collections(mode) WHERE takes_new = 1;
CREATE TABLE collection_items (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  series_id     INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  PRIMARY KEY (collection_id, series_id)
) STRICT;
CREATE INDEX collection_items_series ON collection_items(series_id);
-- "New series go here". A series that comes back is not new: it is still in its categories
CREATE TRIGGER library_items_category AFTER INSERT ON library_items
BEGIN
  INSERT OR IGNORE INTO collection_items (collection_id, series_id, position)
  SELECT c.id, NEW.series_id, (SELECT COALESCE(MAX(position) + 1, 0) FROM collection_items WHERE collection_id = c.id)
  FROM collections c JOIN series s ON s.mode = c.mode WHERE c.takes_new = 1 AND s.id = NEW.series_id;
END;

ALTER TABLE library_items ADD COLUMN note TEXT;                                -- 2
ALTER TABLE files ADD COLUMN inside TEXT CHECK (inside IS NULL OR json_valid(inside));   -- 6, 12: what ComicInfo and the pages say
ALTER TABLE torrents ADD COLUMN seed_from INTEGER NOT NULL DEFAULT 0;          -- 14: uploaded_bytes when it was last shared again

CREATE TABLE picture_cache (             -- 13. Can be fetched again
  series_id  INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('cover','banner')),
  url        TEXT NOT NULL,              -- the AniList address it came from
  bytes      INTEGER NOT NULL,
  fetched_at INTEGER NOT NULL,
  PRIMARY KEY (series_id, kind)
) STRICT;

CREATE TABLE relation_nodes (            -- 16. AniList's facts of each part, also of ones that are not in the library
  anilist_id INTEGER PRIMARY KEY,
  mode       TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  media      TEXT NOT NULL CHECK (json_valid(media)),
  asked_at   INTEGER                     -- NULL: only seen beside another one, its own relations are not known
) STRICT;
CREATE TABLE relation_edges (
  from_anilist_id INTEGER NOT NULL REFERENCES relation_nodes(anilist_id) ON DELETE CASCADE,
  to_anilist_id   INTEGER NOT NULL REFERENCES relation_nodes(anilist_id) ON DELETE CASCADE,
  relation_type   TEXT NOT NULL,
  PRIMARY KEY (from_anilist_id, to_anilist_id, relation_type)
) STRICT;
CREATE INDEX relation_edges_to ON relation_edges(to_anilist_id);
CREATE TABLE franchise_prefs (           -- the user's own: kept when AniList is asked again
  anilist_id INTEGER PRIMARY KEY,
  position   INTEGER,                    -- "My order"
  apart      INTEGER NOT NULL DEFAULT 0 CHECK (apart IN (0, 1))
) STRICT;
