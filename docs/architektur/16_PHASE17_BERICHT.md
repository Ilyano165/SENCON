# 16 – Phase 17: Technische Betriebsprobe und Pilotfreigabe

Stand: 24.12.2026.

- **Git:** Der letzte Commit ist weiterhin `3a127e7`. Alles aus den Phasen 5 bis 17 liegt **lokal und unversioniert** vor. Es wurde nichts committet und nichts gepusht.
- **Sicherung vor Beginn:** `/root/SENCON-Sicherungen/ciruno-vor-phase17-20261224-1005.tar.gz` (geprüft).

---

## 1. Kurzfassung

**Technisch** ist CIRUNO für einen geschlossenen Pilot mit eingeladenen Erwachsenen **so weit, wie es ohne Server, Domain und echte Geräte geht.** Freigeben kann ich ihn **nicht**. Es fehlen Dinge, die nur außerhalb des Codes erledigt werden können:
- Hoster und AV-Verträge;
- Domain, TLS und E-Mail-DNS;
- echte Kontakt- und Rechtsangaben;
- eine rechtliche Prüfung der Texte;
- der iPhone-Test auf echten Geräten.

In Abschnitt 3 stehen **neun echte Fehler (F2–F10)** und eine reine Zusatzabsicherung (F1). Sicherheitsrelevant sind davon vier: F3, F5, F8, F9. Jeder Fehler ist durch einen neuen Test abgedeckt. Die Gegenproben in Abschnitt 11 zeigen, welche Tests einen wieder eingebauten Fehler tatsächlich erkennen.

## 2. Bestandsaufnahme (§1)

| Bereich | Befund |
|---|---|
| Git | 1 Commit (`3a127e7`). Unversionierte Änderungen aus den Phasen 5–17, Liste im Sicherungsprotokoll |
| Migrationen | 001–018, lückenlos, Prüfsummen unverändert. Leere Datenbank → 18 angewendet; zweiter Lauf → 0 |
| Pilot-Einladungen | eine Adresse je Einladung, einmalig, 1–30 Tage gültig, widerrufbar; ausschließlich **E-Mail-gebunden** (es gibt keinen Einladungscode, der erraten werden könnte) |
| RLS | 78 Tabellen, 71 mit RLS, 132 Policies. Die 7 Ausnahmen sind begründet und durch einen Test festgeschrieben (`08_DATENBANKRECHTE.md`) |
| Kontakt/Rechtstexte | sechs Rechtsseiten mit erkennbaren Platzhaltern. Im Betrieb startet der Server ohne echte Kontaktangaben nicht |
| Vorschau-Sperre | Vorschauseiten zeigen im Betrieb „In Vorbereitung“ (`e2e-phase16`) |
| Sicherung | bis Phase 16 nur als Ablauf beschrieben und mit Superuser-Rechten erprobt; jetzt vollständig mit eingeschränkten Rollen und TLS (Abschnitt 5) |

**Korrektur einer früheren Aussage:** `13_PILOT_KONZEPT.md` behauptete, nicht Eingeladene bekämen „gar keinen Code“. Das stimmt nicht und ist berichtigt.
- Einen Code bekommt jede Adresse. Das ist gewollt: So verrät die Anmeldung nicht, welche Adressen eingeladen sind.
- Gesperrt wird bei der Bestätigung (`verify`, 403) und noch einmal bei der Registrierung.

## 3. Gefundene und behobene Fehler

| # | Fehler | Folge | Behebung | Test (Gegenprobe gegen den alten Code) |
|---|---|---|---|---|
| F1 | *(Korrigiert nach der Gegenprobe: **kein ausnutzbarer Fehler**.)* Die Code-Prüfung las den Versuchszähler ohne Zeilensperre | Keine: Jede Anfrage läuft in einer SERIALIZABLE-Transaktion; gleichzeitige Zählerstände werden dadurch abgebrochen und nacheinander wiederholt. Die Gegenprobe ohne Sperre bleibt grün | Zusätzlich `FOR UPDATE`, damit der Schutz nicht allein an der Isolationsstufe hängt | 40 parallel → höchstens 4 „falsch“, Rest 429 (schützt gegen beide Ursachen; erkennt das Fehlen der Sperre allein **nicht**) |
| F2 | **Registrierungs-Token** wurde erst gelesen, dann als benutzt markiert | Theoretisch zwei Konten mit einem Token; in der Praxis verhinderte das die Eindeutigkeit der Adresse, aber nur zufällig | Ein atomares `UPDATE … RETURNING` | 10 parallel → genau 1 Konto |
| F3 | **Mail vor dem Speichern:** Code- und Einladungs-Mails wurden innerhalb der Transaktion verschickt | Bei Wiederholungen gingen Mails mit Codes hinaus, die nie gespeichert wurden (28 Mails für 20 Anforderungen) | Erst speichern, dann senden | Anzahl Code-Mails = gespeicherte Codes; der Code der letzten Mail funktioniert |
| F4 | **`npm run db:migrate`** verwendete die App-Verbindung | Bei korrekt eingeschränkter App-Rolle scheiterte die Migration („permission denied for schema public“). Das wäre am ersten Betriebstag aufgefallen | Nutzt die Migrationsverbindung und vergibt die Rechte der App-Rolle | Skript an leerer Datenbank mit getrennten Rollen |
| F5 | **Keine Sicherheits-Kopfzeilen** für die Web-App (CSP, Einbettungsschutz) | Clickjacking möglich; eingeschleustes Skript wäre nicht zusätzlich gebremst worden | CSP, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS im https-Betrieb | `phase17-auth`, `e2e-phase17`; alle Browser-Suiten ohne CSP-Meldung |
| F6 | **Echtzeit-Wiederverbindung** verdoppelte ihre Versuche bei jedem Ausfall | Bei Datenbankausfall bis zu 14 Versuche in 7,5 s und Log-Flut | Ein einziger Zeitplaner mit wachsender Wartezeit (bis 30 s), ein Logeintrag pro Minute | 2–4 Versuche in 7,5 s, genau 1 Logzeile |
| F7 | **Team-Konto mit Beispieladresse** (`team@ciruno.example`) ließ sich im Betrieb anlegen; Beispieldomains wurden auch als Absender und öffentliche Adresse angenommen | Pilot mit nicht zustellbaren Adressen | Start und Skript lehnen Beispieldomains im Betrieb ab | `phase17-auth` |
| F8 | **Begrenzungen zählten hinter einem Proxy die Proxy-Adresse** | Alle Personen hätten sich ein gemeinsames Limit geteilt; ein Angreifer hätte den Pilot für alle gesperrt | `CIRUNO_TRUST_PROXY=<n>`: nur der n-te Eintrag von rechts in `X-Forwarded-For`. Ohne Proxy wird die Kopfzeile ignoriert, sie ist also nicht fälschbar | `phase17-auth` |
| F9 | **Code-Bestätigung ohne Begrenzung je IP** (nur je Adresse) | Massenhaftes Raten über viele Adressen | 120 Bestätigungen je IP und Stunde, in der Datenbank gezählt, gilt für alle Instanzen | `phase17-auth` |
| F10 | **Leiste „Person · Anbieter · Team“ im Pilotbetrieb** (Überbleibsel aus dem Klick-Prototyp, im Screenshot der Betriebsprobe entdeckt) | Testpersonen sahen Bereiche, die sie nicht nutzen dürfen, und das Wort „Testversion“ | Im Betrieb: „Pilot“, dazu nur die Bereiche der angemeldeten Person | `e2e-phase17` (10 Prüfungen, mobil und Desktop) |

## 4. Sicherheit der Pilotregistrierung (§2) – Prüfliste

| Anforderung | Ergebnis | Nachweis |
|---|---|---|
| Codes sicher erzeugt, nur gehasht gespeichert | ✔ Anmeldecodes `crypto.randomInt`, gespeichert als HMAC; Registrierungs- und Sitzungstoken 32 Byte, gespeichert als SHA-256 | Test „Geheimnisse“ |
| Codes nicht in Logs oder Fehlermeldungen | ✔ weder in Antworten noch in Server-Logs noch in `mail_deliveries` | dto. |
| Abgelaufen/widerrufen unbrauchbar | ✔ | `phase16-pilot` |
| Parallele Registrierungen erzeugen keine doppelten Konten | ✔ (F2) | Test „Token-Wettlauf“ |
| Alle Registrierungswege mit derselben Prüfung | ✔ Konten entstehen nur an drei Stellen im Code. (1) `register`: Pilotprüfung bei `verify` und `register`, Einladung wird in derselben Transaktion verbraucht. (2) Beispieldaten: nur in der Entwicklung, im Betrieb Startverbot. (3) `scripts/team-account.js`: Betriebswerkzeug mit Eigentümerverbindung, nur Team-Konten | Codesuche nach `INSERT INTO users` |
| E-Mail-Normalisierung | ✔ Kleinschreibung und Leerzeichen entfernt, überall gleich; 20 Anforderungen in gemischter Schreibweise ergeben dasselbe Konto und genau 5 Codes | Test „Normalisierung“ |
| Datenbankgestützte Begrenzungen | ✔ je Adresse 5 Codes/h, 5 Versuche je Code; je IP 60 Code-Anforderungen/h und 120 Bestätigungen/h. Tabelle `rate_limit_hits`, gilt für alle Instanzen | Tests |
| Keine internen Informationen in Fehlern | ✔ allgemeine Meldung und Fehlercode; kein SQL, kein Stacktrace, kein Passwort (auch nicht bei Migrationsfehlern) | Tests |

Neue automatische Prüfungen: `test/phase17-auth.test.js` (15 Tests) und `test/e2e-phase17.mjs` (10 Browser-Prüfungen).

## 5. Betriebsprobe auf einem frischen System (§3, §5)

**Aufbau:**
- Projektstand als Archiv entpackt, eigene Datenbank.
- Rollen `…_owner` (Eigentümerin) und `…_app` (NOSUPERUSER, NOBYPASSRLS), zufällige Passwörter.
- TLS zur Datenbank, `NODE_ENV=production`, Pilotmodus `nur-einladungen`.

| Prüfung | Ergebnis |
|---|---|
| Migrationen auf leerer Datenbank (`db:migrate`, getrennte Rollen) | ✔ 18 angewendet, Rechte vergeben; zweiter Lauf ohne Änderung |
| Startsperren (Allowlist fehlt, Beispieldaten, Kontakt fehlt, DB ohne TLS, öffentlich ohne Bestätigung, Entwicklungsversand, Proxy-Wert ungültig, Beispieldomain) | ✔ alle 8 verweigern den Start mit verständlicher Meldung |
| Betrieb ohne Mailanbieter | ✔ ehrliche Meldung „Versand noch nicht eingerichtet“ (Screenshot), **keine** vorgetäuschte Zustellung |
| `robots.txt`, Entwicklungs-Postfach | ✔ `Disallow: /`; `/api/dev/outbox` → 404 |
| 26 Kernabläufe mit der eingeschränkten Rolle: Team-Anmeldung, Einladung, nicht Eingeladene abgewiesen, Registrierung, Community, Bild-Upload, Beitrag, Beitritt, Kommentar, Reaktion, private Veranstaltung, Ticketart, Veröffentlichen, Einladung, Annahme, Bestellung, QR, Prüfung, Einlass, zweiter Einlass abgewiesen, Benachrichtigung, Datenexport | ✔ 26/26 |
| Prozess hart beendet (`kill -9`) | ✔ nach 0,43 s wieder erreichbar, Sitzungen gültig |
| PostgreSQL-Neustart | ✔ Anfragen laufen weiter |
| PostgreSQL 6 s weg | ✔ 503 „gerade nicht erreichbar“, Einlass lässt niemanden ein, danach von selbst wieder 200 |
| Sicherung als Eigentümerin (`pg_dump -Fc`, TLS) | ✔ 459 KB, Prüfsumme festgehalten |
| Sicherung als App-Rolle | ✔ bricht laut ab (RLS). Das ist gewollt: Es entstehen keine stillen Teilsicherungen |
| Wiederherstellung in eine **neue** Datenbank (`--single-transaction --exit-on-error`) | ✔ ohne Fehler, 0,6 s |
| Vergleich Original ↔ Kopie | ✔ 18 Migrationen, 198 Indizes, 445 Constraints, 35 Trigger, 38 Funktionen, 78 RLS-Tabellen, 132 Policies; Zeilenzahl und Prüfsumme **jeder Tabelle** identisch. Einzige Abweichung: andere Klammerung eines CHECK-Ausdrucks (inhaltlich gleich) |
| App auf der Kopie (10 Prüfungen) | ✔ alte Sitzung gültig, alter QR-Code als „bereits eingelassen“ erkannt, Bild byte-gleich, Beiträge und Einladungen vorhanden, fremde Daten 404, anonym 401, Export, neue Anmeldung |
| Kopie mit falschem `SENCON_SECRET` | ✔ Start verweigert |
| Kopie vor `db:migrate` | App-Rolle ohne Rechte. Das ist jetzt als Schritt 3 der Wiederherstellung dokumentiert |

**Was die Sicherung nicht enthält:**
- Rollen;
- `SENCON_SECRET`;
- Umgebungsdatei;
- Bilder im Modus `filesystem` (im Pilot nicht verwendet; Wiederherstellung **nicht erprobt**);
- Logs;
- Mails beim Anbieter.

**Datenschutzfolge einer Wiederherstellung:** Konten, die seit der Sicherung gelöscht wurden, kommen zurück und müssen erneut gelöscht werden. Details in `17_BETRIEBSANLEITUNG.md` Abschnitt 8.

**Nicht geprüft:** echte TLS-Zertifikate und eine echte Domain (Caddy, Let's Encrypt), der Hoster, die PITR des Hosters und ein Neustart des ganzen Servers. Das geht erst mit gebuchtem Server.

## 6. E-Mail (§4)

**Vorbereitet, nicht aktiviert:**
- DNS-Prüfung für SPF, DKIM und DMARC.
- Abgesicherter Einzel-Testversand. Er verweigert ohne Freigabe-Angabe, ohne Anbieter, an Beispieldomains und an mehr als einen Empfänger.
- Testplan M1–M8 in `17_BETRIEBSANLEITUNG.md` Abschnitt 7.

**Quellen:**
- SPF-Zusatz `include:_spf.tem.scaleway.com` laut Scaleway-Dokumentation.
- Den DKIM-Namen zeigt die Scaleway-Konsole nach dem Hinzufügen der Domain. Er wird **nicht** geraten und muss angegeben werden.

Es wurde **keine E-Mail an eine echte Person** versendet.

**Offen:** Bounce- und Beschwerde-Webhooks des Anbieters.

## 7. iPhone (§6)

**Kein Punkt wurde auf einem echten iPhone getestet.** Hier gibt es nur Chromium, und Chromium mit Handy-Fenstergröße gilt ausdrücklich **nicht** als Safari-Test.

Der Testplan `11_IPHONE_TESTPLAN.md` ist auf 55 Prüfpunkte erweitert:
- Einladung, Abmeldung, Kommentare, Benachrichtigungen, Kontolöschung;
- Tastatur, Dialoge, Scrollen, Bildschirmgrößen;
- eine CSP-Kontrolle in Safari;
- dazu ein Protokollbogen und ein Ablauf für einen Testtag von etwa 3 Stunden.

## 8. Freigabematrix (§7)

Legende:
- **B** bestanden (hier technisch getestet)
- **NB** nicht bestanden
- **NG** nicht getestet
- **EXT** externe Einrichtung erforderlich
- **RECHT** rechtliche Prüfung erforderlich

| Bereich | Punkt | B | NB | NG | EXT | RECHT |
|---|---|:-:|:-:|:-:|:-:|:-:|
| Registrierung | Einladung, Pilot-Sperre, Normalisierung, Parallelität, Begrenzungen, Geheimnisse | ● | | | | |
| Registrierung | Code-Mail kommt bei echten Postfächern an, nicht im Spam | | | ● | ● | |
| Datenbank | Migrationen leer/Upgrade/idempotent, eingeschränkte Rollen, RLS | ● | | | | |
| Datenbank | Verwaltete PostgreSQL beim Hoster, `verify-full` mit Hoster-Zertifikat | | | ● | ● | |
| Sicherung | Sicherung und Wiederherstellung mit Vergleich, App auf Kopie | ● | | | | |
| Sicherung | Tägliche Sicherung, PITR, zweiter Standort, monatlicher Test | | | ● | ● | |
| Sicherung | Bilder im Modus `filesystem` | | | ● | | |
| Betrieb | Startsperren, Absturz, DB-Neustart, DB-Ausfall | ● | | | | |
| Betrieb | TLS-Zertifikat, Domain, Reverse Proxy, Neustart des Servers | | | ● | ● | |
| Betrieb | Monitoring und Alarme | | | ● | ● | |
| Web-App | Sicherheits-Kopfzeilen, keine Testleiste im Pilot | ● | | | | |
| Web-App | Alle Abläufe in Chromium mobil und Desktop (14 Browser-Suiten) | ● | | | | |
| Web-App | **Safari auf echtem iPhone** (55 Punkte) | | | ● | | |
| Tickets | Bestellen, QR, Einlass, Doppel-Einlass, gleichzeitige Scans, Netzabbruch | ● | | | | |
| Tickets | Kamera-Scan auf echten Geräten | | | ● | | |
| E-Mail | Schnittstelle, Wiederholungen, Protokoll ohne Personendaten, Testversand-Sperre | ● | | | | |
| E-Mail | Anbieterkonto, Domain, SPF/DKIM/DMARC, erster Versand M1–M8 | | | ● | ● | |
| E-Mail | AV-Vertrag mit Anbieter | | | | ● | ● |
| Hosting | Hoster in der EU, AV-Vertrag | | | | ● | ● |
| Recht | Impressum, Datenschutzerklärung, Nutzungsbedingungen (Platzhalter) | | | | ● | ● |
| Recht | Aufbewahrungsfristen, Umgang mit gelöschten Konten nach Wiederherstellung | | | | | ● |
| Recht | Einwilligung der Testpersonen zum Pilot | | | | ● | ● |
| Kontakt | Echte Telefonnummer, Servicezeiten, Kontakt-E-Mail | | | | ● | |
| Organisation | Notfall-Verantwortliche, Bereitschaft, Moderation im Pilot (`13_PILOT_KONZEPT.md`) | | | | ● | |

**Kein Punkt steht auf „nicht bestanden“.** Alles, was hier testbar war, ist grün. Das ist aber kein Freibrief: Die Spalten NG, EXT und RECHT enthalten die eigentlichen Hürden.

## 9. Ehrliche Einschätzung

**Bereit für einen geschlossenen Pilot?** Technisch **ja, unter Bedingungen**. Organisatorisch und rechtlich **noch nicht**.

Fünf Punkte müssen vor dem ersten Gast erledigt sein:
1. Server bei einem EU-Hoster mit AV-Vertrag. Danach diese Betriebsanleitung dort einmal vollständig durchspielen, **einschließlich Wiederherstellung**.
2. E-Mail-Anbieter mit Domain und DNS; Testplan M1–M8 bestanden.
3. Echte Kontaktangaben, eine verantwortliche Stelle und rechtlich geprüfte Texte. Die Platzhalter bleiben, bis sie vorliegen.
4. iPhone-Test auf zwei echten Geräten, Blocker-Punkte A1, A6, E3, E6, E7, E8, E9 bestanden.
5. Benannte Personen für Bereitschaft, Moderation und Datenschutz.

**Risiken, die auch dann bleiben:**
- Ein Lasttest auf der Zielumgebung fehlt (lokal gemessen in Phase 12/13).
- Bounces werden nicht automatisch ausgewertet.
- Es gibt keine Push-Mitteilungen.
- Der gesamte Arbeitsstand ist **nicht versioniert**. Ein Verlust des Containers wäre nur über die lokalen Sicherungen auffangbar. Dringende Empfehlung: einen Commit freigeben, sobald Sie den Stand prüfen konnten.

## 10. Tests auf dem Endstand

Alle Zahlen stammen aus einem einzigen Lauf auf demselben Code-Stand. Die Prüfsumme über `server/`, `src/`, `scripts/`, `server.js` und `package.json` steht in Abschnitt 11.

| Suite | Ergebnis |
|---|---|
| `npm test` (API, Sicherheit, RLS, Migrationen, Wiederherstellung, Pilot, E-Mail, Phase 17) | **192 / 192** |
| Lasttest `test:load` | 1 / 1 |
| Skalierung `test:scale` (zwei Instanzen) | 2 / 2 |
| Browser e2e | 28 / 28 |
| Browser review | 26 / 26 |
| Browser communities | 10 / 10 |
| Browser events | 14 / 14 |
| Browser municipalities | 13 / 13 |
| Browser organizations | 14 / 14 |
| Browser offers | 13 / 13 |
| Browser social | 13 / 13 |
| Browser tickets (inkl. axe-Barrierefreiheit) | 19 / 19 |
| Browser chat | 18 / 18 |
| Browser phase14 | 6 / 6 |
| Browser phase15 | 12 / 12 |
| Browser phase16 | 10 / 10 |
| Browser phase17 (neu) | 10 / 10 |
| **Summe** | **401 / 401** (Phase 16: 376) |

**Browser bedeutet: nur Chromium**, jeweils mit Smartphone-Fenster 390×844 und Desktop 1366 px. Jede Browser-Prüfung schlägt fehl, sobald eine Konsolen-Fehlermeldung auftritt (also auch ein CSP-Verstoß) oder eine externe Anfrage gestellt wird.

**Hinweis zum Lauf:** Im Sammellauf gab die Suite e2e keine Zusammenfassung aus (Ausgabe abgeschnitten). Sie wurde unmittelbar danach auf demselben Code-Stand einzeln wiederholt und ergab 28/28.

## 11. Gegenproben und Sicherung

**Gegenproben:** Fehler wurden absichtlich eingebaut, die passenden Tests ausgeführt und der Code danach mit Byte-Vergleich (`filecmp`) wiederhergestellt.

| # | Eingebauter Fehler | Erkannt? | Erkennender Test |
|---|---|---|---|
| S1 | Code-Prüfung ohne `FOR UPDATE` | **nein**. Erwartet, denn SERIALIZABLE schützt bereits (siehe F1) | – |
| S2 | Registrierungs-Token nicht atomar | ja | `phase17-auth` „Registrierungs-Token: zehn gleichzeitige Einlösungen …“ |
| S3 | `X-Frame-Options` entfernt | ja | `phase17-auth` „Sicherheits-Kopfzeilen …“ |
| S4 | `X-Forwarded-For` immer vertraut (fälschbar) | ja | `phase17-auth`: Begrenzungen und Rateversuche schlagen fehl, weil jede Anfrage eine andere „IP“ vortäuschen kann |
| S5 | Pilot-Sperre bei der Code-Bestätigung entfernt | ja | `phase16-pilot` „Einladung: nur die eingeladene Adresse …“, „Widerruf und Ablauf …“ |
| S6 | Testleiste im Pilotbetrieb wieder eingeblendet | ja | `e2e-phase17` (mobil und Desktop) |

**Gegenproben aus der Entwicklung dieser Phase** (jeweils alter Code gegen neuen Test, danach mit `cmp` wiederhergestellt):
- F3 (Mail vor dem Speichern);
- F4 (`db:migrate` mit App-Rolle);
- F6 (Wiederverbindung).

Alle drei wurden erkannt.

**Prüfsumme des Code-Stands** (sha256 über `server/`, `src/`, `scripts/`, `server.js`, `package.json`):
- vor der Regression: `a1c1fd7d…f9d0f5`;
- nach allen Gegenproben: dieselbe → Code byte-gleich.

**Sicherung:** `/root/SENCON-Sicherungen/ciruno-phase17-betriebsprobe-20261224-1042.tar.gz`, Prüfsumme in der Datei daneben (`.sha256`).
- **Enthalten:** gesamtes Repository mit Dokumentation, `.git` (nur der Commit `3a127e7`; die Arbeitsdateien liegen als Dateien bei) und `.env.example`.
- **Ausgeschlossen:** `node_modules`, `prototype/data` (Entwicklungsdatenbank-Reste, `secret.key`), `.env`, `*.key`, `*.pem`.

**Wiederherstellung der Sicherung erprobt:**
- Archiv entpackt;
- Vergleich mit dem Arbeitsstand;
- Suche nach Geheimnissen;
- `npm ci`;
- Migrationen auf leerer Datenbank;
- Testauswahl.

Das Ergebnis steht in der Abschlussmeldung von Phase 17.

## 12. Geänderte und neue Dateien in Phase 17

**Code:**
- `server/auth.js` (F1, F2)
- `server/api.js` (F3, F8, F9)
- `server/http.js` (`clientIp`)
- `server/config.js` (Beispieldomains, `CIRUNO_TRUST_PROXY`)
- `server/db.js` (`migrateWithOwner`, Echtzeit-Wiederverbindung)
- `server/modules/pilot.js` (F3)
- `server/modules/events.js`, `organizations.js`, `municipalities.js` (IP hinter Proxy)
- `server.js` (Sicherheits-Kopfzeilen)
- `src/components/shell.js` (F10)
- `scripts/db-migrate.js`, `scripts/team-account.js`
- **neu:** `scripts/mail-check.js`, `scripts/lib/mail-check.js`
- `package.json`, `.env.example`

**Tests:**
- **neu:** `test/phase17-auth.test.js`, `test/e2e-phase17.mjs`
- angepasst:
  - `test/phase15-mail.test.js` und `test/phase16-pilot.test.js`: Betriebsbeispiele verwenden keine Beispieldomain mehr, weil diese jetzt verboten ist;
  - `test/e2e-tickets.mjs`: die Barrierefreiheitsprüfung (axe) wird nicht mehr als Inline-Skript eingefügt, weil die CSP das blockiert.
- Kein Test wurde entfernt oder abgeschwächt.

**Doku:**
- **neu:** `16_PHASE17_BERICHT.md`, `17_BETRIEBSANLEITUNG.md`
- aktualisiert: `06_PILOT_CHECKLISTE.md`, `10_EMAIL.md`, `11_IPHONE_TESTPLAN.md`, `13_PILOT_KONZEPT.md`

**Migrationen:** keine neue. Bestehende Migrationen sind unverändert.
