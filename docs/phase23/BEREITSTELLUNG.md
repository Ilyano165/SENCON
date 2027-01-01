# CIRUNO: Bereitstellungsanleitung für die reale Pilotinfrastruktur (Phase 23)

Diese Anleitung ordnet die Schritte in eine ausführbare Reihenfolge.

**Die Einzelheiten stehen in den bestehenden Dokumenten; hier wird nur auf sie verwiesen:**
- `docs/phase22/INFRA_CHECKLISTE.md`: die Kennungen H, P, S, W, N, M, O und B mit Nachweis je Schritt;
- `docs/architektur/20_DEPLOYMENT_ANLEITUNG.md`: Docker, Compose, Secrets;
- `docs/architektur/17_BETRIEBSANLEITUNG.md`: Betrieb, E-Mail-Testplan.

> **Nichts davon ist gebucht oder eingerichtet.** Es gibt keine Verträge und keine echten Zugangsdaten. Alle Werte in
> spitzen Klammern sind von Ihnen festzulegen. Der Stand dieser Anleitung: Code ab Commit `1971b97`, 23 Migrationen.

## 0. Was lokal simuliert und was beim Anbieter geprüft ist

| Funktion | Lokal geprüft (womit) | Beim Anbieter geprüft |
|---|---|---|
| Protokoll und Zeuge in S3: anhängen, bedingtes Schreiben (`If-None-Match: *`), Versionen lesen, Überschreiben erkennen | ja, **moto** (S3-Nachbildung) auf 127.0.0.1 | **nein** |
| Objektsperre COMPLIANCE, Mindestfrist, Löschverbot | nur die Auswertung der Antworten (moto) | **nein**; `s3-provider-check.js` ist vorbereitet (S6, W3) |
| Ausfall des Protokolls oder Zeugen, dann 503 und health 503 | ja (Verzeichnis entfernt, moto gestoppt) | **nein** (W5) |
| Inkrementelle Routineprüfung (Anfragen gezählt) | ja, im Arbeitsspeicher und mit moto | **nein**, Kosten und Latenz messen |
| Einlass mit Protokolleintrag: Durchsatz | ja, lokal mit Verzeichnisprotokoll (200 Scans gleichzeitig) | **nein**, mit S3 messen (siehe 4.3) |
| PostgreSQL mit App-Rolle ohne Superuser, RLS, zwei Instanzen | ja, PostgreSQL 16 lokal, Docker-Probe (Phase 18/20) | **nein** (P1–P5) |
| Backup, `restore.sh`, Rückfallebene | ja, Docker-Probe Phase 20/21 und **Phase 23** (Stand mit 023, zwei Instanzen, verkürztes Protokoll → Zugang gesperrt) | **nein** (B2–B4) |
| PITR des Hosters | – | **nein** (B4) |
| TLS, DNS, HSTS, Caddy mit echter Domain | Caddy lokal ohne Zertifikat | **nein** (N1–N4) |
| E-Mail: SPF, DKIM, DMARC, Zustellung | Prüfskript gegen erfundene Domains | **nein** (M1–M5) |
| Alarme und externe Überwachung | Log-Ereignisse vorhanden und getestet | **nein** (O1–O4) |
| Einlass mit echten iPhones | – | **nein** (`11_IPHONE_TESTPLAN.md`) |

## 1. Vorbereitung (Entscheidungen und Verträge, durch Sie)

1. Hoster für die Anwendung und PostgreSQL wählen (H1). Die Empfehlung aus Phase 18 gilt weiter: Scaleway oder
   STACKIT, beides EU-Rechenzentren.
2. Speicher für Protokoll und Zeugen: zwei **getrennte Konten**, gern bei verschiedenen Anbietern (S1, S2, W1,
   Entscheidung D1).
3. AV-Verträge für Hoster, Objektspeicher und Mailanbieter abschließen (H2, M1); Unterauftragnehmer prüfen. Das ist
   rechtlich zu prüfen.
4. Domain festlegen, mit `app.`, `staging.` und `mail.` (N1).
5. Zwei Personen bestimmen, die `SENCON_SECRET` und `CIRUNO_DELETION_LOG_KEY` getrennt verwahren (S7, D6).
6. Mindest-Sperrfrist der Buckets festlegen (D2). Sie muss mindestens so lang sein wie die längste Aufbewahrung einer
   Sicherung, die noch eingespielt werden kann.

## 2. Reihenfolge der Einrichtung (zuerst Staging)

| Schritt | Was | Kennung | Fertig, wenn |
|---|---|---|---|
| 1 | VM(s) in der EU, Firewall nur 80/443, SSH nur mit Schlüssel | H3, H5 | Port-Scan zeigt nur 80/443 |
| 2 | Verwaltete PostgreSQL ≥ 14 (getestet: 16), PITR an, TLS `verify-full` | P1, P3 | Verbindung ohne CA scheitert |
| 3 | Rollen: Eigentümerin (Migrationen, Sicherung) und App-Rolle (NOSUPERUSER, NOBYPASSRLS, nicht Eigentümerin) | P2 | `node scripts/db-rights-report.js` ohne Befund |
| 4 | Protokoll-Bucket und Zeugen-Bucket: Versionierung, COMPLIANCE, Frist, keine Lebenszyklus-Löschregel, App-Schlüssel ohne Löschrecht | S3–S5, W2 | `s3-provider-check.js --ziel protokoll` und `--ziel zeuge` geben **BESTANDEN** aus, JSON archiviert |
| 5 | Secrets als Dateien anlegen (`deploy/staging/init-secrets.sh`), Schlüssel für das Protokoll getrennt | S7 | `docker inspect` zeigt keine Werte |
| 6 | `staging.env` nach `staging.env.example` ausfüllen (Kontaktangaben sind Pflicht, Platzhalter werden abgelehnt) | – | `docker compose config` ohne Fehler |
| 7 | Migrationen 001–023 (`docker compose run --rm migrate`) | P4 | `schema_migrations` hat **23** Einträge |
| 8 | Zwei App-Instanzen, Caddy davor, systemd-Unit | H3, H4, N3 | Neustart der VM, nach < 60 s meldet `/api/health` 200 |
| 9 | DNS, TLS, HSTS, `CIRUNO_PUBLIC_URL`, `CIRUNO_TRUST_PROXY=1` | N2–N4 | `curl -I http://…` antwortet mit 301 auf https |
| 10 | Externe Überwachung `/api/health` minütlich; Log-Alarme (Liste in 4.2) | O1–O4 | Testalarm kommt an |
| 11 | Mail: Subdomain, SPF, DKIM, DMARC `p=none`, Empfänger-Allowlist auf Staging | M2–M4 | `npm run mail:check` ohne Befund |
| 12 | **Erster Testversand nur nach Ihrer Freigabe** (Testplan M1–M8) | M5 | Code kommt an, Bounce wird verarbeitet |
| 13 | Sicherung, Wiederherstellung und Rollback-Probe auf Staging | B1–B3 | Abschnitt 5 vollständig protokolliert |
| 14 | Ausfallproben: Protokoll, Zeuge und Datenbank nicht erreichbar | W5 | 503 und health 503, danach wieder 200 |
| 15 | iPhone-Test am Einlass (zwei echte Geräte) | – | 55-Punkte-Protokoll unterschrieben |

Erst wenn alle 15 Schritte belegt sind, wird die Betriebsumgebung identisch aufgebaut, ohne die Staging-Sperre.
Öffentliche Registrierung und Zahlungen bleiben aus.

## 3. Umgebungsvariablen, die Phase 23 betreffen

| Variable | Wert im Pilot | Hinweis |
|---|---|---|
| `CIRUNO_DELETION_LOG`, `…_WITNESS` | `s3://<bucket>/<präfix>` | Pflicht im Betrieb; `dir:` nur auf einem eigenen Datenträger |
| `CIRUNO_DELETION_LOG_REQUIRE_IMMUTABLE` | `1` | Start verweigert, wenn Versionierung, COMPLIANCE oder Frist fehlt |
| `CIRUNO_DELETION_LOG_MIN_LOCK_DAYS` | < D2 > | kein Standardwert, muss gesetzt werden |
| `CIRUNO_DELETION_LOG_CHECK_SECONDS` | 300 (Staging-Vorgabe) | Routineprüfung, **liest seit Phase 23 nur neue Einträge** |
| `CIRUNO_DELETION_LOG_FULL_CHECK_HOURS` | 24 | volle Prüfung im Betrieb (mindestens 1 h); beim Start und nach jeder Wiederherstellung immer voll |
| `CIRUNO_DB_POOL_MAX` | 10 | Summe über alle Instanzen plus Reserve muss unter `max_connections` bleiben (P5) |

## 4. Mehrinstanzbetrieb, Einlass und Last auf dem Objektspeicher

### 4.1 Was zwischen Instanzen geteilt wird

Nichts Gemeinsames liegt im Arbeitsspeicher einer Instanz.

- **PostgreSQL:** Daten, Begrenzungen (`rate_limits`), Messwerte, Sitzungen, Echtzeit über `LISTEN/NOTIFY`.
- **Objektspeicher:** Protokoll und Zeuge.
  - Gleichzeitige Schreiber werden über bedingtes Schreiben getrennt: Nummer vergeben, Name besetzt, erneut versuchen.
  - Dazu kommt eine globale Advisory-Sperre in PostgreSQL für den Abgleich.
  - Zwei Einlasskräfte an verschiedenen Instanzen scannen dasselbe Ticket: genau einer bekommt „eingelassen“, der andere
    „schon eingelassen“. Das ist getestet, parallel auf zwei Instanzen.
- **Medien:** `CIRUNO_MEDIA_STORAGE=database` (Standard; Bilder in PostgreSQL, damit in der Sicherung enthalten und von allen Instanzen erreichbar). `filesystem` nur mit einer VM bzw. gemeinsamem Datenträger.

### 4.2 Alarme, die Phase 23 betreffen

- `deletion_log_check_failed`: Die Instanz antwortet mit 503. **Sofort handeln:** Protokoll, Zeugen und Netz prüfen.
- `deletion_log_witness_failed`: Ein Eintrag ist geschrieben, aber der Kontrollpunkt fehlt. Der nächste Abgleich zieht
  ihn nach. Tritt der Alarm wiederholt auf, den Zeugen prüfen.
- `deletion_log_overwrite_detected`: Jemand hat versucht, einen Eintrag zu überschreiben. Verwendet wird die
  Originalfassung. **Sicherheitsvorfall.**
- `restore_right_kept`: Nach einer Wiederherstellung wurde die letzte Inhaberrolle nicht entzogen. Von Hand prüfen.
- `deletion_log_checked` mit `full: true|false` zeigt an, ob die Routineprüfung läuft und wann die letzte volle war.

### 4.3 Anfragen an den Objektspeicher (Schätzung aus dem Code, beim Anbieter zu messen)

- **Je Eintrag** (Einlass, Löschung, Moderation, Rechteentzug): etwa 3 Anfragen, nämlich letzten Eintrag lesen,
  Eintrag schreiben und Kontrollpunkt schreiben.
  - Lokal mit Verzeichnisprotokoll sind es etwa 7 ms je Eintrag.
  - Mit S3 bestimmt die Latenz je Anfrage den Einlass-Durchsatz. Alle Einlass-Scans der Plattform laufen über
    dasselbe Protokoll, gleichzeitige Schreiber wiederholen bei Kollision.
  - Aus der Latenz geschätzt: etwa **7–15 Einlässe pro Sekunde** plattformweit, **nicht gemessen**. Für den Pilot mit
    wenigen hundert Gästen je Veranstaltung reicht das rechnerisch. Messen in Schritt 14: 200 Scans gleichzeitig
    gegen Staging.
- **Je Routineprüfung** (seit Phase 23): Auflisten der Versionen von Protokoll und Zeuge, je angefangene 1000 Einträge
  eine Seite, dazu 1 GET für den zuletzt geprüften Eintrag, 1 GET je neuen Eintrag und 1 GET für den Kontrollpunkt.
  - **Vorher** waren es n GETs je Prüfung und Instanz. Rechenbeispiel: 10 000 Einträge, Prüfung alle 5 min, zwei
    Instanzen, das ergab etwa 5,8 Mio. GETs am Tag.
  - **Jetzt** sind es etwa 2 × 288 × (10 + 10 + 3 + neue) ≈ 14 000 Anfragen am Tag, plus eine volle Prüfung je Instanz
    und Tag (2 × 10 000).
  - Das Auflisten wächst weiter linear, aber mit 1/1000. Preise je Anfrage habe ich **nicht** geprüft; sie sind beim
    Anbieter nachzusehen.

## 5. Wiederherstellung und Rollback auf Staging (B2, B3)

1. Sicherung erstellen (`backup.sh`), danach auf Staging etwas ändern:
   - ein Konto löschen, einen Beitrag moderieren, ein Ticket einlassen;
   - eine Person aus einer Organisation entfernen, eine Gründungsfreigabe widerrufen.
2. `restore.sh <dump> <mindestzahl>` ausführen. Erwartet:
   - alle Änderungen aus Schritt 1 gelten wieder;
   - alle Sitzungen und Einladungen sind widerrufen;
   - `status` meldet „ok“ mit `stateViolations: 0`.
3. Sabotageprobe:
   - in der wiederhergestellten Datenbank von Hand ein eingelassenes Ticket auf „valid“ setzen (als Eigentümerin,
     Trigger kurz aus);
   - `deletion-log.js status` muss mit Exit 2 enden;
   - `docker compose up` muss scheitern;
   - danach die Datenbank verwerfen und die Wiederherstellung erneut ausführen.
4. Rollback-Probe: das Image aus Phase 22 gegen die Datenbank mit Migration 023 starten. Es muss den Start verweigern
   (`checkMigrationOrder`).
5. Rückfallebene nach Prüfung löschen (`drop-fallback.sh --drop`, Frist D5).
6. **Manuelle Eingriffe am Protokoll** nur mit erhaltenem Besitzer und erhaltenen Rechten.
   - Die Instanzen laufen als `node`. Eine als root zurückkopierte Eintragsdatei ist für sie nicht lesbar, und
     CIRUNO bleibt gesperrt (EACCES). Das ist in der Docker-Probe Phase 23 aufgetreten.
   - Für Verzeichnisprotokolle deshalb `cp -p` und `chown` auf den ursprünglichen Besitzer.
   - Bei S3 stellt sich die Frage nicht: Dort sind Einträge ohnehin unveränderlich.
7. `restore.sh` gibt den Zugang zuletzt frei. Caddy antwortet etwa 2 s später (gemessen); eine Prüfung direkt danach
   kann also noch „nicht erreichbar“ melden.

## 6. Was diese Anleitung nicht abdeckt

- Rechtliche Texte, AV-Verträge und Aufbewahrungsfristen: Sie sind rechtlich zu prüfen, siehe
  `docs/phase23/PHASE23_BERICHT.md`, Abschnitt „Offene Fragen“.
- Zahlungen, öffentliche Registrierung, Minderjährigenkonten: bleiben deaktiviert.
- Automatische Bereitstellung in Produktion (CI/CD): bewusst nicht eingerichtet.
