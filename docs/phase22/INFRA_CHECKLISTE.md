# CIRUNO – Technische Infrastruktur-Checkliste für den geschlossenen Pilot (Phase 22)

Stand 01.01.2027. **Nichts davon ist gebucht oder eingerichtet.** Diese Liste übersetzt die Unterlagen aus Phase 18–21
in Arbeitsschritte: wer tut was, womit wird es geprüft, was gilt als bestanden. Hintergründe und Vergleiche:
- Hosting: `18_PHASE18_BERICHT.md` Abschnitt 3;
- S3: `phase21/PHASE21_BERICHT.md` Abschnitt 2;
- Deployment: `20_DEPLOYMENT_ANLEITUNG.md`;
- Pilot-Punkte (Rechte, RLS, Notfall): `06_PILOT_CHECKLISTE.md`.

Legende Status:
- **V** = im Code/Deployment vorbereitet und lokal getestet;
- **E** = extern einzurichten (Vertrag, Konto, Konsole);
- **T** = danach mit echter Infrastruktur zu testen;
- **R** = rechtlich zu prüfen;
- **D** = Ihre Entscheidung.

Reihenfolge = empfohlene Arbeitsreihenfolge. Ein Schritt gilt erst als erledigt, wenn die **Prüfung** mit Datum
protokolliert ist.

## 1. EU-Hosting (Anwendung)

| # | Schritt | Status | Prüfung / bestanden wenn |
|---|---|---|---|
| H1 | Hoster wählen (Empfehlung Phase 18: Scaleway oder STACKIT, Alternative Hetzner) | D | Entscheidung protokolliert |
| H2 | AV-Vertrag (Art. 28) abschließen, Rechenzentrum in der EU, Unterauftragnehmer prüfen | E, R | unterschriebener Vertrag |
| H3 | Zwei VMs bzw. eine VM mit zwei App-Containern. Docker ≥ 24, Compose v2; Image aus `prototype/Dockerfile` (ohne root, schreibgeschützt) | V, E | `docker compose … up -d --wait` grün; `/api/health` 200 |
| H4 | systemd-Unit `ciruno-staging.service` aktivieren (Start nach Serverneustart) | V, T | VM neu starten → nach < 60 s `/api/health` 200 |
| H5 | Firewall: nur 80/443 öffentlich; SSH nur mit Schlüssel und 2FA am Konto; Datenbank **nicht** öffentlich | E, T | Port-Scan von außen: nur 80/443 |
| H6 | Staging zuerst (`CIRUNO_DEPLOYMENT=staging`, Passwortschutz, noindex), Betrieb erst nach Abnahme | V, T | Leiste „Staging · Pilot“ sichtbar; ohne Passwort 401 |

## 2. PostgreSQL

| # | Schritt | Status | Prüfung / bestanden wenn |
|---|---|---|---|
| P1 | Verwaltete PostgreSQL ≥ 14 (getestet mit 16) in derselben Region; **PITR** aktiv (Ziel ≤ 5 min Datenverlust, D) | E | Hoster-Konsole zeigt PITR-Fenster |
| P2 | Zwei Rollen: Eigentümerin (nur Migrationen, Sicherung) und **App-Rolle** (LOGIN, NOSUPERUSER, NOBYPASSRLS, nicht Eigentümerin) – `deploy/staging/db-init` | V, E | `GET /api/team/ops` → `rls.enforced: true, hardened: true` |
| P3 | TLS zur Datenbank `sslmode=verify-full` mit CA des Hosters | V, E, T | Verbindung ohne CA scheitert |
| P4 | Migrationen 001–023 per Migrationsjob (`docker compose run --rm migrate`) | V, T | `schema_migrations` hat 23 Einträge (Stand Phase 23); `release_floor.min_release = phase22` |
| P5 | Pool: Instanzen × `CIRUNO_DB_POOL_MAX` + Reserve < `max_connections` | V, D | Rechnung protokolliert |
| P6 | `pg_dump` als **Eigentümerin** (App-Rolle bricht wegen RLS ab – gewollt) | V, T | `backup.sh` erzeugt Datei + SHA-256 |

## 3. S3-Protokollspeicher (Löschprotokoll)

| # | Schritt | Status | Prüfung / bestanden wenn |
|---|---|---|---|
| S1 | Anbieter wählen (Empfehlung: Scaleway) – D1 | D | Entscheidung |
| S2 | **Eigenes Konto/Projekt** nur für das Protokoll; 2FA; zwei Verantwortliche (Scaleway: Kontolöschung beendet die Sperre) – D6 | E | Kontoeinstellungen protokolliert |
| S3 | Bucket mit **Versionierung** und **Objektsperre COMPLIANCE**, Standardfrist ≥ `CIRUNO_DELETION_LOG_MIN_LOCK_DAYS` (D2, ≥ längste Sicherungsaufbewahrung + Puffer; STACKIT max. 365 Tage) | E | Konsole zeigt COMPLIANCE + Frist |
| S4 | **Keine** Lebenszyklus-Regel, die Objekte löscht | E | Konsole: keine Regel |
| S5 | App-Zugang: nur Lesen, Auflisten, Schreiben (kein Löschen, keine Sperränderung) | E | Prüfskript: Löschversuch verweigert |
| S6 | `scripts/s3-provider-check.js --ziel protokoll --mindest-tage <N> --schreibt-pruefobjekte --json` | V, T | „BESTANDEN“ (Exit 0), JSON archiviert |
| S7 | `CIRUNO_DELETION_LOG_KEY` (≥ 32 Zeichen) erzeugen, getrennt von `SENCON_SECRET` verwahren (zwei Personen) – D6 | E | Tresor-Eintrag |

## 4. Unabhängiger Zeuge

| # | Schritt | Status | Prüfung / bestanden wenn |
|---|---|---|---|
| W1 | **Anderes Konto** als das Protokoll (zweites Scaleway-Konto oder OVHcloud) – D1 | D, E | – |
| W2 | Bucket mit Versionierung + COMPLIANCE, gleiche Mindestfrist | E | Konsole |
| W3 | `scripts/s3-provider-check.js --ziel zeuge …` | V, T | „BESTANDEN“, JSON archiviert |
| W4 | App-Start im Betriebsmodus ohne Warnung `deletion_log_not_immutable` / `…witness…` | V, T | Log des ersten Starts |
| W5 | Ausfallprobe: Zeugen-Endpunkt sperren → Instanzen antworten 503, `/api/health` 503; nach Freigabe wieder 200 | V, T | Protokoll mit Zeiten |

## 5. Domain und TLS

| # | Schritt | Status | Prüfung / bestanden wenn |
|---|---|---|---|
| N1 | Domain festlegen; Hostnamen `app.`, `staging.`, `mail.` | D, E | – |
| N2 | DNS: A/AAAA für `app`/`staging` auf den Lastverteiler bzw. die VM; CAA auf Let's Encrypt | E | `dig` zeigt die Einträge |
| N3 | Caddy mit `CADDY_TLS=<Kontakt-E-Mail>`; automatische Erneuerung; HTTP → HTTPS 301; HSTS im Betrieb | V, T | `curl -I http://…` 301; SSL-Test ohne Fehler |
| N4 | `CIRUNO_PUBLIC_URL=https://app.<domain>`; `CIRUNO_TRUST_PROXY=1` (genau ein Proxy) | V, E | Start ohne Fehler; `rate_limit_hits` zeigt echte IPs |

## 6. E-Mail-Versand

| # | Schritt | Status | Prüfung / bestanden wenn |
|---|---|---|---|
| M1 | Anbieter wählen (Empfehlung Scaleway TEM, Alternative Brevo) + AV-Vertrag | D, E, R | Vertrag |
| M2 | Absender-Subdomain `mail.<domain>`; SPF, DKIM (aus der Konsole), DMARC zunächst `p=none` mit Bericht-Adresse | E | `npm run mail:check -- --dns mail.<domain> --dkim-name <…>` ohne „FEHLT“ |
| M3 | API-Schlüssel nur mit Senderecht, als Datei-Secret | E | `docker inspect` zeigt keinen Schlüssel |
| M4 | Staging: `CIRUNO_MAIL_RECIPIENT_ALLOWLIST` nur mit Team-Adressen | V | Mail an fremde Adresse wird vor dem Anbieter abgelehnt |
| M5 | Erster Testversand **erst nach Ihrer Freigabe** (Testplan M1–M8, `17_BETRIEBSANLEITUNG.md` Abschnitt 7) | D, T | Code kommt an, nicht im Spam; `mail_deliveries.status = 'sent'` |

## 7. Monitoring und Alarme

| # | Schritt | Status | Prüfung / bestanden wenn |
|---|---|---|---|
| O1 | Externe Prüfung `GET /api/health` minütlich (z. B. Dienst des Hosters); Alarm nach 2 Fehlschlägen an Bereitschaft | E, T | Testalarm erhalten |
| O2 | Log-Alarme: `deletion_log_check_failed`, `deletion_log_witness_failed`, `deletion_log_overwrite_detected`, `db_unavailable` | V, E | Testeintrag löst Alarm aus |
| O3 | Metriken aus `GET /api/team/ops`: 5xx-Quote, p95 Einlass, DB-Fehler; Plattenplatz der DB < 20 % frei | V, E | Regeln eingetragen |
| O4 | Logs zentral, Frist festlegen (**R**); keine Personendaten in App-Logs (getestet) | V, E, R | Stichprobe |

## 8. Backup und Wiederherstellung

| # | Schritt | Status | Prüfung / bestanden wenn |
|---|---|---|---|
| B1 | Tägliche Sicherung `backup.sh` + Hoster-Snapshot; verschlüsselt, anderer Standort; Aufbewahrung **R**/D7 | V, E | Sicherung der letzten Nacht vorhanden |
| B2 | `restore.sh <dump> <N>` auf Staging: Zugang gesperrt → Protokoll + Zeuge geprüft → Einspielen → Abgleich (`apply --after-restore`) → Status → Freigabe | V, T | Protokoll mit Dauer; gelöschte Probekonten bleiben gelöscht; ausgesetzte Probe-Community bleibt ausgesetzt |
| B3 | **Rollback-Probe** auf Staging: vorheriges Image gegen die aktuelle Datenbank startet nicht; Wiederherstellung mit aktuellem Image gelingt (`ROLLBACK_KONZEPT.md`) | V, T | beide Ergebnisse protokolliert |
| B4 | PITR-Wiederherstellung in eine **neue** Instanz, danach `apply --after-restore` | E, T | Protokoll |
| B5 | Rückfallebenen nach Prüfung löschen (`drop-fallback.sh --drop`), Frist D5 | V, D | Protokoll |
| B6 | Monatliche Wiederholung von B2 | E | Kalender |

## 9. Abnahme „Infrastruktur bereit“

Alle Zeilen mit **T** in den Abschnitten 1–8 sind auf Staging bestanden und protokolliert, und:
1. die vollständige Regression lief auf dem ausgelieferten Image (API, Browser, Last, Skalierung, Rollback);
2. S6 und W3 sind „BESTANDEN“;
3. B2 und B3 sind auf Staging durchgespielt;
4. die Punkte aus `06_PILOT_CHECKLISTE.md` Abschnitt I sind erfüllt.

Erst dann: Betriebsumgebung aufsetzen (gleiche Schritte, eigene Geheimnisse, eigene Buckets – **nie** Staging-Buckets
wiederverwenden).
