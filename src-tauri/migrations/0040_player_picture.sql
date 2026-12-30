-- 0040: how the picture is shown (F37): filled, zoomed, with another shape, cleaned of lines. Contract: docs/reference/player.md §3, "The picture".
-- JSON {"fill","zoom","shape","lines"}, one for a series and one for a video outside the Library. NULL: as in the file.
ALTER TABLE series_prefs ADD COLUMN picture TEXT CHECK (picture IS NULL OR json_valid(picture));
ALTER TABLE opened_videos ADD COLUMN picture TEXT CHECK (picture IS NULL OR json_valid(picture));
