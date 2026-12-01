-- 0002_safety.sql · Enten schema v2 (F31 Safety Check)
-- Additive. sources.mode already allows 'both' in 0001.

-- Per-file entries inside a torrent, including files we never write to disk.
CREATE TABLE torrent_files (
  id                INTEGER PRIMARY KEY,
  torrent_id        INTEGER NOT NULL REFERENCES torrents(id) ON DELETE CASCADE,
  index_in_torrent  INTEGER NOT NULL,
  relative_path     TEXT NOT NULL,
  size_bytes        INTEGER NOT NULL,
  selected          INTEGER NOT NULL DEFAULT 1,
  safety_decision   TEXT NOT NULL DEFAULT 'allow'
                    CHECK (safety_decision IN ('allow','deselect','warn','block')),
  safety_reason     TEXT,
  UNIQUE (torrent_id, index_in_torrent)
) STRICT;

CREATE TABLE safety_events (
  id               INTEGER PRIMARY KEY,
  infohash         TEXT,
  torrent_id       INTEGER REFERENCES torrents(id) ON DELETE SET NULL,
  torrent_file_id  INTEGER REFERENCES torrent_files(id) ON DELETE SET NULL,
  file_path        TEXT,
  stage            TEXT NOT NULL CHECK (stage IN ('pre_download','post_download','type_check','os_scan')),
  decision         TEXT NOT NULL CHECK (decision IN (
                     'allow','deselect','warn','block','quarantine','pass','fail','scan_unavailable'
                   )),
  reason           TEXT,
  scanner          TEXT,                    -- defender | quarantine-xattr | clamav | none
  at               INTEGER NOT NULL
) STRICT;
CREATE INDEX safety_events_torrent ON safety_events(torrent_id, at DESC);
CREATE INDEX safety_events_at ON safety_events(at DESC);
CREATE INDEX safety_events_infohash ON safety_events(infohash) WHERE infohash IS NOT NULL;

-- Optional user-subscribed blocklist entries (Polished). Harmless if empty in MVP.
CREATE TABLE safety_blocklist (
  kind        TEXT NOT NULL CHECK (kind IN ('infohash','uploader')),
  value       TEXT NOT NULL,
  source_url  TEXT,
  added_at    INTEGER NOT NULL,
  PRIMARY KEY (kind, value)
) STRICT;
