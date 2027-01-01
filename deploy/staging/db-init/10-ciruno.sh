#!/bin/bash
# Einmalige Einrichtung beim ersten Start einer LEEREN Datenbank (docker-entrypoint-initdb.d; läuft als Benutzer postgres).
# - TLS mit dem Serverzertifikat aus init-secrets.sh (die Instanzen prüfen es gegen die eigene CA: verify-full)
# - zwei Rollen: Eigentümerin (Migrationen, Sicherungen) und App-Rolle (Anwendung, Row-Level Security wirkt)
# - Datenbank ciruno_staging, für niemanden sonst zugänglich
set -euo pipefail
install -m 600 /run/secrets/db_server.key "$PGDATA/server.key"
install -m 644 /run/secrets/db_server.crt "$PGDATA/server.crt"
cat >> "$PGDATA/postgresql.conf" <<CONF
ssl = on
ssl_min_protocol_version = 'TLSv1.2'
password_encryption = 'scram-sha-256'
log_connections = on
log_line_prefix = '%m [%p] %q%u@%d '
CONF
# Nur verschlüsselte Verbindungen von außerhalb des Containers (hostssl), lokal (Socket) wie gehabt
sed -i 's/^host all all all scram-sha-256$/hostssl all all all scram-sha-256/' "$PGDATA/pg_hba.conf"
grep -q '^hostssl all all all scram-sha-256' "$PGDATA/pg_hba.conf" || echo 'hostssl all all all scram-sha-256' >> "$PGDATA/pg_hba.conf"
sed -i '/^host all all all/d' "$PGDATA/pg_hba.conf"

OWNER_PW=$(cat /run/secrets/db_owner_password)
APP_PW=$(cat /run/secrets/db_app_password)
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v owner_pw="$OWNER_PW" -v app_pw="$APP_PW" <<'SQL'
CREATE ROLE ciruno_owner LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB PASSWORD :'owner_pw';
CREATE ROLE ciruno_app   LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD :'app_pw';
CREATE DATABASE ciruno_staging OWNER ciruno_owner;
REVOKE ALL ON DATABASE ciruno_staging FROM PUBLIC;
GRANT CONNECT ON DATABASE ciruno_staging TO ciruno_app;
SQL
echo "CIRUNO-Staging: Rollen und Datenbank angelegt, TLS eingeschaltet."
