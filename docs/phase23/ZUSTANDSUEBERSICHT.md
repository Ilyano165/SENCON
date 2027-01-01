# CIRUNO: Sicherheitsrelevante Zustandsänderungen und Wiederherstellung (Phase 23)

Stand: 2027-01-01, Code ab Commit `1971b97`. Die Tabelle beantwortet für jede sicherheitsrelevante Zustandsänderung
vier Fragen:

- Steht sie im unabhängigen Löschprotokoll?
- Was geschieht, wenn eine **ältere** Datenbanksicherung eingespielt wird?
- Wird das Ergebnis nach dem Abgleich nachgeprüft?
- Welcher Test deckt den Fall ab?

**Grundregel (seit Phase 19, in Phase 23 erweitert):**
- Jede aufgeführte Änderung wird **zuerst** ins Protokoll geschrieben und erst danach in der Datenbank ausgeführt.
- Ist das Protokoll nicht erreichbar, lehnt CIRUNO die Änderung mit 503 ab. Das gilt auch für den Einlass: Ohne
  Protokoll wird niemand eingelassen.
- Nach einer Wiederherstellung (`restore.sh` oder `deletion-log.js apply --after-restore`) und bei jedem Start werden
  alle noch nicht angewandten Einträge erneut angewandt.
- Danach prüft `stateViolations`, ob jeder protokollierte einschränkende Zustand in der Datenbank wirklich gilt. Gilt
  einer nicht, startet die Instanz nicht, `status` endet mit Exit-Code 2 und `restore.sh` gibt den Zugang nicht frei.

## 1. Übersicht

In der Spalte **Nachprüfung** bedeutet „ja“: `stateViolations` prüft, dass der Zustand nach dem Abgleich gilt. „nein“
ist jeweils begründet.

| Zustandsänderung | Protokollart (Verweis) | Nach alter Sicherung | Nachprüfung | Personenbezug im Eintrag | Test |
|---|---|---|---|---|---|
| Konto gelöscht (selbst oder Team) | `account` | Konto mit Inhalten und Uploads erneut gelöscht, Tickets beendet | ja (Selbstprüfung: kein Rest des Kontos) | pseudonyme Konto-ID | phase19-deletion-log, phase20-loeschschutz |
| Eigener Beitrag / Kommentar / eigene Chatnachricht gelöscht | `post`, `comment`, `chat` | wieder gelöscht | ja | Konto-ID der Verfasserin | phase19-deletion-log (Eigene Inhalte …) |
| Beitrag, Ankündigung, Kommentar, Bild, Chatnachricht von Moderation entfernt bzw. abgelehnt | `modpost`, `moddecline`, `modcomment`, `modimage`, `modchat` | wieder entfernt | ja | keiner (nur Inhalts-ID) | phase21-moderation-restore |
| Angebot vom Team entfernt | `modoffer` (**neu in Phase 23**) | wieder entfernt, nicht öffentlich | ja (entfernt bleibt entfernt) | keiner | phase23-rights-restore |
| Community ausgesetzt / wieder freigegeben | `suspcommunity` / `reincommunity` | letzter Stand gilt | ja | keiner | phase22-state-restore |
| Veranstaltung ausgesetzt / freigegeben / abgesagt | `suspevent` / `reinevent` / `eventcancel` | letzter Stand gilt | ja | keiner | phase22-state-restore |
| Gemeinde pausiert / fortgesetzt | `tenantpause` / `tenantresume` | letzter Stand gilt | ja | keiner | phase22-state-restore |
| Organisationsprüfung zurückgenommen / erteilt | `orgunverify` / `orgverify` | letzter Stand gilt | ja | keiner | phase22-state-restore |
| Sperre in Community / Chat verhängt bzw. aufgehoben | `commban` / `communban`, `chatban` / `chatunban` | letzter Stand gilt | ja | Konto-ID der gesperrten Person | phase22-state-restore |
| Ticket storniert | `ticketcancel` | wieder storniert, Platz frei, alter QR-Code ungültig | ja | keiner | phase22-state-restore |
| Ticket weitergegeben | `tickettransfer` | neue Inhaberin bleibt, alter Code ungültig | ja | Konto-ID der neuen Inhaberin | phase22-state-restore |
| **Einlass erfolgreich** | `checkin` (**neu in Phase 23**) | Ticket wieder „eingelassen“, lässt nie wieder ein | ja | keiner (Ticket-ID, Zeit; keine scannende Person) | phase23-checkin-restore |
| **Rechte entzogen**: Mitarbeit in Organisation oder Gemeinde beendet bzw. herabgestuft, Community-Rolle herabgestuft, Person entfernt, Verwaltung abgegeben, Einlassrolle entzogen | `orgrole`, `tenantrole`, `commrole`, `staffrole` (**neu**, Verweis `Objekt.neueRolle` bzw. `.none`) | nur **abwärts** erneut angewandt; je Objekt und Person zählt der letzte Eintrag | nein, Begründung in Abschnitt 2 | Konto-ID der betroffenen Person | phase23-rights-restore |
| **Gründungsfreigabe für Communities** erteilt / widerrufen | `commallow` / `commdisallow` (**neu**) | letzter Stand gilt | ja (widerrufen bleibt widerrufen) | keiner | phase23-rights-restore |
| Pilot-Einladungen, Einladungen zur Mitarbeit (Organisation, Gemeinde, Veranstaltung), Community-Einladungen, offene Ticket-Weitergaben, Sitzungen, Anmeldecodes, Registrierungs-Token | nicht einzeln protokolliert | **alle** nach jeder Wiederherstellung widerrufen bzw. gelöscht (`afterRestore`, Migration 022); alle müssen sich neu anmelden | Zähler im Ergebnis von `apply --after-restore` | – | phase19-deletion-log (Löschregeln …), phase20-loeschschutz, phase22-state-restore |
| Community-Gründung durch Personen | keine Protokollierung nötig | Regel steckt im Code und in der Datenbank (RLS-Richtlinie aus Migration 023), keine Zustandsdaten | – | – | phase23-community-creation |

## 2. Bewusste Grenzen

1. **Rechteentzug wirkt nur abwärts, ohne Nachprüfung.**
   - Protokolliert wird nur der **Entzug**: entfernen, herabstufen, Verwaltung abgeben.
   - Neue oder höhere Rechte stehen nicht im Protokoll: Einladungen, Beförderungen, Übertragungen an eine andere Person.
     Das ist Datensparsamkeit, und eine fehlende Beförderung öffnet nichts.
   - Folge: Wird eine Sicherung eingespielt, die **älter als der Entzug** ist, gilt der Entzug wieder. Eine spätere,
     nicht protokollierte Wiedereinladung oder Beförderung geht dabei verloren. Sie muss erneut erteilt werden; das
     System schlägt zur sicheren Seite aus.
   - Eine Nachprüfung „Rolle ≤ protokollierte Rolle“ würde nach jeder späteren legitimen Beförderung fälschlich sperren.
     Deshalb gibt es keine.
2. **Die letzte Inhaberrolle bleibt.**
   - Würde der Abgleich die einzige Inhaberin oder den einzigen Inhaber einer Organisation oder Gemeinde herabstufen,
     unterbleibt das, und im Fehlerprotokoll erscheint `restore_right_kept`.
   - Das kann nur passieren, wenn eine Übertragung nach dem Sicherungszeitpunkt verloren ging.
   - In Communities bleibt die Eigentümerrolle immer. Eine Übertragung ist dort die einzige Art, sie abzugeben.
   - Nach jeder Wiederherstellung: Alarm `restore_right_kept` prüfen (Pilot-Checkliste).
3. **Nicht protokolliert, nach einer Wiederherstellung auf dem Stand der Sicherung:**
   - Stummschaltungen in Communities (`muted_until`; vorübergehend, Moderation prüft nach);
   - einfache Mitglieder, die eine Community verlassen haben (keine Rechte, Datensparsamkeit);
   - Bearbeitungen, Einstellungen, neue Inhalte;
   - Entscheidungen über Einsprüche, soweit sie nicht eine der oben genannten Arten auslösen;
   - Meldungen und Moderationsnotizen (die Maßnahmen selbst stehen im Protokoll).
4. **Fenster zwischen Protokolleintrag und Commit.**
   - Der Eintrag steht im Protokoll, aber die Transaktion scheitert danach, etwa an einem Verbindungsabbruch oder einem
     Deadlock mit einer gleichzeitigen Kontolöschung.
   - Der nächste Abgleich wendet den Eintrag an: Das Ticket gilt dann als eingelassen, das Recht als entzogen.
   - Das ist gewollt (sicherer Ausfall), kann aber im Einzelfall einer Einlasskraft mit einer Fehlermeldung
     widersprechen. Im Einlassverlauf steht dann ein Eintrag ohne scannende Person.

## 3. Ablauf einer Wiederherstellung (deploy/staging/restore.sh)

Jeder Fehler löst die ERR-Falle aus (`set -Eeuo pipefail`). Der Zugang bleibt dann gesperrt, und die alte Datenbank
bleibt als Rückfallebene erhalten.

1. Reverse Proxy und alle App-Instanzen stoppen, damit niemand zugreift.
2. Prüfsumme der Sicherungsdatei prüfen; `deletion-log.js verify --min <N>` mit Kette, Signaturen, Zeugen-Kontrollpunkt
   und Mindestzahl.
3. Alte Datenbank umbenennen und den Zugriff der App-Rolle entziehen; neue Datenbank anlegen, `pg_restore`.
4. Migrationen. Ältere Software verweigert eine neuere Datenbank; die Grenze setzt `checkMigrationOrder`.
5. `deletion-log.js apply --after-restore`: alle Einträge erneut anwenden, Sitzungen, Codes und Einladungen widerrufen.
   **Seit Phase 23** folgt die Nachprüfung aller Zustände; ein Verstoß bricht ab.
6. `deletion-log.js status`: prüft Protokoll, Zeugen und angewandte Einträge und jetzt auch Verstöße gegen
   protokollierte Zustände. Nicht „ok“ bedeutet Exit ≠ 0.
7. App-Instanzen starten (`--wait` bis gesund), erst danach den Reverse Proxy, also den Zugang.

Jede App-Instanz prüft beim Start erneut vollständig. Im Betrieb prüft sie alle `CIRUNO_DELETION_LOG_CHECK_SECONDS`
nur die neuen Einträge und spätestens nach `CIRUNO_DELETION_LOG_FULL_CHECK_HOURS` (Standard 24 h) wieder alles.
Schlägt eine Prüfung fehl, antwortet die Instanz mit 503 und meldet `/api/health` 503, bis eine Prüfung wieder gelingt.
