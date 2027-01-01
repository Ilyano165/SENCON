-- Ticketübertragung (Phase 12): Eine Person gibt ein gültiges Ticket über einen einmaligen Link an eine andere angemeldete
-- Person weiter. Erst mit der Annahme wechselt der Inhaber, und der Ticketcode wird neu erzeugt: Der alte QR-Code ist danach
-- ungültig (auch ein Bildschirmfoto davon). Die Veranstaltung entscheidet je Ticketart, ob Weitergabe erlaubt ist (Standard: nein).

-- Je Ticketart: Weitergabe erlaubt?
ALTER TABLE ticket_types ADD COLUMN transferable BOOLEAN NOT NULL DEFAULT false;

-- Codeversion: Code = HMAC(Ticket-ID[:Version]). Version 0 = bisherige Codes (unverändert gültig).
ALTER TABLE tickets ADD COLUMN code_version INT NOT NULL DEFAULT 0 CHECK (code_version >= 0);

-- Unveränderlichkeit bleibt die Regel. Einzige Ausnahme: Übertragung eines GÜLTIGEN Tickets – neuer Inhaber UND neuer Code
-- (Version +1) gemeinsam. Ein Inhaberwechsel ohne neuen Code ist ausgeschlossen (sonst hätte die frühere Person weiter Zugang).
CREATE OR REPLACE FUNCTION tickets_keep_checked_in() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'checked_in' AND NEW.status <> 'checked_in' THEN
    RAISE EXCEPTION 'Ein eingelassenes Ticket kann nicht mehr geändert werden.' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status IN ('cancelled', 'void', 'refunded') AND NEW.status IN ('valid', 'checked_in') THEN
    RAISE EXCEPTION 'Ein storniertes oder ungültiges Ticket wird nicht wieder gültig.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.activity_id <> OLD.activity_id OR NEW.order_id <> OLD.order_id THEN
    RAISE EXCEPTION 'Code, Veranstaltung und Bestellung eines Tickets sind unveränderlich.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.token_hash <> OLD.token_hash OR NEW.code_version <> OLD.code_version THEN
    IF NOT (OLD.status = 'valid' AND NEW.status = 'valid' AND NEW.code_version = OLD.code_version + 1 AND NEW.token_hash <> OLD.token_hash
            AND NEW.holder_user_id IS NOT NULL AND NEW.holder_user_id IS DISTINCT FROM OLD.holder_user_id) THEN
      RAISE EXCEPTION 'Code, Veranstaltung und Bestellung eines Tickets sind unveränderlich.' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.holder_user_id IS DISTINCT FROM OLD.holder_user_id AND NEW.holder_user_id IS NOT NULL THEN
    RAISE EXCEPTION 'Ein Ticket wechselt den Inhaber nur zusammen mit einem neuen Code.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE ticket_transfers (
  id            TEXT PRIMARY KEY,
  ticket_id     TEXT NOT NULL REFERENCES tickets(id) DEFERRABLE INITIALLY IMMEDIATE,
  activity_id   TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE,
  from_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL DEFERRABLE INITIALLY IMMEDIATE,
  to_user_id    TEXT REFERENCES users(id) ON DELETE SET NULL DEFERRABLE INITIALLY IMMEDIATE,
  token_hash    TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),  -- nur der Prüfwert des Links wird gespeichert
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'cancelled', 'expired')),
  created_at    TIMESTAMPTZ NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  decided_at    TIMESTAMPTZ,
  CHECK (expires_at > created_at),
  CHECK ((status = 'open') = (decided_at IS NULL)),
  CHECK (status <> 'accepted' OR to_user_id IS NOT NULL),
  CHECK (to_user_id IS NULL OR to_user_id IS DISTINCT FROM from_user_id)
);
-- Höchstens ein offenes Angebot je Ticket
CREATE UNIQUE INDEX uq_ticket_transfers_open ON ticket_transfers (ticket_id) WHERE status = 'open';
CREATE INDEX idx_ticket_transfers_ticket ON ticket_transfers (ticket_id, created_at);
CREATE TRIGGER ticket_transfers_no_delete BEFORE DELETE ON ticket_transfers FOR EACH ROW EXECUTE FUNCTION ciruno_forbid('Übertragungen werden nicht gelöscht.');

-- RLS wie bei den übrigen Ticketdaten: beteiligte Personen und die Veranstaltung (nach Rollenprüfung); Annahme über den Link als Systemarbeit
ALTER TABLE ticket_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY ticket_transfers_access ON ticket_transfers
  USING (ciruno_ctx_system() OR from_user_id = ciruno_ctx_user() OR to_user_id = ciruno_ctx_user() OR ciruno_ctx_granted(activity_id))
  WITH CHECK (ciruno_ctx_system() OR from_user_id = ciruno_ctx_user() OR ciruno_ctx_granted(activity_id));

-- Protokoll: neue Aktionen
ALTER TABLE ticket_log DROP CONSTRAINT ticket_log_action_check;
ALTER TABLE ticket_log ADD CONSTRAINT ticket_log_action_check CHECK (action IN ('type_created', 'type_updated', 'type_status', 'order_reserved', 'order_confirmed', 'order_released',
  'order_expired', 'ticket_cancelled', 'tickets_voided', 'staff_invited', 'staff_added', 'staff_removed', 'staff_invite_revoked',
  'transfer_offered', 'transfer_cancelled', 'transfer_accepted'));
