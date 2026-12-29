-- F45: stills, clips and GIFs the user took in Enten's own player. The files belong to the user: a row that goes leaves its file alone.
CREATE TABLE captures (
  id         INTEGER PRIMARY KEY,
  series_id  INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  unit_id    INTEGER REFERENCES units(id) ON DELETE SET NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('still','clip','gif')),
  path       TEXT NOT NULL,
  position_s REAL,
  duration_s REAL,
  note       TEXT,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX captures_series ON captures(series_id, created_at);
