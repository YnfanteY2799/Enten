-- schema-v19-player-picture.sql · migration 0039 (F44; D-99)
-- Applies on top of 0001–0038. Contract: player.md §3 and §5. Never edit a migration that shipped.

-- ---------- 0039_added_subtitles.sql ----------
-- 0039: subtitles added while a video outside the Library plays (F44). Contract: docs/reference/player.md §3, "Subtitles as you like them".
-- They stay where they are, so only their places are kept: JSON [{"path","lang"}]. An episode of the Library gets its own copy instead.
ALTER TABLE opened_videos ADD COLUMN sub_files TEXT CHECK (sub_files IS NULL OR json_valid(sub_files));
