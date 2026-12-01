-- 0003_home.sql · Enten schema v3 (Configurable Home, F32)
-- Collections (Polished) are 0004_collections.sql.

-- One row per block on a mode's Home. Anime and manga layouts are independent.
-- UNIQUE (mode, position) also serves as the lookup index.
CREATE TABLE home_blocks (
  id        TEXT PRIMARY KEY,
  mode      TEXT NOT NULL CHECK (mode IN ('anime', 'manga')),
  position  INTEGER NOT NULL CHECK (position >= 0),
  type      TEXT NOT NULL CHECK (type IN (
              'hero',
              'continue',
              'followed_new',
              'source_latest',
              'recently_downloaded',
              'airing_today',
              'tracker_trending',
              'tracker_seasonal',
              'tracker_list'
            )),
  -- JSON object: { title?, layout, limit, sourceId?, query?, filters?, listKind?, provider? }
  config    TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config)),
  -- UNIQUE is immediate. SQLite cannot defer it, so a swap has to park every
  -- row off its old position first: position = position + 1000000, then the finals.
  UNIQUE (mode, position)
) STRICT;

-- Cached payloads for blocks that hit a source or tracker. Library-backed blocks may skip this
-- table and query live. Offline reads return a row even when expires_at is in the past (caller sets stale=true).
CREATE TABLE home_cache (
  block_id    TEXT PRIMARY KEY REFERENCES home_blocks(id) ON DELETE CASCADE,
  fetched_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  payload     TEXT NOT NULL CHECK (json_valid(payload))
) STRICT;
