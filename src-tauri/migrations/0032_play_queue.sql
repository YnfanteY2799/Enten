-- 0032: the play queue. docs/reference/library.md §6.14, "Play queue".

CREATE TABLE play_queue (
  unit_id  INTEGER PRIMARY KEY REFERENCES units(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  added_at INTEGER NOT NULL
) STRICT;

-- What was watched leaves it, whoever says so.
CREATE TRIGGER play_queue_done AFTER INSERT ON progress WHEN NEW.completed = 1
BEGIN
  DELETE FROM play_queue WHERE unit_id = NEW.unit_id;
END;
CREATE TRIGGER play_queue_done_now AFTER UPDATE OF completed ON progress WHEN NEW.completed = 1 AND OLD.completed = 0
BEGIN
  DELETE FROM play_queue WHERE unit_id = NEW.unit_id;
END;
-- One that was watched before, and now again.
CREATE TRIGGER play_queue_again AFTER INSERT ON history WHEN NEW.event = 'completed'
BEGIN
  DELETE FROM play_queue WHERE unit_id = NEW.unit_id;
END;
