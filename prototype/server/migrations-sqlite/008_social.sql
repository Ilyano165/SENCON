-- Phase 7: Community- und Social-System.
-- Grundregel: Es gibt keine Veröffentlichung außerhalb einer Community. Jeder Beitrag hat eine Community
-- (NOT NULL + Fremdschlüssel), und ein Trigger verhindert, dass ein Beitrag nachträglich die Community wechselt.
-- Kommentare gehören immer zum Beitrag UND zu dessen Community (Trigger prüft die Übereinstimmung).
-- sencon:rebuild  (server/db.js schaltet dafür die Fremdschlüssel kurz aus und prüft sie danach)

-- ---------- Rollen in Communities: neu „Redaktion“ (editor) ----------
-- Rangfolge: member 1 < editor 2 < moderator 3 < admin 4 < owner 5. muted_until = vorübergehend eingeschränkt
-- (keine Beiträge und Kommentare), z. B. nach einem Regelverstoß.
CREATE TABLE community_members_new (
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'moderator', 'editor', 'member')),
  joined_at    TEXT NOT NULL,
  muted_until  TEXT,
  muted_reason TEXT,
  PRIMARY KEY (community_id, user_id)
);
INSERT INTO community_members_new (community_id, user_id, role, joined_at) SELECT community_id, user_id, role, joined_at FROM community_members;
DROP TABLE community_members;
ALTER TABLE community_members_new RENAME TO community_members;
CREATE INDEX idx_community_members_user ON community_members(user_id);
CREATE UNIQUE INDEX uq_community_owner ON community_members(community_id) WHERE role = 'owner';

-- ---------- Community-Profil und Einstellungen ----------
ALTER TABLE communities ADD COLUMN avatar_media_id TEXT;
ALTER TABLE communities ADD COLUMN cover_media_id TEXT;
-- Wer darf Beiträge veröffentlichen? members = alle Mitglieder, editors = ab Redaktion, admins = nur Administration
ALTER TABLE communities ADD COLUMN post_policy TEXT NOT NULL DEFAULT 'members' CHECK (post_policy IN ('members', 'editors', 'admins'));
-- Kommentare: members = Mitglieder dürfen kommentieren, off = keine Kommentare
ALTER TABLE communities ADD COLUMN comment_policy TEXT NOT NULL DEFAULT 'members' CHECK (comment_policy IN ('members', 'off'));
-- Vorabprüfung: none, new_members (Mitglieder in den ersten 7 Tagen), all (alle Beiträge einfacher Mitglieder)
ALTER TABLE communities ADD COLUMN post_review TEXT NOT NULL DEFAULT 'none' CHECK (post_review IN ('none', 'new_members', 'all'));
-- Offizielle Community einer Gemeinde (höchstens eine je Gemeinde)
ALTER TABLE communities ADD COLUMN official_tenant_id TEXT REFERENCES tenants(id);
CREATE UNIQUE INDEX uq_communities_official ON communities(official_tenant_id) WHERE official_tenant_id IS NOT NULL;

-- Direkte Einladung einer bestimmten Person (statt Link). Der Token-Hash bleibt Pflicht, wird aber nie ausgegeben.
ALTER TABLE community_invites ADD COLUMN invited_user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE community_invites ADD COLUMN declined_at TEXT;
CREATE UNIQUE INDEX uq_invite_direct_open ON community_invites(community_id, invited_user_id)
  WHERE invited_user_id IS NOT NULL AND revoked_at IS NULL AND declined_at IS NULL AND uses = 0;

-- ---------- Bilder: auch für Communities und Beiträge ----------
-- owner_type upload = hochgeladen, aber noch keinem Beitrag zugeordnet (owner_id = Community); wird nach 24 h gelöscht.
CREATE TABLE media_new (
  id          TEXT PRIMARY KEY,
  owner_type  TEXT NOT NULL CHECK (owner_type IN ('tenant', 'provider', 'community', 'post', 'upload')),
  owner_id    TEXT NOT NULL,
  purpose     TEXT NOT NULL CHECK (purpose IN ('logo', 'cover', 'post')),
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

-- ---------- Beiträge ----------
CREATE TABLE community_posts (
  id              TEXT PRIMARY KEY,
  community_id    TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  author_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind            TEXT NOT NULL DEFAULT 'post' CHECK (kind IN ('post', 'announcement', 'share')),
  title           TEXT NOT NULL DEFAULT '',
  body            TEXT NOT NULL DEFAULT '',
  link_url        TEXT CHECK (link_url IS NULL OR link_url LIKE 'https://%'),
  event_id        TEXT REFERENCES activities(id) ON DELETE SET NULL,
  offer_id        TEXT REFERENCES org_offers(id) ON DELETE SET NULL,
  shared_post_id  TEXT REFERENCES community_posts(id) ON DELETE SET NULL,
  status          TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('pending', 'published', 'declined', 'removed', 'deleted')),
  pinned          INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  comments_locked INTEGER NOT NULL DEFAULT 0 CHECK (comments_locked IN (0, 1)),
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  published_at    TEXT,
  edited_at       TEXT,
  removed_at      TEXT,
  removed_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
  removed_reason  TEXT,
  purge_after     TEXT,          -- ab dann werden Text, Link und Bilder eines entfernten Beitrags gelöscht
  -- Ein veröffentlichter Beitrag braucht Inhalt (Text, Titel, Verweis oder geteilter Beitrag)
  CHECK (status IN ('removed', 'deleted') OR length(trim(body)) > 0 OR length(trim(title)) > 0 OR event_id IS NOT NULL OR offer_id IS NOT NULL OR shared_post_id IS NOT NULL)
);
CREATE INDEX idx_posts_community ON community_posts(community_id, status, created_at);
CREATE INDEX idx_posts_author ON community_posts(author_id, created_at);
CREATE TRIGGER community_posts_fixed_community BEFORE UPDATE OF community_id ON community_posts
  WHEN NEW.community_id IS NOT OLD.community_id
  BEGIN SELECT RAISE(ABORT, 'Ein Beitrag bleibt in seiner Community.'); END;

-- Bisherige Ankündigungen werden Beiträge der Art „announcement“ (gleiche IDs, Meldungen bleiben gültig)
INSERT INTO community_posts (id, community_id, author_id, kind, title, body, status, pinned, created_at, updated_at, published_at, removed_at, removed_by)
  SELECT id, community_id, author_id, 'announcement', title, body, CASE WHEN removed_at IS NULL THEN 'published' ELSE 'removed' END, pinned,
         created_at, created_at, created_at, removed_at, removed_by FROM community_announcements;
DROP TABLE community_announcements;
-- Lese-Sicht für Auswertungen und ältere Abfragen
CREATE VIEW community_announcements AS
  SELECT id, community_id, author_id, title, body, pinned, created_at, removed_at, removed_by FROM community_posts WHERE kind = 'announcement';

CREATE TABLE post_media (
  post_id  TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  sort     INTEGER NOT NULL DEFAULT 0,
  alt      TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (post_id, media_id)
);
CREATE UNIQUE INDEX uq_post_media_once ON post_media(media_id);

-- ---------- Kommentare (eine Antwortebene) ----------
CREATE TABLE post_comments (
  id             TEXT PRIMARY KEY,
  post_id        TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  community_id   TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  parent_id      TEXT REFERENCES post_comments(id) ON DELETE CASCADE,
  author_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  body           TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'removed', 'deleted')),
  helpful_at     TEXT,          -- vom Verfasser des Beitrags als hilfreich markiert
  created_at     TEXT NOT NULL,
  edited_at      TEXT,
  removed_at     TEXT,
  removed_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  removed_reason TEXT,
  purge_after    TEXT
);
CREATE INDEX idx_comments_post ON post_comments(post_id, created_at);
CREATE INDEX idx_comments_community ON post_comments(community_id);
CREATE TRIGGER post_comments_same_community BEFORE INSERT ON post_comments
  WHEN NEW.community_id IS NOT (SELECT community_id FROM community_posts WHERE id = NEW.post_id)
    OR (NEW.parent_id IS NOT NULL AND (SELECT post_id FROM post_comments WHERE id = NEW.parent_id) IS NOT NEW.post_id)
    OR (NEW.parent_id IS NOT NULL AND (SELECT parent_id FROM post_comments WHERE id = NEW.parent_id) IS NOT NULL)
  BEGIN SELECT RAISE(ABORT, 'Kommentar passt nicht zu Beitrag oder Community.'); END;
CREATE TRIGGER post_comments_fixed BEFORE UPDATE OF post_id, community_id, parent_id ON post_comments
  WHEN NEW.post_id IS NOT OLD.post_id OR NEW.community_id IS NOT OLD.community_id OR NEW.parent_id IS NOT OLD.parent_id
  BEGIN SELECT RAISE(ABORT, 'Ein Kommentar bleibt bei seinem Beitrag.'); END;

-- ---------- Interaktionen: je Person höchstens einmal (Primärschlüssel) ----------
CREATE TABLE post_likes (
  post_id    TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE post_saves (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id    TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, post_id)
);
-- Aufrufe: nur angemeldete Personen, je Person einmal (keine IP-Adressen, kein Tracking ohne Konto)
CREATE TABLE post_views (
  post_id    TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  first_at   TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

-- ---------- Ereignisse für das spätere Belohnungssystem (keine Credits, kein Geld) ----------
-- Werden heute nur gesammelt. Eindeutig je Art, Gegenstand und auslösender Person: Wiederholen bringt nichts.
-- Ein Like, das zurückgenommen wird, löscht sein Ereignis wieder.
CREATE TABLE engagement_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- wer später profitieren könnte
  kind         TEXT NOT NULL CHECK (kind IN ('post_published', 'comment_published', 'comment_marked_helpful', 'like_received', 'post_shared')),
  community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  ref_id       TEXT NOT NULL,
  actor_id     TEXT NOT NULL,                                          -- wer es ausgelöst hat (bei Likes: die liked)
  created_at   TEXT NOT NULL,
  UNIQUE (kind, ref_id, actor_id)
);
CREATE INDEX idx_engagement_user ON engagement_events(user_id, created_at);

-- ---------- Meldungen: Beiträge, Kommentare, Bilder, Mitglieder; Community-Bezug für die Moderation vor Ort ----------
CREATE TABLE reports_new (
  id           TEXT PRIMARY KEY,
  target_type  TEXT NOT NULL CHECK (target_type IN ('community', 'announcement', 'activity', 'user', 'offer', 'post', 'comment', 'image')),
  target_id    TEXT NOT NULL,
  community_id TEXT REFERENCES communities(id) ON DELETE SET NULL,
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
INSERT INTO reports_new (id, target_type, target_id, community_id, reporter_id, reason, details, status, resolution, resolved_by, created_at, resolved_at, assigned_to, updated_at)
SELECT r.id, r.target_type, r.target_id,
       CASE r.target_type WHEN 'community' THEN (SELECT id FROM communities WHERE id = r.target_id)
                          WHEN 'announcement' THEN (SELECT community_id FROM community_posts WHERE id = r.target_id) END,
       r.reporter_id, r.reason, r.details, r.status, r.resolution, r.resolved_by, r.created_at, r.resolved_at, r.assigned_to, r.updated_at FROM reports r;
DROP TABLE reports;
ALTER TABLE reports_new RENAME TO reports;
CREATE INDEX idx_reports_status ON reports(status, created_at);
CREATE INDEX idx_reports_target ON reports(target_type, target_id);
CREATE INDEX idx_reports_community ON reports(community_id, status);

-- Bearbeitungsverlauf: neu auch die Moderation der Community
CREATE TABLE report_events_new (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id     TEXT NOT NULL,
  action        TEXT NOT NULL CHECK (action IN ('created', 'claimed', 'note', 'measure', 'resolved', 'dismissed', 'reopened', 'escalated')),
  actor_user_id TEXT,
  actor_role    TEXT NOT NULL CHECK (actor_role IN ('person', 'team', 'system', 'community')),
  detail        TEXT,
  created_at    TEXT NOT NULL
);
INSERT INTO report_events_new SELECT id, report_id, action, actor_user_id, actor_role, detail, created_at FROM report_events;
DROP TABLE report_events;
ALTER TABLE report_events_new RENAME TO report_events;
CREATE INDEX idx_report_events_report ON report_events(report_id, id);
CREATE TRIGGER report_events_no_update BEFORE UPDATE ON report_events BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht geändert werden.'); END;
CREATE TRIGGER report_events_no_delete BEFORE DELETE ON report_events BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht gelöscht werden.'); END;

-- ---------- Benachrichtigungen: neue Arten ----------
CREATE TABLE notifications_new (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('event_changed', 'event_cancelled', 'event_suspended', 'moderation', 'appeal', 'municipal_post', 'org_link', 'staff', 'organization',
                                            'community', 'post', 'announcement')),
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
