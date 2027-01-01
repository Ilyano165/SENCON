-- Phase 1/2 der Plattform-Erweiterung: Mandanten, Profile, Communities, Meldungen.
-- Siehe docs/architektur/01_ZIELARCHITEKTUR.md und 02_ROLLEN_RECHTE_SICHERHEIT.md.

-- Mandanten (Gemeinden). tenant_id IS NULL an anderen Tabellen = überregional.
CREATE TABLE tenants (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'municipality' CHECK (kind IN ('municipality')),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  settings    TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings)),
  created_at  TEXT NOT NULL
);

ALTER TABLE providers ADD COLUMN tenant_id TEXT REFERENCES tenants(id);
ALTER TABLE activities ADD COLUMN tenant_id TEXT REFERENCES tenants(id);
CREATE INDEX idx_activities_tenant ON activities(tenant_id);

-- Profil: was andere sehen dürfen. Kontaktangaben stehen nur in users und werden nie öffentlich ausgegeben.
CREATE TABLE user_profiles (
  user_id            TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name       TEXT NOT NULL,
  username           TEXT UNIQUE COLLATE NOCASE,
  bio                TEXT NOT NULL DEFAULT '',
  visibility         TEXT NOT NULL DEFAULT 'members' CHECK (visibility IN ('members', 'private')),
  age_band           TEXT NOT NULL DEFAULT 'adult' CHECK (age_band IN ('adult', 'minor_16_17', 'minor_13_15')),
  adult_confirmed_at TEXT,
  updated_at         TEXT NOT NULL
);
INSERT INTO user_profiles (user_id, display_name, age_band, adult_confirmed_at, updated_at)
  SELECT id, first_name, 'adult', rules_accepted_at, created_at FROM users;
-- Jedes neue Konto bekommt ein Profil mit minimalen Angaben (Registrierung bestätigt „mindestens 18 Jahre“)
CREATE TRIGGER users_create_profile AFTER INSERT ON users BEGIN
  INSERT INTO user_profiles (user_id, display_name, age_band, adult_confirmed_at, updated_at)
  VALUES (NEW.id, NEW.first_name, 'adult', NEW.rules_accepted_at, NEW.created_at);
END;
CREATE TRIGGER users_sync_profile_name AFTER UPDATE OF first_name ON users BEGIN
  UPDATE user_profiles SET display_name = NEW.first_name WHERE user_id = NEW.id AND display_name = OLD.first_name;
END;

-- Communities
CREATE TABLE communities (
  id           TEXT PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  tenant_id    TEXT REFERENCES tenants(id),
  name         TEXT NOT NULL,
  tagline      TEXT NOT NULL DEFAULT '',
  description  TEXT NOT NULL DEFAULT '',
  category     TEXT NOT NULL,
  cover        TEXT,                     -- Beispielbild (Hochladen folgt)
  visibility   TEXT NOT NULL CHECK (visibility IN ('public', 'private', 'hidden')),
  join_policy  TEXT NOT NULL CHECK (join_policy IN ('open', 'request', 'invite')),
  guidelines   TEXT NOT NULL DEFAULT '',
  place        TEXT NOT NULL DEFAULT '',  -- Ort/Stadtteil, nie eine Wohnadresse
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'suspended')),
  status_reason TEXT,
  created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  -- versteckte Communities sind nur mit Einladung erreichbar
  CHECK (visibility <> 'hidden' OR join_policy = 'invite'),
  -- öffentlich + offen ist erlaubt; privat darf nicht „offen“ sein, sonst wäre „privat“ bedeutungslos
  CHECK (visibility <> 'private' OR join_policy IN ('request', 'invite'))
);
CREATE INDEX idx_communities_tenant ON communities(tenant_id);
CREATE INDEX idx_communities_status ON communities(status, visibility);

CREATE TABLE community_members (
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'moderator', 'member')),
  joined_at    TEXT NOT NULL,
  PRIMARY KEY (community_id, user_id)
);
CREATE INDEX idx_community_members_user ON community_members(user_id);
-- genau ein Eigentümer je Community
CREATE UNIQUE INDEX uq_community_owner ON community_members(community_id) WHERE role = 'owner';

CREATE TABLE community_join_requests (
  id           TEXT PRIMARY KEY,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message      TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'withdrawn')),
  decided_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  decided_at   TEXT,
  created_at   TEXT NOT NULL
);
CREATE UNIQUE INDEX uq_join_request_pending ON community_join_requests(community_id, user_id) WHERE status = 'pending';

-- Einladungslinks: nur der SHA-256-Hash des Tokens wird gespeichert
CREATE TABLE community_invites (
  id           TEXT PRIMARY KEY,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  label        TEXT NOT NULL DEFAULT '',
  max_uses     INTEGER CHECK (max_uses IS NULL OR max_uses > 0),
  uses         INTEGER NOT NULL DEFAULT 0,
  expires_at   TEXT NOT NULL,
  revoked_at   TEXT,
  created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL
);
CREATE INDEX idx_invites_community ON community_invites(community_id);

CREATE TABLE community_bans (
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason       TEXT NOT NULL,
  banned_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL,
  PRIMARY KEY (community_id, user_id)
);

CREATE TABLE community_announcements (
  id           TEXT PRIMARY KEY,
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  author_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  pinned       INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at   TEXT NOT NULL,
  removed_at   TEXT,
  removed_by   TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX idx_announcements_community ON community_announcements(community_id, created_at);

-- Verlauf aller Verwaltungs- und Moderationsaktionen; nicht änderbar
CREATE TABLE community_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  community_id   TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  action         TEXT NOT NULL,
  actor_user_id  TEXT,                 -- bewusst ohne Fremdschlüssel: bleibt nach Kontolöschung als Kennung stehen
  actor_role     TEXT NOT NULL,
  target_user_id TEXT,
  detail         TEXT,
  created_at     TEXT NOT NULL
);
CREATE INDEX idx_community_log ON community_log(community_id, id);
CREATE TRIGGER community_log_no_update BEFORE UPDATE ON community_log BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht geändert werden.'); END;

-- Aktivitäten können zu einer Community gehören (Community-Events, Phase 3 erweitert das)
ALTER TABLE activities ADD COLUMN community_id TEXT REFERENCES communities(id) ON DELETE SET NULL;
CREATE INDEX idx_activities_community ON activities(community_id);

-- Meldungen an das CIRUNO-Team (zunächst Communities; Nachrichten, Personen, Events folgen)
CREATE TABLE reports (
  id           TEXT PRIMARY KEY,
  target_type  TEXT NOT NULL CHECK (target_type IN ('community', 'announcement', 'activity', 'user')),
  target_id    TEXT NOT NULL,
  reporter_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason       TEXT NOT NULL CHECK (reason IN ('safety', 'harassment', 'spam', 'fraud', 'inappropriate', 'other')),
  details      TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  resolution   TEXT,
  resolved_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL,
  resolved_at  TEXT
);
CREATE INDEX idx_reports_status ON reports(status, created_at);
CREATE TRIGGER community_log_no_delete BEFORE DELETE ON community_log BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht gelöscht werden.'); END;
