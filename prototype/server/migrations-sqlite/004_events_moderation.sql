-- Phase 3 der Plattform-Erweiterung: Veranstaltungen, Moderation, Einsprüche, Benachrichtigungen.
-- Siehe docs/architektur/01_ZIELARCHITEKTUR.md §5 und 02_ROLLEN_RECHTE_SICHERHEIT.md §5–§7.
--
-- Die Tabelle activities wird zur gemeinsamen Veranstaltungstabelle. Bisherige Datensätze sind
-- "Gruppenangebote" (kind = 'group_offer') und behalten ihren Prüfprozess unverändert.
-- Neue Veranstaltungsarten: public, community, municipal, club, school, private.
-- Neue Status: approved (vom Team freigegeben, noch nicht veröffentlicht), cancelled (abgesagt),
-- completed (abgeschlossen, nach dem Ende).
--
-- SQLite kann CHECK-Bedingungen nicht ändern, deshalb werden Tabellen neu aufgebaut.
-- sencon:rebuild  (server/db.js schaltet dafür die Fremdschlüssel kurz aus und prüft sie danach)

-- ---------- Gruppen: weitere Arten (Schule, Kommune, Unternehmen) ----------
CREATE TABLE providers_new (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  short_name    TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('Verein', 'Institution', 'Initiative', 'Schule', 'Kommune', 'Unternehmen')),
  verified      INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  verified_at   TEXT,
  reference     TEXT,
  website       TEXT,
  responsible   TEXT,
  created_at    TEXT NOT NULL,
  tenant_id     TEXT REFERENCES tenants(id)
);
INSERT INTO providers_new (id, name, short_name, kind, verified, verified_at, reference, website, responsible, created_at, tenant_id)
SELECT id, name, short_name, kind, verified, verified_at, reference, website, responsible, created_at, tenant_id FROM providers;
DROP TABLE providers;
ALTER TABLE providers_new RENAME TO providers;
CREATE INDEX idx_providers_tenant ON providers(tenant_id);

-- ---------- Veranstaltungen ----------
CREATE TABLE activities_new (
  id                TEXT PRIMARY KEY,
  provider_id       TEXT REFERENCES providers(id) ON DELETE CASCADE,
  status            TEXT NOT NULL CHECK (status IN ('draft', 'submitted', 'in_review', 'changes_requested', 'approved', 'published',
                                                    'rejected', 'suspended', 'cancelled', 'completed')),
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
  created_by        TEXT,
  submitted_at      TEXT,
  status_changed_at TEXT,
  status_reason     TEXT,
  tenant_id         TEXT REFERENCES tenants(id),
  community_id      TEXT REFERENCES communities(id) ON DELETE SET NULL,
  -- neu
  kind              TEXT NOT NULL DEFAULT 'group_offer' CHECK (kind IN ('group_offer', 'public', 'community', 'municipal', 'club', 'school', 'private')),
  visibility        TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'community', 'invite')),
  organizer_type    TEXT NOT NULL DEFAULT 'provider' CHECK (organizer_type IN ('provider', 'community', 'user')),
  organizer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,   -- wer die Veranstaltung verantwortet (Person)
  pricing           TEXT NOT NULL DEFAULT 'free' CHECK (pricing IN ('free', 'paid')),
  published_at      TEXT,
  cancelled_at      TEXT,
  -- Regeln, die keine Anwendung umgehen kann
  CHECK (kind <> 'group_offer' OR (provider_id IS NOT NULL AND organizer_type = 'provider')),
  CHECK ((kind = 'private') = (visibility = 'invite')),
  CHECK (kind <> 'private' OR pricing = 'free'),
  CHECK (visibility <> 'community' OR community_id IS NOT NULL),
  CHECK (kind <> 'community' OR community_id IS NOT NULL),
  CHECK (organizer_type <> 'provider' OR provider_id IS NOT NULL),
  CHECK (organizer_type <> 'community' OR community_id IS NOT NULL)
);
INSERT INTO activities_new (id, provider_id, status, title, contact_key, deputy_key, rule_freq, rule_time, rule_first, seats, welcome_promise,
  confirmed_at, details, created_at, updated_at, created_by, submitted_at, status_changed_at, status_reason, tenant_id, community_id,
  kind, visibility, organizer_type, published_at)
SELECT id, provider_id, status, title, contact_key, deputy_key, rule_freq, rule_time, rule_first, seats, welcome_promise,
  confirmed_at, details, created_at, updated_at, created_by, submitted_at, status_changed_at, status_reason, tenant_id, community_id,
  'group_offer', 'public', 'provider', CASE WHEN status = 'published' THEN status_changed_at END
FROM activities;
DROP TABLE activities;
ALTER TABLE activities_new RENAME TO activities;
CREATE INDEX idx_activities_provider ON activities(provider_id);
CREATE INDEX idx_activities_status ON activities(status, kind, visibility);
CREATE INDEX idx_activities_tenant ON activities(tenant_id);
CREATE INDEX idx_activities_community ON activities(community_id);
CREATE INDEX idx_activities_organizer ON activities(organizer_user_id);

-- ---------- Verlauf: weitere Aktionen und Rollen, Änderungsdetails ----------
CREATE TABLE activity_events_new (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id       TEXT NOT NULL,
  action            TEXT NOT NULL CHECK (action IN ('created', 'submitted', 'withdrawn', 'review_started', 'changes_requested', 'approved', 'rejected',
                                                    'suspended', 'reinstated', 'published', 'updated', 'cancelled', 'completed',
                                                    'appeal_filed', 'appeal_upheld', 'appeal_rejected')),
  from_status       TEXT,
  to_status         TEXT NOT NULL,
  actor_user_id     TEXT NOT NULL,
  actor_role        TEXT NOT NULL CHECK (actor_role IN ('provider', 'team', 'system', 'organizer')),
  reason            TEXT,
  bookings_affected INTEGER,
  created_at        TEXT NOT NULL,
  detail            TEXT              -- JSON: geänderte Felder (alt → neu) bei 'updated'
);
INSERT INTO activity_events_new (id, activity_id, action, from_status, to_status, actor_user_id, actor_role, reason, bookings_affected, created_at)
SELECT id, activity_id, action, from_status, to_status, actor_user_id, actor_role, reason, bookings_affected, created_at FROM activity_events;
DROP TABLE activity_events;
ALTER TABLE activity_events_new RENAME TO activity_events;
CREATE INDEX idx_activity_events_activity ON activity_events(activity_id, id);
CREATE TRIGGER activity_events_no_update BEFORE UPDATE ON activity_events
BEGIN SELECT RAISE(ABORT, 'Die Historie kann nicht geändert werden.'); END;
CREATE TRIGGER activity_events_no_delete BEFORE DELETE ON activity_events
BEGIN SELECT RAISE(ABORT, 'Die Historie kann nicht gelöscht werden.'); END;

-- ---------- Private Veranstaltungen: Einladungen und Zugang ----------
CREATE TABLE event_invites (
  id          TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,          -- nur SHA-256 des Links
  label       TEXT NOT NULL DEFAULT '',
  created_by  TEXT,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  max_uses    INTEGER CHECK (max_uses IS NULL OR max_uses > 0),
  uses        INTEGER NOT NULL DEFAULT 0,
  revoked_at  TEXT
);
CREATE INDEX idx_event_invites_activity ON event_invites(activity_id);

-- Wer eine private Veranstaltung sehen darf (über eine Einladung). Widerruf eines Links entfernt keinen Gast.
CREATE TABLE event_guests (
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invite_id   TEXT,
  joined_at   TEXT NOT NULL,
  removed_at  TEXT,
  PRIMARY KEY (activity_id, user_id)
);

-- ---------- Benachrichtigungen im Postfach (kein E-Mail-/SMS-Versand) ----------
CREATE TABLE notifications (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('event_changed', 'event_cancelled', 'event_suspended', 'moderation', 'appeal')),
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  link        TEXT,
  created_at  TEXT NOT NULL,
  read_at     TEXT
);
CREATE INDEX idx_notifications_user ON notifications(user_id, created_at);

-- ---------- Meldungen: Bearbeitungsstand, Zuständigkeit ----------
CREATE TABLE reports_new (
  id           TEXT PRIMARY KEY,
  target_type  TEXT NOT NULL CHECK (target_type IN ('community', 'announcement', 'activity', 'user')),
  target_id    TEXT NOT NULL,
  reporter_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason       TEXT NOT NULL CHECK (reason IN ('safety', 'harassment', 'spam', 'fraud', 'inappropriate', 'other')),
  details      TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
  resolution   TEXT,
  resolved_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL,
  resolved_at  TEXT,
  assigned_to  TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at   TEXT
);
INSERT INTO reports_new (id, target_type, target_id, reporter_id, reason, details, status, resolution, resolved_by, created_at, resolved_at, updated_at)
SELECT id, target_type, target_id, reporter_id, reason, details, status, resolution, resolved_by, created_at, resolved_at, COALESCE(resolved_at, created_at) FROM reports;
DROP TABLE reports;
ALTER TABLE reports_new RENAME TO reports;
CREATE INDEX idx_reports_status ON reports(status, created_at);
CREATE INDEX idx_reports_target ON reports(target_type, target_id);

-- Bearbeitungsverlauf jeder Meldung, unveränderlich
CREATE TABLE report_events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id     TEXT NOT NULL,
  action        TEXT NOT NULL CHECK (action IN ('created', 'claimed', 'note', 'measure', 'resolved', 'dismissed', 'reopened')),
  actor_user_id TEXT,
  actor_role    TEXT NOT NULL CHECK (actor_role IN ('person', 'team', 'system')),
  detail        TEXT,
  created_at    TEXT NOT NULL
);
CREATE INDEX idx_report_events_report ON report_events(report_id, id);
CREATE TRIGGER report_events_no_update BEFORE UPDATE ON report_events BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht geändert werden.'); END;
CREATE TRIGGER report_events_no_delete BEFORE DELETE ON report_events BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht gelöscht werden.'); END;
INSERT INTO report_events (report_id, action, actor_user_id, actor_role, detail, created_at)
SELECT id, 'created', NULL, 'system', 'Übernommen aus der Zeit vor Migration 004', created_at FROM reports;

-- Einsprüche gegen Moderationsentscheidungen (Vier-Augen-Prinzip: entscheidet nicht, wer die Maßnahme getroffen hat)
CREATE TABLE moderation_appeals (
  id              TEXT PRIMARY KEY,
  subject_type    TEXT NOT NULL CHECK (subject_type IN ('community', 'activity')),
  subject_id      TEXT NOT NULL,
  appellant_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  original_action TEXT NOT NULL,             -- z. B. suspended, rejected
  original_actor  TEXT,                      -- interne ID der Person im Team, die die Maßnahme getroffen hat
  text            TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'rejected')),
  decided_by      TEXT,
  decision        TEXT,
  created_at      TEXT NOT NULL,
  decided_at      TEXT
);
CREATE UNIQUE INDEX uq_appeal_open ON moderation_appeals(subject_type, subject_id) WHERE status = 'open';
