-- Phase 6 (Erweiterung): Organisationsarten als Tabelle (statt fester Liste), Einzelhandel, Angebote von
-- Organisationen, Communities, die eine Organisation betreibt, zentral einstellbare Plattformgebühren sowie die
-- vorbereiteten (noch ungenutzten) Tabellen für Zahlungen, Auszahlungen, Rückerstattungen und Credits.
--
-- Es gibt in dieser Phase KEINE echten Zahlungen. Die Zahlungstabellen bekommen erst mit der Anbindung eines
-- Zahlungsdienstleisters (Testumgebung) Einträge. Beträge immer in Cent (Ganzzahl), nie als Kommazahl.
-- Credits und Geld sind getrennt: eigene Tabelle, eigene Einheit, kein Fremdschlüssel und keine Umrechnung.
-- sencon:rebuild  (server/db.js schaltet dafür die Fremdschlüssel kurz aus und prüft sie danach)

-- ---------- Organisationsarten ----------
-- Neue Arten kommen künftig mit einer Zeile hier dazu, ohne die Tabelle providers umzubauen.
CREATE TABLE org_kinds (
  id          TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  commercial  INTEGER NOT NULL DEFAULT 0 CHECK (commercial IN (0, 1)),  -- gewerblich: Communities nur nach Freigabe durch das Team
  selectable  INTEGER NOT NULL DEFAULT 1 CHECK (selectable IN (0, 1)),  -- 0 = nicht beantragbar (offizielles Gemeindekonto)
  sort        INTEGER NOT NULL
);
INSERT INTO org_kinds (id, label, commercial, selectable, sort) VALUES
  ('Unternehmen', 'Unternehmen', 1, 1, 1),
  ('Einzelhandel', 'Einzelhandel und lokale Geschäfte', 1, 1, 2),
  ('Verein', 'Verein', 0, 1, 3),
  ('Schule', 'Schule', 0, 1, 4),
  ('Kultureinrichtung', 'Kultureinrichtung', 0, 1, 5),
  ('Sporteinrichtung', 'Sporteinrichtung', 0, 1, 6),
  ('Institution', 'Öffentliche Institution', 0, 1, 7),
  ('Initiative', 'Initiative', 0, 1, 8),
  ('Sonstige', 'Sonstige Organisation', 0, 1, 9),
  ('Kommune', 'Gemeinde', 0, 0, 10);

CREATE TABLE providers_new (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  short_name        TEXT NOT NULL,
  kind              TEXT NOT NULL REFERENCES org_kinds(id),
  verified          INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  verified_at       TEXT,
  reference         TEXT,
  website           TEXT,
  responsible       TEXT,
  created_at        TEXT NOT NULL,
  tenant_id         TEXT REFERENCES tenants(id),
  description       TEXT NOT NULL DEFAULT '',
  district          TEXT NOT NULL DEFAULT '',
  slug              TEXT,
  logo_media_id     TEXT,
  cover_media_id    TEXT,
  cover             TEXT,
  contact_email     TEXT NOT NULL DEFAULT '',
  contact_phone     TEXT NOT NULL DEFAULT '',
  address           TEXT NOT NULL DEFAULT '',
  extra             TEXT NOT NULL DEFAULT '{}',
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated')),
  publication       TEXT NOT NULL DEFAULT 'draft' CHECK (publication IN ('draft', 'published')),
  published_at      TEXT,
  updated_at        TEXT,
  profile_draft     TEXT,
  draft_by          TEXT,
  admins_can_invite INTEGER NOT NULL DEFAULT 0 CHECK (admins_can_invite IN (0, 1)),
  -- neu: darf eigene Communities betreiben (gewerbliche Arten nur, wenn das Team das freigibt)
  communities_allowed INTEGER NOT NULL DEFAULT 0 CHECK (communities_allowed IN (0, 1))
);
INSERT INTO providers_new (id, name, short_name, kind, verified, verified_at, reference, website, responsible, created_at, tenant_id, description,
  district, slug, logo_media_id, cover_media_id, cover, contact_email, contact_phone, address, extra, status, publication, published_at, updated_at,
  profile_draft, draft_by, admins_can_invite, communities_allowed)
SELECT id, name, short_name, kind, verified, verified_at, reference, website, responsible, created_at, tenant_id, description,
  district, slug, logo_media_id, cover_media_id, cover, contact_email, contact_phone, address, extra, status, publication, published_at, updated_at,
  profile_draft, draft_by, admins_can_invite, CASE WHEN kind IN ('Unternehmen') THEN 0 ELSE 1 END
FROM providers;
DROP TABLE providers;
ALTER TABLE providers_new RENAME TO providers;
CREATE INDEX idx_providers_tenant ON providers(tenant_id);
CREATE UNIQUE INDEX uq_providers_slug ON providers(slug) WHERE slug IS NOT NULL;

-- ---------- Communities, die eine Organisation betreibt ----------
-- Nur Anzeige und Herkunft („Betrieben von …“). Rechte in der Community kommen weiterhin ausschließlich aus
-- community_members; die Verwaltung der Organisation wird dadurch NICHT automatisch Community-Admin.
ALTER TABLE communities ADD COLUMN operator_provider_id TEXT REFERENCES providers(id) ON DELETE SET NULL;
CREATE INDEX idx_communities_operator ON communities(operator_provider_id);

-- ---------- Angebote von Organisationen ----------
-- Aktionen, Rabatte, Dienstleistungen, Stellenangebote. Nur Information, keine Bezahlung über CIRUNO.
CREATE TABLE org_offers (
  id           TEXT PRIMARY KEY,
  provider_id  TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN ('aktion', 'rabatt', 'dienstleistung', 'job')),
  title        TEXT NOT NULL,
  description  TEXT NOT NULL,
  conditions   TEXT NOT NULL DEFAULT '',     -- z. B. „gegen Vorlage“, „solange Vorrat reicht“
  price_note   TEXT NOT NULL DEFAULT '',     -- reiner Text, z. B. „20 % auf alle Brote“; kein Betrag, kein Kauf
  job_kind     TEXT CHECK (job_kind IS NULL OR job_kind IN ('minijob', 'teilzeit', 'vollzeit', 'ausbildung', 'praktikum', 'ehrenamt')),
  place        TEXT NOT NULL DEFAULT '',     -- Ort/Filiale, nie eine private Wohnanschrift
  valid_from   TEXT,                         -- JJJJ-MM-TT
  valid_until  TEXT,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived', 'removed')),
  status_reason TEXT,                        -- z. B. Begründung des Teams beim Entfernen
  created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  published_at TEXT,
  CHECK ((type = 'job') = (job_kind IS NOT NULL)),
  CHECK (valid_from IS NULL OR valid_until IS NULL OR valid_from <= valid_until)
);
CREATE INDEX idx_org_offers_provider ON org_offers(provider_id, status);
CREATE INDEX idx_org_offers_public ON org_offers(status, type, valid_until);

-- ---------- Meldungen: auch Angebote ----------
CREATE TABLE reports_new (
  id           TEXT PRIMARY KEY,
  target_type  TEXT NOT NULL CHECK (target_type IN ('community', 'announcement', 'activity', 'user', 'offer')),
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
INSERT INTO reports_new (id, target_type, target_id, reporter_id, reason, details, status, resolution, resolved_by, created_at, resolved_at, assigned_to, updated_at)
SELECT id, target_type, target_id, reporter_id, reason, details, status, resolution, resolved_by, created_at, resolved_at, assigned_to, updated_at FROM reports;
DROP TABLE reports;
ALTER TABLE reports_new RENAME TO reports;
CREATE INDEX idx_reports_status ON reports(status, created_at);
CREATE INDEX idx_reports_target ON reports(target_type, target_id);

-- ---------- Plattformgebühren (zentral durch das CIRUNO-Team) ----------
-- Versioniert statt überschrieben: Eine Änderung beendet die alte Regel (valid_until) und legt eine neue an.
-- So bleibt nachvollziehbar, welche Regel zu welchem Zeitpunkt galt. Es gibt bewusst keine Startwerte:
-- Höhe und Träger der Gebühr sind eine offene Geschäftsentscheidung (P-04).
CREATE TABLE fee_rules (
  id           TEXT PRIMARY KEY,
  tx_type      TEXT NOT NULL CHECK (tx_type IN ('ticket', 'service', 'job', 'offer', 'sponsored')),
  percent_bp   INTEGER NOT NULL DEFAULT 0 CHECK (percent_bp BETWEEN 0 AND 3000),     -- Basispunkte: 250 = 2,5 %
  fixed_cents  INTEGER NOT NULL DEFAULT 0 CHECK (fixed_cents BETWEEN 0 AND 10000),
  min_cents    INTEGER NOT NULL DEFAULT 0 CHECK (min_cents >= 0),
  max_cents    INTEGER CHECK (max_cents IS NULL OR max_cents >= min_cents),
  payer        TEXT NOT NULL CHECK (payer IN ('recipient', 'buyer')),                -- wer die Gebühr trägt
  note         TEXT NOT NULL DEFAULT '',
  valid_from   TEXT NOT NULL,
  valid_until  TEXT,
  created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL,
  ended_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  end_note     TEXT
);
CREATE UNIQUE INDEX uq_fee_rules_active ON fee_rules(tx_type) WHERE valid_until IS NULL;
CREATE TRIGGER fee_rules_no_delete BEFORE DELETE ON fee_rules BEGIN SELECT RAISE(ABORT, 'Gebührenregeln werden nicht gelöscht, nur beendet.'); END;
CREATE TRIGGER fee_rules_only_end BEFORE UPDATE ON fee_rules
  WHEN NEW.valid_until IS NULL OR OLD.valid_until IS NOT NULL OR NEW.percent_bp <> OLD.percent_bp OR NEW.fixed_cents <> OLD.fixed_cents
    OR NEW.min_cents <> OLD.min_cents OR COALESCE(NEW.max_cents, -1) <> COALESCE(OLD.max_cents, -1) OR NEW.payer <> OLD.payer OR NEW.tx_type <> OLD.tx_type
  BEGIN SELECT RAISE(ABORT, 'Eine Gebührenregel kann nur beendet, nicht geändert werden.'); END;

-- ---------- VORBEREITET, NOCH UNGENUTZT: Zahlungen ----------
-- Empfängerkonten beim Zahlungsdienstleister. CIRUNO speichert nur die Kennung des Kontos beim Dienstleister
-- und dessen Prüfstatus – keine Kontonummern, keine Kartendaten.
CREATE TABLE payment_accounts (
  id               TEXT PRIMARY KEY,
  owner_type       TEXT NOT NULL CHECK (owner_type IN ('provider', 'tenant')),
  owner_id         TEXT NOT NULL,
  psp              TEXT NOT NULL CHECK (psp IN ('stripe')),
  psp_account_id   TEXT NOT NULL UNIQUE,
  status           TEXT NOT NULL CHECK (status IN ('onboarding', 'restricted', 'active', 'disabled')),
  payouts_enabled  INTEGER NOT NULL DEFAULT 0 CHECK (payouts_enabled IN (0, 1)),
  payout_schedule  TEXT CHECK (payout_schedule IS NULL OR payout_schedule IN ('manual', 'daily', 'weekly', 'monthly')),
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  UNIQUE (owner_type, owner_id, psp)
);
-- Jede Zahlung. idempotency_key verhindert doppelte Anlage bei Wiederholungen; der Status wird nur durch
-- geprüfte Webhooks des Dienstleisters fortgeschrieben, nie durch den Browser.
CREATE TABLE payment_transactions (
  id                  TEXT PRIMARY KEY,
  idempotency_key     TEXT NOT NULL UNIQUE,
  tx_type             TEXT NOT NULL CHECK (tx_type IN ('ticket', 'service', 'job', 'offer', 'sponsored')),
  ref_type            TEXT NOT NULL,                -- z. B. 'activity'
  ref_id              TEXT NOT NULL,
  buyer_user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
  recipient_account_id TEXT NOT NULL REFERENCES payment_accounts(id),
  fee_rule_id         TEXT REFERENCES fee_rules(id),
  currency            TEXT NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
  amount_cents        INTEGER NOT NULL CHECK (amount_cents >= 0),            -- Preis der Leistung
  buyer_total_cents   INTEGER NOT NULL CHECK (buyer_total_cents >= amount_cents),
  platform_fee_cents  INTEGER NOT NULL CHECK (platform_fee_cents >= 0),
  psp_fee_cents       INTEGER CHECK (psp_fee_cents IS NULL OR psp_fee_cents >= 0),   -- erst nach Abrechnung durch den Dienstleister bekannt
  recipient_cents     INTEGER NOT NULL CHECK (recipient_cents >= 0),
  refunded_cents      INTEGER NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0 AND refunded_cents <= buyer_total_cents),
  status              TEXT NOT NULL CHECK (status IN ('created', 'pending', 'succeeded', 'failed', 'cancelled', 'refunded', 'partially_refunded', 'disputed')),
  psp_payment_id      TEXT UNIQUE,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL,
  CHECK (buyer_total_cents = recipient_cents + platform_fee_cents)
);
CREATE INDEX idx_payment_tx_recipient ON payment_transactions(recipient_account_id, created_at);
CREATE TABLE payment_refunds (
  id               TEXT PRIMARY KEY,
  transaction_id   TEXT NOT NULL REFERENCES payment_transactions(id),
  idempotency_key  TEXT NOT NULL UNIQUE,
  amount_cents     INTEGER NOT NULL CHECK (amount_cents > 0),
  fee_refunded     INTEGER NOT NULL DEFAULT 0 CHECK (fee_refunded IN (0, 1)),
  reason           TEXT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('requested', 'pending', 'succeeded', 'failed')),
  psp_refund_id    TEXT UNIQUE,
  requested_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE TABLE payouts (
  id               TEXT PRIMARY KEY,
  account_id       TEXT NOT NULL REFERENCES payment_accounts(id),
  amount_cents     INTEGER NOT NULL CHECK (amount_cents > 0),
  trigger          TEXT NOT NULL CHECK (trigger IN ('manual', 'scheduled')),
  status           TEXT NOT NULL CHECK (status IN ('requested', 'pending', 'in_transit', 'paid', 'failed', 'cancelled')),
  failure_reason   TEXT,
  psp_payout_id    TEXT UNIQUE,
  requested_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
-- Webhooks werden nur einmal verarbeitet (Dienstleister liefern dieselbe Nachricht teils mehrfach)
CREATE TABLE payment_webhook_events (
  psp_event_id  TEXT PRIMARY KEY,
  type          TEXT NOT NULL,
  received_at   TEXT NOT NULL,
  processed_at  TEXT
);

-- ---------- VORBEREITET, NOCH UNGENUTZT: Credits ----------
-- Virtuelle Punkte für Aktivität. Strikt getrennt vom Geld: keine Verbindung zu Zahlungstabellen, keine
-- Auszahlung, kein Umrechnungskurs. Der Kontostand ergibt sich nur aus der Summe der Buchungen.
CREATE TABLE credit_ledger (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta       INTEGER NOT NULL CHECK (delta <> 0),
  reason      TEXT NOT NULL,          -- z. B. 'post_helpful', 'task_confirmed'
  ref_type    TEXT,
  ref_id      TEXT,
  granted_by  TEXT NOT NULL CHECK (granted_by IN ('system', 'team')),
  created_at  TEXT NOT NULL,
  UNIQUE (user_id, reason, ref_type, ref_id)   -- dieselbe Handlung bringt nur einmal Punkte
);
CREATE TRIGGER credit_ledger_no_update BEFORE UPDATE ON credit_ledger BEGIN SELECT RAISE(ABORT, 'Credit-Buchungen sind unveränderlich.'); END;
