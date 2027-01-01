-- Phase 14: Gemeinsame Betriebsmessung über mehrere Serverinstanzen.
-- Bisher zählte jeder Prozess nur im Arbeitsspeicher (Abruf je Prozess, weg nach Neustart). Jetzt schreibt jeder Prozess
-- regelmäßig seine ZUWÄCHSE in Zeitfenster dieser Tabelle; die Betriebsübersicht summiert über alle Instanzen.
--
-- Datenschutz: ausschließlich Zählwerte und Zeiten je Kennzahl bzw. Routen-MUSTER (z. B. "POST /api/events/:id/checkin/admit"),
-- KEINE Personen-, Konto-, Ticket- oder Veranstaltungs-IDs, keine URLs, keine IP-Adressen, keine Instanzkennung.
-- Aufbewahrung (Hausmeister): 5-Minuten-Fenster 2 volle Tage (Fehlersuche), danach zu Tagessummen verdichtet;
-- Tagessummen 400 Tage (Vergleich über ein Jahr, z. B. Veranstaltungssaison). Beides ohne Personenbezug.
CREATE TABLE ops_metrics (
  bucket      TIMESTAMPTZ NOT NULL,                       -- Beginn des Zeitfensters (UTC)
  granularity TEXT NOT NULL CHECK (granularity IN ('5m', 'day')),
  kind        TEXT NOT NULL CHECK (kind IN ('counter', 'route')),
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120 AND name !~ '[0-9a-f]{8}-[0-9a-f]{4}|@'),
  count       BIGINT NOT NULL DEFAULT 0 CHECK (count >= 0),
  errors      BIGINT NOT NULL DEFAULT 0 CHECK (errors >= 0),   -- nur Routen: Antworten mit Status >= 500
  sum_ms      DOUBLE PRECISION NOT NULL DEFAULT 0,
  max_ms      DOUBLE PRECISION NOT NULL DEFAULT 0,
  hist        BIGINT[] NOT NULL DEFAULT '{}',                -- Histogramm der Antwortzeiten (feste Eimergrenzen im Code)
  PRIMARY KEY (bucket, granularity, kind, name)
);
CREATE INDEX idx_ops_metrics_recent ON ops_metrics (granularity, bucket DESC);

-- Zuwachs eines Prozesses atomar addieren (mehrere Instanzen gleichzeitig: kein verlorenes Update)
CREATE FUNCTION ciruno_ops_add(p_bucket TIMESTAMPTZ, p_kind TEXT, p_name TEXT, p_count BIGINT, p_errors BIGINT, p_sum DOUBLE PRECISION, p_max DOUBLE PRECISION, p_hist BIGINT[])
RETURNS void LANGUAGE sql SET search_path = public, pg_temp AS $$
  INSERT INTO ops_metrics AS m (bucket, granularity, kind, name, count, errors, sum_ms, max_ms, hist)
  VALUES (p_bucket, '5m', p_kind, p_name, p_count, p_errors, p_sum, p_max, p_hist)
  ON CONFLICT (bucket, granularity, kind, name) DO UPDATE SET
    count = m.count + EXCLUDED.count, errors = m.errors + EXCLUDED.errors, sum_ms = m.sum_ms + EXCLUDED.sum_ms,
    max_ms = GREATEST(m.max_ms, EXCLUDED.max_ms),
    hist = CASE WHEN cardinality(m.hist) = 0 THEN EXCLUDED.hist WHEN cardinality(EXCLUDED.hist) = 0 THEN m.hist
                ELSE ARRAY(SELECT COALESCE(a, 0) + COALESCE(b, 0) FROM unnest(m.hist, EXCLUDED.hist) AS u(a, b)) END
$$;
