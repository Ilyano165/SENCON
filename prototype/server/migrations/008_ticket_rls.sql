-- Phase 12: Row-Level Security für personenbezogene Ticketdaten (zweite Verteidigungslinie).
--
-- Die Anwendung prüft Rechte weiterhin im Code. RLS fängt zusätzlich vergessene oder fehlerhafte Prüfungen ab:
-- Eine Anfrage sieht Ticketzeilen nur, wenn
--   (a) sie der angemeldeten Person gehören (ciruno.user_id), oder
--   (b) der Code die Veranstaltung ausdrücklich freigegeben hat, nachdem er die Rolle geprüft hat (ciruno.event_grants), oder
--   (c) sie ausdrücklich als Systemarbeit läuft (ciruno.system = 'on': Hausmeisterarbeiten, Absage, Zähler).
-- Alle Werte werden mit set_config(…, true) gesetzt und gelten nur bis zum Ende der Transaktion: sicher mit Connection-Pooling.
--
-- Wirksam ist RLS nur, wenn die Anwendung NICHT als Eigentümerin der Tabellen und NICHT als Superuser arbeitet
-- (Eigentümer und Superuser umgehen RLS). Dafür CIRUNO_DB_APP_ROLE (siehe docs/architektur/04_DATENBANK.md).
-- Grenzen: Wer beliebiges SQL ausführen kann, kann auch die Einstellungen setzen. RLS schützt vor Programmfehlern
-- (vergessene Prüfung, falsche ID), nicht vor SQL-Injection – die verhindern ausschließlich parametrisierte Abfragen.

CREATE FUNCTION ciruno_ctx_user() RETURNS TEXT LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('ciruno.user_id', true), '') $$;
CREATE FUNCTION ciruno_ctx_system() RETURNS BOOLEAN LANGUAGE sql STABLE AS
  $$ SELECT COALESCE(current_setting('ciruno.system', true), '') = 'on' $$;
CREATE FUNCTION ciruno_ctx_granted(p_activity TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE AS
  $$ SELECT p_activity = ANY (string_to_array(COALESCE(current_setting('ciruno.event_grants', true), ''), ',')) $$;

-- tickets: Inhaber/in, freigegebene Veranstaltung oder System
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY tickets_access ON tickets
  USING (ciruno_ctx_system() OR holder_user_id = ciruno_ctx_user() OR ciruno_ctx_granted(activity_id))
  WITH CHECK (ciruno_ctx_system() OR holder_user_id = ciruno_ctx_user() OR ciruno_ctx_granted(activity_id));

-- ticket_orders: Besteller/in, freigegebene Veranstaltung oder System
ALTER TABLE ticket_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY ticket_orders_access ON ticket_orders
  USING (ciruno_ctx_system() OR buyer_user_id = ciruno_ctx_user() OR ciruno_ctx_granted(activity_id))
  WITH CHECK (ciruno_ctx_system() OR buyer_user_id = ciruno_ctx_user() OR ciruno_ctx_granted(activity_id));

-- ticket_order_items: sichtbar, wenn die Bestellung sichtbar ist (die Unterabfrage unterliegt selbst RLS)
ALTER TABLE ticket_order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY ticket_order_items_access ON ticket_order_items
  USING (EXISTS (SELECT 1 FROM ticket_orders o WHERE o.id = order_id))
  WITH CHECK (EXISTS (SELECT 1 FROM ticket_orders o WHERE o.id = order_id));

-- ticket_checkins: nur freigegebene Veranstaltung (Einlass, Verwaltung) oder System
ALTER TABLE ticket_checkins ENABLE ROW LEVEL SECURITY;
CREATE POLICY ticket_checkins_access ON ticket_checkins
  USING (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id))
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id));

-- ticket_log: lesen nur freigegebene Veranstaltung oder System; schreiben zusätzlich die handelnde Person selbst
ALTER TABLE ticket_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY ticket_log_read ON ticket_log FOR SELECT
  USING (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id));
CREATE POLICY ticket_log_write ON ticket_log FOR INSERT
  WITH CHECK (ciruno_ctx_system() OR ciruno_ctx_granted(activity_id) OR actor_user_id = ciruno_ctx_user());

-- idempotency_keys: nur eigene Schlüssel; Aufräumen als System
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY idempotency_keys_access ON idempotency_keys
  USING (ciruno_ctx_system() OR user_id = ciruno_ctx_user())
  WITH CHECK (ciruno_ctx_system() OR user_id = ciruno_ctx_user());

-- Zählerprüfung für Betrieb und Tests: Abweichungen zwischen Zählern der Ticketarten und tatsächlichen Datensätzen.
-- Läuft als Eigentümerin (SECURITY DEFINER), gibt aber nur IDs und Zahlen zurück, keine Personendaten.
CREATE FUNCTION ciruno_ticket_counter_mismatches()
RETURNS TABLE (ticket_type_id TEXT, sold_count BIGINT, issued BIGINT, reserved_count BIGINT, reserved BIGINT, quota BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT ty.id, ty.sold_count, COALESCE(t.n, 0), ty.reserved_count, COALESCE(r.n, 0), ty.quota
  FROM ticket_types ty
  LEFT JOIN (SELECT ticket_type_id, COUNT(*) AS n FROM tickets WHERE status IN ('valid', 'checked_in') GROUP BY ticket_type_id) t ON t.ticket_type_id = ty.id
  LEFT JOIN (SELECT i.ticket_type_id, SUM(i.quantity) AS n FROM ticket_order_items i JOIN ticket_orders o ON o.id = i.order_id
             WHERE o.status = 'reserved' GROUP BY i.ticket_type_id) r ON r.ticket_type_id = ty.id
  WHERE ty.sold_count <> COALESCE(t.n, 0) OR ty.reserved_count <> COALESCE(r.n, 0)
     OR (ty.quota IS NOT NULL AND COALESCE(t.n, 0) + COALESCE(r.n, 0) > ty.quota)
$$;
