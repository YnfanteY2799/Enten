-- 0053: an index for the columns that point at another table and had none.
-- Without one, deleting a row of the other table reads this whole table to find who points at it. Taking a library
-- folder with 18,000 files out took almost four minutes for that reason (files.superseded_by points back at files).
-- Where the column is empty in most rows, only the rows that have it are in the index.
-- Left as they are: the three `service` columns of the sync tables (three accounts at most) and sources.repo_url (a
-- handful of repos). One read of a small table when an account or a repo goes is fine.
CREATE INDEX files_superseded ON files(superseded_by) WHERE superseded_by IS NOT NULL;
CREATE INDEX history_unit ON history(unit_id);
CREATE INDEX captures_unit ON captures(unit_id) WHERE unit_id IS NOT NULL;
CREATE INDEX torrents_series ON torrents(series_id) WHERE series_id IS NOT NULL;
CREATE INDEX torrents_rule ON torrents(rule_id) WHERE rule_id IS NOT NULL;
CREATE INDEX torrents_source ON torrents(source_id) WHERE source_id IS NOT NULL;
CREATE INDEX http_transfers_series ON http_transfers(series_id) WHERE series_id IS NOT NULL;
CREATE INDEX http_transfers_file ON http_transfers(file_id) WHERE file_id IS NOT NULL;
CREATE INDEX safety_events_torrent_file ON safety_events(torrent_file_id) WHERE torrent_file_id IS NOT NULL;
CREATE INDEX notifications_series ON notifications(series_id) WHERE series_id IS NOT NULL;
CREATE INDEX series_aliases_series ON series_aliases(series_id);
CREATE INDEX sync_queue_series ON sync_queue(series_id);
CREATE INDEX sync_conflicts_series ON sync_conflicts(series_id);
CREATE INDEX rule_decisions_rule ON rule_decisions(rule_id) WHERE rule_id IS NOT NULL;
CREATE INDEX rule_decisions_group ON rule_decisions(group_id) WHERE group_id IS NOT NULL;
CREATE INDEX people_credits_character ON people_credits(character_id) WHERE character_id IS NOT NULL;
