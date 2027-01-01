# Phase 0: Bestandsaufnahme vor der Plattform-Erweiterung

Stand: 10.12.2026 · Grundlage: Code in `prototype/` (Server, Datenbank, Tests) und `docs/` (Produkt, Design, Testing).
Kennzeichnung: **I** implementiert und automatisiert getestet · **S** nur simuliert (Browser, Beispieldaten) · **O** fehlt.

## 1. Was tatsächlich funktioniert

| Bereich | Stand | Beleg |
|---|---|---|
| Server: Node 22 ohne Abhängigkeiten, eigener Router, JSON-API, statische Auslieferung mit Whitelist | I | `server.js`, `server/api.js` |
| Datenbank: **seit Phase 10 PostgreSQL** (`pg`, Pool, `SERIALIZABLE`-Transaktionen je Anfrage mit Wiederholung), nummerierte Migrationen mit Prüfsumme; SQLite nur noch als Quelle für die einmalige Übernahme | I | `server/db.js`, `server/migrations/`, `docs/architektur/04_DATENBANK.md` |
| Anmeldung ohne Passwort: 6-stelliger Code (HMAC gespeichert, 10 min, 5 Versuche), Sitzungs-Cookie `HttpOnly`/`SameSite=Lax`, Rate-Limit je Adresse und IP, gleiche Antwort für bekannte und unbekannte Adressen | I | `server/auth.js`, `test/api.test.js` |
| Versand: nur Entwicklungsablage; ohne Versanddienst ehrliche 503 statt vorgetäuschter Zustellung | I | `server/delivery.js` |
| Aktivitäten entdecken, filtern, Detailseite (Erwartungskarte), öffentliche Antworten aus Feld-Whitelist | I | `test/api.test.js`, `test/e2e.mjs` |
| Buchung mit Kapazitätsprüfung in Transaktion, keine Doppelbuchung (Unique-Index), Abmeldung, Konto löschen | I | dto. |
| Gruppen: Aktivität anlegen (Assistent), Entwurf, Einreichen, Zurückziehen, Überarbeiten; Teilnehmerliste; Abholung bestätigen | I | `test/review.test.js`, `test/e2e-review.mjs` |
| Team: Prüfwarteschlange, Prüfliste, Freigeben/Zurückgeben/Ablehnen/Aussetzen/Wieder freigeben, unveränderlicher Verlauf (DB-Trigger) | I | dto. |
| Rollen: `person`, `provider` (an genau eine Gruppe gebunden), `team`; Prüfung auf dem Server | I | dto. |
| Nachrichten, Erinnerungen, „Niemand da?“, Nachbereitung, Tag 21, Merkliste, Vorlieben, Fragen an Gruppen, Meldungen, Kennzahlen, Gruppenprüfung, Ortsänderungen | S | localStorage, `src/data/store.js` |
| Communities, Chats, Mandanten/Gemeinden, Organisationen mit mehreren Mitgliedern, Tickets, Zahlungen, Profile mit Sichtbarkeit, Minderjährigenschutz | O | – |

## 2. Was übernommen werden kann

- **Server-Grundgerüst und Sicherheitsbasis:** Code-Login, Sitzungen, CSRF-Schutz (nur JSON, Origin-Prüfung), Rate-Limits, Feld-Whitelists, Audit-Tabelle mit Triggern, ehrlicher Versandstatus. Bleibt.
- **Migrationssystem** inklusive Tabellen-Neuaufbau (`-- sencon:rebuild`). Bleibt.
- **Statusmodell und Freigabeprozess** (`server/activities.js`): wird zum Kern von „Event Publishing & Approval“.
- **Buchungen** mit Kapazität: werden zur Grundlage für kostenlose Anmeldungen und später Ticket-Kontingente.
- **Designsystem** (Tannengrün/Papier, Fraunces und Atkinson Next, 48-px-Ziele, Zustände): bleibt Ausgangspunkt, wird um Community-, Chat- und Ticket-Komponenten erweitert.
- **Testaufbau:** `node:test` für die API, Playwright-Harness (`test/e2e-harness.mjs`) für Browserabläufe.

## 3. Was technisch nicht trägt (und was daraus folgt)

| Problem | Gewicht | Entscheidung |
|---|---|---|
| `server/api.js` ist eine einzige Datei (~560 Zeilen) mit allen Bereichen | hoch für 15 Module | **Jetzt beheben:** Module unter `server/modules/` mit gemeinsamem Kontext; Router und Hilfen nach `server/http.js`. Bestehende Endpunkte bleiben unverändert. |
| Rolle ist **eine Spalte am Konto** (`users.role`), Gruppenkonto = genau eine Gruppe | kritisch für Communities, Organisationen, Gemeinden | **Jetzt beheben:** kontextbezogene Mitgliedschaften (Rolle je Ressource). `users.role` bleibt nur für die Plattformrolle (`team` = CIRUNO-Admin) und als Übergang für bestehende Gruppenkonten. |
| Keine Mandanten | hoch | `tenants`-Tabelle und `tenant_id` an Gruppen, Communities, Aktivitäten (nullable = überregional). Siehe Architektur §4. |
| Frontend: eigenes Mini-Framework ohne Komponentenbibliothek, ohne Typen; viel Zustand im localStorage | mittel | Für Phase 2–3 tragfähig. Vor Messaging (Phase 4) und Ticketing (Phase 6) neu bewerten. Keine Neuentwicklung jetzt (Begründung: Architektur ADR-03). |
| ~~SQLite: eine Datei, ein Schreiber~~ **Erledigt in Phase 10:** PostgreSQL. Row-Level-Security ist noch nicht eingeschaltet (Mandantentrennung weiter in der Anwendung) | niedrig | Siehe 04_DATENBANK.md |
| `node:sqlite` „experimentell“ | niedrig | Nur noch im Übernahmewerkzeug benutzt, nicht im Betrieb. |
| Kein Echtzeitkanal | für Chats nötig | Server-Sent Events (ADR-04), kein WebSocket-Framework. |
| Rate-Limit nur im Speicher | niedrig im Pilot | Mit PostgreSQL/Redis-freier Tabelle ersetzen (Phase 7). |

**Kritisches Architekturproblem?** Ja, eines: das Rollenmodell. Communities ohne kontextbezogene Rechte wären ein paralleles System. Es wird als Grundlage in Phase 1 behoben (Migration 003), bevor Communities gebaut werden.

## 4. Widersprüche alte Entscheidungen ↔ neue Vision

Die neue Vision ist eine Entscheidung der Produktleitung (Auftrag vom 10.12.2026). Folgende Entscheidungen aus [PRODUCT_DECISIONS](../produkt/PRODUCT_DECISIONS.md) werden dadurch abgelöst oder eingeschränkt. Eingetragen in PRODUCT_DECISIONS §8.

| Alt | Inhalt | Neu |
|---|---|---|
| D-01, Vision §7 | „Kein soziales Netzwerk“, kein Feed, keine Follower | Communities, Mitgliedschaften, Chats sind Kern. **Bleibt:** kein algorithmischer Feed, keine Likes (nicht verlangt). |
| D-03 | Nur ab 18, keine Altersabfrage | Neue Zielgruppen Jugendliche, Schulen. **Technisch bleibt 18+**, bis Jugendschutz rechtlich geprüft ist (vom Auftrag ausdrücklich verlangt). Datenmodell bereitet Altersstufen vor. |
| D-11 | Kein Chat, Direktnachrichten „nie“ | Community-, Event-, Gruppenchats (Phase 4). **Direktnachrichten bleiben gesperrt**, bis Sicherheitsprüfung vorliegt. |
| D-13 | Gewerbliche Anbieter erst P1, private Gastgeber P2 | Unternehmen, private Veranstalter, private Einladungsevents gehören zur Vision. Freischaltung je Typ an Prüfprozess gebunden. |
| D-25 | Keine Vorauszahlung, Bezahlung nur vor Ort | Ticketverkauf über Zahlungsdienstleister (Phase 6). **Bleibt:** keine Bezahllinks/IBAN in Freitexten. |
| D-31, D-32 | Kostenlos für Menschen; Einnahmen nur von Institutionen | Zusätzlich Ticketgebühren. Kostenlose Veranstaltungen bleiben gebührenfrei (Annahme, zu entscheiden). |
| D-05 | Nur Aktivitäten mit „Neue willkommen“ | Gilt künftig für den Veranstaltungstyp „offenes Gruppenangebot“; andere Typen (Konzert, Schulfest) brauchen die Zusage nicht. Die Prüfliste muss typabhängig werden (Phase 3). |
| Vision §3 | Kernzielgruppe 55+ | Alle Altersgruppen. Designprinzip „Würde statt Vereinfachung“ und große Bedienelemente bleiben, sie schaden Jüngeren nicht. |

Nicht widersprüchlich und **weiter gültig:** D-15/16 (Ansprechperson, Abholung) für Gruppenangebote, D-23 (Code-Login), D-26/27 (Prüfung), D-28 (Meldungen ≤ 24 h), D-30 (DSFA), Leitprinzipien 3, 4, 6, 7.

## 5. Fehlende Funktionen (vollständig neu)

Communities (Profil, Mitglieder, Rollen, Anfragen, Einladungen, Bann, Archiv) · Organisationen mit mehreren Verwaltern · Mandanten/Gemeinden mit eigenen Administratoren · Event-Typen, private Einladungsevents, Sichtbarkeiten · Nutzerprofil mit Anzeigename/Benutzername und Sichtbarkeit · Messaging inkl. Echtzeit · Benachrichtigungen (In-App) · Meldungen und Blockieren als Server-Funktion · Ticketing, Bestellungen, QR, Einlass, Erstattung, Gebühren, Auszahlungen · Statistiken je Mandant · Administration.

## 6. Benötigte Datenbankänderungen (Überblick)

| Migration | Inhalt | Phase |
|---|---|---|
| 003 | `tenants`; `user_profiles` (Anzeigename, Benutzername, Sichtbarkeit, Altersstufe); Communities, Mitglieder, Beitrittsanfragen, Einladungen, Sperren, Ankündigungen, Community-Verlauf; `reports`; `tenant_id`/`community_id` an Aktivitäten und Gruppen | 1–2 (diese Runde) |
| 004 | `organizations` + `organization_members` (Gruppen werden Organisationen mit mehreren Verwaltern; Übernahme von `users.provider_id`), Event-Typ und Sichtbarkeit an Aktivitäten, `event_invites` | 3 |
| 005 | `conversations`, `conversation_members`, `messages`, `message_reads`, `blocks`, `notifications` | 4 |
| 006 | Mandanten-Admins, Zuordnung Organisation ↔ Gemeinde (mit Bestätigung beider Seiten), Statistik-Sichten ohne Personenbezug | 5 |
| 007+ | `ticket_types`, `orders`, `order_items`, `tickets` (signierte Codes), `ticket_scans`, `refunds`, `fee_rules`, `payouts`, Idempotenzschlüssel | 6, nach Wechsel zu PostgreSQL |

## 7. Neue Sicherheitsrisiken durch die Erweiterung

1. **Kontakt zwischen Fremden** (Communities, Chats): Belästigung, Betrug, Grooming. → Keine DMs, Chats nur in Communities/Events mit Mitgliedschaft, Melden/Blockieren, Moderation, Rate-Limits.
2. **Minderjährige:** höchstes Risiko. → Keine Minderjährigenkonten bis zur Rechtsprüfung; Datenmodell und Rechteprüfung so gebaut, dass Altersstufen später zentral wirken.
3. **Einladungslinks:** Weitergabe, Erraten. → 256-Bit-Zufall, nur Hash gespeichert, Ablauf, Nutzungsgrenze, widerrufbar.
4. **Private Orte:** Wohnadressen. → Adresse privater Events nur für bestätigte Teilnehmende (Phase 3).
5. **Mandanten-Lecks:** Gemeinde sieht fremde Daten. → Mandant nur über serverseitige Prüfung; Gemeinden sehen keine privaten Communities, Chats oder Personendaten, nur aggregierte Zahlen.
6. **Geld:** Doppelzahlungen, Ticketfälschung, Erstattungsbetrug. → Zahlungsdienstleister, Idempotenz, signierte Tickets, einmaliger Scan in Transaktion (Phase 6).
7. **Kontoübernahme:** steigt mit Geld und Rollen. → Code-Login bleibt; für Admins und Auszahlungen zweiter Faktor (Phase 6/7).
