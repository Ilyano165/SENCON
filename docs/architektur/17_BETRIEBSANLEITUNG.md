# 17 – Betriebsanleitung: getrennte Test- und Pilotumgebung

Stand: **Phase 17** (24.12.2026). Diese Anleitung ist für Menschen, die CIRUNO auf einem **neuen Linux-Server** einrichten.

Grundlage ist eine tatsächlich durchgeführte Probe: Installation aus dem Projektstand, eingeschränkte Datenbankrollen, TLS zur Datenbank, Pilotmodus, Absturz- und Ausfalltests, Sicherung und Wiederherstellung. Die Ergebnisse stehen in `16_PHASE17_BERICHT.md`.

**Grenzen dieser Probe:**
- Sie lief auf einem lokalen Testsystem: Ubuntu 24.04, PostgreSQL 16, Node 22. Bei einem Hoster ist sie **noch nicht** gelaufen.
- Was dort anders sein kann, ist mit **[Hoster]** markiert.

Platzhalter stehen in spitzen Klammern, z. B. `<domain>`. **Echte Zugangsdaten gehören nie in diese Datei, nie ins Repository und nie in eine Sicherung des Projekts.**

---

## 1. Voraussetzungen

| Was | Mindestens | Hinweis |
|---|---|---|
| Server | 2 vCPU, 4 GB RAM, 40 GB SSD, Rechenzentrum in der EU | Empfehlung und Vergleich: `12_PILOT_HOSTING_EMAIL.md` |
| Betriebssystem | Ubuntu 24.04 LTS oder Debian 12 | mit automatischen Sicherheitsupdates (`unattended-upgrades`) |
| Node.js | 22.13 oder neuer | `package.json` → `engines` |
| PostgreSQL | 14 oder neuer (geprüft: 16) | verwaltet beim Hoster **oder** auf eigenem Server |
| Domain | eine Subdomain, z. B. `pilot.<domain>` | DNS-A/AAAA-Eintrag auf den Server |
| Reverse Proxy | Caddy 2 (automatische Let's-Encrypt-Zertifikate) | Alternative: nginx + certbot |

## 2. Domain und DNS

| Eintrag | Typ | Wert | Wofür |
|---|---|---|---|
| `pilot.<domain>` | A / AAAA | IPv4 / IPv6 des Servers | Web-App |
| `<domain>` | TXT | SPF, siehe Abschnitt 7 | E-Mail-Absender |
| `<DKIM-Name aus der Anbieter-Konsole>` | TXT | DKIM-Schlüssel des Anbieters | E-Mail-Signatur |
| `_dmarc.<domain>` | TXT | `v=DMARC1; p=none; rua=mailto:<postfach>` | Berichte über Zustellung und Missbrauch |
| `<domain>` | CAA (optional) | `0 issue "letsencrypt.org"` | nur diese Stelle darf Zertifikate ausstellen |

Die Domain muss **wirklich zum Projekt gehören**. Beispieldomains (`example.org`, `*.example`, `*.test`) lehnt CIRUNO im Betrieb beim Start ab.

## 3. Grundeinrichtung (als root)

```bash
apt-get update && apt-get -y upgrade
apt-get install -y ca-certificates curl gnupg ufw unattended-upgrades postgresql-client
# Node 22 aus der offiziellen NodeSource-Quelle oder dem Paket des Hosters; danach prüfen:
node --version            # v22.13 oder neuer
# Eigener Systembenutzer ohne Anmeldung, Programm gehört root, nur Daten gehören ciruno
useradd --system --home /srv/ciruno --shell /usr/sbin/nologin ciruno
mkdir -p /srv/ciruno /etc/ciruno && chmod 750 /etc/ciruno
# Firewall: nur SSH und HTTPS (80 nur für Zertifikat und Umleitung)
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable
```

Programmstand einspielen, z. B. als Archiv ohne `node_modules`, `data/` und `.env`. Dann:

```bash
cd /srv/ciruno/prototype
npm ci --omit=dev          # nur Laufzeitpakete (pg, qrcode)
chown -R root:root /srv/ciruno && chmod -R go-w /srv/ciruno
```

Das Programm gehört root und ist für den Dienst nur lesbar. Der Dienst schreibt keine Dateien, solange Bilder in der Datenbank liegen (`CIRUNO_MEDIA_STORAGE=database`, Pilot-Standard).

## 4. PostgreSQL: zwei Rollen

Erprobt in der Probe:

```sql
-- als Administrator der Datenbank (beim Hoster: Konsole bzw. Admin-Zugang)
CREATE ROLE ciruno_owner LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB PASSWORD '<mind. 32 zufällige Zeichen>';
CREATE ROLE ciruno_app   LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD '<anderes, mind. 32 Zeichen>';
CREATE DATABASE ciruno OWNER ciruno_owner;
\c ciruno
REVOKE ALL ON DATABASE ciruno FROM PUBLIC;
GRANT CONNECT ON DATABASE ciruno TO ciruno_app;
```

- **Eigentümerin** (`ciruno_owner`): Sie führt Migrationen und Sicherungen aus und wird nur für diese Arbeiten verwendet.
- **App-Rolle** (`ciruno_app`): Mit ihr läuft die Anwendung. Row-Level Security wirkt für sie. Sie kann keine Tabellen ändern oder löschen und kann auch keine vollständige Sicherung ziehen (siehe 8).
- Passwörter erzeugen, z. B. mit `openssl rand -hex 24`. Sie werden nur in der Umgebungsdatei gespeichert (Abschnitt 5) oder im Secret-Store des Hosters.
- **[Hoster]** Bei verwalteten Datenbanken ist die Admin-Rolle oft kein echter Superuser. Das reicht aus, denn CIRUNO braucht keinen.
- Netzwerk: Die Datenbank darf nur aus dem privaten Netz bzw. von der IP der Anwendung erreichbar sein. **TLS ist im Betrieb Pflicht**, ohne TLS startet CIRUNO nicht.

## 5. Umgebungsvariablen und Geheimnisse

Datei `/etc/ciruno/ciruno.env` mit den Rechten `root:ciruno 640`. Vorlage mit allen Variablen: `prototype/.env.example`.

```bash
NODE_ENV=production
HOST=127.0.0.1                 # nur der Reverse Proxy spricht mit CIRUNO
PORT=4000
CIRUNO_PUBLIC_URL=https://pilot.<domain>
CIRUNO_TRUST_PROXY=1           # genau ein eigener Proxy (Caddy) davor

DATABASE_URL=postgresql://ciruno_app:<passwort>@<db-host>:5432/ciruno
CIRUNO_MIGRATION_DATABASE_URL=postgresql://ciruno_owner:<passwort>@<db-host>:5432/ciruno
CIRUNO_DB_SSL=verify-full      # [Hoster] CA-Zertifikat des Hosters ggf. über NODE_EXTRA_CA_CERTS
SENCON_SECRET=<openssl rand -base64 48>

CIRUNO_OPERATION=pilot
CIRUNO_PILOT_ALLOWLIST=nur-einladungen
CIRUNO_CONTACT_PHONE=<echte Nummer>
CIRUNO_CONTACT_PHONE_HOURS=<echte Zeiten>
CIRUNO_CONTACT_EMAIL=<echtes Postfach>

CIRUNO_MAIL_PROVIDER=none      # bis zur Freigabe des echten Versands (Abschnitt 7)
```

**Der Server prüft beim Start und bricht mit einer verständlichen Meldung ab** (in der Probe alle ausgelöst):

| Fall | Meldung (gekürzt) |
|---|---|
| `CIRUNO_PILOT_ALLOWLIST` fehlt | „Im Pilotbetrieb fehlt CIRUNO_PILOT_ALLOWLIST …“ |
| `SENCON_SEED=1` | „Beispieldaten sind erfunden …“ |
| Kontaktangaben fehlen | „Im Betrieb fehlen die Kontaktangaben …“ |
| Datenbank ohne TLS | „unverschlüsselte Datenbankverbindung nicht erlaubt“ |
| `CIRUNO_OPERATION=public` ohne Bestätigung | „verlangt zusätzlich CIRUNO_PUBLIC_LAUNCH_CONFIRMED …“ |
| Entwicklungszustellung | „Lokale Entwicklungszustellung … nicht erlaubt“ |
| Beispieldomain in Adresse oder Kontakt | „Beispieldomains … nicht erlaubt“ |
| App-Rolle zu mächtig (Superuser/BYPASSRLS) | „Row-Level Security … nicht abgesichert“ |
| falscher `SENCON_SECRET` zu einer bestehenden Datenbank | „Der Serverschlüssel passt nicht zu dieser Datenbank …“ |

**`SENCON_SECRET` ist das wichtigste Geheimnis.**
- Ohne ihn sind nach einer Wiederherstellung alle Sitzungen und QR-Codes ungültig.
- Zwei Kopien an getrennten Orten aufbewahren, z. B. Passwortmanager des Teams und versiegelter Ausdruck. **Nie** in derselben Sicherung wie die Datenbank.

## 6. Erster Start

```bash
set -a; . /etc/ciruno/ciruno.env; set +a
cd /srv/ciruno/prototype
node scripts/db-migrate.js
#   → „Datenbank ciruno (PostgreSQL 16): angewandt: 001 … 018; Rechte für App-Rolle ciruno_app aktualisiert“
node scripts/team-account.js --email <echte Adresse> --vorname <Vorname>
#   Beispieladressen werden im Betrieb abgelehnt
```

**Dienst** (`/etc/systemd/system/ciruno.service`):

```ini
[Unit]
Description=CIRUNO
After=network-online.target
Wants=network-online.target

[Service]
User=ciruno
Group=ciruno
WorkingDirectory=/srv/ciruno/prototype
EnvironmentFile=/etc/ciruno/ciruno.env
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server.js
Restart=always
RestartSec=2
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload && systemctl enable --now ciruno
journalctl -u ciruno -f      # „CIRUNO läuft …“, Datenbank-Adresse ohne Passwort
```

**Caddy** (`/etc/caddy/Caddyfile`):

```
pilot.<domain> {
    encode gzip
    reverse_proxy 127.0.0.1:4000
}
```

- Caddy holt das Zertifikat selbst und leitet HTTP auf HTTPS um.
- Caddy hängt die Client-Adresse an `X-Forwarded-For` an. Deshalb `CIRUNO_TRUST_PROXY=1`: CIRUNO wertet **nur** diesen letzten Eintrag aus, frühere Einträge kann jeder Client fälschen.
- Die Sicherheits-Kopfzeilen setzt CIRUNO selbst (CSP, `X-Frame-Options`, HSTS …). In Caddy keine eigenen CSP-Regeln hinzufügen, sonst gelten zwei widersprüchliche Regeln.

**Kontrolle nach dem Start:**

```bash
curl -sI https://pilot.<domain>/ | grep -iE "content-security|strict-transport|x-frame"
curl -s https://pilot.<domain>/robots.txt            # Disallow: /
curl -s https://pilot.<domain>/api/health            # {"ok":true}
curl -s https://pilot.<domain>/api/meta              # "operation":"pilot", "devDelivery":false
curl -s -o /dev/null -w "%{http_code}\n" "https://pilot.<domain>/api/dev/outbox?to=x"   # 404
```

## 7. E-Mail-Versand (vorbereitet, **nicht aktiviert**)

Gewählter Anbieter laut Empfehlung: **Scaleway Transactional Email** (Vergleich in `12_PILOT_HOSTING_EMAIL.md`). Den Versand schaltet erst die Projektleitung frei.

### 7.1 Einrichtung beim Anbieter
1. Projekt bei Scaleway anlegen; **AV-Vertrag** prüfen und abschließen (Projektleitung).
2. Absenderdomain hinzufügen. Die Konsole zeigt **SPF**, **DKIM-Name** und **DKIM-Wert**. Diese genau so übernehmen; Laut Scaleway-Dokumentation lautet der SPF-Zusatz `include:_spf.tem.scaleway.com`.
3. Ein bestehender SPF-Eintrag wird **ergänzt**, nicht verdoppelt. Zwei `v=spf1`-Einträge sind ein Fehler.
4. DMARC zuerst mit `p=none` und Berichtsadresse; nach 2–4 Wochen ohne Fehler auf `p=quarantine` erhöhen.
5. API-Schlüssel mit **nur** dem Recht „Transactional Email senden“ anlegen und nur in `/etc/ciruno/ciruno.env` eintragen.

### 7.2 Prüfung vor dem ersten Versand
```bash
npm run mail:check -- --dns <domain> --dkim-name <DKIM-Name aus der Konsole>
#   OK / FEHLT je SPF, DKIM, DMARC. Erst weiter, wenn alles OK ist und die Konsole die Domain als bestätigt zeigt.
```

### 7.3 Testplan für den ersten echten Versand
**Voraussetzung:** schriftliche Freigabe der Projektleitung und ein Postfach des Teams als einziger Empfänger.

| # | Schritt | Erwartung |
|---|---|---|
| M1 | In der Umgebungsdatei `CIRUNO_MAIL_PROVIDER=scaleway`, `CIRUNO_MAIL_API_KEY`, `CIRUNO_MAIL_FROM=noreply@<domain>`, `CIRUNO_MAIL_PROJECT_ID` setzen; **Dienst noch nicht neu starten** | – |
| M2 | `npm run mail:check -- --testversand --an <Team-Postfach> --freigabe-erteilt` | „Vom Anbieter angenommen“; eine Zeile in `mail_deliveries` mit `purpose = 'test'`, Adresse gekürzt |
| M3 | Postfach prüfen: angekommen? Im Spam? Kopfzeilen: `spf=pass`, `dkim=pass`, `dmarc=pass` | alle „pass“, Absender „CIRUNO“ |
| M4 | Dasselbe mit einem zweiten Postfach eines anderen großen Anbieters (Team-intern) | angekommen, nicht im Spam |
| M5 | Dienst neu starten, über die App einen Code anfordern (Team-Konto) | Code kommt in unter 1 min; Anmeldung klappt |
| M6 | Pilot-Einladung an eine zweite Team-Adresse | Einladungs-Mail mit Link auf `https://pilot.<domain>/#/login` |
| M7 | Absichtlich falschen API-Schlüssel setzen, Code anfordern | App meldet „konnte gerade nicht verschickt werden“; `mail_deliveries.status = 'rejected'`, `error_code = 'http_401'` oder `http_403`; **kein** Schlüssel im Log |
| M8 | Richtigen Schlüssel wiederherstellen | M5 klappt wieder |

Erst nach M1–M8 gehen Mails an Testpersonen, die nicht zum Team gehören.

### 7.4 Verhalten im Betrieb
- **Wiederholung:** höchstens 2 Versuche bei Zeitüberschreitung, Netzfehler, 429 oder 5xx. Andere 4xx-Antworten werden nicht wiederholt.
- **Seit Phase 17 wird erst gespeichert, dann verschickt.** Code und Einladung werden zuerst gespeichert, danach kommt der Versand. Vorher konnten bei gleichzeitigen Anforderungen Mails mit Codes rausgehen, die nie gespeichert wurden.
- **Protokoll (`mail_deliveries`):** gekürzte Adresse (`a***@…`), HMAC-Prüfwert, Status, Fehlerart, Dauer. **Kein Inhalt, kein Code.**
- **Zustellbestätigung:** Bounce- und Beschwerde-Meldungen des Anbieters (Webhooks) sind **noch nicht** angebunden. Harte Bounces sieht das Team vorerst nur in der Anbieter-Konsole.

## 8. Sicherung und Wiederherstellung (erprobt)

### 8.1 Sicherung
```bash
# als Eigentümerin (die App-Rolle bricht mit „would be affected by row-level security“ ab – gewollt)
umask 077
pg_dump "$CIRUNO_MIGRATION_DATABASE_URL?sslmode=require" -Fc -f /var/backups/ciruno/ciruno-$(date +%F-%H%M).dump
sha256sum /var/backups/ciruno/ciruno-*.dump > /var/backups/ciruno/SHA256SUMS
```
- **[Hoster]** Zusätzlich zur Sicherung die Snapshots und die Point-in-Time-Recovery des Hosters einschalten (Ziel: höchstens 5 min Datenverlust).
- Sicherungen verschlüsselt an einem zweiten Standort aufbewahren, 30 Tage.

### 8.2 Was die Sicherung enthält und was nicht

| In der Datenbanksicherung | **Nicht** enthalten – gesondert sichern bzw. festhalten |
|---|---|
| alle 78 Tabellen mit Inhalt: Konten, Profile, Gemeinden, Organisationen, Communities, Beiträge, Kommentare, Chats, Veranstaltungen, Tickets, Einlassprotokoll, Einladungen, Meldungen, Benachrichtigungen | **`SENCON_SECRET`**: ohne ihn keine gültigen Sitzungen und QR-Codes. *(P19)* **Löschprotokoll** und `CIRUNO_DELETION_LOG_KEY` – eigener Speicher, eigene Sicherung |
| **Bilder** (im Pilot-Standard `CIRUNO_MEDIA_STORAGE=database`) | **Rollen** `ciruno_owner` und `ciruno_app` mit Passwörtern (`pg_dump` sichert keine Rollen) |
| Migrationsstand mit Prüfsummen, Funktionen, Trigger, Indizes, 132 RLS-Policies | Umgebungsdatei `/etc/ciruno/ciruno.env` |
| Sitzungen, Begrenzungszähler, Zustellprotokoll, Betriebsmesswerte | Bilder im Modus `filesystem`: Verzeichnis `CIRUNO_MEDIA_DIR` (im Pilot nicht verwendet; Wiederherstellung **nicht** erprobt) |
| | Server-Logs (journald) und Caddy-Konfiguration |
| | E-Mails, die beim Anbieter liegen |

### 8.3 Wiederherstellung (Ablauf aus der Probe)
1. Neue, leere Datenbank anlegen. Beide Rollen existieren, sonst zuerst Abschnitt 4.
2. `pg_restore --exit-on-error --single-transaction --no-privileges -d "postgresql://ciruno_owner:…@<host>/<neue-db>?sslmode=require" <datei>.dump`. Das läuft ganz oder gar nicht; ein halber Stand bleibt nicht zurück.
3. `node scripts/db-migrate.js` mit den Verbindungsangaben der neuen Datenbank. Das vergibt die Rechte der App-Rolle; ohne diesen Schritt meldet sie „permission denied“.
4. Start mit **demselben** `SENCON_SECRET`. Mit einem anderen verweigert der Server im Betrieb den Start.
5. Stichprobe: Anmeldung, „Meine Tickets“, ein Bild, Team-Bereich. Sitzungen und Einlass-Status sind erhalten.
6. **Datenschutz (Phase 19, umgesetzt):** Konten und eigene Inhalte, die **nach** dem Sicherungszeitpunkt gelöscht
   wurden, stehen im Löschprotokoll außerhalb der Datenbank.
   - **Vor** Schritt 4 ausführen: `node scripts/deletion-log.js apply --after-restore`. Es wendet die späteren
     Löschungen an und macht alle Sitzungen, Codes und offenen Einladungslinks ungültig.
   - Danach `node scripts/deletion-log.js status`; erwartet wird `"ok":true`.
   - Ohne diesen Schritt gleicht die Anwendung beim Start trotzdem ab, aber alte Sitzungen bleiben gültig.
   - Fehlt das Protokoll oder ist es beschädigt, startet die Anwendung nicht. Das ist gewollt.
   - Ablauf mit Sperre des Zugangs: `deploy/staging/restore.sh` bzw. `20_DEPLOYMENT_ANLEITUNG.md` Abschnitt 6.
   - *(P20)* `restore.sh` prüft das Protokoll gegen den Zeugen (kein manueller Eintragsstand mehr nötig), macht auch
     offene Ticket-Weitergaben ungültig und sperrt die Rückfallebene. Danach `drop-fallback.sh` zum Löschen.

Messwerte der Probe: 459 KB Sicherung, Wiederherstellung 0,6 s. Inhalt und Schema waren identisch; einzige Abweichung war die Klammerung eines CHECK-Ausdrucks, der inhaltlich gleich ist.

## 9. Neustart, Ausfall, Aktualisierung

| Fall | Verhalten (in der Probe gemessen) | Maßnahme |
|---|---|---|
| Prozess stürzt ab (`kill -9`) | systemd startet neu; nach 0,4 s wieder erreichbar; Sitzungen gelten weiter | keine |
| PostgreSQL startet neu | Anfragen laufen nach dem Neustart normal weiter | keine |
| PostgreSQL 6 s nicht erreichbar | API antwortet 503 „gerade nicht erreichbar“; Einlass lässt niemanden ein; danach selbstständig wieder 200 | Hoster prüfen, wenn > 1 min |
| Echtzeit-Verbindung bei Datenbankausfall | Wiederverbindung mit wachsender Wartezeit (bis 30 s), ein Logeintrag pro Minute. *(P17: vorher verdoppelten sich die Versuche)* | keine |
| Server-Neustart (Kernel-Update) | Dienst startet automatisch (`enable`) | nach dem Neustart `curl …/api/health` |

**Aktualisierung:**
1. Sicherung (8.1).
2. Neuen Programmstand in ein **neues** Verzeichnis legen und dort `npm ci --omit=dev` ausführen.
3. Migrationen zuerst auf einer **Kopie** der Datenbank testen.
4. Dienst stoppen, Verzeichnis umschalten, `db-migrate.js` ausführen, Dienst starten.
5. Rückweg: altes Verzeichnis und Wiederherstellung der Sicherung. Migrationen werden nie rückwärts ausgeführt.

## 10. Überwachung (Mindestumfang)

- Externe Prüfung von `GET https://pilot.<domain>/api/health` jede Minute, Alarm nach 2 Fehlschlägen.
- `GET /api/team/ops?hours=24` (Team-Konto) zeigt Fehlerquoten, Antwortzeiten, Datenbankstatus und RLS-Status aller Instanzen.
- Logs (journald) enthalten JSON-Zeilen mit Art, Route und Fehlercode. Sie enthalten **keine** Codes, Token, Passwörter oder vollständige Adressen.
- Alarmregeln: siehe `06_PILOT_CHECKLISTE.md` Abschnitt E.
