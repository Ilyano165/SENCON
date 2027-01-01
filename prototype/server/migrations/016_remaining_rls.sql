-- Phase 15: Row-Level Security für die bisher offenen Tabellen.
-- Leitlinie wie Migration 012: Der Code prüft und erklärt, die Datenbank verweigert fremde Zeilen auch dann, wenn eine
-- Prüfung im Code fehlt. Kontext: ciruno_ctx_user(), ciruno_ctx_system(), ciruno_ctx_team(), ciruno_ctx_grant().
-- Spaltenrechte für private Kontodaten (Kontakt, PLZ, …) setzt grantAppRole() in server/db.js, weil der Name der
-- App-Rolle von der Installation abhängt. Ausnahmen (bewusst ohne RLS) stehen in docs/architektur/08_DATENBANKRECHTE.md.

-- ---------------------------------------------------------------- Hilfsfunktionen
-- Private Kontoangaben: nur für die Person selbst, das Team oder Systemarbeit. Gibt sonst keine Zeile zurück.
CREATE FUNCTION ciruno_account_private(p_uid TEXT)
RETURNS TABLE (contact TEXT, contact_type TEXT, plz TEXT, rules_accepted_at TIMESTAMPTZ, age_band TEXT, adult_confirmed_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.contact, u.contact_type, u.plz, u.rules_accepted_at, p.age_band, p.adult_confirmed_at
  FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
  WHERE u.id = p_uid AND (ciruno_ctx_system() OR u.id = ciruno_ctx_user() OR ciruno_ctx_team()) $$;

-- Anmeldung: Kontaktangabe → Konto. Nur in Systemarbeit (Anmeldung, Registrierung), sonst NULL – kein Orakel für Adressen.
CREATE FUNCTION ciruno_user_by_contact(p_contact TEXT) RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT id FROM users WHERE contact = p_contact AND ciruno_ctx_system() $$;

-- Gibt es eine (offene) Meldung zu einem Ziel? Nur Ja/Nein – Meldende und Inhalte bleiben verborgen.
-- Braucht z. B. die Bearbeitungssperre für gemeldete Chatnachrichten (die Verfasserin sieht fremde Meldungen nicht).
CREATE FUNCTION ciruno_report_exists(p_type TEXT, p_target TEXT, p_open_only BOOLEAN) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM reports WHERE target_type = p_type AND target_id = p_target
    AND (NOT p_open_only OR status IN ('open', 'in_review'))) $$;
CREATE FUNCTION ciruno_report_count(p_type TEXT, p_target TEXT, p_open_only BOOLEAN) RETURNS BIGINT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT count(*) FROM reports WHERE target_type = p_type AND target_id = p_target
    AND (NOT p_open_only OR status IN ('open', 'in_review')) $$;

REVOKE EXECUTE ON FUNCTION ciruno_account_private(TEXT), ciruno_user_by_contact(TEXT),
  ciruno_report_exists(TEXT, TEXT, BOOLEAN), ciruno_report_count(TEXT, TEXT, BOOLEAN) FROM PUBLIC;

-- ---------------------------------------------------------------- Anmeldung (nur Systemarbeit)
-- Codes, Registrierungs-Token, Anfragebegrenzung, lokale Zustellablage, Schlüssel-Fingerabdruck: niemand liest sie
-- außerhalb des Anmeldemoduls (server/auth.js, eine fest gelistete Systemstelle).
ALTER TABLE auth_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY auth_codes_system ON auth_codes USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());
ALTER TABLE signup_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY signup_tokens_system ON signup_tokens USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());
ALTER TABLE rate_limit_hits ENABLE ROW LEVEL SECURITY;
CREATE POLICY rate_limit_hits_system ON rate_limit_hits USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());
ALTER TABLE dev_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY dev_outbox_system ON dev_outbox USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());
ALTER TABLE server_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY server_keys_system ON server_keys USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());

-- Sitzungen: anlegen/prüfen nur im Anmeldemodul; eigene Sitzungen sieht und beendet die Person selbst (Export, Löschung)
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY sessions_read ON sessions FOR SELECT USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user());
CREATE POLICY sessions_delete ON sessions FOR DELETE USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user());
CREATE POLICY sessions_insert ON sessions FOR INSERT WITH CHECK (ciruno_ctx_system());
CREATE POLICY sessions_update ON sessions FOR UPDATE USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());

-- ---------------------------------------------------------------- Konten und Profile
-- Zeilen bleiben lesbar (Vornamen/Anzeigenamen erscheinen als Verfasser/in), die privaten SPALTEN nicht (Spaltenrechte,
-- siehe grantAppRole). Schreiben: nur die Person selbst, das Team oder Systemarbeit. Selbstregistrierung nur als Person.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_read ON users FOR SELECT USING (true);
CREATE POLICY users_insert ON users FOR INSERT WITH CHECK (ciruno_ctx_system() OR (role = 'person' AND provider_id IS NULL AND is_seed = 0));
CREATE POLICY users_update ON users FOR UPDATE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR id = ciruno_ctx_user())
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR id = ciruno_ctx_user());
CREATE POLICY users_delete ON users FOR DELETE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR id = ciruno_ctx_user());

-- Rolle, Gruppe und Kontaktangabe ändert nur das Team oder Systemarbeit – nie die Person selbst
CREATE FUNCTION users_guard_privileged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.provider_id IS DISTINCT FROM OLD.provider_id
      OR NEW.contact IS DISTINCT FROM OLD.contact OR NEW.is_seed IS DISTINCT FROM OLD.is_seed)
     AND NOT (ciruno_ctx_system() OR ciruno_ctx_team()
              -- Eigentümerin der Tabelle (Migrationen, Wartung) und Superuser unterliegen der Regel nicht; sie gilt der App-Rolle
              OR current_user = (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'public.users'::regclass)
              OR (SELECT rolsuper FROM pg_roles WHERE rolname = current_user)) THEN
    RAISE EXCEPTION 'Rolle, Gruppe und Kontaktangabe eines Kontos ändert nur das CIRUNO-Team.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER users_guard_privileged BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION users_guard_privileged();

ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_profiles_read ON user_profiles FOR SELECT USING (true);
-- Anlegen übernimmt der Trigger beim Registrieren (eine Zeile je Konto, Fremdschlüssel und Primärschlüssel verhindern Fremdes)
CREATE POLICY user_profiles_insert ON user_profiles FOR INSERT WITH CHECK (true);
CREATE POLICY user_profiles_update ON user_profiles FOR UPDATE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR user_id = ciruno_ctx_user())
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR user_id = ciruno_ctx_user());
CREATE POLICY user_profiles_delete ON user_profiles FOR DELETE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR user_id = ciruno_ctx_user());

-- ---------------------------------------------------------------- Bilder
-- Sichtbar wie der Inhalt, zu dem sie gehören (die Unterabfragen laufen selbst unter RLS): Beitrag, Community,
-- Chatkanal; Profilbilder von Organisationen/Gemeinden nur, wenn veröffentlicht oder für die eigene Verwaltung.
ALTER TABLE media ENABLE ROW LEVEL SECURITY;
CREATE POLICY media_read ON media FOR SELECT USING (
     ciruno_ctx_system() OR ciruno_ctx_team() OR created_by = ciruno_ctx_user()
  OR (owner_type = 'post' AND EXISTS (SELECT 1 FROM community_posts p WHERE p.id = media.owner_id))
  OR (owner_type = 'community' AND EXISTS (SELECT 1 FROM communities c WHERE c.id = media.owner_id))
  OR (owner_type = 'chat' AND ciruno_chat_readable(split_part(media.owner_id, '|', 1)))
  OR (owner_type = 'provider' AND (ciruno_org_rank(media.owner_id) > 0 OR EXISTS (SELECT 1 FROM providers v WHERE v.id = media.owner_id
        AND v.publication = 'published' AND v.status = 'active' AND media.id IN (v.logo_media_id, v.cover_media_id))))
  OR (owner_type = 'tenant' AND (ciruno_tenant_rank(media.owner_id) > 0 OR EXISTS (SELECT 1 FROM tenants t WHERE t.id = media.owner_id
        AND t.publication = 'published' AND t.status = 'active' AND media.id IN (t.logo_media_id, t.cover_media_id)))));
CREATE POLICY media_insert ON media FOR INSERT WITH CHECK (ciruno_ctx_system() OR created_by = ciruno_ctx_user());
-- Ändern: nur die eigene Datei einem Beitrag/einer Nachricht zuordnen (Zuordnung prüft der Code) oder Systemarbeit
CREATE POLICY media_update ON media FOR UPDATE USING (ciruno_ctx_system() OR created_by = ciruno_ctx_user())
  WITH CHECK (ciruno_ctx_system() OR created_by = ciruno_ctx_user());
-- Löschen: eigene Uploads, Systemarbeit (Aufräumen), Team, Verwaltung der Organisation/Gemeinde/Community,
-- Moderation der Community (beim Entfernen eines Beitrags)
CREATE POLICY media_delete ON media FOR DELETE USING (
     ciruno_ctx_system() OR ciruno_ctx_team() OR created_by = ciruno_ctx_user()
  OR (owner_type = 'provider' AND ciruno_org_rank(owner_id) >= 3)
  OR (owner_type = 'tenant' AND ciruno_tenant_rank(owner_id) >= 2)
  OR (owner_type = 'community' AND ciruno_community_rank(owner_id) >= 4)
  OR (owner_type = 'post' AND EXISTS (SELECT 1 FROM community_posts p WHERE p.id = media.owner_id AND ciruno_community_rank(p.community_id) >= 3)));

ALTER TABLE media_blobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY media_blobs_access ON media_blobs USING (EXISTS (SELECT 1 FROM media m WHERE m.id = media_blobs.media_id))
  WITH CHECK (EXISTS (SELECT 1 FROM media m WHERE m.id = media_blobs.media_id));

-- ---------------------------------------------------------------- Meldungen und Einsprüche
-- Team: alles. Meldende Person: ihre eigenen Meldungen. Moderation einer Community: Meldungen dieser Community.
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY reports_read ON reports FOR SELECT USING (ciruno_ctx_system() OR ciruno_ctx_team() OR reporter_id = ciruno_ctx_user()
  OR (community_id IS NOT NULL AND ciruno_community_rank(community_id) >= 3));
CREATE POLICY reports_insert ON reports FOR INSERT WITH CHECK (ciruno_ctx_system() OR reporter_id = ciruno_ctx_user());
CREATE POLICY reports_update ON reports FOR UPDATE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR (community_id IS NOT NULL AND ciruno_community_rank(community_id) >= 3))
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR (community_id IS NOT NULL AND ciruno_community_rank(community_id) >= 3));
CREATE POLICY reports_delete ON reports FOR DELETE USING (ciruno_ctx_system());

ALTER TABLE report_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_events_read ON report_events FOR SELECT USING (EXISTS (SELECT 1 FROM reports r WHERE r.id = report_events.report_id));
CREATE POLICY report_events_insert ON report_events FOR INSERT WITH CHECK (ciruno_ctx_system()
  OR (actor_user_id = ciruno_ctx_user() AND EXISTS (SELECT 1 FROM reports r WHERE r.id = report_events.report_id)));

ALTER TABLE moderation_appeals ENABLE ROW LEVEL SECURITY;
CREATE POLICY moderation_appeals_read ON moderation_appeals FOR SELECT USING (ciruno_ctx_system() OR ciruno_ctx_team() OR appellant_id = ciruno_ctx_user()
  OR (subject_type = 'community' AND ciruno_community_rank(subject_id) >= 4)
  OR (subject_type = 'activity' AND ciruno_event_manager(subject_id)));
CREATE POLICY moderation_appeals_insert ON moderation_appeals FOR INSERT WITH CHECK (ciruno_ctx_system() OR appellant_id = ciruno_ctx_user());
CREATE POLICY moderation_appeals_update ON moderation_appeals FOR UPDATE USING (ciruno_ctx_system() OR ciruno_ctx_team())
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team());

-- ---------------------------------------------------------------- Verläufe
ALTER TABLE activity_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY activity_events_read ON activity_events FOR SELECT USING (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_event_manager(activity_id));
CREATE POLICY activity_events_insert ON activity_events FOR INSERT WITH CHECK (ciruno_ctx_system() OR actor_user_id = ciruno_ctx_user());

ALTER TABLE chat_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY chat_log_read ON chat_log FOR SELECT USING (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_chat_readable(channel_id));
CREATE POLICY chat_log_insert ON chat_log FOR INSERT WITH CHECK (ciruno_ctx_system() OR actor_user_id = ciruno_ctx_user());

-- ---------------------------------------------------------------- Credits und Ereignisse für das spätere Belohnungssystem
ALTER TABLE credit_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY credit_ledger_read ON credit_ledger FOR SELECT USING (ciruno_ctx_system() OR ciruno_ctx_team() OR user_id = ciruno_ctx_user());
CREATE POLICY credit_ledger_insert ON credit_ledger FOR INSERT WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team());

ALTER TABLE engagement_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY engagement_events_read ON engagement_events FOR SELECT USING (ciruno_ctx_system() OR ciruno_ctx_team() OR user_id = ciruno_ctx_user() OR actor_id = ciruno_ctx_user()
  OR (community_id IS NOT NULL AND ciruno_community_rank(community_id) >= 3));
CREATE POLICY engagement_events_insert ON engagement_events FOR INSERT WITH CHECK (ciruno_ctx_system() OR actor_id = ciruno_ctx_user() OR user_id = ciruno_ctx_user()
  OR (community_id IS NOT NULL AND ciruno_community_rank(community_id) >= 3));
CREATE POLICY engagement_events_delete ON engagement_events FOR DELETE USING (ciruno_ctx_system() OR ciruno_ctx_team() OR user_id = ciruno_ctx_user() OR actor_id = ciruno_ctx_user()
  OR (community_id IS NOT NULL AND ciruno_community_rank(community_id) >= 3));

-- ---------------------------------------------------------------- Zahlungen (noch gesperrt, Tabellen leer)
ALTER TABLE payment_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_accounts_read ON payment_accounts FOR SELECT USING (ciruno_ctx_system() OR ciruno_ctx_team()
  OR (owner_type = 'provider' AND ciruno_org_rank(owner_id) >= 3) OR (owner_type = 'tenant' AND ciruno_tenant_rank(owner_id) >= 2));
CREATE POLICY payment_accounts_write ON payment_accounts FOR ALL USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_transactions_read ON payment_transactions FOR SELECT USING (ciruno_ctx_system() OR ciruno_ctx_team() OR buyer_user_id = ciruno_ctx_user()
  OR EXISTS (SELECT 1 FROM payment_accounts a WHERE a.id = payment_transactions.recipient_account_id));
CREATE POLICY payment_transactions_write ON payment_transactions FOR ALL USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());
ALTER TABLE payment_refunds ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_refunds_access ON payment_refunds USING (ciruno_ctx_system() OR ciruno_ctx_team()) WITH CHECK (ciruno_ctx_system());
ALTER TABLE payouts ENABLE ROW LEVEL SECURITY;
CREATE POLICY payouts_access ON payouts USING (ciruno_ctx_system() OR ciruno_ctx_team()) WITH CHECK (ciruno_ctx_system());
ALTER TABLE payment_webhook_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_webhook_events_access ON payment_webhook_events USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());

-- ---------------------------------------------------------------- Abholbestätigungen, Betriebsmessung, Verknüpfungen
ALTER TABLE pickups ENABLE ROW LEVEL SECURITY;
CREATE POLICY pickups_access ON pickups USING (ciruno_ctx_system() OR ciruno_ctx_team() OR user_id = ciruno_ctx_user() OR ciruno_event_manager(activity_id))
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR user_id = ciruno_ctx_user() OR ciruno_event_manager(activity_id));

ALTER TABLE ops_metrics ENABLE ROW LEVEL SECURITY;
CREATE POLICY ops_metrics_read ON ops_metrics FOR SELECT USING (ciruno_ctx_system() OR ciruno_ctx_team());
CREATE POLICY ops_metrics_write ON ops_metrics FOR ALL USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());

ALTER TABLE org_community_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_community_links_read ON org_community_links FOR SELECT USING (status = 'accepted' OR ciruno_ctx_system() OR ciruno_ctx_team()
  OR ciruno_org_rank(provider_id) > 0 OR ciruno_community_rank(community_id) >= 4);
CREATE POLICY org_community_links_write ON org_community_links FOR ALL USING (ciruno_ctx_system() OR ciruno_ctx_team()
  OR ciruno_org_rank(provider_id) >= 3 OR ciruno_community_rank(community_id) >= 4)
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_org_rank(provider_id) >= 3 OR ciruno_community_rank(community_id) >= 4);

-- Ansprechpersonen einer Gruppe: Namen erscheinen öffentlich bei Aktivitäten (Zeilen lesbar; die Telefonnummer gibt der
-- Code nur frei, wenn phone_released gesetzt ist). Ändern nur durch die Gruppe selbst, das Team oder Systemarbeit.
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY contacts_read ON contacts FOR SELECT USING (true);
CREATE POLICY contacts_write ON contacts FOR ALL USING (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_org_rank(provider_id) > 0)
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_team() OR ciruno_org_rank(provider_id) > 0);
