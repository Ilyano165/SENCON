# 05 – Tickets im Betrieb: Datenschutz, Weitergabe, Einlass ohne Netz, Überwachung, Wiederherstellung

Stand Phase 13 (Release-Prüfung, 21.12.2026). Grundlage: `server/modules/tickets.js`, Migrationen 004 und 007–011, `server/modules/ops.js`.
Abschnitt 6 ist in Phase 13 gegen den Code (Fremdschlüssel, Aufräumaufgaben, Protokollzeilen) abgeglichen worden.
Rechtlich ist nichts davon geprüft; Punkte, die eine Prüfung brauchen, sind mit **(R)** markiert.

## 1. Personenbezogene Daten im Ticketing

| Daten | Wo gespeichert | Wer sieht sie | Löschung / Verbleib |
|---|---|---|---|
| Inhaber eines Tickets (interne Konto-ID) | `tickets.holder_user_id` | die Person selbst; Veranstaltung (Organizer, Administration) über die Teilnehmerliste | Konto löschen: gültige Tickets werden **storniert**, danach `NULL` (Fremdschlüssel) |
| Anzeigename | `user_profiles` (nicht in Tickettabellen) | Teilnehmerliste; Einlasskraft beim Scan (nur Name zum Abgleich) | mit dem Konto |
| Besteller (Konto-ID) | `ticket_orders.buyer_user_id` | die Person selbst; Veranstaltung | Konto löschen → `NULL`; offene Reservierungen werden freigegeben |
| QR-Code | **nicht** gespeichert, nur SHA-256 (`tickets.token_hash`) | – (der Code ist nur für die Person abrufbar) | – |
| Einlass (wer, wann, Ergebnis, Gerät-Scan-ID) | `ticket_checkins` (unveränderlich) | Veranstaltung; Einlasskraft nur die **eigenen** Scans | Konto der Einlasskraft löschen → `scanned_by = NULL`; Einträge bleiben |
| Protokoll (Bestellung, Storno, Weitergabe, Rollen) | `ticket_log` (unveränderlich) | Veranstaltung | `actor_user_id` hat keinen Fremdschlüssel: die **interne ID bleibt** nach Kontolöschung, ohne Namen **(R)** |
| Storno-Begründung der Veranstaltung | `tickets.cancel_reason` | Person und Veranstaltung | bleibt am stornierten Ticket |
| Weitergabe (von/an, Zeitpunkte) | `ticket_transfers`, Link nur als SHA-256 | die beiden Personen; Veranstaltung | Konto löschen → `NULL`; offene Links werden beendet |
| Postfach-Nachrichten zu Tickets | `notifications` | nur die Person | mit dem Konto |
| Technische Protokolle | Standardausgabe (JSON-Zeilen) | Betrieb | **keine** Namen, E-Mail-Adressen, Codes oder Werte aus Anfragen; Fehltexte werden bereinigt (`ops.logError`) |

Antworten auf die Fragen aus dem Auftrag:

- **Was braucht die Einlasskraft?** Ergebnis, Ticketart, Ticketnummer, Anzeigename (zum Abgleich bei Rückfragen),
  Einlasszeit. Keine E-Mail-Adresse, keine Bestellung, keine Teilnehmerliste. So umgesetzt. Ob der Anzeigename
  nötig ist, ist eine Produktentscheidung; ohne ihn lässt sich ein weitergereichter Bildschirm-QR-Code nicht erkennen.
- **Wie lange Einlassprotokolle?** Offen **(R)**. Es gibt bewusst **keine** automatische Löschfrist. Mögliche Anlässe
  für eine Frist: Streit über Einlass, Nachweis gegenüber Veranstaltern, Sicherheit. Vorschlag zur Prüfung: Personenbezug
  (Konto-ID) nach Ende der Veranstaltung + X Monaten entfernen, Zählwerte behalten.
- **Was dürfen Veranstalter exportieren?** Es gibt **keinen Export**. Die Teilnehmerliste zeigt Anzeigename, Ticketart,
  Status, Zeitpunkte – keine Kontaktdaten. Ein Export (CSV) wäre eine neue Weitergabe von Daten und braucht eine
  Entscheidung **(R)**.
- **Was sehen Nutzer selbst?** Eigene Tickets mit Code, Status, Storno-Grund, Bestellnummer; eigene Weitergabe-Links.
  Weitergegebene Tickets sehen sie nicht mehr (RLS). Eine vollständige Auskunft nach Art. 15 DSGVO als Download gibt
  es noch nicht **(R)**.
- **Gelöschte Konten:** siehe Tabelle. Neu in Phase 12: Löschen storniert gültige Tickets – vorher blieb der Platz
  belegt und ein gespeicherter QR-Code ließ weiter ein (Fehler, behoben, Test vorhanden).
- **Gesperrte Konten:** Eine Sperre ganzer Konten gibt es noch nicht, nur Sperren in einzelnen Communities und
  Chats. Diese wirken nicht auf Tickets. Ob eine künftige Kontosperre Tickets stornieren soll, ist offen
  (Produkt/Recht).
- **Stornierte Tickets:** bleiben als Datensatz (Status, Zeitpunkt, wer, Grund) für Nachvollziehbarkeit; die Anschrift
  einer privaten Veranstaltung wird nach Storno nicht mehr angezeigt.
- **Benachrichtigungen:** enthalten Veranstaltungstitel, Anzahl, Bestellnummer, bei Weitergabe den Anzeigenamen der
  übernehmenden Person. Keine Codes, keine E-Mail-Adressen (Test prüft das). Versand per E-Mail gibt es nicht.

## 2. Ticket-Weitergabe (umgesetzt)

Die Veranstaltung schaltet sie je Ticketart frei (`ticket_types.transferable`, Standard **aus**).

1. Inhaberin tippt „Ticket weitergeben“ → Server erzeugt einen Link mit 192 Bit Zufall; gespeichert wird nur der
   SHA-256. Der Link wird **einmal** angezeigt. Gültig höchstens 48 Stunden, nie über den Beginn hinaus.
2. Bis zur Annahme gilt das Ticket unverändert. Die Inhaberin kann den Link zurückziehen.
3. Annahme (nur angemeldet, nicht durch sich selbst): Sperre in der Reihenfolge Veranstaltung → Angebot → Ticket.
   Geprüft werden: Angebot offen und nicht abgelaufen, Ticket gültig und noch bei derselben Person, Veranstaltung
   veröffentlicht und nicht begonnen, Weitergabe noch erlaubt, Grenze je Person beim Empfänger.
4. Inhaber **und** Code wechseln gemeinsam (`code_version + 1`). Der alte QR-Code ist sofort ungültig – auch als
   Bildschirmfoto. Ein Datenbank-Trigger verbietet Inhaberwechsel ohne neuen Code.
5. Protokoll: `transfer_offered`, `transfer_cancelled`, `transfer_accepted`; Postfach-Nachricht an beide.

Offene Angebote enden automatisch bei Storno, Absage der Veranstaltung, Kontolöschung und wenn die Veranstaltung
die Weitergabe abschaltet. Ein eingelassenes Ticket kann nicht mehr übernommen werden.

**Geprüft in Phase 13** (`test/release.test.js`): Annehmen und Zurückziehen gleichzeitig (12 Durchläufe, beide
Ausgänge kommen vor) – immer genau ein Ausgang, nie zwei Inhaber; Absage während offener Angebote und gleichzeitiger
Annahmen – danach kein gültiges Ticket, kein offenes Angebot, verständliche Ablehnung; zwei Serverinstanzen, zehn
Annahmen verteilt – genau eine gelingt. Die offene Ticketseite der früheren Inhaberin fragt alle 15 s (und beim
Zurückkehren in den Tab) nach und ersetzt den alten QR-Code durch einen Hinweis – vorher blieb er bis zum Neuladen
sichtbar (Fehler, behoben, Browser-Test ohne Neuladen).

**Grenze je Person:** Gezählt werden gehaltene **und** selbst bestellte Tickets. Wer zwei bestellt und eins
weitergibt, kann nicht nachkaufen – sonst ließe sich die Grenze mit Weitergaben umgehen.

**Bekannte Grenzen:** Der Link kann von jeder Person angenommen werden, die ihn hat (wie ein Gutschein). Es gibt
keinen Wiederverkauf und keine Preise. Für bezahlte Tickets braucht es vorher Regeln gegen Weiterverkauf zu
Wucherpreisen **(R)**.

## 3. Einlass ohne Netz – Analyse, **nicht umgesetzt**

Heute: Jeder Scan braucht den Server. Bei Netzausfall zeigt die Einlassseite „Einlass NICHT bestätigt“, versucht
automatisch erneut (2, 4, 8, 15, 30 s) und schickt dieselbe Scan-ID mit, sodass eine Wiederholung nie doppelt
einlässt. „Letzten Scan erneut abrufen“ fragt den Server nach dem tatsächlichen Ergebnis.

Ein sicherer Offline-Einlass bräuchte: (1) vorab geladene Liste gültiger Codes (Prüfwerte) auf jedem Gerät, (2) lokale
Sperre nach dem Scan, (3) Abgleich nach Rückkehr des Netzes. Das Kernproblem: **Zwei Geräte ohne Verbindung
untereinander können dasselbe Ticket je einmal einlassen.** Das lässt sich nur begrenzen, nicht ausschließen:

- Tickets fest einem Eingang/Gerät zuordnen (aufwendig, unflexibel),
- Geräte untereinander per lokalem Netz abgleichen (eigene Infrastruktur),
- Konflikte im Nachhinein melden (der Doppel-Einlass ist dann schon passiert).

Dazu kommen: Gerät mit Code-Liste kann verloren gehen (Prüfwerte, Namen), Stornos und Weitergaben nach dem Download
sind auf dem Gerät nicht bekannt. **Empfehlung:** nicht umsetzen, solange kostenlose Veranstaltungen im Ort im
Vordergrund stehen. Stattdessen: mobiles Datennetz + WLAN am Eingang, zweites Gerät, Ausfallplan auf Papier
(Liste der Anzeigenamen nur für Veranstalter). Neu bewerten, wenn große bezahlte Veranstaltungen kommen.

## 4. Überwachung

| Quelle | Inhalt |
|---|---|
| `GET /api/health` (ohne Anmeldung) | `{ok:true}` oder **503**, wenn die Datenbank nicht erreichbar ist – für Load-Balancer/Uptime-Prüfung |
| `GET /api/team/ops` (nur Team) | Zähler, Antwortzeiten je Routen-**Muster** (p50/p95/p99), Pool-Auslastung, `pg_stat_database` (Commits, Rollbacks, Deadlocks), RLS-Zustand |
| Standardausgabe | JSON-Zeilen `http_error`, `db_connection_lost`; bereinigt, ohne Personendaten |

Wichtige Zähler: `db.unavailable`, `http.server_error`, `http.client_aborted`, `http.rate_limited`, `notify.failed`,
`tickets.order_failed.<code>`, `tickets.order_aborted`, `tickets.reservation_expired`,
`tickets.scan.<ergebnis>` (u. a. `already_used` = Doppelscan-Versuch, `invalid`), `tickets.scan.replayed`,
`tickets.transfer.offered|accepted`.

Zähler liegen **je Prozess im Arbeitsspeicher** und beginnen nach einem Neustart bei 0. Für den Betrieb: regelmäßig
abfragen und in ein Überwachungssystem schreiben (z. B. Prometheus-Exporter – nicht gebaut).

Vorschläge für Alarme: `/api/health` ≠ 200 länger als 1 Minute; `http.server_error` > 0 in 5 Minuten; Pool
`waiting` > 0 über 1 Minute; Deadlocks > 0; p95 von `POST /api/events/:id/checkin/admit` > 1 s.

## 5. Betriebs- und Wiederherstellungsplan

**Datenbank fällt aus oder startet neu** (getestet: `npm run test:load` mit `CIRUNO_LOAD_PG_RESTART=1`):
Anfragen bekommen 503 `db_unavailable` mit `Retry-After: 5`, keine 500er, kein Absturz. Abgebrochene Verbindungen
werden aus dem Pool entfernt. Nach dem Neustart arbeitet der Server ohne Eingriff weiter. Laufende Transaktionen
werden zurückgerollt – keine halben Bestellungen. Die Einlassseite zeigt „Keine Verbindung“ und lässt niemanden ein.

**Anwendungsprozess stürzt ab:** neu starten (systemd/Container-Neustart). Reservierungen verfallen nach 10 Minuten
von selbst (Hausmeister-Aufgabe beim Start und stündlich).

**Datenverlust / Fehlbedienung:** Wiederherstellung aus Sicherung (siehe 04_DATENBANK, Abschnitt 6). Voraussetzung
für den Betrieb: tägliche Vollsicherung + WAL-Archiv (Point-in-Time-Recovery), Wiederherstellung **geübt**.
Nach einer Wiederherstellung auf einen früheren Zeitpunkt sind Tickets, die danach ausgegeben wurden, verloren,
ihre QR-Codes aber im Umlauf: Sie werden als „Unbekannter Code“ abgelehnt. Betroffene über das Postfach
nicht erreichbar → Hinweis auf der Startseite und Kontakt zur Veranstaltung **(Betriebsprozess, offen)**.

**Datenbankrechte (RLS) im Betrieb:** Die Anwendung meldet sich **direkt** als eigene Rolle ohne Superuser- und
BYPASSRLS-Recht an (`DATABASE_URL`). Migrationen laufen mit einer zweiten Verbindung als Eigentümer
(`CIRUNO_MIGRATION_DATABASE_URL`). Mit `NODE_ENV=production` startet der Server nur, wenn RLS wirksam ist
(`hardened`), sonst bricht er ab.

**Vor einer Veranstaltung mit vielen Gästen:** `/api/health` prüfen, Einlasskräfte vorher einladen und einmal testen
lassen, zweites Gerät und Ladegerät, Netzabdeckung am Eingang prüfen.

## 6. Datenschutz-Abgleich mit dem Code (Phase 13)

Unterschieden wird: **technisch umgesetzt** · **Geschäftsunterlage (vermutlich aufzubewahren)** · **(R) rechtlich zu prüfen**.
Gesetzliche Fristen werden hier bewusst **nicht** festgelegt.

**Was beim Löschen eines Kontos passiert** (aus den Fremdschlüsseln der Datenbank abgelesen, nicht aus Absicht):

| Wirkung | Tabellen |
|---|---|
| Gelöscht (CASCADE) | Sitzungen, Profil, Anmeldungen, Mitgliedschaften, Beitrittsanfragen, Einladungen an die Person, Likes, Merkliste, Aufrufe, Lesestand im Chat, Blockierungen, Benachrichtigungen, Gemeinde-Abos, Rollen in Gemeinden/Organisationen/Veranstaltungen, Credits und Aktivitätsereignisse |
| Bleibt, Person wird entfernt (SET NULL) | Chat-Nachrichten, Beiträge und Kommentare (**Text bleibt stehen**, ohne Autor), Meldungen, Einsprüche, Tickets/Bestellungen/Einlass/Weitergaben, erstellte Communities und Angebote |
| Bleibt mit interner ID | `ticket_log.actor_user_id` (kein Fremdschlüssel) |
| Vorher von der Anwendung erledigt | gültige Tickets werden storniert, Reservierungen freigegeben, offene Weitergaben beendet |

- **(R)** Dass Beiträge, Kommentare und Chat-Nachrichten nach Kontolöschung **mit Text** stehen bleiben, ist eine
  Entscheidung, keine Selbstverständlichkeit: Für Gesprächsverläufe nachvollziehbar, für das Recht auf Löschung
  (Art. 17 DSGVO) zu prüfen. Alternative: Texte beim Löschen leeren wie bei entfernten Inhalten.
- Konten von Gruppen löscht das Team – **seit Phase 14 über `POST /api/team/accounts/:id/delete`** (nur Team, mit
  Bestätigung und Begründung, nur Gruppenkonten). Ablauf: Community-Eigentum muss vorher übertragen sein; Tickets,
  Reservierungen, Weitergaben enden wie bei Personen; offene Einladungslinks des Kontos werden widerrufen; im Verlauf
  der Organisation steht „Gruppenkonto gelöscht – Begründung“ (Teammitglied als Handelnde, keine Kontaktdaten); die
  Organisation bleibt bestehen, ohne Inhaber/in entscheidet über Übernahmen das Team (Antwort nennt diese Fälle).
  **Bestätigte Abholungen** bleiben mit Termin, Ansprechperson (`confirmed_by`) und Zeitpunkt erhalten, nur der
  Verweis auf das gelöschte Konto wird leer (Migration 013). Vorher scheiterte jede solche Löschung an der Datenbank.
- **Fehler gefunden (Phase 14, behoben in 013):** Der Schutz „Verfasser/in einer Chatnachricht ist fest“ verhinderte
  auch das Leeren durch die Löschregel – **jedes Konto mit mindestens einer Chatnachricht, auch von Personen, ließ sich
  nicht löschen** (500). Jetzt darf sich der Verweis nur noch zu „leer“ ändern; Umschreiben bleibt verboten (Test).

**Aufbewahrung, wie sie im Code tatsächlich läuft** (stündliche Aufräumaufgabe, prozessübergreifend nur einmal):

| Daten | Verhalten |
|---|---|
| Entfernte/gelöschte Chat-Nachrichten, Beiträge, Kommentare | Text wird nach **90 Tagen** geleert (`RETAIN_DAYS`), Eintrag bleibt als „entfernt“. Die 90 Tage sind eine technische Voreinstellung **(R)** |
| Normale Nachrichten, Beiträge, Bilder | **keine** automatische Löschung |
| Tickets, Bestellungen, Einlass, Weitergaben, `ticket_log` | **keine** automatische Löschung; Geschäftsunterlage, Frist **(R)** |
| Reservierungen | verfallen nach 10 Minuten (Status, kein Löschen) |
| Anfragebegrenzung (`rate_limit_hits`) | nach 2 Tagen gelöscht |
| Idempotenzschlüssel | nach Ablauf gelöscht |
| Verwaiste Upload-Dateien | nur bei Dateiablage `filesystem`, beim Aufräumen entfernt |

**Logs und Messwerte:** JSON-Zeilen `http_error` (Routen-**Muster**, Fehlercode, bereinigter Text) und
`db_connection_lost` (seit Phase 13 genau eine Zeile je Abbruch, vorher zwei). Keine Namen, Adressen, Codes oder
Anfragewerte (Test). **Ausnahme Entwicklung:** Die lokale Zustellablage schreibt „E-Mail an … NICHT versendet“ mit der
Adresse in die Konsole; im Betrieb ist diese Ablage gesperrt (`NODE_ENV=production` verweigert sie). Die
Betriebsübersicht enthält nur Zähler und Zeiten.

**QR-Code:** `CIRUNO-T1:` + 32 Zeichen HMAC aus Ticket-ID und Code-Version mit dem Serverschlüssel. Keine Person,
keine Veranstaltung, keine Nummer. Gespeichert nur SHA-256.

**Was Einlasskräfte sehen:** Ergebnis, Ticketart, Kurznummer, Anzeigename, Einlasszeit und -person, Zählerstand der
Veranstaltung; nur eigene letzte Scans. Keine Teilnehmerliste, keine Kontaktdaten, keine fremden Veranstaltungen
(Tests in `tickets.test.js` und `rls.test.js`).

**Bei der Weitergabe übertragen:** Die neue Person erfährt Veranstaltung, Datum, Ort (ohne Anschrift vor der
Annahme), Ticketart und den Anzeigenamen der abgebenden Person. Die abgebende Person erfährt den Anzeigenamen der
übernehmenden. Keine Kontaktdaten.

## 7. Datenschutz-Übersicht (Stand Phase 15; Infrastruktur, Sicherungen und Löschfristen ab Phase 18: `21_DATENSPEICHERUNG_UND_DATENSCHUTZ.md`)

Unterschieden wird: **technisch umgesetzt** · **Geschäftsunterlage** · **(R) rechtlich zu prüfen** · **offen**.

### 7.1 Personenbezogene Daten: wo, wer sieht sie, wie werden sie gelöscht

| Daten | Speicherort | Wer liest (Code **und** RLS) | Löschung |
|---|---|---|---|
| Kontakt (E-Mail/Telefon), Vorname, PLZ | `users` | Person selbst, Team. **Seit Phase 15 auch in der Datenbank erzwungen:** Kontakt, PLZ, Regelzustimmung sind für die App-Rolle spaltenweise gesperrt; lesbar nur über `ciruno_account_private()` (selbst, Team, System) | Selbstlöschung (Person) / Team (Gruppe) |
| Profil (Anzeigename, Bio, Altersbestätigung) | `user_profiles` | öffentlich je Sichtbarkeit | mit Konto |
| Sitzungen (nur Prüfwert) | `sessions` | niemand (nur Server) | Ablauf / mit Konto |
| Anmeldungen, Rückrufnummer, Frage | `bookings` | Person, Veranstaltungsverwaltung (RLS: `ciruno_event_manager`) | mit Konto; Rückrufnummer (R) Frist nach Termin offen |
| Tickets, Bestellungen, Einlass, Weitergaben | `tickets`, `ticket_orders`, `ticket_checkins`, `ticket_transfers` | Inhaber/in; Veranstaltung nur nach Rollenprüfung (RLS 008) | Person entfällt (SET NULL); Datensatz bleibt (Geschäftsunterlage, Frist (R)) |
| Community-Mitgliedschaft, Anfragen, Sperren | `community_*` | Person, Moderation der Community; Mitgliederliste nur für Mitglieder | mit Konto (CASCADE) |
| Beiträge, Kommentare | `community_posts`, `post_comments` | wer die Community lesen darf | Text bleibt ohne Autor (R, Art. 17) |
| Chatnachrichten | `chat_messages` | Mitglieder des Kanals; Team nur gemeldete Nachrichten | Text bleibt ohne Autor (R) |
| Benachrichtigungen | `notifications` | nur die Person (RLS) | mit Konto |
| Gemeinde folgen | `tenant_followers` | nur die Person; Gemeinde sieht nur die Anzahl (RLS) | mit Konto |
| Rollen in Gemeinde/Organisation/Veranstaltung | `tenant_members`, `org_members`, `event_staff` | eigene Verwaltung, Team | mit Konto |
| Verwaltungsverläufe | `tenant_log`, `org_log`, `community_log`, `activity_events`, `ticket_log` | Verwaltung, Team | **unveränderlich**, interne ID bleibt (kein Fremdschlüssel) – (R) Frist |
| Abholbestätigungen | `pickups` | Gruppe | Konto-Verweis wird leer; Bestätigung bleibt |
| Zustellprotokoll E-Mail (Phase 15) | `mail_deliveries` | Team, System (RLS) | **kein Inhalt, kein Code, keine vollständige Adresse**: gekürzt (`g***@…`) + HMAC-Prüfwert; (R) Frist – Vorschlag 90 Tage, noch keine automatische Löschung |
| E-Mail beim Versandanbieter | Anbieter (z. B. Scaleway, EU) | Anbieter als Auftragsverarbeiter | nach Anbieterfrist (R, AV-Vertrag) |
| Betriebsmessung | `ops_metrics` | Team | **kein Personenbezug**; 2 Tage fein, 400 Tage Tagessummen |
| Technische Logs | Konsole/Hoster | Betrieb | keine Namen, Adressen, Codes, Anfragewerte (Test) |

### 7.2 Auskunft und Datenexport (Art. 15 / Art. 20) – **technisch umgesetzt**

`GET /api/me/export` (Konto → „Meine Daten herunterladen“, vorher nur eine simulierte Meldung) liefert eine
JSON-Datei mit 34 Abschnitten: Konto, Profil, Sitzungen (ohne Prüfwert), Anmeldungen, Tickets, Bestellungen,
Weitergaben, Mitgliedschaften, Anfragen, Einladungen, Sperren, Beiträge, Kommentare, Likes, Merkliste, Aufrufe,
Chatnachrichten, Lesestand, Blockierungen, Benachrichtigungen, Gemeinde-Abos, Rollen, Anträge, Meldungen,
Einsprüche, Credits, Aktivitätsereignisse, Zahlungsvorgänge (derzeit leer), Abholbestätigungen.

- Jede Abfrage ist auf das eigene Konto gefiltert **und** läuft im eigenen RLS-Kontext.
- Entfernt: Spalten mit Kennungen anderer (`…_by`, `actor_id`, `blocked_id`, Gegenseite einer Weitergabe,
  gemeldete Person) und alle Prüfwerte/Geheimnisse (`…hash`, `token…`); Ticketcodes sind nicht enthalten.
- Eigene Beiträge, Kommentare, Chatnachrichten auch nach Verlassen einer Community (Migration 015).
- Begrenzung: 5 Exporte je Stunde und Konto.
- Tests: fremde Inhalte, fremde IDs, Kontaktdaten und Codes kommen nicht vor; jede Personenspalte enthält die eigene ID;
  Gegenprobe: Ohne Fremdfilter bzw. ohne Kontofilter scheitert der Test.
- **Phase 15 – Namen Dritter in Benachrichtigungen:** Vornamen und Anzeigenamen **anderer** Konten werden in Titel und Text
  der Benachrichtigungen durch „[Name entfernt]“ ersetzt (ganze Wörter; eigener Name bleibt). Begründung: Für die Auskunft
  über die eigenen Daten ist nicht nötig, *wer* gehandelt hat; der Export würde sonst eine Liste fremder Namen erzeugen.
  Grenze: Namen, die zufällig einem gewöhnlichen Wort gleichen, oder frei geschriebene Spitznamen werden nicht erkannt.
  Blockierungen weiterhin nur mit Zeitpunkt, ohne gesperrte Person. **(R)** Ob diese Kürzung dem Auskunftsanspruch
  genügt (oder ob gerade die Namen Teil der Auskunft wären), rechtlich prüfen.
- **Phase 15 – Format 2:** Inhaltsverzeichnis `abschnitte` (je Abschnitt `anzahl` und `inhalt` = deutschsprachige
  Beschreibung), die Daten selbst unter `data`, Zeitangaben in ISO 8601; Datei mit `Content-Disposition: attachment` und `Cache-Control: no-store`.
  Getestet: normales Konto, Konto mit 5.000 Benachrichtigungen + 2.000 Aufrufen (≈ 1,5 MB, < 0,5 s), fremde Kennungen in
  der Anfrage wirkungslos, nach Kontolöschung 401 ohne Restdaten, Netzabbruch beim Herunterladen → Fehlermeldung, keine
  Erfolgsmeldung (Browser-Test).
- **Offen:** Bilder sind als Kennung enthalten, nicht als Datei; Export für Gruppen-/Organisationskonten
  (Organisationsdaten statt Personendaten) ist nicht umgesetzt.

### 7.3 Export für Veranstalter – **nicht umgesetzt, (R)**

Veranstalter sehen Teilnehmerlisten im Verwaltungsbereich (nur mit Verwaltungsrolle). Ein Datei-Export
(CSV) ist bewusst **nicht** gebaut: Zweck, Umfang (Vorname? Rückrufnummer?), Rechtsgrundlage und Frist sind
ungeklärt; eine exportierte Liste entzieht sich jeder Löschung. Empfehlung: höchstens Vorname + Ticketart +
Einlassstatus, nur für den Veranstaltungstag, mit Protokolleintrag.

### 7.4 Kontolöschung – Zustände (getestet)

| Zustand | Ergebnis |
|---|---|
| Person mit Chatnachrichten | gelingt (vorher 500), Nachricht bleibt ohne Autor |
| Person mit gültigen Tickets / Reservierung / offener Weitergabe | Tickets storniert, Platz frei, Weitergabe beendet, Zähler stimmen |
| Person ist Community-Eigentümer/in | 409, erst übertragen/archivieren |
| Gruppenkonto mit bestätigten Abholungen | gelingt, Abholungen erhalten, Kontoverweis leer |
| Gruppenkonto mit offenen Einladungslinks | Links widerrufen |
| Gruppenkonto letzte/r Inhaber/in | Organisation bleibt, Team entscheidet Übernahmen |
| Teamkonto, Personenkonto über Team-Endpunkt | 404 (nicht vorgesehen) |

### 7.5 Weiterhin rechtlich zu prüfen (R)

Aufbewahrungsfristen für Tickets/Einlass/Verläufe; Texte von Beiträgen/Nachrichten nach Kontolöschung; Frist für
Rückrufnummern; 90 Tage für entfernte Inhalte; Umfang der Auskunft (7.2, insbesondere entfernte Namen Dritter);
Veranstalter-Export (7.3); Auftragsverarbeitung mit dem Hoster (P-05) **und dem E-Mail-Anbieter**; Frist für das
Zustellprotokoll; Datenschutzerklärung (heute Platzhalterseite).

### 7.6 Phase 15: Kalender, Teilen, Route

- **Kalenderdatei** (`…/calendar.ics`): nur Titel, Zeit, Ort und Link der Veranstaltung – keine Teilnehmenden, keine
  Kontaktdaten, kein Ticketcode. Für private Einladungsveranstaltungen nur für Berechtigte; die Adresse nur, wenn die
  Person sie auch in der App sehen darf (gleiche Prüfung wie die Detailseite).
- **Route:** Die Adresse geht erst beim Antippen eines Kartendienstes an diesen Dienst (OpenStreetMap, Apple, Google);
  die App sagt das vorher. Ohne freigegebene Adresse gibt es keinen Route-Knopf.
- **Teilen:** nur der Link; CIRUNO sendet dabei nichts an Dritte.
