-- Enforce the per-user project cap at the database layer.
-- This closes the race where two simultaneous requests both pass an API-side COUNT check.

CREATE TRIGGER IF NOT EXISTS trg_projects_max_three_insert
BEFORE INSERT ON projects
WHEN NEW.status <> 'archived'
BEGIN
  SELECT CASE
    WHEN (SELECT COUNT(*) FROM projects WHERE user_id = NEW.user_id AND status <> 'archived') >= 3
    THEN RAISE(ABORT, 'project_limit_reached')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_projects_max_three_update
BEFORE UPDATE OF user_id, status ON projects
WHEN NEW.status <> 'archived'
  AND (OLD.status = 'archived' OR NEW.user_id <> OLD.user_id)
BEGIN
  SELECT CASE
    WHEN (SELECT COUNT(*) FROM projects WHERE user_id = NEW.user_id AND status <> 'archived' AND id <> OLD.id) >= 3
    THEN RAISE(ABORT, 'project_limit_reached')
  END;
END;
