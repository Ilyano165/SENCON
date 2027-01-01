# Phase 15 – Pilot-Readiness und letzte Produktlücken: Abschlussbericht

Stand: 22.12.2026. Alle Änderungen sind lokal, **nicht committet, nicht gepusht**. Der letzte Commit ist weiterhin `3a127e7`.

Kennzeichnung im Bericht: **✔ technisch umgesetzt und getestet** · **◐ vorbereitet, extern einzurichten** · **✖ nicht getestet** · **(R) rechtlich zu prüfen** · **offen**

## 1. Überblick

| Auftrag | Ergebnis | Status |
|---|---|---|
| §1 Datenbankrechte | RLS auf 70 von 77 Tabellen. Neu geschützt: Konten (spaltenweise), Profile, Medien, Meldungen, Einsprüche, Verläufe, Credits, Zahlungen, Anmeldetabellen, Zustellprotokoll. 7 begründete Ausnahmen. Vollständige Tabelle in `08_DATENBANKRECHTE.md` | ✔ |
| §2 Datenexport | Namen Dritter in Benachrichtigungen werden entfernt; Format 2 mit Inhaltsverzeichnis und Beschreibungen; Tests für alle geforderten Fälle | ✔ / (R) Umfang |
| §3 Drei Attrappen | Link kopieren, Kalenderdatei (ICS) und Route funktionieren echt (Abschnitt 4) | ✔ (Chromium) / ✖ iPhone |
| §4 E-Mail | austauschbare Versandschnittstelle (Scaleway, Brevo, Entwicklung, keiner); Zustellprotokoll ohne Inhalt; Anbietervergleich; Einladungslinks zusätzlich gegen gleichzeitige Annahme gesichert (`10_EMAIL.md`) | ✔ Code / ◐ Anbieter |
| §5 iPhone-Test | Testplan mit 34 Prüfpunkten und Abbruchkriterien (`11_IPHONE_TESTPLAN.md`) | ✖ nicht auf echten Geräten getestet |
| §6 Fehlerbehandlung | 9 Stellen mit vorgetäuschtem Erfolg gefunden und behoben; Vorschau-Kennzeichnung für Seiten, die nur mit Browserdaten arbeiten (Abschnitt 5) | ✔ |
| §7 Pilot-Checkliste | nach Pflicht und optional getrennt; Betriebsschalter gegen versehentlichen öffentlichen Betrieb (`06_PILOT_CHECKLISTE.md`) | ✔ |
| §8 Regression | alle Suiten auf demselben Endstand (Abschnitt 7) | siehe dort |
| §9 Sicherung | ohne Geheimnisse, mit `.env.example`, entpackt und geprüft (Abschnitt 9) | ✔ |

## 2. Gefundene und behobene Fehler

| # | Fehler | Folge vorher | Behebung |
|---|---|---|---|
| F1 | Die Anmeldung meldete „Code verschickt“, ohne das Versandergebnis zu prüfen | Bei einem Ausfall des Anbieters wartet die Person auf einen Code, der nie kommt | 503 „konnte gerade nicht verschickt werden“ (getestet, Sabotage S1) |
| F2 | Mit einer Telefonnummer wurde ein SMS-Code erzeugt, obwohl es keinen SMS-Versand gibt | Code ohne Zustellweg | vorab ehrliche Meldung, kein Code |
| F3 | Anbieter: „Termin absagen“ meldete „Alle Angemeldeten wurden informiert“, änderte aber nur den Browserzustand | Menschen kommen umsonst zum Treffpunkt | Knopf entfernt, Hinweis „bitte beim Team melden“; der Notfallplan nennt den Weg |
| F4 | Anbieter: „Ort ändern … zur Prüfung gesendet“ ging nur in den Browser | Das Team sieht nie eine Prüfung | entfernt, gleicher Hinweis |
| F5 | „Niemand da?“ meldete „Das Team ruft Sie am nächsten Werktag an“, ohne etwas zu senden | sicherheitsrelevant: Wer nicht abgeholt wurde, verlässt sich auf einen Rückruf | echte Meldung über `/api/reports`, sichtbar in der Moderation; Text sagt erst nach Serverbestätigung „angekommen“ (Browser-Test) |
| F6 | „Frage an die Gruppe“ nach der Anmeldung meldete „gesendet“ und legte eine erfundene E-Mail im Postfach ab | Die Frage kommt nie an | Einstieg ausgeblendet; der Dialog erklärt den echten Weg (Frage im Anmeldeformular ist echt) |
| F7 | „Vormerken“ versprach „bekommen Sie sofort eine Nachricht“ | Es gibt keine Warteliste auf dem Server | Text: „Auf diesem Gerät vorgemerkt, eine Nachricht gibt es noch nicht“ |
| F8 | Wochenübersicht: „Die erste Übersicht kommt am Donnerstag“ | Es wird keine E-Mail verschickt | ehrlicher Text |
| F9 | Seiten der alten Team- und Anbieteroberfläche (Fragen, Abholung, Anwesenheit, Kennzahlen) meldeten „zugestellt“ bzw. „informiert“ | falsche Sicherheit | gelbe Kennzeichnung „Vorschau“ auf allen 16 betroffenen Seiten; Meldungen sagen „nur auf diesem Gerät, nichts verschickt“ |
| F10 | Gemeinde- und Organisationseinladungen: Einmaligkeit hing allein an der SERIALIZABLE-Transaktion | kein Fehler, aber nur eine Schutzschicht | zusätzliche Bedingung im UPDATE (Sabotage S5 zeigt: Die Transaktion allein schützt auch, die Bedingung ist zweite Schicht) |
| F11 | Seiten „Termin nicht gefunden“ ohne seitlichen Innenabstand | Text klebt am Rand | CSS `.page.section` |
| F12 | Export: Vornamen Dritter in Benachrichtigungen | Export als Liste fremder Namen | ersetzt durch „[Name entfernt]“ |
| F13 | `users.contact` u. a. waren für die App-Rolle direkt lesbar | ein vergessener Filter im Code hätte Kontaktdaten offengelegt | Spaltenrechte entzogen, Lesen nur über `ciruno_account_private()`; die Startprüfung meldet einen Rückfall |

## 3. Betriebsart: kein versehentlicher öffentlicher Betrieb

- `CIRUNO_OPERATION` ist standardmäßig `pilot`.
- `public` startet nur zusammen mit `CIRUNO_PUBLIC_LAUNCH_CONFIRMED=oeffentlicher-betrieb-freigegeben`. Eine einzelne kopierte oder vergessene Variable genügt also nicht.
- Im Produktivbetrieb mit Pilot ist `CIRUNO_PILOT_ALLOWLIST` Pflicht:
  - Neue Konten entstehen nur für eingetragene Adressen oder Domains.
  - Die Prüfung greift erst **nach** der Code-Bestätigung. So erfährt niemand Fremdes, wer auf der Liste steht.
  - Bestehende Konten melden sich normal an.
- Im Pilot sendet der Server `X-Robots-Tag: noindex, nofollow`.
- Alles ist getestet (`phase15-mail.test.js`, Sabotage S2).

## 4. Die drei Funktionen: Teilen, Kalender, Route

**Link kopieren** (`src/components/share-tools.js`, Knopf „Teilen“ auf Aktivitäten und öffentlichen Veranstaltungen)
- Der Dialog zeigt den echten Link (`<Adresse der App>#/aktivitaet/<id>`). Der Test öffnet den kopierten Link und landet auf der richtigen Seite.
- Kopieren läuft über die Zwischenablage-API (nur auf HTTPS). Ersatzweg ist `execCommand('copy')`.
- Gelingt beides nicht, wird der Link markiert, und der Text sagt „lange darauf tippen bzw. Strg+C“. Es erscheint **keine** Erfolgsmeldung.
- „Link kopiert.“ erscheint nur nach bestätigtem Kopieren.
- Wo der Browser es anbietet (iOS, Android), gibt es zusätzlich „Teilen …“ über das Teilen-Menü des Systems.
- Private Einladungsveranstaltungen haben keinen Teilen-Knopf: Ihr Link nützt nur Eingeladenen.

**Kalenderdatei** (`server/calendar.js`)
- Endpunkte: `GET /api/activities/:id/calendar.ics?date=…` und `GET /api/events/:id/calendar.ics`.
- Format nach RFC 5545:
  - CRLF, Zeilen nach 75 Bytes umbrochen, Sonderzeichen maskiert;
  - Zeiten von Berliner Ortszeit nach UTC umgerechnet (Sommer- und Winterzeit getestet);
  - ganztägige Termine als DATE mit Ende am Folgetag;
  - abgesagte Termine als `STATUS:CANCELLED` mit „Abgesagt: …“.
- Geprüft mit dem unabhängigen Parser `ical.js` (Mozilla).
- Inhalt: nur Titel, Zeit, Ort und Link; keine Teilnehmenden, keine Kontaktdaten.
- Rechte:
  - Entwürfe geben 404;
  - bei privaten Veranstaltungen nur für Eingeladene;
  - die Adresse nur, wenn sie der Person auch angezeigt wird.
- Bei einem Fehler oder ohne Netz erscheint eine Meldung, die Seite bleibt stehen (Browser-Test).
- ✖ Der Import in den iOS-Kalender ist nicht getestet (Testplan D3/D4).

**Route**
- Ein Dialog bietet OpenStreetMap, Apple Karten und Google Maps an, jeweils mit der tatsächlichen Adresse.
- Ohne freigegebene Adresse gibt es keinen Knopf; bei privaten Veranstaltungen sehen Außenstehende keine Adresse.
- Die Adresse geht erst beim Antippen an den gewählten Dienst, und der Dialog sagt das vorher.
- ✖ Das Öffnen der Karten-App auf dem iPhone ist nicht getestet (Testplan D5).

## 5. Fehlerbehandlung und Nutzerführung (§6)

Geprüft habe ich alle Stellen in `src/`, die eine Erfolgsmeldung zeigen, ob ein Serveraufruf vorausgeht (Ergebnis in Abschnitt 2).

**Weiterhin gilt:**
- Echte Aktionen melden Erfolg erst nach der Serverantwort, Fehler mit der verständlichen Servermeldung. Netzfehler zeigen „Keine Verbindung zu CIRUNO …“.
- Das ist im Browser-Test für Export, Kalender, „Niemand da?“, Kopieren und Einlass (Phase 12) nachgewiesen.
- Abgelaufene Einladungen zeigen „abgelaufen“, bereits benutzte „nicht (mehr) gültig“. Doppelte Aktionen werden serverseitig abgefangen (Buchung, Ticket, Einlass, Einladung, Meldung).

**Weiterhin Vorschau, also nur Browserdaten, gelb gekennzeichnet:**
- Team: Tagesliste, Abholbestätigungen, Fragen, alte Aktivitätsliste, Anmeldungen, Telefonische Anmeldung, Zeiterfassung, Kennzahlen; Prüfung in den Reitern „Anbieter“ und „Orte“.
- Anbieter: Übersicht, Profil, Personen, die Link-Seiten (Abholung, Anwesenheit, Aktualität, Frage).
- Person: Merkliste und Vormerken (ehrlich als „auf diesem Gerät“), Nachbereitung, Tag-21-Rückfrage.
- Für den Pilot bedeutet das: Betreuende werden eingewiesen; echte Wege sind Moderation, Veranstaltungsverwaltung, Postfach, Tickets und Einlass.

## 6. Datenbank

**Migration 016 `remaining_rls`:**
- RLS für die restlichen Tabellen;
- Spaltenrechte auf `users` und `user_profiles`;
- Definer-Funktionen `ciruno_account_private`, `ciruno_user_by_contact`, `ciruno_report_exists`, `ciruno_report_count` (EXECUTE für PUBLIC entzogen);
- Trigger `users_guard_privileged`: Rolle, Gruppe und Kontakt ändert nur Team oder System.

**Migration 017 `mail_deliveries`:**
- Zustellprotokoll;
- RLS: lesen Team und System, anlegen System.

Angewendete Migrationen werden nicht verändert; die Prüfsummen-Tests sind grün.

## 7. Regression auf dem Endstand

Alle Suiten liefen nacheinander auf **demselben** Code-Stand. Die Prüfsumme über `src/`, `server/`, `test/` und `scripts/` ist vor und nach dem Lauf gleich (siehe unten).

| Suite | Ergebnis |
|---|---|
| `npm test` (API, RLS, Migration, Echtzeit, Release, Backup/Restore, Phase 14 + 15) | **170 / 170** |
| Last (`test:load`) | 1 / 1 (inkl. 100 gleichzeitige Bestellungen auf 20 Plätze, Parallel-Scans) |
| Größe (`test:scale`) | 2 / 2 |
| Browser e2e | 28 / 28 |
| review | 26 / 26 |
| communities | 10 / 10 |
| events | 14 / 14 |
| municipalities | 13 / 13 |
| organizations | 14 / 14 |
| offers | 13 / 13 |
| social | 13 / 13 |
| tickets | 19 / 19 |
| chat | 18 / 18 |
| phase14 | 6 / 6 |
| phase15 (neu: Teilen, Kalender, Route, Export-Netzfehler, „Niemand da?“, Vorschau-Kennzeichnung – mobil und Desktop) | 12 / 12 |
| **Gesamt** | **359 / 359, 0 fehlgeschlagen, 0 übersprungen** |

Neu in Phase 15: 4 API-Testdateien (`phase15-rls`, `phase15-export`, `phase15-share`, `phase15-mail`) und die Browser-Suite `e2e-phase15`.
Kein bisheriger Test wurde entfernt oder abgeschwächt. Browser-Tests laufen **nur in Chromium** (Desktop + 390×844 mobil) – das ist kein Safari-Test.

**Sabotageprüfungen** (Fehler absichtlich eingebaut, danach bytegleich wiederhergestellt, `sha256sum -c` OK):

| # | Eingebauter Fehler | Erkannt? |
|---|---|---|
| S1 | Versandergebnis bei der Anmeldung ignoriert | ✔ 1 Test schlägt fehl |
| S2 | Pilot-Liste ausgehebelt | ✔ 1 Test schlägt fehl |
| S3 | Namen Dritter im Export nicht entfernt | ✔ 3 Tests schlagen fehl |
| S4 | Zustellprotokoll für alle lesbar (Policy `USING (true)`) | ✔ 1 Test schlägt fehl |
| S5 | Einmal-Bedingung im UPDATE der Organisationseinladung entfernt | **nicht erkannt.** Die SERIALIZABLE-Transaktion verhindert die Doppelannahme weiterhin, der Test prüft das Ergebnis (genau eine Annahme). Die Bedingung ist eine zweite Schicht ohne eigenen Testnachweis |

## 8. Offene Punkte und Risiken

**Pilot-Blocker (Pflicht, extern):**
- E-Mail-Anbieter einrichten;
- EU-Hoster (P-05);
- echte Telefonnummer des Teams (die heutige `0800 555 1234` ist erfunden und steht in der Fußzeile);
- Datenschutzerklärung und Impressum (heute Platzhalter);
- Wiederherstellungstest beim Hoster;
- Alarme;
- iPhone-Test.

**Technisch offen:**
- Vorschau-Seiten (Abschnitt 5) haben keine Serverfunktion; Warteliste und Fragen an Gruppen fehlen.
- SMS-Versand fehlt.
- Zustell-Webhooks (bounce) fehlen.
- Keine automatische Löschung des Zustellprotokolls.
- `contacts.phone` ist für die App-Rolle weiterhin lesbar; der Code filtert.
- `providers` und `tenants` haben kein RLS (begründet, `08_…`).
- Die Namensentfernung im Export erkennt keine frei geschriebenen Spitznamen.
- HEIC-Fotos vom iPhone sind ungeprüft.

**Rechtlich zu prüfen (R):**
- Umfang der Auskunft (entfernte Namen);
- Aufbewahrungsfristen (Tickets, Verläufe, Zustellprotokoll);
- AV-Verträge mit Hoster und E-Mail-Anbieter;
- Texte nach Kontolöschung.

**Entscheidungen der Produktleitung (unverändert offen):**
- P-02 Direktnachrichten;
- P-04 Gebühren;
- K-01 Gemeindemitteilungen;
- P-05 Hoster;
- neu: E-Mail-Anbieter (Empfehlung: Scaleway TEM);
- neu: ob Benachrichtigungen zusätzlich per E-Mail kommen sollen.

## 9. Sicherung

- Datei: `/root/SENCON-Sicherungen/ciruno-phase15-pilot-readiness-20261222-1657.tar.gz` (4,4 MB) mit Prüfsumme `ciruno-phase15-pilot-readiness-20261222-1657.tar.gz.sha256`.
- Inhalt:
  - vollständiger Arbeitsstand (`docs/`, `prototype/`);
  - **`.env.example`** (nur Platzhalter);
  - Patch aller Änderungen seit `3a127e7`;
  - Git-Status und Git-HEAD.
- Nicht enthalten: `.env`, `data/secret.key`, `*.key`, `*.pem`, `node_modules`, Mediendateien und Datenbankdaten.
- **Geprüft:**
  - Prüfsumme OK;
  - entpackt und mit dem Arbeitsstand verglichen (`diff -r`): identisch;
  - weder der Inhalt von `secret.key` noch Werte aus `.env` kommen vor.
- **Wiederherstellung praktisch getestet:**
  - entpackt, `npm ci`;
  - auf eine leere PostgreSQL-Datenbank migriert (001–017 angewandt);
  - die Phase-15-Tests und die Migrationstests aus der entpackten Kopie ausgeführt: **22/22 bestanden**.
- Die Sicherung liegt im Container, nicht außerhalb davon. Beim Zurücksetzen der Sitzung geht sie verloren, wenn sie nicht vorher heruntergeladen wird.
