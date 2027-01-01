#!/bin/bash
# Erzeugt alle Geheimnisse der Staging-Umgebung lokal in ./secrets (einmalig). Bricht ab, wenn schon welche existieren.
# Nichts davon gehört ins Repository oder in eine Projektsicherung. SENCON_SECRET zusätzlich getrennt aufbewahren.
set -euo pipefail
cd "$(dirname "$0")"
if [ -e secrets ]; then echo "Abbruch: ./secrets existiert schon. Geheimnisse werden nie überschrieben." >&2; exit 1; fi
command -v openssl >/dev/null || { echo "openssl fehlt." >&2; exit 1; }
umask 077
mkdir secrets
rnd() { openssl rand -hex 24; }
rnd > secrets/db_admin_password
rnd > secrets/db_owner_password
rnd > secrets/db_app_password
openssl rand -base64 48 | tr -d '\n' > secrets/sencon_secret
# Phase 19: eigener Schlüssel für das Löschprotokoll (getrennt vom Serverschlüssel aufbewahren)
openssl rand -base64 48 | tr -d '\n' > secrets/deletion_log_key
# Verbindungsangaben: Host „db“ im internen Netz, TLS mit Prüfung gegen die eigene CA (verify-full)
printf 'postgresql://ciruno_app:%s@db:5432/ciruno_staging' "$(cat secrets/db_app_password)" > secrets/database_url
printf 'postgresql://ciruno_owner:%s@db:5432/ciruno_staging' "$(cat secrets/db_owner_password)" > secrets/migration_database_url
# Eigene kleine CA für die Datenbankverbindung (nur Staging-intern) und Serverzertifikat für den Hostnamen „db“
openssl req -x509 -newkey rsa:3072 -nodes -days 825 -subj "/CN=CIRUNO Staging DB CA" \
  -keyout secrets/db_ca.key -out secrets/db_ca.crt 2>/dev/null
openssl req -newkey rsa:3072 -nodes -subj "/CN=db" -keyout secrets/db_server.key -out secrets/db_server.csr 2>/dev/null
printf 'subjectAltName=DNS:db\nextendedKeyUsage=serverAuth\n' > secrets/ext.cnf
openssl x509 -req -in secrets/db_server.csr -CA secrets/db_ca.crt -CAkey secrets/db_ca.key -CAcreateserial \
  -days 825 -extfile secrets/ext.cnf -out secrets/db_server.crt 2>/dev/null
rm -f secrets/db_server.csr secrets/ext.cnf secrets/db_ca.srl
# Passwort für den Zugangsschutz (basic_auth) – Klartext nur hier, der Hash geht in staging.env
openssl rand -base64 18 | tr -d '\n' > secrets/staging_password
if command -v docker >/dev/null; then
  HASH=$(docker run --rm caddy:2 caddy hash-password --plaintext "$(cat secrets/staging_password)")
  echo "$HASH" > secrets/staging_password_hash
fi
# Lesbar für die Container-Benutzer (Docker Compose reicht Dateirechte durch); der Ordner selbst bleibt nur für root
chmod 700 secrets; chmod 644 secrets/*; chmod 600 secrets/db_ca.key secrets/staging_password
echo "Geheimnisse in ./secrets erzeugt."
echo "Staging-Zugang: Benutzer aus staging.env, Passwort in secrets/staging_password; Hash für STAGING_PASSWORD_HASH in secrets/staging_password_hash."
echo "WICHTIG: secrets/deletion_log_key getrennt aufbewahren – ohne ihn lässt sich das Löschprotokoll nicht prüfen, und die Anwendung startet nicht."
echo "WICHTIG: secrets/sencon_secret zusätzlich getrennt aufbewahren (ohne ihn sind Sitzungen und QR-Tickets nach einer Wiederherstellung ungültig)."
