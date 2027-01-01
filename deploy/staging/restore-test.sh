#!/bin/bash
# Wiederherstellungstest (monatlich und vor jedem größeren Update): spielt eine Sicherung in eine NEUE Prüfdatenbank ein
# und vergleicht Migrationsstand, Tabellen, Policies und Zeilenzahlen mit der laufenden Datenbank. Ändert die laufende
# Datenbank nicht. Aufruf: ./restore-test.sh backups/ciruno-staging-<Zeit>.dump
set -euo pipefail
cd "$(dirname "$0")"
DUMP=${1:?Aufruf: ./restore-test.sh backups/<datei>.dump}
PROJECT=${COMPOSE_PROJECT_NAME:-ciruno-staging}
(cd "$(dirname "$DUMP")" && sha256sum -c "$(basename "$DUMP").sha256")
CHECK=ciruno_staging_restorecheck
psql_admin() { docker compose -p "$PROJECT" exec -T db psql -v ON_ERROR_STOP=1 -U ciruno_admin -d "${2:-postgres}" -Atc "$1"; }
psql_admin "DROP DATABASE IF EXISTS $CHECK" >/dev/null
psql_admin "CREATE DATABASE $CHECK OWNER ciruno_owner" >/dev/null
T0=$(date +%s)
docker run --rm --network "${PROJECT}_intern" \
  -e PGPASSWORD="$(cat secrets/db_owner_password)" -e PGSSLMODE=verify-full -e PGSSLROOTCERT=/ca.crt \
  -v "$PWD/secrets/db_ca.crt:/ca.crt:ro" -v "$PWD/$DUMP:/in.dump:ro" \
  postgres:16-bookworm pg_restore -h db -U ciruno_owner -d "$CHECK" --exit-on-error --single-transaction --no-privileges --no-owner /in.dump
echo "Wiederhergestellt in $(( $(date +%s) - T0 )) s"
Q="SELECT (SELECT string_agg(name, ',' ORDER BY name) FROM schema_migrations) AS migrationen,
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public') AS tabellen,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') AS policies,
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relrowsecurity) AS rls_tabellen,
  (SELECT count(*) FROM users) AS konten, (SELECT count(*) FROM media) AS bilder"
A=$(psql_admin "$Q" ciruno_staging); B=$(psql_admin "$Q" "$CHECK")
echo "laufend:   $A"; echo "Sicherung: $B"
psql_admin "DROP DATABASE $CHECK" >/dev/null
if [ "${A#*|}" = "${B#*|}" ] && [ "${A%%|*}" = "${B%%|*}" ]; then echo "ERGEBNIS: Wiederherstellung vollständig (gleicher Stand wie die laufende Datenbank zum Sicherungszeitpunkt)."
else echo "HINWEIS: Abweichung – normal, wenn seit der Sicherung Daten dazugekommen sind; sonst prüfen." >&2; fi
