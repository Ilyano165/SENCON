-- Phase 6: Organisationssystem. Organisationen sind weiterhin die bestehenden Gruppen (providers).
-- Neu: öffentliches Profil mit Kennung (slug), Bildern und öffentlichen Kontaktangaben, Veröffentlichung,
-- mehrere Verantwortliche mit Rollen je Organisation, Anträge (neue Organisation, Übernahme eines Profils),
-- Verknüpfungen mit Communities und ein nicht änderbarer Verlauf.
-- Offizielle Konten von Gemeinden (tenants.provider_id) gehören nicht zum Organisationssystem; sie werden
-- über die Gemeindeverwaltung geführt.
-- sencon:rebuild  (server/db.js schaltet dafür die Fremdschlüssel kurz aus und prüft sie danach)

-- ---------- Organisationen: Art „Sonstige“, öffentliches Profil, Veröffentlichung ----------
CREATE TABLE providers_new (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  short_name        TEXT NOT NULL,
  kind              TEXT NOT NULL CHECK (kind IN ('Verein', 'Institution', 'Initiative', 'Schule', 'Kommune', 'Unternehmen', 'Kultureinrichtung', 'Sporteinrichtung', 'Sonstige')),
  verified          INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),   -- vom CIRUNO-Team von Hand geprüft (keine automatische Prüfung)
  verified_at       TEXT,
  reference         TEXT,                                                      -- interne Notiz des Teams, wie geprüft wurde; nie öffentlich
  website           TEXT,
  responsible       TEXT,
  created_at        TEXT NOT NULL,
  tenant_id         TEXT REFERENCES tenants(id),
  description       TEXT NOT NULL DEFAULT '',
  district          TEXT NOT NULL DEFAULT '',
  slug              TEXT,
  logo_media_id     TEXT,
  cover_media_id    TEXT,
  cover             TEXT,                                                      -- Beispielbild, solange kein eigenes hochgeladen ist
  contact_email     TEXT NOT NULL DEFAULT '',                                  -- öffentliche Adresse der Organisation, keine Privatperson
  contact_phone     TEXT NOT NULL DEFAULT '',
  address           TEXT NOT NULL DEFAULT '',                                  -- Sitz bzw. Ort; keine private Wohnanschrift
  extra             TEXT NOT NULL DEFAULT '{}',                                -- Zusatzangaben je Art (z. B. Öffnungszeiten, Schulform)
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated')),
  publication       TEXT NOT NULL DEFAULT 'draft' CHECK (publication IN ('draft', 'published')),
  published_at      TEXT,
  updated_at        TEXT,
  profile_draft     TEXT,                                                      -- Vorschlag der Redaktion, bis die Verwaltung ihn übernimmt
  draft_by          TEXT,
  admins_can_invite INTEGER NOT NULL DEFAULT 0 CHECK (admins_can_invite IN (0, 1))
);
INSERT INTO providers_new (id, name, short_name, kind, verified, verified_at, reference, website, responsible, created_at, tenant_id, description, district, updated_at)
SELECT id, name, short_name, kind, verified, verified_at, reference, website, responsible, created_at, tenant_id, description, district, created_at FROM providers;
DROP TABLE providers;
ALTER TABLE providers_new RENAME TO providers;
CREATE INDEX idx_providers_tenant ON providers(tenant_id);
CREATE UNIQUE INDEX uq_providers_slug ON providers(slug) WHERE slug IS NOT NULL;
-- Bisher waren alle geprüften Gruppen öffentlich sichtbar; das bleibt so (außer offiziellen Gemeindekonten)
UPDATE providers SET publication = 'published', published_at = verified_at
  WHERE verified = 1 AND kind <> 'Kommune' AND id NOT IN (SELECT provider_id FROM tenants WHERE provider_id IS NOT NULL);

-- ---------- Verantwortliche je Organisation ----------
-- owner = Inhaber/in, admin = Verwaltung, editor = Redaktion, member = Mitarbeit (nur freigegebene Aufgaben)
CREATE TABLE org_members (
  provider_id  TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'member')),
  permissions  TEXT NOT NULL DEFAULT '[]',     -- nur für member: z. B. ["events","profile"]
  added_by     TEXT,
  created_at   TEXT NOT NULL,
  PRIMARY KEY (provider_id, user_id)
);
CREATE INDEX idx_org_members_user ON org_members(user_id);
-- Bisherige Gruppenkonten werden Inhaber/in ihrer Organisation
INSERT INTO org_members (provider_id, user_id, role, added_by, created_at)
  SELECT u.provider_id, u.id, 'owner', 'migration-006', u.created_at FROM users u
  WHERE u.role = 'provider' AND u.provider_id IS NOT NULL AND u.provider_id NOT IN (SELECT provider_id FROM tenants WHERE provider_id IS NOT NULL);

-- Einladungslinks: nur der SHA-256-Hash wird gespeichert, einmal verwendbar, widerrufbar, befristet
CREATE TABLE org_staff_invites (
  id          TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  role        TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'member')),
  permissions TEXT NOT NULL DEFAULT '[]',
  label       TEXT NOT NULL DEFAULT '',
  expires_at  TEXT NOT NULL,
  used_by     TEXT,
  used_at     TEXT,
  revoked_at  TEXT,
  created_by  TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_org_staff_invites ON org_staff_invites(provider_id);

-- Anträge: neue Organisation (create) oder Übernahme eines bestehenden Profils (claim)
CREATE TABLE org_applications (
  id           TEXT PRIMARY KEY,
  type         TEXT NOT NULL CHECK (type IN ('create', 'claim')),
  user_id      TEXT REFERENCES users(id) ON DELETE CASCADE,
  provider_id  TEXT REFERENCES providers(id) ON DELETE CASCADE,  -- claim: Ziel; create: nach Freigabe die neue Organisation
  data         TEXT NOT NULL DEFAULT '{}',                         -- Angaben aus dem Antrag
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  decided_by   TEXT,
  decided_role TEXT CHECK (decided_role IS NULL OR decided_role IN ('team', 'owner')),
  reason       TEXT,
  created_at   TEXT NOT NULL,
  decided_at   TEXT,
  CHECK (type <> 'claim' OR provider_id IS NOT NULL)
);
CREATE INDEX idx_org_applications_status ON org_applications(status, created_at);
CREATE UNIQUE INDEX uq_org_claim_pending ON org_applications(user_id, provider_id) WHERE type = 'claim' AND status = 'pending';

-- Verknüpfung Organisation ↔ Community. Erst nach Zustimmung der Community darf die Organisation Veranstaltungen
-- dort zuordnen. Gibt keine Rechte in der Community (keine Mitgliederliste, keine Moderation).
CREATE TABLE org_community_links (
  id           TEXT PRIMARY KEY,
  provider_id  TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  status       TEXT NOT NULL CHECK (status IN ('requested', 'accepted', 'declined', 'ended')),
  message      TEXT NOT NULL DEFAULT '',
  reason       TEXT,
  created_by   TEXT,
  decided_by   TEXT,
  ended_by     TEXT CHECK (ended_by IS NULL OR ended_by IN ('organization', 'community')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE UNIQUE INDEX uq_org_community_active ON org_community_links(provider_id, community_id) WHERE status IN ('requested', 'accepted');
CREATE INDEX idx_org_community_community ON org_community_links(community_id);

-- Verlauf aller Verwaltungsaktionen einer Organisation; nicht änderbar
CREATE TABLE org_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id   TEXT NOT NULL,
  action        TEXT NOT NULL,
  actor_user_id TEXT,
  actor_role    TEXT NOT NULL,
  target        TEXT,
  detail        TEXT,
  created_at    TEXT NOT NULL
);
CREATE INDEX idx_org_log ON org_log(provider_id, id);
CREATE TRIGGER org_log_no_update BEFORE UPDATE ON org_log BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht geändert werden.'); END;
CREATE TRIGGER org_log_no_delete BEFORE DELETE ON org_log BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht gelöscht werden.'); END;

-- ---------- Bilder: auch für Organisationen ----------
CREATE TABLE media_new (
  id          TEXT PRIMARY KEY,
  owner_type  TEXT NOT NULL CHECK (owner_type IN ('tenant', 'provider')),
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
INSERT INTO media_new SELECT id, owner_type, owner_id, purpose, mime, width, height, bytes, size, sha256, created_by, created_at FROM media;
DROP TABLE media;
ALTER TABLE media_new RENAME TO media;
CREATE INDEX idx_media_owner ON media(owner_type, owner_id);

-- ---------- Benachrichtigungen: Organisationen ----------
CREATE TABLE notifications_new (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('event_changed', 'event_cancelled', 'event_suspended', 'moderation', 'appeal', 'municipal_post', 'org_link', 'staff', 'organization')),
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
