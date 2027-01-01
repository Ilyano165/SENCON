#!/bin/bash
# Logische Vollsicherung der Staging-Datenbank (pg_dump -Fc) als Eigentümerin, über TLS mit Zertifikatsprüfung.
# Ergebnis: ./backups/ciruno-staging-<Zeit>.dump + .sha256. Rollen, Geheimnisse und staging.env sind NICHT enthalten.
set -euo pipefail
cd "$(dirname "$0")"
PROJECT=${COMPOSE_PROJECT_NAME:-ciruno-staging}
umask 077; mkdir -p backups
TS=$(date -u +%Y%m%dT%H%M%SZ); OUT="ciruno-staging-$TS.dump"
OWNER_PW=$(cat secrets/db_owner_password)
docker run --rm --network "${PROJECT}_intern" \
  -e PGPASSWORD="$OWNER_PW" -e PGSSLMODE=verify-full -e PGSSLROOTCERT=/ca.crt \
  -v "$PWD/secrets/db_ca.crt:/ca.crt:ro" -v "$PWD/backups:/out" \
  postgres:16-bookworm pg_dump -h db -U ciruno_owner -d ciruno_staging -Fc -f "/out/$OUT"
(cd backups && sha256sum "$OUT" > "$OUT.sha256")
echo "Sicherung: backups/$OUT ($(du -h "backups/$OUT" | cut -f1)), Prüfsumme in backups/$OUT.sha256"
