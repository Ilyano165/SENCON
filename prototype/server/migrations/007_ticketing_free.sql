-- Phase 11: Ticketing für KOSTENLOSE Tickets auf Grundlage von 004.
-- Keine Zahlungen, kein Zahlungsdienstleister, keine Gebühren (P-04 bleibt offen).

-- Kostenlose Bestellung: „bestätigt“ statt „bezahlt“ (bezahlt bleibt für spätere kostenpflichtige Tickets reserviert)
ALTER TABLE ticket_orders DROP CONSTRAINT ticket_orders_status_check;
ALTER TABLE ticket_orders ADD CONSTRAINT ticket_orders_status_check CHECK (status IN ('reserved', 'awaiting_payment', 'paid', 'confirmed', 'expired',
  'cancelled', 'failed', 'refunded', 'partially_refunded'));
ALTER TABLE ticket_orders ADD CONSTRAINT ticket_orders_confirmed_free CHECK (status <> 'confirmed' OR total_cents = 0);
ALTER TABLE ticket_orders ADD COLUMN confirmed_at TIMESTAMPTZ;
ALTER TABLE ticket_orders ADD COLUMN cancelled_at TIMESTAMPTZ;

-- Ticketstatus: storniert (durch Person oder Veranstalter) zusätzlich zu ungültig (void, z. B. Absage der Veranstaltung)
ALTER TABLE tickets DROP CONSTRAINT tickets_status_check;
ALTER TABLE tickets ADD CONSTRAINT tickets_status_check CHECK (status IN ('valid', 'checked_in', 'cancelled', 'void', 'refunded'));
ALTER TABLE tickets ADD COLUMN cancelled_at TIMESTAMPTZ;
ALTER TABLE tickets ADD COLUMN cancelled_by TEXT REFERENCES users(id) ON DELETE SET NULL DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE tickets ADD COLUMN cancel_reason TEXT;
ALTER TABLE tickets ADD COLUMN checked_in_by TEXT REFERENCES users(id) ON DELETE SET NULL DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE tickets ADD CONSTRAINT tickets_cancelled_has_time CHECK ((status IN ('cancelled', 'void')) = (cancelled_at IS NOT NULL));
-- Ein eingelassenes Ticket bleibt eingelassen: es kann nicht wieder „gültig“, storniert oder ungültig werden
CREATE FUNCTION tickets_keep_checked_in() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'checked_in' AND NEW.status <> 'checked_in' THEN
    RAISE EXCEPTION 'Ein eingelassenes Ticket kann nicht mehr geändert werden.' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status IN ('cancelled', 'void', 'refunded') AND NEW.status IN ('valid', 'checked_in') THEN
    RAISE EXCEPTION 'Ein storniertes oder ungültiges Ticket wird nicht wieder gültig.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.token_hash <> OLD.token_hash OR NEW.activity_id <> OLD.activity_id OR NEW.order_id <> OLD.order_id THEN
    RAISE EXCEPTION 'Code, Veranstaltung und Bestellung eines Tickets sind unveränderlich.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tickets_keep_checked_in BEFORE UPDATE ON tickets FOR EACH ROW EXECUTE FUNCTION tickets_keep_checked_in();
CREATE TRIGGER tickets_no_delete BEFORE DELETE ON tickets FOR EACH ROW EXECUTE FUNCTION ciruno_forbid('Tickets werden nicht gelöscht, nur storniert.');

-- Zusammengehörigkeit auf Datenbankebene: Ticket, Ticketart, Bestellposten und Bestellung gehören zur selben Veranstaltung.
-- So kann kein Programmfehler ein Ticket einer fremden Veranstaltung zuordnen (Mandantentrennung).
CREATE FUNCTION tickets_same_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o_act TEXT; t_act TEXT; i_order TEXT; i_type TEXT;
BEGIN
  SELECT activity_id INTO o_act FROM ticket_orders WHERE id = NEW.order_id;
  SELECT activity_id INTO t_act FROM ticket_types WHERE id = NEW.ticket_type_id;
  SELECT order_id, ticket_type_id INTO i_order, i_type FROM ticket_order_items WHERE id = NEW.order_item_id;
  IF o_act IS DISTINCT FROM NEW.activity_id OR t_act IS DISTINCT FROM NEW.activity_id OR i_order IS DISTINCT FROM NEW.order_id OR i_type IS DISTINCT FROM NEW.ticket_type_id THEN
    RAISE EXCEPTION 'Ticket, Ticketart und Bestellung gehören nicht zur selben Veranstaltung.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tickets_same_event BEFORE INSERT ON tickets FOR EACH ROW EXECUTE FUNCTION tickets_same_event();
CREATE FUNCTION order_items_same_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT activity_id FROM ticket_orders WHERE id = NEW.order_id) IS DISTINCT FROM (SELECT activity_id FROM ticket_types WHERE id = NEW.ticket_type_id) THEN
    RAISE EXCEPTION 'Die Ticketart gehört nicht zur Veranstaltung der Bestellung.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER order_items_same_event BEFORE INSERT OR UPDATE ON ticket_order_items FOR EACH ROW EXECUTE FUNCTION order_items_same_event();
-- Ein Einlass zählt nur für die Veranstaltung des Tickets
CREATE FUNCTION checkins_same_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ticket_id IS NOT NULL AND NEW.result = 'admitted' AND (SELECT activity_id FROM tickets WHERE id = NEW.ticket_id) IS DISTINCT FROM NEW.activity_id THEN
    RAISE EXCEPTION 'Einlass nur für Tickets dieser Veranstaltung.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER checkins_same_event BEFORE INSERT ON ticket_checkins FOR EACH ROW EXECUTE FUNCTION checkins_same_event();
ALTER TABLE ticket_checkins DROP CONSTRAINT ticket_checkins_result_check;
ALTER TABLE ticket_checkins ADD CONSTRAINT ticket_checkins_result_check CHECK (result IN ('admitted', 'already_used', 'invalid', 'void', 'cancelled', 'wrong_event'));

-- Ticketarten: Kontingent ist für kostenlose Tickets Pflicht (sonst gäbe es keine Obergrenze)
CREATE INDEX idx_tickets_type ON tickets (ticket_type_id, status);
CREATE INDEX idx_ticket_orders_buyer_event ON ticket_orders (buyer_user_id, activity_id);

-- Rollen je Veranstaltung: Veranstaltungsadministration und Einlasskraft.
-- Werden nur von der vollständigen Veranstaltungsverwaltung vergeben (nie von sich selbst, nie über Community- oder Organisationsrollen).
CREATE TABLE event_staff (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE,
  role        TEXT NOT NULL CHECK (role IN ('admin', 'checkin')),
  granted_by  TEXT REFERENCES users(id) ON DELETE SET NULL DEFERRABLE INITIALLY IMMEDIATE,
  created_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  revoked_by  TEXT REFERENCES users(id) ON DELETE SET NULL DEFERRABLE INITIALLY IMMEDIATE,
  CHECK (granted_by IS NULL OR granted_by <> user_id)
);
CREATE UNIQUE INDEX uq_event_staff_active ON event_staff (activity_id, user_id) WHERE revoked_at IS NULL;
CREATE INDEX idx_event_staff_user ON event_staff (user_id) WHERE revoked_at IS NULL;

-- Einladungslinks für Einlasskräfte: nur Prüfwert gespeichert, befristet, widerrufbar, standardmäßig einmal nutzbar
CREATE TABLE event_staff_invites (
  id          TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE,
  role        TEXT NOT NULL CHECK (role IN ('admin', 'checkin')),
  label       TEXT NOT NULL DEFAULT '',
  token_hash  TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  max_uses    BIGINT NOT NULL DEFAULT 1 CHECK (max_uses BETWEEN 1 AND 50),
  uses        BIGINT NOT NULL DEFAULT 0 CHECK (uses >= 0),
  expires_at  TIMESTAMPTZ NOT NULL,
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL DEFERRABLE INITIALLY IMMEDIATE,
  created_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  CHECK (uses <= max_uses)
);
CREATE INDEX idx_event_staff_invites_activity ON event_staff_invites (activity_id);

-- Unveränderliches Ticketprotokoll (Bestellungen, Stornos, Ticketarten, Rollen). Einlässe stehen in ticket_checkins.
CREATE TABLE ticket_log (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  activity_id   TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE,
  action        TEXT NOT NULL CHECK (action IN ('type_created', 'type_updated', 'type_status', 'order_reserved', 'order_confirmed', 'order_released',
                                                'order_expired', 'ticket_cancelled', 'tickets_voided', 'staff_invited', 'staff_added', 'staff_removed', 'staff_invite_revoked')),
  ticket_id     TEXT,
  order_id      TEXT,
  actor_user_id TEXT,
  actor_role    TEXT NOT NULL CHECK (actor_role IN ('organizer', 'event_admin', 'holder', 'system')),
  reason        TEXT,
  detail        JSONB,
  created_at    TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_ticket_log_activity ON ticket_log (activity_id, id);
CREATE TRIGGER ticket_log_no_update BEFORE UPDATE ON ticket_log FOR EACH ROW EXECUTE FUNCTION ciruno_forbid('Das Ticketprotokoll ist unveränderlich.');
CREATE TRIGGER ticket_log_no_delete BEFORE DELETE ON ticket_log FOR EACH ROW EXECUTE FUNCTION ciruno_forbid('Das Ticketprotokoll ist unveränderlich.');

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('event_changed', 'event_cancelled', 'event_suspended', 'moderation', 'appeal',
  'municipal_post', 'org_link', 'staff', 'organization', 'community', 'post', 'announcement', 'chat', 'ticket'));
