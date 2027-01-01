# CIRUNO – Phase 21: Reale Infrastruktur und geschlossener Pilot – Bericht

Stand 30.12.2026. Alle Änderungen sind lokal: kein Commit, kein Push, kein Deployment. Der letzte Commit bleibt `3a127e7`.

**Kurzfassung.** Echte Infrastruktur gab es in Phase 21 nicht: Gebucht wurde nichts, und Zugangsdaten wurden weder
erzeugt noch erfunden. Was nur mit echter Infrastruktur prüfbar ist, ist deshalb vorbereitet, aber **nicht getestet**.
Umgesetzt und lokal getestet:

1. **Moderationsentfernungen** (Beitrag, abgelehnter Beitrag, Kommentar, Chatnachricht, Bild-Maßnahme) stehen jetzt
   im Löschprotokoll. Sie bleiben auch nach dem Einspielen einer alten Sicherung entfernt. Das war Restrisiko R1 aus
   Phase 20.
2. **Drei Fehler behoben**:
   - Das stündliche Aufräumen brach bei abgelehnten Beiträgen ab, und der Server startete dann nicht mehr.
   - Ein verschwundenes Protokoll-Verzeichnis wurde still leer neu angelegt.
   - Die Basis-Browser-Suite lieferte im Gesamtlauf keine Ergebniszeile.
3. Ein **Prüfskript für echte S3-Anbieter**, das sofort einsetzbar ist, sobald ein Test-Bucket existiert.
4. Der **Ablauf des geschlossenen Piloten**: `docs/phase21/PILOT_ABLAUF.md`.

---

## 1. Bestandsaufnahme

- Ausgangssicherung: `/root/SENCON-Sicherungen/ciruno-vor-phase21-20261230-2217.tar.gz` (+ `.sha256`, geprüft).
- Git: 81 Einträge im Arbeitsstand, 45 versionierte Dateien geändert. Der Stand der Phasen 5 bis 20 ist weiterhin
  **nicht** versioniert.
- Offene Entscheidungen aus den Phasen 19 und 20: D1–D7 (Abschnitt 8).
  - D3 („Moderationsentfernungen ins Löschprotokoll?“) ist mit dieser Phase umgesetzt. Grundlage ist Ihr Auftrag:
    „Sicherstellen, dass gelöschte personenbezogene Inhalte nicht durch alte Sicherungen zurückkommen.“
  - Die 90- bzw. 30-Tage-Frist ist **unverändert**. Damit gilt der Vorbehalt aus Phase 20 („erst nach Klärung der
    Frist“) nicht mehr: Die Umsetzung schreibt nur den bestehenden Zustand fest.
- Nicht erneut umgesetzt: Zeuge, Sperrbetrieb, `restore.sh`, Schlüsselrotation (Phase 20).

## 2. Infrastruktur (Recherche, nichts gebucht)

Der Hosting-Vergleich (Scaleway, STACKIT, Hetzner, OVHcloud), Domain, TLS, E-Mail mit SPF/DKIM/DMARC und Monitoring
stehen in Phase 18: `18_PHASE18_BERICHT.md`, `19_INFRASTRUKTUR_ARCHITEKTUR.md`, `20_DEPLOYMENT_ANLEITUNG.md`. Diese
Unterlagen gelten weiter.

Neu ist der Vergleich der **S3-Eigenschaften**, die das Löschprotokoll zwingend braucht.

*Hinweis zur Quellenlage:* Die Dokumentationsseiten der Anbieter waren aus dieser Umgebung nicht direkt abrufbar,
weil der Netzwerk-Proxy sie sperrt. Die Angaben stammen aus den Suchergebnis-Auszügen der **offiziellen**
Dokumentationsseiten (verlinkt). Vor einer Entscheidung bitte die Seiten selbst prüfen; maßgeblich ist am Ende ohnehin
der Lauf des Prüfskripts (Abschnitt 3).

| Anbieter | Objektsperre COMPLIANCE | Standard-Sperrfrist am Bucket | Bedingtes Schreiben (`If-None-Match: *`) | Besonderheiten |
|---|---|---|---|---|
| **Scaleway** | ja; im Modus COMPLIANCE kann niemand überschreiben, löschen oder die Frist verkürzen ([Object Lock](https://www.scaleway.com/en/docs/object-storage/data-protection/object-lock/), [Anleitung](https://www.scaleway.com/en/docs/object-storage/how-to/use-object-lock/)) | ja, derzeit nur per API/CLI | ja, dokumentiert ([Conditional writes](https://www.scaleway.com/en/docs/object-storage/api-cli/using-conditional-writes/)); per Bucket-Richtlinie erzwingbar | Versionierung Pflicht. Objektsperre auch an bestehendem Bucket möglich, aber nicht wieder abschaltbar. **Die Sperre endet, wenn das Scaleway-Konto gelöscht wird** → Kontoschutz (2FA, zwei Verantwortliche) ist Teil der Sicherheit |
| **STACKIT** | ja, setzt den **Compliance Lock auf Projektebene** voraus ([Object Lock](https://docs.stackit.cloud/products/storage/object-storage/basics/object-lock/), [Compliance Lock](https://docs.stackit.cloud/products/storage/object-storage/how-tos/object-lock-compliance-lock/)) | ja, **höchstens 365 Tage** ([Default Retention](https://docs.stackit.cloud/products/storage/object-storage/how-tos/object-lock-default-retention/), [FAQ](https://docs.stackit.cloud/products/storage/object-storage/faq/)) | **keine offizielle Angabe gefunden**. Ein Erfahrungsbericht (Dez. 2026, nicht offiziell, nicht überprüft) meldet, dass STACKIT den Header ignoriert ([itnext.io](https://itnext.io/use-lockfile-true-on-stackit-object-storage-gives-you-a-lock-file-not-a-lock-24a9506bfd17)) | Wenn das zutrifft, **lehnt CIRUNO den Bucket beim Start ab** (Schutzprüfung). Dann ist STACKIT für das Protokoll ungeeignet |
| **Hetzner** | ja, Modi GOVERNANCE und COMPLIANCE, Standard-Sperrfrist am Bucket ([Object Lock: Retention](https://docs.hetzner.com/de/storage/object-storage/howto-protect-objects/protect-object-lock-retention)) | ja | keine Angabe gefunden | nur durch Prüfskript klärbar |
| **OVHcloud** | ja; COMPLIANCE: niemand, auch keine Administratoren, kann vor Fristende ändern oder löschen ([Object Lock](https://docs.ovhcloud.com/en/guides/storage-and-backup/object-storage/s3-managing-object-lock)) | ja | ja; Konflikt → 412 ([Conditional writes](https://docs.ovhcloud.com/en/guides/storage-and-backup/object-storage/s3-conditional-writes)) | Achtung: Ist die aktuelle Version ein Löschmarker, gelingt `If-None-Match: *` laut OVHcloud. CIRUNO liest bewusst die **älteste** Version und erkennt einen Löschmarker als Lücke |

**Empfehlung (unverändert zu D1, präzisiert):** Protokoll bei **Scaleway**. Zeuge entweder in einem **zweiten
Scaleway-Konto** oder bei **OVHcloud**: Beide dokumentieren COMPLIANCE und bedingtes Schreiben. STACKIT nur, wenn das
Prüfskript bedingtes Schreiben bestätigt; wegen der 365-Tage-Grenze müssen Sicherungsfristen und
`CIRUNO_DELETION_LOG_MIN_LOCK_DAYS` darunter liegen.

**Nach Ablauf der Sperrfrist** wäre ein alter Eintrag löschbar. Folge: Das Protokoll gilt dann als unvollständig, und
CIRUNO sperrt sich (fail closed). Es gibt keinen stillen Datenverlust, wohl aber einen Ausfall. Wer die Frist wählt,
wählt also auch, ab wann so eine Sabotage möglich wird. Eine Lebenszyklus-Regel, die alte Einträge löscht, darf
deshalb **nicht** eingerichtet werden.

## 3. S3-Sicherheit beim echten Anbieter

**Mit echtem Anbieter: nicht getestet.** Es gibt keinen autorisierten Test-Bucket.

Vorbereitet ist `prototype/scripts/s3-provider-check.js`:
```
node --env-file=.env scripts/s3-provider-check.js --ziel protokoll --mindest-tage <N> --schreibt-pruefobjekte [--json]
node --env-file=.env scripts/s3-provider-check.js --ziel zeuge     --mindest-tage <N> --schreibt-pruefobjekte [--json]
```
Das Skript prüft mit den Zugangsdaten aus dem Betrieb:
- Erreichbarkeit, Versionierung, Objektsperre COMPLIANCE und Standard-Frist ≥ N Tage;
- bedingtes Schreiben (zweimal schreiben, das zweite Mal muss abgelehnt werden);
- **echtes Überschreiben**: Das Original bleibt als Version lesbar;
- **echtes Löschen**: Das Löschen der Originalversion wird verweigert; ein Löschen ohne Version setzt nur einen
  Löschmarker;
- Abfrage und Verkürzung der Sperre (nur Hinweis);
- Ende-zu-Ende mit der echten Protokoll-Logik: Anlegen, Anhängen, gefälschter und „gelöschter“ Eintrag → das Original
  wird verwendet;
- **Ausfall**: Ein nicht erreichbarer Endpunkt führt zu einem klaren Fehler.

Es schreibt nur unter einem eigenen Präfix (`…/provider-check-<zeit>/`). Diese Prüfobjekte bleiben bis zum Fristende
liegen; deshalb ist die ausdrückliche Bestätigung `--schreibt-pruefobjekte` Pflicht. Exit-Code 0 nur, wenn alle
Pflichtprüfungen bestanden sind.

**Lokal gelaufen** (gegen den S3-Testserver moto):
- Protokoll- und Zeugen-Bucket: alle Pflichtprüfungen **bestanden**.
- Bucket ohne Sperre: **7 Pflichtprüfungen nicht bestanden**, so wie es sein muss.
- Die zwei Hinweisprüfungen (Sperre je Objekt abfragen bzw. verkürzen) bildet moto nicht nach. Ihr Ergebnis ist dort
  ohne Aussage; erst beim echten Anbieter aussagekräftig.
- Verhalten bei Anbieterausfall in der laufenden Anwendung: seit Phase 20 getestet (Sperrbetrieb 503), siehe Abschnitt 5.

## 4. Löschkonzept und Wiederherstellung

### 4.1 Moderationsentfernungen (neu)

Vor jeder Moderationsentfernung schreibt CIRUNO einen Eintrag ins Löschprotokoll:
- `modpost`: Beitrag entfernt;
- `moddecline`: Beitrag nicht freigegeben;
- `modcomment`: Kommentar entfernt;
- `modchat`: Chatnachricht entfernt;
- `modimage`: Bild entfernt durch Team-Maßnahme aus einer Meldung.

| Eigenschaft | Umsetzung |
|---|---|
| Inhalt des Eintrags | Art, Inhalts-ID, Rolle der handelnden Person, Zeitpunkt. **Keine** Konto-ID, **keine** Begründung (sie kann Personenbezug haben) |
| Reihenfolge | erst Protokoll, dann Entfernung (in derselben Transaktion). Ist das Protokoll nicht erreichbar: 503 „Das Entfernen ist gerade nicht möglich … Der Inhalt bleibt unverändert“, also nie eine Entfernung ohne Eintrag |
| Nach Einspielen einer alten Sicherung | Beim Start bzw. bei `deletion-log.js apply --after-restore` wird der Zustand wiederhergestellt: entfernt bzw. abgelehnt, mit der **ursprünglichen** Frist ab dem Entfernungszeitpunkt. Ist die Frist schon abgelaufen, wird der Inhalt sofort geleert. Bilder werden gelöscht. An der Stelle der Begründung steht ein neutraler Hinweis („Begründung nach einer Wiederherstellung nicht mehr verfügbar“) |
| Nur „vorwärts“ | Der Abgleich ändert nur Inhalte, die noch veröffentlicht oder wartend sind; bereits gelöschte oder entfernte bleiben unberührt (idempotent) |

### 4.2 Meldungen und Einsprüche (untersucht)

- **Meldungen**: Eine Meldung, die nach dem Sicherungszeitpunkt bearbeitet wurde, ist nach der Wiederherstellung
  wieder offen. Ihr Ziel ist aber durch das Protokoll wieder entfernt. Die Moderation schließt sie im Dashboard ab
  (Checklistenpunkt). Kein Datenleck, nur Mehrarbeit.
- **Einsprüche** gibt es heute nur gegen **ausgesetzte Communities und Veranstaltungen**, nicht gegen entfernte
  Beiträge, Kommentare oder Nachrichten. Eine Wiederherstellung von Inhalten durch die Moderation gibt es ebenfalls
  nicht. Ein Gegeneintrag („wieder freigegeben“) ist deshalb heute nicht nötig. Kommt diese Funktion später, braucht sie
  einen eigenen Protokolleintrag (Entscheidung D9).
- **Aussetzungen** von Communities und Veranstaltungen stehen weiterhin **nicht** im Protokoll; das war in Phase 20
  bewusst so entschieden, weil sie umkehrbar sind. Folge: Eine alte Sicherung kann eine nach dem Sicherungszeitpunkt
  ausgesetzte Community wieder aktiv machen. Das ist keine Löschung personenbezogener Daten, aber ein Schutzthema →
  Restrisiko R11, Entscheidung D8.

### 4.3 Gelöschte personenbezogene Inhalte nach alten Sicherungen

| Löschart | Nach Einspielen einer alten Sicherung |
|---|---|
| Kontolöschung | **LP**: erneut gelöscht, Sitzungen und Zugänge aller ungültig (seit P19) |
| eigener Beitrag, Kommentar, Chatnachricht | **LP** (seit P19) |
| Moderationsentfernung inkl. Ablehnung und Bild-Maßnahme | **LP** (neu P21) |
| Bilder | mit dem Inhalt (Datenbankmodus) |
| Aussetzung Community/Veranstaltung | **nicht** im LP (R11) |
| Bearbeitungen, Einstellungen | **nicht** im LP; Stand der Sicherung (R2) |

**Fehlerhafte Wiederherstellung → Zugang bleibt zu:** seit Phase 20 getestet (Abbruch bei unvollständigem, fremdem
oder beschädigtem Protokoll, Sperrbetrieb). Neu in Phase 21: ein **verschwundenes** oder durch ein **leeres
ersetztes** Protokoll-Verzeichnis im laufenden Betrieb. Bisher wurde das Verzeichnis still neu angelegt, und Löschungen
landeten in einem neuen, leeren Protokoll. Jetzt wird die Löschung abgelehnt (503), das Konto bleibt unverändert, und
nichts wird ins falsche Protokoll geschrieben.

**Wiederherstellung mit echter externer Infrastruktur: nicht getestet** (keine Infrastruktur). Lokal getestet:
Start-Weg und `restore.sh`-Weg (`apply --after-restore`), jeweils mit einer alten `pg_dump`-Sicherung.

**Rollback-Hinweis:** Versionen vor Phase 21 kennen die neuen Eintragsarten nicht. Sobald eine Moderationsentfernung
protokolliert ist, starten sie nicht mehr. Das ist gewollt; Fehler nach dem Update deshalb vorwärts beheben
(Deployment-Anleitung, Checkliste).

## 5. Regression und Testergebnisse (endgültiger Code-Stand)

**Ursache der fehlenden Ergebniszeile (Phase 20):** Das Hilfsskript der Regression rief für die Basis-Suite
`npm run test:e2e:e2e` auf. Dieses Skript gibt es nicht; npm meldet nur „Missing script“, eine Ergebniszeile entsteht
nicht. Die Suite selbst war nie fehlerhaft.

**Behebung:** neuer Befehl `npm run test:e2e:all` (`test/e2e-all.mjs`). Er startet alle 14 Suiten über ihre echten
Dateinamen. Eine Suite **ohne Ergebniszeile** oder mit Exit-Code ≠ 0 zählt als **fehlgeschlagen**, nie als
übersprungen.

Code-Stand der Läufe: Prüfwert `c3cd91e637ae8a50` vor und nach dem Lauf (der Code hat sich nicht verändert).
- Die Sabotageprüfungen liefen auf einem Stand, der sich nur im neuen Skripteintrag `test:e2e:all` in `package.json`
  unterscheidet; der Server-Code ist identisch.
- Das Prüfskript lief vor der Zusammenlegung von `noteContent()` in `deletions.js`. Diese Änderung berührt das Skript
  nicht.

| Suite | Ergebnis | Übersprungen |
|---|---|---|
| `npm test` (API, RLS, Migrationen, Backup, Datenbankausfall, Echtzeit, Löschprotokoll P19–P21; mit S3-Testserver) | **229 / 229** bestanden | **0** (die S3-Tests liefen, weil der Testserver lief) |
| `test:load` (Last) | 1 / 1 | 0 |
| `test:scale` (Skalierung, Mehrinstanz) | 2 / 2 | 0 |
| Browser **einzeln**, 14 Suiten | e2e 28/28 · review 26/26 · communities 10/10 · events 14/14 · municipalities 13/13 · organizations 14/14 · offers 13/13 · social 13/13 · tickets 19/19 · chat 18/18 · phase14 6/6 · phase15 12/12 · phase16 10/10 · phase17 12/12 | 0 |
| Browser **gemeinsam** (`test:e2e:all`) | **14 / 14 Suiten, 208 / 208 Prüfungen** | 0 |
| Phase-21-Tests (Teil von `npm test`) | 7 / 7 | 0 |

**Ehrlich zu den Grenzen:**
- Browser bedeutet hier Chromium (Desktop und Smartphone-Emulation), kein Safari und kein echtes Gerät.
- „Mehrinstanz“ heißt zwei Serverprozesse auf einer Maschine, nicht zwei Server.
- Der erste Regressionslauf dieser Phase zeigte einen roten Test (Wächter für Systemzugriffe, siehe Abschnitt 6). Er
  ist behoben; die Tabelle zeigt den zweiten, vollständigen Lauf.

### 5.1 Sabotageprüfungen (auf einer Kopie; Original danach bytegleich)

| # | Absichtlicher Fehler | Erkannt durch |
|---|---|---|
| 1 | Beitrag entfernen ohne Protokolleintrag | 3 Tests rot |
| 2 | Abgleich für Chat-Entfernungen wirkungslos | 2 Tests rot |
| 3 | Migration 020 fehlt (Aufräumen bricht ab) | 2 Tests rot |
| 4 | Anhängen ohne Prüfung des bekannten Protokollendes | 1 Test rot (Test 6, nach dem ersten Sabotagelauf **ergänzt**: Dieser Fehler blieb zunächst unerkannt) |
| 5 | Verzeichnis wird bei jedem Zugriff neu angelegt | 1 Test rot |

## 6. Gefundene und behobene Fehler

1. **Aufräumen abgelehnter Beiträge** (vorhandener Fehler seit der Social-Phase):
   - Ursache: Die Prüfregel `community_posts_check` verlangte für den Status `declined` einen nicht leeren Text. Das
     stündliche Aufräumen leert abgelehnte Beiträge aber nach 30 Tagen.
   - Folge: Das **gesamte** Aufräumen brach ab; auch entfernte Beiträge und Kommentare blieben über ihre Frist hinaus
     stehen. Außerdem **startete der Server nicht**, sobald ein solcher Beitrag fällig war.
   - Behebung: Migration 020 erlaubt den leeren Text auch für `declined`. Getestet mit Test 4; die Sabotage-Gegenprobe
     bestätigt das.
2. **Protokoll-Verzeichnis still neu angelegt** (seit Phase 19):
   - Ursache: Das Verzeichnis wurde bei **jedem** Zugriff angelegt.
   - Folge: Fehlte der Datenträger, schrieb CIRUNO Löschungen in ein neues, leeres Verzeichnis und meldete einen Erfolg.
   - Behebung: Das Verzeichnis wird nur beim ersten Zugriff angelegt, und vor jedem Anhängen wird geprüft, ob das
     bekannte Protokollende noch da und unverändert ist.
3. **Fehlende Ergebniszeile der Basis-Browser-Suite** (Abschnitt 5).
4. *Während der Entwicklung selbst verursacht und behoben:*
   - Eine Wettlaufsituation beim gleichzeitigen Anhängen (gemeinsamer Zustand `tail`), erkannt vom bestehenden
     Parallelitätstest.
   - Eine zusätzliche Systemzugriffsstelle (`asSystem`), erkannt vom Wächtertest. Statt den Zähler im Test
     anzuheben, ist sie in eine gemeinsame Hilfsfunktion zusammengelegt.

### Geänderte und neue Dateien in Phase 21

- **Server:**
  - `server/deletion-log.js`: neue Eintragsarten, Prüfung des Protokollendes, Verzeichnis nur einmal anlegen,
    Rohzugriff für das Prüfskript;
  - `server/modules/deletions.js`: `moderated()`, gemeinsame Hilfsfunktion `noteContent()`, eigene 503-Meldung;
  - `server/modules/social.js`, `server/modules/chat.js`: Protokolleinträge und Abgleich-Handler.
- **Neu:** `server/migrations/020_declined_posts_purgeable.sql`, `scripts/s3-provider-check.js`,
  `test/phase21-moderation-restore.test.js` (7 Tests), `test/e2e-all.mjs`.
- `package.json`: Phase-21-Test in `npm test`, `test:e2e:all`.
- **Doku:** `docs/phase21/PHASE21_BERICHT.md`, `docs/phase21/PILOT_ABLAUF.md` (neu); `06_PILOT_CHECKLISTE.md`,
  `20_DEPLOYMENT_ANLEITUNG.md`, `21_DATENSPEICHERUNG_UND_DATENSCHUTZ.md` (aktualisiert).

## 7. Geschlossener Pilot

Konkreter Ablauf in `docs/phase21/PILOT_ABLAUF.md`:
- Rahmen und Vorbereitung;
- Einladung (einmalig, Ablauf, Widerruf; Versand erst nach Ihrer Freigabe);
- Support- und Fehlerberichtswege;
- Moderationsverantwortung;
- Einwilligung (rechtlich prüfen lassen);
- Testveranstaltung mit kostenlosen Tickets und Einlass mit echten iPhones;
- **Notabschaltung**: App-Container stoppen bzw. Aussetzen im Dashboard;
- Datenexport und Kontolöschung;
- Abschluss.

Öffentliche Registrierung, Zahlungen und Direktnachrichten bleiben aus.

## 8. Einordnung

### Lokal erfolgreich getestet
- Moderationsentfernungen im Löschprotokoll, über den Start-Weg und den `restore.sh`-Weg, inklusive abgelaufener Fristen;
- Protokoll nicht erreichbar, verschwunden oder ersetzt → keine Entfernung bzw. Löschung, 503;
- Aufräumen abgelehnter Beiträge (Migration 020) und Server-Start;
- Prüfskript gegen moto: geschützte Buckets bestehen, ein ungeschützter Bucket fällt durch;
- vollständige Regression (Abschnitt 5) und 5 Sabotageprüfungen.

### Mit echter Infrastruktur erfolgreich getestet
- **Nichts.** Es gab keine echte Infrastruktur.

### Noch nicht getestet
- S3 beim echten Anbieter: Prüfskript, Ausfall, getrennte Konten;
- Wiederherstellung auf dem Zielsystem;
- TLS und Domain, E-Mail-Versand und DNS, Alarmierung;
- Notabschaltung auf dem Zielsystem;
- echte iPhones;
- Docker-Probe mit dem Phase-21-Stand: In Phase 21 nicht wiederholt. Das Image enthält Migration 020 über den
  Server-Ordner, aber das ist nicht durch einen Lauf belegt.

### Rechtlich ungeklärt
- Rechtsgrundlage und Aufbewahrung des Löschprotokolls. Das gilt jetzt auch für Moderationseinträge; diese sind ohne
  Konto-ID, enthalten aber eine Inhalts-ID.
- 90- und 30-Tage-Frist für entfernte bzw. abgelehnte Inhalte.
- Fristen für Sicherungen, Logs, Einladungen und Tickets.
- Ob Texte gelöschter Konten anonymisiert stehen bleiben dürfen (Art. 17).
- Einwilligungstext für den Pilot.
- Meldepflichten bei Vorfällen (Art. 33/34).
- AV-Verträge mit Hoster, S3-Anbieter und Mailanbieter.

### Von Ihnen zu entscheiden

| # | Entscheidung | Empfehlung |
|---|---|---|
| D1 | Speicher für Protokoll und Zeugen | Scaleway (Protokoll) + zweites Scaleway-Konto oder OVHcloud (Zeuge); vorher Prüfskript bestehen |
| D2 | Mindest-Sperrfrist | ≥ längste Sicherungsaufbewahrung + Puffer; bei STACKIT max. 365 Tage |
| D3 | ~~Moderationsentfernungen ins Protokoll~~ | **umgesetzt** (Phase 21), bitte bestätigen |
| D4 | Prüfintervall | 300 s |
| D5 | Löschfrist Rückfallebenen | ≤ 7 Tage |
| D6 | Schlüsselverwahrung (`CIRUNO_DELETION_LOG_KEY`, `SENCON_SECRET`) und S3-Kontoschutz | zwei benannte Personen; 2FA auf den S3-Konten. Bei Scaleway beendet eine Kontolöschung die Sperre |
| D7 | Aufbewahrungsfristen | rechtlich klären |
| D8 | *(neu)* Aussetzungen von Communities und Veranstaltungen ins Protokoll (mit Gegeneintrag bei Aufhebung)? | ja, vor dem Pilot. Sonst kann eine alte Sicherung eine wegen Missbrauchs ausgesetzte Community wieder öffnen |
| D9 | *(neu)* Einspruch gegen entfernte Beiträge, Kommentare und Nachrichten? | für den Pilot nicht nötig (Support-Weg); falls später, mit Gegeneintrag im Protokoll |
| D10 | *(neu)* Pilotdaten am Ende: Konten löschen oder behalten? | Abfrage; ohne Antwort Löschung nach 30 Tagen (rechtlich prüfen) |

## 9. Verbleibende Risiken

| # | Risiko | Schwere |
|---|---|---|
| R1 | ~~Moderationsentfernungen nicht im Protokoll~~ → **behoben** | – |
| R2 | Bearbeitungen und Einstellungen nach dem Sicherungszeitpunkt gehen bei einer Wiederherstellung verloren | mittel |
| R3 | Staging: Protokoll und Zeuge ohne Objektsperre auf einem Server | gering |
| R4 | S3-Verhalten nur gegen moto geprüft. STACKIT: bedingtes Schreiben fraglich | mittel bis zum Lauf des Prüfskripts |
| R11 | *(neu)* Aussetzungen nicht im Protokoll (D8) | mittel |
| R12 | *(neu)* Kein Rollback hinter Phase 21, sobald Moderationseinträge existieren | gering (vorwärts beheben) |
| R13 | *(neu)* Nach Ablauf der Sperrfrist sind alte Einträge löschbar → Sperrbetrieb (Ausfall statt stillem Verlust) | gering |
| R5–R10 | wie in Phase 20 | gering |

Kein kritisches technisches Risiko ist offen.

## 10. Sicherung

- **Ausgangsstand:** `/root/SENCON-Sicherungen/ciruno-vor-phase21-20261230-2217.tar.gz`
- **Endstand:** `/root/SENCON-Sicherungen/ciruno-phase21-final-20261230-2301.tar.gz` (+ `.sha256`). Inhalt: Projekt einschließlich `.git` und `.env.example`, **ohne** `node_modules`,
  `prototype/data`, `prototype/.env`, Staging-Geheimnisse, `staging.env`, Staging-Sicherungen und `*.key`.
- Prüfung: siehe Abschlussmeldung (Prüfsumme, Vergleich mit dem Arbeitsstand, Geheimnissuche, `npm ci`, 20 Migrationen
  auf einer leeren Datenbank, Tests auf dem entpackten Stand).
- Ältere Sicherungen sind unverändert.
