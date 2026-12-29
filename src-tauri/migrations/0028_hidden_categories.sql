-- 0028: categories that stay out of sight until the PIN or Windows Hello. docs/reference/library.md §6.14, "Hidden categories".

ALTER TABLE collections ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1));

-- The series nobody is to see now. Every list of the library leaves them out. `veil` is written by library/hidden.rs.
CREATE VIEW veiled AS
SELECT ci.series_id FROM collection_items ci JOIN collections c ON c.id = ci.collection_id
WHERE c.hidden = 1 AND EXISTS (SELECT 1 FROM app_state WHERE key = 'veil' AND value = '1');
