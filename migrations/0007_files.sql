-- Keep legacy bytes readable until each object passes read-back verification.
ALTER TABLE pictures ADD COLUMN object_key TEXT;
ALTER TABLE pictures ADD COLUMN size INTEGER;
CREATE TABLE file_cleanup (object_key TEXT PRIMARY KEY, due INTEGER NOT NULL);
CREATE TRIGGER file_removed AFTER DELETE ON pictures WHEN OLD.object_key IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO file_cleanup VALUES (OLD.object_key,0);
END;
CREATE TRIGGER file_published AFTER UPDATE OF object_key ON pictures WHEN NEW.object_key IS NOT NULL
BEGIN
  DELETE FROM file_cleanup WHERE object_key=NEW.object_key;
END;
