# 21 – Datenspeicherung und Datenschutz im Betrieb (Phase 18, ergänzt Phase 19 bis 22)

Stand: 01.01.2027, abgeglichen mit dem Code nach Migration 023 (Phase 23: Einlass, Rechteentzug, Gründungsfreigabe und entfernte Angebote im Löschprotokoll, Abschnitt 9; Phase 22: Zustände im Löschprotokoll, Abschnitt 8; Phase 21: Moderationsentfernungen im Löschprotokoll; Phase 19: Löschprotokoll, Abschnitt 3; Phase 20: Zeuge,
Sperre im Betrieb, Löschkonzept je Löschart in `docs/phase20/PHASE20_BERICHT.md` Abschnitt 4). Ergänzt die Datenschutz-Übersicht in
`05_BETRIEB_DATENSCHUTZ_TICKETS.md` (Abschnitt 7) um die **Infrastruktur**: Ort, Zugriff, Aufbewahrung, Löschung,
Sicherungen.

Kennzeichnung: **umgesetzt** · **(R) rechtlich zu prüfen** · **offen** · **extern** (Hoster/Anbieter).
Keine Angabe hier ist rechtlich geprüft.

## 1. Wo liegen Daten überhaupt?

| Ort | Was | Standort |
|---|---|---|
| **PostgreSQL** (eine Datenbank je Umgebung) | alle Inhalte, Konten, Bilder (Datenbankmodus), Protokolle der App | beim gewählten EU-Hoster (Bericht Abschnitt 3) – **extern** |
| **Sicherungen** (Anbieter-PITR, `pg_dump`-Dateien) | vollständige Kopie der Datenbank | Hoster bzw. Objektspeicher; **nur EU**, verschlüsselt – **extern** |
| **Löschprotokoll** *(P19)* (eigenes Verzeichnis/Volume oder S3-Bucket, **nicht** in der Datenbank, **nicht** im `pg_dump`) | je Löschung: interne Konto-ID, Rolle, Zeitpunkt, Auslöser (`self`/`team`); bei eigenen Inhalten zusätzlich die Inhalts-ID (`post:…`, `comment:…`, `chat:…`). *(P21)* Moderationsentfernungen: nur Art und Inhalts-ID (`modpost:…`, `moddecline:…`, `modcomment:…`, `modchat:…`, `modimage:…`), Rolle der handelnden Person, Zeitpunkt – **ohne** Konto-ID und **ohne** Begründung. Keine E-Mail, kein Name, kein Inhalt | Staging: Docker-Volume auf dem Server. Betrieb: S3-Bucket mit Versionierung und Objektsperre, EU – **extern** |
| **Zeuge des Löschprotokolls** *(P20)* (zweiter Speicherort, **nicht** in der Datenbank) | signierte Kontrollpunkte: laufende Nummer und Hash des Protokollendes, Zeitpunkt. **Keine** Konto-IDs, keine Kontaktdaten | Staging: eigenes Volume. Betrieb: zweiter S3-Bucket mit Objektsperre, anderes Konto – **extern** |
| **Rückfallebene nach Wiederherstellung** *(P20)* | vollständige Kopie der Datenbank **vor** der Wiederherstellung (`ciruno_staging_vor_restore_<zeit>`), für die App gesperrt | auf demselben Datenbankserver, bis `drop-fallback.sh --drop` |
| **E-Mail-Anbieter** | Empfängeradresse, Betreff, Text (Code bzw. Einladungslink) während der Zustellung, Zustellprotokoll | Scaleway TEM, EU – **extern**, AV-Vertrag nötig |
| **Server-Protokolle** (Docker/journald, Caddy) | technische Ereignisse, IP-Adressen im Zugriffsprotokoll des Proxys | auf dem Server, Rotation 5 × 20 MB |
| **Uptime-Dienst** (empfohlen) | nur Antwortzeiten von `/api/health` | EU-Dienst – **extern** |
| **Browser der Person** | Sitzungscookie (`HttpOnly`, `Secure`, `SameSite`) | Endgerät |
| **Nicht vorhanden** | keine Analyse-/Tracking-Dienste, kein CDN, keine Werbe-IDs, keine Drittanbieter-Schriften | – |

## 2. Je Datenart: Ort, Zugriff, Aufbewahrung, Löschung

| Datenart | Tabelle(n) | Zugriff (Code **und** RLS) | Aufbewahrung | Bei Kontolöschung |
|---|---|---|---|---|
| **Konto**: Vorname, E-Mail oder Telefon, PLZ, Rolle | `users` | Person selbst, Team; Kontakt/PLZ für die App-Rolle spaltenweise gesperrt (nur `ciruno_account_private()`) | solange das Konto besteht | **gelöscht** |
| **E-Mail-Adressen außerhalb des Kontos** | `auth_codes`, `signup_tokens` (vollständig), `pilot_invites` (vollständig), `mail_deliveries` (nur gekürzt `g***@…` + HMAC) | nur System bzw. Team | **neu Phase 18:** Codes und Token **nach 2 Tagen gelöscht** (vorher nie). Einladungen: **keine Löschung (offen, R)**. Zustellprotokoll: **keine Löschung (offen, R; Vorschlag 90 Tage)** | Codes/Token spätestens nach 2 Tagen weg; Einladung bleibt mit Adresse (**offen**) |
| **Sitzungen** | `sessions` (nur SHA-256 des Tokens) | Person (eigene), System | **neu:** abgelaufene werden stündlich gelöscht (vorher nie) | gelöscht (CASCADE) |
| **Profil** | `user_profiles` | öffentlich je Sichtbarkeit | solange das Konto besteht | gelöscht |
| **Chatnachrichten** | `chat_messages`, `chat_message_media` | Mitglieder des Kanals; Team nur gemeldete | keine automatische Löschung; entfernte Texte nach 90 Tagen geleert (R) | Text bleibt **ohne Autor** (R, Art. 17) |
| **Beiträge, Kommentare** | `community_posts`, `post_comments` | wer die Community lesen darf | wie Chat | Text bleibt ohne Autor (R) |
| **Bilder** | `media` (Bytes in PostgreSQL) | wie der Inhalt, zu dem sie gehören | keine automatische Löschung; verwaiste Uploads werden entfernt | bleiben am Inhalt (R) |
| **Veranstaltungsteilnahmen** | `bookings` (inkl. Rückrufnummer, Frage) | Person, Veranstaltungsverwaltung (RLS) | keine automatische Löschung; Frist für Rückrufnummer (R) | gelöscht (CASCADE) |
| **Tickets, Bestellungen, Weitergaben** | `tickets`, `ticket_orders`, `ticket_transfers` | Inhaber/in; Veranstaltung nach Rollenprüfung (RLS) | keine automatische Löschung – Geschäftsunterlage, Frist (R) | Tickets storniert, Personenbezug `NULL`, Datensatz bleibt |
| **Einlassprotokolle** | `ticket_checkins` (unveränderlich) | Veranstaltung; Einlasskraft nur eigene Scans | keine automatische Löschung (R) | `scanned_by = NULL`, Eintrag bleibt |
| **Moderationsmeldungen, Einsprüche** | `reports`, `moderation_appeals`, `community_log` | Team, zuständige Moderation | keine automatische Löschung (R) | interne Konto-ID bleibt im Datensatz (kein Fremdschlüssel), keine Kontaktdaten |
| **Verwaltungsverläufe** | `tenant_log`, `org_log`, `activity_events`, `ticket_log` | Verwaltung, Team | unveränderlich, keine Löschung (R) | interne ID bleibt |
| **Benachrichtigungen** | `notifications` | nur die Person | keine automatische Löschung | gelöscht |
| **Löschprotokoll** *(P19)* | extern (oben) + `account_deletions` (welche Einträge in **dieser** Datenbank angewandt sind: Nummer, Hash, Konto-ID, Zeitpunkte) | nur System (RLS), Betrieb (Datenträger/Bucket) | **keine Löschung festgelegt (R)** – muss mindestens so lange bestehen wie die älteste Sicherung, die noch eingespielt werden kann | Eintrag **entsteht** durch die Löschung |
| **Offene Bild-Uploads** (Beitrag/Chat begonnen, nicht abgeschickt) | `media` (`owner_type = 'upload'`) | nur die Person | nach Frist entfernt (Hausmeister) | *(P19)* **sofort gelöscht**, samt Datei |
| **Anfragebegrenzung** | `rate_limit_hits` (Konto-ID oder IP-Adresse) | System | **2 Tage** | – |
| **Betriebsmessung** | `ops_metrics` | Team | ohne Personenbezug; 2 Tage fein, 400 Tage Tagessummen | – |
| **Technische Logs** | stdout → Docker/journald; Caddy-Zugriffsprotokoll | Betrieb (Server-Zugang) | Rotation (Größe), **Frist festlegen (R)** | – |

Was die App-Logs **nicht** enthalten (Tests seit Phase 12): Namen, E-Mail-Adressen, Codes, Anfrageinhalte. Das
Caddy-Zugriffsprotokoll enthält **IP-Adressen, Pfade und den Staging-Benutzernamen**; der `Authorization`-Kopf
erscheint als `REDACTED`, Cookies nicht (geprüft). Für den Betrieb sollte das Zugriffsprotokoll kurz aufbewahrt
oder IP-Adressen gekürzt werden (**offen, R**).

## 3. Sicherungen und gelöschte Daten (umgesetzt in Phase 19)

Problem: Jede Sicherung ist eine vollständige Kopie. Ein Konto, das **nach** der Sicherung gelöscht wurde, ist in
der Sicherung noch enthalten und käme bei einer Wiederherstellung zurück. Das gilt auch für PITR und für eigene
Beiträge, Kommentare und Chatnachrichten, die eine Person selbst gelöscht hat.

**Lösung (umgesetzt, getestet; Architektur und Begründung: `22_PHASE19_BERICHT.md`):**

1. **Löschprotokoll außerhalb der Datenbank.** Vor jeder Kontolöschung (Selbstlöschung, Team-Löschung) und vor
   jeder eigenen Inhaltslöschung schreibt die Anwendung einen Eintrag in ein nur anhängbares Protokoll:
   - fortlaufend nummeriert;
   - mit SHA-256 verkettet;
   - mit HMAC signiert, über einen eigenen Schlüssel `CIRUNO_DELETION_LOG_KEY`.

   Ist das Protokoll nicht erreichbar, wird **nicht** gelöscht (Antwort 503, Konto unverändert). Eine Löschung, die
   eine Wiederherstellung nicht überlebt, gibt es damit nicht.
2. **Abgleich vor der ersten Anfrage.** Jede Instanz liest beim Start das ganze Protokoll und prüft Lückenlosigkeit,
   Kette, Signaturen und Startanker. Fehlende Löschungen wendet sie an, bevor sie Anfragen annimmt.
   - Ist das Protokoll beschädigt, unvollständig, fremd oder nicht erreichbar, **startet sie nicht**.
   - Der Abgleich läuft zusätzlich stündlich.
3. **Nach einer Wiederherstellung** (`deploy/staging/restore.sh`):
   1. Zugang gesperrt.
   2. Protokoll geprüft, *(P20)* **gegen den Zeugen** (abgeschnittenes Ende → Abbruch) und optional zusätzlich gegen
      die zuletzt in den zentralen Logs gemeldete Anzahl Einträge (`deletion_log_checked`).
   3. Sicherung eingespielt.
   4. Löschungen angewandt.
   5. Alle Sitzungen, Anmeldecodes, Registrierungstoken, offenen Einladungslinks und *(P20)* offenen
      Ticket-Weitergaben ungültig gemacht.
   6. Geprüft.
   7. Erst dann Zugang frei.
4. **Was weiterhin aus einer Sicherung zurückkommen kann** (Restrisiko, Bericht Abschnitt 6):
   - Inhalte, die die **Moderation** entfernt hat (90-Tage-Frist), wenn die Sicherung älter ist als die Entfernung.
     Die Frist läuft dann neu.
   - Änderungen an Profilen und Texten (Bearbeitungen) nach dem Sicherungszeitpunkt.
   - Einwilligungs- oder Einstellungsänderungen nach dem Sicherungszeitpunkt (zum Beispiel Sichtbarkeit). Sie
     werden nicht protokolliert (**offen**).
   - Bei Verlust **sowohl** der Datenbank **als auch** des Protokoll-Endes **und** des Zeugen (P20: zwei getrennte
     Speicherorte; im Betrieb beide mit Objektsperre): die jüngsten Löschungen.
   - *(P20)* Die **Rückfallebene** enthält alles bis zur Wiederherstellung, auch später gelöschte Konten. Sie ist
     für die App gesperrt und muss nach der Prüfung mit `drop-fallback.sh` gelöscht werden; eine Frist dafür ist
     festzulegen (**offen**, Vorschlag: spätestens 7 Tage).
5. **Aufbewahrung der Sicherungen begrenzen** (R):
   - PITR beim Anbieter: 7–30 Tage (anbieterabhängig);
   - tägliche Dumps: 30 Tage;
   - monatliche: 6 Monate.

   Das Löschprotokoll muss **mindestens** so lange bestehen wie die älteste noch einspielbare Sicherung. Danach
   dürfen Einträge, die keine Sicherung mehr betreffen, entfallen. Eine Funktion dafür gibt es noch nicht
   (**offen**); bis dahin wird nichts gelöscht.
6. **Sicherungen verschlüsseln** (Objektspeicher mit serverseitiger Verschlüsselung oder `age`/`gpg` vor dem
   Hochladen); Zugriff nur für die Betriebsverantwortlichen. Das Löschprotokoll **nicht** zusammen mit der
   Datenbank sichern oder zurückspielen: Es hat eine eigene Wiederherstellung (Versionierung/Objektsperre bzw. nur
   anhängende Kopie).
7. **Staging bekommt nie Betriebsdaten.** Staging erzwingt einen eigenen Datenbanknamen; eine Kopie der
   Betriebsdatenbank nach Staging ist nicht vorgesehen. Wenn sie doch nötig wird, nur anonymisiert (**offen**).

**Rechtlich zu prüfen (R):**
- ob das Löschprotokoll selbst (pseudonyme Konto-ID plus Zeitpunkt) eine zulässige Verarbeitung nach Art. 17
  Abs. 3 / Art. 6 Abs. 1 lit. c bzw. f ist und wie lange es aufbewahrt werden darf;
- ob die Information in der Datenschutzerklärung ausreicht („Löschungen werden auch in Sicherungen wirksam,
  spätestens bei einer Wiederherstellung“);
- ob Inhalte, die nach einer Kontolöschung ohne Verfasser stehen bleiben, gelöscht werden müssen.

## 4. Auftragsverarbeitung und Standort (extern)

| Dienstleister | Rolle | Vor dem Pilot nötig |
|---|---|---|
| Hoster (App, DB, Sicherungen) | Auftragsverarbeiter (Art. 28) | AV-Vertrag abschließen, Rechenzentrum in der EU wählen, TOM des Anbieters ablegen |
| Objektspeicher für Sicherungen | Auftragsverarbeiter | AV-Vertrag, EU-Region, Verschlüsselung |
| E-Mail-Anbieter (Scaleway TEM) | Auftragsverarbeiter | AV-Vertrag (Scaleway: DPA vom 1.6.2024), Speicherdauer der Zustelldaten klären |
| Uptime-Dienst | ggf. Auftragsverarbeiter (IP des Servers, keine Personendaten) | EU-Anbieter wählen |
| Gemeinde (Pilotpartner) | Verantwortlichkeit klären: eigene, gemeinsame (Art. 26) oder Auftrag | **R** – vor dem Pilot schriftlich |

## 5. Was sich in Phase 18 geändert hat

- **Umgesetzt und getestet:** stündliche Löschung von Anmeldecodes und Registrierungstoken nach 2 Tagen sowie von
  abgelaufenen Sitzungen.

  Bis jetzt blieben vollständige E-Mail-Adressen und Telefonnummern aus **jeder Codeanforderung** dauerhaft
  gespeichert, auch von Personen ohne Konto und auch nach einer Kontolöschung. Das war ein Verstoß gegen die
  Datensparsamkeit, den die bisherigen Übersichten nicht aufgeführt hatten.
- **Umgesetzt:** Empfänger-Freigabe für Staging. Echte Mails gehen nur an Team-Adressen; Ablehnungen werden ohne
  vollständige Adresse protokolliert.
- **Umgesetzt:** Geheimnisse als Dateien (Docker-Secrets) statt Umgebungsvariablen.
- **Offen (Ihre Entscheidung, R):**
  - Löschfrist für `pilot_invites` (enthält die vollständige Adresse, auch nach Kontolöschung);
  - Löschfrist für `mail_deliveries`;
  - ~~Löschprotokoll für Wiederherstellungen~~ → umgesetzt in Phase 19 (Abschnitt 3);
  - Aufbewahrungsfristen für Logs und Sicherungen.

## 6. Was sich in Phase 19 geändert hat

- **Umgesetzt und getestet:** unabhängiges Löschprotokoll (Abschnitt 3):
  - Kontolöschungen und eigene Inhaltslöschungen;
  - Abgleich beim Start, stündlich und nach einer Wiederherstellung;
  - Fail-closed: kein Löschen und kein Start ohne gültiges Protokoll.
- **Umgesetzt:** offene Bild-Uploads einer gelöschten Person werden sofort entfernt. Vorher blieben sie bis zur
  Hausmeisterfrist.
- **Umgesetzt:** nach einer Wiederherstellung gelten keine alten Sitzungen, Codes, Registrierungstoken oder offenen
  Einladungslinks mehr.
- **Offen (R):**
  - Aufbewahrungsfrist des Löschprotokolls;
  - Löschfristen für `pilot_invites` und `mail_deliveries`;
  - Fristen für Logs und Sicherungen.

## 7. Was sich in Phase 20 geändert hat

- **Zeuge** für das Löschprotokoll (zweiter Speicherort, signierte Kontrollpunkte ohne Personenbezug). Ein verkürztes
  Protokoll wird jetzt beim **normalen Start**, im laufenden Betrieb und in `restore.sh` erkannt – vorher nur, wenn bei
  der Wiederherstellung die richtige Anzahl von Hand angegeben wurde.
- **Sperre im laufenden Betrieb:** Bei beschädigtem, verkürztem, fremdem oder nicht erreichbarem Protokoll nimmt eine
  Instanz keine Anfragen mehr an (503), bis es repariert ist.
- **Objektsperre wird im Betrieb erzwungen** (Versionierung, COMPLIANCE, Mindestfrist, bedingtes Schreiben).
- **Ticket-Weitergaben** aus der Sicherung werden nach einer Wiederherstellung ungültig.
- **Rückfallebenen** werden gesperrt und lassen sich mit `drop-fallback.sh` gezielt löschen; die wiederhergestellte
  Datenbank bekommt wieder `REVOKE ALL FROM PUBLIC` (fehlte in Phase 19).
- Vollständige Übersicht je Löschart (entfernt / anonymisiert / aufbewahrt) und offene Rechtsfragen:
  `docs/phase20/PHASE20_BERICHT.md`, Abschnitte 4 und 6.

## 8. Was sich in Phase 22 geändert hat

- **Zustände im Löschprotokoll:** Diese Vorgänge stehen zusätzlich im externen Protokoll und werden nach einer
  Wiederherstellung in Protokoll-Reihenfolge erneut angewandt (Details: `docs/phase22/ROLLBACK_KONZEPT.md`):
  - Aussetzen und Freigeben von Communities, Veranstaltungen und Gruppenangeboten;
  - Absage einer Veranstaltung;
  - Stornierung und Weitergabe von Tickets;
  - Sperren und Entsperren in Communities und Chats;
  - Prüfung und Rücknahme bei Organisationen;
  - Pause und Fortsetzung einer Gemeinde.
- **Neue personenbezogene Angabe im Protokoll:** Bei Sperren (Community, Chat) und Ticket-Weitergaben steht die
  **pseudonyme Konto-ID** der betroffenen Person bzw. der neuen Inhaberin im Eintrag. Das entspricht den
  Kontolöschungen. Namen, Kontaktdaten und Begründungen stehen nie im Protokoll (getestet). Bei allen anderen neuen
  Einträgen gibt es keine Konto-ID, nur die ID der Community, Veranstaltung, Gemeinde, Organisation bzw. des Tickets.
  Rechtsgrundlage und Aufbewahrung: **(R)**, wie beim übrigen Protokoll.
- Wird eine gesperrte Person später gelöscht, bleibt ihre pseudonyme ID im Sperr-Eintrag. Der Eintrag ist
  unveränderlich (Objektsperre). **(R)**, gleiche Frage wie bei Inhaltseinträgen gelöschter Konten.
- **Rollback-Untergrenze** (Migration 021, Tabelle `release_floor`): Betriebsinformation ohne Personenbezug.
- **Fehler behoben (Migration 022):** Nach einer Wiederherstellung blieben offene **Pilot-Einladungen** (mit
  E-Mail-Adresse) gültig, weil die RLS-Richtlinie dem Systemkontext das Widerrufen nicht erlaubte. Das betraf nur den
  Betrieb mit eingeschränkter App-Rolle, also den richtigen Betrieb. Jetzt werden sie widerrufen (getestet).
- Pilotende (Konten, Export, Fristen, Einwilligung): `docs/phase22/PILOTENDE_KONZEPT.md`.

## 9. Was sich in Phase 23 geändert hat

- **Neue Einträge im Löschprotokoll** (vollständige Tabelle: `docs/phase23/ZUSTANDSUEBERSICHT.md`):

  | Art | Inhalt des Eintrags | Personenbezug |
  |---|---|---|
  | `checkin` (erfolgreicher Einlass) | Ticket-ID, Zeitpunkt, Auslöser `checkin` | **keine** Konto-ID; die scannende Person steht bewusst **nicht** im Protokoll. Über die Ticket-ID ist der Eintrag mit der Inhaberin verknüpfbar, solange das Ticket in der Datenbank steht: **personenbeziehbar** |
  | `orgrole`, `tenantrole`, `commrole`, `staffrole` (Rechteentzug) | ID der Organisation, Gemeinde, Community oder Veranstaltung, neue Rolle bzw. `none`, Rolle der handelnden Person, Zeitpunkt | **pseudonyme Konto-ID der betroffenen Person** (wie bei Sperren) |
  | `commallow` / `commdisallow` (Gründungsfreigabe) | Organisations-ID, Zeitpunkt | keiner |
  | `modoffer` (Angebot vom Team entfernt) | Angebots-ID, Zeitpunkt | keiner |

  Begründungen, Namen, E-Mail-Adressen und Inhalte stehen nie im Protokoll (getestet in `phase23-rights-restore`).
- **Datenminimierung:**
  - Einfache Mitglieder, die eine Community verlassen, werden nicht protokolliert. Dabei gehen keine Rechte verloren.
  - Beförderungen und Einladungen werden nicht protokolliert, nur der Entzug.
- **Menge:** Jeder Einlass erzeugt einen Eintrag. Das Protokoll wächst damit deutlich schneller als bisher, etwa
  1 000 Einträge für eine Veranstaltung mit 1 000 Gästen. Alle Einträge liegen unveränderlich unter Objektsperre.
- **Aufbewahrung: (R).** Die Einträge können während der Objektsperre nicht gelöscht werden, auch nicht auf Wunsch
  einer betroffenen Person. Das gilt auch, wenn das Konto später gelöscht wird; die pseudonyme ID bleibt.
  - Zu klären ist, ob das für Einlass-Einträge verhältnismäßig ist. Zu Einlass-Einträgen gehört keine Konto-ID, aber
    eine Ticket-ID, und die Ticketdaten werden nach der Kontolöschung anonymisiert.
  - Frist und Rechtsgrundlage (Art. 6 Abs. 1 lit. c oder f DSGVO?) lege ich **nicht** fest.
- **Auskunft und Export (Art. 15 und 20):** Der persönliche Datenexport enthält die Protokolleinträge nicht. Sie
  sind Betriebsdaten ohne Namen, aber über die pseudonyme ID einer Person zuordenbar. Ob sie in eine Auskunft gehören,
  ist **(R)**. Technisch lassen sie sich mit `deletion-log.js` und der Konto-ID heraussuchen.
- **Technische Logs:** Der neue Alarm `restore_right_kept` enthält nur Art und Nummer des Eintrags, keine Konto-ID.
  `deletion_log_checked` enthält nur Zählerstände.
