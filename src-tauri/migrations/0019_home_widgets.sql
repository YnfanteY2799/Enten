-- Home widgets and section widths (26 Dec 2026). `home_blocks.type` no longer lists its kinds: SQLite cannot change a CHECK, so every new
-- kind meant building the table again. Rust knows them (`HomeBlockType::parse`) and refuses the rest. `home_cache` points at the table and
-- holds only answers that can be asked again, so it starts empty. The new config keys (`width`, `note`) live in the JSON of `config`.
CREATE TABLE home_blocks_new (
  id        TEXT PRIMARY KEY,
  mode      TEXT NOT NULL CHECK (mode IN ('anime', 'manga')),
  position  INTEGER NOT NULL CHECK (position >= 0),
  type      TEXT NOT NULL CHECK (type <> ''),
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
