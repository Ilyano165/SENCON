# 20 – Deployment-Anleitung (Docker, Staging, Updates, E-Mail/DNS)

Stand: 25.12.2026, ergänzt 28.12.2026 (Phase 20: Zeuge, Schutzprüfung, Sperre im Betrieb, Rückfallebenen). Jeder Befehl dieser Anleitung wurde lokal mit Docker 29 / Compose 5 ausgeführt, außer den
ausdrücklich als **„nur auf dem Server“** markierten (systemd, echte Domain, Let's Encrypt, echter Mailversand).
Ergänzt `17_BETRIEBSANLEITUNG.md` (Installation ohne Docker bleibt dort gültig).

## 0. Dateien

| Datei | Zweck |
|---|---|
| `prototype/Dockerfile`, `prototype/.dockerignore` | Produktions-Image: Node 22 slim, nur Laufzeitpakete, ohne root, Healthcheck |
| `deploy/staging/compose.yaml` | Staging-Stack: `db` → `migrate` (einmalig) → `app1`, `app2` → `caddy` |
| `deploy/staging/compose.mail.yaml` | **nur nach Freigabe**: Mail-API-Schlüssel als Secret ergänzen |
| `deploy/staging/Caddyfile` | TLS, Passwortschutz, Lastverteilung mit Lebenszeichen-Prüfung, `noindex` |
| `deploy/staging/db-init/10-ciruno.sh` | erste Einrichtung der Datenbank: TLS, `hostssl`, Rollen `ciruno_owner`/`ciruno_app`, DB `ciruno_staging` |
| `deploy/staging/init-secrets.sh` | erzeugt alle Geheimnisse **lokal auf dem Server** in `./secrets` (bricht ab, wenn schon vorhanden) |
| `deploy/staging/staging.env.example` | nicht geheime Einstellungen (Vorlage, **nur Platzhalter**) |
| `deploy/staging/backup.sh`, `restore-test.sh` | Sicherung (`pg_dump -Fc` + SHA-256) und Wiederherstellungstest in eine Prüfdatenbank |
| `deploy/staging/ciruno-staging.service` | systemd-Unit für den Start nach Serverneustart |
| `deploy/staging/.gitignore` | `secrets/`, `staging.env`, `backups/` kommen nie ins Repository |

## 1. Voraussetzungen auf dem Server (nur auf dem Server)

- Linux, z. B. Debian 12 oder Ubuntu 24.04; 2 vCPU, 4 GB RAM, 40 GB SSD reichen für Staging und den Pilot.
- Docker Engine mit Compose-Plugin aus den offiziellen Docker-Paketquellen.
- Firewall: nur 22 (SSH, besser nur von festen Adressen), 80 und 443 eingehend.
- SSH nur mit Schlüssel, ohne Passwort-Login; automatische Sicherheitsupdates (`unattended-upgrades`).
- DNS: `staging.<domain>` zeigt auf die Server-IP (A/AAAA).

## 2. Image bauen

```bash
cd /opt/ciruno/prototype
docker build -t ciruno:$(git rev-parse --short HEAD) -t ciruno:staging .
```

- **Tag = Git-Stand.** So ist jede laufende Version eindeutig zuzuordnen und ein Rollback ist nur ein Tag-Wechsel.
- Hinter einem Firmen-Proxy mit eigener Zertifizierungsstelle:
  `docker build --network host --build-arg HTTPS_PROXY=… --secret id=build_ca,src=/pfad/ca.crt …`.
  Die CA gilt nur für `npm ci` und landet nicht im Image (geprüft mit `docker history`).
- Für reproduzierbare Builds zusätzlich das Basis-Image per Digest festschreiben (Kommentar im Dockerfile).
- Ergebnis lokal: 344 MB, Benutzer `node`, ohne `data/`, `test/`, `.env`.

## 3. Staging einrichten (einmalig)

```bash
cd /opt/ciruno/deploy/staging
./init-secrets.sh                     # Zufallspasswörter, SENCON_SECRET (48 Byte), DB-CA + Serverzertifikat, Zugangspasswort
cp staging.env.example staging.env    # Platzhalter durch echte Werte ersetzen (Domain, Kontakt des Teams)
#   STAGING_PASSWORD_HASH='<Inhalt von secrets/staging_password_hash>'   (in einfachen Anführungszeichen, enthält $)
#   CADDY_TLS=<E-Mail für Let's Encrypt>   (für die echte Domain; „internal“ nur für Tests ohne Domain)
chmod 600 staging.env
docker compose --env-file staging.env up -d --wait
docker compose --env-file staging.env ps          # db, app1, app2 „healthy“; migrate „exited (0)“
```

Erstes Team-Konto (Eigentümer-Verbindung über den Migrationscontainer):

```bash
docker compose --env-file staging.env run --rm --no-deps migrate \
  node scripts/team-account.js --email <team-adresse> --vorname <Vorname>
```

Beispieldomains (`example.org` usw.) werden im Betrieb abgelehnt (geprüft). Danach lädt das Team Testpersonen über
„Team → Pilot-Zugänge“ ein. In Staging gilt dabei die Empfänger-Freigabe (Abschnitt 7.4).

**Staging ist getrennt, weil:**
- es eigene Geheimnisse hat (eigener `SENCON_SECRET`, eigene Passwörter);
- es eine eigene Datenbank `ciruno_staging` hat. Die App startet in Staging nur, wenn der Datenbankname „staging“
  enthält; der Betrieb lehnt umgekehrt Staging-Datenbanken ab;
- Beispieldaten im Betriebsmodus verboten sind (`SENCON_SEED=1` bricht ab). Testdaten legt das Team über die
  Oberfläche an;
- der Pilotbetrieb erzwungen ist (`CIRUNO_DEPLOYMENT=staging` mit `CIRUNO_OPERATION=public` ist ein Startfehler);
- Suchmaschinen dreifach ausgeschlossen sind: `robots.txt Disallow: /`, `X-Robots-Tag` von CIRUNO und Caddy, und
  der Passwortschutz der ganzen Seite (401 ohne Zugang, geprüft);
- Zahlungen nicht existieren: Es gibt keinen Zahlungsanbieter im Code; P-04 ist offen;
- die Oberfläche die Leiste **„Staging · Pilot“** zeigt (Screenshots `screenshots-phase18/`).

## 4. Migrationen und Rollen

- Der Dienst `migrate` läuft bei jedem `up` **vor** den Instanzen, als `ciruno_owner`. Er wendet ausstehende
  Migrationen an und gibt `ciruno_app` die Rechte. Danach beendet er sich (Exit 0).
- Die Instanzen kennen nur `ciruno_app` (`NOBYPASSRLS`); RLS wirkt.
- Mit **Managed PostgreSQL** entfällt der Dienst `db`. Dann:
  1. Beim Anbieter zwei Benutzer anlegen (Eigentümer, App) und die Datenbank `ciruno_…` dem Eigentümer geben.
  2. Für die App-Rolle muss das **ohne Superuser** gehen (Pflichtkriterium, Bericht Abschnitt 3).
  3. `secrets/database_url` und `secrets/migration_database_url` auf den Anbieter-Host setzen.
  4. `db_ca.crt` durch das CA-Zertifikat des Anbieters ersetzen.
  5. Im `compose.yaml` die Abhängigkeit `migrate → db` entfernen.

## 5. Neustart, Updates, Rollback

**Nach einem Serverneustart:**
- Alle Dienste haben `restart: unless-stopped`; Docker startet sie selbst wieder (geprüft: 200 nach 10 s).
- Zusätzlich die systemd-Unit (nur auf dem Server):
  ```bash
  cp ciruno-staging.service /etc/systemd/system/   # WorkingDirectory anpassen
  systemctl daemon-reload && systemctl enable --now docker ciruno-staging
  ```

**Update ohne Ausfall** (geprüft: 160/160 Anfragen erfolgreich):

```bash
./backup.sh                                                   # 1. immer zuerst sichern
docker build -t ciruno:<neu> ../../prototype                  # 2. neues Image
sed -i 's/^CIRUNO_IMAGE_TAG=.*/CIRUNO_IMAGE_TAG=<neu>/' staging.env
docker compose --env-file staging.env run --rm --no-deps migrate   # 3. Migrationen
for s in app1 app2; do                                        # 4. Instanz für Instanz
  docker compose --env-file staging.env up -d --no-build --no-deps --wait $s
done
```

**Rollback (seit Phase 22, verbindlich: `docs/phase22/ROLLBACK_KONZEPT.md`):** Ein Software-Rollback unter den Stand
der Datenbank ist **nicht möglich und gewollt ausgeschlossen**. Jeder Programmstand verweigert den Start, wenn die
Datenbank eine Migration enthält, die er nicht kennt (`checkMigrationOrder`). Migration 021 setzt dafür die
Untergrenze `phase22`. Ein älteres Image startet deshalb nicht mehr, sobald der Migrationsjob des neuen Images lief.
Das wurde in Phase 22 mit dem Phase-21-Stand geprüft (`npm run test:rollback`).
- **Fehler nach einem Update:** vorwärts beheben (neues Image mit Korrektur, Schritte 2–4).
- **Nur wenn Daten zurück müssen:** Sicherung aus Schritt 1 mit `restore.sh` und dem **aktuellen** Image einspielen
  (Abschnitt 6). Das Löschprotokoll stellt dabei alle Löschungen, Entfernungen, Aussetzungen, Absagen,
  Ticket-Stornierungen und -Weitergaben, Sperren und Team-Maßnahmen wieder her.
- Ein Image-Tag zurückzusetzen ist nur **vor** dem Migrationsjob des neuen Images zulässig (z. B. wenn der Build
  scheitert).

> **Achtung (Phase 21):** Ab Phase 21 schreibt die Anwendung auch Moderationsentfernungen ins Löschprotokoll
> (Eintragsarten `modpost`, `moddecline`, `modcomment`, `modchat`, `modimage`) und erweitert die Prüfregel für
> abgelehnte Beiträge (Migration 020). Ein Rollback auf eine ältere Version ist danach **nicht** möglich: Sie lehnt das
> Protokoll als „ungültiger Eintrag“ ab und startet nicht. Das ist gewollt (sie würde die Entfernungen nach einer
> Wiederherstellung nicht anwenden). Fehler nach dem Update deshalb vorwärts beheben.
- *(Korrigiert in Phase 22)* Früher stand hier, ein älteres Image laufe mit dem neueren Schema. Das war falsch: Es
  verweigert den Start (unbekannte Migration). Gewollt, siehe oben.

## 6. Sicherung und Wiederherstellung

```bash
./backup.sh                                   # backups/ciruno-staging-<UTC>.dump + .sha256 (pg_dump -Fc, als Eigentümerin, TLS verify-full)
./restore-test.sh backups/<datei>.dump        # spielt in eine NEUE Prüfdatenbank ein, vergleicht, löscht sie wieder
./restore.sh backups/<datei>.dump [<N>]       # (P19/P20) echte Wiederherstellung mit Löschprotokoll – Ablauf unten
./drop-fallback.sh [--drop <name>]            # (P20) Rückfallebenen anzeigen bzw. nach der Prüfung löschen
```

**Wiederherstellung mit Löschprotokoll (Phase 19, `restore.sh`).** Jeder Schritt bricht bei einem Fehler ab; der
Zugang bleibt dann gesperrt.
1. `caddy`, `app1` und `app2` stoppen, damit niemand die Anwendung erreicht.
2. Prüfsumme der Sicherung kontrollieren; `deletion-log.js verify` prüft das Protokoll (Lücken, Kette, Signaturen)
   **und gegen den Zeugen** *(P20)*: Ist das Protokoll kürzer als der neueste signierte Kontrollpunkt im Zeugen,
   hat es einen anderen Hash an dieser Stelle oder fehlt der Kontrollpunkt ganz, bricht das Skript ab.
   - `<N>` ist seit Phase 20 **optional**: eine zusätzliche Gegenprobe aus den zentralen Logs (letzte Zeile
     `{"event":"deletion_log_checked","entries":N,…}`). Empfohlen, wenn der Zeuge selbst betroffen sein könnte.
   - In der Probe hat ein verkürztes Protokoll ohne diese Prüfung ein gelöschtes Konto zurückgebracht.
3. Laufende Datenbank umbenennen (`ciruno_staging_vor_restore_<zeit>`, Rückfallebene). *(P20)* Die Rückfallebene
   wird für die Anwendung gesperrt (`REVOKE ALL … FROM PUBLIC, ciruno_app`) und mit einem Hinweis versehen. Neue
   Datenbank anlegen, mit denselben Rechten wie bei der Ersteinrichtung (`REVOKE ALL FROM PUBLIC`,
   `GRANT CONNECT` nur für `ciruno_app` – fehlte in Phase 19), `pg_restore --single-transaction`.
4. Migrationsjob (Rechte der App-Rolle).
5. `deletion-log.js apply --after-restore`:
   - spätere Löschungen erneut anwenden;
   - alle Sitzungen, Codes, Registrierungstoken, offenen Einladungslinks und *(P20)* offenen Ticket-Weitergaben
     ungültig machen.
6. `deletion-log.js status`: kein gelöschtes Konto vorhanden, alle Einträge angewandt.
7. Instanzen starten. Sie gleichen beim Start selbst noch einmal ab und starten nicht, wenn etwas fehlt. Erst
   danach `caddy` starten.

Die Rückfallebene enthält auch Konten, die nach der Wiederherstellung als gelöscht gelten. Sie muss deshalb nach
der Prüfung gelöscht werden: `./drop-fallback.sh` zeigt alle Rückfallebenen mit Größe, `./drop-fallback.sh --drop
<name>` löscht eine (nur Namen nach dem Muster `ciruno_staging_vor_restore_…`). Wird eine Rückfallebene doch wieder in
Betrieb genommen, gleicht die Anwendung sie beim Start mit dem Löschprotokoll ab.

**Sperre im laufenden Betrieb (P20).** Jede Instanz prüft das Protokoll alle `CIRUNO_DELETION_LOG_CHECK_SECONDS`
(Standard 3600, Staging 300, mindestens 30). Ist es nicht erreichbar, beschädigt, verkürzt oder fremd, antwortet die
Instanz auf **jede** Anfrage mit 503 (auch `/api/health`, damit Proxy und Uptime-Prüfung sie aus dem Verkehr nehmen)
und schließt offene Chat-Verbindungen. Nach der Reparatur gibt sie sich beim nächsten Abgleich selbst wieder frei.
Probe: Sperre nach 16 s, Freigabe 34 s nach der Reparatur (Prüfintervall 30 s).

**Löschprotokoll einrichten.**
- **Staging:**
  - Volume `deletionlog`, das alle Instanzen gemeinsam nutzen;
  - Schlüssel `secrets/deletion_log_key` (erzeugt von `init-secrets.sh`).
- **Betrieb (Empfehlung):**
  - S3-Bucket bei einem **anderen** Konto, besser bei einem anderen Anbieter als die Datenbank;
  - Versionierung **und** Objektsperre im Modus COMPLIANCE, Aufbewahrung mindestens so lang wie die älteste
    Sicherung;
  - Zugangsschlüssel der App nur mit `ListBucket`, `ListBucketVersions`, `GetObject`, `GetObjectVersion` und
    `PutObject`, **ohne** Löschen;
  - Variablen: `CIRUNO_DELETION_LOG=s3://<bucket>/betrieb`, `CIRUNO_DELETION_LOG_S3_ENDPOINT=https://…`,
    `…_S3_REGION`, `…_S3_ACCESS_KEY_FILE`, `…_S3_SECRET_KEY_FILE`, `CIRUNO_DELETION_LOG_KEY_FILE`.
  - Ob der gewählte Anbieter bedingtes Schreiben (`If-None-Match: *`) und Objektsperre unterstützt, vor dem Pilot
    mit dem Test `phase19-deletion-log.test.js` (Variable `CIRUNO_TEST_S3_ENDPOINT`) gegen einen Test-Bucket
    prüfen (**extern**).
- `CIRUNO_DELETION_LOG_KEY` getrennt vom Serverschlüssel aufbewahren, zwei berechtigte Personen. Ohne den Schlüssel
  lässt sich das Protokoll nicht prüfen, und keine Instanz startet.
- **Zeuge (Phase 20, im Betrieb Pflicht):** `CIRUNO_DELETION_LOG_WITNESS` – ein **zweiter** Speicherort für signierte
  Kontrollpunkte (`{seq, hash}` des Protokollendes). Die Anwendung verweigert den Start, wenn Protokoll und Zeuge
  derselbe Ort sind.
  - Staging: eigenes Volume `deletionwitness` (gleicher Server – schützt nur gegen Fehler, nicht gegen Angreifer mit
    Server-Zugang).
  - Betrieb: zweiter S3-Bucket mit eigener Objektsperre, **anderes Konto** als das Protokoll, z. B.
    `s3://<zeugen-bucket>/betrieb` mit `CIRUNO_DELETION_LOG_WITNESS_S3_*` (gleiche Variablennamen wie oben).
  - Bestehendes Protokoll ohne Zeugen: einmalig mit `CIRUNO_DELETION_LOG_WITNESS_BOOTSTRAP=1` starten, danach die
    Variable **sofort wieder entfernen** (sonst ließe sich ein geleerter Zeuge unbemerkt neu anlegen).
- **Schutzprüfung beim Start (Phase 20):** Im Betrieb (`CIRUNO_DELETION_LOG_REQUIRE_IMMUTABLE`, Standard an) startet
  keine Instanz, wenn ein Bucket keine Versionierung hat, die Objektsperre nicht im Modus COMPLIANCE steht, die
  Sperrfrist unter `CIRUNO_DELETION_LOG_MIN_LOCK_DAYS` liegt (Pflichtangabe, **Wert festzulegen**) oder der Anbieter
  bedingtes Schreiben ignoriert (geprüft mit einem Probeobjekt `conditional-write-probe.json`). Im Staging nur
  Warnung `deletion_log_not_immutable`.
- **Schlüsselwechsel (Phase 20):** neuen Schlüssel in `CIRUNO_DELETION_LOG_KEY_FILE`, den alten in
  `CIRUNO_DELETION_LOG_KEY_PREVIOUS_FILE` (mehrere durch Komma). Neue Einträge werden mit dem neuen Schlüssel signiert,
  alte weiter geprüft. Der alte Schlüssel muss so lange verfügbar bleiben wie Einträge, die mit ihm signiert sind.

**Totalausfall** (geprüft: Betrieb nach 13 s):
1. Prüfsumme kontrollieren.
2. `docker compose up -d db`.
3. Einspielen:
   `pg_restore --exit-on-error --single-transaction --no-privileges -d ciruno_staging` (Befehl wie in `restore-test.sh`).
4. `docker compose up -d --wait`.
   Der Migrationsjob meldet dann „bereits aktuell; Rechte für App-Rolle aktualisiert“.

**Was die Sicherung enthält:**
- alle Tabellen, Policies und Funktionen;
- **alle Bilder** (Datenbankmodus);
- die Migrationshistorie mit Prüfsummen.

**Was nicht drin ist und getrennt verwahrt werden muss:**
- das **Löschprotokoll** (Volume `deletionlog` bzw. S3-Bucket). Es wird bewusst nicht mit der Datenbank gesichert
  oder zurückgespielt;
- `secrets/` (vor allem `sencon_secret`: ohne ihn sind Sitzungen und QR-Codes ungültig, und die App startet erst
  nach bewusster Bestätigung, `CIRUNO_ACCEPT_NEW_SECRET=1`);
- `staging.env`;
- die Datenbankrollen (legt `db-init` neu an).

**Für den Pilot gilt zusätzlich:**
- PITR des Managed-Anbieters;
- tägliche `backup.sh`-Läufe per Timer;
- Kopie in einen Objektspeicher einer **anderen** Region oder eines anderen Anbieters, verschlüsselt;
- monatlich `restore-test.sh`.

Gelöschte Konten und Inhalte in Sicherungen: `21_DATENSPEICHERUNG_UND_DATENSCHUTZ.md`, Abschnitt 3, und `22_PHASE19_BERICHT.md`.

## 7. Domain, DNS, TLS, E-Mail – Einrichtungsvorlage

**Kein echter Versand ohne ausdrückliche Freigabe der Projektleitung.** Alle Werte in `<…>` sind Platzhalter;
die genauen DNS-Einträge (DKIM-Schlüssel, Prüf-TXT) gibt der Mailanbieter bei der Domainprüfung vor.

### 7.1 DNS-Einträge (Muster)

| Name | Typ | Wert | Zweck |
|---|---|---|---|
| `app.<domain>` | A / AAAA | `<IP Betrieb oder Load Balancer>` | Betrieb (später) |
| `staging.<domain>` | A / AAAA | `<IP Staging-Server>` | Staging |
| `<domain>` | CAA | `0 issue "letsencrypt.org"` | nur Let's Encrypt darf Zertifikate ausstellen |
| `mail.<domain>` (Absender-Subdomain) | TXT | `v=spf1 include:<SPF-Angabe des Anbieters> -all` | SPF |
| `<selector>._domainkey.mail.<domain>` | TXT/CNAME | `<vom Anbieter>` | DKIM |
| `_dmarc.mail.<domain>` | TXT | `v=DMARC1; p=none; rua=mailto:<postfach-für-berichte>; adkim=s; aspf=s` | DMARC, erst beobachten |
| `<prüf-eintrag des Anbieters>` | TXT | `<vom Anbieter>` | Domain-Bestätigung |

- **Eigene Subdomain für den Versand** (`mail.<domain>`), damit der Ruf der Hauptdomain getrennt bleibt.
- **DMARC stufenweise:** zwei bis vier Wochen `p=none` mit Auswertung der Berichte, dann `p=quarantine`,
  dann `p=reject`.
- Absender: `CIRUNO_MAIL_FROM=noreply@mail.<domain>`. Antworten der Empfänger gehen an das Team-Postfach; ein
  Reply-To ist im Code noch nicht vorgesehen (offen).

### 7.2 Prüfen vor dem ersten Versand

```bash
docker compose --env-file staging.env run --rm --no-deps app1 node scripts/mail-check.js --dns mail.<domain> --dkim-name <DKIM-Name aus der Anbieterkonsole>
```

Das Skript prüft SPF, DKIM und DMARC über DNS (Phase 17) und versendet dabei nichts.

### 7.3 TLS

- Caddy holt das Zertifikat selbst, sobald DNS stimmt, `CADDY_TLS=<E-Mail>` gesetzt ist und Port 80/443 offen sind.
- Zur Datenbank gilt `verify-full` gegen die CA des Anbieters bzw. die eigene Staging-CA.

### 7.4 Sicherer erster Testversand (nach Freigabe)

1. `secrets/mail_api_key` anlegen (nur der Schlüssel; Rechte 644 im Ordner `secrets/` mit 700).
2. In `staging.env`:
   - `CIRUNO_MAIL_PROVIDER=scaleway`, `CIRUNO_MAIL_FROM`, `CIRUNO_MAIL_PROJECT_ID`;
   - **`CIRUNO_MAIL_RECIPIENT_ALLOWLIST=<team-postfach>`**, nur Team-Adressen.
3. `docker compose -f compose.yaml -f compose.mail.yaml --env-file staging.env up -d --wait`.
4. Ohne Empfänger-Freigabe startet Staging mit echtem Anbieter **nicht** (geprüft).
5. Mit Freigabe gilt (Tests):
   - Mails an andere Adressen werden **vor** dem Anbieteraufruf abgelehnt und als `rejected / recipient_not_allowed`
     protokolliert, mit gekürzter Adresse;
   - Einladungen an fremde Adressen lehnt die Oberfläche mit einer Meldung ab.
6. Genau **eine** Testmail an ein Team-Postfach:
   `docker compose -f compose.yaml -f compose.mail.yaml --env-file staging.env run --rm --no-deps app1 node scripts/mail-check.js --testversand --an <team-postfach> --freigabe-erteilt`.
   Ohne `--freigabe-erteilt`, an Beispieldomains oder an Adressen außerhalb der Empfänger-Freigabe wird nichts verschickt.
7. Testplan M1–M8 aus `10_EMAIL.md` abarbeiten. Ergebnis und Kopfzeilen der empfangenen Mail (SPF/DKIM/DMARC
   „pass“) dokumentieren.

## 8. Protokolle und Überwachung

- **Docker-Logs mit Rotation** in `/etc/docker/daemon.json` (nur auf dem Server):
  `{"log-driver":"local","log-opts":{"max-size":"20m","max-file":"5"}}`.
- **Von außen:** ein EU-Uptime-Dienst ruft `https://staging.<domain>/api/health` ab (bei Basic-Auth mit eigenem
  Zugang) und alarmiert bei Ausfall per E-Mail/SMS an die Bereitschaft.
- **Im Team-Bereich:** „Betrieb“ zeigt Fehlerzahlen, Antwortzeiten und Scan-Fehler (Phase 12).
- **Logs** enthalten keine Namen, Adressen, Codes oder Anfrageinhalte (Tests seit Phase 12). Caddy schwärzt
  `Authorization`.

## 9. Geheimnisse

| Geheimnis | Wo | Wechsel |
|---|---|---|
| DB-Passwörter (Admin, Eigentümer, App) | `secrets/*_password`, `database_url`, `migration_database_url` | Passwort in PostgreSQL ändern (`ALTER ROLE … PASSWORD`), Datei ersetzen, `up -d` |
| `SENCON_SECRET` | `secrets/sencon_secret`, **zusätzlich offline** (Passwortmanager/Tresor) | nur bewusst: alle Sitzungen enden, QR-Codes werden neu erzeugt |
| Mail-API-Schlüssel | `secrets/mail_api_key` | beim Anbieter neu erzeugen, Datei ersetzen, `up -d`, alten widerrufen |
| Staging-Zugang | `secrets/staging_password` (Klartext nur dort), Hash in `staging.env` | neues Passwort, `caddy hash-password`, Caddy neu starten |
| DB-CA und Serverschlüssel | `secrets/db_ca.*`, `db_server.*` | vor Ablauf (825 Tage) neu erzeugen |

**Nie in Git, nie in Projektsicherungen, nie in Tickets oder Chats.** Die Projektsicherung schließt `secrets/`,
`staging.env` und `backups/` aus (geprüft beim Erstellen).
