-- Files that come straight from a host over HTTPS, next to the torrents (F64).
-- The states are the ones torrents use, so the queue, the Safety Check and the UI read both alike:
-- `scanning` is the check after the download, and an `error` that starts with `safety:` is in quarantine.
CREATE TABLE http_transfers (
  id            INTEGER PRIMARY KEY,
  mode          TEXT NOT NULL CHECK (mode IN ('anime','manga')),
  -- Names its folder under incomplete, quarantine and completed, like an infohash does for a torrent.
  key           TEXT NOT NULL UNIQUE,
  -- The link as it was given. Where it redirects to is never saved: that address can carry a token.
  url           TEXT NOT NULL,
  host          TEXT NOT NULL,
  filename      TEXT NOT NULL,
  size_bytes    INTEGER,
  done_bytes    INTEGER NOT NULL DEFAULT 0,
  -- ETag or Last-Modified: a resume only continues the same file.
  validator     TEXT,
  -- The host can send the rest of a file.
  resumable     INTEGER NOT NULL DEFAULT 0 CHECK (resumable IN (0, 1)),
  state         TEXT NOT NULL CHECK (state IN ('queued','downloading','paused','scanning','completed','error')),
  error         TEXT,
  queue_pos     INTEGER,
  hand_placed   INTEGER NOT NULL DEFAULT 0 CHECK (hand_placed IN (0, 1)),
  boosted       INTEGER NOT NULL DEFAULT 0 CHECK (boosted IN (0, 1)),
  added_at      INTEGER NOT NULL,
  completed_at  INTEGER
) STRICT;
CREATE INDEX http_transfers_state ON http_transfers(mode, state);
