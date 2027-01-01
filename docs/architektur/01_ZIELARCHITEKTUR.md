# Zielarchitektur CIRUNO-Plattform

Stand: 10.12.2026 · Gilt für Phase 1–7 · Bestandsaufnahme: [00_BESTANDSAUFNAHME](00_BESTANDSAUFNAHME.md) · Rechte und Sicherheit: [02_ROLLEN_RECHTE_SICHERHEIT](02_ROLLEN_RECHTE_SICHERHEIT.md)

## 1. Grundform: modularer Monolith

Ein Prozess, eine Datenbank, klar getrennte Module. Keine Microservices: Ein kleines Team kann sie weder betreiben noch konsistent absichern; Transaktionen über Buchung, Ticket und Zahlung brauchen eine Datenbank.

```
server.js                    HTTP, statische Dateien, /api → Router
server/http.js               Router, Fehler (HttpError), JSON lesen/schreiben, Eingabe-Helfer
server/db.js                 Verbindung, Migrationen, Transaktionen
server/context.js            Anfrage-Kontext: Konto, Plattformrolle, Rate-Limits, Uhr
server/api.js                bestehende Endpunkte (Aktivitäten, Buchung, Gruppen, Team) – wird schrittweise in Module zerlegt
server/modules/
  identity/      (auth.js)   Code-Login, Sitzungen                                  [besteht]
  profiles.js                Anzeigename, Benutzername, Sichtbarkeit               [Phase 2: Grundlage]
  communities.js             Communities, Mitgliedschaften, Rollen, Anfragen,
                             Einladungen, Sperren, Ankündigungen, Community-Verlauf [Phase 2]
  moderation.js              Meldungen, CIRUNO-Aussetzung                          [Phase 2: Grundlage]
  events/        (activities.js) Event-Typen, Status, Freigabe, Sichtbarkeit       [besteht, Phase 3 erweitert]
  bookings                   Anmeldungen, Kapazität                                [besteht in api.js]
  organizations.js           Organisationen: Profil, Antrag/Übernahme, Rollen je Organisation, Einladungen, Verknüpfungen, Verlauf  [Phase 6, umgesetzt]
  messaging.js               Unterhaltungen, Nachrichten, Gelesen-Status, SSE      [Phase 4]
  notifications.js           In-App-Benachrichtigungen, später E-Mail/SMS          [Phase 4]
  municipalities.js          Gemeinden, Rollen je Gemeinde, Mitteilungen, Folgen, Organisations-Verknüpfungen, Verlauf, „Vor Ort“  [Phase 5, umgesetzt]
  media.js                   Bild-Upload mit Inhaltsprüfung und Metadaten-Entfernung  [Phase 5, umgesetzt]
  ticketing.js, payments.js  Ticketarten, Bestellungen, Tickets, Einlass, Gebühren [Phase 6]
  analytics.js, admin.js                                                           [Phase 5–7]
```

**Regel:** Ein Modul liest fremde Tabellen nur über exportierte Funktionen des besitzenden Moduls (z. B. `communities.canView(user, id)`), nie direkt per SQL. Ausnahme: Fremdschlüssel. So bleiben Berechtigungsregeln an einer Stelle.

## 2. Architekturentscheidungen (ADR)

| ADR | Entscheidung | Alternativen | Folge / Umkehrbarkeit |
|---|---|---|---|
| 01 | **Bestehende Node-Codebasis erweitern**, kein Neustart. | Next.js/NestJS-Neubau | Funktionierende, getestete Sicherheitsbasis bleibt. Umkehrbar: Module sind framework-unabhängig geschrieben. |
| 02 | **SQLite bis einschließlich Phase 5, PostgreSQL vor Ticketing mit Echtgeld.** SQL wird portabel gehalten (keine SQLite-Spezialfunktionen außer JSON). | Sofort PostgreSQL | Heute keine Infrastruktur nötig, Tests laufen ohne Server. Kosten der Umstellung steigen mit jeder Migration; deshalb **spätestens vor Phase 6**. Für mehrere Gemeinden mit Last ist PostgreSQL ohnehin nötig. **Entscheidung der Produktleitung erforderlich** (Hosting, Kosten). **Umgesetzt in Phase 10 (18.12.2026):** PostgreSQL ist die einzige Datenbank der Anwendung; Übernahme alter SQLite-Bestände mit Prüfbericht. Siehe `04_DATENBANK.md`. |
| 03 | **Frontend: bestehende Single-Page-App** (ES-Module, Hash-Router, kein Build). | React/Vue/Svelte mit Build | Für Communities und Events ausreichend. Für Chat (viele Live-Aktualisierungen) und Ticket-Checkout wird es eng. Neu bewerten vor Phase 4. |
| 04 | **Echtzeit über Server-Sent Events** (eine Verbindung je Tab, Nachrichten per `POST`). | WebSocket, Polling | Kein Zusatzpaket, läuft über normales HTTP und Proxy; reicht für Chats in Communities. Bei mehreren Serverprozessen braucht es eine Verteilung (PostgreSQL `LISTEN/NOTIFY`). **Umgesetzt (Migration 009):** `GET /api/chat/stream` überträgt nur Signale, keine Inhalte; Neuverbindung mit Nachladen ab der letzten Nachrichtennummer. **Phase 10:** Verteilung über PostgreSQL `LISTEN/NOTIFY`; mehrere Serverprozesse getestet. |
| 05 | **Mandantenfähigkeit per `tenant_id`-Spalte** (eine Installation, eine Datenbank). | Datenbank je Gemeinde | Nutzer gehören mehreren Gemeinden/Communities an → getrennte Datenbanken passen nicht. Abgrenzung über serverseitige Prüfung; mit PostgreSQL zusätzlich Row-Level-Security. **Umgesetzt:** Tickets (Phase 12, Migration 008), alle übrigen Bereiche – Gemeinden, Organisationen, Communities, Beiträge, Chats, Veranstaltungen, Buchungen, Angebote, Benachrichtigungen (Phase 14, Migration 012). Zwei Linien: Code prüft und erklärt, Datenbank verweigert fremde Zeilen auch bei vergessener Prüfung. Siehe `04_DATENBANK.md` 9a/9b. |
| 06 | **Rechte kontextbezogen** (Mitgliedschaft × Rolle × Ressource), Plattformrolle nur für CIRUNO-Admins. | Globale Rollen | Eine Person kann Eigentümerin einer Community und einfaches Mitglied einer anderen sein. Siehe 02. |
| 07 | **Zahlungen nur über einen Zahlungsdienstleister mit Plattform-/Marktplatzfunktion.** Richtung seit 16.12.: **Stripe Connect** (Express-Konten, Destination Charges mit Plattformgebühr); Alternative Mollie Connect. Keine Kartendaten bei CIRUNO. | Eigene Abwicklung, Adyen | Begründung und Vergleich in `03_ZAHLUNGEN.md`. Umkehrbar bis zur ersten echten Zahlung. Vertragliche, steuerliche und aufsichtsrechtliche Prüfung nötig. |
| 09 | **Keine Veröffentlichung außerhalb einer Community.** Beiträge, Ankündigungen und gesponserte Inhalte gehören immer zu einer Community. Profile von Organisationen und Gemeinden zeigen strukturierte Inhalte (Veranstaltungen, Angebote), keine freien Beiträge. | Allgemeiner Feed | Siehe Konflikt K-01 in `02_ROLLEN_RECHTE_SICHERHEIT.md` (Mitteilungen der Gemeinden). |
| 10 | **Gemeinsame Betriebsmessung in der Datenbank** (Phase 14): jede Instanz schreibt Zuwächse in 5-Minuten-Fenster, ohne Personenbezug. | Prometheus/OpenTelemetry, Zähler je Prozess | Kein Zusatzdienst für den Pilot; Ausfälle der Datenbank sind aus der Anwendung heraus nicht vollständig sichtbar → externes Monitoring (`/api/health`) bleibt Pflicht. Umkehrbar: später Export an Prometheus. |
| 11 | **Statuswechsel einer Veranstaltung mit Zeilensperre, Absage idempotent** (Phase 14). Absage in READ COMMITTED statt SERIALIZABLE. | Wiederholung bei Serialisierungskonflikt | Unter vielen gleichzeitigen Scans lief die Absage vorher wiederholt an. Jetzt: 12 gleichzeitige Absagen über 2 Instanzen + 24 Scans → genau ein Übergang, je Person eine Benachrichtigung, zweite Absage antwortet „bereits abgesagt“ (200). |
| 08 | **Keine Minderjährigenkonten, keine Direktnachrichten, kein Echtgeld** bis zur Rechts- und Sicherheitsprüfung. Technisch vorbereitet, per Schalter gesperrt. | – | Vom Auftrag verlangt. |

## 3. Datenmodell (Ziel, vereinfacht)

```
tenants ─┬─< organizations ─< organization_members >─ users ─ user_profiles
         ├─< communities ─< community_members >──────┘   │
         │        ├─< community_join_requests            ├─< sessions
         │        ├─< community_invites                  ├─< bookings / orders ─< tickets
         │        ├─< community_announcements            └─< reports, blocks
         │        └─< community_log (unveränderlich)
         └─< activities (=Events) ─< activity_events (unveränderlich)
                  │  community_id, organization_id/provider_id, type, visibility
                  ├─< bookings (kostenlos)     ├─< ticket_types ─< order_items
                  └─< conversations ─< messages (Event-Chat)
communities ─< conversations (Community-Chat, Ankündigungskanal)
```

`tenant_id IS NULL` bedeutet „überregional“ (z. B. eine unabhängige Online-Community). Eine Gemeinde sieht nur Datensätze mit ihrer `tenant_id` und nie Mitgliederlisten privater Communities, Chats oder Personendaten.

## 4. API-Konzept

- REST mit JSON unter `/api/…`, ein Präfix je Modul: `/api/communities`, `/api/events` (heute `/api/activities`, Umbenennung erst mit Phase 3 und mit Alias), `/api/me/...`, `/api/team/...` (CIRUNO-Admin), `/api/tenants/:id/...` (Gemeinde).
- **Fehlerformat** einheitlich: `{ error: "code", message: "Satz für Menschen", fields?: { feld: "Hinweis" } }`; 401 nicht angemeldet, 403 keine Berechtigung, 404 nicht vorhanden **oder nicht sichtbar** (verbirgt Existenz privater Ressourcen), 409 Zustandskonflikt, 422 Eingabefehler, 429 zu viele Anfragen.
- **Antworten nur aus DTO-Funktionen** mit Feld-Whitelist, nie ganze Zeilen.
- **Schreibende Anfragen:** nur JSON, Origin-Prüfung, Transaktion, Verlaufseintrag bei Rollen-, Status- und Moderationsänderungen.
- **Idempotenz** (ab Phase 6): `Idempotency-Key` bei Bestellungen und Erstattungen.

## 5. Phasenplan, an der Codebasis konkretisiert

| Phase | Inhalt | Baut auf | Ergebnis prüfbar durch |
|---|---|---|---|
| 1 | Module/Router trennen, Migration 003 (Mandant, Profil, Communities, Meldungen), Rechtemodell | `server/api.js`, `db.js` | Alle bisherigen Tests grün + neue Rechtetests |
| 2 | Communities vollständig (API + Oberfläche), Verknüpfung mit Aktivitäten, Navigation „Communities“ | Phase 1 | API-Tests, Browser-Test mobil/Desktop |
| 3 | **Umgesetzt (10.12.):** Event-Typen, Sichtbarkeit, private Einladungen, Community-Events, typabhängige Freigabe, Assistent mit Vorschau, Verwaltung mit Änderungen/Absage/Verlauf, Moderations-Dashboard (Migration 004). **Offen:** Organisationen mit mehreren Verwaltern, Warteliste, Bild-Upload | `events.js`, `moderation.js` | `test/events.test.js`, `test/moderation.test.js`, `test/e2e-events.mjs` |
| 4 | **Umgesetzt (Migration 009):** Community-Chat, Ankündigungskanal, Veranstaltungs-Chat; SSE mit Rechteprüfung je Signal; Antworten, Bearbeiten, Löschen, Bilder; Ungelesen und Stummschalten; Melden (Community-Moderation bzw. Team), Blockieren, Entfernen, Ausschließen mit unveränderlichem Verlauf; Mitteilungen der Gemeinden im Ankündigungskanal der offiziellen Community. **Offen:** Direktnachrichten (P-02), Push/E-Mail, Lasttest, Verteilung auf mehrere Serverprozesse | Phase 2–3 | `test/chat.test.js`, `test/e2e-chat.mjs` |
| 5 | **Umgesetzt (Migration 005):** Gemeinden als Mandanten mit Profil und Veröffentlichung, Rollen je Gemeinde, Mitteilungen, Folgen, Organisationen einladen/anfragen, Gemeinde-Veranstaltungen über das offizielle Gemeinde-Konto im bestehenden Veranstaltungsmodul, Kennzahlen ohne Personenbezug, Team-Verwaltung | `tenant_id` aus 003 | Mandanten-Trennung, IDOR, Rollen, Upload (API + Browser) |
| 5b | **Umgesetzt (Migration 006):** Organisationssystem – öffentliche Profile, Antrag und Prüfung durch das Team, Übernahme-Anfragen, `org_members` mit vier Rollen und freigegebenen Aufgaben, Einladungen, Redaktionsvorschläge, Übertragen/Deaktivieren, Gemeinde- und Community-Verknüpfungen, Veranstaltungen über `events.js`, Verlauf. Der alte Anbieterbereich (`/anbieter`, `users.provider_id`) bleibt für Gruppenangebote bestehen | `providers`, Phase 5 | `test/organizations.test.js`, `test/e2e-organizations.mjs` |
| 6a | **Umgesetzt (Migration 007):** Organisationsarten als Tabelle (`org_kinds`, neu „Einzelhandel“), lokale Angebote (Aktion, Rabatt, Dienstleistung, Stelle) mit Rollen und Moderation, Communities im Betrieb einer Organisation (Freigabe je Art, Unternehmen erst nach Team-Freigabe), versionierte Gebührenregeln, Einnahmen-Bereich, Zahlungs- und Credit-Tabellen als Schema ohne Nutzung | `providers`, `communities.js`, `moderation.js` | `test/offers-payments.test.js`, `test/e2e-offers.mjs` |
| 6b | **Umgesetzt (Migration 008):** Beiträge nur in Communities (Schema, API, Oberfläche), Feed aus eigenen Communities, Bilder, Kommentare mit einer Antwortebene, Likes, Speichern, Teilen, Aufrufe, Rolle Redaktion, Regeln für Beiträge, Vorab-Freigabe, Einschränken, Meldungen mit Moderation in der Community und Übergabe an das Team, direkte Einladungen, offizielle Gemeinde-Communities, Aufbewahrung, Ereignisse für Credits (ohne Vergabe). Ankündigungen sind jetzt Beiträge der Art „Ankündigung“ | `communities.js`, `moderation.js`, `media.js` | `test/social.test.js`, `test/e2e-social.mjs` |
| 6 | PostgreSQL; Ticketing im Testmodus des Zahlungsdienstleisters; QR-Einlass; Gebühren; Erstattung; Auszahlung | Buchungen | Doppelzahlungs-, Doppelscan-, Erstattungstests |
| 7 | Professionalisierung: Monitoring, Backup/Restore-Probe, Barrierefreiheit-Audit, 2FA für Admins, Deployment | alles | Checklisten, Wiederherstellungstest |

## 6. Navigation (Ziel)

Mobil fünf Bereiche: **Entdecken · Communities · Erstellen · Chats · Profil**. Desktop: obere Leiste mit Suche, Benachrichtigungen, Konto; Verwaltungsbereiche (Gruppe, Gemeinde, Team) als eigener Arbeitsbereich mit Seitennavigation, nur sichtbar mit passender Rolle.

**Regel gegen tote Menüpunkte:** Ein Bereich erscheint in der Navigation erst, wenn er echt funktioniert. Stand 10.12.2026: **Entdecken** (Umschalter „Gruppen für Neue | Veranstaltungen“), **Communities**, **Erstellen** (Veranstaltung, Community, Gruppenangebot), **Termine** (Umschalter „Gruppenangebote | Veranstaltungen“), **Konto**; das Postfach ist als Glocke oben rechts erreichbar und zeigt echte Server-Benachrichtigungen. Seit Phase 4 (16.12.2026) steht **Chats** mit Zahl der Ungelesenen in der Leiste; mobil lautet die Leiste jetzt wie im Ziel „Entdecken · Communities · Erstellen · Chats · Profil“, „Termine“ ist über Profil und am Desktop direkt erreichbar. Team: „Moderation“ ersetzt das frühere simulierte Meldungs-Board.
