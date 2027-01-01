# CIRUNO – Rollback-Konzept (Phase 22)

Stand 01.01.2027. Dieses Konzept gilt zusammen mit dem Löschprotokoll (Phase 19–22). Umgesetzt und getestet ist es in
`prototype/test/phase22-rollback.test.js`. Der Test lief gegen den Programmstand aus der geprüften Phase-21-Sicherung.

## 1. Das Problem

Bei CIRUNO gibt es zwei Arten von „Rollback“. Sie werden oft verwechselt:

| Art | Was zurückgeht | Gefahr ohne Schutz |
|---|---|---|
| **Software-Rollback** | das Programm (Docker-Image) geht auf eine ältere Version zurück, die Datenbank bleibt | Die alte Version kennt neuere Eintragsarten nicht und protokolliert neue Maßnahmen nicht. Eine spätere Wiederherstellung dreht diese Maßnahmen dann unbemerkt zurück. |
| **Daten-Rollback** | eine ältere Datenbanksicherung wird eingespielt | Gelöschte Konten, entfernte Inhalte, ausgesetzte Communities, stornierte Tickets, widerrufene Einladungen wären wieder da. |

Seit Phase 22 schützt das unabhängige Löschprotokoll gegen beides:
- Konten und eigene Inhalte (Phase 19);
- Moderationsentfernungen (Phase 21);
- **Zustände (Phase 22):**
  - Aussetzen und Wiederfreigeben von Communities, Veranstaltungen und Gruppenangeboten;
  - Absagen von Veranstaltungen;
  - Stornieren und Weitergeben von Tickets;
  - Sperren und Entsperren in Communities und Chats;
  - Prüfen und Zurücknehmen von Organisationen durch das Team.

## 2. Regeln

**R1 – Kein Software-Rollback unter die Untergrenze.** Migration `021_release_floor.sql` legt die Untergrenze in der
Datenbank fest (`release_floor.min_release = 'phase22'`):
- Ältere Programmstände kennen diese Migration nicht und **verweigern den Start**: „Die Datenbank enthält Migrationen,
  die dieser Programmstand nicht kennt: 021_release_floor.sql“.
- Das gilt auch, wenn im Protokoll noch kein einziger Phase-22-Eintrag steht.
- Die Tabelle ist durch Trigger gegen Ändern und Löschen geschützt.

**R2 – Ein alter Programmstand startet auch nicht gegen ein neueres Protokoll.** Fehlt die Untergrenze in der
Datenbank, etwa weil eine Sicherung von vor dem Update eingespielt wurde, lehnt der alte Stand das Protokoll als
„ungültiger Eintrag“ ab (fail closed). Das gilt für den Server und für sein Wiederherstellungswerkzeug.

**R3 – Der einzige zulässige Weg zurück ist der Daten-Rollback mit aktuellem Programm:**
1. `restore.sh <sicherung> <N>` mit dem **aktuellen** Image.
2. Damit läuft `deletion-log.js apply --after-restore`: Alle Protokolleinträge werden erneut angewandt, und alle
   Sitzungen, Codes und offenen Einladungen sowie Weitergabe-Links aus der Sicherung werden ungültig.
3. Erst danach wird der Zugang freigegeben.

**R4 – Fehler nach einem Update werden vorwärts behoben.** Das heißt: neues Image mit Korrektur. Dafür gibt es das
Update ohne Ausfall (`20_DEPLOYMENT_ANLEITUNG.md` Abschnitt 5). Muss eine fehlerhafte Migration zurückgenommen werden,
dann mit einer **neuen** Migration, nie durch Ändern einer alten. Die Prüfsummen verhindern das ohnehin.

**R5 – Vor jedem Update:**
- Sicherung (`backup.sh`);
- Migrationen zuerst auf einer Kopie der Datenbank ausführen;
- die Anbieterprüfung der Buckets muss weiterhin „BESTANDEN“ zeigen.

## 3. Was nach einem Daten-Rollback wieder gilt und was nicht

| Bereich | Nach dem Einspielen einer alten Sicherung (mit aktuellem Code) | Belegt durch |
|---|---|---|
| Gelöschte Konten | bleiben gelöscht | `phase19-*`, `phase22-rollback` |
| Eigene gelöschte Beiträge, Kommentare, Chatnachrichten | bleiben gelöscht | `phase19-*` |
| Moderationsentfernungen (Beitrag, Kommentar, Chat, Bild, Ablehnung) | bleiben entfernt, die ursprüngliche Frist läuft weiter | `phase21-*`, `phase22-rollback` |
| Ausgesetzte Communities | bleiben ausgesetzt. Ausgesetzt und wieder freigegeben ergibt „aktiv“ (Reihenfolge des Protokolls) | `phase22-state-restore` |
| Ausgesetzte Veranstaltungen und Gruppenangebote | bleiben ausgesetzt. Eine Wiederfreigabe, auch nach einem stattgegebenen Einspruch, bleibt bestehen | `phase22-state-restore` |
| Abgesagte Veranstaltungen | bleiben abgesagt, Anmeldungen storniert, Tickets ungültig | `phase22-state-restore` |
| Stornierte Tickets | bleiben storniert | `phase22-state-restore`, `phase22-rollback` |
| Weitergegebene Tickets | Der alte QR-Code lässt nicht mehr ein. Kennt die Sicherung die Empfängerin, gehört ihr das Ticket mit demselben neuen Code wie vor dem Rollback. Sonst wird das Ticket ungültig. | `phase22-state-restore` (mit echter Einlassprüfung) |
| Sperren in Communities und Chats | bleiben bestehen. Gesperrt und wieder entsperrt ergibt „frei“ | `phase22-state-restore` |
| Vom Team zurückgenommene Organisationen | bleiben unveröffentlicht | `phase22-state-restore` |
| Sitzungen, Anmeldecodes, Registrierungstoken | alle ungültig (alle müssen sich neu anmelden) | `phase19-*` |
| Pilot-, Mitarbeitenden-, Community- und Veranstaltungs-Einladungen, offene Weitergabe-Links | alle widerrufen (neue Einladung nötig) | `phase22-rollback`, **Fehler in Phase 22 gefunden und behoben**, siehe Bericht |

**Was verloren geht (bewusst, nicht im Protokoll):**
- Inhalte und Änderungen, die nach dem Sicherungszeitpunkt **entstanden** sind: neue Beiträge, Anmeldungen, Tickets,
  Bearbeitungen, Einstellungen. Das Protokoll schützt vor dem Zurückkommen von Gelöschtem, nicht vor Datenverlust.
  Dagegen hilft nur Point-in-Time-Recovery.
- ~~Einlass-Scans nach dem Sicherungszeitpunkt~~ – **seit Phase 23 im Protokoll** (`checkin`): Ein eingelassenes
  Ticket bleibt nach jeder Wiederherstellung eingelassen. Ebenso neu im Protokoll: Rechteentzug, Gründungsfreigabe und
  vom Team entfernte Angebote (`docs/phase23/ZUSTANDSUEBERSICHT.md`). Migration 023 ist die neue Rollback-Grenze.
- Stummschaltungen in Communities sind befristet und nicht protokolliert.
- Vom Team freigegebene, aber nicht protokollierte Entscheidungen wie Veröffentlichungen oder Verifizierungen der
  Gemeinde. Sie gehen auf den Stand der Sicherung zurück. Das ist kein Sicherheitsrisiko, weil dabei nichts Gelöschtes
  oder Gesperrtes wieder geöffnet wird. Nach einer Wiederherstellung müssen sie aber erneut erledigt werden.
- Bearbeitete Meldungen erscheinen wieder als offen. Das ist bekannt seit Phase 21: im Dashboard abschließen.

## 4. Probe (Phase 22, lokal, getrennte Umgebung)

Aufbau:
- Der Programmstand der Phase 21 stammt aus `/root/SENCON-Sicherungen/ciruno-phase21-final-20261230-2301.tar.gz`
  und liegt in einem eigenen Verzeichnis.
- Er läuft als eigener Prozess (`node server.js`) mit eigener Datenbank, eigenem Protokoll und eigenem Zeugen.

| Schritt | Erwartung | Ergebnis |
|---|---|---|
| Alter Stand auf seiner eigenen, leeren Datenbank | läuft (Gegenprobe: der Test misst wirklich den Start) | bestanden |
| Neuer Stand: Sicherung, danach Aussetzen, Stornieren, Entfernen, Konto löschen, Einladung offen | – | – |
| Alter Stand gegen die Phase-22-Datenbank | Start verweigert: `021_release_floor.sql` unbekannt | bestanden |
| Alter Stand gegen die Sicherung von vor dem Update, ohne 021, mit Phase-22-Protokoll | Start verweigert („kann nicht starten“) | bestanden |
| Altes Wiederherstellungswerkzeug gegen dieselbe Kombination | verweigert (Exit ≠ 0) | bestanden |
| Neues Werkzeug `apply --after-restore` auf die Sicherung, dann Start | Community ausgesetzt, Ticket storniert, Beitrag entfernt, Konto weg, Einladung widerrufen, Untergrenze gesetzt | bestanden, nach Behebung des Einladungsfehlers |

Ausführen (z. B. vor jeder Freigabe eines neuen Images):
```bash
CIRUNO_TEST_OLD_CODE=/pfad/zum/vorigen/prototype npm run -s test:rollback
```
Ohne `CIRUNO_TEST_OLD_CODE` wird der Test **übersprungen**; er steht deshalb nicht in `npm test`.

**Nicht getestet:** Rollback auf dem Zielsystem mit echten S3-Buckets und Docker-Images verschiedener Versionen.
Das gehört zur Abnahme auf Staging (Infrastruktur-Checkliste).
