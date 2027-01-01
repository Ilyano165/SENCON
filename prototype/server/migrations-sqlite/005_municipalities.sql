-- Phase 5: Gemeindebereich. Gemeinden sind die bestehenden Mandanten (tenants); Organisationen sind die
-- bestehenden Gruppen (providers). Veranstaltungen einer Gemeinde laufen über ihr offizielles Kommunen-Konto
-- (tenants.provider_id) im bestehenden Veranstaltungssystem.
-- sencon:rebuild  (server/db.js schaltet dafür die Fremdschlüssel kurz aus und prüft sie danach)

-- ---------- Gemeinden: öffentliches Profil und Veröffentlichung ----------
ALTER TABLE tenants ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN website TEXT NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN contact_email TEXT NOT NULL DEFAULT '';   -- offizielle Adresse der Verwaltung, keine Privatperson
ALTER TABLE tenants ADD COLUMN contact_phone TEXT NOT NULL DEFAULT '';   -- offizielle Rufnummer (Zentrale, Bürgerbüro)
ALTER TABLE tenants ADD COLUMN address TEXT NOT NULL DEFAULT '';          -- Anschrift des Rathauses
ALTER TABLE tenants ADD COLUMN region TEXT NOT NULL DEFAULT '';           -- z. B. Landkreis, Bundesland
ALTER TABLE tenants ADD COLUMN logo_media_id TEXT;
ALTER TABLE tenants ADD COLUMN cover_media_id TEXT;
ALTER TABLE tenants ADD COLUMN cover TEXT;                                -- Beispielbild, solange kein eigenes hochgeladen ist
ALTER TABLE tenants ADD COLUMN provider_id TEXT REFERENCES providers(id); -- offizielles Konto für Veranstaltungen
ALTER TABLE tenants ADD COLUMN publication TEXT NOT NULL DEFAULT 'draft' CHECK (publication IN ('draft', 'published'));
ALTER TABLE tenants ADD COLUMN published_at TEXT;
ALTER TABLE tenants ADD COLUMN updated_at TEXT;
UPDATE tenants SET updated_at = created_at;
CREATE UNIQUE INDEX uq_tenants_provider ON tenants(provider_id) WHERE provider_id IS NOT NULL;

-- Rollen je Gemeinde. Eine Person kann in mehreren Gemeinden unterschiedliche Rollen haben.
CREATE TABLE tenant_members (
  tenant_id  TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor')),
  added_by   TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, user_id)
);
CREATE INDEX idx_tenant_members_user ON tenant_members(user_id);

-- Einladungslinks für Mitarbeitende: nur der SHA-256-Hash wird gespeichert, einmal verwendbar
CREATE TABLE tenant_staff_invites (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  role        TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor')),
  label       TEXT NOT NULL DEFAULT '',
  expires_at  TEXT NOT NULL,
  used_by     TEXT,
  used_at     TEXT,
  revoked_at  TEXT,
  created_by  TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_tenant_staff_invites ON tenant_staff_invites(tenant_id);

-- Einwohnerinnen und Einwohner folgen einer Gemeinde. Die Gemeinde sieht nur die Anzahl.
CREATE TABLE tenant_followers (
  tenant_id  TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, user_id)
);
CREATE INDEX idx_tenant_followers_user ON tenant_followers(user_id);

-- Offizielle Mitteilungen
CREATE TABLE tenant_posts (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category     TEXT NOT NULL CHECK (category IN ('veranstaltung', 'stadtfest', 'verein', 'kultur', 'information', 'neuigkeit')),
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  event_id     TEXT REFERENCES activities(id) ON DELETE SET NULL,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  author_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  published_at TEXT,
  notified     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_tenant_posts ON tenant_posts(tenant_id, status, published_at);

-- Verknüpfung Gemeinde ↔ Organisation. Gibt keine Verwaltungsrechte in die eine oder andere Richtung.
CREATE TABLE tenant_org_links (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  provider_id  TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  status       TEXT NOT NULL CHECK (status IN ('requested', 'invited', 'accepted', 'declined', 'ended')),
  initiated_by TEXT NOT NULL CHECK (initiated_by IN ('tenant', 'organization')),
  message      TEXT NOT NULL DEFAULT '',
  reason       TEXT,                      -- Begründung bei Ablehnung oder Beenden (optional)
  created_by   TEXT,
  decided_by   TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  ended_by     TEXT CHECK (ended_by IS NULL OR ended_by IN ('tenant', 'organization'))
);
-- je Paar höchstens eine laufende oder bestehende Verknüpfung
CREATE UNIQUE INDEX uq_tenant_org_active ON tenant_org_links(tenant_id, provider_id) WHERE status IN ('requested', 'invited', 'accepted');
CREATE INDEX idx_tenant_org_provider ON tenant_org_links(provider_id);

-- Bilder (Logo, Titelbild). Nur PNG und JPEG, höchstens 2 MB, Metadaten (z. B. GPS) werden beim Hochladen entfernt.
CREATE TABLE media (
  id          TEXT PRIMARY KEY,
  owner_type  TEXT NOT NULL CHECK (owner_type IN ('tenant')),
  owner_id    TEXT NOT NULL,
  purpose     TEXT NOT NULL CHECK (purpose IN ('logo', 'cover')),
  mime        TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg')),
  width       INTEGER NOT NULL,
  height      INTEGER NOT NULL,
  bytes       BLOB NOT NULL,
  size        INTEGER NOT NULL,
  sha256      TEXT NOT NULL,
  created_by  TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_media_owner ON media(owner_type, owner_id);

-- Verlauf aller Verwaltungsaktionen einer Gemeinde; nicht änderbar
CREATE TABLE tenant_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  action        TEXT NOT NULL,
  actor_user_id TEXT,
  actor_role    TEXT NOT NULL,
  target        TEXT,
  detail        TEXT,
  created_at    TEXT NOT NULL
);
CREATE INDEX idx_tenant_log ON tenant_log(tenant_id, id);
CREATE TRIGGER tenant_log_no_update BEFORE UPDATE ON tenant_log BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht geändert werden.'); END;
CREATE TRIGGER tenant_log_no_delete BEFORE DELETE ON tenant_log BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht gelöscht werden.'); END;

-- ---------- Organisationen: weitere Arten und öffentliches Kurzprofil ----------
CREATE TABLE providers_new (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  short_name    TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('Verein', 'Institution', 'Initiative', 'Schule', 'Kommune', 'Unternehmen', 'Kultureinrichtung', 'Sporteinrichtung')),
  verified      INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  verified_at   TEXT,
  reference     TEXT,
  website       TEXT,
  responsible   TEXT,
  created_at    TEXT NOT NULL,
  tenant_id     TEXT REFERENCES tenants(id),
  description   TEXT NOT NULL DEFAULT '',
  district      TEXT NOT NULL DEFAULT ''
);
INSERT INTO providers_new (id, name, short_name, kind, verified, verified_at, reference, website, responsible, created_at, tenant_id)
SELECT id, name, short_name, kind, verified, verified_at, reference, website, responsible, created_at, tenant_id FROM providers;
DROP TABLE providers;
ALTER TABLE providers_new RENAME TO providers;
CREATE INDEX idx_providers_tenant ON providers(tenant_id);

-- ---------- Benachrichtigungen: Mitteilungen der Gemeinde, Verknüpfungen, Mitarbeit ----------
CREATE TABLE notifications_new (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('event_changed', 'event_cancelled', 'event_suspended', 'moderation', 'appeal', 'municipal_post', 'org_link', 'staff')),
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  link        TEXT,
  created_at  TEXT NOT NULL,
  read_at     TEXT
);
INSERT INTO notifications_new SELECT id, user_id, kind, title, body, link, created_at, read_at FROM notifications;
DROP TABLE notifications;
ALTER TABLE notifications_new RENAME TO notifications;
CREATE INDEX idx_notifications_user ON notifications(user_id, created_at);

-- ---------- Bestehende Gemeinden übernehmen ----------
-- Das vorhandene Kommunen-Konto eines Mandanten wird sein offizielles Konto; dessen Personen werden Inhaber/in.
UPDATE tenants SET provider_id = (SELECT p.id FROM providers p WHERE p.tenant_id = tenants.id AND p.kind = 'Kommune' ORDER BY p.created_at LIMIT 1);
INSERT INTO tenant_members (tenant_id, user_id, role, added_by, created_at)
  SELECT t.id, u.id, 'owner', 'migration-005', t.created_at FROM tenants t JOIN users u ON u.role = 'provider' AND u.provider_id = t.provider_id;
-- Bisherige Verbindung über tenant_id gilt als angenommene Verknüpfung (außer dem eigenen Kommunen-Konto)
INSERT INTO tenant_org_links (id, tenant_id, provider_id, status, initiated_by, created_by, created_at, updated_at)
  SELECT 'l-' || lower(hex(randomblob(6))), p.tenant_id, p.id, 'accepted', 'tenant', 'migration-005', p.created_at, p.created_at
  FROM providers p JOIN tenants t ON t.id = p.tenant_id WHERE p.verified = 1 AND (t.provider_id IS NULL OR p.id <> t.provider_id);
