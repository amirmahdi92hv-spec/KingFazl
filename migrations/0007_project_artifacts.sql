-- Safe, self-contained HTML preview artifacts generated for a project.
ALTER TABLE projects ADD COLUMN brief TEXT;

CREATE TABLE IF NOT EXISTS project_artifacts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  artifact_type TEXT NOT NULL DEFAULT 'html_preview' CHECK (artifact_type IN ('html_preview','source_bundle')),
  filename TEXT NOT NULL DEFAULT 'index.html',
  content_text TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_project_artifacts_owner_project ON project_artifacts(user_id, project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_artifacts_expiry ON project_artifacts(expires_at);
