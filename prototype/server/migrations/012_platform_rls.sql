-- Phase 14: Row-Level Security für Gemeinden, Organisationen, Communities, Beiträge, Chats, Veranstaltungen,
-- Angebote, Buchungen und Benachrichtigungen (zweite Verteidigungslinie neben den Prüfungen im Code).
--
-- Grundsätze (wie 008 für Tickets):
--  * Kontext je Transaktion: ciruno.user_id, ciruno.system, ciruno.event_grants (008) und neu ciruno.grants
--    (Einträge „bereich:id“, z. B. „chat:<kanal>“, gesetzt vom Code NACH einer erfolgreichen Prüfung, etwa eines Einladungstokens).
--    Alle Werte gelten nur bis zum Ende der Transaktion (set_config(…, true)) – sicher mit Connection-Pooling.
--  * Die Rollenregeln bleiben die der Anwendung: Rollen gelten nur im eigenen Kontext. Eine Rolle in einer Organisation
--    verleiht KEINE Rechte in einer Community (und umgekehrt); die Hilfsfunktionen prüfen jeweils nur ihre eigene Tabelle.
--  * Hilfsfunktionen laufen als Eigentümerin (SECURITY DEFINER, fester search_path), damit Richtlinien nicht
--    rekursiv auf geschützte Tabellen stoßen. Sie geben nur Wahrheitswerte/Ränge der ANGEMELDETEN Person oder
--    reine Zahlen zurück – nie Daten anderer Personen.
--  * RLS schützt vor Programmfehlern (vergessene Prüfung, fremde ID). Gegen SQL-Injection schützen nur parametrisierte
--    Abfragen; wer beliebiges SQL ausführen kann, kann auch ciruno.system setzen (siehe 04_DATENBANK.md §9a).

-- ---------- Kontext ----------
CREATE FUNCTION ciruno_ctx_grant(p_scope TEXT, p_id TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE AS
  $$ SELECT p_id IS NOT NULL AND (p_scope || ':' || p_id) = ANY (string_to_array(COALESCE(current_setting('ciruno.grants', true), ''), ',')) $$;

CREATE FUNCTION ciruno_ctx_team() RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
  $$ SELECT EXISTS (SELECT 1 FROM users WHERE id = ciruno_ctx_user() AND role = 'team') $$;

-- Rang in einer Community: member 1, editor 2, moderator 3, admin 4, owner 5 (wie communities.js)
CREATE FUNCTION ciruno_community_rank(p_cid TEXT) RETURNS INT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE((SELECT CASE role WHEN 'member' THEN 1 WHEN 'editor' THEN 2 WHEN 'moderator' THEN 3 WHEN 'admin' THEN 4 WHEN 'owner' THEN 5 ELSE 0 END
    FROM community_members WHERE community_id = p_cid AND user_id = ciruno_ctx_user()), 0) $$;

-- Inhalte einer Community lesen: öffentlich und aktiv, Mitglied oder CIRUNO-Team (wie canSeeContent in communities.js)
CREATE FUNCTION ciruno_community_readable(p_cid TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT ciruno_ctx_system() OR ciruno_community_rank(p_cid) > 0 OR ciruno_ctx_team()
      OR EXISTS (SELECT 1 FROM communities WHERE id = p_cid AND visibility = 'public' AND status = 'active') $$;

-- Persönliche, offene Einladung der angemeldeten Person (direkte Einladung, auch in versteckte Communities)
CREATE FUNCTION ciruno_community_invited(p_cid TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
  $$ SELECT EXISTS (SELECT 1 FROM community_invites WHERE community_id = p_cid AND invited_user_id = ciruno_ctx_user() AND revoked_at IS NULL AND declined_at IS NULL) $$;

CREATE FUNCTION ciruno_community_has_members(p_cid TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
  $$ SELECT EXISTS (SELECT 1 FROM community_members WHERE community_id = p_cid) $$;

-- Rang in einer Gemeinde: editor 1, admin 2, owner 3 (wie municipalities.js; nur aktive Gemeinden)
CREATE FUNCTION ciruno_tenant_rank(p_tid TEXT) RETURNS INT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE((SELECT CASE m.role WHEN 'editor' THEN 1 WHEN 'admin' THEN 2 WHEN 'owner' THEN 3 ELSE 0 END
    FROM tenant_members m JOIN tenants t ON t.id = m.tenant_id WHERE m.tenant_id = p_tid AND m.user_id = ciruno_ctx_user() AND t.status = 'active'), 0) $$;

-- Rang in einer Organisation: member 1, editor 2, admin 3, owner 4 (wie organizations.js).
-- Das bisherige Anbieterkonto (users.provider_id) zählt für die eigene Organisation wie Eigentümer/in;
-- Mitarbeitende einer Gemeinde zählen für deren offizielles Konto mit ihrem Gemeinderang (editor 2, admin/owner 3).
CREATE FUNCTION ciruno_org_rank(p_pid TEXT) RETURNS INT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT GREATEST(
    COALESCE((SELECT CASE role WHEN 'member' THEN 1 WHEN 'editor' THEN 2 WHEN 'admin' THEN 3 WHEN 'owner' THEN 4 ELSE 0 END
      FROM org_members WHERE provider_id = p_pid AND user_id = ciruno_ctx_user()), 0),
    CASE WHEN EXISTS (SELECT 1 FROM users WHERE id = ciruno_ctx_user() AND provider_id = p_pid) THEN 4 ELSE 0 END,
    COALESCE((SELECT MAX(CASE m.role WHEN 'editor' THEN 2 WHEN 'admin' THEN 3 WHEN 'owner' THEN 3 ELSE 0 END)
      FROM tenants t JOIN tenant_members m ON m.tenant_id = t.id WHERE t.provider_id = p_pid AND t.status = 'active' AND m.user_id = ciruno_ctx_user()), 0)) $$;

-- Veranstaltung verwalten (Schreibrechte, private Daten): wie manageRole/canManageOther in events.js, grob
CREATE FUNCTION ciruno_event_manager(p_aid TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT ciruno_ctx_user() IS NOT NULL AND EXISTS (SELECT 1 FROM activities a WHERE a.id = p_aid AND (
       a.organizer_user_id = ciruno_ctx_user() OR a.created_by = ciruno_ctx_user()
    OR (a.provider_id IS NOT NULL AND ciruno_org_rank(a.provider_id) >= 2)
    OR (a.organizer_type = 'community' AND ciruno_community_rank(a.community_id) >= 4))) $$;

-- Veranstaltung sehen, obwohl sie nicht öffentlich ist: Veranstalter, Gäste, Einlass/Veranstaltungsadministration,
-- Teilnehmende (Buchung/Ticket), Community-Mitglieder (Community-Veranstaltungen), Team (außer Entwürfen)
CREATE FUNCTION ciruno_event_related(p_aid TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT ciruno_ctx_user() IS NOT NULL AND (
       ciruno_event_manager(p_aid)
    OR EXISTS (SELECT 1 FROM activities a WHERE a.id = p_aid AND (
         (ciruno_ctx_team() AND a.status <> 'draft')
      OR (a.status IN ('published', 'cancelled', 'completed') AND a.visibility = 'community' AND ciruno_community_rank(a.community_id) > 0)
      OR (a.status IN ('published', 'cancelled', 'completed') AND EXISTS (SELECT 1 FROM event_guests g WHERE g.activity_id = a.id AND g.user_id = ciruno_ctx_user() AND g.removed_at IS NULL))
      OR (a.status IN ('published', 'cancelled', 'completed') AND EXISTS (SELECT 1 FROM event_staff s WHERE s.activity_id = a.id AND s.user_id = ciruno_ctx_user() AND s.revoked_at IS NULL))))
    OR EXISTS (SELECT 1 FROM bookings b WHERE b.activity_id = p_aid AND b.user_id = ciruno_ctx_user())
    OR EXISTS (SELECT 1 FROM tickets t WHERE t.activity_id = p_aid AND t.holder_user_id = ciruno_ctx_user())) $$;

-- Chatkanal lesen: Community-Kanäle für Mitglieder; Veranstaltungskanäle für Beteiligte der Veranstaltung (grob:
-- Veranstalter, Teilnehmende; die genaue Regel – z. B. „wer sich selbst abmeldet, verliert den Zugang“ – prüft der Code)
-- oder nach Prüfung im Code (Freigabe „chat:<id>“). Das CIRUNO-Team liest keine Chats mit (siehe Richtlinie unten: nur Gemeldetes).
CREATE FUNCTION ciruno_chat_readable(p_chid TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT ciruno_ctx_system() OR ciruno_ctx_grant('chat', p_chid) OR EXISTS (SELECT 1 FROM chat_channels c WHERE c.id = p_chid AND (
       (c.kind <> 'event' AND ciruno_community_rank(c.community_id) > 0)
    OR (c.kind = 'event' AND (ciruno_ctx_granted(c.event_id) OR ciruno_event_manager(c.event_id)
        OR EXISTS (SELECT 1 FROM bookings b WHERE b.activity_id = c.event_id AND b.user_id = ciruno_ctx_user())
        OR EXISTS (SELECT 1 FROM tickets t WHERE t.activity_id = c.event_id AND t.holder_user_id = ciruno_ctx_user()))))) $$;
-- Gemeldete Nachricht: das Team sieht genau diese (Bearbeitung der Meldung), nicht den übrigen Chat
CREATE FUNCTION ciruno_chat_reported(p_seq BIGINT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
  $$ SELECT ciruno_ctx_team() AND EXISTS (SELECT 1 FROM reports r WHERE r.target_type = 'chat_message' AND r.target_id = p_seq::text) $$;

-- Reine Zahlen für Anzeigen, die sonst fremde Zeilen zählen müssten (keine Personendaten)
CREATE FUNCTION ciruno_community_member_count(p_cid TEXT) RETURNS BIGINT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
  $$ SELECT COUNT(*) FROM community_members WHERE community_id = p_cid $$;
CREATE FUNCTION ciruno_tenant_follower_count(p_tid TEXT) RETURNS BIGINT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
  $$ SELECT COUNT(*) FROM tenant_followers WHERE tenant_id = p_tid $$;
-- Belegung je Veranstaltung/Termin (Kapazitätsprüfung und Anzeigen): Anzahl Buchungen, belegte Plätze, Stornos
CREATE FUNCTION ciruno_booking_stats(p_ids TEXT[], p_date DATE DEFAULT NULL, p_from DATE DEFAULT NULL)
RETURNS TABLE (activity_id TEXT, active BIGINT, seats BIGINT, fresh BIGINT, cancelled BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT b.activity_id, COUNT(*) FILTER (WHERE b.status = 'active'), COALESCE(SUM(1 + b.companions) FILTER (WHERE b.status = 'active'), 0),
         COALESCE(SUM(b.first_visit) FILTER (WHERE b.status = 'active'), 0), COUNT(*) FILTER (WHERE b.status = 'cancelled')
  FROM bookings b WHERE b.activity_id = ANY (p_ids) AND (p_date IS NULL OR b.date = p_date) AND (p_from IS NULL OR b.date >= p_from)
  GROUP BY b.activity_id $$;

-- ---------- Benachrichtigungen: nur eigene; anlegen für andere ist erlaubt (Zustellung ist kein Lesezugriff) ----------
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_read ON notifications FOR SELECT USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user());
CREATE POLICY notifications_update ON notifications FOR UPDATE USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user()) WITH CHECK (ciruno_ctx_system() OR user_id = ciruno_ctx_user());
CREATE POLICY notifications_delete ON notifications FOR DELETE USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user());
CREATE POLICY notifications_insert ON notifications FOR INSERT WITH CHECK (true);

-- ---------- Persönliche Einstellungen ----------
ALTER TABLE chat_reads ENABLE ROW LEVEL SECURITY;
CREATE POLICY chat_reads_own ON chat_reads USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user()) WITH CHECK (ciruno_ctx_system() OR user_id = ciruno_ctx_user());
ALTER TABLE user_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_blocks_own ON user_blocks USING (ciruno_ctx_system() OR blocker_id = ciruno_ctx_user()) WITH CHECK (ciruno_ctx_system() OR blocker_id = ciruno_ctx_user());
ALTER TABLE post_saves ENABLE ROW LEVEL SECURITY;
CREATE POLICY post_saves_own ON post_saves USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user()) WITH CHECK (ciruno_ctx_system() OR user_id = ciruno_ctx_user());
ALTER TABLE tenant_followers ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_followers_own ON tenant_followers USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user()) WITH CHECK (ciruno_ctx_system() OR user_id = ciruno_ctx_user());

-- ---------- Chats ----------
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY chat_messages_access ON chat_messages USING (ciruno_chat_readable(channel_id) OR ciruno_chat_reported(seq))
  WITH CHECK (ciruno_chat_readable(channel_id) OR ciruno_chat_reported(seq));
ALTER TABLE chat_message_media ENABLE ROW LEVEL SECURITY;
CREATE POLICY chat_message_media_access ON chat_message_media
  USING (EXISTS (SELECT 1 FROM chat_messages m WHERE m.seq = message_seq)) WITH CHECK (EXISTS (SELECT 1 FROM chat_messages m WHERE m.seq = message_seq));
ALTER TABLE chat_message_edits ENABLE ROW LEVEL SECURITY;
CREATE POLICY chat_message_edits_access ON chat_message_edits
  USING (EXISTS (SELECT 1 FROM chat_messages m WHERE m.seq = message_seq)) WITH CHECK (EXISTS (SELECT 1 FROM chat_messages m WHERE m.seq = message_seq));
ALTER TABLE chat_bans ENABLE ROW LEVEL SECURITY;
CREATE POLICY chat_bans_access ON chat_bans USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_chat_readable(channel_id))
  WITH CHECK (ciruno_ctx_system() OR ciruno_chat_readable(channel_id));

-- ---------- Communities ----------
-- Versteckte Communities existieren für Außenstehende nicht (Einladungslink: Freigabe „community:<id>“ nach Tokenprüfung)
ALTER TABLE communities ENABLE ROW LEVEL SECURITY;
CREATE POLICY communities_read ON communities FOR SELECT USING (ciruno_ctx_system() OR visibility <> 'hidden' OR ciruno_community_rank(id) > 0
  OR ciruno_ctx_team() OR ciruno_ctx_grant('community', id) OR ciruno_community_invited(id)
  OR (operator_provider_id IS NOT NULL AND ciruno_org_rank(operator_provider_id) >= 3)
  OR (official_tenant_id IS NOT NULL AND ciruno_tenant_rank(official_tenant_id) >= 2));
CREATE POLICY communities_insert ON communities FOR INSERT WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR created_by = ciruno_ctx_user());
CREATE POLICY communities_update ON communities FOR UPDATE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_community_rank(id) >= 4)
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_community_rank(id) >= 4);
CREATE POLICY communities_delete ON communities FOR DELETE USING (ciruno_ctx_system());

-- Mitglieder: sehen, wer Inhalte sehen darf (öffentliche Community, Mitglieder, Team) und die eigene Zeile.
-- Selbst eintragen nur als „member“ (oder als erste Person beim Gründen); Rollen ändern ab Moderation.
-- Damit kann sich niemand per Datenbankzugriff selbst zur Administration machen.
ALTER TABLE community_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY community_members_read ON community_members FOR SELECT USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_community_readable(community_id));
CREATE POLICY community_members_insert ON community_members FOR INSERT WITH CHECK (ciruno_ctx_system() OR ciruno_community_rank(community_id) >= 3
  OR (user_id = ciruno_ctx_user() AND (role = 'member' OR NOT ciruno_community_has_members(community_id))));
CREATE POLICY community_members_update ON community_members FOR UPDATE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_community_rank(community_id) >= 3)
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_community_rank(community_id) >= 3);
CREATE POLICY community_members_delete ON community_members FOR DELETE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR user_id = ciruno_ctx_user() OR ciruno_community_rank(community_id) >= 3);

ALTER TABLE community_join_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY community_join_requests_access ON community_join_requests
  USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_community_rank(community_id) >= 3 OR ciruno_ctx_team())
  WITH CHECK (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_community_rank(community_id) >= 3 OR ciruno_ctx_team());
ALTER TABLE community_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY community_invites_access ON community_invites
  USING (ciruno_ctx_system() OR ciruno_community_rank(community_id) >= 4 OR invited_user_id = ciruno_ctx_user() OR ciruno_ctx_team() OR ciruno_ctx_grant('community_invite', id))
  WITH CHECK (ciruno_ctx_system() OR ciruno_community_rank(community_id) >= 4 OR ciruno_ctx_team() OR invited_user_id = ciruno_ctx_user() OR ciruno_ctx_grant('community_invite', id));
ALTER TABLE community_bans ENABLE ROW LEVEL SECURITY;
CREATE POLICY community_bans_access ON community_bans
  USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_community_rank(community_id) >= 3 OR ciruno_ctx_team())
  WITH CHECK (ciruno_ctx_system() OR ciruno_community_rank(community_id) >= 3 OR ciruno_ctx_team());
ALTER TABLE community_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY community_log_read ON community_log FOR SELECT USING (ciruno_ctx_system() OR ciruno_community_rank(community_id) >= 3 OR ciruno_ctx_team());
CREATE POLICY community_log_insert ON community_log FOR INSERT WITH CHECK (ciruno_ctx_system() OR actor_user_id = ciruno_ctx_user() OR ciruno_ctx_team());

-- Beiträge und Kommentare: nur in lesbaren Communities; Likes/Aufrufe/Bilder folgen dem Beitrag
ALTER TABLE community_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY community_posts_access ON community_posts USING (ciruno_community_readable(community_id)) WITH CHECK (ciruno_community_readable(community_id));
ALTER TABLE post_comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY post_comments_access ON post_comments USING (ciruno_community_readable(community_id)) WITH CHECK (ciruno_community_readable(community_id));
ALTER TABLE post_media ENABLE ROW LEVEL SECURITY;
CREATE POLICY post_media_access ON post_media USING (EXISTS (SELECT 1 FROM community_posts p WHERE p.id = post_id)) WITH CHECK (EXISTS (SELECT 1 FROM community_posts p WHERE p.id = post_id));
ALTER TABLE post_likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY post_likes_access ON post_likes USING (EXISTS (SELECT 1 FROM community_posts p WHERE p.id = post_id))
  WITH CHECK (ciruno_ctx_system() OR (user_id = ciruno_ctx_user() AND EXISTS (SELECT 1 FROM community_posts p WHERE p.id = post_id)));
ALTER TABLE post_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY post_views_access ON post_views USING (EXISTS (SELECT 1 FROM community_posts p WHERE p.id = post_id))
  WITH CHECK (ciruno_ctx_system() OR (user_id = ciruno_ctx_user() AND EXISTS (SELECT 1 FROM community_posts p WHERE p.id = post_id)));

-- ---------- Gemeinden ----------
-- Mitarbeitende sehen nur Mitarbeitende der eigenen Gemeinde; eintragen/ändern Eigentümer/in (Rang 3) oder Team;
-- sich selbst eintragen nur mit gültigem Einladungstoken (Freigabe „tenant_invite:<id>“).
ALTER TABLE tenant_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_members_read ON tenant_members FOR SELECT USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_tenant_rank(tenant_id) > 0 OR ciruno_ctx_team());
CREATE POLICY tenant_members_insert ON tenant_members FOR INSERT WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_tenant_rank(tenant_id) >= 3
  OR (user_id = ciruno_ctx_user() AND ciruno_ctx_grant('tenant_invite', tenant_id)));
CREATE POLICY tenant_members_update ON tenant_members FOR UPDATE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_tenant_rank(tenant_id) >= 3 OR (user_id = ciruno_ctx_user() AND ciruno_ctx_grant('tenant_invite', tenant_id)))
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_tenant_rank(tenant_id) >= 3 OR (user_id = ciruno_ctx_user() AND ciruno_ctx_grant('tenant_invite', tenant_id)));
CREATE POLICY tenant_members_delete ON tenant_members FOR DELETE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_tenant_rank(tenant_id) >= 3 OR user_id = ciruno_ctx_user());
ALTER TABLE tenant_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_log_read ON tenant_log FOR SELECT USING (ciruno_ctx_system() OR ciruno_tenant_rank(tenant_id) >= 2 OR ciruno_ctx_team());
CREATE POLICY tenant_log_insert ON tenant_log FOR INSERT WITH CHECK (ciruno_ctx_system() OR actor_user_id = ciruno_ctx_user() OR ciruno_ctx_team());
ALTER TABLE tenant_staff_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_staff_invites_access ON tenant_staff_invites USING (ciruno_ctx_system() OR ciruno_tenant_rank(tenant_id) >= 3 OR ciruno_ctx_team() OR ciruno_ctx_grant('tenant_invite', tenant_id))
  WITH CHECK (ciruno_ctx_system() OR ciruno_tenant_rank(tenant_id) >= 3 OR ciruno_ctx_team() OR ciruno_ctx_grant('tenant_invite', tenant_id));
ALTER TABLE tenant_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_posts_read ON tenant_posts FOR SELECT USING (ciruno_ctx_system() OR status = 'published' OR ciruno_tenant_rank(tenant_id) > 0 OR ciruno_ctx_team());
CREATE POLICY tenant_posts_write ON tenant_posts FOR ALL USING (ciruno_ctx_system() OR ciruno_tenant_rank(tenant_id) > 0 OR ciruno_ctx_team())
  WITH CHECK (ciruno_ctx_system() OR ciruno_tenant_rank(tenant_id) > 0 OR ciruno_ctx_team());
-- Verknüpfungen Gemeinde ↔ Organisation: bestehende sind öffentlich; offene/beendete sehen nur die beiden Seiten
ALTER TABLE tenant_org_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_org_links_read ON tenant_org_links FOR SELECT USING (ciruno_ctx_system() OR status = 'accepted'
  OR ciruno_tenant_rank(tenant_id) > 0 OR ciruno_org_rank(provider_id) > 0 OR ciruno_ctx_team());
CREATE POLICY tenant_org_links_write ON tenant_org_links FOR ALL USING (ciruno_ctx_system() OR ciruno_tenant_rank(tenant_id) >= 2 OR ciruno_org_rank(provider_id) >= 3 OR ciruno_ctx_team())
  WITH CHECK (ciruno_ctx_system() OR ciruno_tenant_rank(tenant_id) >= 2 OR ciruno_org_rank(provider_id) >= 3 OR ciruno_ctx_team());

-- ---------- Organisationen ----------
ALTER TABLE org_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_members_read ON org_members FOR SELECT USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_org_rank(provider_id) > 0 OR ciruno_ctx_team());
CREATE POLICY org_members_insert ON org_members FOR INSERT WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_org_rank(provider_id) >= 3
  OR (user_id = ciruno_ctx_user() AND ciruno_ctx_grant('org_invite', provider_id)));
CREATE POLICY org_members_update ON org_members FOR UPDATE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_org_rank(provider_id) >= 3 OR (user_id = ciruno_ctx_user() AND ciruno_ctx_grant('org_invite', provider_id)))
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_org_rank(provider_id) >= 3 OR (user_id = ciruno_ctx_user() AND ciruno_ctx_grant('org_invite', provider_id)));
CREATE POLICY org_members_delete ON org_members FOR DELETE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_org_rank(provider_id) >= 3 OR user_id = ciruno_ctx_user());
ALTER TABLE org_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_log_read ON org_log FOR SELECT USING (ciruno_ctx_system() OR ciruno_org_rank(provider_id) >= 3 OR ciruno_ctx_team());
CREATE POLICY org_log_insert ON org_log FOR INSERT WITH CHECK (ciruno_ctx_system() OR actor_user_id = ciruno_ctx_user() OR ciruno_ctx_team());
ALTER TABLE org_staff_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_staff_invites_access ON org_staff_invites USING (ciruno_ctx_system() OR ciruno_org_rank(provider_id) >= 3 OR ciruno_ctx_team() OR ciruno_ctx_grant('org_invite', provider_id))
  WITH CHECK (ciruno_ctx_system() OR ciruno_org_rank(provider_id) >= 3 OR ciruno_ctx_team() OR ciruno_ctx_grant('org_invite', provider_id));
-- Anträge (Neuanlage, Übernahme): Antragsteller/in, Team; Übernahmeanträge sehen auch Eigentümer/innen der Organisation
ALTER TABLE org_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_applications_access ON org_applications
  USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_ctx_team() OR (provider_id IS NOT NULL AND ciruno_org_rank(provider_id) >= 4))
  WITH CHECK (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_ctx_team() OR (provider_id IS NOT NULL AND ciruno_org_rank(provider_id) >= 4));
-- Angebote: veröffentlichte sind öffentlich, Entwürfe/Archiv nur für die Organisation und das Team
ALTER TABLE org_offers ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_offers_read ON org_offers FOR SELECT USING (ciruno_ctx_system() OR status = 'published' OR ciruno_org_rank(provider_id) > 0 OR ciruno_ctx_team());
CREATE POLICY org_offers_write ON org_offers FOR ALL USING (ciruno_ctx_system() OR ciruno_org_rank(provider_id) > 0 OR ciruno_ctx_team())
  WITH CHECK (ciruno_ctx_system() OR ciruno_org_rank(provider_id) > 0 OR ciruno_ctx_team());

-- ---------- Veranstaltungen ----------
-- Öffentliche, laufende Veranstaltungen sieht jede/r; alles andere (Entwürfe, Prüfung, private Einladungen,
-- Community-Veranstaltungen) nur Beteiligte. Einladungslink: Freigabe „event:<id>“ nach Tokenprüfung.
ALTER TABLE activities ENABLE ROW LEVEL SECURITY;
CREATE POLICY activities_read ON activities FOR SELECT USING (ciruno_ctx_system()
  OR (visibility = 'public' AND status IN ('published', 'cancelled', 'completed', 'suspended'))
  OR ciruno_ctx_granted(id) OR ciruno_ctx_grant('event', id) OR ciruno_event_related(id));
CREATE POLICY activities_insert ON activities FOR INSERT WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team()
  OR created_by = ciruno_ctx_user() OR organizer_user_id = ciruno_ctx_user());
CREATE POLICY activities_update ON activities FOR UPDATE USING (ciruno_ctx_system() OR ciruno_ctx_granted(id) OR ciruno_ctx_team() OR ciruno_event_manager(id))
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_granted(id) OR ciruno_ctx_team() OR ciruno_event_manager(id));
CREATE POLICY activities_delete ON activities FOR DELETE USING (ciruno_ctx_system());

-- Buchungen (Teilnehmerdaten inkl. Rückrufnummer): eigene, Veranstalter, freigegebene Veranstaltung, System
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY bookings_access ON bookings
  USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id))
  WITH CHECK (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id));

ALTER TABLE event_staff ENABLE ROW LEVEL SECURITY;
CREATE POLICY event_staff_read ON event_staff FOR SELECT USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id));
CREATE POLICY event_staff_write ON event_staff FOR ALL USING (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id)
    OR (user_id = ciruno_ctx_user() AND ciruno_ctx_grant('event_staff_invite', activity_id)))
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id)
    OR (user_id = ciruno_ctx_user() AND ciruno_ctx_grant('event_staff_invite', activity_id)));
ALTER TABLE event_staff_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY event_staff_invites_access ON event_staff_invites USING (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id) OR ciruno_ctx_grant('event_staff_invite', activity_id))
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id) OR ciruno_ctx_grant('event_staff_invite', activity_id));
ALTER TABLE event_guests ENABLE ROW LEVEL SECURITY;
CREATE POLICY event_guests_read ON event_guests FOR SELECT USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id));
CREATE POLICY event_guests_write ON event_guests FOR ALL USING (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id) OR user_id = ciruno_ctx_user())
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id)
    OR (user_id = ciruno_ctx_user() AND ciruno_ctx_grant('event_invite', activity_id)));
ALTER TABLE event_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY event_invites_access ON event_invites USING (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id) OR ciruno_ctx_grant('event_invite', activity_id))
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id) OR ciruno_event_manager(activity_id) OR ciruno_ctx_grant('event_invite', activity_id));

-- Hilfsfunktionen: niemand außer der Eigentümerin und der App-Rolle (grantAppRole) darf sie aufrufen
REVOKE EXECUTE ON FUNCTION ciruno_ctx_team(), ciruno_community_rank(TEXT), ciruno_community_readable(TEXT), ciruno_community_has_members(TEXT), ciruno_community_invited(TEXT),
  ciruno_tenant_rank(TEXT), ciruno_org_rank(TEXT), ciruno_event_manager(TEXT), ciruno_event_related(TEXT), ciruno_chat_readable(TEXT), ciruno_chat_reported(BIGINT),
  ciruno_community_member_count(TEXT), ciruno_tenant_follower_count(TEXT), ciruno_booking_stats(TEXT[], DATE, DATE) FROM PUBLIC;
