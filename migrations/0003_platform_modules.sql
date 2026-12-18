-- KingFazl operational modules (additive, safe to re-apply).
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','waiting_user','waiting_support','closed')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  assigned_to TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user_updated ON support_tickets(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status_updated ON support_tickets(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS support_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id),
  sender_user_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_support_messages_ticket_created ON support_messages(ticket_id, created_at);

CREATE TABLE IF NOT EXISTS model_catalog (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  model_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  tier_min TEXT NOT NULL DEFAULT 'KF1' CHECK (tier_min IN ('KF1','KF2','KF3')),
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS user_limits (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  max_projects INTEGER NOT NULL DEFAULT 3 CHECK (max_projects BETWEEN 0 AND 100),
  max_active_builds INTEGER NOT NULL DEFAULT 1 CHECK (max_active_builds BETWEEN 0 AND 10),
  storage_bytes INTEGER NOT NULL DEFAULT 0 CHECK (storage_bytes >= 0),
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS project_events (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  actor_user_id TEXT REFERENCES users(id),
  event_type TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_project_events_project_created ON project_events(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS service_health (
  service_key TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('unknown','healthy','degraded','down')),
  checked_at TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT OR IGNORE INTO app_settings (key, value_json) VALUES
 ('platform', '{"maintenance":false,"signup_enabled":true,"default_project_limit":3,"preview_ttl_hours":72}'),
 ('pricing', '{"KF1":0,"KF2":0,"KF3":0,"currency":"TOMAN"}'),
 ('payment', '{"enabled":false,"card_number":"","card_holder":"","bank_name":"","instructions":"پس از واریز، رسید را بارگذاری کنید. تأیید نهایی پس از بررسی مدیر انجام می‌شود."}'),
 ('ai', '{"default_provider":"none","fallback_enabled":false}'),
 ('limits', '{"max_projects":3,"max_active_builds":1,"max_request_body_bytes":1048576}');

-- A posted wallet transaction is immutable. Corrections use a separate reversal/adjustment entry.
CREATE TRIGGER IF NOT EXISTS trg_wallet_posted_immutable_update
BEFORE UPDATE ON wallet_transactions
WHEN OLD.status = 'posted'
BEGIN
  SELECT RAISE(ABORT, 'posted_wallet_transaction_immutable');
END;
CREATE TRIGGER IF NOT EXISTS trg_wallet_posted_immutable_delete
BEFORE DELETE ON wallet_transactions
WHEN OLD.status = 'posted'
BEGIN
  SELECT RAISE(ABORT, 'posted_wallet_transaction_immutable');
END;
