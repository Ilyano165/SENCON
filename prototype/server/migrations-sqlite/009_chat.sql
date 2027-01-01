-- Phase 8: Chat- und Kommunikationssystem.
-- Drei Arten von Kanälen, jeder fest an genau einen Kontext gebunden:
--   community      = Chat einer Community (nur Mitglieder)
--   announcements  = Ankündigungskanal einer Community (Mitglieder lesen, nur berechtigte Rollen schreiben)
--   event          = Chat einer Veranstaltung (bestätigte Teilnehmende und Veranstalter)
-- Direktnachrichten zwischen einzelnen Personen gibt es bewusst nicht (offene Entscheidung P-02).
-- Wer einen Kanal lesen darf, ergibt sich immer live aus Mitgliedschaft bzw. Anmeldung – es gibt keine
-- eigene Mitgliederliste pro Kanal, die veralten könnte.
-- sencon:rebuild  (server/db.js schaltet dafür die Fremdschlüssel kurz aus und prüft sie danach)

CREATE TABLE chat_channels (
  id            TEXT PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('community', 'announcements', 'event')),
  community_id  TEXT REFERENCES communities(id) ON DELETE CASCADE,
  event_id      TEXT REFERENCES activities(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  -- Wer schreiben darf: im Ankündigungskanal admin (Voreinstellung) oder moderator; sonst alle Berechtigten
  post_role     TEXT NOT NULL DEFAULT 'member' CHECK (post_role IN ('member', 'moderator', 'admin')),
  created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  CHECK ((kind = 'event' AND event_id IS NOT NULL AND community_id IS NULL) OR (kind <> 'event' AND community_id IS NOT NULL AND event_id IS NULL)),
  CHECK (kind = 'announcements' OR post_role = 'member'),
  CHECK (kind <> 'announcements' OR post_role IN ('moderator', 'admin'))
);
CREATE UNIQUE INDEX uq_chat_channel_community ON chat_channels(community_id, kind) WHERE community_id IS NOT NULL;
CREATE UNIQUE INDEX uq_chat_channel_event ON chat_channels(event_id) WHERE event_id IS NOT NULL;
-- Ein Kanal wechselt nie seinen Kontext
CREATE TRIGGER chat_channels_fixed BEFORE UPDATE OF kind, community_id, event_id ON chat_channels
BEGIN SELECT RAISE(ABORT, 'Ein Kanal kann nicht in einen anderen Kontext verschoben werden.'); END;

-- Nachrichten. seq = fortlaufende Nummer für Reihenfolge, Nachladen und Lesestand.
-- client_id macht das Senden idempotent: derselbe Sendeversuch (z. B. nach Verbindungsabbruch) erzeugt keine zweite Nachricht.
CREATE TABLE chat_messages (
  seq            INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id     TEXT NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  author_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  client_id      TEXT CHECK (client_id IS NULL OR length(client_id) BETWEEN 8 AND 64),
  body           TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 4000),
  reply_to       INTEGER REFERENCES chat_messages(seq) ON DELETE SET NULL,
  important      INTEGER NOT NULL DEFAULT 0 CHECK (important IN (0, 1)),
  ref_type       TEXT CHECK (ref_type IN ('event', 'municipal_post')),
  ref_id         TEXT,
  status         TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'deleted', 'removed')),
  created_at     TEXT NOT NULL,
  edited_at      TEXT,
  removed_at     TEXT,
  removed_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  removed_reason TEXT,
  purge_after    TEXT,
  CHECK ((ref_type IS NULL) = (ref_id IS NULL))
);
CREATE INDEX idx_chat_messages_channel ON chat_messages(channel_id, seq);
CREATE INDEX idx_chat_messages_author ON chat_messages(author_id, created_at);
CREATE UNIQUE INDEX uq_chat_messages_client ON chat_messages(channel_id, author_id, client_id) WHERE client_id IS NOT NULL;
CREATE TRIGGER chat_messages_fixed BEFORE UPDATE OF channel_id, author_id, reply_to, created_at ON chat_messages
BEGIN SELECT RAISE(ABORT, 'Kanal, Verfasser/in und Antwortbezug einer Nachricht sind fest.'); END;
-- Antworten nur auf Nachrichten im selben Kanal
CREATE TRIGGER chat_messages_reply_same_channel BEFORE INSERT ON chat_messages
WHEN NEW.reply_to IS NOT NULL AND NOT EXISTS (SELECT 1 FROM chat_messages WHERE seq = NEW.reply_to AND channel_id = NEW.channel_id)
BEGIN SELECT RAISE(ABORT, 'Antworten sind nur auf Nachrichten im selben Kanal möglich.'); END;

-- Frühere Fassungen bearbeiteter Nachrichten: nur für die Moderation einer Meldung, nie im Chat sichtbar.
-- Wird mit der Nachricht gelöscht bzw. nach Ablauf der Aufbewahrung geleert.
CREATE TABLE chat_message_edits (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  message_seq INTEGER NOT NULL REFERENCES chat_messages(seq) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  replaced_at TEXT NOT NULL
);
CREATE INDEX idx_chat_edits_message ON chat_message_edits(message_seq);

CREATE TABLE chat_message_media (
  message_seq INTEGER NOT NULL REFERENCES chat_messages(seq) ON DELETE CASCADE,
  media_id    TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL DEFAULT 0,
  alt         TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (message_seq, media_id)
);
CREATE UNIQUE INDEX uq_chat_media_once ON chat_message_media(media_id);

-- Persönlicher Lesestand und Einstellungen. Lesebestätigungen für andere gibt es nicht (Datensparsamkeit):
-- Niemand sieht, wer was wann gelesen hat; der Lesestand dient nur der eigenen Anzeige „ungelesen“.
CREATE TABLE chat_reads (
  channel_id  TEXT NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_seq    INTEGER NOT NULL DEFAULT 0,
  notify      TEXT CHECK (notify IN ('all', 'replies', 'off')),
  muted_until TEXT,
  PRIMARY KEY (channel_id, user_id)
);

-- Blockieren: gilt für die Person (Konto), nicht für einen Anzeigenamen; überall in Chats.
CREATE TABLE user_blocks (
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX idx_user_blocks_blocked ON user_blocks(blocked_id);

-- Ausschluss aus einem einzelnen Chat (Moderation), unabhängig von Mitgliedschaft oder Anmeldung
CREATE TABLE chat_bans (
  channel_id TEXT NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason     TEXT NOT NULL,
  banned_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (channel_id, user_id)
);

-- Nachvollziehbare Moderation in Chats; nicht änderbar und nicht löschbar
CREATE TABLE chat_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id     TEXT NOT NULL,
  action         TEXT NOT NULL CHECK (action IN ('enabled', 'disabled', 'settings', 'removed', 'banned', 'unbanned')),
  actor_user_id  TEXT,
  actor_role     TEXT NOT NULL CHECK (actor_role IN ('community', 'organizer', 'team', 'system')),
  target_user_id TEXT,
  message_seq    INTEGER,
  detail         TEXT,
  created_at     TEXT NOT NULL
);
CREATE INDEX idx_chat_log_channel ON chat_log(channel_id, id);
CREATE TRIGGER chat_log_no_update BEFORE UPDATE ON chat_log BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht geändert werden.'); END;
CREATE TRIGGER chat_log_no_delete BEFORE DELETE ON chat_log BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht gelöscht werden.'); END;

-- ---------- Bilder: auch in Chat-Nachrichten ----------
CREATE TABLE media_new (
  id          TEXT PRIMARY KEY,
  owner_type  TEXT NOT NULL CHECK (owner_type IN ('tenant', 'provider', 'community', 'post', 'upload', 'chat')),
  owner_id    TEXT NOT NULL,
  purpose     TEXT NOT NULL CHECK (purpose IN ('logo', 'cover', 'post', 'chat')),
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

-- ---------- Meldungen: auch Chat-Nachrichten ----------
CREATE TABLE reports_new (
  id           TEXT PRIMARY KEY,
  target_type  TEXT NOT NULL CHECK (target_type IN ('community', 'announcement', 'activity', 'user', 'offer', 'post', 'comment', 'image', 'chat_message')),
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
SELECT id, target_type, target_id, community_id, reporter_id, reason, details, status, resolution, resolved_by, created_at, resolved_at, assigned_to, updated_at FROM reports;
DROP TABLE reports;
ALTER TABLE reports_new RENAME TO reports;
CREATE INDEX idx_reports_status ON reports(status, created_at);
CREATE INDEX idx_reports_target ON reports(target_type, target_id);
CREATE INDEX idx_reports_community ON reports(community_id, status);

-- ---------- Benachrichtigungen: neue Art „chat“ ----------
CREATE TABLE notifications_new (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('event_changed', 'event_cancelled', 'event_suspended', 'moderation', 'appeal', 'municipal_post', 'org_link', 'staff', 'organization',
                                            'community', 'post', 'announcement', 'chat')),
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
CREATE INDEX idx_notifications_link ON notifications(user_id, kind, link) WHERE read_at IS NULL;
