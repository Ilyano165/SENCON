# 04 – Datenbank: PostgreSQL, Migration, Sicherung, Echtzeit, Dateien

Stand: Phase 10 (18.12.2026), ergänzt in Phase 12 (RLS, Migrationen 007–010, Messungen unter Last) und Phase 13 (Sicherung praktisch geprüft, Schlüssel-Fingerabdruck, Migration 011). PostgreSQL ist ab jetzt die einzige Datenbank der Anwendung. SQLite wird nur noch
**gelesen**, um einen alten Datenbestand einmalig zu übernehmen (`scripts/migrate-sqlite-to-pg.js`).

## 1. Aufbau

```
server/db.js            Einziger Datenbankzugang: Pool, Transaktionen, Platzhalter, Fehler, LISTEN, Migrationen
server/config.js        Liest und prüft alle Umgebungsvariablen (kein Zugangswert im Code)
server/storage.js       Dateiablage für Bilder (database | filesystem), austauschbar
server/migrations/      PostgreSQL-Migrationen 001 … (verbindlich, mit Prüfsumme)
server/migrations-sqlite/  Die alten SQLite-Migrationen 001–009 (nur für die Übernahme alter Bestände)
scripts/db-migrate.js   Migrationen ausführen (ohne Server zu starten)
scripts/db-reset.js     Entwicklungsdatenbank leeren und Beispieldaten anlegen (im Produktivbetrieb verweigert)
scripts/migrate-sqlite-to-pg.js  Übernahme SQLite → PostgreSQL mit Sicherung und Prüfbericht
```

**Zugriff aus den Modulen** (unverändert gegenüber SQLite, nur `await` davor):

```js
await db.prepare('SELECT … WHERE id = ?').get(id)    // erste Zeile oder undefined
await db.prepare(sql).all(...params)                 // alle Zeilen
await db.prepare(sql).run(...params)                 // { changes }
await db.tx(async () => { … })                       // eigene Transaktion
```

- `?`-Platzhalter werden in `$1, $2 …` übersetzt; Werte gehen immer als Parameter an den Server, nie in den SQL-Text.
- **Jede API-Anfrage läuft in genau einer Transaktion** (`SERIALIZABLE`). Bei Serialisierungskonflikt (40001) oder
  Deadlock (40P01) wird die ganze Anfrage bis zu 8-mal mit kurzer, zufälliger Wartezeit wiederholt. Ein fachlicher
  Fehler (`HttpError`, z. B. „ausgebucht“) wird trotzdem **committet**, damit Protokolle und Zähler erhalten bleiben.
- Ausnahme: der Echtzeitstrom `/api/chat/stream` (`{ tx: false }`), weil er minutenlang offen bleibt.
- Abfragen innerhalb einer Transaktion werden nacheinander gesendet (eine Verbindung kann nur eine Abfrage zugleich).
  `Promise.all` in Modulen ist deshalb sicher, aber nicht parallel.
- `db.afterCommit(fn)` führt etwas erst nach erfolgreichem COMMIT aus (Dateien löschen, Echtzeit-Signale).
- Zeitzone jeder Sitzung ist UTC. Zeitstempel sind `TIMESTAMPTZ` und kommen als ISO-Text (`…Z`) zurück, Kalendertage
  (`bookings.date` u. a.) als `DATE` im Format `JJJJ-MM-TT`, Beträge als ganze Cent (`BIGINT`), nie als Kommazahl.

**Zwei Pools:** Hauptpool (`CIRUNO_DB_POOL_MAX`, Voreinstellung 10) für Anfragen, Nebenpool (2 Verbindungen) nur für
die Sperren gegen zu viele Anfragen. Der Zähler läuft außerhalb der Anfrage-Transaktion, damit ein Abbruch ihn nicht
zurücksetzt und volle Pools sich nicht gegenseitig blockieren.

**Reihenfolge bei gleicher Zeit:** SQLite sortierte gleiche Zeitstempel stillschweigend nach Einfügereihenfolge.
PostgreSQL garantiert das nicht. Migration 005 ergänzt deshalb `ins_seq` (fortlaufende Nummer) an allen Tabellen
ohne eigene Nummer; Listen sortieren mit `…, ins_seq` als zweitem Kriterium.

## 2. Konfiguration

| Variable | Bedeutung |
|---|---|
| `DATABASE_URL` | Verbindung, z. B. `postgresql://ciruno:…@localhost:5432/ciruno_dev`. Im Produktivbetrieb Pflicht. |
| `CIRUNO_DB_SSL` | `off` · `require` · `verify-full`. Produktion: Voreinstellung `verify-full`; `off` wird verweigert. |
| `CIRUNO_DB_POOL_MAX` | 2–100, Voreinstellung 10 |
| `CIRUNO_DB_STATEMENT_TIMEOUT_MS` | Höchstdauer einer Abfrage, Voreinstellung 15000 |
| `CIRUNO_MEDIA_STORAGE` | `database` (Voreinstellung) oder `filesystem` |
| `CIRUNO_MEDIA_DIR` | Ordner für `filesystem` |
| `CIRUNO_TEST_DATABASE_URL` | Nur Tests: Verbindung mit `CREATEDB`-Recht (z. B. auf `postgres`) |
| `CIRUNO_MIGRATION_DATABASE_URL` | Betrieb: Verbindung als **Eigentümer** des Schemas nur für Migrationen und Rechtevergabe; `DATABASE_URL` meldet sich dann als App-Rolle an |
| `CIRUNO_DB_APP_ROLE` | Name der App-Rolle (RLS). Ohne Angabe: Anmeldename aus `DATABASE_URL`, wenn eine eigene Migrations-URL gesetzt ist |
| `CIRUNO_DB_ALLOW_RLS_BYPASS` | Nur Notfall: Start im Betrieb auch ohne wirksame RLS erlauben (laute Warnung) |
| `CIRUNO_DB_QUIET_RLS` | Warnung „RLS nicht wirksam“ in der Entwicklung unterdrücken (Tests) |
| `CIRUNO_REQUIRE_SECRET_MATCH` | Lokal: Start verweigern, wenn der Serverschlüssel nicht zur Datenbank passt (im Betrieb immer an) |
| `CIRUNO_ACCEPT_NEW_SECRET` | Bewusster Schlüsselwechsel: neuen Fingerabdruck übernehmen. Folge: alle Sitzungen enden, angezeigte Ticket-Codes ändern sich (gespeicherte alte Codes gelten weiter) |

Lokal stehen die Werte in `prototype/.env` (nicht eingecheckt, Vorlage `.env.example`). Beim Start prüft der Server
die Verbindung (`SELECT 1`, Serverversion ≥ 14) und bricht mit einer verständlichen Meldung ab, wenn etwas fehlt;
Passwörter werden in Meldungen maskiert.

| Umgebung | Datenbank |
|---|---|
| Entwicklung | `DATABASE_URL` → `ciruno_dev` |
| Tests | Jede Testdatei legt eigene Wegwerf-Datenbanken aus einer Vorlage an und löscht sie danach |
| Produktion | `DATABASE_URL` mit `NODE_ENV=production`, TLS `verify-full` |

## 3. Lokal starten

```bash
# PostgreSQL ≥ 14 installieren, dann einmalig:
createuser --createdb --pwprompt ciruno
createdb -O ciruno ciruno_dev
cd prototype && npm install && cp .env.example .env   # Passwort in .env eintragen
npm run db:migrate       # Schema anlegen (macht der Server beim Start auch selbst)
npm run db:reset         # optional: Beispieldaten
npm start                # http://localhost:8080
npm test                 # API-, Datenbank-, Migrations- und Echtzeittests
npm run test:e2e         # Browser-Tests (je Bereich eigene Skripte, siehe package.json)
```

## 4. Migrationen

- Dateien `server/migrations/NNN_name.sql`, in Nummernreihenfolge, **jede in einer eigenen Transaktion**.
- Gleichzeitige Starts mehrerer Prozesse warten über eine Advisory-Sperre aufeinander; nur einer migriert.
- Die Prüfsumme jeder ausgeführten Datei steht in `schema_migrations`. Wurde eine bereits ausgeführte Datei
  nachträglich geändert, startet der Server **nicht** (neue Änderung = neue Datei).

| Nr. | Inhalt |
|---|---|
| 001 | Vollständiges Schema (entspricht SQLite 001–009): Tabellen, Fremdschlüssel (`DEFERRABLE`), CHECKs, Indizes, Trigger (unveränderliche Protokolle usw.) |
| 002 | Dateiablage: `media.storage`, `media.storage_key`, `media.sha256`; Bytes in `media_blobs` |
| 003 | `rate_limit_hits` (Sperren gegen zu viele Anfragen gelten jetzt prozessübergreifend) |
| 004 | Grundlage Ticketing (siehe Abschnitt 9) |
| 005 | `ins_seq` für stabile Reihenfolge |
| 006 | Index für Beitragslisten nach `published_at` (gemessen, Abschnitt 10) |
| 007 | Kostenlose Tickets: Status, Storno, Einlasskräfte, unveränderliches `ticket_log` (Abschnitt 9) |
| 008 | Row-Level Security auf den Tickettabellen (Abschnitt 9a) |
| 009 | Einlass: `client_scan_id` je Scan (Wiederholung nach Netzfehler lässt nie doppelt ein) |
| 010 | Ticket-Weitergabe: `ticket_types.transferable`, `tickets.code_version`, `ticket_transfers` (siehe 05) |
| 011 | `server_keys`: HMAC-Fingerabdruck des Serverschlüssels (nicht der Schlüssel); Startprüfung, Abschnitt 6 |
| 012 | **Phase 14:** Row-Level Security für Gemeinden, Organisationen, Communities, Beiträge, Chats, Veranstaltungen, Angebote, Buchungen, Benachrichtigungen (Abschnitt 9b) |
| 013 | **Phase 14:** `pickups.user_id` → `ON DELETE SET NULL` (Gruppenkonten löschbar); Schutz „Verfasser/in fest“ bei Chatnachrichten erlaubt nur noch das Leeren (Fehler: Konten mit Chatnachrichten waren nicht löschbar) |
| 014 | **Phase 14:** `ops_metrics` – gemeinsame Betriebsmessung aller Instanzen in 5-Minuten-Fenstern, ohne Personenbezug (Abschnitt 10a) |
| 015 | **Phase 14:** eigene Beiträge, Kommentare und Chatnachrichten bleiben für die Verfasserin lesbar (Datenexport nach Austritt) |

Die Nummern sind lückenlos und eindeutig; der Server prüft das beim Start (`checkMigrationOrder`): doppelte oder
fehlende Nummern, eine Datei mit kleinerer Nummer als die zuletzt ausgeführte oder eine nachträglich geänderte Datei
→ Abbruch mit Meldung. Getestet: leere Datenbank → 015, Aktualisierung 006 → 015, wiederholter Start (keine
Änderung), Fehler mitten in einer Migration (diese Migration wird ganz zurückgerollt, der Stand bleibt beim letzten erfolgreichen), sowie mit einem großen Bestand
(`npm run test:scale`: 20 000 Konten, 120 000 Tickets).

## 5. Übernahme eines SQLite-Bestands

```bash
createdb -O ciruno ciruno_neu
npm run db:import-sqlite -- --sqlite data/sencon.db \
  --target postgresql://ciruno:…@localhost:5432/ciruno_neu --report migration-bericht
```

Optionen: `--dry-run` (alles prüfen, dann zurückrollen), `--recreate=<name>` (Ziel ausdrücklich leeren),
`--backup-dir` (Ort der Sicherung, Voreinstellung `data/backups`).

Ablauf:

1. **Sicherung.** Das Original wird nur lesend geöffnet. Prüfsumme (Datei + WAL) vorher, Kopie per `VACUUM INTO`
   nach `data/backups/<name>-<zeit>-<zufall>.db` mit `.sha256`. Am Ende wird geprüft, dass das Original unverändert
   und die Sicherung lesbar ist.
2. **Arbeitskopie** wird mit den alten SQLite-Migrationen auf den Stand 009 gebracht und mit `integrity_check` und
   `foreign_key_check` geprüft. Ein älterer Bestand (z. B. Stand 001) wird so mit übernommen.
3. **Ziel muss leer sein**, sonst Abbruch.
4. **Eine einzige Transaktion:** Schema 001 → Daten in der Reihenfolge der Fremdschlüssel (aus dem Schema ermittelt,
   Fremdschlüssel bis zur Prüfung zurückgestellt) → Zähler nachziehen → **Prüfung** → Migrationen 002 ff. → Bilder
   prüfen. Bei **jedem** Befund wird zurückgerollt; die Ziel-Datenbank bleibt leer. Es gibt keinen Teilstand.
5. **Bericht** `bericht.md` und `bericht.json`.

**Umwandlung der Werte:** Ganzzahlen und Cent bleiben exakt; `NULL` bleibt `NULL`, leerer Text bleibt leerer Text;
JSON wird geprüft; Zeitstempel ohne Zone gelten als UTC (so hat die alte Anwendung sie geschrieben); ein reines
Datum in einer Zeitstempel-Spalte wird zu `T00:00:00Z`. Ein Wert, der sich nicht sicher umwandeln lässt, ist ein
**Konvertierungsfehler** und bricht ab – es wird nichts geraten.

**Prüfung (Inhalt des Berichts):** Zeilen je Tabelle vorher/nachher · fehlende, abweichende und zusätzliche Zeilen
(Vergleich jeder Zeile über den Primärschlüssel in kanonischer Form) · Prüfsumme je Tabelle · verwaiste Verweise je
Fremdschlüssel · Constraint-Prüfung (`SET CONSTRAINTS ALL IMMEDIATE`) · Konvertierungsfehler · Bilder: Bytes
vorhanden und SHA-256 stimmt.

## 6. Sicherung und Rückweg

- **Vor** der Übernahme: automatisch (siehe 5.1). Das SQLite-Original wird nie verändert oder gelöscht.
- **Rückweg nach einer Übernahme:** PostgreSQL-Datenbank verwerfen (`dropdb ciruno_neu`), die vorherige
  Anwendungsversion (SQLite-Stand, in den Sicherungsarchiven `ciruno-nach-chat-…tar.gz`) mit dem unveränderten
  Original starten. Da das Original nur gelesen wurde, ist der alte Zustand vollständig erhalten.
- **Nach dem Umstieg (laufender Betrieb):** Sicherung von PostgreSQL mit `pg_dump -Fc` (täglich) bzw.
  Point-in-Time-Recovery beim Hoster; Wiederherstellung mit `pg_restore` in eine **neue** Datenbank, prüfen, dann
  `DATABASE_URL` umstellen. Wiederherstellung regelmäßig üben – eine nie getestete Sicherung zählt nicht.
- **Praktisch geprüft (Phase 13, `test/backup.test.js`, Teil von `npm test`):** `pg_dump --format=custom` →
  `pg_restore --exit-on-error --single-transaction` in eine **neue, leere** Datenbank. Verglichen werden alle
  75 Tabellen (Zeilenzahl **und** Prüfsumme über alle Zeilen), Constraints, Trigger, Indizes, RLS-Richtlinien,
  Sicherheitsfunktion und Sequenzstände; Migrationsprüfung auf der Kopie (nichts nachzuholen). Danach startet die
  Anwendung auf der Kopie: Sitzung gilt, Einlass vor der Sicherung bleibt, gültiger Code lässt ein, offener
  Weitergabe-Link funktioniert, Chat-Bild ist byte-gleich, neue Bestellungen und Nachrichten gehen (keine
  ID-Kollision). Die Ausgangsdatenbank bleibt unverändert. Gegenproben: Sicherung ohne Bilddaten bzw. ohne
  Einlassprotokoll → Test schlägt fehl. Testgröße: 335 KB, Sicherung 0,2 s, Wiederherstellung 0,5–0,8 s.
  **Nicht** geprüft: Point-in-Time-Recovery beim Hoster, Wiederherstellung großer Bestände (Dauer), Dateiablage
  `filesystem` (dann muss der Ordner `CIRUNO_MEDIA_DIR` mitgesichert werden).
- **Der Serverschlüssel gehört zur Sicherung.** `SENCON_SECRET` bzw. `data/secret.key` liegt nicht in der Datenbank.
  Mit einem anderen Schlüssel enden alle Sitzungen, und die App zeigt allen Ticketinhaberinnen einen **anderen** Code,
  der am Eingang abgewiesen wird (getestet). Seit Migration 011 speichert die Datenbank einen Fingerabdruck; passt er
  nicht, verweigert der Server im Betrieb den Start (lokal: Warnung). Schlüssel getrennt von der Datenbanksicherung
  und verschlüsselt aufbewahren.
- Achtung: Neue Daten, die nach dem Umstieg nur in PostgreSQL entstehen, gibt es im SQLite-Original nicht. Der
  Rückweg zu SQLite ist deshalb nur bis zur Freigabe des neuen Betriebs sinnvoll.

## 7. Echtzeit über mehrere Prozesse

```
POST Nachricht ──► Transaktion ──► pg_notify('ciruno_chat', {k:'ch', id, seq})  (wird erst beim COMMIT zugestellt)
                                          │
              ┌───────────────────────────┴──────────────────────────┐
         Prozess A (LISTEN)                                     Prozess B (LISTEN)
   für jeden offenen Strom: Rechte prüfen               … ebenso …
   → SSE „Kanal X hat Nr. N“ (kein Inhalt)
   Browser holt Inhalt per GET (dort erneute Rechteprüfung)
```

- Signale enthalten nur Kennungen und Nummern, **nie Nachrichteninhalte**. Inhalte holt der Browser über normale,
  geprüfte API-Aufrufe.
- Abmelden, Sperren und Rauswurf schicken `{k:'close'}` bzw. `{k:'user'}` an alle Prozesse; der Strom wird geschlossen.
- Bricht die LISTEN-Verbindung ab, verbindet sich der Prozess neu und schickt jedem offenen Strom `resync`. Der
  Browser lädt dann alles ab seiner letzten Nummer nach. Doppelte Anzeige ist ausgeschlossen, weil Nachrichten über
  ihre Nummer (`seq`) und das Senden über `client_id` (eindeutig je Person und Kanal) eindeutig sind.
- Getestet mit zwei echten Serverprozessen (`test/realtime.test.js`), inklusive absichtlich getrennter Verbindung.

## 8. Dateiablage

`server/storage.js` trennt Metadaten (Tabelle `media`) von den Bytes. Jedes Bild merkt sich, wo es liegt
(`media.storage`), deshalb können alte und neue Ablage nebeneinander bestehen.

| Treiber | Ort | Einsatz |
|---|---|---|
| `database` | Tabelle `media_blobs` | Voreinstellung; ein Ort für Sicherung und Rückweg |
| `filesystem` | `CIRUNO_MEDIA_DIR/<2 Zeichen>/<id>` | Ein Server mit Platte |
| später `s3` o. Ä. | Objektspeicher | Nur ein neuer Treiber mit `put/read/delete` (und Auflisten für das Aufräumen); Module bleiben unverändert |

Beim Lesen wird die SHA-256 geprüft. Gelöscht wird eine Datei erst nach dem COMMIT; verwaiste Dateien entfernt die
tägliche Aufräumarbeit (`sweep`). Upload-Grenzen, Typprüfung und Entfernen der Metadaten (EXIF/GPS) sind unverändert.

## 9. Ticketing (Migration 004 + 007) und vorbereitete Zahlungen

**Kostenlose Tickets sind in Betrieb** (Modul `server/modules/tickets.js`, Migration `007_ticketing_free.sql`).
Bezahlte Tickets bleiben gesperrt: es gibt keinen Zahlungsdienstleister und **keine Gebührenhöhe** (Entscheidung
P-04 offen); eine Veranstaltung mit Preis kann keine Tickets ausgeben (`payments_disabled`).

Ablauf einer Bestellung: `POST /api/events/:id/ticket-orders` (Reservierung, 10 Minuten, mit `Idempotency-Key`) →
`POST /api/ticket-orders/:id/confirm` (verbindlich) → Tickets. Abgelaufene Reservierungen gibt die Hausmeister-Aufgabe frei.

**Überverkauf** ist dreifach ausgeschlossen: (1) die Veranstaltung wird mit `SELECT … FOR NO KEY UPDATE` gesperrt
(nicht `FOR UPDATE`: das blockierte die Fremdschlüsselprüfung des Einlassprotokolls und führte zusammen mit Storno
zu Deadlocks – im Belastungstest gefunden und behoben), damit
das Platzlimit der Veranstaltung über alle Ticketarten gilt; (2) die Ticketart wird nur mit
`UPDATE … WHERE reserved_count + sold_count + n <= quota` erhöht; (3) der CHECK aus 004 verhindert es auch dann, wenn
Programmcode Fehler hat. Test: 100 gleichzeitige Bestellungen auf 20 Tickets ergeben genau 20 Tickets.

**QR-Code:** `CIRUNO-T1:` + 32 Zeichen Base32 aus HMAC(Serverschlüssel, Ticket-ID). Gespeichert wird nur der SHA-256
(`tickets.token_hash`). Der Code enthält keine Personendaten; die sichtbare Ticketnummer nützt zum Fälschen nichts.
Gültig ist ein Ticket nur, wenn der Server es so sieht.

**Einlass genau einmal:** `UPDATE tickets SET status='checked_in' … WHERE status='valid' RETURNING` plus eindeutiger
Teilindex auf `ticket_checkins(ticket_id) WHERE result='admitted'`. Jeder Scan wird protokolliert (wer, wann, Ergebnis).

Neu in 007: Status `confirmed` bei Bestellungen, `cancelled` bei Tickets (mit Zeitpunkt, wer, Grund), Trigger gegen
Löschen und gegen Ändern eingecheckter Tickets, Trigger, die Ticket, Bestellposition und Einlass an dieselbe
Veranstaltung binden, `event_staff` / `event_staff_invites` (Einlasskräfte und Ticket-Verwaltung je Veranstaltung,
nie sich selbst), unveränderliches `ticket_log`.

 Die Regeln stehen in der Datenbank, damit spätere Programmfehler sie nicht umgehen:

| Tabelle | Wichtigste Regeln |
|---|---|
| `ticket_types` | Kontingent: `reserved + sold ≤ quota` (Überverkauf unmöglich), Verkaufszeitraum, nur EUR |
| `ticket_orders` | eindeutiger `idempotency_key`; `total = subtotal + service_fee`; „bezahlt“ nur mit Zahlungsvorgang; Reservierung braucht Ablaufzeit |
| `ticket_order_items` | `line_total = quantity × unit_price` |
| `tickets` | QR enthält Zufallswert, gespeichert nur dessen SHA-256; „eingelassen“ ⇔ Einlasszeit gesetzt |
| `ticket_checkins` | unveränderlich; **höchstens ein** erfolgreicher Einlass je Ticket (eindeutiger Teilindex) |
| `idempotency_keys` | gleiche Anfrage → gleiche Antwort; gleicher Schlüssel mit anderem Inhalt wird abgelehnt |
| `payment_webhook_events` | (aus 007) je Ereignis-ID genau einmal; jetzt mit Status, Versuchen, Fehler |

Weiterhin aus 007: `fee_rules`, `payment_transactions`, `payment_refunds`, `payouts`, `payment_accounts`. Credits
(`credit_ledger`) sind eine getrennte Tabelle ohne Verbindung zu Geldbeträgen.

## 9a. Row-Level Security (Migration 008, 010)

Die Tickettabellen (`tickets`, `ticket_orders`, `ticket_order_items`, `ticket_checkins`, `ticket_log`,
`idempotency_keys`, `ticket_transfers`) sind zusätzlich in der Datenbank abgesichert. Die Anwendung setzt je
Transaktion drei Werte (`set_config(…, true)`, gelten nur bis Transaktionsende – passt zum Pool):

- `ciruno.user_id` – angemeldete Person (in `currentUser`),
- `ciruno.event_grants` – Veranstaltungen, deren Ticketdaten diese Anfrage sehen darf; gesetzt **nur** in `need()`
  direkt nach der Rollenprüfung und bei der Absage,
- `ciruno.system` – Systemarbeit (Hausmeister, Zähler, Weitergabe-Link); nur an fest gelisteten Stellen, ein Test
  zählt sie (`test/rls.test.js`).

Ohne diese Werte liefert die Datenbank **keine** Ticketzeilen. Ein Programmfehler, der eine Rechteprüfung vergisst,
führt also zu „nicht gefunden“ statt zu fremden Daten. Wirksam ist das nur, wenn die Anwendung **nicht** als
Superuser oder Eigentümer arbeitet: Die App-Rolle wird beim Verbindungsaufbau gesetzt (`options=-c role=…`); fehlt
sie, kommt keine Verbindung zustande. Im Betrieb ist nur die Anmeldung direkt als App-Rolle sicher
(`hardened`), weil eine Superuser-Anmeldung per `SET ROLE` zurückwechseln könnte; der Server verweigert sonst
den Start. Seit Phase 14 sind auch Gemeinde-, Organisations- und Community-Daten per RLS geschützt (Abschnitt 9b).

**Prüfung Phase 13:** Die App-Rolle ist weder Superuser noch Eigentümerin noch BYPASSRLS (Startprüfung `rlsStatus`).
Verbindungen entstehen nur in `server/db.js` (Haupt-Pool, Neben-Pool für Anfragebegrenzung, LISTEN-Verbindung – alle
mit derselben App-Rolle) sowie für Migrationen als Eigentümerin und in den beiden Skripten unter `scripts/`. Der
Kontext gilt nur in der Transaktion; ein Test mit **einem** Pool-Platz zeigt, dass er nicht in die nächste Anfrage
übergeht. Scheitert das Setzen des Kontexts, bricht die Anfrage ab (Test: 5xx, keine Daten). Einzige
`SECURITY DEFINER`-Funktion: `ciruno_ticket_counter_mismatches()` mit festem `search_path = public, pg_temp`; sie
liefert nur IDs und Zahlen, keine Personendaten, und wird von keinem Endpunkt aufgerufen.
**Grenze:** Die App-Rolle kann `ciruno.system` selbst setzen. RLS schützt vor vergessenen Prüfungen im Code, **nicht**
vor eingeschleustem SQL. Dagegen hilft nur, dass alle Abfragen parametrisiert sind (so umgesetzt; kein
SQL aus Benutzereingaben).

## 9b. Row-Level Security für die ganze Plattform (Phase 14, Migration 012)

**Ziel:** Auch wenn der Code an einer Stelle eine Rechteprüfung vergisst, liefert die Datenbank keine fremden
Gemeinde-, Organisations-, Community-, Chat-, Veranstaltungs-, Buchungs- oder Benachrichtigungsdaten. Die
Rechteprüfung im Code bleibt bestehen (sie liefert verständliche Fehlermeldungen); RLS ist die zweite Linie.

**Kontext (wie 9a, alles `set_config(…, true)` = nur bis Transaktionsende):**

| Wert | Gesetzt von | Bedeutung |
|---|---|---|
| `ciruno.user_id` | `api.js` am Anfang jeder Anfrage-Transaktion (vor dem Handler, bei jeder Wiederholung neu) | angemeldete Person |
| `ciruno.event_grants` | `tickets.need()` nach Rollenprüfung, Absage | Ticketdaten einer Veranstaltung |
| `ciruno.grants` (neu) | `db.grant(bereich, id)` – nur nach bestandener Prüfung | `chat:<id>` (nach Kanalprüfung), `community:<id>` + `community_invite:<id>`, `tenant_invite:<id>`, `org_invite:<id>`, `event:<id>` + `event_invite`/`event_staff_invite` (nur bei gültigem Einladungslink) |
| `ciruno.system` | `db.asSystem()` an fest gelisteten Stellen | Systemarbeit (Hausmeister, Empfängerlisten, Tokensuche) |

**Rangfunktionen** (`SECURITY DEFINER`, fester `search_path = public, pg_temp`, `EXECUTE` nur für die App-Rolle):
`ciruno_community_rank` (member 1 … owner 5), `ciruno_tenant_rank` (editor 1 … owner 3, nur aktive Gemeinde),
`ciruno_org_rank` (member 1 … owner 4, plus Altbestand `users.provider_id`, plus Verwaltung der offiziellen
Gemeinde), `ciruno_event_manager`, `ciruno_event_related`, `ciruno_chat_readable`, `ciruno_chat_reported`. Sie lesen
die Rollentabellen an RLS vorbei (sonst Rekursion), geben aber nur Zahlen/Wahrheitswerte zurück. Zählfunktionen
(`ciruno_community_member_count`, `ciruno_tenant_follower_count`, `ciruno_booking_stats`) geben nur Anzahlen aus –
z. B. sieht eine Gemeinde, **wie viele** ihr folgen, aber nicht **wer**.

**Rollen bleiben getrennt** (geprüft mit Tests): eine Organisationsrolle verleiht keine Community-Rolle, eine
Gemeinderolle keine Organisationsrolle, eine Community-Rolle kein Einlassrecht. Ausnahme wie bisher im Code: die
Verwaltung einer Gemeinde verwaltet die **offizielle Organisation** dieser Gemeinde.

**Abgedeckte Tabellen:** `notifications`, `chat_messages` (+ Medien, Bearbeitungen, Lesestand, Sperren),
`user_blocks`, `communities`, `community_members`, `community_join_requests`, `community_invites`, `community_bans`,
`community_log`, `community_posts`, `post_comments`, `post_media`, `post_likes`, `post_views`, `post_saves`,
`tenant_members`, `tenant_log`, `tenant_staff_invites`, `tenant_posts`, `tenant_followers`, `tenant_org_links`,
`org_members`, `org_log`, `org_staff_invites`, `org_applications`, `org_offers`, `activities`, `bookings`,
`event_staff`, `event_staff_invites`, `event_invites`, `event_guests` (+ Tickettabellen aus 008/010).
Öffentliches bleibt ohne Anmeldung lesbar (veröffentlichte Veranstaltungen, öffentliche Communities und ihre
Beiträge, veröffentlichte Angebote, angenommene Verknüpfungen, veröffentlichte Gemeindemitteilungen).

**Schreiben:** Jede Richtlinie hat ein `WITH CHECK`. Selbst-Erhöhung ist ausgeschlossen: Eine Person kann sich nur
als einfaches Mitglied eintragen (Beitritt), in Gemeinde/Organisation/Veranstaltungsteam nur mit einer Freigabe, die
der Code erst nach Prüfung eines gültigen Einladungslinks setzt. Eigene Rolle ändern: nur mit Verwaltungsrang.

**Pooling:** Alle Werte gelten nur in der Transaktion. Test (`test/rls-platform.test.js`): 30 Transaktionen
abwechselnd als Sabine / Gerd / niemand auf **derselben** Verbindung (`pg_backend_pid` gleich) – nie Durchsickern;
nach einem Fehler mitten in einer Transaktion mit Freigabe und Systemmodus ist alles zurückgesetzt; 60 parallele
Transaktionen gemischter Personen auf 3 Verbindungen. **SSE-Strom** (Chat-Echtzeit, ohne Anfrage-Transaktion):
jede Zustellung prüft den Zugriff in einer eigenen kurzen Lese-Transaktion **als die empfangende Person**.

**Feste Liste der Sonderrechte** (`test/rls.test.js` zählt sie je Datei; jede neue Stelle muss dort begründet
werden): `asSystem` 38 Stellen (Hausmeister, Empfängerlisten für Benachrichtigungen, Tokensuche bei Einladungslinks,
Zeilensperren), `db.grant` 9 Stellen (nur nach Prüfung; zwei davon per Muster im Test festgenagelt).

**Gegenproben (Sabotage):** Richtlinie für Beiträge auf `true`, Mitarbeitende einer Gemeinde offen,
Benachrichtigungen offen, Selbst-Erhöhung der Community-Rolle – jede Sabotage wird von den Tests erkannt; Datei
danach bytegleich wiederhergestellt.

**Grenzen:** wie 9a (eingeschleustes SQL könnte `ciruno.system` setzen – alle Abfragen sind parametrisiert). Die
Tabellen `users`, `user_profiles`, `providers`, `contacts`, `media`, `reports` sind **nicht** per RLS geschützt
(öffentliche Profilangaben bzw. nur über Team-Endpunkte erreichbar); Kandidat für eine spätere Stufe, wenn
Profilfelder mit Sichtbarkeitsstufen dazukommen.

## 10. Messungen und Engpässe

`node --env-file-if-exists=.env test/perf-measure.mjs` füllt eine Testdatenbank mit 2000 Beiträgen, 2000 Likes und
5000 Chatnachrichten und misst 25 Aufrufe je Endpunkt (lokal, gleiche Maschine, Werte schwanken um ±50 %):

| Endpunkt | Median | Abfragen je Aufruf |
|---|---|---|
| `/api/activities` | ~15 ms | 85 |
| `/api/feed` | ~16–20 ms | 146 (vorher 184) |
| `/api/chats` | ~8–10 ms | 37 |
| `/api/communities/:id` | ~4–6 ms | 16 |
| übrige gemessene | 1–6 ms | 3–22 |

Befunde:

- **Behoben:** Beitragsliste einer Community las alle Beiträge und sortierte (Seq Scan, 0,9 ms bei 2000 und linear
  wachsend) → Index 006, jetzt Index Scan 0,06 ms. Feed prüfte die Rechte je Beitrag statt je Community → einmal je
  Community (184 → 146 Abfragen).
- **Offen (N+1):** `postDto` (Bilder, Likes, Gespeichert, Zähler je Beitrag) und die Aktivitätenliste stellen je
  Eintrag eigene Abfragen. Bei 20 Einträgen unkritisch (< 20 ms), bei größeren Seiten zuerst hier bündeln.
- Persönlicher Feed: Bei wenigen Communities wählt PostgreSQL bewusst einen Seq Scan; das ist bei dieser Datenmenge
  schneller. Mit vielen Communities neu messen.
- Chatverlauf nutzt den Primärschlüssel (`seq`) rückwärts: 0,03 ms bei 5000 Nachrichten.
- **Pool:** 10 Verbindungen je Prozess. Faustregel: Summe aller Prozesse × Pool < `max_connections` des Servers
  minus Reserve; bei vielen Prozessen PgBouncer im Transaktionsmodus (LISTEN braucht dann eine direkte Verbindung).

**Belastung Ticketing** (`npm run test:load`, lokal, ein Prozess, Pool 10; Werte schwanken):

| Fall | Ergebnis |
|---|---|
| 500 gleichzeitige Bestellungen, 100 Tickets | genau 100 Tickets; Reservierung p50 2,4 s / p95 3,5 s; 0 Deadlocks; max. 13 Verbindungen |
| 3 Veranstaltungen gleichzeitig | Kontingente je Veranstaltung exakt eingehalten |
| 100 Personen × 3 gleiche Anfragen | je Person genau 1 Bestellung (Idempotenz) |
| 150 abgebrochene Verbindungen | Reservierungen verfallen, Kontingent wieder frei |
| 200 Scans, 3 Einlasskräfte, 100 Tickets | 100 eingelassen, 100 „bereits eingecheckt“; p50 0,37 s / p95 0,59 s |
| Storno gleichzeitig mit Einlass (60 Tickets) | je Ticket genau ein Gewinner |
| Verbindungen getrennt / Datenbank-Neustart | 503 statt 500, danach ohne Eingriff weiter |
| **Phase 14:** 12 gleichzeitige Absagen über 2 Instanzen, dabei 24 Scans, offene Weitergabe, aktive Reservierung | genau 1 Statuswechsel, 11× „bereits abgesagt“ (200), je Person 1 Benachrichtigung, keine widersprüchlichen Ticketzustände; Gesamtdauer ≈ 0,25–0,3 s |

Engpass: Bestellungen **derselben** Veranstaltung laufen bewusst nacheinander (Sperre), bei 500 auf einmal dauert
die letzte rund 3,5 s. Für sehr große Vorverkäufe: Warteschlange vor der Bestellung oder Kontingent in Teilen.
Große Datenbank (`npm run test:scale`): Veranstaltungsliste las Ticketzahlen je Eintrag (4,6 s) → gebündelt (0,26 s).

## 10a. Gemeinsame Betriebsmessung (Phase 14, Migration 014)

Jeder Prozess zählt im Speicher und schreibt alle 60 s (`CIRUNO_OPS_FLUSH_MS`) und beim Herunterfahren seine
**Zuwächse** über `ciruno_ops_add` atomar in 5-Minuten-Fenster (`ops_metrics`). `GET /api/team/ops?hours=1…168` zeigt
zusätzlich `shared`: Summe aller Instanzen (Anfragen, 5xx-Quote, Antwortzeiten p50/p95/max je Routen-Muster,
Zähler wie `tickets.order_confirmed`, `tickets.scan.already_used`, `tickets.reservation_expired`,
`tickets.transfer.*`, `db.unavailable`, `notify.failed`). Ist die Datenbank weg, bleiben die Zuwächse im Speicher
und werden später geschrieben.

| Was | Gespeichert | Frist |
|---|---|---|
| Zähler und Antwortzeit-Histogramme je Routen-Muster | 5-Minuten-Fenster | 2 volle Tage, dann zu Tagessummen verdichtet |
| Tagessummen | je Tag | 400 Tage |
| Personen, Konten, IDs, URLs, IP, Instanz | **nie** (Spalten gibt es nicht; `CHECK` lehnt Namen mit UUID oder `@` ab) | – |

Datenbankverfügbarkeit selbst wird von außen gemessen (`/api/health`, Monitoring des Hosters); `db.unavailable`
zählt die Ausfälle aus Sicht der Anwendung.

## 11. Voraussetzungen für den Produktivbetrieb (noch offen)

- PostgreSQL ≥ 14 beim Hoster in der EU, mit Vertrag zur Auftragsverarbeitung (Entscheidung P-05).
- TLS `verify-full`, eigener Datenbanknutzer ohne Superuser-Rechte, Zugang nur aus dem Netz der Anwendung;
  getrennte Anmeldung für Migrationen (`CIRUNO_MIGRATION_DATABASE_URL`), damit RLS wirkt (Abschnitt 9a).
- Tägliche Sicherung plus Point-in-Time-Recovery; dokumentierte, geübte Wiederherstellung.
- Überwachung: Verbindungen, langsame Abfragen (`pg_stat_statements`), Plattenplatz, Replikationsverzögerung.
- Bei mehr als einer Maschine: Dateiablage `filesystem` reicht nicht (gemeinsamer Speicher oder Objektspeicher).
- Geheimnisse (`DATABASE_URL`, `SENCON_SECRET`) nur über die Umgebung des Hosters, nie im Repository;
  `SENCON_SECRET` zusätzlich sicher aufbewahren (ohne ihn ist eine Wiederherstellung nur eingeschränkt nutzbar, Abschnitt 6).
- Mehrere Anwendungsprozesse: zwei Instanzen auf derselben Datenbank sind getestet (`test/release.test.js`: kein
  Überverkauf, kein doppelter Einlass, nur eine Annahme einer Weitergabe). Die Anfragebegrenzung liegt in der
  Datenbank und gilt prozessübergreifend; die Betriebsübersicht zeigt seit Phase 14 auch die Summe aller Instanzen (10a).
