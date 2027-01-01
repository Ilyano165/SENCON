-- Begrenzung von Anfragen (Spam- und Missbrauchsschutz) für alle Serverprozesse gemeinsam.
-- Bisher lagen die Zähler im Arbeitsspeicher eines Prozesses und gingen bei jedem Neustart verloren.
CREATE TABLE rate_limit_hits (
  id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bucket TEXT NOT NULL,              -- z. B. 'chat.send'
  key    TEXT NOT NULL,              -- z. B. Nutzer-ID oder IP-Adresse
  at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rate_limit_hits ON rate_limit_hits (bucket, key, at);
CREATE INDEX idx_rate_limit_hits_at ON rate_limit_hits (at);
