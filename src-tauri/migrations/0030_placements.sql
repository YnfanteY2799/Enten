-- 0030: where a special or an OVA goes. docs/reference/library.md §6.14, "Specials and OVAs in their place".

CREATE TABLE placements (
  id        INTEGER PRIMARY KEY,
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,          -- the series it goes in
  after     REAL NOT NULL CHECK (after >= 0),                                  -- the episode, chapter or volume before it; 0: before the first
  unit_id   INTEGER UNIQUE REFERENCES units(id) ON DELETE CASCADE,             -- a special of that series, or
  guest_id  INTEGER UNIQUE REFERENCES series(id) ON DELETE CASCADE,            -- another series
  CHECK ((unit_id IS NULL) <> (guest_id IS NULL)),
  CHECK (guest_id IS NULL OR guest_id <> series_id)
) STRICT;
CREATE INDEX placements_series ON placements(series_id, after);
