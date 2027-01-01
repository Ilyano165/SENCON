# 06 – Technische Checkliste für einen begleiteten Pilotbetrieb

Stand: **Phase 22** (01.01.2027). Änderungen sind mit *(P17)* … *(P22)* markiert. **Neu in Phase 22:** konkrete Infrastruktur-Schritte in `docs/phase22/INFRA_CHECKLISTE.md`, Ablauf in `docs/phase22/PILOT_ABLAUF.md`, Pilotende in `docs/phase22/PILOTENDE_KONZEPT.md`, Rollback in `docs/phase22/ROLLBACK_KONZEPT.md`.
- Betriebsprobe: `16_PHASE17_BERICHT.md`.
- Anleitungen: `17_BETRIEBSANLEITUNG.md` (ohne Docker) und **`20_DEPLOYMENT_ANLEITUNG.md` (Docker/Staging, P18)**.
- Infrastruktur: `19_INFRASTRUKTUR_ARCHITEKTUR.md`; Datenspeicherung: `21_DATENSPEICHERUNG_UND_DATENSCHUTZ.md`.

Diese Liste gilt für einen **begleiteten** Pilot:
- mit einer Partnergemeinde;
- mit eingeladenen Testkonten;
- nur mit kostenlosen Veranstaltungen.

**Keine öffentliche Freischaltung und keine echten Zahlungen.** Die Zahlungsfunktionen bleiben gesperrt, P-04 ist offen. Zu jedem Punkt gibt es eine Prüfung, die jemand abhaken kann.

Legende:
- Status: ☐ offen · ◐ im Code vorbereitet, beim Hoster bzw. Anbieter einzurichten · ☑ im Code umgesetzt und getestet
- Art: **P** = Pflicht vor dem Pilotstart · O = optional bzw. Verbesserung

## A. Entscheidungen vor dem Start (Produktleitung)

| | Art | Punkt | Prüfung |
|---|---|---|---|
| ☐ | **P** | **P-05 Hoster in der EU** (Anwendung, PostgreSQL ≥ 14, Sicherungsspeicher) mit Vertrag zur Auftragsverarbeitung (Art. 28 DSGVO). *(P18: Vergleich Scaleway, STACKIT, Hetzner, OVHcloud mit Empfehlung in `18_PHASE18_BERICHT.md` Abschnitt 3. Pflichtkriterien: PITR und eigene App-Rolle ohne Superuser – beim Anbieter schriftlich bestätigen lassen.)* | unterschriebener AV-Vertrag; Rechenzentrumsstandort in der EU |
| ☐ | **P** | **E-Mail-Anbieter** auswählen (Empfehlung: Scaleway TEM, siehe `10_EMAIL.md`) und AV-Vertrag abschließen | Vertrag liegt vor |
| ◐ | **P** | Verantwortliche Stelle, Datenschutzerklärung und Impressum für den Pilot | **Phase 16:** sechs Rechtsseiten (Impressum, Datenschutz, Nutzungsbedingungen, Veranstaltungsbedingungen, Ticket-Hinweise, Kontolöschung) mit sichtbaren Platzhaltern angelegt und in der Fußzeile verlinkt. Texte selbst fehlen → `14_PILOT_ANGABEN_RECHTSTEXTE.md` |
| ☐ | **P** | **Echte Telefonnummer, Servicezeiten und Kontakt-E-Mail des CIRUNO-Teams** über `CIRUNO_CONTACT_*`. *(P16: die erfundene Nummer ist entfernt; ohne Angabe zeigt die App Platzhalter, im Betrieb startet der Server ohne sie nicht. P17: Beispieldomains werden im Betrieb abgewiesen.)* | Fußzeile und Anruf-Dialog zeigen die echten Angaben |
| ☐ | **P** | Ansprechperson für technische Notfälle und für Datenschutzanfragen | Namen und Erreichbarkeit im Notfallplan (G) |
| ☐ | **P** | Offene Rechtsfragen aus `05_…` Abschnitt 7.5, `10_EMAIL.md` Abschnitt 6 und *(P18)* `21_…` Abschnitt 5 (Fristen für Einladungen, Zustellprotokoll, Logs, Sicherungen; Löschprotokoll für Wiederherstellungen) für den Pilot entschieden oder bewusst zurückgestellt | Protokoll |
| ☐ | **P** | *(P18)* Domain festlegen (Hostnamen `app.`, `staging.`, Absender-Subdomain `mail.`); DNS-Vorlage in `20_…` Abschnitt 7 | DNS-Einträge gesetzt, `mail-check --dns` ohne „FEHLT“ |
| ☑ | **P** | **Phase 16 erledigt:** Vorschau-Seiten sind im Betrieb ausgeblendet („In Vorbereitung“, nicht im Menü), siehe `13_PILOT_KONZEPT.md` Abschnitt 2. Früherer Punkt: Umgang mit den **Vorschau-Seiten** festlegen: alte Team-Tagesansicht, Abholung, Fragen, Kennzahlen, Anbieter-Profil/Personen. Sie arbeiten nur mit Browserdaten und sind gelb als „Vorschau“ markiert. Pilotteilnehmende dürfen sich **nicht** auf sie verlassen | Einweisung der Betreuenden; Liste in `09_PHASE15_BERICHT.md` |

## B. Hosting, Netz, TLS, Betriebsart

| | Art | Punkt | Prüfung |
|---|---|---|---|
| ◐ | **P** | Anwendung hinter HTTPS (TLS 1.2+, automatische Zertifikatserneuerung), HTTP leitet auf HTTPS um | `curl -I http://…` liefert 301; SSL-Test ohne Fehler |
| ◐ | **P** | `NODE_ENV=production`: sichere Cookies, Startprüfungen, Entwicklungs-Zustellung gesperrt | Server startet nur mit wirksamer RLS (`hardened`) |
| ☑ | **P** | `CIRUNO_PUBLIC_URL=https://…` gesetzt; ohne den Wert oder mit `http://` startet der Server im Betrieb nicht. Er wird für Kalenderdateien und Links gebraucht | Start ohne Variable bricht ab (Test) |
| ☑ | **P** | **Betriebsart Pilot** ist Voreinstellung. Öffentlicher Betrieb startet nur, wenn **zwei** Angaben stimmen: `CIRUNO_OPERATION=public` **und** `CIRUNO_PUBLIC_LAUNCH_CONFIRMED=oeffentlicher-betrieb-freigegeben`. Eine einzelne geänderte oder kopierte Variable reicht nicht | `phase15-mail.test.js`; Start mit nur einer Angabe bricht ab |
| ☑ | **P** | `CIRUNO_PILOT_ALLOWLIST` (Adressen bzw. `@domain`) **oder `nur-einladungen`** (empfohlen, Phase 16) ist im Pilotbetrieb Pflicht. Einladungen: eine Adresse, einmalig, 1–30 Tage gültig, widerrufbar (Team → Pilot-Zugänge) | Start ohne Angabe bricht ab; `phase16-pilot.test.js` (7 Tests) |
| ☑ | **P** | Beispieldaten im Betrieb automatisch aus; `SENCON_SEED=1` verweigert den Start. Erstes Team-Konto: `scripts/team-account.js` | `phase16-pilot.test.js`; Skript an leerer Datenbank ausprobiert |
| ☐ | **P** | Kontaktangaben `CIRUNO_CONTACT_PHONE`, `…_PHONE_HOURS`, `…_EMAIL` mit **echten** Werten gesetzt (im Betrieb Pflicht, sonst kein Start) | Fußzeile zeigt die echte Nummer; Anruf-Dialog öffnet `tel:` |
| ☑ | **P** | *(P17)* **Sicherheits-Kopfzeilen** der Web-App: CSP (Skripte nur von CIRUNO, keine Einbettung in fremde Seiten), `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (Kamera nur für CIRUNO), HSTS im https-Betrieb | `phase17-auth.test.js`; alle Browser-Suiten ohne CSP-Meldung in der Konsole |
| ◐ | **P** | *(P17)* `CIRUNO_TRUST_PROXY=1` hinter genau einem eigenen Reverse Proxy (Caddy): Begrenzungen zählen je Person-IP statt je Proxy. Ohne Proxy weglassen | Nach dem Start: `rate_limit_hits.key` zeigt echte Adressen, nicht die des Proxys |
| ☑ | **P** | *(P17)* Start verweigert, wenn `CIRUNO_PUBLIC_URL`, `CIRUNO_CONTACT_EMAIL` oder `CIRUNO_MAIL_FROM` eine Beispieldomain sind (example.org, *.example, *.test …) | `phase17-auth.test.js`; Betriebsprobe |
| ☑ | O | Bot-Schutz bei der Anmeldung: Fangfeld + bestehende Begrenzungen; `robots.txt` im Pilot `Disallow: /` | `phase16-pilot.test.js`, `e2e-phase16.mjs` |
| ☑ | O | Im Pilot sendet der Server `X-Robots-Tag: noindex, nofollow`, damit die Seiten nicht in Suchmaschinen landen | Antwortkopf prüfen |
| ◐ | **P** | Datenbank nur aus dem Netz der Anwendung erreichbar; TLS zur Datenbank mit `sslmode=verify-full` | Verbindung von außen scheitert |
| ◐ | O | Mindestens 2 Anwendungsinstanzen hinter einem Lastverteiler (getestet: `release.test.js`, `phase14.test.js`) | eine Instanz stoppen, die App läuft weiter |
| ☐ | **P** (bei 2+ Instanzen) | Dateiablage `database` (Standard) oder Objektspeicher, **nicht** `filesystem` | Bild über Instanz A hochladen, über Instanz B abrufen |
| ☑ | **P** | *(P18)* **Reproduzierbares Deployment**: Docker-Image (ohne root, schreibgeschützt, ohne Daten/Geheimnisse), Compose-Stack mit Migrationsjob, 2 Instanzen, Caddy, Healthchecks, `restart: unless-stopped`, systemd-Unit | lokal geprüft: Instanzausfall, Prozessabsturz, Docker-Neustart (200 nach 10 s), Update + Rollback ohne Fehler (160/160) – auf dem Zielserver wiederholen |
| ☑ | **P** | *(P18)* **Getrennte Staging-Umgebung** (`CIRUNO_DEPLOYMENT=staging`): erzwingt Pilotbetrieb und Datenbanknamen mit „staging“, eigene Geheimnisse, Passwortschutz der ganzen Seite, `noindex`, Leiste „Staging · Pilot“; der Betrieb lehnt Staging-Datenbanken ab | `phase18-staging.test.js`, `e2e-phase17.mjs`, Docker-Probe |
| ☐ | **P** | *(P18)* Staging auf dem gewählten Hoster aufsetzen (`20_…` Abschnitt 3) und die Docker-Probe dort wiederholen | Protokoll |

## C. PostgreSQL, Rollen, RLS

| | Art | Punkt | Prüfung |
|---|---|---|---|
| ☑ | **P** | App-Rolle ohne Superuser, ohne BYPASSRLS, nicht Tabelleneigentümerin; Anmeldung **direkt** als App-Rolle | `GET /api/team/ops` liefert `rls.enforced: true, hardened: true` |
| ☑ | **P** | Private Kontodaten (`users.contact`, `plz` …) sind für die App-Rolle spaltenweise gesperrt. Die Startprüfung meldet, falls doch lesbar | `phase15-rls.test.js` |
| ☑ | **P** | Getrennte Verbindung für Migrationen (`CIRUNO_MIGRATION_DATABASE_URL`, als Eigentümerin). *(P17: `npm run db:migrate` nutzt sie jetzt ebenfalls – vorher scheiterte das Skript bei korrekt eingeschränkter App-Rolle.)* | Migration läuft; die App-Rolle kann `schema_migrations` nicht ändern (Test); `phase17-auth.test.js` |
| ☑ | **P** | RLS auf 71 von 78 Tabellen, 132 Policies; die 7 Ausnahmen sind begründet und im Test festgeschrieben (`08_DATENBANKRECHTE.md`) | `rls.test.js`, `rls-platform.test.js`, `phase15-rls.test.js` grün |
| ◐ | **P** | Pool-Größe: Instanzen × `CIRUNO_DB_POOL_MAX` + Reserve < `max_connections` | Rechnung im Betriebshandbuch |
| ☐ | O | `pg_stat_statements` aktiv; Abfragen über 500 ms werden protokolliert | Auswertung nach der ersten Pilotwoche |

## D. Sicherung und Wiederherstellung

| | Art | Punkt | Prüfung |
|---|---|---|---|
| ◐ | **P** | **Tägliche Vollsicherung** (`pg_dump -Fc` oder Snapshot des Hosters): 30 Tage aufbewahrt, verschlüsselt, an einem anderen Standort | Sicherung der letzten Nacht vorhanden |
| ◐ | **P** | **Point-in-Time-Recovery** (WAL-Archiv); Ziel: höchstens 5 Minuten Datenverlust | Hoster-Einstellung dokumentiert |
| ◐ | **P** | *(P17: lokal vollständig erprobt – eingeschränkte Rollen, TLS, Vergleich von Schema, Policies und Tabelleninhalten, App-Abläufe auf der Kopie; Protokoll in `16_PHASE17_BERICHT.md`. Auf der Zielumgebung noch zu wiederholen.)* **Wiederherstellungstest** vor dem Pilotstart, danach monatlich: Sicherung in eine leere Datenbank, App starten, Stichprobe (Anmeldung, Ticket, Chat) | Protokoll mit Datum, Dauer und Ergebnis. Lokal geübt: `test/backup.test.js` |
| ☑ | **P** | `SENCON_SECRET` getrennt und sicher aufbewahrt. Ohne ihn sind QR-Codes und Sitzungen nach einer Wiederherstellung ungültig; die Startprüfung erkennt einen falschen Schlüssel | Schlüssel im Tresor, zwei berechtigte Personen |
| ☐ | **P** | Migrationen vor jeder Aktualisierung zuerst auf einer **Kopie** der Pilotdatenbank ausführen | Protokoll |
| ☑ | **P** | *(P18)* `backup.sh` (pg_dump + SHA-256, TLS) und `restore-test.sh` (Prüfdatenbank, Vergleich von Migrationen, Tabellen, Policies, Zeilen); Totalausfall lokal geprobt: Betrieb nach 13 s | Docker-Probe; monatlich auf dem Zielsystem |
| ☑ | **P** | *(P19)* Löschprotokoll außerhalb der Datenbank: Konto- und eigene Inhaltslöschungen; Abgleich beim Start, stündlich und nach Wiederherstellung; kein Löschen/Start ohne gültiges Protokoll | `phase19-deletion-log.test.js` (16 Tests, davon einer S3 gegen lokalen S3-Testserver) |
| ☐ | **P** | *(P19)* Speicher für das Löschprotokoll im Betrieb einrichten: S3-Bucket mit Versionierung + Objektsperre (COMPLIANCE) bei getrenntem Konto, App-Zugang ohne Löschrecht; Test-Bucket mit `CIRUNO_TEST_S3_ENDPOINT` prüfen | **extern**; Testlauf protokolliert |
| ☐ | **P** | *(P19)* `CIRUNO_DELETION_LOG_KEY` erzeugen und getrennt vom Serverschlüssel verwahren (zwei Personen) | Tresor |
| ☐ | **P** | *(P19)* Aufbewahrungsfrist des Löschprotokolls festlegen (mindestens so lang wie die älteste einspielbare Sicherung) | **R** |
| ☐ | O | *(P19, seit P20 optional)* Zentrale Logs aufbewahren und die Zeile `deletion_log_checked` auffindbar halten – zusätzliche Gegenprobe für `restore.sh <dump> <N>` | Logsammlung beim Hoster |
| ☑ | **P** | *(P20)* **Zeuge** des Löschprotokolls: verkürztes, fremdes oder beschädigtes Protokoll wird beim normalen Start, im Betrieb und in `restore.sh` erkannt; Instanz nimmt dann keine Anfragen an (503) | `phase20-loeschschutz.test.js` (7 Tests), Docker-Probe |
| ☐ | **P** | *(P20)* Zweiten S3-Bucket für den Zeugen einrichten: **anderes Konto** als das Protokoll, Versionierung, Objektsperre COMPLIANCE; `CIRUNO_DELETION_LOG_WITNESS` + `…_WITNESS_S3_*` | **extern**; Start ohne Warnung |
| ☐ | **P** | *(P20)* `CIRUNO_DELETION_LOG_MIN_LOCK_DAYS` festlegen (Pflicht im Betrieb; mindestens so lang wie die älteste einspielbare Sicherung) | Entscheidung, **R** |
| ☐ | **P** | *(P20)* Schutzprüfung gegen die echten Buckets: Start der Anwendung im Betriebsmodus ohne `deletion_log_not_immutable`; Testlauf `CIRUNO_TEST_S3_ENDPOINT` gegen Test-Buckets beim Anbieter | **extern**; bisher nur gegen lokalen S3-Testserver geprüft |
| ☐ | **P** | *(P20)* Prüfintervall `CIRUNO_DELETION_LOG_CHECK_SECONDS` festlegen (Standard 3600 s; Staging 300 s) | Entscheidung |
| ☐ | **P** | *(P20)* Alarm auf `deletion_log_check_failed`, `deletion_log_witness_failed`, `deletion_log_overwrite_detected` | Monitoring-Regel |
| ☐ | **P** | *(P20)* Rückfallebenen nach jeder Wiederherstellung prüfen und mit `drop-fallback.sh --drop` löschen; Frist festlegen | Protokoll der Wiederherstellung |
| ☑ | **P** | *(P21, ersetzt Punkt aus P20)* **Moderationsentfernungen im Löschprotokoll** (Beitrag entfernt/abgelehnt, Kommentar, Chatnachricht, Bild-Maßnahme): bleiben nach Einspielen einer alten Sicherung entfernt, ursprüngliche 90/30-Tage-Frist bleibt; Einträge ohne Konto-ID und ohne Begründung | `phase21-moderation-restore.test.js` |
| ☐ | **P** | *(P21)* Nach einer Wiederherstellung: Meldungen, die nach dem Sicherungszeitpunkt bearbeitet wurden, erscheinen wieder als offen (Ziel ist bereits entfernt) – im Moderations-Dashboard abschließen | Protokoll der Wiederherstellung |
| ☑ | **P** | *(P22, ersetzt Punkt aus P21)* **Rollback-Regel technisch erzwungen:** Migration 021 setzt die Untergrenze `phase22`. Ältere Programmstände verweigern den Start gegen diese Datenbank und gegen ein Protokoll mit neuen Eintragsarten. Daten-Rollback nur mit aktuellem Image über `restore.sh` | `phase22-rollback.test.js` (mit Phase-21-Stand); Update-Protokoll |
| ☑ | **P** | *(P22)* **Zustände im Löschprotokoll:** Aussetzen/Freigeben (Community, Veranstaltung, Gruppenangebot), Absage, Ticket-Stornierung und -Weitergabe, Sperren in Community/Chat, Organisationsprüfung, Pause einer Gemeinde. Bleiben nach alter Sicherung bestehen, auch bei zwei Instanzen und gleichzeitigen Anfragen | `phase22-state-restore.test.js` (7 Tests) |
| ☑ | **P** | *(P22)* Fehler behoben: Offene Pilot-Einladungen wurden nach einer Wiederherstellung mit eingeschränkter App-Rolle nicht widerrufen (Migration 022) | `phase22-state-restore.test.js`, `phase22-rollback.test.js` |
| ☐ | **P** | *(P22)* Rollback-Probe auf Staging mit dem vorherigen Image (`CIRUNO_TEST_OLD_CODE=… npm run test:rollback` bzw. Start des alten Images gegen die Staging-Datenbank muss scheitern) | **extern**, Protokoll |
| ☑ | **P** | *(P23, ersetzt die P22-Regel „keine Wiederherstellung während des Einlasses“)* Erfolgreiche Einlass-Scans stehen im Löschprotokoll; eine alte Sicherung macht kein eingelassenes Ticket wieder gültig. Ohne erreichbares Protokoll wird niemand eingelassen (503) | `phase23-checkin-restore.test.js` |
| ☑ | **P** | *(P23)* Nach jedem Abgleich Nachprüfung aller protokollierten Zustände (`stateViolations`); Verstoß → Start verweigert, `status` Exit 2, `restore.sh` gibt den Zugang nicht frei | `phase23-restore-verify.test.js` |
| ☑ | **P** | *(P23)* Rechteentzug (Organisation, Gemeinde, Community, Einlass), Gründungsfreigabe und vom Team entfernte Angebote übersteht eine alte Sicherung | `phase23-rights-restore.test.js`, `docs/phase23/ZUSTANDSUEBERSICHT.md` |
| ☐ | **P** | *(P23)* Nach jeder Wiederherstellung: Alarm `restore_right_kept` prüfen (letzte Inhaberrolle wurde nicht entzogen) und nicht protokollierte Stummschaltungen von Hand nachziehen | Betriebsregel |
| ☐ | **P** | *(P23)* Einlass-Durchsatz mit echtem S3 messen (200 Scans gleichzeitig gegen Staging); erwartet laut Schätzung 7–15 Einlässe/s plattformweit | **extern**, Messprotokoll |
| ☐ | **P** | *(P21)* **Anbieterprüfung** `scripts/s3-provider-check.js --ziel protokoll` und `--ziel zeuge` gegen die echten Buckets: Ergebnis „BESTANDEN“ archivieren (`--json`) | **extern**; nur gegen lokalen S3-Testserver gelaufen |
| ☐ | **P** | *(P21)* Bei STACKIT: Objektsperre COMPLIANCE höchstens 365 Tage – `CIRUNO_DELETION_LOG_MIN_LOCK_DAYS` und Sicherungsfristen darauf abstimmen; Compliance Lock auf Projektebene vorher aktivieren | Anbieterdoku, Entscheidung D1/D2 |
| ◐ | **P** | *(P19)* Wiederherstellung mit `restore.sh` auf dem Zielsystem üben (Zugang gesperrt → Protokoll geprüft → Einspielen → Löschungen → Prüfung → Freigabe) | lokal geprobt (`22_PHASE19_BERICHT.md`); auf dem Zielsystem offen |
| ☑ | **P** | *(P17)* Sicherung **als Eigentümerrolle** (`pg_dump` mit `CIRUNO_MIGRATION_DATABASE_URL`). Mit der App-Rolle bricht sie ab (RLS) – gewollt, keine stillen Teilsicherungen | Betriebsprobe |
| ☐ | **P** | *(P17)* Wiederherstellungs-Ablauf: Rollen vorher anlegen → `pg_restore --single-transaction --exit-on-error` → `npm run db:migrate` (Rechte der App-Rolle) → *(P19)* `deletion-log.js apply --after-restore` + `status` → Start mit **demselben** `SENCON_SECRET` (gelöschte Konten und Inhalte stellt das Löschprotokoll wieder her) | Ablauf in `17_BETRIEBSANLEITUNG.md` Abschnitt 8, `restore.sh` |

## E. Überwachung und Alarme

| | Art | Punkt | Prüfung |
|---|---|---|---|
| ◐ | **P** | Externe Prüfung von `GET /api/health` jede Minute; Alarm nach 2 Fehlschlägen an die Bereitschaft | Testalarm ausgelöst |
| ☑ | **P** | Gemeinsame Betriebsübersicht aller Instanzen: `GET /api/team/ops?hours=24` liefert `shared` | Team sieht die Werte beider Instanzen |
| ☐ | **P** | Alarmregeln: 5xx-Quote über 2 % für 10 min; `db.unavailable` > 0; p95 beim Einlass über 2 s; weniger als 20 % freier Plattenplatz der DB | Regeln beim Hoster bzw. im Monitoring eingetragen |
| ☑ | **P** | *(P18)* Anmeldecodes und Registrierungstoken (vollständige Kontaktangabe) werden nach 2 Tagen, abgelaufene Sitzungen stündlich gelöscht – vorher nie | `phase18-staging.test.js` |
| ☑ | **P** | Logs ohne Personendaten: Versandfehler nur mit gekürzter Adresse (`g***@…`), nie mit Schlüssel oder Code | `ops.test.js`, `phase15-mail.test.js` |
| ☐ | O | Alarm bei gehäuften Versandfehlern (`mail_deliveries.status <> 'sent'`, z. B. mehr als 5 in 15 min) | Abfrage im Monitoring |
| ◐ | O | Logs zentral gesammelt, 14 Tage aufbewahrt | Hoster-Einstellung |

## F. Geheimnisse und E-Mail

| | Art | Punkt | Prüfung |
|---|---|---|---|
| ☑ | **P** | Keine Geheimnisse im Repository und in Sicherungen (`.env`, `data/secret.key` ausgeschlossen; `.env.example` enthält nur Platzhalter) | `git ls-files`; Prüfung der Sicherung |
| ◐ | **P** | `DATABASE_URL`, `CIRUNO_MIGRATION_DATABASE_URL`, `SENCON_SECRET` und `CIRUNO_MAIL_API_KEY` nur im Secret-Store des Hosters bzw. *(P18)* **als Dateien** (`…_FILE`, Docker-Secrets) statt Umgebungsvariablen; `SENCON_SECRET` im Betrieb mindestens 32 Zeichen | Zugriff nur für den Betrieb; `docker inspect` zeigt keine Passwörter |
| ☑ | **P** | *(P18)* **Empfänger-Freigabe** `CIRUNO_MAIL_RECIPIENT_ALLOWLIST`: Staging mit echtem Anbieter startet nur damit; Mails an andere Adressen werden vor dem Anbieteraufruf abgelehnt und protokolliert, Einladungen an Fremde abgewiesen | `phase18-staging.test.js` |
| ◐ | **P** | *(P17: DNS-Prüfung `npm run mail:check -- --dns <domain> --dkim-name <aus der Konsole>` und abgesicherter Einzel-Testversand vorbereitet; Plan für den ersten Versand in `17_BETRIEBSANLEITUNG.md` Abschnitt 7. Code-Mails werden jetzt erst nach dem Speichern verschickt.)* **Echter E-Mail-Versand der Anmeldecodes.** Die Schnittstelle ist fertig (Scaleway/Brevo), ein Anbieter ist noch nicht eingerichtet. Einrichtung: Domain, SPF, DKIM, DMARC, API-Schlüssel nur mit Senderecht (`10_EMAIL.md` Abschnitt 4). **Ohne diesen Versand kein Pilot mit externen Personen** | Testcode kommt an und landet nicht im Spam; `mail_deliveries.status = 'sent'` |
| ◐ | **P** | Datenbankpasswörter mit mindestens 32 Zeichen; Wechsel nach Personalwechsel. *(P18: `init-secrets.sh` erzeugt 48 Zeichen.)* | Protokoll |
| ☐ | O | SMS-Anbieter. Bis dahin funktioniert die Anmeldung im Betrieb nur per E-Mail; die App sagt das ehrlich | – |

## G. Notfallplan (Kurzfassung, Details `05_…` Abschnitt 5)

| Fall | Erste Maßnahme | Verantwortlich |
|---|---|---|
| Datenbank nicht erreichbar | Die App antwortet mit 503; der Einlass zeigt „Keine Verbindung“ und lässt **niemanden** ein. Hoster kontaktieren | Bereitschaft |
| Instanz abgestürzt | automatischer Neustart; die zweite Instanz übernimmt | Hoster |
| Codes kommen nicht an | `mail_deliveries` prüfen (Status, Fehlerart); Anbieterstatus prüfen; im Notfall Anbieter wechseln (`CIRUNO_MAIL_PROVIDER=brevo`, zweiter Adapter ist fertig) | Bereitschaft |
| Datenverlust oder Fehlbedienung | Wiederherstellung (D), Zeitpunkt wählen, Betroffene informieren | Bereitschaft + Produktleitung |
| Verdacht auf Datenleck | Zugänge sperren, Zustand sichern, **72-Stunden-Meldefrist** prüfen (Art. 33 DSGVO) | Datenschutz + Produktleitung |
| Einlass am Veranstaltungstag gestört | zweites Gerät, mobile Daten; Ticketliste **nicht** ausdrucken (kein Offline-Einlass vorgesehen) | Veranstalter + Bereitschaft |
| Termin muss kurzfristig ausfallen (alte Aktivitäten) | Die Anbieterseite kann das **nicht** mehr selbst: Der frühere Knopf hat niemanden informiert und ist entfernt. Das Team informiert die Angemeldeten. Bei neuen Veranstaltungen: „Absagen“ in der Veranstaltungsverwaltung (echt, mit Benachrichtigung) | Team |

## H. Pilot-Daten und -Konten

| | Art | Punkt | Prüfung |
|---|---|---|---|
| ☐ | **P** | **Kontrollierte Testkonten**: eingeladene Erwachsene, Gemeinde-Verwaltung, 2–3 Organisationen, ein Teamkonto je betreuender Person; Einladung je Person über **Team → Pilot-Zugänge** (oder Adresse in `CIRUNO_PILOT_ALLOWLIST`) | Liste der Konten; keine Beispieldaten (`is_seed`) in der Pilotdatenbank |
| ☐ | **P** | Beispieldaten **nicht** einspielen (`POST /api/dev/reset` gibt es außerhalb der Entwicklung nicht) | Datenbank enthält keine Konten mit `is_seed = 1` |
| ☐ | **P** | **Testveranstaltungen**: eine öffentliche, eine Community- und eine private Einladungsveranstaltung, jeweils mit kostenlosen Tickets | Ablauf durchgespielt: erstellen, einreichen, freigeben, veröffentlichen, bestellen, Einlass, Absage |
| ☐ | **P** | **Test mit echten iPhones** nach `11_IPHONE_TESTPLAN.md`, dazu eine Gegenprobe mit Android | Protokoll je Gerät. Hier **nicht** getestet, weil nur Chromium verfügbar ist |
| ☐ | **P** | Kontolöschung und Datenexport einmal mit einem Testkonto durchspielen | Exportdatei geprüft (Abschnitte, keine fremden Namen), Konto gelöscht |
| ☐ | **P** | Ende des Pilots: Was passiert mit den Daten (löschen oder in den Betrieb übernehmen)? Vorher schriftlich festlegen. *(P22: Konzept mit drei Wegen, Ablauf und offenen Fristen in `docs/phase22/PILOTENDE_KONZEPT.md`; Entscheidungen D10–D12)* | Entscheidung |
| ☑ | **P** | *(P23, D13 umgesetzt)* Community-Gründung im Pilot nur durch das CIRUNO-Team und vom Team ausdrücklich freigegebene Organisationen (API, Oberfläche und RLS-Richtlinie, Migration 023); Freigabe widerrufbar, begründet, im Verlauf und im Löschprotokoll | `phase23-community-creation.test.js`, `e2e-communities.mjs` |

## I. Freigabe-Kriterien „Pilot darf starten“

1. Alle **P**-Punkte in A bis F und H sind erledigt (☑ oder beim Hoster bzw. Anbieter nachweislich eingerichtet).
2. Die vollständige Regression auf dem ausgelieferten Stand ist grün: API, Browser, Last, Sabotage.
3. Die Blocker-Punkte des iPhone-Testplans sind bestanden: A1, A6, E3, E6, E7, E8, E9 (55 Punkte insgesamt, Stand Phase 17).
4. Der Notfallplan G ist an alle Beteiligten verteilt.

## J. „Öffentlicher Betrieb“: bewusst nicht Teil dieser Liste

Den öffentlichen Betrieb schaltet nur eine ausdrückliche Entscheidung der Produktleitung frei; danach werden beide Variablen gesetzt (B). Voraussetzungen, die heute fehlen und über den Pilot hinausgehen:
- rechtlich geprüfte Texte;
- Aufbewahrungsfristen;
- ein Jugendschutzkonzept, falls Minderjährige zugelassen werden sollen (heute gesperrt);
- echte Serverfunktionen anstelle der Vorschau-Seiten;
- Lasttest auf der Zielumgebung.

> Phase 16 (23.12.2026): Hosting-/E-Mail-Vergleich und Einrichtungsvorlage in `12_PILOT_HOSTING_EMAIL.md`, Testplan,
> Moderations- und Schutzkonzept in `13_PILOT_KONZEPT.md`, Angaben und Rechtstexte in `14_PILOT_ANGABEN_RECHTSTEXTE.md`.
