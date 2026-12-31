-- F121 (docs/reference/safety-more.md §6): what failed the Safety Check, or what the user called bad. It stays on this computer.
CREATE TABLE safety_known (
  id          INTEGER PRIMARY KEY,
  -- Of a torrent. For a file that came straight from a host, the key of its link.
  infohash    TEXT UNIQUE,
  -- Of a file, with its size: only a new file of the same size is hashed.
  sha256      TEXT UNIQUE,
  size_bytes  INTEGER,
  name        TEXT NOT NULL,
  -- A code of `safety/`, or 'user'.
  reason      TEXT NOT NULL,
  at          INTEGER NOT NULL,
  CHECK ((infohash IS NULL) <> (sha256 IS NULL)),
  CHECK (sha256 IS NULL OR size_bytes IS NOT NULL)
) STRICT;
CREATE INDEX idx_safety_known_size ON safety_known (size_bytes) WHERE sha256 IS NOT NULL;
