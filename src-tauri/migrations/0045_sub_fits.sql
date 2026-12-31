-- 0045: subtitles that were fitted to the sound (F44). Contract: docs/reference/player.md §3, "Subtitles as you like them".
-- JSON [{"lang","title","beside","ms","stretch"}], one for each of the subtitles of this video. An episode has its own too: its series does not get them.
ALTER TABLE file_prefs ADD COLUMN sub_fits TEXT CHECK (sub_fits IS NULL OR json_valid(sub_fits));
ALTER TABLE opened_videos ADD COLUMN sub_fits TEXT CHECK (sub_fits IS NULL OR json_valid(sub_fits));
