# SENCON Klick-Prototyp: Übersicht

Stand: 8. Dezember 2026, nach der abschließenden Konsistenzprüfung.

Der Prototyp dient Usability-Tests mit echten Menschen. Er ist kein Produktivsystem und darf nie als solches betrieben werden.

- Es gibt keine Datenbank, keine echten E-Mails oder SMS, keine echten Konten und keine Anrufe.
- Alles ist mit erfundenen Beispieldaten simuliert und wird nur im Browser gespeichert (`localStorage`).

Verbindlich bleiben die Dokumente in `docs/produkt` (Version 2). Abweichungen sind in Abschnitt 7 begründet.

- Was nur simuliert ist und vor einem Produktivstart gebaut werden muss, steht in Abschnitt 6.
- Den Testplan mit Menschen enthält [USABILITY_TESTPLAN.md](USABILITY_TESTPLAN.md).
- Die Gestaltung ist in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) beschrieben.

---

## 1. Starten

```bash
cd prototype
npm start            # kleiner Node-Server ohne Abhängigkeiten
# → http://localhost:4173
```

Voraussetzung ist Node.js ab Version 18. Es gibt keinen Build-Schritt und nichts zu installieren.

**Port und Erreichbarkeit:**

- Ein anderer Port geht mit `PORT=8080 npm start`.
- Der Server ist nur auf dem eigenen Rechner erreichbar (`127.0.0.1`).
- Für Tests mit einem Handy im selben WLAN: `HOST=0.0.0.0 npm start`. Dann ist der Prototyp für alle Geräte in diesem Netz sichtbar. Nur in vertrauenswürdigen Netzen verwenden.

### Vorbereitete Testwelt

| Was | Wert |
|---|---|
| Stadt | „Musterstadt“ (fiktiv), Postleitzahlen 54321–54329 |
| Datum im Prototyp | Montag, 7. Dezember 2026, 10 Uhr. Alle Termine sind darauf bezogen. |
| Bestätigungscode | `482913` (wird im Prototyp angezeigt) |
| Vorhandenes Konto | `monika@example.org` (Vorname Monika). Damit lässt sich der Weg für Wiederkommende testen. |
| Rollenwechsel | Demo-Leiste ganz oben: Person / Anbieter / Team |
| Neu beginnen | „Zurücksetzen“ in der Demo-Leiste. **Vor jeder neuen Testperson nötig**, sonst sieht sie die Eingaben der vorigen Person. |

---

## 2. Technischer Aufbau

```
prototype/
├── index.html               Einstieg, lädt Styles und src/main.js
├── server.js                Statischer Server (node:http), 0 Abhängigkeiten, nur localhost
├── assets/                  Schriften, Fotos, Lizenzen, CREDITS.md
└── src/
    ├── main.js              Hash-Router, Rahmen, Ereignis-Delegation
    ├── routes.js            Alle Routen an einer Stelle
    ├── data/
    │   ├── seed.js          Beispieldaten: 14 Aktivitäten (davon 1 Entwurf), 11 Anbieter, Fragen, Meldungen …
    │   ├── store.js         Zustand (localStorage), Suche, Abfragen, Produktregeln (welcomeConfirmed, meetingPhone)
    │   └── dates.js         Datumslogik, Terminserien
    ├── components/          Wiederverwendbare Bausteine
    │   ├── ui.js            Button, Feld, Auswahl, Badge, Alert, Leer-Zustand, Logo, Skizzen
    │   ├── activity.js      Aktivitätskarte, Erwartungskarte, Treffpunkt, Personenkarte
    │   ├── filters.js       Filterleiste und Filteraktionen
    │   ├── overlay.js       Dialog, Bestätigung, Toast
    │   ├── shell.js         Rahmen für Person, Arbeitsbereich und E-Mail-Link-Seiten
    │   ├── global-actions.js  Frage stellen, Team anrufen, Merken, Teilen, Kalender
    │   └── icon-paths.js    Lucide-Icons
    ├── pages/
    │   ├── person/          9 Module
    │   ├── provider/        5 Module
    │   └── team/            2 Module
    └── styles/              tokens · base · components · layout · pages
```

**Seitenmodell:** Jede Seite ist ein Objekt mit:

- `render()`, das HTML liefert;
- optional `mount()`;
- `actions` für Klicks auf `[data-action]`;
- `submit` für Formulare `[data-submit]`.

Ereignisse werden zentral delegiert. Dadurch braucht der Prototyp kein Framework und lässt sich ohne Werkzeugkette ändern.

**Produktregeln an einer Stelle (`store.js`):**

- **`welcomeConfirmed(act)`** entscheidet, ob eine Aktivität das Versprechen „Neue willkommen“ tragen darf. Die Bedingungen:
  - Der Anbieter ist geprüft.
  - Die Zusage ist erteilt.
  - Ansprechperson und Vertretung sind verschieden und bestätigt.
  - Der Treffpunkt ist beschrieben.
  - Die Aktivität ist nicht vom Team ausgesetzt.

  Nur solche Aktivitäten erscheinen in Suche, Startseite und „Ähnliche“ und sind buchbar (D-05).
- **`meetingPhone(act)`** gibt nur ein freigegebenes Treffpunkt-Telefon zurück (Diensttelefon, Infotheke, Vereinshandy oder ausdrücklich freigegeben). Private Handys gibt es nicht zurück (SAF-15).

**Bewusste Einschränkung:** Seiten werden als HTML-Text erzeugt; Nutzertexte laufen durch `esc()`. Für den Prototyp ist das schnell und übersichtlich. Für das Produkt ist ein Komponenten-Framework mit automatischem Escaping und Tests nötig.

---

## 3. Seitenübersicht

### Person (öffentlich, ohne Konto nutzbar)

| Route | Seite | Inhalt |
|---|---|---|
| `#/` | Start | Erklärung, Postleitzahl, 3 Hauptfilter, 6 Vorschau-Aktivitäten, „So einfach geht es“, Hinweis für Gruppen |
| `#/entdecken` | Übersicht | Alle Treffer mit bestätigter Zusage, Filter-Chips, Sortierung (passend / bald / nah), Lade-Zustand mit `?laden=1`, Leer-Zustand mit Auswegen |
| `#/aktivitaet/:id` | Detail | Foto, Auf-einen-Blick, **Erwartungskarte** (11 Fragen), Block „Beim ersten Mal holt Sie jemand ab“ (Treffpunkt, Ansprechperson und Vertretung, **ohne** Telefonnummern), Terminwahl, „Wer kommt?“ nur als Zahl, ähnliche Aktivitäten. Ausgesetzte Aktivität: „Derzeit nicht verfügbar“. |
| `#/anmelden/:id/:datum` | Anmeldung (UF-01) | 4 Schritte: **Kontakt → Code → Vorname, PLZ, Regeln (nur bei neuem Konto) → Anmeldung (REG-02)**. Variante „vormerken“ bei ausgebuchten Terminen. |
| `#/termin/:id` | Mein Termin | Bestätigung, Treffpunkt, Ansprechperson und Vertretung, Treffpunkt-Telefon (nur wenn freigegeben), Frage stellen, Anruf anfragen, Kalender, Abmelden, Zeit-Simulation |
| `#/niemand-da/:id` | Niemand da? (NEW-06) | 3 Schritte: bis Beginn + 5 Min. warten → anrufen (Treffpunkt-Telefon, sonst Team) → selbst entscheiden |
| `#/nachbereitung/:id` | Tag + 1 | Rückmeldung nach dem Termin, höchstens 2 Folgefragen |
| `#/rueckfrage/:id` | Tag + 21 | Waren Sie noch einmal dabei? |
| `#/termine` | Meine Termine | Kommend, vergangen, gemerkt, abgemeldet |
| `#/postfach` | Nachrichten | Simulierte E-Mails und SMS mit Ein-Tipp-Knöpfen |
| `#/vorlieben` | Vorlieben | Interessen, Zeiten, Barrierefreiheit, Wochenübersicht (Opt-in) |
| `#/konto` | Konto | Daten, „Was andere über Sie sehen“, Export, Abmelden, Löschen |
| `#/so-funktionierts`, `#/hilfe` | Hilfe | So funktioniert SENCON, Team-Telefon |
| `#/regeln` | Regeln | Die 5 Gemeinschaftsregeln |
| `#/melden` | Problem melden | Aktivität melden oder Vorfall melden, mit Kategorien nach SAFETY §6.1 |
| `#/datenschutz`, `#/impressum` | Entwürfe | Platzhalter, als Entwurf gekennzeichnet |
| `#/komponenten` | Komponenten | Alle Bausteine und Zustände (für Design und Entwicklung) |

### Anbieter („Bereich für Gruppen“, angemeldet als Gerd, Wanderfreunde Musterstadt)

| Route | Inhalt |
|---|---|
| `#/anbieter` | Übersicht: Aufgaben (Abholung bestätigen, Erscheinen bestätigen, Fragen, Aktualität), 3 Kennzahlen, Aktivitäten, simulierte E-Mails |
| `#/anbieter/aktivitaeten` | Liste mit Status (online, in Prüfung, Rückfrage) |
| `#/anbieter/aktivitaet/:id` | Termin-Tabs, Teilnehmerliste mit Vertraulichkeitshinweis (SAF-13), nur Vornamen, Erstbesuch, Begleitung, Anrufwunsch. Dazu: Abholung bestätigen, Termin absagen, Ort ändern (geht in Prüfung), Aktualität, Druck. |
| `#/anbieter/neu` | Assistent (ANB-03): 1 Grundlagen · 2 Erwartungskarte · 3 Termine · 4 Für Neue (Ansprechperson, Vertretung, Treffpunkt, Zusage), danach Vorschau. Live-Vorschau ab 1100 px. |
| `#/anbieter/personen` | Ansprechpersonen verwalten |
| `#/anbieter/profil` | Profil und Prüfstatus |
| `#/anbieter/link/…` | 4 E-Mail-Link-Seiten ohne Anmeldung: Abholung, Erscheinen, Aktualität, Frage beantworten |

### Team (intern)

| Route | Inhalt |
|---|---|
| `#/team` | **Tagesliste:** Sicherheitsmeldungen, fehlende Abholbestätigungen (Anruf erfassen), Anrufwünsche, eskalierte Fragen, „Nicht abgeholt“-Folgeanrufe |
| `#/team/pruefung` | Anbieter (Prüfschritte, freischalten), Aktivitäten (freigeben, Rückfrage), Ortsänderungen |
| `#/team/abholung` | Alle Abholbestätigungen mit Status |
| `#/team/fragen` | Alle Fragen. Zurückgehaltene Antworten (Link, IBAN, Zahlung) freigeben oder sperren. |
| `#/team/meldungen` | Meldungen und Beschwerden: Erstreaktion (≤ 24 h sicherheitsrelevant, sonst ≤ 3 Werktage), Maßnahme (Hinweis, Aktivität aussetzen, Ansprechperson sperren, Person vorläufig sperren), Begründung, Abschluss |
| `#/team/aktivitaeten` | Alle Aktivitäten mit Suche und Status; ausgesetzte wieder freigeben |
| `#/team/anmeldungen` | Alle Anmeldungen. Kontaktdaten nur auf Klick, mit Zugriffsprotokoll. |
| `#/team/telefon` | Telefonische Anmeldung (OPS-10) mit dokumentierter Einwilligung |
| `#/team/zeit` | Zeiterfassung gegen 15 h / 30 h |
| `#/team/kennzahlen` | Kennzahlen gegen Mindest- und Zielwerte aus MVP_SCOPE §5 (Beispielwerte) |

---

## 4. Vollständig klickbare Abläufe

Jeder Ablauf wurde automatisiert durchgeklickt (siehe Abschnitt 5).

| # | Ablauf | Weg |
|---|---|---|
| 1 | **Entdecken ohne Konto** | Start → Postleitzahl (Fehler bei falscher PLZ) → Filter Wann / Entfernung / Interesse / Mehr Filter → Ergebnisse ändern sich → Sortierung → Leer-Zustand mit Auswegen |
| 2 | **Verstehen** | Karte → Detail → Erwartungskarte → anderer Termin → Merken / Teilen / Kalender / Route → Frage stellen (auch ohne Konto, siehe Abweichung 4) |
| 3 | **Anmelden, neues Konto** (UF-01) | „Ich komme“ → E-Mail oder Handy (Fehler bei leerem Feld und Festnetz) → Code (falscher Code, Code erneut senden, Sperre nach 5 Versuchen) → Vorname, PLZ, Regeln → Erstbesuch, Begleitung, Anrufwunsch, Frage → „Verbindlich anmelden“ → Bestätigung |
| 4 | **Anmelden, vorhandenes Konto** | `monika@example.org` → Code → direkt zur Anmeldung („Willkommen zurück, Monika“). Der Code-Bildschirm sieht für bekannte und unbekannte Adressen gleich aus (SAF-03). |
| 5 | **Nach der Anmeldung** | Mein Termin → Frage stellen → Anruf anfragen → Kalender → Vorlieben → Abmelden mit Grund (bei „unsicher“ folgt ein Hilfeangebot) |
| 6 | **Zeit vorspulen** | Simulation auf „Mein Termin“: Vortag 17 Uhr (Erinnerung) → Am Treffpunkt → Tag danach → 21 Tage später. Variante: Gruppe hat die Abholung nicht bestätigt (Text nach NEW-05). Jeder Schritt erzeugt Nachrichten. |
| 7 | **Niemand da?** | Bis Beginn + 5 Min. warten → anrufen: Treffpunkt-Telefon, falls freigegeben, sonst Team (mit ehrlichen Sprechzeiten) → selbst entscheiden (Startpunkt oder nach Hause, ohne Nachteil) → Meldung an das Team |
| 8 | **Nachbereitung Tag + 1** | Nachricht → ein Tipp („Ich komme wieder“ / „War nicht meins“ / „War nicht da“) wird sofort gespeichert → höchstens 2 Folgefragen → Danke → „Wieder dabei“ meldet zum nächsten Termin an |
| 9 | **Tag + 21** | Nachricht → „mehrmals / einmal / nicht“ |
| 10 | **Ausgebucht** | Termin Mi, 9.12. beim Malkurs → „Benachrichtigen, wenn ein Platz frei wird“ |
| 11 | **Anbieter: Alltag** | Übersicht → Abholung bestätigen (Gerd / Helga / fällt aus) → Erscheinen bestätigen → Frage beantworten (Antwort mit Link wird zurückgehalten) → Aktualität bestätigen → Teilnehmerliste mit der eigenen Testperson → Ort ändern |
| 12 | **Anbieter: E-Mail-Links** | 4 Links ohne Anmeldung, je eine Aufgabe |
| 13 | **Anbieter: Neue Aktivität** | Assistent in 4 Schritten und Vorschau, mit Prüfung je Schritt. Geprüft werden Pflichtfelder, Vertretung ≠ Ansprechperson, keine Links oder Kontonummern und die Zusage für Neue. Am Ende: eingereicht. |
| 14 | **Team: Prüfung bis Veröffentlichung** | Neue Aktivität freigeben → erscheint sofort in der Personen-Ansicht. Neuen Anbieter (Boulefreunde) prüfen und freischalten → dessen Aktivität freigeben. Ortsänderung freigeben. |
| 15 | **Team: Tagesbetrieb** | Fehlende Abholung → Anruf erfassen (nicht erreicht → Neue bekommen Hinweis) → Anrufwunsch erledigen → Folgeanruf „nicht abgeholt“ → Sicherheitsmeldung mit Maßnahme „Aktivität aussetzen“ (verschwindet aus der Suche) → wieder freigeben → telefonische Anmeldung → Zeit erfassen |

Die Rollen sind verbunden:

- Die Anmeldung der Testperson erscheint beim Anbieter in der Teilnehmerliste und als Abholaufgabe sowie beim Team in Anmeldungen und Anrufwünschen.
- Eine vom Anbieter eingereichte Aktivität landet in der Team-Prüfung. Nach der Freigabe ist sie öffentlich.
- Eine vom Team ausgesetzte Aktivität verschwindet sofort aus Suche und Anmeldung.

---

## 5. Testergebnisse (automatisiert, Chromium über Playwright)

Letzter vollständiger Lauf: 8. Dezember 2026, nach allen Korrekturen dieser Prüfung.

### Geprüft

| Prüfung | Umfang | Ergebnis |
|---|---|---|
| Alle Routen laden | 42 Routen × 2 Größen (390 × 844 und 1366 × 900) | ohne JavaScript-Fehler und ohne fehlgeschlagene Anfragen |
| Keine Anfragen nach außen | dieselben 84 Aufrufe | bestanden: nur `localhost`, keine externen Schriften, Karten oder Tracker |
| Kein waagerechtes Scrollen | dieselben 84 Aufrufe | bestanden |
| Jede Seite hat eine H1 | dieselben | bestanden |
| Tote Links (`href="#"`) und Knöpfe ohne Funktion | dieselben | keine, außer bewusst funktionslosen Beispielen auf `#/komponenten` |
| Gesamtablauf Person | Abläufe 1, 3, 5–9, Abmelden | bestanden, mobil und Desktop |
| Anmeldung UF-01 | Reihenfolge, leerer Kontakt, Festnetz, falscher Code, 2 Pflichtfehler im Schritt „Vorname und PLZ“, Direktaufruf von Schritt 3 ohne Code → zurück zu Schritt 1 | bestanden |
| Vorhandenes Konto | `monika@example.org` überspringt Schritt 3 | bestanden |
| „Niemand da?“ | 3 Schritte, kein Anrufbeantworter, keine Nummer der Vertretung, Team-Telefon als Rückfall | bestanden |
| „Neue willkommen“ nur bei Zusage | Team setzt Aktivität aus → nicht in der Suche, Detail „nicht verfügbar“, Anmeldung gesperrt → wieder freigeben | bestanden |
| Folgefragen Tag + 1 | „War nicht meins“: 2 Fragen, „Komme wieder“: 2, „War nicht da“: 0 | bestanden |
| Meldungen | Kategorien vollständig; Belästigung, Verkauf und Geldforderung als sicherheitsrelevant markiert | bestanden |
| Anbieter-Assistent bis Team-Freigabe | Abläufe 13 und 14 | bestanden; neue Aktivität erscheint in der Liste |
| E-Mail-Link-Seiten | alle 4 mit Aktion | bestanden |
| Tastatur | Enter sendet Formular, Esc schließt Dialog, Fokus kehrt zum Auslöser zurück | bestanden |
| Server | Pfad-Ausbruch (`/../`) → 404; bindet nur an `127.0.0.1` | bestanden |
| Farbkontraste | alle Text-Farbpaare nach WCAG-Formel | alle ≥ 4,5 : 1, meist ≥ 7 : 1 (Tabelle im Designsystem) |

### In der abschließenden Konsistenzprüfung korrigiert

1. **Anmeldung nach UF-01 umgebaut:** zuerst Kontakt, dann Code, dann Vorname und PLZ (nur bei neuem Konto), dann die Anmeldung. Die Schaltfläche „Ich habe schon ein Konto“ ist entfallen; der Wiedererkennungsweg läuft still über die Adresse.
2. **„Neue willkommen“ an eine geprüfte Zusage gebunden (D-05):**
   - Aktivitäten ohne geprüfte Zusage erscheinen nicht mehr und sind nicht buchbar.
   - Bei bestehenden Anmeldungen zeigt „Mein Termin“ einen Hinweis statt des Abholversprechens.
3. **Treffpunkt-Telefon (SAF-15, SAFETY §5.1):**
   - Angezeigt wird nur eine freigegebene Dienstnummer, und erst nach der Anmeldung.
   - Private Handys der Ansprechpersonen und die Nummer der Vertretung werden nie gezeigt.
   - Fehlt eine freigegebene Nummer, wird auf das Team-Telefon verwiesen.
4. **„Niemand da?“ auf die 3 Schritte aus NEW-06 und SAFETY §6.3 gekürzt.** Der Anrufbeantworter ist entfernt; er ist eine offene Entscheidung (Abweichung 5).
5. **Folgefragen am Tag + 1 auf höchstens 2 begrenzt** (UF-09).
6. **Meldungen:**
   - Die Kategorien sind an SAFETY §6.1 angepasst; „Geldforderung“ ist als sicherheitsrelevant ergänzt.
   - Fristen: ≤ 24 h für sicherheitsrelevante Meldungen, ≤ 3 Werktage für die übrigen.
   - Die Team-Maßnahmen „Aktivität aussetzen“ und „Ansprechperson sperren“ wirken jetzt tatsächlich.
7. **Fiktive Daten:**
   - Alle Web-Adressen laufen auf der reservierten Endung `.example`, alle E-Mail-Adressen auf `example.org`.
   - Es gibt keine `tel:`-Links mehr. Jeder simulierte Anruf sagt: „Alle Nummern sind erfunden. Bitte nicht selbst wählen.“
8. Hinweis auf der Anmeldeseite: „Prototyp: Bitte erfundene Angaben verwenden“.
9. „SENCON ist keine Notrufstelle“ steht im Notfallhinweis (SAF-45).
10. Vertraulichkeitshinweis an der Teilnehmerliste (SAF-13) und Ablaufhinweis an den E-Mail-Links (SAF-08).
11. Der Server bindet nur noch an `127.0.0.1`. Die Pfadprüfung ist gegen Präfix-Tricks gehärtet.
12. Fehler „Stufenlos: yes“ bei vom Team freigegebenen Aktivitäten behoben.
13. Im Frage-Dialog stand „Sie sieht nur Ihren Vornamen“, auch wenn die Ansprechperson ein Mann ist. Jetzt steht dort der Name.

### Frühere Korrekturen (Bau des Prototyps)

- Überlauf der Arbeitsbereiche und der Detailseite auf dem Handy (Rasterspalte ohne `minmax(0, 1fr)`).
- Tabellen-Überlauf durch Screenreader-Texte.
- Fehlende H1 auf leeren Seiten.
- Überlaufende Schritt-Anzeige im Assistenten.
- Ein toter Link.
- Abgeschnittene Rollen-Badges.
- Umbrüche auf Karten.
- Gestapelte Toasts.
- Wirkungslose Freigabe der Boule-Aktivität.
- Treffflächen von 44 px auf 48 px.
- Sichtbarer Fokusrahmen an Überschriften.
- 25 ungenutzte Importe.

### Nicht geprüft

- Echte Screenreader (VoiceOver, TalkBack, NVDA), Safari und Firefox.
- Tablets sowie 200 % Zoom systematisch.
- Ladezeiten über langsame Mobilnetze. Die Fotos (je etwa 100–350 kB, zusammen 3 MB) sind nicht weiter optimiert.
- **Tests mit Menschen.** Alles oben prüft nur, ob der Prototyp funktioniert, nicht, ob er verstanden wird. Es liegen **keine** Ergebnisse aus Nutzertests vor; der Plan dafür steht in [USABILITY_TESTPLAN.md](USABILITY_TESTPLAN.md).

---

## 6. Sicherheit und Datenschutz

### 6.1 Grundsatz: Der Prototyp braucht keine echten personenbezogenen Daten

- **Beispieldaten:** Alle Namen, Gruppen, Orte, Telefonnummern, E-Mail- und Web-Adressen sind erfunden. „Musterstadt“ existiert nicht.
- **Was Testende eingeben:** Eingaben bleiben nur im `localStorage` des Testgeräts und werden nirgendwohin übertragen. Die Anmeldeseite bittet ausdrücklich um erfundene Angaben.
- **Kontaktfeld:** Es akzeptiert jede Adresse im passenden Format. Moderatorinnen und Moderatoren geben `test@example.org` vor.
- **Domains:**
  - Web-Adressen enden auf `.example`, E-Mail-Adressen auf `example.org`. Beide sind nach RFC 2606 / RFC 6761 reserviert und gehören niemandem.
  - Der Teilen-Link lautet `sencon.example/a/…`.
- **Telefonnummern:**
  - Sie sind ausgedacht, aber **nicht** gegen die Nummernpläne der Bundesnetzagentur geprüft. Einige könnten zufällig vergeben sein.
  - Deshalb gibt es keine `tel:`-Links, und jeder Anrufdialog warnt: „Bitte nicht selbst wählen.“
  - **Empfehlung vor externen Tests:** alle Nummern durch die „Drama Numbers“ der Bundesnetzagentur ersetzen. Das sind für Filme und Medien reservierte, nie vergebene Nummern. Die Seite der Bundesnetzagentur war aus dieser Umgebung nicht erreichbar; die genauen Nummernbereiche müssen dort nachgelesen werden.
- **Postleitzahlen:** 54321–54329 sind echte deutsche Postleitzahlen (Region Trier/Konz). Sie sind kein personenbezogenes Datum. Wer eine eindeutig fiktive Welt will, nimmt das in Kauf oder blendet die Prüfung „liegt im Pilotgebiet“ aus.
- **Fotos:** Es sind Orte und Dinge ohne erkennbare Personen (Lizenzen in `assets/CREDITS.md`). Personen werden als Initialen dargestellt.
- **Netz:** Keine Anfragen nach außen: keine Webfonts von Drittanbietern, keine Karten, kein Tracking.
- **Geteilte Testgeräte:** Daten bleiben bis zum Zurücksetzen erhalten. Deshalb vor jeder Person „Zurücksetzen“ klicken (Ablaufkarte im Testplan).

### 6.2 Was nur simuliert ist und vor einem Produktivstart umgesetzt werden muss

| Bereich | Im Prototyp | Vor dem Produktivstart nötig | Quelle |
|---|---|---|---|
| **Telefonnummern und E-Mail-Adressen** | Im Klartext im Browser gespeichert. Formatprüfung nur grob. Kein Versand. | Serverseitige Speicherung, verschlüsselt ruhend und in der Übertragung. Echte Prüfung deutscher Mobilnummern (SAF-06). Datenminimierung und Löschfristen. Auskunft und Export serverseitig. | SAF-06, SAF-12, SAFETY §7/§8, ACC-05 |
| **Code-Eingabe und Sperrlogik** | Fester Code `482913`. Zähler und Sperre laufen nur im Browser und sind mit Neuladen oder Zurücksetzen umgehbar. Kein Ablauf nach 10 Minuten. | Zufälliger Einmalcode pro Anfrage, 10 Min. gültig, max. 5 Versuche, 15 Min. Sperre serverseitig. Ratenbegrenzung pro Adresse, Nummer und IP. SMS-Limits (3 pro Stunde, 10 pro Tag, Plattform-Tageslimit mit Alarm). Gleiche Antwort für bekannte und unbekannte Adressen (im Prototyp schon so gestaltet, aber nicht technisch geschützt). | SAF-02, SAF-03, SAF-06 |
| **E-Mail-Links mit Ein-Klick-Bestätigung** | Die Links enthalten erratbare IDs (`/anbieter/link/abholung/t1`), laufen nie ab, sind beliebig oft nutzbar und an keine Person gebunden. | Zufällige, nicht erratbare Einmal-Tokens, gebunden an eine Aktion und eine Person. Ablauf nach Nutzung oder spätestens nach 30 Tagen (Antworten auf Fragen: 14 Tage). Keine Kontoeinsicht über den Link. Schutz vor Link-Vorschau-Bots: Bestätigung erst per Klick auf der Seite, nicht schon beim Abrufen der URL. | SAF-08, ACC-05, ANB-09 |
| **Teilnehmerlisten** | Nur Vornamen, mit Vertraulichkeitshinweis. Keine Rollen oder Anmeldung für Anbieter. Die Online-Ansicht läuft nicht technisch nach 7 Tagen ab. | Anbieter-Login mit Rollen. Sichtbarkeit nur für die eigene Aktivität. Technischer Ablauf 7 Tage nach dem Termin. Druck mit Vertraulichkeitsvermerk. Protokoll der Zugriffe. | SAF-10, SAF-13 |
| **Ansprechpersonen und Vertretungen** | Bestätigung per Klick simuliert. Die Freigabe des Treffpunkt-Telefons wird aus der Bezeichnung abgeleitet (Diensttelefon, Infotheke …). | Dokumentierte Zustimmung jeder Ansprechperson (wer, wann, wofür), besonders bei privater Nummer. Widerruf möglich. Sperre einzelner Ansprechpersonen (SAF-33) mit Wirkung auf alle Aktivitäten. Prüfung, dass die Vertretung erreichbar ist. | SAF-15, SAF-30, SAF-31, SAF-33, ANB-05 |
| **Team-Zugriff auf Kontaktdaten** | Aufdecken per Klick, Protokoll nur im Browser. Keine Anmeldung, keine Rollen, keine Zwei-Faktor-Anmeldung. | Team-Login mit 2FA, Rollen, unveränderliches serverseitiges Zugriffsprotokoll, Begründungspflicht. | SAF-57, SAFETY §5.1 |
| **Meldungen und Beschwerden** | Kategorien und Fristen werden angezeigt, aber es gibt keine Benachrichtigung, keine Rufbereitschaft, kein Vier-Augen-Prinzip und keinen Widerspruchsweg. Maßnahmen wirken nur lokal. | Sofortige Benachrichtigung bei sicherheitsrelevanten Meldungen. Erstreaktion ≤ 24 h, auch am Wochenende (O-07). Begründete Entscheidungen mit Widerspruchsweg (SAF-43, ggf. DSA Art. 16/17, O-06). Revisionssichere Ablage. Schutz der meldenden Person vor Offenlegung. | SAFETY §6, SAF-40 ff. |
| **Inhaltsprüfung** | Einfache Mustererkennung für Links, IBAN und Zahlungsaufforderungen in Anbietertexten und Antworten. | Gleiches Prinzip (SAF-21), aber serverseitig, mit Testfällen und Protokoll. Nicht im Browser umgehbar. | SAF-21 |
| **Fragen ohne Konto** | Vorname und Kontakt genügen. Die Adresse wird nicht bestätigt. | Siehe Abweichung 4: Bestätigung der Adresse per Code vor dem Versand, Ratenbegrenzung, Inhaltsprüfung. | NEW-04 |
| **Anwendungssicherheit** | HTML wird als Text erzeugt und escaped, aber es gibt keine Content-Security-Policy und keinen Server mit Logik. | Prüfung nach OWASP ASVS Level 2. CSP, sichere Cookies, CSRF-Schutz. Abhängigkeits- und Penetrationstest vor dem Start. | MVP_SCOPE §4 Leitplanken |
| **Rechtliches** | Datenschutz und Impressum sind Platzhalter. | Datenschutz-Folgenabschätzung, Verzeichnis der Verarbeitungstätigkeiten, Auftragsverarbeitungsverträge (Hosting, E-Mail, SMS), Klärung der Verantwortlichkeit mit Anbietern. | O-05, O-06 |

---

## 7. Abweichungen von den Produktdokumenten

### 7.1 Geklärt in dieser Prüfung

| # | Thema | Vorher | Jetzt |
|---|---|---|---|
| 1 | Reihenfolge der Anmeldung | Vorname, Kontakt und PLZ auf einem Bildschirm, dann Code | Wie UF-01: Kontakt → Code → Vorname und PLZ (nur bei neuem Konto) → Anmeldung |
| 2 | Wiederkommende Person | Eigene Schaltfläche „Ich habe schon ein Konto“ | Stiller Weg über die bekannte Adresse (Demo: `monika@example.org`) |
| 3 | „Neue willkommen“ | Versprechen auf jeder Aktivität, unabhängig vom Prüfstand | Nur bei geprüfter Zusage (`welcomeConfirmed`); sonst nicht sichtbar und nicht buchbar |
| 5 | Anrufbeantworter | In „Niemand da?“ als vorhanden genannt | Aus der Oberfläche entfernt. Offene Entscheidung, siehe unten. |
| – | Treffpunkt-Telefon | Handy der Ansprechperson und Nummer der Vertretung sichtbar | Nur freigegebene Dienstnummer, nur nach Anmeldung (SAF-15) |
| – | „Niemand da?“ | 4 Schritte mit Anruf bei Ansprechperson und Vertretung | 3 Schritte nach NEW-06 |
| – | Folgefragen | Bis zu 3 | Höchstens 2 (UF-09) |

### 7.2 Bewusst beibehalten (mit Begründung)

| # | Thema | Produktdokument | Prototyp | Begründung |
|---|---|---|---|---|
| A | „Bewerten“ | Keine öffentlichen Sterne (FEATURE_PRIORITIES, PRODUCT_VISION) | Drei Antworten mit einem Tipp, dazu Grund und eine private Notiz an das Team | Erfüllt den Wunsch nach Rückmeldung ohne öffentliches Urteil über Ehrenamtliche. Nichts davon ist für andere Personen oder den Anbieter als Bewertung sichtbar. |
| B | „Neue willkommen“ als Kennzeichen | UF-03: kein eigenes Kennzeichen und kein Filter. Das Versprechen steht einmal oben auf der Startseite. | Keine Plakette und kein Filter, aber eine Abholzeile („Neue werden um 9:50 Uhr abgeholt“) auf jeder Karte; das Versprechen steht zusätzlich wie in UF-03 oben auf der Startseite | Die Zeile nennt den konkreten Nutzen statt eines Etiketts. Ob sie verstanden wird, ist Testfrage 1 (O-09). |
| C | Personen als Initialen | NEW-01 verlangt Fotos der Ansprechpersonen | Farbige Initialen | Ohne echte Einwilligungen keine Personenfotos. Im Produkt bleibt NEW-01 gültig. Ob Fotos Vertrauen stiften, wird im Test angesprochen. |
| D | Treffpunkt als Skizze | Treffpunkt-Foto Pflicht (ANB-03) | Gezeichnete Skizze; im Assistenten kein Upload | Kein Upload ohne Server. Die Pflicht bleibt für das Produkt bestehen. |
| E | Standort nur per PLZ | SAF-12 erlaubt PLZ oder Stadtteil | Nur PLZ | Einfacher für den Prototyp. Ob Menschen ihre PLZ kennen, ist eine Testfrage. |
| F | Tag + 1, „War nicht meins“ | FUP-03, FUP-04 und FUP-05 gelten alle bei *war da*. Das wären 3 Fragen. | Höchstens 2 nach UF-09: Grund und „Wurden Sie abgeholt?“. Die Frage „jemanden kennengelernt?“ (FUP-04) entfällt hier. | UF-09 ist die strengere Vorgabe. Der Widerspruch zwischen UF-09 und FUP-04 sollte in Version 3 der Produktdokumente aufgelöst werden. |

### 7.3 Offen

**4 – Fragen ohne Konto (NEW-04)**

Der Prototyp lässt Fragen vor der Anmeldung mit Vorname und Kontakt zu, ohne Code. Das ist für Tests bequem, im Produkt aber riskant. Die Risiken:

1. **Belästigung und Spam an Ehrenamtliche:** Jede Person kann beliebig viele Fragen an eine Ansprechperson schicken, auch anonym oder automatisiert.
2. **Fremde Adressen:** Wer eine fremde E-Mail-Adresse oder Nummer angibt, lässt SENCON Nachrichten an Unbeteiligte senden (Missbrauch als Versandkanal, ggf. SMS-Kosten).
3. **Daten ohne Rechtsgrundlage:** Kontaktdaten von Menschen ohne Konto müssen trotzdem gelöscht, beauskunftet und geschützt werden.
4. **Umgehung der Anmeldung:** Fragen werden zum Ersatz-Chat (D-11).

**Empfohlene Lösung für das Produkt:**

- Vor dem ersten Versand wird die Adresse mit demselben Einmalcode wie bei der Anmeldung bestätigt. Daraus entsteht ein schlankes Konto ohne Anmeldung zu einem Termin.
- Die bestätigte Adresse bekommt der Anbieter nie zu sehen; er sieht nur den Vornamen.
- Höchstens 3 offene Fragen pro Person und 10 pro Tag plattformweit je Ansprechperson (Annahme, im Pilot prüfen).
- Gleiche Inhaltsprüfung wie bei Antworten (SAF-21).
- Kontaktdaten aus Fragen ohne spätere Anmeldung werden nach 30 Tagen gelöscht.
- Ansprechpersonen können eine Frage mit einem Klick melden.

**Entscheidung durch:** Produkt, vor dem Bau von NEW-04. Danach im Prototyp nachziehen.

**5 – Anrufbeantworter beim Team-Telefon**

Die Produktdokumente beschreiben keinen Anrufbeantworter. Der Prototyp sagt jetzt ehrlich: „Außerhalb dieser Zeiten ist das Telefon nicht besetzt.“ Offen ist:

- Gibt es einen Anrufbeantworter, und wer hört ihn bis wann ab?
- Was passiert mit Nachrichten am Wochenende? Das hängt an O-07 (Rufbereitschaft).

Ein Anrufbeantworter, den niemand zeitnah abhört, wäre schlechter als keiner: Die Person am Treffpunkt wartet auf einen Rückruf, der nicht kommt. **Erst nach der Entscheidung zu O-07 einbauen.**

### 7.4 Bewusst nicht umgesetzt (gemäß PRODUCT_DECISIONS)

- Chat (D-11);
- Sichtbarkeit anderer Teilnehmender (D-09);
- Kontaktaustausch per doppeltem Ja (D-10);
- Vermittlung zwischen Neuen (D-07);
- Web-Push (D-22);
- Serienanmeldung (D-08);
- Auswahl der Begleitform (D-06).

---

## 8. Bekannte Grenzen des Prototyps

- Alle Daten sind erfunden und bleiben nur im Browser. Auf einem anderen Gerät beginnt alles neu.
- Die Zeit steht fest (7.12.2026). Zeitabhängiges wird über die Simulation gezeigt, nicht über die echte Uhr.
- E-Mails und SMS gibt es nur als Einträge unter „Nachrichten“. Anrufe zeigen nur einen Dialog mit Hinweis; es wird nichts gewählt.
- Die Entfernung ist je Aktivität fest hinterlegt; die PLZ wirkt nur auf die Prüfung „liegt im Pilotgebiet“.
- Kennzahlen sind Beispielwerte. Nur die Teamzeit wird aus den Einträgen berechnet.
- Zum Assistenten:
  - Fotos können nicht hochgeladen werden.
  - Der Treffpunkt wird bei neuen Aktivitäten als Standard-Skizze gezeigt.
  - Freigegebene Aktivitäten bekommen eine feste Entfernung.
- Rechtstexte (Datenschutz, Impressum) sind Platzhalter.
- Nur eine Anbieter-Organisation (Wanderfreunde) ist bedienbar, und nur ein Teammitglied (Jana).
- Die Sicherheitsmaßnahmen sind nur angedeutet (Abschnitt 6.2).

---

## 9. Offene UX-Fragen

Was **nur ein Test mit echten Menschen** beantworten kann, ist mit **[Test]** markiert. Was eine Produkt- oder Betriebsentscheidung braucht, ist mit **[Entscheidung]** markiert. Aufgaben, Reihenfolge und Erfolgskriterien stehen in [USABILITY_TESTPLAN.md](USABILITY_TESTPLAN.md).

1. **[Test] Wird „Neue werden um 9:50 Uhr abgeholt“ beim ersten Lesen verstanden (O-09)?**
   - Oder klingt es nach Fahrdienst?
   - Alternativen: „Gerd begrüßt Neue ab 9:50 Uhr“, „Treffpunkt für Neue: 9:50 Uhr“.
2. **[Test] Wird die Erwartungskarte gelesen?** Elf Fragen sind viel. Messbar mit den 5 Verständnisfragen aus MVP_SCOPE §5.2.
3. **[Test] Ist der Code-Schritt eine Hürde?**
   - Wie viele finden die E-Mail oder SMS, und wie viele verstehen „Code“?
   - Dauer der Erstanmeldung gegen ≤ 2:00 min.
4. **[Test] Postleitzahl oder Stadtteil?** Kennen Menschen ihre PLZ spontan?
5. **[Test] Wie wirkt „Niemand da?“?** Beruhigt es, oder weckt es erst die Sorge, dass niemand kommt?
6. **[Test] Wird „Ich hätte vorher gern einen kurzen Anruf“ verstanden?** Wer ruft an: die Gruppe oder SENCON?
7. **[Test] Die drei Antworten am Tag + 1:** Ist „War nicht meins“ freundlich genug? Antworten Menschen ehrlich, wenn sie gar nicht hingegangen sind?
   - Einschränkung: Im Labor nur begrenzt prüfbar. Ehrlichkeit zeigt sich erst im Pilot.
8. **[Test] Tab „Nachrichten“:** Erwarten Menschen dort einen Chat?
9. **[Test] Filter:** Wird „Mehr Filter“ (zum Beispiel stufenlos) gefunden, wenn es für die Person entscheidend ist?
10. **[Test] Fotos:** Wirken Orte ohne Menschen kühl? Wie wirken Initialen statt Gesichtern (Abweichung C)?
11. **[Test] Anbieter:** Schaffen Ehrenamtliche den Assistenten in ≤ 10 Minuten am Handy (MVP_SCOPE §5.7)?
12. **[Test] + [Entscheidung] Anbieter:** Wird die Abholbestätigung per E-Mail-Link ohne Anmeldung genutzt (O-10)?
    - Der Test zeigt nur, ob der Link verstanden wird.
    - Ob Anbieter ihn im Alltag nutzen, zeigt erst der Pilot.
13. **[Test] Anbieter:** Ist eine freigegebene Dienstnummer als Treffpunkt-Telefon realistisch? Oder haben Vereine nur private Handys (SAF-15)?
14. **[Test] Platz auf dem Handy:** Stört die feste Anmeldeleiste beim Lesen der Detailseite?
15. **[Test] Sprache:** Fühlt sich „Sie“ für alle Altersgruppen richtig an (D-04)? Wirkt „Neue willkommen“ bevormundend?
16. **[Entscheidung] Anrufbeantworter und Rufbereitschaft** (Abweichung 5, O-07).
17. **[Entscheidung] Fragen ohne Konto** (Abweichung 4).
18. **[Entscheidung] Druckversion:** Ist sie im P0 nötig? Der Test kann nur Hinweise geben.
