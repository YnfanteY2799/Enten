-- 0035: subtitles that come too early or too late in one file only. Contract: docs/reference/player.md §3, "Extras".
-- series_prefs.sub_delay_ms (0024) counts for every other file of the series.
CREATE TABLE file_delays (
  file_id      INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  sub_delay_ms INTEGER NOT NULL          -- more: later. 0 counts too: this file is right and the others are not
) STRICT;
