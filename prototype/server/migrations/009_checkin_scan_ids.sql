-- Einlass bei Netzproblemen: Jeder Einlassversuch trägt eine vom Gerät erzeugte Scan-ID.
-- Kommt die Antwort des Servers nicht beim Gerät an, kann es mit derselben Scan-ID erneut senden oder nachfragen.
-- Der Server erkennt die Wiederholung und liefert das ursprüngliche Ergebnis, statt "bereits eingecheckt" zu melden
-- oder ein zweites Mal einzulassen. Eine Kopie des Tickets (anderes Gerät, neue Scan-ID) bleibt "bereits eingecheckt".
ALTER TABLE ticket_checkins ADD COLUMN client_scan_id TEXT CHECK (client_scan_id IS NULL OR client_scan_id ~ '^[A-Za-z0-9-]{16,64}$');
CREATE UNIQUE INDEX uq_ticket_checkins_scan ON ticket_checkins (scanned_by, client_scan_id) WHERE client_scan_id IS NOT NULL;
CREATE INDEX idx_ticket_checkins_scanner ON ticket_checkins (activity_id, scanned_by, created_at DESC);
