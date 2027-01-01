-- Einfügereihenfolge als eindeutiger Gleichstand-Brecher beim Sortieren.
-- SQLite lieferte Zeilen mit gleichem Zeitstempel in Einfügereihenfolge (implizite rowid); PostgreSQL garantiert keine Reihenfolge.
-- Jede Tabelle ohne eigene fortlaufende Nummer erhält deshalb ins_seq. Abfragen sortieren mit "created_at DESC, ins_seq DESC".
-- Beim Übernehmen aus SQLite werden die Zeilen in rowid-Reihenfolge eingefügt, ins_seq bildet also die bisherige Reihenfolge ab.
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = current_schema() AND c.relkind = 'r'
      AND c.relname NOT IN ('schema_migrations', 'org_kinds', 'media_blobs', 'idempotency_keys')
      AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attidentity <> '')
    ORDER BY c.relname
  LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN ins_seq BIGINT GENERATED ALWAYS AS IDENTITY', t);
  END LOOP;
END $$;
