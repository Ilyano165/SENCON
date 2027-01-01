-- CIRUNO: Prüfprozess für Aktivitäten und unveränderliche Historie
--
-- Statusmodell (erlaubte Übergänge stehen in server/activities.js und werden dort geprüft):
--   draft              Entwurf, nur für die Gruppe sichtbar, bearbeitbar
--   submitted          eingereicht, wartet auf das Team
--   in_review          das Team prüft gerade
--   changes_requested  zur Überarbeitung zurückgegeben (mit Begründung), bearbeitbar
--   published          veröffentlicht (öffentlich nur, wenn zusätzlich alle Qualitätsregeln erfüllt sind)
--   rejected           abgelehnt (mit Begründung), endgültig
--   suspended          ausgesetzt (mit Begründung): nicht öffentlich, keine neuen Anmeldungen,
--                      bestehende Anmeldungen bleiben erhalten und sind für die Personen sichtbar
--
-- Die Tabelle wird neu aufgebaut, weil SQLite eine CHECK-Bedingung nicht ändern kann.
-- sencon:rebuild  (server/db.js schaltet dafür die Fremdschlüssel kurz aus und prüft sie danach)

CREATE TABLE activities_new (
  id                TEXT PRIMARY KEY,
  provider_id       TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  status            TEXT NOT NULL CHECK (status IN ('draft', 'submitted', 'in_review', 'changes_requested', 'published', 'rejected', 'suspended')),
  title             TEXT NOT NULL,
  contact_key       TEXT REFERENCES contacts(key),
  deputy_key        TEXT REFERENCES contacts(key),
  rule_freq         TEXT CHECK (rule_freq IN ('weekly', 'biweekly', 'monthly', 'once')),
  rule_time         TEXT,
  rule_first        TEXT,
  seats             INTEGER CHECK (seats IS NULL OR seats > 0),
  welcome_promise   INTEGER NOT NULL DEFAULT 0 CHECK (welcome_promise IN (0, 1)),
  confirmed_at      TEXT,
  details           TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details)),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  created_by        TEXT,              -- interne Benutzer-ID (ohne Fremdschlüssel, damit Löschungen die Historie nicht brechen)
  submitted_at      TEXT,
  status_changed_at TEXT,
  status_reason     TEXT               -- letzte Begründung (Überarbeitung, Ablehnung, Aussetzung)
);

INSERT INTO activities_new (id, provider_id, status, title, contact_key, deputy_key, rule_freq, rule_time, rule_first, seats,
  welcome_promise, confirmed_at, details, created_at, updated_at, submitted_at, status_changed_at)
SELECT id, provider_id, CASE status WHEN 'pending' THEN 'submitted' ELSE status END, title, contact_key, deputy_key, rule_freq, rule_time, rule_first, seats,
  welcome_promise, confirmed_at, details, created_at, updated_at, CASE status WHEN 'pending' THEN updated_at END, updated_at
FROM activities;

DROP TABLE activities;
ALTER TABLE activities_new RENAME TO activities;
CREATE INDEX idx_activities_provider ON activities(provider_id);
CREATE INDEX idx_activities_status ON activities(status);

-- Historie der Verwaltungsaktionen. Wird nur angehängt; Ändern und Löschen verhindern Trigger.
CREATE TABLE activity_events (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id       TEXT NOT NULL,
  action            TEXT NOT NULL CHECK (action IN ('created', 'submitted', 'withdrawn', 'review_started', 'changes_requested', 'approved', 'rejected', 'suspended', 'reinstated')),
  from_status       TEXT,
  to_status         TEXT NOT NULL,
  actor_user_id     TEXT NOT NULL,
  actor_role        TEXT NOT NULL CHECK (actor_role IN ('provider', 'team', 'system')),
  reason            TEXT,
  bookings_affected INTEGER,            -- aktive künftige Anmeldungen zum Zeitpunkt der Aktion
  created_at        TEXT NOT NULL
);
CREATE INDEX idx_activity_events_activity ON activity_events(activity_id, id);

CREATE TRIGGER activity_events_no_update BEFORE UPDATE ON activity_events
BEGIN SELECT RAISE(ABORT, 'Die Historie kann nicht geändert werden.'); END;
CREATE TRIGGER activity_events_no_delete BEFORE DELETE ON activity_events
BEGIN SELECT RAISE(ABORT, 'Die Historie kann nicht gelöscht werden.'); END;
