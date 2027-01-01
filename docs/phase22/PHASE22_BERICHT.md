# CIRUNO – Phase 22: Pilotfreigabe und letzte Produktentscheidungen – Bericht

Stand 01.01.2027. **Nichts committet, nichts gepusht, nichts bereitgestellt.** Der letzte Commit bleibt `3a127e7`.
Es findet **keine automatische Freigabe** statt. Ob der Pilot startet, entscheiden Sie anhand der Abnahme in
`PILOT_ABLAUF.md` Abschnitt 1.

**Ergebnis in einem Satz:** CIRUNO hat jetzt einen vollständigen, nachvollziehbaren Plan für den geschlossenen Pilot:
- Ablauf;
- Infrastruktur-Checkliste;
- Pilotende;
- Rollback.

Dazu kommen Moderations- und Team-Maßnahmen, die eine alte Sicherung nicht mehr zurückdrehen kann, und eine technisch
erzwungene Rollback-Untergrenze. Mit echter Infrastruktur ist weiterhin **nichts** getestet.

## Dokumente dieser Phase

| Datei | Inhalt |
|---|---|
| `PHASE22_BERICHT.md` | dieser Bericht, Entscheidungsliste (Abschnitt 7) |
| `PILOT_ABLAUF.md` | konkreter Pilotablauf: Einrichtung der Gemeinde, Organisationen, Communities, Einladung, Testveranstaltungen, Moderation, Support, Notabschaltung, Abschluss (ersetzt die Fassung aus Phase 21) |
| `PILOTENDE_KONZEPT.md` | Pilotende: drei Wege je Konto, Ablauf, technische Wirkung je Datenart, Einwilligung/Widerruf, offene Fristen |
| `ROLLBACK_KONZEPT.md` | Software- und Daten-Rollback, Regeln R1–R5, was wiederkommt und was nicht, Probe |
| `INFRA_CHECKLISTE.md` | abhakbare Schritte für Hosting, PostgreSQL, S3-Protokoll, Zeuge, Domain/TLS, E-Mail, Monitoring, Backup/Restore |

Aktualisiert:
- `06_PILOT_CHECKLISTE.md`;
- `20_DEPLOYMENT_ANLEITUNG.md` (Rollback, **eine falsche Aussage korrigiert**);
- `21_DATENSPEICHERUNG_UND_DATENSCHUTZ.md` (Abschnitt 8);
- `phase21/PILOT_ABLAUF.md` (Verweis auf die neue Fassung).

## 1. Bestandsaufnahme

- Ausgangssicherung vor allen Änderungen: `/root/SENCON-Sicherungen/ciruno-vor-phase22-20270101-1147.tar.gz`
  (+ `.sha256`, geprüft). Git: HEAD `3a127e7`, 82 geänderte bzw. neue Einträge aus den Phasen 5–21.
- Phase-21-Bericht und -Code geprüft. Offene Entscheidungen der Phasen 19–21 (D1–D10) zusammengeführt, Stand in
  Abschnitt 7. **D3** (Moderationsentfernungen) war bereits umgesetzt, **D8** (Aussetzungen) ist in dieser Phase
  umgesetzt. Nichts Erledigtes wurde neu gebaut.

## 2. Aussetzungen und weitere Zustände: wiederherstellungsfest (umgesetzt)

**Problem:** Der Status einer ausgesetzten Community oder Veranstaltung stand nur in der Datenbank. Eine alte
Sicherung hätte sie unbemerkt wieder geöffnet. Bei der Durchsicht fielen weitere Maßnahmen derselben Art auf:
- Absagen;
- Ticket-Stornierung und -Weitergabe: Der alte QR-Code hätte wieder eingelassen;
- Sperren von Personen in Communities und Chats;
- Rücknahme der Prüfung einer Organisation;
- Pause einer Gemeinde.

**Lösung:** Diese Vorgänge schreiben **vor** der Datenbankänderung einen Eintrag ins unabhängige Löschprotokoll
(Phase 19: extern, Hash-Kette, HMAC, Zeuge). Die Bausteine gab es schon, neu gebaut wurde nichts:
- `deletions.moderated()`;
- Abgleich beim Start, stündlich und nach einer Wiederherstellung;
- Regeln je Eintragsart.

| Eintragsart | Auslöser | Nach Wiederherstellung |
|---|---|---|
| `suspcommunity` / `reincommunity` | Team setzt Community aus / gibt frei | Status in Protokoll-Reihenfolge; ausgesetzt und wieder frei ergibt „aktiv“ |
| `suspevent` / `reinevent` | Team setzt Veranstaltung oder Gruppenangebot aus / gibt frei, auch bei stattgegebenem Einspruch | wie oben |
| `eventcancel` | Veranstalter oder Team sagt ab | abgesagt, Anmeldungen storniert, Tickets ungültig |
| `ticketcancel` | Inhaber/in, Veranstalter oder Kontolöschung storniert | storniert, Kontingent korrigiert |
| `tickettransfer` | Weitergabe angenommen | alter Code ungültig. Kennt die Sicherung die Empfängerin, gehört ihr das Ticket mit **demselben** neuen Code; sonst ist das Ticket ungültig |
| `commban` / `communban`, `chatban` / `chatunban` | Moderation sperrt / entsperrt | Sperre (und Entfernung aus der Community) in Protokoll-Reihenfolge |
| `orgunverify` / `orgverify` | Team nimmt Prüfung zurück / prüft | zurückgenommene Organisation bleibt unveröffentlicht |
| `tenantpause` / `tenantresume` | Team pausiert Gemeinde / setzt fort | Pause bleibt |

**Datensparsamkeit:**
- Im Eintrag stehen nur Art, Objekt-ID, Zeitpunkt und die Rolle der handelnden Person.
- Bei Sperren und Weitergaben kommt die **pseudonyme Konto-ID** der betroffenen Person bzw. der neuen Inhaberin hinzu,
  wie bei Kontolöschungen.
- Begründungen, Namen und Kontaktdaten stehen nie im Protokoll (in den Tests geprüft).

**Ausfall des Protokolls:**
- Es gilt wie bisher: keine Änderung, Antwort 503 mit „Es wurde nichts verändert“.
- **Gleichzeitig und auf zwei Instanzen:** Die Zeile wird vor dem Protokolleintrag gesperrt und neu gelesen. Von zwei
  gleichzeitigen Aussetzungen derselben Community gewinnt genau eine, und es entsteht genau ein Eintrag. Das Protokoll
  bleibt lückenlos (getestet).
- **Start-Reihenfolge korrigiert:** Die Moderation meldet ihre Abgleichsregeln jetzt **vor** dem ersten Abgleich an.
  Vorher wäre der Start an einem Protokoll mit Aussetzungen gescheitert („keine Löschregel“). Der Test hat das gefunden.

**Bewusst nicht protokolliert:**
- Einlass-Scans: Einlass muss ohne den Protokollspeicher funktionieren. Regel: keine Wiederherstellung während eines
  Einlasses.
- Befristete Stummschaltungen.
- Inhalte und Änderungen, die nach der Sicherung entstanden sind. Dagegen hilft nur Point-in-Time-Recovery.

## 3. Pilotende

`PILOTENDE_KONZEPT.md`. Kernpunkte:
- Drei Wege je Konto: behalten nur mit neuer Zustimmung, selbst löschen, oder Löschen durch das Team nach einer Frist.
- Vorher immer ein Hinweis auf den Export.
- Die technische Wirkung je Datenart ist aus dem Code abgeleitet: Konto, Anmeldungen, Tickets, Beiträge, Chat, Bilder,
  Meldungen, Einladungen, Zustellprotokoll, Löschprotokoll, Sicherungen.
- **Keine Frist erfunden:** Alle Zahlen sind als `[Vorschlag]` bzw. **R** markiert.
- Einwilligung: Heute ist keine versionierte Pilot-Einwilligung im System gespeichert. Für den Pilot schlage ich Papier
  oder ein Formular außerhalb von CIRUNO vor. Eine technische Lösung wird erst für Weg A (Konten behalten) nötig.

## 4. Rollback

`ROLLBACK_KONZEPT.md`.
- **Migration 021 (`release_floor`)** erzwingt die Untergrenze: Ältere Programmstände verweigern den Start gegen die
  Datenbank. Mit einem neueren Protokoll verweigern sie ihn auch ohne 021, und zwar Server und Werkzeug.
- Der einzige Weg zurück ist die Wiederherstellung mit dem aktuellen Image.

**Probe in getrennter Umgebung:** Der Phase-21-Code stammt aus der geprüften Sicherung und läuft als eigener Prozess
mit eigener Datenbank. Alle 6 Schritte sind bestanden, darunter die Gegenprobe „alter Stand läuft auf eigener
Datenbank“.

**Dabei gefundener Fehler (seit Phase 20 vorhanden):**
- Nach einer Wiederherstellung blieben offene **Pilot-Einladungen** gültig.
- Ursache: Die RLS-Richtlinie aus Migration 018 erlaubte Änderungen nur dem Team-Kontext. Der Abgleich änderte mit der
  eingeschränkten App-Rolle deshalb 0 Zeilen, ohne Fehlermeldung.
- Behoben mit **Migration 022**.
- Alle anderen Tabellen, die der Abgleich ändert, habe ich systematisch geprüft: nicht betroffen.

**Dokumentationsfehler korrigiert:** `20_DEPLOYMENT_ANLEITUNG.md` behauptete, ein älteres Image laufe mit dem neueren
Schema. Tatsächlich verweigert jeder Stand unbekannte Migrationen.

## 5. Infrastruktur und Pilotkonzept

- `INFRA_CHECKLISTE.md`: 43 Schritte in 8 Bereichen, je mit Prüfung und Status V/E/T/R/D, dazu eine Abnahme
  „Infrastruktur bereit“. Nichts gebucht, keine Zugangsdaten erzeugt.
- `PILOT_ABLAUF.md`: vom Anlegen der Gemeinde über Organisationen, Communities, Einladungen und die vier
  Testveranstaltungen bis zu Moderation, Support, Notabschaltung und Abschluss.
- **Neu gefundene Lücke:** Heute darf jede angemeldete Person eine Community gründen. Für den Pilot gilt deshalb eine
  Betriebsregel mit täglicher Sichtung. Eine technische Sperre entscheiden Sie (D13).

## 6. Tests

Alle Läufe auf **demselben endgültigen Code-Stand** (Code-Hash `3f1e6070ef4420ec`, vor, während und nach der
Regression gleich). Der lokale S3-Testserver (moto) lief für die S3-Tests mit.

| Suite | Ergebnis |
|---|---|
| `npm test` (API, Sicherheit, Migrationen, Löschprotokoll, S3 gegen moto) | **236/236**, 0 übersprungen (Phase 21: 229; neu: 7 Tests in `phase22-state-restore.test.js`) |
| Last (`test:load`) | 1/1 |
| Skalierung (`test:scale`) | 2/2 |
| Browser einzeln (14 Suiten) | e2e 28, review 26, communities 10, events 14, municipalities 13, organizations 14, offers 13, social 13, tickets 19, chat 18, phase14 6, phase15 12, phase16 10, phase17 12: alle bestanden |
| Browser gemeinsam (`test:e2e:all`) | **14/14 Suiten, 208/208** |
| Rollback (`test:rollback`, alter Stand aus der Phase-21-Sicherung) | **1/1** (6 Prüfschritte) |

**Übersprungen:** keine. `test:rollback` steht bewusst nicht in `npm test`, weil er einen älteren Programmstand
braucht. Ohne `CIRUNO_TEST_OLD_CODE` meldet er „übersprungen“; hier lief er mit dem Phase-21-Stand.

**Neue Tests** (`phase22-state-restore.test.js`):
1. Communities: Aussetzen und Freigeben über zwei verschiedene alte Sicherungen, keine Begründung im Protokoll.
2. Veranstaltungen und Tickets: Aussetzen (auch Gruppenangebot), Absage, Stornierung, zwei Weitergaben. Danach
   **echte Einlassprüfung**: Die alten Codes werden abgewiesen, der neue Code der Empfängerin lässt ein. Bestellungen
   für ausgesetzte bzw. abgesagte Veranstaltungen sind nicht möglich, ein zweiter Start ist idempotent.
3. Protokoll nicht erreichbar: 503, nichts verändert.
4. Gleichzeitig auf zwei Instanzen: genau ein Gewinner, lückenloses Protokoll, richtiger Endstand.
5. Einspruch stattgegeben: Die Wiederfreigabe übersteht eine Sicherung aus der Zeit der Aussetzung (Vier-Augen-Prinzip).
6. Fehler aus der Rollback-Probe: Pilot-Einladungen werden mit der App-Rolle widerrufen.
7. Sperren in Community und Chat, Rücknahme der Prüfung einer Organisation, Pause einer Gemeinde.

### 6.1 Sabotageprüfungen

Auf einer Kopie des Projekts; danach Prüfsumme über `server`, `src`, `scripts`, `test`, `server.js` und
`package.json`: **Original bytegleich**.

| # | Absichtlicher Fehler | Erkannt |
|---|---|---|
| 1 | Aussetzen einer Community ohne Protokolleintrag | ja (3 Tests rot) |
| 2 | Abgleich einer Absage wirkungslos | ja |
| 3 | Ticket-Weitergabe ohne Protokolleintrag | ja |
| 4 | Zeilensperre vor dem Protokolleintrag entfernt (Doppeleinträge bei Gleichzeitigkeit) | ja |
| 5 | Migration 022 fehlt (Einladungsfehler) | ja |
| 6 | Moderation erst nach dem Abgleich angemeldet (Startfehler) | ja (2 Tests rot) |
| 7 | Community-Sperre ohne Protokolleintrag | ja |
| 8 | Abgleich einer zurückgenommenen Organisation wirkungslos | ja |
| 9 | Pause einer Gemeinde ohne Protokolleintrag | ja |

### 6.2 Gefundene und behobene Fehler

| Fehler | Seit | Wirkung | Behebung |
|---|---|---|---|
| Aussetzungen, Absagen, Ticket-Stornierungen und -Weitergaben, Sperren, Organisations- und Gemeindemaßnahmen nicht wiederherstellungsfest | Anfang | alte Sicherung öffnet Gesperrtes wieder, alter QR-Code lässt wieder ein | Protokolleinträge + Abgleichsregeln (Abschnitt 2) |
| Offene Pilot-Einladungen nach Wiederherstellung weiter gültig (RLS) | Phase 20 | Einladungen aus alter Sicherung nutzbar | Migration 022 |
| Start würde an Protokoll mit Aussetzungen scheitern (Reihenfolge der Anmeldung) | Phase 22 (während der Entwicklung) | kein Start | Moderation vor dem Abgleich angemeldet |
| Doppelte Protokolleinträge bei gleichzeitigem Aussetzen | Phase 22 (während der Entwicklung) | Protokoll unnötig aufgebläht | Zeilensperre vor dem Eintrag |
| Anleitung: „älteres Image läuft mit neuerem Schema“ | Phase 18 | falsches Rollback-Verfahren | korrigiert |

Keine Screenshots: An der Oberfläche hat sich nichts geändert. Neu sind nur die Fehlermeldung „Diese Änderung ist gerade
nicht möglich … Es wurde nichts verändert“ bei nicht erreichbarem Protokoll und die Einträge im Verlauf.

## 7. Offene Entscheidungen (Phasen 19–22)

Kennzeichnung:
- **T** = technisch gelöst;
- **D** = von Ihnen zu entscheiden;
- **R** = rechtlich zu prüfen;
- **I** = mit echter Infrastruktur zu testen.

Mehrfachnennung ist möglich.

| # | Entscheidung | Kennzeichnung | Stand / Empfehlung |
|---|---|---|---|
| D1 | Speicher für Protokoll und Zeuge | **D**, **I** | Empfehlung: Scaleway (Protokoll) + zweites Scaleway-Konto oder OVHcloud (Zeuge); Prüfskript muss bestehen |
| D2 | Mindest-Sperrfrist der Buckets | **D**, **R**, **I** | ≥ längste Sicherungsaufbewahrung + Puffer; bei STACKIT max. 365 Tage |
| D3 | Moderationsentfernungen ins Protokoll | **T** | umgesetzt (Phase 21); bitte bestätigen |
| D4 | Prüfintervall im Betrieb | **D** | 300 s |
| D5 | Löschfrist für Rückfallebenen | **D** | ≤ 7 Tage |
| D6 | Verwahrung der Schlüssel, Schutz der S3-Konten | **D**, **I** | zwei benannte Personen, 2FA |
| D7 | Aufbewahrungsfristen (Sicherungen, Logs, Einladungen, Zustellprotokoll, Tickets, Einlass, Löschprotokoll) | **R**, **D** | rechtlich klären |
| D8 | Aussetzungen ins Protokoll | **T** | **umgesetzt in Phase 22**, erweitert um Absagen, Tickets, Sperren, Organisationen, Gemeinden |
| D9 | Einspruch gegen entfernte Beiträge | **D** | für den Pilot nicht nötig (Support-Weg) |
| D10 | Konten am Pilotende behalten (Weg A)? | **D**, **R** | nein für den ersten Pilot (Neu-Registrierung in der nächsten Phase) |
| D11 *(neu)* | Frist für Löschung durch das Team | **D**, **R** | `[Vorschlag 30 Tage]` |
| D12 *(neu)* | Beiträge gelöschter Konten anonymisiert stehen lassen oder mitlöschen | **R**, **D** | bis zur Rechtsprüfung: Hinweis auf Selbstlöschen vor Kontolöschung |
| D13 *(neu)* | Community-Gründung im Pilot technisch auf Team/Organisationen beschränken | **D** | Empfehlung: ja, kleine Änderung in Phase 23; bis dahin Betriebsregel |
| D14 *(neu)* | Rollback-Untergrenze und „vorwärts beheben“ als verbindliche Betriebsregel | **T**, **D** | technisch erzwungen (Migration 021); bitte als Regel bestätigen |
| D15 *(neu)* | Pseudonyme Konto-IDs in Sperr- und Weitergabe-Einträgen | **R** | wie bei Kontolöschungen; Rechtsgrundlage und Frist des Protokolls klären |
| – | Pilot-Einwilligungstext | **R** | extern prüfen lassen |
| – | Meldepflichten bei Vorfällen (Art. 33/34) | **R** | – |
| – | AV-Verträge Hoster, S3, Mail | **R**, **D** | – |
| – | Hoster, Domain, Mailanbieter | **D**, **I** | `INFRA_CHECKLISTE.md` |
| – | S3-Prüfskript, `restore.sh`, Rollback-Probe, Alarme, Notabschaltung auf Staging | **I** | bisher nur lokal |
| – | Einlass mit echten iPhones | **I** | nicht getestet (nur Chromium verfügbar) |

## 8. Einordnung

### Lokal erfolgreich getestet
- Zustände im Protokoll: alle Eintragsarten über alte Sicherungen, mit zwei Instanzen, gleichzeitigen Anfragen und
  nicht erreichbarem Protokoll;
- Rollback-Probe mit dem Phase-21-Stand; Fehler bei Pilot-Einladungen behoben;
- vollständige Regression und Sabotageprüfungen (Abschnitt 6).

### Mit echter Infrastruktur erfolgreich getestet
- **Nichts.**

### Noch nicht getestet
- alles mit **I** in Abschnitt 7;
- Docker-Probe mit dem Phase-22-Stand. Das Image enthält die Migrationen über den Server-Ordner, aber ein Lauf belegt
  das nicht.

### Rechtlich ungeklärt / von Ihnen zu entscheiden
- Abschnitt 7, **R** bzw. **D**.

## 9. Verbleibende Risiken

1. **Einlass-Scans nach der Sicherung** sind nach einer Wiederherstellung verloren, die Tickets gelten wieder als
   gültig. Mildernd wirkt eine Betriebsregel (keine Wiederherstellung während eines Einlasses), dazu der Abgleich mit
   dem Veranstalter.
2. **Protokolleintrag ohne Datenbankänderung:** Bricht die Transaktion nach dem Eintrag ab, wendet der nächste Abgleich
   die Maßnahme trotzdem an (spätestens nach dem Prüfintervall). Das ist der sichere Fehlerfall, aber eine Maßnahme kann
   so verzögert doch wirksam werden. Das Zeitfenster ist klein, weil der Eintrag erst nach allen Prüfungen geschrieben
   wird.
3. **Mehr externe Schreibvorgänge:** Jede Stornierung und Sperre schreibt ins S3-Protokoll. Eine Kontolöschung mit
   vielen Tickets schreibt entsprechend viele Einträge. Für den Pilot unkritisch, im Betrieb beobachten.
4. **Kein Software-Rollback:** Fehler müssen vorwärts behoben werden. Deshalb sind Staging, die Rollback-Probe und das
   Update ohne Ausfall Pflicht.
5. S3 bei echten Anbietern ist weiterhin ungeprüft.

## 10. Sicherung

- **Ausgangsstand vor Phase 22:** `/root/SENCON-Sicherungen/ciruno-vor-phase22-20270101-1147.tar.gz` (+ `.sha256`)
- **Endstand:** `/root/SENCON-Sicherungen/ciruno-phase22-final-20270101-1227.tar.gz`, Prüfsumme in der `.sha256`-Datei daneben.
- Ausgeschlossen wie bisher: `node_modules`, `prototype/data`, `.env`, Staging-Geheimnisse, `staging.env`,
  Staging-Sicherungen, `*.key`. Enthalten ist `.env.example`.
- Geprüft:
  - Prüfsumme;
  - entpackt identisch mit dem Arbeitsstand;
  - Suche nach Geheimnissen;
  - `npm ci`;
  - 22 Migrationen auf einer leeren Datenbank;
  - Phase-22-Tests auf dem entpackten Stand.

  Die Ergebnisse stehen in der Abschlussmeldung. Dieser Bericht liegt selbst in der Sicherung und kann ihre Prüfung
  nicht enthalten.
- Ältere Sicherungen sind unverändert.
