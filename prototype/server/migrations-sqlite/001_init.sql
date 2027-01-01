-- CIRUNO: erstes Datenbankschema (Aktivitäten, Konten, Anmeldungen)
-- Konventionen: Zeitstempel als ISO-8601-Text (UTC), Datumsangaben als JJJJ-MM-TT.

CREATE TABLE providers (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  short_name    TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('Verein', 'Institution', 'Initiative')),
  verified      INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  verified_at   TEXT,
  reference     TEXT,                -- Referenzpartner (Pflicht für Initiativen, D-14)
  website       TEXT,
  responsible   TEXT,
  created_at    TEXT NOT NULL
);

-- Ansprechpersonen einer Gruppe. Telefonnummern verlassen den Server nur als
-- freigegebenes Treffpunkt-Telefon (NEW-06, SAF-15).
CREATE TABLE contacts (
  key            TEXT PRIMARY KEY,
  provider_id    TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  full_name      TEXT NOT NULL,
  role           TEXT NOT NULL,
  initials       TEXT NOT NULL,
  color          TEXT NOT NULL DEFAULT '',
  phone          TEXT,
  phone_kind     TEXT,
  phone_released INTEGER NOT NULL DEFAULT 0 CHECK (phone_released IN (0, 1)),
  confirmed      INTEGER NOT NULL DEFAULT 1 CHECK (confirmed IN (0, 1))
);
CREATE INDEX idx_contacts_provider ON contacts(provider_id);

-- Aktivitäten. Kernfelder als Spalten, Inhalt der Erwartungskarte als JSON (details).
-- status: draft | pending (wartet auf Prüfung) | published | suspended
CREATE TABLE activities (
  id              TEXT PRIMARY KEY,
  provider_id     TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  status          TEXT NOT NULL CHECK (status IN ('draft', 'pending', 'published', 'suspended')),
  title           TEXT NOT NULL,
  contact_key     TEXT REFERENCES contacts(key),
  deputy_key      TEXT REFERENCES contacts(key),
  rule_freq       TEXT CHECK (rule_freq IN ('weekly', 'biweekly', 'monthly', 'once')),
  rule_time       TEXT,
  rule_first      TEXT,
  seats           INTEGER CHECK (seats IS NULL OR seats > 0),   -- NULL = ohne Platzbegrenzung
  welcome_promise INTEGER NOT NULL DEFAULT 1 CHECK (welcome_promise IN (0, 1)),
  confirmed_at    TEXT,
  details         TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details)),
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX idx_activities_provider ON activities(provider_id);
CREATE INDEX idx_activities_status ON activities(status);

-- Konten. Kein Passwort: Anmeldung per Einmal-Code an E-Mail oder Handynummer (ACC, UF-01).
CREATE TABLE users (
  id                TEXT PRIMARY KEY,
  contact           TEXT NOT NULL UNIQUE,      -- normalisiert: E-Mail klein, Handy als +49…
  contact_type      TEXT NOT NULL CHECK (contact_type IN ('email', 'sms')),
  first_name        TEXT NOT NULL,
  plz               TEXT NOT NULL,
  role              TEXT NOT NULL DEFAULT 'person' CHECK (role IN ('person', 'provider', 'team')),
  provider_id       TEXT REFERENCES providers(id),
  rules_accepted_at TEXT,
  is_seed           INTEGER NOT NULL DEFAULT 0,  -- erfundene Beispielkonten
  created_at        TEXT NOT NULL,
  CHECK (role <> 'provider' OR provider_id IS NOT NULL)
);

-- Einmal-Codes. Gespeichert wird nur ein HMAC des Codes.
CREATE TABLE auth_codes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  contact     TEXT NOT NULL,
  code_hash   TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  expires_at  TEXT NOT NULL,
  consumed_at TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_auth_codes_contact ON auth_codes(contact, created_at);

-- Kurzlebige Berechtigung, nach bestätigtem Code ein neues Konto anzulegen.
CREATE TABLE signup_tokens (
  token_hash TEXT PRIMARY KEY,
  contact    TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- Anmeldungen (eine Person, ein Termin). REG-01: genau ein Termin pro Anmeldung.
CREATE TABLE bookings (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_id   TEXT NOT NULL REFERENCES activities(id),
  date          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  first_visit   INTEGER NOT NULL CHECK (first_visit IN (0, 1)),
  companions    INTEGER NOT NULL DEFAULT 0 CHECK (companions BETWEEN 0 AND 2),
  call_wish     INTEGER NOT NULL DEFAULT 0 CHECK (call_wish IN (0, 1)),
  call_phone    TEXT,
  question      TEXT,
  created_at    TEXT NOT NULL,
  cancelled_at  TEXT,
  cancel_reason TEXT
);
-- Doppelte Anmeldung verhindern: pro Person und Termin höchstens eine aktive Anmeldung.
CREATE UNIQUE INDEX uq_bookings_active ON bookings(user_id, activity_id, date) WHERE status = 'active';
CREATE INDEX idx_bookings_occurrence ON bookings(activity_id, date, status);

-- Abholbestätigung durch den Anbieter (NEW-05)
CREATE TABLE pickups (
  activity_id  TEXT NOT NULL REFERENCES activities(id),
  date         TEXT NOT NULL,
  confirmed_by TEXT NOT NULL,          -- Schlüssel der Ansprechperson oder 'cancel'
  confirmed_at TEXT NOT NULL,
  user_id      TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (activity_id, date)
);

-- Nur Entwicklungsumgebung: Nachrichten, die NICHT verschickt wurden.
CREATE TABLE dev_outbox (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  channel    TEXT NOT NULL,
  recipient  TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
