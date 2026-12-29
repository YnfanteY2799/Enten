-- F123: how a series is watched, beside its tracks. NULL: as usual.
ALTER TABLE series_prefs ADD COLUMN speed REAL CHECK (speed IS NULL OR speed BETWEEN 0.25 AND 4);
ALTER TABLE series_prefs ADD COLUMN audio_delay_ms INTEGER;
ALTER TABLE series_prefs ADD COLUMN sub_delay_ms INTEGER;

-- The same for a video outside the Library.
ALTER TABLE opened_videos ADD COLUMN speed REAL CHECK (speed IS NULL OR speed BETWEEN 0.25 AND 4);
ALTER TABLE opened_videos ADD COLUMN audio_delay_ms INTEGER;
ALTER TABLE opened_videos ADD COLUMN sub_delay_ms INTEGER;
