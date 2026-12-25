-- Home sections (F68, 25 Dec 2026): `home_blocks.type` takes the eleven library sections of the section builder. SQLite cannot change a
-- CHECK, so the table is built again with its rows. `home_cache` points at it and holds only answers that can be asked again, so it starts
-- empty. The new config keys (`genre`, `seedSeriesId`, `filter`) live in the JSON of `config`.
CREATE TABLE home_blocks_new (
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
              'tracker_list',
              'plan_list',
              'recently_added',
              'almost_done',
              'by_genre',
              'because_you',
              'custom_filter',
              'tonight_30',
              'followed_week',
              'finale_soon',
              'ready_offline',
              'unread_volumes'
            )),
  config    TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config)),
  -- Immediate, see 0003: park the rows before positions are swapped.
  UNIQUE (mode, position)
) STRICT;

INSERT INTO home_blocks_new (id, mode, position, type, config)
SELECT id, mode, position, type, config FROM home_blocks;

DROP TABLE home_cache;
DROP TABLE home_blocks;
ALTER TABLE home_blocks_new RENAME TO home_blocks;

CREATE TABLE home_cache (
  block_id    TEXT PRIMARY KEY REFERENCES home_blocks(id) ON DELETE CASCADE,
  fetched_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  payload     TEXT NOT NULL CHECK (json_valid(payload))
) STRICT;
