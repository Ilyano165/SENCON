-- Phase 23: Community-Gründung im geschlossenen Pilot kontrolliert.
-- Gründen dürfen nur:
--   * das CIRUNO-Team,
--   * die Verwaltung (Rang admin/owner) einer Organisation, für die das Team das Gründen ausdrücklich freigegeben hat
--     (providers.communities_allowed = 1) und deren Profil geprüft, aktiv und veröffentlicht ist,
--   * die Verwaltung einer Gemeinde für deren eine offizielle Gemeinde-Community (die Gemeinde legt das Team an).
-- Die API prüft dasselbe; diese Richtlinie setzt es zusätzlich in der Datenbank durch (auch bei einem Fehler im Code).
-- Bestehende Communities bleiben unverändert: die Richtlinie gilt nur für neue Zeilen.
-- Die spätere Öffnung für alle Personen ist eine eigene Produktentscheidung (dann neue Migration, nicht diese ändern).
CREATE FUNCTION ciruno_community_create_allowed(p_operator TEXT, p_official TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT (p_operator IS NOT NULL AND ciruno_org_rank(p_operator) >= 3 AND EXISTS (
            SELECT 1 FROM providers p WHERE p.id = p_operator AND p.communities_allowed = 1 AND p.verified = 1 AND p.status = 'active' AND p.publication = 'published'))
      OR (p_official IS NOT NULL AND ciruno_tenant_rank(p_official) >= 2) $$;
REVOKE EXECUTE ON FUNCTION ciruno_community_create_allowed(TEXT, TEXT) FROM PUBLIC;

DROP POLICY communities_insert ON communities;
CREATE POLICY communities_insert ON communities FOR INSERT WITH CHECK (
  ciruno_ctx_system() OR ciruno_ctx_team()
  OR (created_by = ciruno_ctx_user() AND ciruno_community_create_allowed(operator_provider_id, official_tenant_id)));
-- Rollback-Untergrenze: Ein älterer Programmstand (Phase 22) kennt diese Migration nicht und startet nicht
-- (checkMigrationOrder). Das ist gewollt: Er würde Einlass-Scans nicht ins Löschprotokoll schreiben und das Gründen
-- von Communities nur im Code begrenzen. release_floor (Migration 021) bleibt unverändert (unveränderlich per Trigger).
