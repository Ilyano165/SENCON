# 22 – Phase 19: Löschprotokoll, Datenschutz und Wiederherstellungssicherheit

Stand: 26.12.2026. Ausgangssicherung vor allen Änderungen: `/root/SENCON-Sicherungen/ciruno-vor-phase19-20261226-2058.tar.gz` (geprüft).
Nichts committet, nichts gepusht. Letzter Commit bleibt `3a127e7`.

Kennzeichnung: **bestanden** (getestet) · **offen** · **extern** · **(R)** rechtlich zu prüfen. Nichts hier ist rechtlich geprüft.

## 1. Ausgangslage: was kam nach einer Wiederherstellung zurück?

Untersucht habe ich:
- beide Löschwege (`POST /api/me/delete`, Team-Löschung von Gruppenkonten);
- alle Fremdschlüssel auf `users`;
- Medien, Sitzungen, Tickets, Chat und Benachrichtigungen;
- Datenexport, Sicherungs- und Wiederherstellungsskripte;
- RLS und die Startreihenfolge.

| Datenart | Verhalten bei Löschung (unverändert) | Nach Einspielen einer **älteren** Sicherung – vor Phase 19 |
|---|---|---|
| Konto, Profil, Mitgliedschaften, Anmeldungen, Benachrichtigungen, Sitzungen | gelöscht (CASCADE) | **komplett zurück**, alte Sitzungen gültig |
| Tickets, Bestellungen, Weitergaben, Einlass | storniert, Personenbezug `NULL` | **wieder gültig und der Person zugeordnet** |
| Beiträge, Kommentare, Chatnachrichten des Kontos | Text bleibt, Verfasser `NULL` | wieder mit Verfasser |
| **selbst gelöschte** Beiträge, Kommentare, Chatnachrichten | Status `deleted`, Text geleert | **Text zurück** |
| offene Bild-Uploads des Kontos | blieben bis zur Hausmeisterfrist | zurück |
| Anmeldecodes, Registrierungstoken (mit Kontaktangabe) | nach 2 Tagen gelöscht (P18) | zurück, sofern in der Sicherung |
| Pilot-Einladungen (mit Adresse) | keine Löschfrist (offen seit P18) | zurück |

Es gab keinerlei Aufzeichnung über Löschungen. Nach einer Wiederherstellung hätte niemand gewusst, wen er erneut
löschen muss.

## 2. Architekturentscheidung (vor der Umsetzung festgelegt)

### 2.1 Anforderungen
1. Das Protokoll liegt **nicht** in der Datenbank, deren Sicherung eingespielt wird, und nicht im `pg_dump`.
2. Es enthält keine Kontaktdaten und keine Namen.
3. Es ist nur anhängbar, lückenlos und manipulationssicher.
4. Fehlt es oder ist es beschädigt, wird das **erkannt**, und dann wird weder gelöscht noch gestartet (fail-closed).
5. Es lässt sich selbst wiederherstellen.
6. Es funktioniert mit mehreren Instanzen.

### 2.2 Verglichene Möglichkeiten

| | A: eigenes Verzeichnis / Volume | B: unabhängiger PostgreSQL-Dienst | C: S3-Objektspeicher mit Versionierung + Objektsperre |
|---|---|---|---|
| Unabhängig von der Hauptdatenbank | ja (eigener Datenträger) | ja, wenn eigener Server/Anbieter | ja, am besten anderes Konto/anderer Anbieter |
| Schutz vor Veränderung | HMAC + Kette erkennen Änderungen; **Löschen des Endes** ist nicht erkennbar ohne Zeugen | wie A; zusätzlich Rechte, aber Admin kann alles | **Objektsperre COMPLIANCE**: niemand kann Einträge vor Fristende löschen/ersetzen; Überschreiben erzeugt nur neue Versionen |
| Wiederherstellbarkeit des Protokolls | eigene, nur anhängende Kopie nötig | eigene Sicherung nötig – **und die hat dasselbe Problem** (alte Sicherung = altes Protokoll) | Anbieter-Redundanz; versionsfest |
| Gleichzeitige Schreiber | `O_EXCL` beim Anlegen | Transaktionen | bedingtes Schreiben `If-None-Match: *` |
| Kosten | keine | zweiter DB-Dienst (≈ 10–30 €/Monat) | wenige KB → praktisch nur Grundgebühr |
| Betriebsaufwand | gering | hoch (zweite DB, Rollen, Sicherung, TLS) | gering (Bucket einmal einrichten) |

**Entscheidung:** eine Schnittstelle mit zwei Treibern.
- **C (S3) für Pilot und Betrieb**, Treiber `s3://`.
- **A (Verzeichnis) für Staging und Entwicklung**, Treiber `dir:`.

B verworfen: Das ist eine zweite Datenbank mit demselben Sicherungsproblem und doppeltem Betriebsaufwand, ohne
Schutz vor einem Administrator.

Anbieterunterstützung (offizielle Dokumentation, Stand Dezember 2026):
- **Scaleway:** Objektsperre im Modus COMPLIANCE ([Scaleway Object Lock](https://www.scaleway.com/en/docs/object-storage/how-to/use-object-lock/)).
  Bedingtes Schreiben mit `If-None-Match` und eine Bucket-Policy, die es erzwingt ([Scaleway Conditional writes](https://www.scaleway.com/en/docs/object-storage/api-cli/using-conditional-writes/)).
- **STACKIT:** Objektsperre (COMPLIANCE/GOVERNANCE, Projekt-Freischaltung nötig) ([STACKIT Object Lock](https://docs.stackit.cloud/products/storage/object-storage/basics/object-lock/)).
  Zu bedingtem Schreiben habe ich keine Angabe gefunden; **vor dem Pilot mit dem Test prüfen (extern)**.
- **OVHcloud:** Objektsperre ([OVHcloud Object Lock](https://docs.ovhcloud.com/de/guides/storage-and-backup/object-storage/s3-managing-object-lock)) und bedingtes Schreiben ([OVHcloud Conditional writes](https://docs.ovhcloud.com/en/guides/storage-and-backup/object-storage/s3-conditional-writes)).
- **AWS S3**, als Referenz für das Verhalten: [Conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html).

Empfehlung: Wenn die Datenbank bei STACKIT liegt (Empfehlung aus Phase 18), kommt das Löschprotokoll in einen
**Scaleway-Bucket** (andere Firma, anderes Konto). Ein Angreifer oder Fehler bei einem Anbieter trifft dann nicht
beide.

### 2.3 Aufbau

```
Löschen (Person/Team)                         Start jeder Instanz · stündlich · restore.sh
  │ 1 Advisory-Lock (Reihenfolge)                 │ Protokoll vollständig lesen und prüfen:
  │ 2 Eintrag ins EXTERNE Protokoll ──┐           │   lückenlos ab 1 · SHA-256-Kette · HMAC · Startanker
  │   (geht das nicht: 503, nichts    │           │ mit account_deletions dieser DB vergleichen
  │    gelöscht)                      │           │   (fremdes/leeres/verkürztes Protokoll → Abbruch)
  │ 3 Löschung in der DB              │           │ fehlende Einträge anwenden (gleiche Löschregeln)
  │ 4 account_deletions: angewandt    │           │ Selbstprüfung: kein gelöschtes Konto mehr da
  ▼                                   ▼           ▼ erst dann Anfragen annehmen
PostgreSQL (wird gesichert)      Löschprotokoll (wird NICHT mit der DB gesichert)
```

**Eintrag** (eine Datei bzw. ein Objekt je Eintrag, `000000000042.json`, nur neu anlegbar):
`{v, seq, kind: genesis|account|content, account, ref?, role, by: self|team, at, prev, mac}`.
- `account` ist die interne, zufällige Konto-ID (UUID), also ein Pseudonym.
- `ref` gibt es nur bei eigenen Inhalten (`post:…`, `comment:…`, `chat:<nr>`).
- **Keine** E-Mail, kein Name, kein Text, keine IP-Adresse (getestet).

**Startanker** (Eintrag 1): eine zufällige Protokoll-Kennung. Jede Datenbank, die das Protokoll benutzt hat, kennt
seinen Hash. Ein leeres, neu angelegtes oder fremdes Protokoll fällt deshalb sofort auf, auch zusammen mit einer
alten Sicherung.

**Schlüssel:** `CIRUNO_DELETION_LOG_KEY`, mindestens 32 Zeichen, getrennt vom Serverschlüssel. Im Betrieb Pflicht.

**Zeuge gegen ein abgeschnittenes Ende:** Jede Instanz schreibt beim Start und stündlich
`{"event":"deletion_log_checked","entries":N,"last":…}` ins zentrale Log. `restore.sh` verlangt diese Zahl und
bricht ab, wenn das Protokoll kürzer ist.

**S3-Treiber:**
- liest je Eintrag die **älteste** Version;
- ein Überschreiben (neue Version) oder ein Löschmarker ändert nichts, sondern löst einen Alarm im Log aus
  (`deletion_log_overwrite_detected`);
- schreibt nur mit `If-None-Match: *`, SigV4, nur https.

## 3. Warum es auch bei alten Sicherungen funktioniert

1. Das Protokoll liegt außerhalb der Datenbank und ist nicht Teil des `pg_dump`. Eine alte Sicherung macht es
   **nicht** alt.
2. Die eingespielte Datenbank kennt in `account_deletions` nur die Einträge bis zu ihrem Zeitpunkt. Alle späteren
   wendet der Abgleich an, **bevor** eine Instanz Anfragen annimmt.
3. Der Abgleich ist idempotent:
   - doppelte Einträge, wiederholte Wiederherstellungen und Neustarts sind unschädlich;
   - ein neu registriertes Konto mit derselben Adresse hat eine neue ID und ist nicht betroffen.
4. Jeder Fehler beim Prüfen führt dazu, dass die Instanz **nicht startet**. Eine Datenbank mit offenen Löschungen
   wird nie erreichbar. `restore.sh` gibt den Zugang erst nach `status ok` frei.
5. Nach einer Wiederherstellung (`apply --after-restore`):
   - Alle Sitzungen, Anmeldecodes und Registrierungstoken werden ungültig.
   - Offene Pilot-, Mitarbeits-, Community- und Veranstaltungs-Einladungen werden widerrufen.
   - Die Sicherung kann Zugänge enthalten, die längst beendet waren.

## 4. Umgesetzt (Dateien)

| Datei | Inhalt |
|---|---|
| `server/deletion-log.js` *(neu)* | Protokoll: Treiber `dir:`/`s3:`, Kette, HMAC, Startanker, gleichzeitige Schreiber, Prüfung |
| `server/modules/deletions.js` *(neu)* | Protokollieren vor dem Löschen (fail-closed 503), Abgleich, Selbstprüfung, Invalidierung nach Wiederherstellung, Inhalts-Löschregeln je Modul |
| `server/migrations/019_account_deletions.sql` *(neu)* | angewandte Einträge je Datenbank (nur System, RLS) |
| `server/api.js` | beide Löschwege über das Protokoll; Abgleich vor der ersten Anfrage und stündlich; Zeugen-Logzeile |
| `server/modules/social.js`, `chat.js` | eigene Beitrags-, Kommentar- und Chatlöschung über das Protokoll, mit idempotenten Wiederholungsregeln |
| `server/config.js` | `CIRUNO_DELETION_LOG`, `…_KEY(_FILE)`, `…_S3_*`; Pflicht im Betrieb, S3 nur https |
| `server.js` | Verbindungen schließen, wenn der Start scheitert (vorher blieben Pool und Echtzeit-Verbindung offen) |
| `scripts/deletion-log.js` *(neu)* | `verify`, `status`, `apply --after-restore`; Exit-Code 2 bei Protokollfehlern |
| `deploy/staging/restore.sh` *(neu)* | Wiederherstellung in 7 Schritten mit Sperre, Zeugenprüfung und Abbruch |
| `deploy/staging/compose.yaml`, `init-secrets.sh`, `prototype/Dockerfile` | Volume `deletionlog`, Schlüssel als Docker-Secret, Einhängepunkt |
| `.env.example` | Phase-19-Abschnitt |
| Tests | `test/phase19-deletion-log.test.js` *(neu, 16 Tests)*; Testhilfe: ein Protokoll je Datenbank; Vorlagen für den Betriebsmodus und `backup.test.js`/`realtime.test.js` ergänzt (keine Prüfung entfernt oder abgeschwächt) |
| Doku | `21_…` (Abschnitt 3 neu, Tabelle, Abschnitt 6), `20_…` Abschnitt 6, `17_…` Abschnitt 8, `06_PILOT_CHECKLISTE.md` Abschnitt D |

## 5. Tests

Neue Tests in `phase19-deletion-log.test.js`. Alle laufen mit echtem `pg_dump`/`pg_restore` in neue Datenbanken und
einer App-Rolle unter RLS.

| Szenario aus dem Auftrag | Test | Ergebnis |
|---|---|---|
| Konto löschen, unmittelbar danach wiederherstellen | „Alte Sicherung …“ (Sicherung vorher **und** unmittelbar nachher) | bestanden |
| löschen, mehrere Sicherungen, alte einspielen | „Mehrere Sicherungen …“ (b0, b1, b2; 4 Personen + 1 Team-Löschung) | bestanden |
| mehrere Konten | ebd. | bestanden |
| Wiederherstellung mehrfach hintereinander | ebd. (b0 zweimal, jeder Stand neu gestartet: 0 erneut angewandt) | bestanden |
| Protokoll nicht erreichbar | „nicht erreichbar“ (503, Konto unverändert, Sitzung gültig; Start verweigert) | bestanden |
| Protokoll beschädigt | „beschädigt …“ (verändert, kein JSON, getauschter Eintrag, falscher Schlüssel) | bestanden |
| Protokoll unvollständig | ebd. (Lücke in der Mitte, Ende fehlt, aber DB kennt es; leer) | bestanden |
| wiederholte Löschung desselben Kontos | „Grundlage“ (2. Anfrage 401), „Protokoll allein“ (Doppeleintrag) | bestanden |
| parallele Lösch- und Wiederherstellungsvorgänge | „Gleichzeitig …“ (8 Löschungen über 2 Instanzen + 3 Abgleiche parallel); „Protokoll allein“ (20 Schreiber ohne Sperre) | bestanden |
| Wiederherstellung ohne gültiges Protokoll | „ohne gültiges Protokoll“ (leer/beschädigt mit alter Sicherung) | bestanden |
| Tickets, Chat, Benachrichtigungen, Bilder, Sitzungen | „Löschregeln nach Abgleich“ | bestanden |
| *zusätzlich:* Eintrag geschrieben, DB-Transaktion gescheitert | wird beim nächsten Abgleich nachgeholt; neues Konto mit gleicher Adresse bleibt | bestanden |
| *zusätzlich:* eigene Inhalte | Beitrag, Kommentar, Chatnachricht bleiben nach alter Sicherung gelöscht | bestanden |
| *zusätzlich:* Betriebsskript | `status` ≠ ok nach Wiederherstellung ohne Abgleich (Exit 2), `apply`, beschädigt → Exit 2 | bestanden |
| *zusätzlich:* S3 | gegen lokalen S3-Testserver (moto 5.2.7, Versionierung + Objektsperre COMPLIANCE): bedingtes Schreiben, Gleichzeitigkeit, Überschreiben/Löschmarker ignoriert, App startet mit S3 | bestanden (Anbieter: **extern**) |
| *zusätzlich:* gefälschter, korrekt verketteter Eintrag | wird abgelehnt, das Zielkonto bleibt (nur die Signatur schützt davor) | bestanden |
| *zusätzlich:* Selbstprüfung | ein bereits gelöschtes Konto taucht wieder auf → Start verweigert | bestanden |
| *zusätzlich:* Konfiguration | Pflicht im Betrieb, eigener Schlüssel ≥ 32, nur `dir:`/`s3://`, S3 nur https | bestanden |

### Docker-Probe mit `restore.sh` (Staging-Stack: PostgreSQL 16, 2 Instanzen, Caddy)

Testdaten: drei Probekonten. Sicherung B0, dann Konto A gelöscht, Sicherung B1, dann Konto B gelöscht.

| Lauf | Ergebnis |
|---|---|
| B0 einspielen | A und B gelöscht, C da, alle Sitzungen ungültig, 10 s. **Dabei Fehler gefunden:** `status` las als App-Rolle ohne System-Kontext (0 Einträge) und lieferte keinen Fehlercode. Behoben, Test ergänzt. |
| B1 einspielen | B nachträglich gelöscht, `status ok`, 11 s |
| Protokolleintrag verändert | Abbruch in Schritt 2, Zugang gesperrt, Datenbank unberührt; Instanz verweigert den Start; nach Reparatur Zugang wieder 200 |
| **letzter Eintrag entfernt** (ohne Zeugen) | **nicht erkannt → Konto B war wieder da.** Erst nach Rückkehr des Eintrags holte ein Neustart die Löschung nach. **Daraufhin den Zeugen eingebaut** (Abschnitt 2.3). |
| letzter Eintrag entfernt, `restore.sh <dump> 3` | Abbruch („2 Einträge, erwartet mindestens 3“), Zugang gesperrt, nichts umbenannt |
| vollständig, `restore.sh <dump> 3` | `ok`, 10 s, Zugang 200 |
| Abbruchmeldung des Skripts | erschien zunächst nicht (`trap ERR` ohne `set -E`); behoben |

Danach habe ich Stack, Volumes, Wegwerf-Geheimnisse, Probe-Sicherungen und das Image entfernt.

### Regression und Gegenproben
Alle Ergebnisse stammen vom selben Code-Stand (Hash `3d89881a1f2b94b3` über `server/`, `src/`, `scripts/`,
`server.js`, `package.json`, vor und nach dem Lauf gleich). Danach habe ich nur noch die Testdatei um zwei Tests
ergänzt; der Code-Hash blieb gleich.

| Suite | Ergebnis |
|---|---|
| `npm test` (API, Sicherheit, Migrationen, Backup, Echtzeit, Phase 10–19; mit S3-Testserver) | **213/213**, 0 übersprungen |
| Phase 19 nach den zwei Zusatztests | **16/16** (damit `npm test` jetzt 215) |
| Last (`test:load`) | 1/1 |
| Skalierung (`test:scale`, 2 Prozesse) | 2/2 |
| Browser, 14 Suiten (Chromium, mobil + Desktop) | **208/208**: Basis 28, Prüfung 26, Communities 10, Veranstaltungen 14, Gemeinden 13, Organisationen 14, Angebote 13, Social 13, Tickets 19, Chat 18, P14 6, P15 12, P16 10, P17 12 |

Hinweis: Mein Regressionsskript rief die Basis-Browsersuite unter einem falschen Namen auf (`test:e2e:e2e`), und zwar
schon in Phase 18. Sie ist dort also nicht gelaufen, obwohl ich das im Phase-18-Bericht mitgezählt hatte. Jetzt
habe ich sie direkt ausgeführt: 28/28.

**Gegenproben.** Jeweils einen Fehler eingebaut, und zwar in einer **Kopie** des Projekts; im Arbeitsstand selbst
habe ich nichts verändert. Danach die Kopie bytegleich zurückgesetzt und mit `diff -r` gegen den Arbeitsstand
geprüft.

| Eingebauter Fehler | erkannt von |
|---|---|
| S1 Löschung ohne Protokolleintrag | 10 Tests |
| S2 kein Abgleich beim Start | 10+ Tests |
| S3 Kettenprüfung entfernt | „beschädigt …“ |
| S4 Signaturprüfung entfernt | „beschädigt …“, „Gefälschter Eintrag“. Zuerst hatte ich die Gegenprobe falsch gebaut (Operator-Vorrang), danach richtig wiederholt. |
| S5 keine Invalidierung nach Wiederherstellung | „Löschregeln nach Abgleich“ |
| S6 Selbstprüfung entfernt | **zuerst von keinem Test erkannt** → Test „Selbstprüfung“ ergänzt, jetzt erkannt |
| S7 `status` meldet immer ok | „Betriebsskript“ |


## 6. Was weiterhin wiederhergestellt werden kann (Restrisiken)

1. **Ende des Protokolls abgeschnitten** (Verzeichnis-Treiber):
   - Mit dem Zeugen fällt das bei `restore.sh` auf, aber nur, wenn die zentrale Logzeile vorhanden ist und
     jemand die Zahl richtig überträgt.
   - Der automatische Start einer Instanz prüft den Zeugen **nicht**. Er kennt ihn nicht.
   - Mit S3 + Objektsperre ist ein Abschneiden nicht möglich. Deshalb gehört S3 in den Betrieb.
2. **Datenbank und Protokoll gleichzeitig verloren** und das Protokoll aus einer alten Kopie zurückgeholt: Die
   jüngsten Löschungen fehlen. Gegenmittel: S3 mit Anbieter-Redundanz, Objektsperre, getrenntes Konto.
3. **Moderationsentfernungen** (90-Tage-Aufbewahrung für Einsprüche) stehen nicht im Protokoll. Mit einer Sicherung
   von vor der Entfernung sind sie wieder sichtbar und müssen neu entfernt werden. Bewusst so gelassen; das ist eine
   Entscheidung der Moderation, keine Löschung auf Wunsch der Person (**offen**, ggf. erweitern).
4. **Bearbeitungen** (Profil, Texte, Sichtbarkeit, Einstellungen) nach dem Sicherungszeitpunkt gehen verloren. Alte
   Fassungen kommen zurück. Das betrifft auch zurückgenommene Einwilligungen (**offen, R**).
5. **Offene Weitergabe-Links für Tickets** und Einladungslinks werden nach der Wiederherstellung widerrufen, nicht
   aber Weitergaben, die in der Sicherung als offen und gültig stehen und von noch bestehenden Konten stammen.
   Ticket-Weitergaben gelöschter Konten werden storniert.
6. **Rückfallebene** `ciruno_staging_vor_restore_*`: Sie enthält alle Daten bis zur Wiederherstellung und muss nach
   der Prüfung gelöscht werden. Das Skript sagt das, erzwingt es aber nicht.
7. **Sicherungen selbst** enthalten gelöschte Daten bis zum Ende ihrer Aufbewahrung. Die Fristen sind **R**.
8. **Server- und Proxy-Logs** sowie Daten beim Mailanbieter sind nicht Teil des Protokolls.
9. Die **S3-Unterstützung** ist nur gegen einen lokalen Testserver geprüft, nicht gegen Scaleway oder STACKIT
   (**extern**).

## 7. Offene Entscheidungen und rechtliche Fragen

| | Frage | Art |
|---|---|---|
| 1 | Speicher für das Protokoll im Betrieb: Scaleway-Bucket (Empfehlung) oder Bucket beim DB-Anbieter | Entscheidung, **extern** |
| 2 | Aufbewahrungsfrist des Protokolls (mindestens Laufzeit der ältesten einspielbaren Sicherung); danach Bereinigung (Funktion offen) | **R** |
| 3 | Rechtsgrundlage für das Protokoll selbst (pseudonyme ID + Zeitpunkt), Art. 17 Abs. 3 / Art. 6 Abs. 1 lit. c/f | **R** |
| 4 | Hinweis in der Datenschutzerklärung: „Löschungen werden spätestens bei einer Wiederherstellung auch für Sicherungen wirksam“ | **R** |
| 5 | Sollen Moderationsentfernungen ebenfalls protokolliert werden? | Entscheidung |
| 6 | Fristen: Sicherungen, Logs, `pilot_invites`, `mail_deliveries` (seit P18 offen) | **R** |
| 7 | Wer verwahrt `CIRUNO_DELETION_LOG_KEY` (zwei Personen)? | Organisation |

## 8. Sicherung

- **Endstand:** `/root/SENCON-Sicherungen/ciruno-phase19-final-20261226-2242.tar.gz`, Prüfsumme in `.sha256` daneben.
- Zwischenstand vor der Aufräumkorrektur der Tests: `/root/SENCON-Sicherungen/ciruno-phase19-loeschprotokoll-20261226-2238.tar.gz`.
- Geprüft: Prüfsumme OK; entpackt identisch mit dem Arbeitsstand; keine `.env`, keine Schlüssel und keine
  Staging-Geheimnisse; `.env.example` enthalten; `npm ci` ok; alle 19 Migrationen auf einer leeren Datenbank;
  Phase-19-, RLS- und Backup-Tests auf dem entpackten Stand bestanden.
- Endstand der Tests: `npm test` **214 bestanden, 0 fehlgeschlagen, 1 übersprungen**. Übersprungen wurde der S3-Test,
  weil der lokale S3-Testserver da schon beendet war; vorher bestanden (16/16).
- Code-Hash unverändert `3d89881a1f2b94b3`.
- Die Tests hinterlassen keine Protokollordner mehr in `/tmp`. Vorher waren es 999; ich habe sie gelöscht.
