#!/bin/bash
# Phase 20: Rückfallebenen nach einer Wiederherstellung (Datenbanken ciruno_staging_vor_restore_*) anzeigen und löschen.
# Eine Rückfallebene ist eine vollständige Kopie der Datenbank vor der Wiederherstellung. Sie ist für die Anwendung gesperrt
# (REVOKE CONNECT), unterliegt aber nicht den Löschungen nach der Wiederherstellung – deshalb nach der Prüfung löschen.
# Wird sie doch wieder in Betrieb genommen, gleicht die Anwendung sie beim Start mit dem Löschprotokoll ab.
#   ./drop-fallback.sh                    Rückfallebenen mit Alter und Größe anzeigen
#   ./drop-fallback.sh --drop <name>      eine Rückfallebene löschen (nur Namen ciruno_staging_vor_restore_…)
set -Eeuo pipefail
cd "$(dirname "$0")"
PROJECT=${COMPOSE_PROJECT_NAME:-ciruno-staging}
C=(docker compose -p "$PROJECT" --env-file staging.env)
psql_admin() { "${C[@]}" exec -T db psql -v ON_ERROR_STOP=1 -U ciruno_admin -d postgres -Atc "$1"; }
if [ "${1:-}" = "--drop" ]; then
  NAME=${2:?Name der Rückfallebene fehlt}
  [[ $NAME =~ ^ciruno_staging_vor_restore_[0-9]{8}t[0-9]{6}z$ ]] || { echo "Nur Rückfallebenen (ciruno_staging_vor_restore_<zeit>) können hier gelöscht werden." >&2; exit 1; }
  [ "$(psql_admin "SELECT count(*) FROM pg_database WHERE datname = '$NAME'")" = 1 ] || { echo "Datenbank $NAME gibt es nicht." >&2; exit 1; }
  psql_admin "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$NAME'" >/dev/null
  psql_admin "DROP DATABASE $NAME"
  echo "Rückfallebene $NAME gelöscht."
else
  echo "Rückfallebenen (Name | Größe | Hinweis):"
  psql_admin "SELECT d.datname || ' | ' || pg_size_pretty(pg_database_size(d.datname)) || ' | ' || COALESCE(shobj_description(d.oid, 'pg_database'), '') FROM pg_database d WHERE d.datname LIKE 'ciruno\_staging\_vor\_restore\_%' ORDER BY 1"
fi
