-- schema-v8-download-controls-draft.sql
-- Draft (docs v1.7, RC-12), not a migration yet. Schema v1 rules hold: paths are TEXT NOT NULL with a normalised form, ids are INTEGER PRIMARY KEY.

-- Profile-scoped overrides for the settings marked "profile" in download-controls.md §2.
-- Missing row = fall back to the device value in settings.json.
CREATE TABLE profile_settings (
  profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  key        TEXT    NOT NULL,                 -- e.g. 'folders.anime', 'downloads.queueOrder', 'downloads.autoGrab'
  value_json TEXT    NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (profile_id, key)
);

-- Per-transfer options set from the detail sheet.
CREATE TABLE transfer_options (
  transfer_id   INTEGER PRIMARY KEY REFERENCES transfers(id) ON DELETE CASCADE,
  limit_kbps    INTEGER,                       -- NULL = none
  priority      TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('high','normal','low')),
  seed_until    TEXT NOT NULL DEFAULT 'default' CHECK (seed_until IN ('default','ratio1','ratio2','hours48','never')),
  skipped_files TEXT NOT NULL DEFAULT '[]'     -- JSON array of relative paths the user left out
);

-- Queue order per profile and mode ("Mine"). Rows missing here sort after the listed ones.
CREATE TABLE queue_order (
  profile_id  INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  mode        TEXT    NOT NULL CHECK (mode IN ('anime','manga')),
  transfer_id INTEGER NOT NULL REFERENCES transfers(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  PRIMARY KEY (profile_id, mode, transfer_id)
);
CREATE INDEX queue_order_pos ON queue_order(profile_id, mode, position);
