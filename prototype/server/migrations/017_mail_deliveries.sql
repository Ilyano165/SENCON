-- Phase 15: Zustellprotokoll für E-Mails (und später SMS).
-- Zweck: fehlgeschlagene Zustellungen nachvollziehen, ohne Inhalte zu speichern. Es gibt KEINEN Nachrichtentext
-- (Anmeldecodes sind Geheimnisse) und keine vollständige Adresse: nur eine gekürzte Anzeige (z. B. „g***@example.org“)
-- und einen Prüfwert (HMAC) der Adresse, über den das Team Rückfragen („Warum kam mein Code nicht an?“) zuordnen kann.
CREATE TABLE mail_deliveries (
  id BIGSERIAL PRIMARY KEY,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'sms')),
  purpose TEXT NOT NULL CHECK (purpose IN ('login_code', 'notification', 'invite', 'test')),
  provider TEXT NOT NULL,
  recipient_hint TEXT NOT NULL,
  recipient_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'rejected')),
  attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 10),
  provider_message_id TEXT,
  error_code TEXT,
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX mail_deliveries_recent ON mail_deliveries (created_at DESC);
CREATE INDEX mail_deliveries_recipient ON mail_deliveries (recipient_hash, created_at DESC);

-- Lesen: nur Team (Support) und Systemarbeit; schreiben nur Systemarbeit (Versandmodul)
ALTER TABLE mail_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY mail_deliveries_read ON mail_deliveries FOR SELECT USING (ciruno_ctx_system() OR ciruno_ctx_team());
CREATE POLICY mail_deliveries_write ON mail_deliveries FOR INSERT WITH CHECK (ciruno_ctx_system());
