-- F8, D-100 (docs/reference/reader.md §7): how a series is read. NULL: what Enten finds out.
ALTER TABLE series_prefs ADD COLUMN reader_mode TEXT CHECK (reader_mode IS NULL OR reader_mode IN ('paged','webtoon'));
ALTER TABLE series_prefs ADD COLUMN reader_direction TEXT CHECK (reader_direction IS NULL OR reader_direction IN ('rtl','ltr'));
ALTER TABLE series_prefs ADD COLUMN reader_first_alone INTEGER CHECK (reader_first_alone IS NULL OR reader_first_alone IN (0, 1));
