# 19 – Infrastruktur und Zielarchitektur (Phase 18)

Stand: 25.12.2026. Alles hier ist **aus dem Code abgeleitet und lokal mit Docker geprüft**; es ist nichts gebucht
und nichts öffentlich bereitgestellt. Anbieterauswahl: `18_PHASE18_BERICHT.md`, Abschnitt 3.

## 1. Bestandsaufnahme: Was CIRUNO zum Laufen braucht

### 1.1 Laufzeit und Abhängigkeiten

| Bestandteil | Stand im Code | Bedeutung für den Betrieb |
|---|---|---|
| Node.js | `engines: >=22.13`, geprüft mit 22.23 | ein langlebiger Prozess (`server.js`), kein Build-Schritt; das Frontend sind statische ES-Module |
| npm-Pakete (Laufzeit) | nur **`pg`** (PostgreSQL) und **`qrcode`** (Ticket-QR) | kleine Angriffsfläche; `npm ci --omit=dev` nach `package-lock.json` |
| Datenbank | **PostgreSQL 16** (Migrationen 001–018, RLS, `SECURITY DEFINER`-Funktionen, `LISTEN/NOTIFY`) | Managed oder selbst betrieben; **zwei Rollen nötig** (Abschnitt 2.3) |
| Externe Dienste | nur der **E-Mail-Anbieter** (HTTPS, Scaleway TEM oder Brevo) | sonst ruft der Server nichts im Internet auf; Kartenlinks öffnet der Browser der Person |
| Schriften, Icons, Bilder | liegen im Projekt (`assets/`) | kein CDN, keine Drittanbieter beim Seitenaufruf |

### 1.2 Umgebungsvariablen (vollständig aus dem Code)

**Pflicht im Betrieb** (`NODE_ENV=production`; der Start bricht sonst mit einer verständlichen Meldung ab):

| Variable | Zweck | Geheim |
|---|---|---|
| `NODE_ENV=production` | Betriebsmodus: strenge Prüfungen, keine Beispieldaten, keine Entwicklungszustellung | – |
| `DATABASE_URL` bzw. `DATABASE_URL_FILE` | Verbindung der **App-Rolle** | **ja** |
| `CIRUNO_DB_SSL` | `verify-full` (Voreinstellung im Betrieb) bzw. `require`; `off` nur mit `CIRUNO_DB_ALLOW_PLAINTEXT=1` | – |
| `SENCON_SECRET` bzw. `SENCON_SECRET_FILE` | Serverschlüssel für Sitzungen, Codes, Ticket-Signaturen; **mindestens 32 Zeichen** (neu Phase 18) | **ja** |
| `CIRUNO_PUBLIC_URL` | eigene Adresse, `https://…`, keine Beispieldomain | – |
| `CIRUNO_PILOT_ALLOWLIST` | `nur-einladungen` (empfohlen) oder Adressen/Domains | – |
| `CIRUNO_CONTACT_PHONE`, `…_PHONE_HOURS`, `…_EMAIL` | Kontakt des Teams in der App, nur echte Angaben | – |

**Betrieb, optional:**

| Variable | Voreinstellung | Zweck |
|---|---|---|
| `CIRUNO_DEPLOYMENT` | `production` (mit `NODE_ENV=production`) | **neu:** `staging` erzwingt Pilotbetrieb, Datenbankname mit „staging“, Empfänger-Freigabe für echte Mails; `production` lehnt Datenbanknamen mit „staging“ ab |
| `CIRUNO_MIGRATION_DATABASE_URL` (`_FILE`) | – | Verbindung der **Eigentümer-Rolle**, nur für den Migrationsjob und `team-account.js` |
| `CIRUNO_DB_APP_ROLE` | Benutzer aus `DATABASE_URL` | App-Rolle, der der Migrationsjob Rechte gibt |
| `CIRUNO_DB_POOL_MAX` | 10 | Verbindungen pro Instanz (+1 dauerhafte für `LISTEN`) |
| `CIRUNO_DB_STATEMENT_TIMEOUT_MS` | 15000 | Abbruch hängender Abfragen |
| `CIRUNO_OPERATION` / `CIRUNO_PUBLIC_LAUNCH_CONFIRMED` | `pilot` | öffentlicher Betrieb nur mit beiden Angaben |
| `CIRUNO_TRUST_PROXY` | 0 | Anzahl eigener Reverse Proxys (Caddy = 1); nur dann zählt `X-Forwarded-For` |
| `CIRUNO_MAIL_PROVIDER` | `none` im Betrieb | `scaleway` · `brevo` · `none` |
| `CIRUNO_MAIL_API_KEY` (`_FILE`) | – | Schlüssel des Mailanbieters, **geheim** |
| `CIRUNO_MAIL_FROM`, `…_FROM_NAME`, `…_PROJECT_ID`, `…_REGION`, `…_API_BASE`, `…_TIMEOUT_MS`, `…_RETRY_DELAY_MS` | – | Versandeinstellungen |
| `CIRUNO_MAIL_RECIPIENT_ALLOWLIST` | leer | **neu:** echte Mails nur an diese Adressen/Domains; in Staging mit echtem Anbieter Pflicht |
| `CIRUNO_MEDIA_STORAGE` / `CIRUNO_MEDIA_DIR` | `database` | Bilder in PostgreSQL (empfohlen) oder im Dateisystem |
| `CIRUNO_OPS_FLUSH_MS` | 60000 | Intervall der Betriebsmessung |
| `PORT`, `HOST`, `TZ` | 4173, 127.0.0.1, Europe/Berlin | im Container `PORT=4000`, `HOST=0.0.0.0` (Dockerfile) |
| `CIRUNO_REQUIRE_SECRET_MATCH`, `CIRUNO_ACCEPT_NEW_SECRET` | – | Schlüsselwechsel bewusst bestätigen (Betriebsanleitung) |

**Nur Entwicklung/Tests, im Betrieb verboten oder wirkungslos:** `SENCON_SEED`, `SENCON_DEV_DELIVERY`,
`CIRUNO_MAIL_PROVIDER=dev`, `SENCON_NOW`, `CIRUNO_DB_ALLOW_RLS_BYPASS`, `CIRUNO_DB_QUIET_RLS`,
`CIRUNO_TEST_DATABASE_URL`, `SENCON_DB` / `CIRUNO_IMPORT_TARGET_URL` (einmalige SQLite-Übernahme).

**Neu in Phase 18:** Alle vier Geheimnisse lassen sich als Datei übergeben (`…_FILE`). So stehen sie nicht in
Umgebungsvariablen, die `docker inspect`, Prozesslisten oder Absturzberichte zeigen. Beide Angaben gleichzeitig
sind ein Startfehler; eine unlesbare Datei auch, und die Fehlermeldung nennt dabei nie den Inhalt (Test).

### 1.3 Hintergrundprozesse (laufen in jeder App-Instanz)

| Aufgabe | Takt | Mehrere Instanzen |
|---|---|---|
| Aufräumen: Reservierungen ablaufen lassen, entfernte Inhalte nach 90 Tagen leeren, `rate_limit_hits` > 2 Tage, `idempotency_keys`, `ops_metrics` verdichten/löschen, verwaiste Medien | stündlich | **PostgreSQL-Advisory-Lock**: nur eine Instanz arbeitet, die anderen überspringen |
| Betriebsmessung schreiben | 60 s | jede Instanz schreibt ihre Zähler; Summen addieren sich in der Datenbank |
| Chat-Echtzeit | dauerhaft | `LISTEN/NOTIFY` über PostgreSQL: Nachricht auf Instanz A erreicht Browser auf Instanz B (Test `scale`) |
| SSE-Herzschlag | 25 s | je Verbindung, hält Proxys offen |

Es gibt **keinen geteilten Zustand im Arbeitsspeicher**: Sitzungen, Anfragebegrenzungen, Idempotenz-Schlüssel und
Einladungen liegen in PostgreSQL. Im Docker-Test bediente Caddy zwei Instanzen abwechselnd. Fiel eine aus, wurde sie
neu gestartet, oder wurde sie ausgetauscht, ging keine Anfrage verloren (Abschnitt 4).

### 1.4 Echtzeitverbindungen

Server-Sent Events (`/api/chat/stream`) sind normale, lang offene HTTP-Antworten (kein WebSocket). Anforderungen:
- Der Reverse Proxy darf **nicht puffern** (Caddy: `flush_interval -1`).
- Leerlauf-Timeouts müssen über 25 s liegen.
- **Kein Transaction-Pooler** (PgBouncer im Transaktionsmodus) für die `LISTEN`-Verbindung.
- Bei Verbindungsabbruch verbindet sich der Browser selbst wieder (Phase 17).

### 1.5 Dateien und Bilder

**Voreinstellung `CIRUNO_MEDIA_STORAGE=database`:** Bilder liegen als Bytes in PostgreSQL (Tabelle `media`).
- Folge: **Eine Datenbanksicherung enthält alle Bilder.**
- Die Container brauchen kein beschreibbares Dateisystem; im Compose-Stack ist es schreibgeschützt (`read_only`).

Der Dateisystem-Modus bleibt möglich, braucht dann aber ein eigenes Volume, eine eigene Sicherung und bei mehreren
Instanzen einen gemeinsamen Speicher. **Empfehlung für Pilot und Staging: Datenbank.** Ein Objektspeicher (S3) ist
erst bei vielen Bildern sinnvoll; die Schnittstelle `server/storage.js` ist dafür vorbereitet, ein Treiber fehlt.

### 1.6 Domain, TLS, E-Mail

- Eine Domain mit zwei Hostnamen: `app.<domain>` (Betrieb) und `staging.<domain>` (Staging), dazu eine
  Absender-Subdomain für Mails (Vorlage: `20_DEPLOYMENT_ANLEITUNG.md`, Abschnitt 7).
- TLS am Reverse Proxy (Let's Encrypt über Caddy) und zur Datenbank (`verify-full`).
- HSTS setzt CIRUNO selbst.

## 2. Zielarchitektur

### 2.1 Bild

```
                   Internet (HTTPS 443, HTTP 80 → Umleitung)
                                   │
                       ┌───────────▼────────────┐
                       │ Caddy (Reverse Proxy)  │  TLS (Let's Encrypt), Lastverteilung, Lebenszeichen-Prüfung,
                       │                        │  Staging: Passwortschutz, X-Robots-Tag
                       └─────┬────────────┬─────┘
                  Netz „intern“ (kein Internet)
                       ┌─────▼────┐  ┌────▼─────┐
                       │ CIRUNO 1 │  │ CIRUNO 2 │  Node 22, schreibgeschützt, ohne root, ohne Linux-Capabilities
                       └──┬────┬──┘  └──┬────┬──┘  App-Rolle (RLS), Geheimnisse als Dateien
                          │    └─ Netz „egress“ ─→ E-Mail-Anbieter (HTTPS)
                       ┌──▼─────────────▼──┐
                       │ PostgreSQL 16     │  TLS (verify-full), SCRAM, nur intern erreichbar
                       │ (Managed: PITR)   │  Eigentümer-Rolle nur für Migrationen und Sicherung
                       └─────────┬─────────┘
                                 │
                  Sicherung: Anbieter-PITR + tägliches pg_dump → Objektspeicher (andere Region/Anbieter)
```

### 2.2 Bausteine

| Baustein | Pilot | Später |
|---|---|---|
| Reverse Proxy | Caddy im selben Server (Docker) | Load Balancer des Hosters |
| App | 2 Instanzen auf einer VM; schon zwei Instanzen erlauben Updates ohne Ausfall | mehrere VMs hinter dem Load Balancer, gleiche Images |
| Datenbank | **Managed PostgreSQL mit PITR** (Empfehlung) – Staging darf eine selbst betriebene DB im Container nutzen | HA-Variante, Lesereplik |
| Bilder | in PostgreSQL | Objektspeicher (Treiber nachrüsten) |
| E-Mail | Scaleway TEM (Phase 16), Testmodus mit Empfänger-Freigabe | – |
| Sicherung | Anbieter-PITR + `pg_dump` täglich, getrennt gelagert | zusätzlich Replik in zweiter Region |
| Überwachung | `/api/health` von außen (Uptime-Dienst, EU), Docker-Healthchecks, Team-Dashboard „Betrieb“ | Metriken-Export, Alarmierung |
| Protokolle | stdout → `journald`/Docker-Log mit Rotation; keine Namen, Codes, Adressen (Test) | zentrale Logsammlung in der EU |
| Wiederherstellung | `restore-test.sh` monatlich, Totalausfall-Probe (Abschnitt 4) | Notfallübung mit Zeitmessung |

### 2.3 Datenbankrollen

| Rolle | Rechte | Wer nutzt sie |
|---|---|---|
| Admin des Anbieters/Containers | Superuser bzw. Anbieter-Admin | nur Einrichtung; nie CIRUNO |
| `ciruno_owner` | Eigentümer der Datenbank und Tabellen; `NOSUPERUSER NOCREATEROLE` | Migrationsjob, `team-account.js`, Sicherung |
| `ciruno_app` | `NOSUPERUSER NOBYPASSRLS`; nur gewährte Rechte; RLS wirkt | die App-Instanzen |

Geprüft: Eine App-Instanz startet nur mit `ciruno_app`, wenn alle Migrationen angewandt sind. Hätte sie eine
ausstehende Migration, bräche sie den Start ab. Deshalb läuft vor jedem Update der Migrationsjob.

## 3. Sicherheitseigenschaften des Container-Aufbaus (lokal geprüft)

- Image ohne Daten, Tests, `.env`, Schlüssel und ohne Proxy- oder CA-Spuren des Builds (`docker history` geprüft);
  Benutzer `node` (UID 1000).
- Container: Dateisystem schreibgeschützt, `cap_drop: ALL`, `no-new-privileges`, nur `/tmp` beschreibbar.
- Datenbank ohne veröffentlichten Port; TLS 1.3 mit eigener CA, `hostssl` (unverschlüsselt von außen nicht möglich).
- Geheimnisse als Docker-Secrets (Dateien unter `/run/secrets`), nicht in Umgebungsvariablen.
- Caddy-Protokoll: der `Authorization`-Kopf erscheint als `REDACTED`; ein Test-Sitzungscookie stand nicht im Log.

## 4. Ausfall und Wiederanlauf (lokal gemessen, 25.12.2026)

| Fall | Ergebnis |
|---|---|
| Eine Instanz gestoppt | 20/20 Anfragen erfolgreich (Caddy nimmt sie aus der Verteilung) |
| Prozess einer Instanz hart beendet (`kill -9` vom Host) | 20/20 erfolgreich; Docker startete die Instanz neu (`RestartCount 1`), wieder „healthy“ |
| Docker-Dienst neu gestartet (entspricht Serverneustart) | alle Container von selbst wieder da, Antwort 200 nach **10 s** |
| Update auf neues Image und Rollback, Instanz für Instanz | **160/160** Anfragen während Update und Rollback erfolgreich |
| Totalausfall: Datenbank-Volume gelöscht, frische DB, Sicherung eingespielt, Stack gestartet | Betrieb nach **13 s**, Daten vollständig (Team-Konto, 18 Migrationen, 78 Tabellen, 132 Policies) |

Nicht geprüft, weil nur auf einem echten Server möglich:
- Neustart der ganzen VM mit systemd (die Unit `ciruno-staging.service` liegt bei; der Container hier hat kein systemd);
- echtes Let's-Encrypt-Zertifikat;
- Managed-PostgreSQL-Failover und PITR beim Anbieter.
