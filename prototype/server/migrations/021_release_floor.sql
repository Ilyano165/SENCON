-- Phase 22: Untergrenze für Rollbacks.
-- Seit Phase 22 schreibt CIRUNO zusätzlich Zustände ins unabhängige Löschprotokoll (Aussetzen/Wiederfreigeben von
-- Communities und Veranstaltungen, Absagen, Ticket-Stornierung und -Weitergabe). Ein älterer Programmstand würde solche
-- Änderungen nicht protokollieren – eine spätere Wiederherstellung könnte sie dann zurückdrehen.
-- Diese Migration ändert keine Daten. Ihr Zweck: Ältere Programmstände kennen sie nicht und verweigern deshalb den Start
-- („Die Datenbank enthält Migrationen, die dieser Programmstand nicht kennt“, db.js checkMigrationOrder). Ein Rollback der
-- Software unter diesen Stand ist damit technisch ausgeschlossen (docs/phase22/ROLLBACK_KONZEPT.md).
CREATE TABLE release_floor (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  min_release TEXT NOT NULL,
  reason TEXT NOT NULL,
  since TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO release_floor (id, min_release, reason) VALUES (1, 'phase22',
  'Zustandseinträge im Löschprotokoll (suspcommunity, reincommunity, suspevent, reinevent, eventcancel, ticketcancel, tickettransfer).');
CREATE TRIGGER release_floor_no_update BEFORE UPDATE ON release_floor FOR EACH ROW EXECUTE FUNCTION ciruno_forbid('Die Rollback-Untergrenze kann nicht geändert werden.');
CREATE TRIGGER release_floor_no_delete BEFORE DELETE ON release_floor FOR EACH ROW EXECUTE FUNCTION ciruno_forbid('Die Rollback-Untergrenze kann nicht gelöscht werden.');
-- Lesen darf jede Verbindung (nur Betriebsinformation), schreiben niemand über die App (Trigger oben + keine Richtlinie).
ALTER TABLE release_floor ENABLE ROW LEVEL SECURITY;
CREATE POLICY release_floor_read ON release_floor FOR SELECT USING (true);
