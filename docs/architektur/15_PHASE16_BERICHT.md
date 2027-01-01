# 15 – Bericht Phase 16: Vorbereitung des ersten begleiteten Piloten

Stand: 23.12.2026. **Nichts committet, nichts gepusht.** Keine öffentliche Registrierung, keine Zahlungen, keine
Direktnachrichten, keine Minderjährigenkonten. Nichts gebucht oder aktiviert.

## 1. Überblick

| Auftrag | Ergebnis | Dokument |
|---|---|---|
| §1 Hosting-Vergleich | 4 Anbieter verglichen; Empfehlung Scaleway (PITR vorher schriftlich bestätigen), Ausweichlösung STACKIT | 12 |
| §2 E-Mail Scaleway vs. Brevo | Empfehlung Scaleway TEM; Einrichtungsvorlage mit DNS-Einträgen; Versand bleibt im Testmodus | 12 |
| §3 Pilotregistrierung | **gebaut:** Einladungen (einmalig, befristet, widerrufbar), Team-Seite „Pilot-Zugänge“, Fangfeld gegen Bots, `robots.txt`, Beispieldaten im Betrieb aus, Skript für erstes Team-Konto | 13 §1 |
| §4 16 Vorschauseiten | Tabelle; **Befund:** alle zeigen erfundene Beispieldaten → im Betrieb ausgeblendet („In Vorbereitung“), in der Entwicklung unverändert. Fehlende Kennzeichnung im Reiter „Anbieter/Ortsänderungen“ behoben | 13 §2 |
| §5 Kontakt- und Rechtstexte | erfundene Telefonnummer entfernt; Kontakt aus Konfiguration; 6 Rechtsseiten mit sichtbaren Platzhaltern; Liste aller Angaben | 14 |
| §6 Pilot-Testplan | 16 Abläufe mit Erwartung und Protokollspalten | 13 §3 |
| §7 Moderations- und Schutzkonzept | Rollen, Meldungen, Sperren, Einsprüche, Absagen, Vorfälle, Notfälle | 13 §4 |
| §8 iPhone | praktische Vorbereitung; **kein Punkt auf echtem Gerät getestet** | 13 §5, 11 |

## 2. Geänderte und neue Dateien (Phase 16)

**Neu**
- `server/migrations/018_pilot_invites.sql` – Tabelle `pilot_invites` mit RLS, zwei SECURITY-DEFINER-Funktionen
- `server/modules/pilot.js` – Zugangsprüfung (`createPilotGate`) und Team-Endpunkte
- `src/pages/team/pilot.js` – Team-Seite „Pilot-Zugänge“
- `src/data/legal.js` – Rechtstexte mit Platzhaltern
- `scripts/team-account.js` – erstes Team-Konto im Betrieb
- `test/phase16-pilot.test.js` (7 Tests), `test/e2e-phase16.mjs` (5 Prüfungen × mobil/Desktop)
- `docs/architektur/12_…`, `13_…`, `14_…`, `15_…` (dieser Bericht)

**Geändert**
- `server/api.js` – Registrierung über die Zugangsprüfung, Einladung wird in der Kontoanlage verbraucht, Fangfeld, `contact` in `/api/meta`
- `server/config.js` – `nur-einladungen`, Prüfung der Liste, Kontaktangaben (im Betrieb Pflicht), keine Beispieldaten im Betrieb
- `server.js` – `robots.txt`
- `src/main.js` – Vorschauseiten im Betrieb ausgeblendet, Menü gefiltert
- `src/routes.js`, `src/pages/team/nav.js`, `src/pages/team/review.js` – neue Seiten, Kennzeichnung
- `src/data/seed.js`, `src/data/api.js`, `src/components/global-actions.js`, `src/components/shell.js`, `src/pages/person/info.js` – Kontakt und Rechtsseiten
- `src/pages/auth/login.js`, `src/pages/person/signup.js` – Fangfeld
- `src/pages/team/fees.js`, `src/pages/organizations/offers-ui.js`, `src/pages/organizations/organizations.js` – Fehlermeldungen (siehe F2)
- `src/styles/components.css`, `.env.example`, `package.json`, `test/phase15-mail.test.js` (Kontaktangaben in der Betriebs-Konfiguration)
- `docs/architektur/06_PILOT_CHECKLISTE.md`, `08_DATENBANKRECHTE.md`

## 3. Gefundene und behobene Fehler

| # | Befund | Folge | Behoben |
|---|---|---|---|
| F1 | `SENCON_SEED` war auch im Betrieb standardmäßig an | Eine leere Pilotdatenbank hätte **erfundene Konten, Gruppen und Aktivitäten** bekommen | ja: im Betrieb immer aus, `=1` verweigert den Start |
| F2 | Leeres `fields`-Objekt galt als „Feldfehler“ (`if (!err.fields)`) | Bei 409-Konflikten (z. B. doppelte Einladung) erschien **keine** Meldung – stiller Fehlschlag | ja, an 4 Stellen |
| F3 | Reiter „Anbieter“/„Ortsänderungen“ der Prüfseite zeigte Beispieldaten **ohne** Vorschau-Hinweis | Team hätte simulierte Prüfungen für echt halten können | ja |
| F4 | Telefonnummer „0800 555 1234, kostenlos“ erfunden, in Fußzeile und 7 Seiten; Dialog „Alle Nummern sind erfunden“ | im Pilot irreführend | ja: Konfiguration, Platzhalter, echter `tel:`-Link |
| F5 | 16 Vorschauseiten mit erfundenen Personen, darunter die **Startseite der Gruppen** und die Tagesliste des Teams | im Pilot irreführend | im Betrieb ausgeblendet |
| F6 | Kein Weg zum ersten Team-Konto ohne Beispieldaten | Pilot nicht startbar | `scripts/team-account.js` |
| F7 | (eigener Fehler während der Arbeit) Zusätzliche IP-Begrenzung der Kontoanlage ließ zwei bestehende Tests mit 429 scheitern und hätte Gruppen im selben WLAN blockiert | – | wieder entfernt; Schutz liegt bei der Code-Anforderung |

## 4. Tests

Alle Suiten liefen auf demselben App-Code (Chromium, nicht Safari). Danach wurde nur noch eine Testdatei
(`e2e-phase14.mjs`, siehe unten) gehärtet und die betroffene Suite erneut ausgeführt.

| Suite | Ergebnis |
|---|---|
| `npm test` (API, Sicherheit, RLS, Migrationen, Wiederherstellung, Datenbankneustart) | **177 / 177** (Phase 15: 170; +7 neue in `phase16-pilot.test.js`) |
| Last (`test:load`) | 1 / 1 |
| Skalierung, 2 Instanzen (`test:scale`) | 2 / 2 |
| Browser e2e | 28 / 28 |
| Browser review | 26 / 26 |
| Browser communities | 10 / 10 |
| Browser events | 14 / 14 |
| Browser municipalities | 13 / 13 |
| Browser organizations | 14 / 14 |
| Browser offers | 13 / 13 |
| Browser social | 13 / 13 |
| Browser tickets | 19 / 19 |
| Browser chat | 18 / 18 |
| Browser phase14 | 6 / 6 (im Gesamtlauf 5 / 6, siehe unten) |
| Browser phase15 | 12 / 12 |
| Browser phase16 (neu) | **10 / 10** |
| **Gesamt** | **376 / 376** (180 Server + 196 Browser) |

**Unregelmäßiger Fehlschlag:** Im Gesamtlauf scheiterte „Meine Daten herunterladen“ (mobil) einmal mit „Element is not
attached“. Ursache: Der Test scrollte, während die Kontoseite nach der Registrierung neu gezeichnet wurde – ein
Timing-Problem im Test, kein Fehler der App (3 Wiederholungen ohne Änderung: 6 / 6). Der Test wartet jetzt, bis die Seite
fertig geladen hat (`networkidle`); keine Prüfung wurde entfernt oder abgeschwächt. Danach zweimal 6 / 6.

**Neue Tests (Phase 16):** Konfiguration (nur-einladungen, Joker abgelehnt, Kontakt Pflicht, keine Beispieldaten im
Betrieb); Einladungsablauf (Fremde ohne Code, Doppel 409, ähnliche Adresse 403, Verbrauch, Widerruf angenommener → 409);
Widerruf zwischen Code und Kontoanlage → kein Konto; Ablauf; 4 parallele Registrierungen → genau 1 Konto; Rechte
(anonym 401, Person/Gruppe 403, Datenbank: Person sieht 0 Zeilen, Einfügen/Ändern/Löschen verweigert, Verbrauch für fremdes
Konto wirkungslos); Fangfeld; `robots.txt`; gefälschter Registrierungsnachweis → 401. Browser: Einladen/Widerrufen mit
Bestätigung, Fehlermeldung bei Doppel, Rechtsseiten mit Platzhaltern, Anruf-Dialog ohne Nummer, Fangfeld unsichtbar,
Vorschauseiten im Betrieb (simuliert über `/api/meta`) ausgeblendet.

**Sabotage-Gegenproben** (absichtlich eingebaut, danach bytegleich wiederhergestellt – Prüfsumme über `server`, `src`,
`test`, `scripts` vorher = nachher):

| # | Eingebauter Fehler | Erkannt durch |
|---|---|---|
| S1 | Beispieldaten im Betrieb wieder an | phase16-pilot Test 2 |
| S2 | Einladung wird bei Kontoanlage nicht verbraucht | phase16-pilot Test 3 |
| S3 | Widerruf auch angenommener Einladungen | phase16-pilot Test 3 |
| S4 | Fangfeld wirkungslos | phase16-pilot Test 7 |
| S5 | Vorschauseiten im Betrieb wieder sichtbar | e2e-phase16 (mobil + Desktop) |

5 von 5 erkannt.

**Nicht getestet:** Safari/iOS, echte E-Mail-Zustellung, Betrieb beim Hoster.

## 5. Verbleibende Hindernisse

### Technisch erledigt
- Einladungsbasierter Pilotzugang inkl. Widerruf, Ablauf, Parallelität, Datenbankschutz.
- Keine Beispieldaten und keine erfundenen Kontakte im Betrieb; Start verweigert bei unsicherer Konfiguration.
- Vorschauseiten im Betrieb ausgeblendet.
- Rechtsseiten-Gerüst, Kontakt aus Konfiguration, erstes Team-Konto per Skript.
- E-Mail-Schnittstelle für Scaleway und Brevo (Phase 15), Einladungs-E-Mail (Phase 16).

### Extern einzurichten
- Hoster buchen (P-05), Managed PostgreSQL mit PITR, App-Rolle, TLS, Domain.
- E-Mail-Anbieter, Absenderdomain mit SPF/DKIM/DMARC, API-Schlüssel.
- Secret-Speicher mit allen Zugangsdaten (Liste in 14 §2.2).
- Monitoring/Alarme beim Hoster; Wiederherstellungstest beim Hoster.
- Echte Kontaktangaben (`CIRUNO_CONTACT_*`), Rollen im Moderationskonzept besetzen.

### Rechtlich zu prüfen
- Impressum, Datenschutzerklärung, Nutzungs- und Veranstaltungsbedingungen, Ticket-Hinweise (14 §3).
- AV-Verträge und Unterauftragsverarbeiter; Aufbewahrungsfristen; Inhalte nach Kontolöschung; Meldepflicht bei Vorfällen.
- Einwilligungstext für Pilot-Testpersonen.

### Noch nicht getestet
- **Alles auf echten iPhones/Safari** (34 Punkte) und Android.
- Echter E-Mail-Versand (Zustellung, Spam-Ordner, Rückläufer).
- Betrieb beim echten Hoster (TLS, PITR-Wiederherstellung, Alarme).
- Der Pilot selbst mit echten Personen (Testplan 13 §3).

### Bewusst offen (Ihre Entscheidungen)
P-02 Direktnachrichten · P-04 Gebühren · K-01 Gemeindemitteilungen außerhalb von Communities · P-05 Hoster ·
E-Mail-Anbieter · Benachrichtigungen zusätzlich per E-Mail · ob die alte Seite „Alle Aktivitäten“ (unverlinkt) entfernt wird.

**Weitere bekannte Lücken:** kein Webhook-Empfang für E-Mail-Rückläufer; keine plattformweite Kontosperre ohne Löschung;
Vier-Augen-Prinzip bei Einsprüchen nur organisatorisch; Beispieldaten sind im ausgelieferten JavaScript (`seed.js`)
weiter enthalten, werden im Betrieb aber nicht angezeigt.

## 6. Sicherung
`/root/SENCON-Sicherungen/ciruno-phase16-pilot-vorbereitung-20261223-0516.tar.gz` (5,2 MB), Prüfsumme in der
`.sha256`-Datei daneben (SHA-256 `72d4507b…0a956`).

- Enthält: `docs/`, `prototype/` ohne `node_modules`, eine Patch-Datei aller Änderungen seit `3a127e7` (auch neue Dateien),
  `GIT-STATUS.txt` (77 Einträge), `GIT-HEAD.txt` (`3a127e7`). **`.env.example` ist enthalten.**
- Nicht enthalten: `.env`, `data/secret.key`, `*.key`, `*.pem`, Datenbankdaten, Medien, `.git`.
- Geprüft: Prüfsumme OK; entpackt **identisch** mit dem Arbeitsstand (`diff -r`); Suche nach Schlüsseln findet nur
  erfundene Testwerte (`xkeysib-geheim` in einem Test) und Platzhalter in der Doku.
- Wiederherstellung praktisch getestet: entpacken → `npm ci` → leere Datenbank → Migrationen 001–018 → zweiter Lauf
  „bereits aktuell“ → 32 / 32 Tests (`phase16-pilot`, `phase15-mail`, `api`).
- Die Sicherung liegt im Container. **Bitte herunterladen**, sonst geht sie beim Zurücksetzen des Containers verloren.
