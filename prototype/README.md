# CIRUNO Web-App (Entwicklungsstand)

Der frühere Klick-Prototyp ist in diesem Stand an einen echten Server mit Datenbank angebunden. Aktivitäten, Konten, Anmeldungen, Abmeldungen, die Teilnehmerlisten für Gruppen sowie das Anlegen, Einreichen, Prüfen und Freigeben von Aktivitäten liegen in einer PostgreSQL-Datenbank. Andere Teile sind weiterhin simuliert (Liste unten).

**Das ist kein Produktivsystem.** Es werden keine E-Mails oder SMS verschickt. Die Anmeldecodes landen in der lokalen Entwicklungsdatenbank und werden in der Oberfläche als „Entwicklungsumgebung“ angezeigt.

## Starten

Voraussetzungen: Node.js ab 22.13 und PostgreSQL ab 14 (getestet mit 16). Einzige Abhängigkeit ist der PostgreSQL-Treiber `pg` (`npm install`).

```bash
cd prototype
npm install
cp .env.example .env   # Verbindung eintragen (Datei steht in .gitignore)
createdb ciruno_dev    # einmalig; DATABASE_URL in .env zeigt darauf
npm start              # http://localhost:4173, echte Uhrzeit; Migrationen laufen beim Start, leere Datenbank bekommt Beispieldaten
npm run start:demo     # feste Zeit Mo, 7.12.2026, 10:00 (wie in den Testunterlagen)
npm run db:migrate     # nur Migrationen anwenden und Stand anzeigen
npm run db:reset       # alle Tabellen leeren und Beispieldaten neu anlegen (nur Entwicklung)
npm test               # API-, Datenbank-, Übernahme- und Echtzeit-Tests (brauchen CIRUNO_TEST_DATABASE_URL)
npm run test:e2e       # Browser-Test Buchung, mobil und Desktop (braucht Playwright mit Chromium)
npm run test:e2e:review        # Browser-Test Anlegen → Einreichen → Prüfen → Freigeben → Buchen → Aussetzen
npm run test:e2e:tickets       # Browser-Test Tickets: bestellen → Meine Tickets → QR-Einlass (Foto, Kamera, Code), mobil und Desktop
npm run test:load      # Belastung Ticketing: 500 gleichzeitige Bestellungen, 200 Scans, Abbrüche (mit CIRUNO_LOAD_PG_RESTART=1 zusätzlich echter Datenbank-Neustart)
npm run test:scale     # große Datenbank (20 000 Konten, 120 000 Tickets): Aktualisierung, Integrität, Antwortzeiten
SHOTS=/pfad npm run test:e2e   # zusätzlich Screenshots
npm run db:import-sqlite -- --sqlite data/sencon.db --target <postgresql-url> [--dry-run]   # Übernahme aus der früheren SQLite-Version
```

**PostgreSQL lokal** (Beispiel Debian/Ubuntu): `sudo apt install postgresql`, dann `sudo -u postgres createuser --createdb $USER` und `createdb ciruno_dev`. In `.env`:

```
DATABASE_URL=postgresql://<benutzer>@localhost/ciruno_dev?host=/var/run/postgresql
CIRUNO_TEST_DATABASE_URL=postgresql://<benutzer>@localhost/postgres?host=/var/run/postgresql
```

Die Tests legen für jeden Test-Server eine eigene Wegwerf-Datenbank an (aus einer Vorlage mit allen Migrationen, `test/pg.js`) und löschen sie danach. Der Benutzer in `CIRUNO_TEST_DATABASE_URL` braucht dafür das Recht `CREATEDB`. Einzelheiten zu Aufbau, Übernahme, Sicherung und Betrieb: `docs/architektur/04_DATENBANK.md`.

Beim ersten Start wird `data/` angelegt: ein zufälliger Serverschlüssel (`data/secret.key`, Dateirechte 600) und bei Dateiablage die Bilder (`data/media/`). `data/` steht in `.gitignore` und gehört nie ins Repository.

**Beispielkonten** (erfundene Adressen auf der reservierten Domain example.org):

| Adresse | Rolle |
|---|---|
| `monika@example.org` | Person |
| `gerd@example.org` | Gruppe „Wanderfreunde Musterstadt e. V.“ |
| `sabine@example.org` | Gruppe „Nachbarschaftshilfe“ |
| `team@example.org` | CIRUNO-Team (Team-Konsole: Prüfung und Freigabe) |

Jede andere erfundene Adresse legt bei der ersten Anmeldung zu einer Aktivität ein neues Konto an. Gruppen- und Team-Konten entstehen nie selbst, nur über die Beispieldaten.

### Den Freigabe-Ablauf lokal ausprobieren

1. `npm run db:reset && npm run start:demo`, dann http://localhost:4173 öffnen.
2. **Gruppe:** „Für Gruppen“ → mit `gerd@example.org` anmelden (Code steht im Feld „Entwicklungsumgebung“) → „Neue Aktivität“. Bei jedem „Weiter“ wird der Entwurf gespeichert; „Als Entwurf speichern“ geht jederzeit. In Schritt 5 „Zur Prüfung einreichen“.
3. **Team** (zweites Browserfenster oder privates Fenster): http://localhost:4173/#/team/pruefung → mit `team@example.org` anmelden → Aktivität öffnen → Prüfliste lesen → „Zur Überarbeitung zurückgeben“ (mit Begründung) oder „Freigeben“.
4. **Gruppe:** unter „Aktivitäten“ steht die Begründung; „Überarbeiten“ öffnet den Assistenten, danach erneut einreichen.
5. **Öffentlich:** Nach der Freigabe erscheint die Aktivität unter „Entdecken“ und kann gebucht werden.
6. **Aussetzen:** In der Team-Konsole unter „Veröffentlicht“. Bestehende Anmeldungen bleiben, neue sind nicht mehr möglich; die Personen sehen in „Meine Termine“ einen Hinweis.

### Communities lokal ausprobieren

1. `npm run db:reset && npm run start:demo`, dann http://localhost:4173/#/communities öffnen. Ohne Anmeldung sieht man öffentliche und private Communities (bei privaten nur das Profil), versteckte nie.
2. „Community gründen“ → mit einer erfundenen Adresse anmelden → Vorname, PLZ, Bestätigung „ab 18“ → Formular. Voreinstellung ist **privat, auf Anfrage**.
3. In „Verwaltung“: Einladungslink erstellen (wird nur einmal angezeigt), Personen direkt einladen, Profil- und Titelbild hochladen, Regeln für Beiträge festlegen, Meldungen entscheiden, Profil bearbeiten, Eigentum übertragen, archivieren. Alles steht im unveränderlichen Verlauf.
4. Den Einladungslink in einem privaten Fenster öffnen → anmelden → „Einladung annehmen“.
5. Mit einer dritten Adresse „Beitritt anfragen“ → als Gründerin unter „Verwaltung“ annehmen oder ablehnen; Mitglieder entfernen oder sperren (Sperre mit Begründung).
6. Beispiel-Communities: `wanderfreunde-musterstadt` (öffentlich, offen, Eigentümer `gerd@example.org`), `offener-chor-suedstadt` (privat, `sabine@example.org`, `monika@example.org` ist Mitglied, eine offene Anfrage), `vorstand-nachbarschaftshilfe` (versteckt).

### Veranstaltungen und Moderation lokal ausprobieren

1. `npm run db:reset && npm run start:demo`, dann http://localhost:4173/#/veranstaltungen öffnen.
2. **Gemeinde:** „Erstellen“ → „Veranstaltung“ → mit `kultur@example.org` anmelden → „Kommunale Veranstaltung“ → fünf Schritte bis zur Vorschau mit Prüfliste → „Zur Prüfung einreichen“.
3. **Team:** http://localhost:4173/#/team/moderation → `team@example.org` → Reiter „Veranstaltungen“ → öffnen → zurückgeben oder freigeben (mit Begründung).
4. **Gemeinde:** „Meine Termine“ → „Veranstaltungen“ → Veranstaltung öffnen → „Jetzt veröffentlichen“. Danach „Ändern“ (Angemeldete bekommen eine Nachricht im Postfach, Glocke oben rechts) oder „Absagen“ (mit Begründung).
5. **Private Einladung:** mit einer beliebigen Testadresse „Private Einladung“ anlegen und veröffentlichen → Reiter „Einladungen“ → Link erstellen (nur einmal sichtbar) → in einem privaten Fenster öffnen und annehmen. Ohne Link ist die Veranstaltung nicht auffindbar.
6. **Moderation:** Als Person eine Veranstaltung melden → im Team-Dashboard übernehmen, Notiz, Maßnahme „aussetzen“, abschließen → als Veranstalter Einspruch einlegen → mit `team2@example.org` (Kai) entscheiden. Jana, die ausgesetzt hat, darf nicht entscheiden.
7. Beispieldaten: `e-lichter` (Gemeinde, veröffentlicht), `e-lesung` (Gemeinde, eingereicht), `e-gluehwein` (nur für Mitglieder der Wanderfreunde).

### Gemeindebereich lokal ausprobieren

1. `npm run db:reset && npm run start:demo`, dann http://localhost:4173/#/vor-ort öffnen (Entdecken → „Vor Ort“): Gemeinden, Organisationen, Communities, Veranstaltungen und Mitteilungen mit Suche, Ort und Kategorie.
2. **Einwohnerin:** `#/gemeinde/musterstadt` → „Anmelden und folgen“ (z. B. `monika@example.org`) → unter Konto → „Meine Gemeinden“.
3. **Inhaberin Musterstadt** (`kultur@example.org`, Petra): `#/gemeinde/musterstadt/verwaltung` → Übersicht, Profil (Logo/Titelbild hochladen, veröffentlichen), Veranstaltungen („Veranstaltung anlegen“ wählt das Gemeinde-Konto vor), Mitteilungen (Entwurf → Veröffentlichen verteilt an Folgende ins Postfach), Organisationen (Anfragen, einladen, beenden), Mitarbeitende (Einladungslink, Rollen), Verlauf.
4. **Redaktion** (`redaktion@example.org`, Lena): sieht nur Übersicht, Veranstaltungen (Entwürfe) und Mitteilungen; veröffentlichen kann sie nicht.
5. **Organisation** (`gerd@example.org`): Anbieterbereich → „Gemeinden“ → Beispielhausen anfragen. **Gemeinde Beispielhausen** (`rathaus@example.org`, Bernd) nimmt an → Organisation erscheint unter „Vor Ort“ auf der Gemeindeseite.
6. **Team** (`team@example.org`): `#/team/gemeinden` → neue Gemeinde anlegen → Einladungslink für die erste Inhaberin wird einmal angezeigt; pausieren mit Begründung.

### Organisationen lokal ausprobieren

1. `npm run db:reset && npm run start:demo`, dann `#/vor-ort?typ=organisationen` → nach Art und Ort filtern → Profil öffnen (z. B. `#/organisation/buchhandlung-am-markt`).
2. **Antrag:** mit einer neuen E-Mail-Adresse anmelden → `#/organisation/neu` → Antrag senden. **Team** (`team@example.org`): `#/team/organisationen` → „Geprüft, annehmen“ mit Prüfnotiz.
3. **Inhaber/in:** Konto → „Meine Organisationen“ → Verwaltung: Profil (Logo/Titelbild hochladen, Zusatzangaben je Art, veröffentlichen), Veranstaltungen („Veranstaltung anlegen“ wählt die Organisation vor), Gemeinden (anfragen, Einladungen annehmen), Communities (anfragen; die Community stimmt in ihrer Verwaltung zu), Mitarbeitende (Einladungslink mit Rolle, Rollen ändern, Anfragen zur Mitarbeit, Übertragen, Deaktivieren), Verlauf.
4. Beispielkonten: `ines@example.org` (Inhaberin Buchhandlung am Markt), `tom@example.org` (Redaktion Wanderfreunde: nur Vorschläge und Entwürfe), `gerd@example.org` (Inhaber Wanderfreunde). Offener Antrag „Chor Klangfarben“ von Monika liegt beim Team.
5. **Übernahme:** als `monika@example.org` auf einem Profil „Mitarbeit anfragen“ → die Inhaberin entscheidet unter „Mitarbeitende“ (gibt es keine, entscheidet das Team).

### Angebote, Gebühren und Communities von Organisationen ausprobieren

1. `npm run db:reset && npm run start:demo`, dann `#/vor-ort?typ=angebote`: aktuelle Aktionen, Rabatte, Dienstleistungen und Stellen, Filter „Art des Angebots“.
2. Als `ines@example.org` (Buchhandlung am Markt): Verwaltung → „Angebote“ (anlegen, Entwurf, veröffentlichen, beenden) und „Einnahmen“ (ehrlich 0 €, Gebührenregeln, Beispielrechnung). Zahlungen sind nicht freigeschaltet.
3. **Team** (`team@example.org`): `#/team/gebuehren` legt Gebührenregeln je Art fest (Prozent, fester Betrag, Grenzen, wer zahlt, Begründung). Eine neue Regel beendet die alte; nichts wird gelöscht. `#/team/organisationen` gibt Unternehmen das Gründen eigener Communities frei oder entzieht es.
4. Als `gerd@example.org` (Inhaber Wanderfreunde): Verwaltung → „Communities“ → „Community für die Organisation gründen“. Die Community zeigt „Betrieben von …“; die übrigen Verantwortlichen erhalten dadurch keine Rechte.

Zahlungen, Credits und die Richtung zum Zahlungsdienstleister: `docs/architektur/03_ZAHLUNGEN.md`.

### Beiträge, Kommentare und Moderation in Communities ausprobieren

Auf CIRUNO gibt es keinen allgemeinen Feed: Jeder Beitrag gehört zu genau einer Community (Datenbank, API und Oberfläche erzwingen das).

1. `npm run db:reset && npm run start:demo`, als `werner@example.org` anmelden → `#/communities`: „Beiträge“ (alle Beiträge aus Ihren Communities, jeder mit Herkunft), „Entdecken“ (offizielle Gemeinde-Communities, Communities in Ihren Orten, neue), „Gespeichert“.
2. `#/community/wanderfreunde-musterstadt?tab=beitraege`: Beitrag schreiben (Text, bis zu 4 Bilder mit Bildbeschreibung, Überschrift, https-Link, Veranstaltung), liken, kommentieren, antworten (eine Ebene), speichern, in eine andere eigene Community teilen, melden (auch einzelne Bilder, Kommentare und Personen).
3. Als `gerd@example.org` (Eigentümer) unter „Verwaltung“: Meldungen der Community entscheiden (Entfernen, Erledigt, Kein Verstoß, an das CIRUNO-Team übergeben), Beiträge vorab freigeben, Regeln für Beiträge (wer schreibt, Kommentare an/aus, Vorab-Prüfung), Mitglieder einschränken. Wer gemeldet hat, sieht die Moderation der Community nicht.
4. Als `kultur@example.org` (Gemeinde Musterstadt): Verwaltung → „Mitteilungen“ → „Offizielle Community anlegen“. Dort schreibt nur die Gemeinde; Mitglieder kommentieren.
5. Team (`team@example.org`): `#/team/moderation` filtert nach Beiträgen, Kommentaren, Bildern und Personen; übergebene Meldungen sind markiert.

### Chats und Ankündigungskanäle ausprobieren

Es gibt bewusst keine privaten Nachrichten zwischen einzelnen Personen. Gesprochen wird in Communities und Veranstaltungen.

1. `npm run db:reset && npm run start:demo`. In zwei Browserfenstern (eines davon privat) als `hanne@example.org` und `gerd@example.org` anmelden, beide `#/chats` → „Wanderfreunde Musterstadt“ öffnen. Nachrichten erscheinen im anderen Fenster ohne Neuladen. Antworten, Bearbeiten (24 Stunden), Löschen, Bilder (PNG/JPEG, ≤ 2 MB) über das Menü bzw. die Büroklammer.
2. Als Gerd im Kanal „Ankündigungen“ schreiben und „wichtig“ ankreuzen: Mitglieder lesen nur und bekommen eine Benachrichtigung im Postfach.
3. Als Hanne eine Nachricht melden (geht an die Moderation der Community) oder die Person blockieren; Aufheben über die Glocke im Chat. Als `erika@example.org` (Moderation) Nachrichten entfernen oder Personen aus dem Chat ausschließen; Verlauf über das Schild-Symbol.
4. Veranstaltungs-Chat: Als `helga@example.org` (angemeldet zum Glühweinabend) `#/veranstaltung/e-gluehwein` → „Zum Chat der Veranstaltung“. Wer nicht angemeldet ist, bekommt keinen Zugang. Die Verwaltung schaltet den Chat unter „Veranstaltung verwalten“ ein und aus.
5. Community-Verwaltung (Gerd, `#/community/wanderfreunde-musterstadt?tab=verwaltung`): Chat und Ankündigungskanal ein- und ausschalten, festlegen, wer Ankündigungen schreibt.
6. Verbindungsabbruch: Netzwerk im Browser trennen – ein Hinweis erscheint, nicht gesendete Nachrichten bleiben mit „Erneut senden“ stehen; nach dem Wiederverbinden werden verpasste Nachrichten nachgeladen.

### Umgebungsvariablen

| Variable | Bedeutung | Standard |
|---|---|---|
| `PORT`, `HOST` | Adresse des Servers | `4173`, `127.0.0.1` |
| `DATABASE_URL` | PostgreSQL-Verbindung (Pflicht; in Produktion mit TLS) | – |
| `CIRUNO_DB_SSL` | `off`, `require` oder `verify-full`; Produktion verlangt TLS | `off`, in Produktion `verify-full` |
| `CIRUNO_DB_POOL_MAX` | Verbindungen je Serverprozess (2–100) | `10` |
| `CIRUNO_DB_STATEMENT_TIMEOUT_MS` | Höchstdauer einer Abfrage | `15000` |
| `CIRUNO_MEDIA_STORAGE` | Bildablage: `database` oder `filesystem` | `database` |
| `CIRUNO_MEDIA_DIR` | Ordner für die Dateiablage | `data/media` |
| `CIRUNO_TEST_DATABASE_URL` | nur Tests: Verbindung mit `CREATEDB`-Recht für Wegwerf-Datenbanken | – |
| `CIRUNO_MIGRATION_DATABASE_URL` | Betrieb: Eigentümer-Verbindung nur für Migrationen; dann meldet sich `DATABASE_URL` als App-Rolle ohne Sonderrechte an (Datenbankrechte für Tickets wirken nur so) | – |
| `CIRUNO_DB_APP_ROLE` | Name der App-Rolle für die Datenbankrechte (RLS) | Anmeldename aus `DATABASE_URL`, wenn eine Migrations-URL gesetzt ist |
| `CIRUNO_DB_ALLOW_RLS_BYPASS` | nur Notfall: im Betrieb ohne wirksame Datenbankrechte starten | – |
| `SENCON_SECRET` | Serverschlüssel (statt der Datei) | Datei `data/secret.key` |
| `SENCON_NOW` | feste Uhrzeit für Tests und Vorführungen | echte Zeit |
| `SENCON_DEV_DELIVERY` | `1` = Codes lokal ablegen, `0` = aus | `1`, außer bei `NODE_ENV=production` |
| `NODE_ENV=production` | sichere Cookies, kein Entwicklungsversand. Der Start bricht ab, wenn zugleich `SENCON_DEV_DELIVERY=1` gesetzt ist oder kein Schlüssel vorhanden ist. | – |

Ohne angebundenen Versanddienst und ohne Entwicklungsmodus antwortet der Server ehrlich mit „Versand nicht eingerichtet“ (HTTP 503), statt eine Zustellung vorzutäuschen.

## Aufbau

```
server.js              HTTP-Server: liefert nur index.html, src/ und assets/ aus, /api/ an die API
server/config.js       Einstellungen aus Umgebungsvariablen
server/db.js           PostgreSQL: Pool, Transaktionen (SERIALIZABLE, automatische Wiederholung), Savepoints, LISTEN, Migrationen
server/storage.js      Bildablage (Datenbank oder Dateisystem; Objektspeicher später als weiterer Treiber)
server/migrations/     PostgreSQL-Migrationen, nummeriert, mit Prüfsumme in schema_migrations
server/migrations-sqlite/  frühere SQLite-Migrationen 001–009 (nur noch für die Übernahme alter Datenbanken)
scripts/migrate-sqlite-to-pg.js  Übernahme SQLite → PostgreSQL mit Sicherung und Prüfbericht
scripts/db-migrate.js, scripts/db-reset.js  Migrationen anwenden; Entwicklungsdatenbank neu befüllen
server/seed.js         Beispieldaten aus src/data/seed.js in die Datenbank übernehmen
server/seed-private.js erfundene Telefonnummern der Beispieldaten (nur Server, nie an den Browser)
server/activities.js   Statusmodell, erlaubte Übergänge, Eingabeprüfung, Prüfliste für das Team
server/auth.js         Einmal-Codes, Anmelde-Token, Sitzungen
server/delivery.js     Versand: Entwicklungsablage oder „nicht eingerichtet“
server/api.js          Endpunkte Konto, Aktivitäten, Buchungen, Team-Prüfung
server/http.js         Fehlerarten, JSON lesen und senden, Rate-Limits (gemeinsam für alle Module)
server/modules/communities.js  Communities: Profil, Mitglieder, Rollen, Anfragen, Einladungen, Einschränken, Verlauf
server/modules/social.js       Beiträge, Kommentare, Likes, Speichern, Teilen, Aufrufe, Feed, Bilder, Moderation in der Community, offizielle Gemeinde-Communities, Aufbewahrung
src/data/api.js        Browser: Verbindung zur API, lädt Daten in den Zustand
src/data/contact.js    Prüfung von E-Mail und Handynummer (Browser und Server gemeinsam)
src/data/dates.js      Terminberechnung (Browser und Server gemeinsam)
src/pages/auth/login.js  Anmelden mit bestehendem Konto (Personen, Gruppen, Team)
src/pages/provider/wizard.js  Assistent „Neue Aktivität“ (speichert auf dem Server)
src/pages/communities/communities.js  Communities: Feed, Entdecken, Gespeichert, Gründen, Detail mit Tabs und Verwaltung, Einladung annehmen
src/pages/communities/feed-ui.js  Beitragskarten, Kommentare, Verfassen mit Bildern, Melden (gemeinsam für Community und Feed)
src/pages/team/review.js Team-Konsole: Warteschlange, Prüfung, Entscheidungen, Verlauf
src/components/status.js Statusanzeige und Verlauf (Gruppe und Team gleich)
test/api.test.js       API-Tests Buchung (node:test)
test/review.test.js    API-Tests Anlegen, Statusmodell, Berechtigungen, Historie, Datenfreigabe
test/communities.test.js  API-Tests Communities: Sichtbarkeit, Rollen, Einladungen, Sperren, Meldungen, Nebenläufigkeit
test/social.test.js    API-Tests Beiträge und Social: Zwang zur Community, private Inhalte, Likes, Kommentare, Rollen, Bilder, Meldungen, Aufbewahrung
test/db.test.js        Datenbankschicht: Transaktionen, Nebenläufigkeit, Migrationen, Verbindungsabbruch, Anfragebegrenzung, Bildablage
test/migration.test.js Übernahme SQLite → PostgreSQL: Vollständigkeit, Prüfung, Wiederholbarkeit, Abbruch ohne Reste
test/realtime.test.js  Echtzeit über zwei Serverprozesse, Wiederverbindung
test/pg.js             Wegwerf-Datenbanken für Tests
test/e2e*.mjs          Browser-Tests (Playwright)
```

**Warum so:** Das Projekt war eine Single-Page-App ohne Abhängigkeiten mit einem kleinen Node-Server. Diese Architektur ist erweitert, nicht ersetzt. Die Datenbank ist seit Phase 10 PostgreSQL (vorher SQLite): mehrere Serverprozesse, echte Nebenläufigkeit, LISTEN/NOTIFY für die Echtzeit und eine belastbare Grundlage für Ticketing und Zahlungen. Es gibt weiterhin kein ORM: SQL steht in den Modulen, alle Zugriffe laufen über `server/db.js`.

### Datenbank

| Tabelle | Inhalt |
|---|---|
| `tenants` | Gemeinden (Mandanten): Profil, offizielle Kontakte, Logo/Titelbild, Veröffentlichung, offizielles Veranstalter-Konto (`provider_id`), Status aktiv/pausiert |
| `tenant_members`, `tenant_staff_invites` | Mitarbeit je Gemeinde mit Rolle; Einladungen nur als Hash, 7 Tage, einmalig |
| `tenant_followers`, `tenant_posts` | Wer folgt (die Gemeinde sieht nur die Anzahl); offizielle Mitteilungen |
| `tenant_org_links` | Verknüpfung Gemeinde ↔ Organisation mit Status, Initiator, Begründung |
| `media`, `media_blobs` | Hochgeladene Bilder (geprüft, ohne Metadaten): Metadaten mit Prüfsumme und Speicherort; die Bytes in `media_blobs` (Voreinstellung) oder als Datei |
| `tenant_log` | Verlauf der Gemeindeverwaltung, per Trigger unveränderlich |
| `org_members` | Mitarbeit je Organisation mit Rolle (Inhaber/in, Verwaltung, Redaktion, Mitarbeit) und freigegebenen Aufgaben |
| `org_staff_invites` | Einladungen zur Mitarbeit, nur als Hash, 7 Tage, einmalig, widerrufbar |
| `org_applications` | Anträge auf neue Profile und Anfragen zur Übernahme/Mitarbeit mit Entscheidung und Begründung |
| `org_community_links` | Verknüpfung Organisation ↔ Community (nur mit Zustimmung der Community) |
| `org_log` | Verlauf der Organisationsverwaltung, per Trigger unveränderlich |
| `org_kinds` | Organisationsarten (Unternehmen, Einzelhandel, Verein, Schule, Kultur-, Sporteinrichtung, Institution, Initiative, Sonstige, Kommune) mit Kennzeichen „gewerblich“ |
| `org_offers` | Angebote einer Organisation: Aktion, Rabatt, Dienstleistung, Stelle (mit Art der Stelle), Gültigkeit, Status Entwurf/veröffentlicht/beendet/entfernt |
| `fee_rules` | Gebührenregeln je Transaktionsart, versioniert; Löschen und Ändern außer Beenden sperrt ein Trigger |
| `payment_accounts`, `payment_transactions`, `payment_refunds`, `payouts`, `payment_webhook_events` | **nur Schema, ungenutzt** – Vorbereitung für Zahlungen über einen Dienstleister (keine Kartendaten) |
| `credit_ledger` | **nur Schema, ungenutzt** – Credits, getrennt von Geld, unveränderlich, je Anlass nur einmal |
| `providers` | Organisationen (Unternehmen, Verein, Schule, Kultur-, Sporteinrichtung, Institution, Initiative, Sonstige): Profil mit Slug, öffentliche Kontakte, Logo/Titelbild, Zusatzangaben je Art, geprüft ja/nein (nur von Hand durch das Team), Veröffentlichung, Status aktiv/deaktiviert |
| `contacts` | Ansprechpersonen einer Gruppe, bestätigt ja/nein, Telefon nur für die Gruppe und als freigegebenes Treffpunkt-Telefon |
| `activities` | Status (siehe unten), Ansprechperson, Vertretung, Regel, Plätze, Zusage für Neue, wer angelegt hat, eingereicht am, letzte Begründung; weitere Angaben der Erwartungskarte als geprüftes JSON |
| `activity_events` | Verlauf jeder Statusänderung: Zeitpunkt, Rolle, interne Benutzer-ID, Aktion, alter und neuer Status, Begründung, Zahl der kommenden Anmeldungen. Ändern und Löschen sind per Datenbank-Trigger gesperrt. |
| `users` | Konto: Kontakt (eindeutig), Vorname, PLZ, Rolle `person` / `provider` / `team`, Gruppe |
| `auth_codes` | Einmal-Codes, nur als HMAC gespeichert, 10 Minuten gültig, höchstens 5 Versuche |
| `signup_tokens` | 30 Minuten gültige Berechtigung, nach dem Code ein Konto anzulegen (nur als Hash) |
| `sessions` | Sitzungen, nur als Hash; Cookie `HttpOnly`, `SameSite=Lax`, in Produktion `Secure` |
| `bookings` | Anmeldungen mit Erstbesuch, Begleitung (0–2), Anrufwunsch, Frage, Abmeldung mit Grund. Ein eindeutiger Index verhindert doppelte aktive Anmeldungen. |
| `pickups` | Abholbestätigung je Termin durch die Gruppe |
| `dev_outbox` | nur Entwicklung: nicht verschickte Nachrichten |
| `tenants` | Mandanten (Gemeinden). Gruppen, Aktivitäten und Communities können einem Mandanten zugeordnet sein. Noch ohne eigene Verwaltung. |
| `user_profiles` | Anzeigename, Benutzername, Sichtbarkeit, Altersstufe (nur `adult` zugelassen), Bestätigung „ab 18“. Wird für jedes Konto per Trigger angelegt. |
| `communities` | Profil, Kategorie, Sichtbarkeit (öffentlich/privat/versteckt), Beitritt (offen/Anfrage/Einladung), Regeln, Status (aktiv/archiviert/ausgesetzt). Unzulässige Kombinationen verhindert die Datenbank. |
| `community_members` | Mitgliedschaft mit Rolle Eigentümer/Administration/Moderation/Redaktion/Mitglied, Einschränkung mit Frist und Begründung; genau ein Eigentümer je Community (eindeutiger Index) |
| `community_join_requests`, `community_invites`, `community_bans` | Anfragen (höchstens eine offene je Person), Einladungen (nur Hash des Links, Ablauf, Nutzungsgrenze, widerrufbar), Sperren mit Begründung |
| `community_posts` | Beiträge (Migration 008): `community_id` ist Pflicht (NOT NULL, Fremdschlüssel, ein Trigger verbietet das Verschieben). Art Beitrag/Ankündigung, Text, Überschrift, https-Link, Verweis auf Veranstaltung, Angebot oder geteilten Beitrag, Status (wartet, veröffentlicht, nicht freigegeben, entfernt, gelöscht), angeheftet, Kommentare geschlossen, Löschfrist. `community_announcements` ist nur noch eine Sicht darauf. |
| `chat_channels`, `chat_messages` | Chats (Migration 009): Kanal ist genau einer Community (Chat oder Ankündigungen, je höchstens einer) oder einer Veranstaltung zugeordnet (CHECK, Trigger gegen Verschieben); Nachrichten mit fortlaufender Nummer, Kennung gegen Doppel (`channel_id, author_id, client_id` eindeutig), Antwort nur im selben Kanal, Status veröffentlicht/gelöscht/entfernt, Löschfrist. Dazu `chat_message_edits` (frühere Fassungen für die Prüfung), `chat_message_media`, `chat_reads` (eigener Lesestand, Benachrichtigungen, Stummschalten), `user_blocks`, `chat_bans`, `chat_log` (unveränderlich). |
| `post_media`, `post_comments`, `post_likes`, `post_saves`, `post_views` | Bilder je Beitrag; Kommentare mit genau einer Antwortebene (Trigger: gleiche Community, keine tiefere Ebene); Likes, Gemerktes und Aufrufe mit zusammengesetztem Primärschlüssel – doppelte Einträge sind technisch unmöglich |
| `engagement_events` | Ereignisse für ein späteres Belohnungssystem (Like erhalten, Kommentar als hilfreich markiert, Beitrag geteilt), eindeutig je Art/Gegenstand/Person. Es werden **keine** Credits vergeben; `credit_ledger` bleibt unberührt. |
| `community_log` | unveränderlicher Verlauf aller Verwaltungsaktionen (Trigger sperren Ändern und Löschen) |
| `reports` | Meldungen (Community, Ankündigung, Beitrag, Kommentar, Bild, Person in einer Community, Veranstaltung/Aktivität, Angebot), Status offen/in Bearbeitung/erledigt/verworfen. Meldungen zu Inhalten einer Community tragen `community_id`: zuerst entscheidet deren Moderation, sie kann an das Team übergeben. |
| `report_events` | unveränderlicher Bearbeitungsverlauf je Meldung (Trigger) |
| `moderation_appeals` | Einsprüche gegen Aussetzung/Ablehnung, höchstens einer offen je Gegenstand; wer die Maßnahme traf, steht mit (Vier-Augen-Prinzip) |
| `event_invites`, `event_guests` | Einladungslinks privater Veranstaltungen (nur Hash, Ablauf, Nutzungsgrenze, widerrufbar) und angenommene Gäste (entfernbar) |
| `notifications` | Benachrichtigungen im Postfach (Absage, Änderung, Moderation, Einspruch). Kein E-Mail- oder SMS-Versand. |
| `rate_limit_hits` | Anfragebegrenzung, gemeinsam für alle Serverprozesse (Migration 003) |
| `ticket_types`, `ticket_orders`, `ticket_order_items`, `tickets`, `ticket_checkins`, `idempotency_keys` | **nur Schema, ungenutzt** (Migration 004) – Vorbereitung für Ticketing: Kontingente, Reservierungen, Bestellungen mit Idempotenzschlüssel, QR-Tickets (nur Hash des Codes), Einlass nur einmal. Keine Gebührenhöhe festgelegt (P-04 offen). |

Jede Tabelle ohne eigene fortlaufende Nummer hat `ins_seq` (Migration 005): eindeutige Einfügereihenfolge für stabiles Sortieren bei gleichem Zeitpunkt.

Migration 004 erweitert `activities` zur gemeinsamen Tabelle für Gruppenangebote und Veranstaltungen: `kind` (group_offer, public, club, school, municipal, community, private), `visibility` (public/community/invite), `organizer_type`, `pricing`, `published_at`, `cancelled_at`; Status zusätzlich `approved`, `cancelled`, `completed`. Die Datenbank erzwingt: private Einladung ⇔ nur Gäste, immer kostenlos; „nur Mitglieder“ braucht eine Community. Regeln für Veranstaltungen: `docs/architektur/02_ROLLEN_RECHTE_SICHERHEIT.md` §5–7.

**Statusmodell** (Übergänge prüft nur der Server, `server/activities.js`):

| Aktion | Wer | von | nach | Begründung |
|---|---|---|---|---|
| Einreichen | Gruppe | Entwurf, Überarbeitung nötig | Eingereicht | – (alle Pflichtangaben werden geprüft) |
| Zurückziehen | Gruppe | Eingereicht | Entwurf | – |
| Prüfung übernehmen | Team | Eingereicht | In Prüfung | – |
| Zur Überarbeitung zurückgeben | Team | Eingereicht, In Prüfung | Überarbeitung nötig | Pflicht |
| Freigeben | Team | Eingereicht, In Prüfung | Veröffentlicht | – (Prüfliste darf keine Fehler haben) |
| Ablehnen | Team | Eingereicht, In Prüfung | Abgelehnt | Pflicht |
| Aussetzen | Team | Veröffentlicht | Ausgesetzt | Pflicht |
| Wieder freigeben | Team | Ausgesetzt | Veröffentlicht | – (Prüfliste) |

Bearbeiten kann die Gruppe nur Entwürfe und zurückgegebene Aktivitäten. Beim Aussetzen bleiben bestehende Anmeldungen gültig; die Zahl steht im Verlauf, die Betroffenen sehen einen Hinweis und können sich weiter abmelden. Eine automatische Nachricht an sie gibt es noch nicht (kein Versand).

**Öffentlich sichtbar** ist eine Aktivität nur, wenn alles zutrifft:
- Sie ist freigegeben und hat eine Zusage für Neue.
- Die Gruppe ist geprüft.
- Ansprechperson und Vertretung sind verschiedene, bestätigte Personen derselben Gruppe.
- Ein Treffpunkt ist beschrieben.

Die Prüfung läuft auf dem Server, bei der Liste, bei der Einzelansicht und bei jeder Buchung.

**Plätze** werden in einer Transaktion geprüft: Belegt = Anmeldungen + Begleitpersonen. Gleichzeitige Anfragen können die Grenze nicht überschreiten.

**Schutz:**
- Rollen werden bei jeder Anfrage auf dem Server geprüft: Personen kommen nicht an Gruppen- oder Team-Endpunkte (403), ohne Anmeldung gibt es 401.
- Gruppen sehen und ändern nur eigene Aktivitäten, nur Vornamen der Angemeldeten und keine Kontaktdaten. Fremde Datensätze antworten mit 404.
- Öffentliche Antworten werden aus einer festen Feldliste gebaut, nie aus dem ganzen Datensatz. Das Treffpunkt-Telefon gibt es nur für Personen mit aktiver Anmeldung.
- Schreibende Anfragen nehmen nur JSON an, und nur von derselben Herkunft (Origin-Prüfung gegen CSRF).
- Code-Anfragen sind je Adresse und je IP-Adresse begrenzt.
- Bekannte und unbekannte Adressen bekommen dieselbe Antwort.

## Was echt ist und was simuliert

**Echt** (Server und Datenbank):
- Aktivitäten entdecken, filtern und öffnen.
- Anmelden mit Code: neues Konto und bestehendes Konto, auch für Gruppen und Team.
- Termin buchen, mit Plätzen, Begleitung, Anrufwunsch und Frage.
- Doppelte Anmeldung verhindern.
- Abmelden vom Termin bis zum Beginn.
- Vorab-Anruf nachträglich wünschen.
- Nach dem Termin wieder anmelden.
- Abmelden vom Gerät und Konto löschen.
- Für Gruppen: Aktivität anlegen, als Entwurf speichern, einreichen, zurückziehen, nach Rückgabe überarbeiten; Aktivitätenliste mit Status, Begründung und Verlauf; Teilnehmerliste je Termin; Abholung bestätigen.
- Für das Team: Warteschlange nach Status, Prüfung mit Prüfliste, Freigeben, Zurückgeben, Ablehnen, Aussetzen, Wieder freigeben, unveränderlicher Verlauf.

- Communities: entdecken, suchen, gründen, bearbeiten, archivieren und wiederherstellen; beitreten, anfragen, austreten; Anfragen annehmen und ablehnen; Rollen vergeben, entfernen, sperren, Sperre aufheben; Eigentum übertragen; Einladungslinks erstellen, annehmen, widerrufen; Ankündigungen veröffentlichen und entfernen; melden; Verlauf; Einspruch gegen eine Aussetzung.
- Veranstaltungen: entdecken mit Suche und Filtern, Detailseite, Anmelden/Abmelden mit Kapazität; Assistent in fünf Schritten mit Vorschau und Prüfliste; Arten öffentlich, Verein, Schule, Gemeinde, Community, privat mit je eigener Freigabe; Verwaltung mit Status, Ändern nach Freigabe (mit Verlauf und Benachrichtigung), Absage mit Begründung, Teilnehmende, Einladungslinks, Gäste entfernen, Einspruch; Postfach mit Benachrichtigungen.
- Moderation (Team): Dashboard mit Zahlen, Meldungen filtern, übernehmen, Notiz, Maßnahme, abschließen, wieder öffnen; Veranstaltungen prüfen und aussetzen; Communities aussetzen und freigeben; Einsprüche mit Vier-Augen-Prinzip. „Problem melden“ bei Gruppenangeboten geht jetzt ebenfalls an den Server.

- Organisationen (Phase 6): öffentliches Profil `#/organisation/:slug` (nur geprüft und veröffentlicht; nie Verantwortliche, Prüfnotizen oder private Kontakte), Antrag mit Prüfung durch das Team, Übernahme-Anfragen (Inhaber/in entscheidet, sonst das Team), mehrere Verantwortliche mit Rollen und freigegebenen Aufgaben, Einladungslinks, Vorschläge der Redaktion mit Übernahme durch die Verwaltung, Übertragen, Deaktivieren, Logo/Titelbild über dasselbe Bildmodul, Gemeinden und Communities verknüpfen, Veranstaltungen über das bestehende Veranstaltungsmodul (Zuordnung nur zu verknüpften Gemeinden und zustimmenden Communities), unveränderlicher Verlauf, Suche und Filter nach Art und Ort unter „Vor Ort“. Profilaufrufe werden bewusst nicht gezählt.
- Beiträge und Social (Migration 008): Feed nur aus eigenen Communities, Beiträge mit bis zu 4 Bildern, Überschrift, Link, Veranstaltung oder Angebot; bearbeiten und löschen; Likes, Kommentare mit Antworten, hilfreich markieren, speichern, in eigene Communities teilen, Aufrufe (nur Verfasser/in und Moderation sehen sie); Rollen inkl. Redaktion, Regeln für Beiträge, Vorab-Freigabe, Einschränken; Melden mit Moderation in der Community und Übergabe an das Team; Profil- und Titelbild; direkte Einladungen; offizielle Gemeinde-Communities; Entdecken; entfernte Inhalte werden nach 90 Tagen, ungenutzte Uploads nach 24 Stunden gelöscht.
- Angebote und Gebühren (Migration 007): lokale Angebote mit Rollen (Redaktion bereitet vor, Verwaltung veröffentlicht), Gültigkeit, Melden und Entfernen durch das Team; Communities im Betrieb einer Organisation (Unternehmen erst nach Team-Freigabe); Gebührenregeln durch das Team mit Verlauf; Beispielrechnung; Einnahmen-Bereich (zeigt nur echte Zahlungen, also heute 0 €).
- Chats (Migration 009): Community-Chat, Ankündigungskanal, Veranstaltungs-Chat; Echtzeit über Server-Sent Events (nur Signale, Inhalte über die rechtegeprüfte API), Nachladen nach Verbindungsabbruch, Senden ohne Doppel; Antworten, Bearbeiten, Löschen, Bilder, Links; Ungelesen in der Navigation, Benachrichtigungen ohne Flut, Stummschalten; Melden, Blockieren, Entfernen und Ausschließen durch die Moderation mit Verlauf; Mitteilungen von Gemeinden im Ankündigungskanal der offiziellen Community. Keine Direktnachrichten.
- Tickets (Phase 11, Migration 007 PostgreSQL): nur kostenlose Tickets. Ticketarten je Veranstaltung mit Kontingent, Höchstzahl pro Person, Verkaufszeitraum, aktiv/pausiert/archiviert; Bestellung in drei Schritten (Auswahl → Prüfen mit 10 Minuten Reservierung → verbindlich), ohne Zahlungsschritt, doppelte Absendung wird erkannt; „Meine Tickets“ (`#/tickets`) mit kommenden und vergangenen Tickets; digitales Ticket mit QR-Code und Druckansicht; Stornieren durch Inhaber/in (bis Beginn) und Veranstalter (mit Begründung); Kennzahlen und Teilnehmerliste für Verantwortliche; Einlass (`#/einlass/:id`) mit Kamera, Foto oder Code-Eingabe, Einlass genau einmal; Einlasskräfte nur per widerrufbarem Einladungslink; Absage der Veranstaltung macht alle Tickets ungültig; Postfach-Hinweise. Beispiel: „Neujahrskonzert im Bürgerhaus“ (Kulturbüro).
- Tickets, Phase 12: Weitergabe per einmaligem Link (nur wenn die Veranstaltung sie je Ticketart erlaubt; neuer QR-Code für die neue Person, der alte wird ungültig; `#/ticket-uebernehmen/:token`); Einlass bei Netzproblemen (kein Einlass ohne Serverbestätigung, automatische Wiederholung ohne Doppel-Einlass, „Letzten Scan erneut abrufen“); Kamera mit Wechsel vorne/hinten, Alternative bei verweigerter Kamera; Konto löschen storniert gültige Tickets; Datenbankrechte (RLS) auf allen Tickettabellen; `/api/health` und Betriebsübersicht `/api/team/ops`. Datenschutz, Betrieb und Offline-Einlass: `docs/architektur/05_BETRIEB_DATENSCHUTZ_TICKETS.md`.
- Release-Prüfung, Phase 13: Sicherung und Wiederherstellung als Test (`test/backup.test.js`: `pg_dump` → `pg_restore` in eine neue Datenbank, alle Tabellen verglichen, Anwendung läuft auf der Kopie); Grenzfälle der Weitergabe, Einlass während einer Absage und zwei Serverinstanzen auf einer Datenbank (`test/release.test.js`); Lasttest um Einlass bei Verbindungsabbruch und PostgreSQL-Neustart erweitert. Der Server prüft beim Start, ob der Serverschlüssel zur Datenbank passt (Migration 011; im Betrieb sonst kein Start, `CIRUNO_ACCEPT_NEW_SECRET=1` für einen bewussten Wechsel). **Den Serverschlüssel immer mit der Datenbank sichern.**
- Gemeinden (Phase 5): Mandanten mit öffentlichem Profil und Veröffentlichungsstatus, Logo und Titelbild als echter Upload (PNG/JPEG, ≤ 2 MB, Inhalt geprüft, Metadaten entfernt), Mitarbeitende mit Rollen je Gemeinde (Inhaber/in, Verwaltung, Redaktion) über Einladungslinks, offizielle Mitteilungen mit Verteilung ins Postfach der Folgenden, Folgen/Entfolgen, Verknüpfungen mit Organisationen (Angefragt, Eingeladen, Verknüpft, Abgelehnt, Beendet) von beiden Seiten, Gemeinde-Veranstaltungen über das bestehende Veranstaltungssystem (mit Zuordnung zu einer Community), unveränderlicher Verlauf, Team-Verwaltung (anlegen, Inhaber-Link, pausieren), „Vor Ort entdecken“.

**Noch simuliert** (nur im Browser, gekennzeichnet):
- Versand von E-Mail und SMS. Nachrichten zu Gruppenangeboten erscheinen nur im Browser unter „Postfach“; Benachrichtigungen zu Veranstaltungen und Moderation liegen echt auf dem Server, werden aber nicht verschickt. Auch Gruppen erfahren von Entscheidungen des Teams nur über ihre Aktivitätenliste.
- „Zeit vorspulen“, „Niemand da?“, Rückmeldungen und Folgefragen nach dem Termin.
- Fragen an Gruppen und deren Antworten.
- Gemerkte Aktivitäten, Vorlieben, Vormerken bei ausgebuchten Terminen.
- Daten-Export.
- Bei Gruppen: Übersicht mit Aufgaben, Termin absagen, Ort ändern, Angaben bestätigen, Ansprechpersonen und Profil. Veröffentlichte Aktivitäten können noch nicht bearbeitet werden.
- Fotos: nur Auswahl aus Beispielbildern, kein Hochladen.
- Die Links aus E-Mails an Gruppen.
- Im Team-Bereich alles außer Prüfung und Moderation: Prüfung von Gruppen und Ortsänderungen, Abholbestätigungen, Fragen, Kennzahlen, Zeiterfassung. Diese Seiten sind jetzt hinter der Team-Anmeldung, zeigen aber weiter nur Beispieldaten aus dem Browser.

- Zahlungen, Auszahlungen, Credits, Jobs-Vermittlung und gesponserte Beiträge: nur Datenmodell bzw. Konzept, keine Funktion. Die Ereignisse für Credits werden gesammelt, aber nicht verrechnet.
- Bei Veranstaltungen: Warteliste, Bild-Upload, kostenpflichtige Tickets (kostenpflichtige Veranstaltungen bleiben Entwurf; kein Zahlungsanbieter, Gebühr P-04 offen), PDF-Datei des Tickets (es gibt eine Druckansicht, die der Browser als PDF speichern kann), Offline-Einlass ohne Netz.

**Bekannte Grenzen:**
- Die Prüfung neuer Gruppen (Verifizierung) ist noch nicht echt. Eine Aktivität einer nicht verifizierten Gruppe kann das Team deshalb nicht freigeben (Beispiel: Seniorenbüro).
- Die Entfernung in der Suche wird aus dem gewählten Stadtteil geschätzt; es gibt keine Geokodierung.
- Laut PRODUCT_REQUIREMENTS §6.3 sollen Aktivitäten etablierter Gruppen nach 8 Wochen ohne Vorabprüfung erscheinen (Stichprobe 20 %). Umgesetzt ist bisher nur die Vorabprüfung für alle; siehe offene Entscheidungen.
- Die Beispieldaten (`src/data/seed.js`) werden an den Browser ausgeliefert, enthalten aber keine Telefonnummern mehr.
