-- schema-v19-player-picture.sql · migrations 0039 and 0040 (F44, F37; D-99)
-- Applies on top of 0001–0038. Contract: player.md §3 and §5. Never edit a migration that shipped.

-- ---------- 0039_added_subtitles.sql ----------
-- 0039: subtitles added while a video outside the Library plays (F44). Contract: docs/reference/player.md §3, "Subtitles as you like them".
-- They stay where they are, so only their places are kept: JSON [{"path","lang"}]. An episode of the Library gets its own copy instead.
ALTER TABLE opened_videos ADD COLUMN sub_files TEXT CHECK (sub_files IS NULL OR json_valid(sub_files));

-- ---------- 0040_player_picture.sql ----------
-- 0040: how the picture is shown (F37): filled, zoomed, with another shape, cleaned of lines. Contract: docs/reference/player.md §3, "The picture".
-- JSON {"fill","zoom","shape","lines"}, one for a series and one for a video outside the Library. NULL: as in the file.
ALTER TABLE series_prefs ADD COLUMN picture TEXT CHECK (picture IS NULL OR json_valid(picture));
ALTER TABLE opened_videos ADD COLUMN picture TEXT CHECK (picture IS NULL OR json_valid(picture));
