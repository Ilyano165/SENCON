# Phase 20 – Produktionssicherheit und Betriebsfreigabe

Stand: 28.12.2026. Alle Änderungen sind lokal; letzter Commit unverändert `3a127e7`. Kein Deployment, keine
Veröffentlichung, keine Git-Operationen.

Kennzeichnung: **bestanden** (technisch geprüft) · **nicht getestet** · **offen** · **R** (rechtlich zu prüfen) ·
**extern** (beim Hoster/Anbieter einzurichten). Keine Angabe in diesem Bericht ist rechtlich geprüft.

---

## 1. Ausgangslage

- Ausgangssicherung vor allen Änderungen: `/root/SENCON-Sicherungen/ciruno-vor-phase20-20261228-1525.tar.gz`
  (Prüfsumme in `.sha256` daneben, geprüft). Ältere Sicherungen sind unverändert.
- Git-Stand bei Beginn: 80 Einträge in `git status` (45 geänderte versionierte Dateien, +1975/−701 Zeilen; neue
  Ordner u. a. `deploy/`, `docs/architektur/`, `prototype/server/`, `prototype/test/`). Alle Arbeitsstände der Phasen 5–20
  sind weiterhin **nur lokal und in den Sicherungsarchiven** vorhanden.
- PostgreSQL war zu Beginn der Sitzung gestoppt und wurde gestartet.

## 2. Kernbefund: Warum ein verkürztes Löschprotokoll beim normalen Start nicht erkannt wurde

Eine Instanz verglich das Protokoll beim Start nur mit der Tabelle `account_deletions` **ihrer eigenen Datenbank**.
Nach dem Einspielen einer alten Sicherung kennt diese Datenbank die jüngsten Einträge nicht. Fehlt im Protokoll genau
dieses Ende (abgeschnitten, auf einen alten Stand zurückgesetzt, falscher Speicherort), sind Kette und Signaturen
des **Rests** trotzdem gültig – nichts fällt auf, und das gelöschte Konto ist wieder da. Die Gegenprobe in
`restore.sh` (Mindestanzahl `N` von Hand aus den Logs) schützte nur die Wiederherstellung mit dem Skript, nicht einen
normalen Start und nicht einen Start nach einer Wiederherstellung beim Hoster (PITR).

Der neue Test `Kernfall` zeigt beides: **ohne** Zeugen kommt das Konto zurück (dokumentierte alte Lücke), **mit**
Zeugen verweigert die Instanz den Start („Löschprotokoll verkürzt: Der Zeuge bestätigt 3 Einträge, das Protokoll hat
nur 2“).

## 3. Umgesetzte Änderungen

### 3.1 Zeuge: unabhängige Mindestanzahl und Prüfsumme (Architekturentscheidung)

Nach jedem Protokolleintrag schreibt die Anwendung einen **signierten Kontrollpunkt** an einen **zweiten Speicherort**
(`CIRUNO_DELETION_LOG_WITNESS`): `{log, seq, hash, at, mac}` – laufende Nummer und Hash des Protokollendes, HMAC mit
dem Protokollschlüssel. **Keine** Konto-IDs, keine Kontaktdaten.

Beim Laden muss das Protokoll
- mindestens bis zum neuesten Kontrollpunkt reichen (sonst `incomplete`),
- an dieser Stelle **denselben** Hash haben (sonst `mismatch`, z. B. ausgetauschtes Protokoll),
- dieselbe Protokoll-ID haben (fremder Zeuge).

Ein beschädigter oder gefälschter Kontrollpunkt (Signatur falsch) bricht ab. Ein **leerer** Zeuge bei einem
Protokoll mit mehr als einem Eintrag wird abgelehnt – außer beim einmaligen Neuanlegen mit
`CIRUNO_DELETION_LOG_WITNESS_BOOTSTRAP=1`. Zeuge und Protokoll am selben Ort werden abgelehnt.

Fällt der Zeuge beim Schreiben aus, bleibt die Löschung trotzdem wirksam (sie steht im Protokoll); es gibt einen
Alarm (`deletion_log_witness_failed`), und der nächste Abgleich zieht den Zeugen nach.

**Warum dieser Weg:** Verglichen wurden (a) Mindestanzahl von Hand aus den Logs (bisher; fehleranfällig, wirkt nicht
beim normalen Start), (b) Zähler in einer zweiten Datenbank (zusätzlicher Dienst, eigene Sicherung, gleiches Problem
beim Zurückspielen), (c) Kontrollpunkte in einem zweiten Objektspeicher mit Objektsperre (gewählt). (c) braucht
keinen zusätzlichen Dienst, ist mit derselben S3-Schnittstelle umgesetzt, hat keinen Personenbezug und ist selbst
durch Versionierung und Objektsperre gegen Zurücksetzen geschützt. Ein Angreifer müsste beide Speicher bei zwei
getrennten Konten manipulieren, und im Modus COMPLIANCE kann auch der Kontoinhaber gesperrte Versionen nicht vor
Fristablauf löschen.

### 3.2 Objektspeicher: Schutzprüfung beim Start

Die Anwendung liest für Protokoll und Zeugen bei S3 die Versionierung (`?versioning`), die Objektsperre
(`?object-lock`: Modus, Frist) und prüft **bedingtes Schreiben** praktisch (Probeobjekt
`conditional-write-probe.json` zweimal schreiben; der zweite Versuch muss mit 412/409 scheitern – sonst könnten zwei
Instanzen denselben Eintrag überschreiben).

- **Betrieb** (`CIRUNO_DELETION_LOG_REQUIRE_IMMUTABLE`, Standard an): kein Start, wenn eines fehlt, die Sperre nicht
  COMPLIANCE ist oder die Frist unter `CIRUNO_DELETION_LOG_MIN_LOCK_DAYS` liegt. Diese Angabe ist im Betrieb Pflicht;
  der Wert ist **nicht** festgelegt (Abschnitt 8).
- **Staging/Entwicklung:** nur Warnung `deletion_log_not_immutable` (Verzeichnis-Speicher kann keine Objektsperre).
- Geprüft gegen einen lokalen S3-Testserver (moto) mit vier Buckets (COMPLIANCE 30 Tage, GOVERNANCE, ohne
  Versionierung, Zeugen-Bucket). **Nicht getestet** bei einem echten Anbieter (**extern**).

### 3.3 Sperre im laufenden Betrieb

Jede Instanz prüft das Protokoll zusätzlich alle `CIRUNO_DELETION_LOG_CHECK_SECONDS` (neu, Standard 3600, mindestens
30; Staging-Vorgabe 300). Schlägt die Prüfung fehl, antwortet die Instanz auf **jede** Anfrage mit 503
`deletion_log_unavailable` – auch `/api/health`, damit Proxy und Uptime-Prüfung sie aus dem Verkehr nehmen – und
schließt offene Chat-Verbindungen. Nach der Reparatur gibt sie sich beim nächsten erfolgreichen Abgleich selbst frei.

### 3.4 Schlüsselrotation

`CIRUNO_DELETION_LOG_KEY_PREVIOUS(_FILE)` (Liste): ältere Schlüssel **nur zum Prüfen**. Neue Einträge und
Kontrollpunkte werden mit dem aktuellen Schlüssel signiert. Ohne den alten Schlüssel startet nichts, solange Einträge
mit ihm signiert sind.

### 3.5 Wiederherstellung

- **Offene Ticket-Weitergaben** aus der Sicherung werden nach der Wiederherstellung ungültig (vorher blieben sie
  annehmbar).
- `restore.sh`:
  - prüft gegen den Zeugen; die Mindestanzahl `N` ist nur noch eine **zusätzliche** Gegenprobe (optional);
  - bricht ab, wenn kein Kontrollpunkt vorhanden ist;
  - zeigt den Grund eines Abbruchs an (vorher verschluckt) und meldet ihn nur einmal (vorher dreifach);
  - **Rückfallebene** `ciruno_staging_vor_restore_<zeit>` wird für die App gesperrt (`REVOKE ALL … FROM PUBLIC,
    ciruno_app`) und kommentiert;
  - die neue Datenbank bekommt wieder `REVOKE ALL FROM PUBLIC` + `GRANT CONNECT` nur für `ciruno_app` (**Fehler aus
    Phase 19**: fehlte, jede Rolle hätte sich verbinden können).
- Neu `deploy/staging/drop-fallback.sh`: Rückfallebenen mit Größe anzeigen und gezielt löschen (nur Namen nach dem
  festen Muster).

### 3.6 Konfiguration und Deployment

- `config.js`: Zeuge, Bootstrap, Schutzprüfung, Mindestfrist, Prüfintervall, vorherige Schlüssel, inklusive
  Plausibilitätsprüfungen (Zeuge Pflicht im Betrieb, nicht derselbe Ort, https im Betrieb, Frist als ganze Zahl).
- `compose.yaml`: Volume `deletionwitness`, `CIRUNO_DELETION_LOG_WITNESS`, `CIRUNO_DELETION_LOG_CHECK_SECONDS`.
- `Dockerfile`: Verzeichnis für den Zeugen mit Rechten 750.
- `.env.example`: alle neuen Variablen, ohne Werte.

### 3.7 Testumgebung

- Testreste: `test/helpers.js` löschte die Arbeitsordner der Testserver nie. In `/tmp` lagen rund 7.900 Ordner und
  auf dem Datenbankserver über 180 Test-Datenbanken aus abgebrochenen Läufen. Behoben (Arbeitsordner werden am Ende
  gelöscht) und aufgeräumt; der Testlauf hinterlässt nachweislich keine Reste mehr.

### Geänderte und neue Dateien in Phase 20

| Datei | Art |
|---|---|
| `prototype/server/deletion-log.js` | Zeuge, Schlüsselring, Schutzprüfung (`protection()`) |
| `prototype/server/modules/deletions.js` | `syncWitness`, `checkStores()`, Weitergaben nach Wiederherstellung |
| `prototype/server/api.js` | Startprüfung, Sperre (503), Prüfintervall |
| `prototype/server/config.js` | neue Variablen und Prüfungen |
| `prototype/scripts/deletion-log.js` | `verify` meldet den Kontrollpunkt |
| `prototype/test/phase20-loeschschutz.test.js` | **neu**, 7 Tests |
| `prototype/test/phase19-deletion-log.test.js` | Konfigurationstest um die neuen Pflichten **erweitert** (nichts entfernt) |
| `prototype/test/phase15-mail.test.js`, `phase16-pilot.test.js`, `phase17-auth.test.js`, `phase18-staging.test.js` | Betriebs-Konfigurationen der Tests um Zeuge und Mindestfrist ergänzt (sonst verweigert der neue Start zu Recht) |
| `prototype/test/helpers.js` | Testreste |
| `prototype/package.json` | Phase-20-Test in `npm test` |
| `prototype/Dockerfile`, `prototype/.env.example` | Zeuge |
| `deploy/staging/compose.yaml`, `restore.sh`, **`drop-fallback.sh` (neu)** | siehe 3.5 |
| `docs/architektur/06_PILOT_CHECKLISTE.md`, `17_BETRIEBSANLEITUNG.md`, `20_DEPLOYMENT_ANLEITUNG.md`, `21_DATENSPEICHERUNG_UND_DATENSCHUTZ.md` | aktualisiert |
| `docs/phase20/PHASE20_BERICHT.md` | dieser Bericht |

Keine neue Migration; keine angewandte Migration verändert (weiterhin 001–019).

## 4. Löschkonzept: was bei welcher Löschart geschieht

„Entfernt“ = Daten gelöscht bzw. geleert. „Anonymisiert“ = Datensatz bleibt, Personenbezug (`NULL`) entfernt.
„Aufbewahrt“ = bleibt unverändert. **LP** = steht im Löschprotokoll und wirkt deshalb auch nach dem Einspielen einer
alten Sicherung.

| Löschart | Was geschieht (Code-Stand) | Nach Einspielen einer alten Sicherung | Offen / R |
|---|---|---|---|
| **Kontolöschung** (selbst oder durch das Team) | Konto, Profil, Sitzungen, Anmeldungen, Mitgliedschaften, Folgen, Benachrichtigungen, Likes, gespeicherte Beiträge, Aufrufe, Blockierungen, Credits, Aktivitätsereignisse: **entfernt** (CASCADE, 23 Tabellen). Beiträge, Kommentare, Chatnachrichten, Meldungen, Einsprüche, Bestellungen, Zahlungsvorgänge, Verwaltungsverläufe: **anonymisiert** (Autor/Käufer `NULL`, 33 Spalten). Tickets: storniert, Inhaber `NULL`, QR ungültig. Offene Bild-Uploads: entfernt. | **LP** – wird erneut angewandt; Sitzungen und Zugänge aller Personen ungültig | Ob anonymisierte Texte stehen bleiben dürfen (**R**, Art. 17). Gruppenkonten mit bestätigten Abholungen: Löschung durch `pickups.user_id` blockiert (bekannt seit Phase 14, Team-Verfahren). Einladungen (`pilot_invites`) mit E-Mail bleiben (**offen, R**). |
| **Eigener Beitrag gelöscht** | Text, Titel, Link, Bilder, Likes, gespeicherte, Aktivitätsereignisse: **entfernt**; Kommentare darunter geleert. Datensatz bleibt als „gelöscht“ (Platzhalter). | **LP** (`post:<id>`) – erneut gelöscht | – |
| **Eigener Kommentar gelöscht** | Text geleert, Aktivitätsereignisse entfernt | **LP** (`comment:<id>`) | – |
| **Eigene Chatnachricht gelöscht** | Text, Bearbeitungsverlauf, Bilder: **entfernt**. Ausnahme: offene Meldung → im Chat sofort weg, Text bis 90 Tage ab Löschung für die Meldung **aufbewahrt** | **LP** (`chat:<seq>`), Frist ab ursprünglichem Löschzeitpunkt | 90-Tage-Frist (**R**) |
| **Moderationsentfernung** (Beitrag, Kommentar, Chat) | sofort unsichtbar; Inhalt 90 Tage **aufbewahrt** (Meldungsbearbeitung), danach geleert samt Bildern | **nicht im LP**: Ist die Sicherung älter als die Entfernung, ist der Inhalt wieder sichtbar; eine zugehörige Meldung ist dann wieder offen | **Bewusstes Restrisiko**, Entscheidung offen (Abschnitt 8, D3) |
| **Community/Veranstaltung ausgesetzt** | Status, kein Löschen; Einspruch kann aufheben | aus der Sicherung (ggf. alter Status) | gewollt nicht im LP (umkehrbar) |
| **Bilder und Uploads** | Datenbankmodus: Bytes in `media`, mit dem Inhalt entfernt. Dateisystemmodus: Datei nach COMMIT gelöscht, verwaiste Dateien entfernt | Datenbankmodus: über LP mit dem Inhalt. Dateisystemmodus: Datensatz kommt zurück, Datei fehlt (Bild nicht anzeigbar, kein Datenleck) | Betrieb mit mehreren Instanzen: Datenbankmodus vorgeschrieben |
| **Sitzungen** | abgelaufene stündlich entfernt; bei Kontolöschung entfernt | **alle** nach der Wiederherstellung ungültig | – |
| **Anmeldecodes, Registrierungstoken** | nach 2 Tagen entfernt | alle ungültig | – |
| **Einladungslinks** (Pilot, Mitarbeit, Community) | Ablauf/Widerruf | offene alle ungültig | Pilot-Einladungen ohne Löschfrist (**offen, R**) |
| **Ticket-Weitergaben** | offen/angenommen/zurückgezogen | *(P20)* offene ungültig | – |
| **Tickets, Bestellungen, Einlassprotokolle** | keine automatische Löschung; bei Kontolöschung anonymisiert | aus der Sicherung, Kontobezug über LP entfernt | Aufbewahrungsfrist (**R**, Geschäftsunterlage?) |
| **Benachrichtigungen** | keine automatische Löschung; bei Kontolöschung entfernt | über LP | Frist (**offen**) |
| **Zustellprotokoll E-Mail** | nur gekürzte Adresse + HMAC; keine Löschung | aus der Sicherung | Vorschlag 90 Tage (**offen, R**) |
| **Sicherungen** | Aufbewahrung beim Hoster/als Datei | – | Fristen (**R**); LP muss mindestens so lange bestehen wie die älteste einspielbare Sicherung |
| **Rückfallebene nach Wiederherstellung** | gesperrt, bis `drop-fallback.sh --drop` | enthält alle Daten bis zur Wiederherstellung | Löschfrist festlegen (**offen**, Vorschlag ≤ 7 Tage) |
| **Löschprotokoll und Zeuge** | nur anhängen; keine Löschung | eigene Wiederherstellung (Versionierung/Objektsperre) | Aufbewahrung und Rechtsgrundlage (**R**) |
| **Technische Logs** | ohne Namen, Adressen, Codes, Inhalte (geprüft: DB-URL maskiert, Empfänger maskiert, Eingabewerte aus DB-Fehlern entfernt). Caddy: IP-Adressen und Pfade | – | Aufbewahrung, IP-Kürzung (**R**) |

## 5. Betriebsbereitschaft

| Bereich | Stand | Nachweis |
|---|---|---|
| Sicherung und Wiederherstellung | **bestanden** (lokal): `backup.sh`, `restore.sh` mit Zeugen, Rückfallebene, wiederholte Wiederherstellung | Docker-Probe 6.2 |
| Monitoring, Alarmierung | Ereignisse vorhanden (`deletion_log_check_failed`, `…_witness_failed`, `…_overwrite_detected`, `db_connection_lost`, `realtime_unavailable`, Betriebsübersicht `/api/team/ops`); Alarmregeln **extern** | Logs der Probe |
| Datenbankrechte, RLS | unverändert aus Phase 13–15 (App-Rolle ohne BYPASSRLS, RLS auf allen Tabellen mit Ausnahmen laut Rechte-Tabelle); *(P20)* Datenbank-Rechte nach Wiederherstellung korrigiert | Regression |
| TLS, Reverse Proxy | Caddy aus Phase 18; lokal mit interner CA; echte Zertifikate **nicht getestet** (keine Domain) | Phase 18 |
| Geheimnisse | Docker-Secrets-Dateien, nicht im Image, nicht in Sicherungen. Rotation: Löschprotokoll-Schlüssel **bestanden** (Test); `SENCON_SECRET` nur bewusst mit `CIRUNO_ACCEPT_NEW_SECRET=1` (macht Sitzungen und QR-Codes ungültig); Datenbankpasswörter manuell (**nicht getestet**) | Tests 5, Phase 13 |
| E-Mail, Zustellfehler | Versand vorbereitet, **nicht aktiviert**; Annahmefehler werden protokolliert (gekürzt). **Bounces** (spätere Unzustellbarkeit) werden nicht verarbeitet (**offen**) | Phase 15/17 |
| Rate Limits, Mehrinstanz | datenbankgestützt, gelten über Prozesse hinweg; zwei Instanzen ohne Überverkauf/Doppeleinlass; Echtzeit über zwei Prozesse | `db.test.js`, `release.test.js`, `realtime.test.js` |
| Datenbankausfall | **bestanden**: 503 während des Ausfalls, automatisch 200 9 s nach dem Neustart, keine Neustarts der App nötig | Docker-Probe 6.2 |
| Protokollierung ohne Personendaten | geprüft (Abschnitt 4, letzte Zeile) | Code-Durchsicht, `ops.test.js` |
| Notfall- und Wiederanlaufplan | `17_BETRIEBSANLEITUNG.md`, `20_DEPLOYMENT_ANLEITUNG.md` Abschnitt 6 aktualisiert; auf dem Zielsystem **nicht getestet** | – |

## 6. Datenschutz-Übersicht

Datenarten, Speicherorte, Zugriff und Aufbewahrung je Tabelle: `docs/architektur/21_DATENSPEICHERUNG_UND_DATENSCHUTZ.md`
(Abschnitte 1–2, in Phase 20 um Zeugen und Rückfallebene ergänzt). Löschverhalten je Löschart: Abschnitt 4 oben.
Export (Art. 15): persönlicher Export über `/api/me/export`, 34 Bereiche, ohne Daten Dritter (Gegenseiten, Personen
in Feldern `*_by`/`*_to`, Geheimnisse) – unverändert aus Phase 14/15, Tests in der Regression bestanden.

**Offene rechtliche Entscheidungen (R)** – nichts davon ist hier entschieden:
1. Rechtsgrundlage und Aufbewahrungsdauer des Löschprotokolls und des Zeugen.
2. Aufbewahrungsfristen: Sicherungen, Tickets/Bestellungen/Einlass, Zustellprotokoll, Pilot-Einladungen,
   Benachrichtigungen, technische Logs (inkl. IP-Adressen im Proxy).
3. Ob Inhalte nach einer Kontolöschung anonymisiert stehen bleiben dürfen.
4. 90-Tage-Aufbewahrung moderierter und gemeldeter Inhalte.
5. Hinweis in der Datenschutzerklärung zu Sicherungen und Löschprotokoll.
6. Verantwortlichkeit gegenüber der Partnergemeinde (Auftragsverarbeitung oder gemeinsame Verantwortung).

## 7. Testergebnisse (endgültiger Code-Stand)

Code-Hash während der Regression `16c640747df955ca` (vorher und nachher gleich). Danach geändert: nur
`test/helpers.js` (Aufräumen) – Phase-19-Tests danach erneut 15/15 bestanden.

| Suite | Ergebnis |
|---|---|
| API (`npm test`, inkl. S3 gegen lokalen Testserver) | **222 / 222**, 0 übersprungen |
| davon Phase 20 (`phase20-loeschschutz.test.js`) | 7 / 7 |
| Last (`test:load`) | 1 / 1 |
| Skalierung (`test:scale`, große Datenbank) | 2 / 2 |
| Browser: 14 Suiten (Desktop + Mobil, Chromium) | **208 / 208** Prüfungen |
| Sabotage (auf einer Kopie, 7 absichtlich eingebaute Fehler) | **7 / 7 erkannt**; Kopie danach identisch, entfernt |
| Docker-Probe Staging (echte Container, 2 Instanzen, Caddy, TLS intern) | siehe 6.2, alle bestanden |

Hinweis zur Browser-Grundsuite (`test:e2e`): Im Gesamtlauf schrieb sie keine Ergebniszeile; einzeln auf demselben
Code-Stand: 28 / 28. Die Ursache des fehlenden Protokolls im Gesamtlauf habe ich nicht weiter untersucht.

**Übersprungen:** keine Tests übersprungen. Ohne S3-Testserver überspringen sich zwei S3-Tests selbst (Phase 19 und
20); in diesem Lauf war er gestartet. **Nicht getestet:** echte S3-Anbieter, echte Domain/Zertifikate, echter
E-Mail-Versand, echte iPhones, Zielserver.

### 7.1 Sabotageprüfungen

| # | Eingebauter Fehler | Erkannt durch |
|---|---|---|
| S1 | Zeugenprüfung beim Laden abgeschaltet | Kernfall, Zeuge beschädigt/fremd |
| S2 | 503-Sperre ignoriert | Laufender Betrieb |
| S3 | Zeuge wird im Abgleich nicht nachgezogen | Zeugenausfall, Bootstrap |
| S4 | nur der aktuelle Schlüssel prüft | Schlüsselrotation |
| S5 | Ticket-Weitergaben nach Wiederherstellung nicht ungültig | Weitergaben-Test |
| S6 | Schutzprüfung der Speicher beim Start übersprungen | Objektspeicher-Test |
| S7 | Fehlgeschlagene Laufzeitprüfung sperrt nicht | Laufender Betrieb |

### 7.2 Docker-Probe (lokal, Wegwerf-Geheimnisse, danach entfernt)

1. Drei Probekonten mit Sitzung und offenem Upload; Sicherung B0; Konto A gelöscht; Sicherung B1; Konto B gelöscht.
2. **Protokollende entfernt, `restore.sh B0` ohne Mindestanzahl:** Abbruch in Schritt 2 („Zeuge bestätigt 3
   Einträge, das Protokoll hat nur 2“), Zugang gesperrt (keine Antwort), Datenbank nicht angefasst.
3. **Vollständig, `restore.sh B0`:** 10 s; A und B samt Uploads gelöscht, C vorhanden, 0 Sitzungen, Zugang 200.
4. **Dieselbe Sicherung erneut** (mit Gegenprobe `N=3`): erfolgreich, Ergebnis gleich.
5. **Rückfallebenen:** für `ciruno_app` gesperrt; neue Datenbank ohne PUBLIC-Rechte; `drop-fallback.sh` listet und
   löscht.
6. **Protokolleintrag im laufenden Betrieb verändert:** nach 16 s antworten beide Instanzen über den Proxy mit 503,
   Alarm `deletion_log_check_failed`; nach Reparatur nach 34 s wieder 200.
7. **Datenbank gestoppt:** 503; nach dem Start nach 9 s wieder 200, ohne Neustart der App.

## 8. Verbleibende Risiken (bewusst, mit Begründung)

| # | Risiko | Warum vertretbar / was es begrenzt | Schwere |
|---|---|---|---|
| R1 | **Moderationsentfernungen** stehen nicht im Löschprotokoll; eine alte Sicherung macht entfernte Inhalte wieder sichtbar | Betrifft Inhalte, die bis zur Entfernung ohnehin für die Community sichtbar waren; keine Kontodaten. Ging die Entfernung auf eine Meldung zurück, ist diese nach der Wiederherstellung wieder offen und erscheint im Moderations-Dashboard (direkte Entfernungen ohne Meldung erscheinen dort nicht). Entscheidung D3 offen. Gegenmaßnahme bis dahin: Moderation prüft nach jeder Wiederherstellung die offenen Meldungen (Checkliste). | mittel |
| R2 | Bearbeitungen und Einstellungsänderungen nach dem Sicherungszeitpunkt gehen verloren (z. B. Sichtbarkeit wieder öffentlich) | betrifft keine Löschungen; Personen werden zur Neuanmeldung gezwungen und sehen ihren Stand. Protokollierung von Einstellungen wäre ein eigenes Vorhaben | mittel |
| R3 | **Staging:** Protokoll und Zeuge auf demselben Server ohne Objektsperre | Staging enthält nur Testdaten; schützt gegen Fehler, nicht gegen jemanden mit Server-Zugang. Im Betrieb erzwingt der Start getrennte S3-Speicher mit COMPLIANCE | gering (Staging) |
| R4 | S3-Verhalten (Objektsperre, bedingtes Schreiben) nur gegen lokalen Testserver geprüft | Die Schutzprüfung beim Start lehnt einen Anbieter ab, der bedingtes Schreiben ignoriert oder keine Sperre meldet; vor dem Pilot mit Test-Bucket beim Anbieter prüfen | mittel bis zur Prüfung |
| R5 | Zwischen zwei Laufzeitprüfungen arbeitet eine Instanz mit einem inzwischen manipulierten Protokoll weiter | Löschen schreibt an das geprüfte Ende (bedingtes Schreiben); Intervall einstellbar; Start und `restore.sh` prüfen immer | gering |
| R6 | Wer beide Speicher **und** den Schlüssel kontrolliert, kann das Protokoll konsistent kürzen | getrennte Konten, Objektsperre COMPLIANCE (auch Kontoinhaber kann vor Fristablauf nicht löschen), Schlüssel bei zwei Personen | gering |
| R7 | `CIRUNO_DELETION_LOG_WITNESS_BOOTSTRAP=1` bleibt versehentlich gesetzt | wirkt nur bei leerem Zeugen; im Betrieb ist der Zeuge durch Objektsperre nicht leerbar. Checkliste: Variable sofort entfernen | gering |
| R8 | Dateisystemmodus für Bilder: nach Wiederherstellung fehlen Dateien | kein Datenleck, nur fehlende Bilder; im Mehrinstanzbetrieb ohnehin Datenbankmodus Pflicht | gering |
| R9 | E-Mail-Bounces werden nicht verarbeitet | Versand im Pilot nur an eingeladene Personen; Annahmefehler werden erkannt | gering im Pilot |
| R10 | Gruppenkonten mit bestätigten Abholungen lassen sich nicht automatisch löschen | bekannt, Team-Verfahren | gering |

Kein **kritisches** technisches Risiko ist offen: Die in Phase 19 verbliebene Lücke (verkürztes Protokoll beim
normalen Start) ist behoben, die beiden neu gefundenen Fehler (Weitergaben, Datenbankrechte nach Wiederherstellung)
ebenso. R1 und R2 sind keine technischen Fehler, sondern Produkt- und Rechtsentscheidungen.

## 9. Gefundene und behobene Fehler

1. Verkürztes Löschprotokoll beim normalen Start unerkannt (Abschnitt 2) – **behoben** (Zeuge).
2. Offene Ticket-Weitergaben überlebten eine Wiederherstellung – **behoben**.
3. `restore.sh` (Phase 19): neue Datenbank ohne `REVOKE ALL FROM PUBLIC` – **behoben**.
4. Rückfallebene blieb für die App verbindbar – **behoben** (gesperrt).
5. `restore.sh`: Grund eines Abbruchs nicht angezeigt, Abbruchmeldung dreifach – **behoben**.
6. Laufzeitprüfung nur stündlich, nicht einstellbar und ohne Sperre – **behoben**.
7. Testreste: Arbeitsordner nie gelöscht, Test-Datenbanken aus abgebrochenen Läufen – **behoben** und aufgeräumt.

## 10. Offene Entscheidungen (von Ihnen)

| # | Entscheidung | Meine Empfehlung |
|---|---|---|
| D1 | Speicher für Protokoll **und** Zeugen im Betrieb | zwei Scaleway-Buckets in **zwei getrennten Konten** (oder Protokoll bei Scaleway, Zeuge bei einem zweiten Anbieter mit Objektsperre und bedingtem Schreiben) |
| D2 | `CIRUNO_DELETION_LOG_MIN_LOCK_DAYS` | mindestens die längste Aufbewahrung einer einspielbaren Sicherung plus Puffer (bei 30 Tagen Sicherungen z. B. 35) – hängt an der Rechtsfrage 2 |
| D3 | Moderationsentfernungen ins Löschprotokoll? | ja, als eigener Eintragstyp (Beitrag, Kommentar, Chat). Einsprüche gibt es heute nur für Communities und Veranstaltungen; falls später Einsprüche gegen entfernte Beiträge kommen, braucht es einen Gegeneintrag. Erst nach Klärung der 90-Tage-Frist umsetzen |
| D4 | Prüfintervall im Betrieb | 300 s (Kosten: ca. 12 Listen-/Leseanfragen pro Stunde und Instanz) |
| D5 | Frist zum Löschen von Rückfallebenen | spätestens 7 Tage nach erfolgreicher Prüfung |
| D6 | Wer verwahrt `CIRUNO_DELETION_LOG_KEY` und `SENCON_SECRET` | zwei benannte Personen, getrennter Tresor |
| D7 | Aufbewahrungsfristen (Abschnitt 6) | rechtlich klären lassen |

## 11. Voraussetzungen für einen geschlossenen Pilotbetrieb

**Technisch erledigt (lokal geprüft):** Löschprotokoll mit Zeugen, Sperre bei Fehlern, Wiederherstellung mit
Rückfallebene, Mehrinstanz, Datenbankausfall, Regression, Sabotage.

**Extern einzurichten:**
1. EU-Hoster mit AV-Vertrag; Betriebsanleitung dort einmal vollständig durchspielen, inklusive `restore.sh`.
2. Zwei S3-Buckets mit Versionierung und Objektsperre COMPLIANCE in getrennten Konten; Test
   `CIRUNO_TEST_S3_ENDPOINT` gegen Test-Buckets des Anbieters; Start ohne `deletion_log_not_immutable`.
3. Domain, TLS-Zertifikate, DNS (SPF, DKIM, DMARC), Mailanbieter; erster Testversand nur nach Ihrer Freigabe.
4. Alarmregeln auf die Ereignisse aus Abschnitt 5 und auf `/api/health`.
5. Zwei echte iPhones für den Testplan.

**Zu entscheiden / rechtlich zu prüfen:** D1–D7, Rechtsfragen 1–6, echte Kontaktangaben und Rechtstexte, benannte
Personen für Bereitschaft, Moderation und Datenschutz.

**Nicht getestet:** alles auf einem echten Server, mit echter Domain, echtem S3-Anbieter, echtem Mailversand und
echten Geräten.

**Einschätzung:** Technisch ist der Stand für einen geschlossenen Pilot mit eingeladenen Erwachsenen geeignet,
sobald die externen Punkte 1–4 eingerichtet und dort geprüft sind. Ohne Punkt 2 würde der Betriebsmodus bewusst nicht
starten.
