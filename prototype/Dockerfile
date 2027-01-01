# CIRUNO – Produktions-Image (Phase 18)
# Ein Image für Betrieb, Staging und den Migrationsjob. Enthält keine Geheimnisse und keine Daten:
# Zugangsdaten kommen zur Laufzeit als Docker-Secrets (…_FILE) oder Umgebungsvariablen, Bilder liegen in PostgreSQL.
# Basis bewusst mit fester Hauptversion; für reproduzierbare Builds im Betrieb zusätzlich per Digest festschreiben
# (docker buildx imagetools inspect node:22-bookworm-slim → FROM node:22-bookworm-slim@sha256:…).
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000 \
    TZ=Europe/Berlin

WORKDIR /app

# Abhängigkeiten zuerst (eigene Schicht, ändert sich selten); nur Laufzeitpakete, exakt nach package-lock.json
COPY package.json package-lock.json ./
# Optional: eigene Zertifizierungsstelle eines Firmen-Proxys nur für diesen Schritt (docker build --secret id=build_ca,src=…).
# Ohne Angabe passiert nichts; die Datei landet nie im Image.
RUN --mount=type=secret,id=build_ca,required=false \
    if [ -s /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Anwendung: nur, was der Server ausliefert bzw. ausführt (keine Tests, keine Doku, keine lokalen Daten)
COPY server.js index.html ./
COPY server ./server
COPY src ./src
COPY assets ./assets
COPY scripts ./scripts

# Nicht als root: der Benutzer „node“ (UID 1000) aus dem Basis-Image; das Programm gehört root und ist nur lesbar
# Phase 19: Einhängepunkt des Löschprotokolls (Volume); gehört dem App-Benutzer, damit ein neues Volume beschreibbar ist
RUN mkdir -p /var/lib/ciruno/deletion-log /var/lib/ciruno/deletion-log-witness && chown node:node /var/lib/ciruno/deletion-log /var/lib/ciruno/deletion-log-witness && chmod 750 /var/lib/ciruno/deletion-log /var/lib/ciruno/deletion-log-witness
USER node
EXPOSE 4000

# Lebenszeichen: 200 nur, wenn die Datenbank antwortet (GET /api/health)
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

# SIGTERM (docker stop) → Server schließt Verbindungen und Datenbank sauber (server.js)
STOPSIGNAL SIGTERM
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
