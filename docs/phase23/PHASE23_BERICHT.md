# CIRUNO – Phase 23: Letzte Sicherheitslücken und reale Pilotinfrastruktur – Bericht

Stand 01.01.2027. **Erstmals mit Git-Workflow:** Alle Änderungen sind in nachvollziehbaren Commits auf
`claude/eloquent-tesla-pz3vu1` gepusht (Abschnitt 10).

**Nicht geschehen:**
- kein Deployment und keine öffentliche Registrierung;
- keine Zahlungen;
- keine Verträge und keine echten Zugangsdaten.

> **Ergebnis:** Kein Zustand, den das Löschprotokoll erfasst, kommt durch eine alte Datenbanksicherung zurück. Das
> gilt für Einlass, Stornierung, Weitergabe, Moderation, Sperren, Aussetzungen, Rechteentzug und Gründungsfreigabe.
> Gilt nach einem Abgleich ein protokollierter Zustand nicht, gibt CIRUNO den Zugang nicht frei. Die Gründung von
> Communities ist im Pilot technisch begrenzt.
>
> Mit **echter Infrastruktur** ist weiterhin **nichts** getestet. Eine Produktionsfreigabe ist das nicht.

## Dokumente dieser Phase

| Datei | Inhalt |
|---|---|
| `PHASE23_BERICHT.md` | dieser Bericht |
| `ZUSTANDSUEBERSICHT.md` | jede sicherheitsrelevante Zustandsänderung: Protokollart, Verhalten nach alter Sicherung, Nachprüfung, Personenbezug, Test; Ablauf von `restore.sh` |
| `BEREITSTELLUNG.md` | Bereitstellungsanleitung in Reihenfolge, lokal simuliert vs. beim Anbieter geprüft, Mehrinstanzbetrieb, Last auf dem Objektspeicher |
| `screenshots/` | Pilot-Begrenzung beim Gründen, mobil und Desktop |

Aktualisiert:
- `architektur/21_DATENSPEICHERUNG_UND_DATENSCHUTZ.md` (Abschnitt 9);
- `architektur/06_PILOT_CHECKLISTE.md`;
- `architektur/02_ROLLEN_RECHTE_SICHERHEIT.md`;
- `phase22/ROLLBACK_KONZEPT.md`, `phase22/PILOT_ABLAUF.md`, `phase22/INFRA_CHECKLISTE.md`;
- `.env.example`, `deploy/staging/compose.yaml`.

## 1. Ausgangszustand

- **Ausgangssicherung vor allen Änderungen:** `/root/SENCON-Sicherungen/ciruno-vor-phase23-20270101-1243.tar.gz`
  (+ `.sha256`, geprüft).
- **Git beim Start:**
  - Branch `claude/eloquent-tesla-pz3vu1`, HEAD `3a127e7`, Remote identisch;
  - 45 geänderte und 38 nicht erfasste Einträge: die Arbeitsstände der Phasen 5–22, bis dahin **nur lokal** und in
    Sicherungsarchiven.
- **Vollständigkeit geprüft:** Der committete Ausgangsstand (`14fa832`, die ersten fünf Commits dieser Phase) ist
  dateigleich mit der Phase-22-Sicherung (`diff -r` über alle Dateien außer `node_modules`). Einzige Abweichung ist die
  neue Root-`.gitignore`.
- **Offene Punkte aus Phase 22, übernommen:**
  - Einlass-Scans nicht im Protokoll (Restrisiko 1);
  - D13, Community-Gründung;
  - Docker-Probe nicht wiederholt;
  - alle Punkte, die nur mit echter Infrastruktur prüfbar sind.

## 2. Architekturentscheidungen

1. **Einlass als Protokolleintrag vor der Datenbankänderung (`checkin`).**
   - Der Einlass läuft so: Zeile sperren (`SELECT … FOR UPDATE`), Eintrag schreiben, dann `UPDATE`.
   - Ohne erreichbares Protokoll wird niemand eingelassen (503, Meldung „NICHT eingelassen“). So bestätigt das System
     nie einen Einlass, der eine Wiederherstellung nicht übersteht.
   - Gleichzeitige Scans desselben Tickets erzeugen genau einen Eintrag; die Zeilensperre serialisiert sie.
   - Die scannende Person steht bewusst nicht im Protokoll (Datensparsamkeit).
2. **Protokollprüfung ohne globale Sperre.** Lesen und Prüfen (Kette, Signaturen, Zeuge) laufen vor der
   Advisory-Sperre. Sonst hätte jede Prüfung den Einlass für die ganze Lesezeit blockiert. Ist der Zeuge während des
   Lesens weiter als die Liste, liest die Prüfung verkettet nach; ein verkürztes Protokoll wird trotzdem erkannt.
3. **Nachprüfung nach jedem Abgleich (`stateViolations`).**
   - Nach dem Anwenden prüft eine SQL-Abfrage je Art, ob jeder zuletzt protokollierte einschränkende Zustand in der
     Datenbank gilt.
   - Ein Verstoß bricht ab: Der Start wird verweigert, `status` endet mit Exit 2, `restore.sh` gibt den Zugang nicht
     frei.
   - Die Ausgabe nennt nur Nummer und Art, keine IDs.
   - Gemessen: 30–70 ms bei 20 000 Einträgen.
4. **Community-Gründung: Team und freigegebene Organisationen.**
   - Durchgesetzt an drei Stellen: API (403 mit verständlicher Meldung), Oberfläche (Hinweis und Liste freigegebener
     Organisationen statt Formular) und **Datenbank**.
   - In der Datenbank ersetzt eine RLS-Richtlinie aus Migration 023 die alte Regel „jede angemeldete Person“. Dazu
     kommt eine `SECURITY DEFINER`-Funktion mit festem `search_path` und entzogenem `EXECUTE` für PUBLIC.
   - Vereine bekommen die Freigabe nicht mehr automatisch bei der Prüfung.
   - Die bestehenden Team-Endpunkte zum Freigeben und Widerrufen bleiben: Begründung ≥ 10 Zeichen, unveränderlicher
     Verlauf `org_log`, Benachrichtigung.
5. **Rechteentzug und Gründungsfreigabe im Protokoll.**
   - Entfernen oder Herabstufen in Organisation, Gemeinde und Community, Abgeben der Verwaltung und Entzug der
     Einlassrolle stehen im Protokoll, ebenso Freigabe und Widerruf der Gründung.
   - Angewandt wird **nur abwärts**; je Objekt und Person zählt der letzte Eintrag.
   - Begründung: Beförderungen protokollieren wir nicht (Datensparsamkeit). Eine Nachprüfung „Rolle ≤ protokollierte“
     würde nach jeder legitimen Beförderung sperren.
   - Die letzte Inhaberrolle bleibt bestehen, mit Alarm `restore_right_kept`.
6. **Vom Team entfernte Angebote im Protokoll (`modoffer`)**, mit Nachprüfung. Das war eine Lücke bei den
   Moderationsentfernungen.
7. **Inkrementelle Routineprüfung.**
   - Vorher las jede Routineprüfung das ganze Protokoll: eine Anfrage je Eintrag und Instanz. Mit jedem Einlass als
     Eintrag wäre das bei S3 teuer und langsam geworden.
   - Jetzt liest sie die Namensliste mit einem Kennzeichen je Eintrag (S3: Versions-ID der Originalfassung), den
     zuletzt geprüften Eintrag, nur die neuen Einträge und den Zeugen.
   - Ändert sich ein Kennzeichen, folgt sofort die volle Prüfung.
   - Voll geprüft wird beim Start, nach jeder Wiederherstellung und spätestens nach
     `CIRUNO_DELETION_LOG_FULL_CHECK_HOURS` (Standard 24).
   - Gegen das Umschreiben älterer Einträge ohne neues Kennzeichen schützen im Betrieb die Objektsperre COMPLIANCE und
     die tägliche volle Prüfung.
8. **Keine neue Migration außer 023.** Alle neuen Protokollarten kommen ohne Schemaänderung aus. 023 ist damit die
   neue Rollback-Untergrenze: Der Phase-22-Stand verweigert die Datenbank (getestet).

## 3. Umgesetzte Änderungen (Code)

| Bereich | Dateien |
|---|---|
| Einlass im Protokoll, Prüfung ohne Sperre, Zeugen-Nachlesen, paralleles Lesen | `server/modules/tickets.js`, `server/modules/deletions.js`, `server/deletion-log.js` |
| Community-Gründung begrenzt | `server/migrations/023_community_creation.sql`, `server/modules/communities.js`, `server/modules/organizations.js`, `src/pages/communities/communities.js` |
| Nachprüfung nach dem Abgleich | `server/modules/deletions.js`, `scripts/deletion-log.js` (`status`: `stateViolations`, Exit 2) |
| Inkrementelle Routineprüfung | `server/deletion-log.js`, `server/modules/deletions.js`, `server/config.js`, `server/api.js`, `.env.example`, `deploy/staging/compose.yaml` |
| Rechteentzug, Gründungsfreigabe, entfernte Angebote | `server/modules/{organizations,municipalities,communities,tickets,offers,deletions}.js`, `server/deletion-log.js` |
| Neue Tests | `test/phase23-checkin-restore`, `-community-creation`, `-restore-verify`, `-incremental-check`, `-rights-restore` (zusammen 15 Tests) |
| Angepasste Tests (ohne Abschwächung) | `communities`, `offers-payments`, `e2e-communities` (Personen gründen nicht mehr, gleiche Abläufe über das Team); `phase22-rollback` (Erwartung versionsunabhängig, Abschnitt 6) |

## 4. Neue und geänderte Migrationen

- **Neu: `023_community_creation.sql`**
  - Funktion `ciruno_community_create_allowed(operator, official)`: `SECURITY DEFINER`,
    `search_path = public, pg_temp`, `EXECUTE` für PUBLIC entzogen.
  - Richtlinie `communities_insert` ersetzt. Erlaubt sind:
    - System und Team;
    - Verwaltung einer Organisation (Rang ≥ admin), die geprüft, aktiv und veröffentlicht ist und
      `communities_allowed = 1` hat;
    - Verwaltung einer Gemeinde (Rang ≥ admin) für deren offizielle Community.
- **Geändert:** keine. Bereits angewandte Migrationen 001–022 sind unverändert; der Prüfsummenschutz ist getestet.

## 5. Testergebnisse (endgültiger Code-Stand, Hash `2de0281b943e8f8f`)

| Suite | Ergebnis |
|---|---|
| `npm test` (API, Sicherheit, RLS, Migrationen, Wiederherstellung; mit S3-Nachbildung moto) | **252/252** auf dem endgültigen Stand (vor dem zusätzlichen Test: 251/251; Phase 22: 236) |
| Last (`test:load`) | **1/1** (bis auf 8 und 9b: siehe unten) |
| Skalierung (`test:scale`, zwei Instanzen) | **2/2** |
| Browser, 14 Suiten einzeln | **210/210** |
| Browser, gemeinsam (`test:e2e:all`) | **14/14 Suiten, 210/210 Prüfungen** |
| Rollback (`test:rollback`), alter Stand = Phase 22 | **1/1** (nach Korrektur der Testerwartung, Abschnitt 6) |
| Rollback, alter Stand = Phase 21 (Gegenprobe) | **1/1** |
| Sabotage Phase 23: 14 Mutationen an einer Kopie | **14/14 erkannt**; Nr. 6 erst nach einem neuen Test (Abschnitt 6, Nr. 12) |
| Sabotage Phase 22 wiederholt: 9 Mutationen | **9/9 erkannt** |
| Lastfälle 8 und 9b mit PostgreSQL-Neustart (`CIRUNO_LOAD_PG_RESTART=1`) | **1/1**. Neustart: 207 × 200, 31 × 503, danach nach 2 ms wieder erreichbar. Einlass während des Neustarts: 60 Tickets, 120 Scans, genau **60 eingelassen, 60 „bereits verwendet“** |
| Docker-Probe mit dem Phase-23-Stand | **bestanden**, Einzelheiten unten |

**Übersprungen:**
- Im Standardlauf von `test:load` werden die Fälle 8 und 9b übersprungen, weil sie PostgreSQL neu starten. Sie liefen
  danach mit `CIRUNO_LOAD_PG_RESTART=1` (Zeile oben).
- In `npm test` ist nichts übersprungen. Der Rollback-Test wird dort ohne `CIRUNO_TEST_OLD_CODE` übersprungen und
  läuft deshalb getrennt.

**Docker-Probe (frisches Image aus dem committeten Stand, Wegwerf-Geheimnisse, danach alles entfernt):**
- Start: db, Migrationsjob, zwei Instanzen, Caddy, alle „healthy“ nach 14 s; 23 Migrationen bis `023_community_creation.sql`.
- Caddy: ohne Passwort 401, mit Passwort Healthcheck 200. Die CA des Sandbox-Proxys steht nicht in der Image-Historie.
- Drei Einträge über das Protokollmodul der Anwendung, danach `backup.sh`, dann `restore.sh`: 4/4 Einträge angewandt,
  `stateViolations: 0`, Zugang wieder 200.
- **Sabotage:** letzten Eintrag aus dem Protokoll-Volume entfernt. `restore.sh` bricht ab („Zeuge bestätigt 4, Protokoll
  hat 3“), Instanzen und Caddy bleiben gestoppt, der Zugang ist nicht erreichbar.
- **Reparatur:** Eintrag zurück, `restore.sh` läuft durch, Zugang nach 2 s wieder 200.
- **Fehler in meinem Probenskript (transparent):**
  - Der erste Lauf scheiterte am Build ohne Proxy und am `$` im Passwort-Hash ohne Anführungszeichen. Danach lief das
    Skript ohne Abbruchprüfung weiter und versuchte `rm /` mit leerem Pfad. Die Sandbox hat diesen Befehl verweigert,
    es wurde nichts gelöscht.
  - Ich habe das Skript mit harten Abbrüchen neu geschrieben. Den Hinweis auf Anführungszeichen trägt jetzt auch
    `staging.env.example`.
  - Ein zweiter Lauf zeigte: Eine als root zurückkopierte Eintragsdatei ist für die Instanzen nicht lesbar, und
    CIRUNO bleibt gesperrt. Das ist richtig, und der Hinweis steht jetzt in `BEREITSTELLUNG.md`, Abschnitt 5.

**Last mit Einlass im Protokoll (lokales Verzeichnisprotokoll):**
- 100 Scans durch drei Einlasskräfte: p95 728 ms.
- 200 gleichzeitige Scans (Messung während der Entwicklung): p95 von 514 auf 1100 ms gestiegen, 0 Deadlocks,
  alle Ergebnisse richtig.
- Mit echtem S3 ist das **nicht gemessen** (Schätzung in `BEREITSTELLUNG.md`, 4.3).

**Browser:** Neue Prüfung „Neues Konto sieht beim Gründen die Pilot-Begrenzung statt eines Formulars“, mobil und
Desktop; Screenshots in `screenshots/`. Alle Browser-Tests laufen in Chromium. Safari und echte iPhones sind **nicht**
getestet.

## 6. Gefundene und behobene Fehler

1. **Einlass überstand keine Wiederherstellung** (Restrisiko 1 aus Phase 22). Behoben durch Entscheidung 1.
2. **Jede angemeldete Person konnte Communities gründen** (D13). Behoben durch Entscheidung 4. Die Regel wird jetzt
   auch in der Datenbank durchgesetzt.
3. **Vereine bekamen die Gründungsfreigabe automatisch** bei der Prüfung. Das ist entfernt; die Freigabe erteilt das
   Team ausdrücklich.
4. **Entzogene Rechte kamen mit einer alten Sicherung zurück:** entfernte Mitarbeitende, Rückstufungen, entzogene
   Einlassrolle, widerrufene Gründungsfreigabe. Behoben durch Entscheidung 5.
5. **Vom Team entfernte Angebote kamen mit einer alten Sicherung zurück.** Behoben durch Entscheidung 6.
6. **Ein unvollständiger Abgleich wäre unbemerkt geblieben,** etwa durch einen wirkungslosen Handler oder einen
   deaktivierten Trigger. Jetzt verhindert die Nachprüfung die Freigabe (Entscheidung 3).
7. **Die Prüfung hielt die globale Sperre während des ganzen Lesens.** Mit vielen Einträgen hätte das den Einlass
   blockiert. Behoben (Entscheidung 2).
8. **Wettlauf zwischen sperrfreier Prüfung und gleichzeitigem Einlass:** Der Zeuge war schon weiter als die gelesene
   Liste, und das führte zu einem falschen Alarm „verkürzt“. Behoben durch verkettetes Nachlesen; der Fehler ist im
   Test aufgetreten.
9. **Routineprüfung mit O(n) Anfragen.** Behoben (Entscheidung 7).
10. **Die Rollback-Probe erwartete fest `021_release_floor.sql`.** Mit dem Phase-22-Stand als altem Code schlug sie
    fehl, obwohl das Verhalten richtig war: Der alte Stand verweigerte die Datenbank und nannte 023.
    - Die Erwartung wird jetzt aus den Migrationsverzeichnissen berechnet und ist genauso streng.
    - Dazu kommt ein Protokolleintrag einer Phase-23-Art, damit auch der Phase-22-Stand ein Protokoll mit unbekannten
      Einträgen verweigern muss.
11. **Entfernen einer Einlasskraft lief ohne Transaktion.** Der Protokolleintrag und die Änderung hätten
    auseinanderfallen können. Behoben.
12. **Eine Sabotageprobe blieb zunächst unerkannt:** Das Entfernen des Zeugen-Nachlesens (siehe Nr. 8) fiel keinem Test
    auf. Der Wettlauf trat in den Tests nur zufällig auf. Ein neuer deterministischer Test stellt ihn gezielt nach,
    samt Gegenprobe, dass ein wirklich verkürztes Protokoll ein Fehler bleibt. Die Mutation wird jetzt erkannt.

## 7. Verbleibende Risiken

1. **Mit echter Infrastruktur nichts geprüft.**
   - Das gilt für S3-Objektsperre, bedingtes Schreiben beim Anbieter, Latenz und Einlass-Durchsatz mit S3, PITR,
     TLS, E-Mail, Alarme und iPhones.
   - Alles S3-Verhalten ist nur gegen moto geprüft.
2. **Einlass hängt am Protokoll.**
   - Fällt der Objektspeicher aus, lässt CIRUNO niemanden ein, das ist gewollt. Am Einlass gilt dann die
     Papier-Ausweichliste.
   - Der Durchsatz je Plattform ist durch die Latenz des Speichers begrenzt, geschätzt 7–15 Einlässe/s, **ungemessen**.
3. **Fenster zwischen Eintrag und Commit:** Eine Maßnahme kann nachträglich wirksam werden, etwa ein Ticket
   „eingelassen“ trotz Fehlermeldung. Das ist sicherer Ausfall und selten.
4. **Rechteentzug nur abwärts:** Eine spätere Wiedereinladung oder Beförderung geht verloren, wenn eine Sicherung von
   vor dem Entzug eingespielt wird. Sie muss dann erneut erteilt werden.
5. **Nicht protokolliert:** Stummschaltungen, einfache Austritte aus Communities, Bearbeitungen, Meldungsstatus. Nach
   einer Wiederherstellung gilt der Stand der Sicherung (`ZUSTANDSUEBERSICHT.md`, Abschnitt 2).
6. **Umschreiben älterer Einträge ohne neues Kennzeichen** bemerkt erst die volle Prüfung (spätestens nach 24 h).
   Voraussetzung ist, dass jemand die Objektsperre umgeht; Versionierung und COMPLIANCE verhindern das.
7. **Wachsende Protokollgröße:** Jeder Einlass ist ein unveränderlicher Eintrag. Das Auflisten wächst linear (1/1000),
   die volle Prüfung ebenfalls. Im Betrieb beobachten.
8. **Kein Software-Rollback hinter 023:** Fehler müssen vorwärts behoben werden. Staging und die Rollback-Probe bleiben
   Pflicht.

## 8. Offene rechtliche und organisatorische Fragen

Rechtliche Fragen (**R**, extern prüfen lassen; ich habe keine Fristen oder Rechtsgrundlagen festgelegt):

1. Rechtsgrundlage und Aufbewahrungsfrist des Löschprotokolls. Neu: Einlass-Einträge (Ticket-ID, personenbeziehbar)
   und Rechteentzug (pseudonyme Konto-ID).
2. Dürfen Einträge unter Objektsperre bestehen bleiben, auch wenn eine Person Löschung verlangt oder ihr Konto löscht?
   Gleiche Frage wie bei Sperren seit Phase 22.
3. Gehören Protokolleinträge in eine Auskunft nach Art. 15? Der persönliche Export enthält sie heute nicht.
4. Aufbewahrung von Sicherungen, Logs, Einladungen, Zustellprotokoll, Tickets und Einlassverlauf (D7).
5. Pilot-Einwilligungstext, AV-Verträge, Meldepflichten nach Art. 33/34 DSGVO.

Von Ihnen zu entscheiden (**D**):

| # | Frage | Stand / Empfehlung |
|---|---|---|
| D1 | Speicher für Protokoll und Zeuge | Empfehlung unverändert: zwei getrennte Konten, gern zwei Anbieter |
| D2 | Mindest-Sperrfrist | ≥ längste Aufbewahrung einspielbarer Sicherungen |
| D4 | Prüfintervall | 300 s; neu: volle Prüfung alle 24 h (`…_FULL_CHECK_HOURS`) |
| D5 | Löschfrist für Rückfallebenen | ≤ 7 Tage |
| D6 | Schlüsselverwahrung | zwei benannte Personen |
| D9–D12 | Einsprüche, Pilotende | unverändert aus Phase 22 |
| D13 | Community-Gründung begrenzen | **umgesetzt**; bitte bestätigen. Die spätere Öffnung für alle ist eine eigene Produktentscheidung |
| D16 *(neu)* | Welche Organisationen im Pilot gründen dürfen | Liste vor dem Start festlegen; das Team gibt einzeln mit Begründung frei |
| D17 *(neu)* | Rechteentzug „nur abwärts“ als Betriebsregel | Empfehlung: bestätigen, und nach jeder Wiederherstellung den Alarm `restore_right_kept` prüfen |

## 9. Voraussetzungen für den geschlossenen Pilot

Technisch im Code erledigt und lokal getestet:
- Einlass, Rechteentzug, Gründungsfreigabe und entfernte Angebote sind wiederherstellungsfest;
- Nachprüfung nach dem Abgleich;
- Gründung begrenzt.

Vor dem ersten Gast fehlt weiterhin, alles außerhalb des Codes:

1. Die 15 Schritte in `BEREITSTELLUNG.md`, Abschnitt 2, auf Staging mit Nachweisen. Insbesondere:
   - `s3-provider-check.js` gegen die echten Buckets mit dem Ergebnis **BESTANDEN**;
   - `restore.sh` samt Sabotageprobe und Rollback-Probe auf Staging;
   - Einlass-Durchsatz mit echtem S3 gemessen.
2. Entscheidungen D1, D2, D4–D6, D13, D16, D17; Pilotende D10–D12.
3. Rechtliche Prüfung der Punkte in Abschnitt 8, AV-Verträge, Einwilligungstext.
4. Kontaktangaben und Rechtstexte, keine Platzhalter.
5. Einlass mit zwei echten iPhones (55-Punkte-Plan).
6. Benannte Personen für Bereitschaft, Moderation und Datenschutz.

## 10. Git-Commits und Push-Status

Nach jedem Push wurde `git rev-parse HEAD` mit `origin/claude/eloquent-tesla-pz3vu1` verglichen: jedes Mal identisch.
Es gab keinen Force-Push und keine anderen Branches. Vor jedem Commit habe ich den Diff geprüft und nach `.env`,
Schlüsseln, Passwörtern und Datenbankdateien gesucht. Die Root-`.gitignore` ist neu und schließt `.env*` (außer
`.env.example`), `secrets/`, `*.key`, `*.pem`, Dumps, Datenbanken und `data/` aus.

| Commit | Inhalt |
|---|---|
| `3a127e7` | Ausgangspunkt (Klick-Prototyp, letzter Commit vor Phase 23) |
| `2f08544` | Deployment: Docker-Staging, Sicherung und Wiederherstellung, Root-.gitignore |
| `8eade62` | Server: PostgreSQL, RLS, Communities, Organisationen, Chat, Ticketing, Löschprotokoll |
| `d9c09e6` | Oberfläche: Seiten für Gemeinden, Organisationen, Communities, Chat, Tickets und Team |
| `5d51045` | Tests: API, Sicherheit, Migrationen, Wiederherstellung, Rollback und Browser |
| `14fa832` | Dokumentation: Architektur, Betrieb, Datenschutz und Berichte der Phasen 13–22 |
| `be6e253` | Einlass-Scans im Löschprotokoll; Protokollprüfung ohne Sperre |
| `1e448b6` | Community-Gründung im Pilot auf Team und freigegebene Organisationen begrenzt |
| `1d1b19e` | Nachprüfung protokollierter Zustände nach jedem Abgleich |
| `a1e7e0a` | Inkrementelle Routineprüfung des Löschprotokolls |
| `a4df289` | Rechteentzug und Gründungsfreigabe wiederherstellungsfest |
| `1971b97` | Vom Team entfernte Angebote wiederherstellungsfest |
| `df9fed5` | Zustandsübersicht, Bereitstellungsanleitung und Datenschutz für Phase 23 |
| `82edf65` | Rollback-Probe unabhängig vom alten Programmstand |
| `cd3e2d7` | Deterministischer Test für das Zeugen-Nachlesen bei sperrfreier Prüfung |
| *(dieser Bericht)* | Abschlussbericht Phase 23, Bereitstellungshinweise aus der Docker-Probe; der Hash steht in der Abschlussmeldung und ist `HEAD` des Branches |

**Push-Status:** Jeder Commit ist auf `origin/claude/eloquent-tesla-pz3vu1` gepusht; nach jedem Push war `HEAD` identisch mit dem Remote-Stand.
- Die Commits 1–5 teilen den bis dahin nur lokalen Stand der Phasen 5–22 thematisch auf.
- Ab `be6e253` folgt die Arbeit dieser Phase, je Änderung ein Commit nach bestandenen Tests.
