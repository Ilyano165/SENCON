-- Phase 19: Abgleich mit dem unabhängigen Löschprotokoll.
-- Das maßgebliche Löschprotokoll liegt AUSSERHALB der Datenbank (server/deletion-log.js). Diese Tabelle hält nur fest,
-- welche Protokolleinträge in DIESER Datenbank schon angewandt sind (Nummer + Hash des Eintrags). Nach dem Einspielen
-- einer älteren Sicherung fehlen hier die neueren Einträge – genau die wendet der Abgleich dann erneut an.
-- Keine Kontaktdaten: nur die interne Konto-ID (pseudonym), wie im Protokoll selbst.
CREATE TABLE account_deletions (
  seq         BIGINT PRIMARY KEY CHECK (seq > 0),
  entry_hash  TEXT NOT NULL CHECK (entry_hash ~ '^[0-9a-f]{64}$'),
  account_id  TEXT NOT NULL,
  deleted_at  TIMESTAMPTZ NOT NULL,     -- Zeitpunkt der ursprünglichen Löschung (aus dem Protokoll)
  applied_at  TIMESTAMPTZ NOT NULL,     -- wann in dieser Datenbank angewandt
  source      TEXT NOT NULL CHECK (source IN ('request', 'reconcile'))  -- request: beim Löschen selbst; reconcile: beim Abgleich
);
CREATE INDEX account_deletions_account ON account_deletions (account_id);

-- Nur das System liest und schreibt (Löschung und Abgleich laufen als Systemarbeit nach der Rechteprüfung).
ALTER TABLE account_deletions ENABLE ROW LEVEL SECURITY;
CREATE POLICY account_deletions_system ON account_deletions USING (ciruno_ctx_system()) WITH CHECK (ciruno_ctx_system());
