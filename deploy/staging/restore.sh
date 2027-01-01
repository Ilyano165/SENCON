#!/bin/bash
# Phase 19: Wiederherstellung der Staging-Datenbank aus einer Sicherung – mit Löschprotokoll.
# Ablauf (jeder Fehler bricht ab; der Zugang bleibt dann gesperrt):
#   1. Zugang sperren: Proxy (caddy) und Instanzen stoppen – niemand erreicht die Anwendung.
#   2. Sicherung (Prüfsumme) und Löschprotokoll (lückenlos, Kette, Signaturen) prüfen – BEVOR die Datenbank angefasst wird.
#   3. Laufende Datenbank umbenennen (bleibt als Rückfallebene erhalten), Sicherung in eine neue, leere Datenbank einspielen.
#   4. Migrationen und Rechte (Migrationsjob).
#   5. Löschprotokoll anwenden: alle nach dem Sicherungszeitpunkt gelöschten Konten erneut löschen; alle Sitzungen,
#      Anmeldecodes, Registrierungstoken und offenen Einladungslinks ungültig machen.
#   6. Prüfen: kein gelöschtes Konto vorhanden, alle Protokolleinträge angewandt.
#   7. Erst dann Instanzen starten (sie gleichen beim Start selbst noch einmal ab) und zuletzt den Zugang (caddy) freigeben.
# Aufruf: ./restore.sh backups/ciruno-staging-<Zeit>.dump [<mindestanzahl-einträge>]
#   Phase 20: Das Protokoll wird automatisch gegen den Zeugen geprüft (Kontrollpunkte an zweitem Speicherort): ist es
#   kürzer als der neueste Kontrollpunkt, bricht schon Schritt 2 ab. <mindestanzahl-einträge> ist eine ZUSÄTZLICHE
#   Gegenprobe aus den zentralen Logs (letzte Zeile {"event":"deletion_log_checked","entries":N,…}) – empfohlen, falls
#   der Zeuge selbst betroffen sein könnte (z. B. gleicher Datenträger wie das Protokoll).
set -Eeuo pipefail   # -E: Abbruchmeldung (trap ERR) auch bei Fehlern in Funktionen
cd "$(dirname "$0")"
DUMP=${1:?Aufruf: ./restore.sh backups/<datei>.dump [<mindestanzahl-einträge>]}
MIN_ENTRIES=${2:-0}
[[ $MIN_ENTRIES =~ ^[0-9]+$ ]] || { echo "Mindestanzahl muss eine Zahl sein." >&2; exit 1; }
PROJECT=${COMPOSE_PROJECT_NAME:-ciruno-staging}
C=(docker compose -p "$PROJECT" --env-file staging.env)
TS=$(date -u +%Y%m%dT%H%M%SZ); OLD="ciruno_staging_vor_restore_${TS,,}"
step() { echo; echo "== $*"; }
# Meldung nur einmal (set -E vererbt die Falle auch an Befehlsersetzungen $(…), die sonst je eine eigene Meldung drucken)
trap '[ "$BASH_SUBSHELL" -eq 0 ] && { echo; echo "ABBRUCH in Zeile $LINENO. Der Zugang bleibt gesperrt (caddy und Instanzen gestoppt). Rückfallebene: Datenbank $OLD (falls schon umbenannt)." >&2; }' ERR
psql_admin() { "${C[@]}" exec -T db psql -v ON_ERROR_STOP=1 -U ciruno_admin -d postgres -Atc "$1"; }
app_run() { "${C[@]}" run --rm --no-deps -T app1 "$@"; }

step "1/7 Zugang sperren"
"${C[@]}" stop caddy app1 app2

step "2/7 Sicherung und Löschprotokoll prüfen"
(cd "$(dirname "$DUMP")" && sha256sum -c "$(basename "$DUMP").sha256")
V=$(app_run node scripts/deletion-log.js verify) || { echo "$V" >&2; false; }   # prüft auch gegen den Zeugen (Abbruch, wenn verkürzt)
echo "$V"
grep -q '"witness":{"checkpoint":[0-9]' <<<"$V" || { echo "Kein Kontrollpunkt im Zeugen – ohne Zeugen kein Schutz vor einem verkürzten Protokoll." >&2; false; }
N=$(sed -n 's/.*"entries":\([0-9]*\).*/\1/p' <<<"$V")
if [ -z "$N" ] || [ "$N" -lt "$MIN_ENTRIES" ]; then
  echo "Löschprotokoll hat ${N:-?} Einträge, erwartet mindestens $MIN_ENTRIES – Ende abgeschnitten oder falsches Protokoll." >&2; false
fi

step "3/7 Sicherung einspielen (laufende Datenbank bleibt als $OLD erhalten)"
psql_admin "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ciruno_staging' AND pid <> pg_backend_pid()" >/dev/null
psql_admin "ALTER DATABASE ciruno_staging RENAME TO $OLD"
psql_admin "REVOKE ALL ON DATABASE $OLD FROM PUBLIC, ciruno_app"   # Rückfallebene: kein Zugriff mehr für die Anwendung (auch nicht über die alte ausdrückliche Freigabe)
psql_admin "COMMENT ON DATABASE $OLD IS 'Rückfallebene vor Wiederherstellung $TS – nach Prüfung mit drop-fallback.sh löschen'"
psql_admin "CREATE DATABASE ciruno_staging OWNER ciruno_owner"
psql_admin "REVOKE ALL ON DATABASE ciruno_staging FROM PUBLIC"   # wie bei der Ersteinrichtung (db-init/10-ciruno.sh)
psql_admin "GRANT CONNECT ON DATABASE ciruno_staging TO ciruno_app"
docker run --rm --network "${PROJECT}_intern" \
  -e PGPASSWORD="$(cat secrets/db_owner_password)" -e PGSSLMODE=verify-full -e PGSSLROOTCERT=/ca.crt \
  -v "$PWD/secrets/db_ca.crt:/ca.crt:ro" -v "$PWD/$DUMP:/in.dump:ro" \
  postgres:16-bookworm pg_restore -h db -U ciruno_owner -d ciruno_staging --exit-on-error --single-transaction --no-privileges --no-owner /in.dump

step "4/7 Migrationen und Rechte"
"${C[@]}" run --rm --no-deps -T migrate

step "5/7 Löschprotokoll anwenden, Zugänge ungültig machen"
app_run node scripts/deletion-log.js apply --after-restore

step "6/7 Prüfen"
app_run node scripts/deletion-log.js status

step "7/7 Instanzen starten, danach Zugang freigeben"
"${C[@]}" up -d --no-deps --wait app1 app2
"${C[@]}" up -d --no-deps caddy
trap - ERR
echo
echo "Wiederherstellung abgeschlossen. Alle Personen müssen sich neu anmelden."
echo "Rückfallebene: Datenbank $OLD (für die Anwendung gesperrt). Sie ist eine vollständige Kopie mit allen Daten bis zur"
echo "Wiederherstellung und unterliegt nicht den späteren Löschungen. Nach erfolgreicher Prüfung löschen:"
echo "  ./drop-fallback.sh            # zeigt alle Rückfallebenen; ./drop-fallback.sh --drop $OLD löscht eine"
