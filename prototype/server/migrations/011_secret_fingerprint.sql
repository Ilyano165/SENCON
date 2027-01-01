-- Phase 13: Fingerabdruck des Serverschlüssels (SENCON_SECRET bzw. data/secret.key).
-- Der Schlüssel liegt bewusst nicht in der Datenbank. Wird eine Sicherung mit einem anderen Schlüssel gestartet, wären alle in der
-- App angezeigten Ticket-Codes falsch (am Eingang abgewiesen) und alle Sitzungen ungültig. Beim Start vergleicht die Anwendung
-- deshalb einen HMAC-Fingerabdruck des Schlüssels (nicht den Schlüssel, nicht umkehrbar) mit diesem Eintrag.
CREATE TABLE server_keys (
  name         TEXT PRIMARY KEY CHECK (name IN ('secret')),
  fingerprint  TEXT NOT NULL CHECK (length(fingerprint) = 64),
  created_at   TIMESTAMPTZ NOT NULL,
  replaced_at  TIMESTAMPTZ
);
