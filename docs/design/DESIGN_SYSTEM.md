# SENCON Designsystem (Prototyp v1)

Stand: 8. Dezember 2026 (nach der abschließenden Konsistenzprüfung). Grundlage sind [PRODUCT_DECISIONS.md](../produkt/PRODUCT_DECISIONS.md) und die übrigen Dokumente in `docs/produkt`. Diese gelten weiter als verbindlich.

Umgesetzt ist das System in `prototype/src/styles/tokens.css`. Alle Werte unten stammen von dort.

Eine lebende Übersicht aller Bausteine und Zustände zeigt der Prototyp unter `#/komponenten`.

---

## 1. Haltung

Das System folgt drei Leitsätzen:

| Leitsatz | Was er praktisch bedeutet |
|---|---|
| **Ruhig statt laut** | Eine Hauptfarbe, eine Akzentfarbe. Keine Verläufe, kein Glas, keine Schmuckanimationen. Animationen nur für Rückmeldung (160 ms) und abschaltbar über `prefers-reduced-motion`. |
| **Vorher wissen, was passiert** | Jede Aktivität beantwortet dieselben elf Fragen in derselben Reihenfolge (Erwartungskarte). Jede Aktion sagt, was danach passiert. |
| **Erwachsen, nicht „seniorengerecht“** | Große Schrift und große Flächen sind Standard für alle, kein Sondermodus. Keine Cliparts, keine Großeltern-Stockfotos, kein „Senior“ in Texten (D-03). Ansprache mit „Sie“ (D-04). |

Bewusst vermieden wurden:

- Dashboard-Kacheln auf der Startseite;
- Karussells;
- Sternebewertungen (ausgeschlossen in FEATURE_PRIORITIES);
- Profilbilder fremder Menschen;
- Zähler, die Druck machen (zum Beispiel „Nur noch 2 Plätze!“ in Rot).

---

## 2. Farben

Die Farbwelt ist warm: Papierton statt reinem Weiß, Tannengrün statt Tech-Blau. Das soll an Gemeindehaus, Park und Vereinsheim erinnern, nicht an Banking-Apps.

### Grundfarben

| Token | HEX | Verwendung |
|---|---|---|
| `--c-paper` | `#F6F3EC` | Seitenhintergrund |
| `--c-surface` | `#FFFFFF` | Karten, Formulare, Dialoge |
| `--c-surface-2` | `#EFEAE0` | Ruhige Flächen, Fußbereich, Platzhalter |
| `--c-surface-3` | `#E6DFD2` | Inaktive Stufen, Fortschrittsbalken-Grund |
| `--c-border` | `#D8D0C2` | Trennlinien, Kartenränder (dekorativ) |
| `--c-border-strong` | `#8C8476` | Ränder von Eingabefeldern (3,7 : 1 auf Weiß) |
| `--c-ink` | `#1B2420` | Text |
| `--c-ink-2` | `#4A5550` | Zweittext |

### Hauptfarbe „Tannengrün“ (Primär)

| Token | HEX | Verwendung |
|---|---|---|
| `--c-primary` | `#1F5248` | Primäre Schaltflächen, Links, aktive Navigation |
| `--c-primary-hover` | `#163D35` | Hover |
| `--c-primary-pressed` | `#10302A` | Gedrückt |
| `--c-primary-soft` | `#E1ECE8` | Ausgewählte Filter, aktive Navigation, Fokus-Hof |

### Akzent „Ziegel“ (Sekundär)

Die Akzentfarbe ist **reserviert für „Neue willkommen“ und die Abholung**. Sie kommt sonst nirgends vor. So lernt man in wenigen Sekunden: Ziegelrot heißt „hier kümmert sich jemand um Neue“.

| Token | HEX | Verwendung |
|---|---|---|
| `--c-accent` | `#B4472A` | Icon „Hand mit Herz“, Abholpunkt auf der Skizze |
| `--c-accent-soft` | `#F8E6DD` | Hintergrund des Willkommen-Blocks |
| `--c-accent-line` | `#E7B9A6` | Rand des Willkommen-Blocks |
| Text auf Akzentflächen | `#8F3519` | „Neue werden um 9:50 Uhr abgeholt“ |
| `--c-sun` | `#F3CF7A` | Nur als Fläche (Markierung im Logo), nie für Text |

### Statusfarben

Status wird nie nur über Farbe vermittelt, immer zusätzlich über Icon und Text.

| Status | Text/Icon | Fläche |
|---|---|---|
| Erfolg | `#2D6A43` | `#E2F0E6` |
| Hinweis | `#7F5300` | `#FBEFD2` |
| Fehler | `#A3261C` | `#FBE6E3` |
| Info | `#22557C` | `#E3EDF5` |

### Gemessene Kontraste (WCAG 2.1)

Berechnet mit der WCAG-Formel, nicht geschätzt.

| Paar | Verhältnis | Ergebnis |
|---|---|---|
| Text auf Papier | 14,4 : 1 | AAA |
| Zweittext auf Papier / Weiß / Surface-2 | 7,0 / 7,8 / 6,5 : 1 | AAA / AAA / AA |
| Weiß auf Tannengrün (Schaltfläche) | 8,9 : 1 | AAA |
| Tannengrün auf Primary-soft | 7,4 : 1 | AAA |
| Willkommen-Text auf Weiß / auf Accent-soft | 7,8 / 6,5 : 1 | AAA / AA |
| Erfolg / Hinweis / Fehler / Info auf Weiß | 6,5 / 6,7 / 7,4 / 7,9 : 1 | AA–AAA |
| Feldrand auf Weiß (Nicht-Text, 1.4.11) | 3,7 : 1 | erfüllt (≥ 3) |
| Team-Navigation hell auf dunkel | 11,7 : 1 | AAA |

**Offen:** Die Karten-Ränder (`--c-border`) erfüllen 3 : 1 nicht. Das ist zulässig, weil Karten auch ohne Rand durch Fläche und Abstand erkennbar sind. Eingabefelder, Auswahlkarten im ausgewählten Zustand und Schaltflächen haben kräftige Ränder.

---

## 3. Typografie

| Rolle | Schrift | Warum |
|---|---|---|
| Text, Bedienelemente | **Atkinson Hyperlegible Next** (400/600/700) | Entwickelt vom Braille Institute für Menschen mit eingeschränktem Sehvermögen. Eindeutige Zeichen (I/l/1, 0/O). Wirkt modern, nicht medizinisch. |
| Große Überschriften | **Fraunces** (variabel, „SOFT“-Achse) | Weiche Serifen geben Wärme und Persönlichkeit. Nur ab 30 px, damit die Lesbarkeit nicht leidet. |

Beide Schriften liegen lokal im Projekt (OFL-Lizenz), ohne externe Abrufe.

### Größen

Die Fließtext-Grundgröße ist 18 px, nicht 16 px.

| Token | px | Gewicht | Einsatz |
|---|---|---|---|
| `--fs-3xl` | 48 | Fraunces 600 | Startseiten-Überschrift (Desktop) |
| `--fs-2xl` | 38 | Fraunces 600 | Seitenüberschrift H1 |
| `--fs-xl` | 30 | Fraunces 600 | H1 mobil, Abschnittsköpfe |
| `--fs-lg` | 24 | 700 | H2 |
| `--fs-md` | 20 | 700 | Kartentitel, H3 |
| `--fs-base` | 18 | 400 | Fließtext, Eingaben |
| `--fs-sm` | 16 | 400/600 | Metadaten, Hinweise. Untergrenze im Personenbereich |
| `--fs-xs` | 14 | 600/700 | Nur Team-Bereich und Großbuchstaben-Kicker |

- Zeilenhöhen: 1,2 (Überschriften), 1,35 (Titel), 1,55 (Text).
- Textbreite höchstens etwa 68 Zeichen.
- Zahlen in Tabellen sind tabellarisch gesetzt.
- Uhrzeiten stehen immer mit „Uhr“ (9:50 Uhr), Daten immer mit Wochentag (Samstag, 12. Dezember).

---

## 4. Abstände und Raster

- **4-px-Raster:** 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 · 80 (`--s-1` … `--s-20`).
- **Seitenrand:** 20 px mobil, 32 px ab 900 px.
- **Inhaltsbreite:** höchstens 1200 px; Lesespalten (Anmeldung, Nachbereitung) höchstens 640 px.

Breakpoints, mobil zuerst:

| ab | Änderung |
|---|---|
| 600 px | Karten zweispaltig, Filter nebeneinander |
| 900 px | Kopfnavigation statt Tab-Leiste unten; Detailseite zweispaltig mit mitlaufendem Anmeldekasten |
| 1000 px | Arbeitsbereiche (Anbieter, Team) mit Seitennavigation statt Leiste oben |
| 1100 px | Anbieter-Assistent mit Live-Vorschau daneben |

Radien:

- 8 px: klein, Badges;
- 12 px: Felder, Schaltflächen;
- 18 px: Karten;
- 26 px: Fotos, Heldenflächen.

Schatten werden nur für Hover und Dialoge eingesetzt, nicht dauerhaft.

---

## 5. Bedienelemente

### Größen

| Element | Höhe | Regel |
|---|---|---|
| Jede Trefffläche | ≥ 48 px | Auch kleine Schaltflächen, Chips, Tabs, Links in Listen. Ausgenommen sind Links mitten im Fließtext. Das liegt deutlich über WCAG 2.2 AA (24 px). |
| Schaltfläche | 52 px (groß 60 px) | Text immer ausgeschrieben, Icon nur ergänzend |
| Eingabefeld | 54 px | Label immer sichtbar über dem Feld, nie nur als Platzhalter |

### Schaltflächen

| Variante | Einsatz |
|---|---|
| Primär (Tannengrün gefüllt) | Höchstens eine je Bildschirmbereich: „Ich komme“, „Code anfordern“, „Verbindlich anmelden“ |
| Sekundär (Rand) | Gleichwertige Alternative: „Frage stellen“, „Vorlieben angeben“ |
| Ruhig (ghost) | Nebenaktionen: Merken, Teilen, Kalender |
| Willkommen (Ziegel) | Nur in Abhol-Zusammenhängen |
| Gefahr (Rot) | Endgültige Handlungen in Bestätigungsdialogen: Konto löschen, Maßnahme ausführen |

Zustände:

- **Hover:** dunkler.
- **Gedrückt:** noch dunkler.
- **Fokus:** 3 px Ring in Tannengrün mit hellem Hof. Er ist auf jedem Hintergrund sichtbar und erscheint nur bei Tastaturbedienung (`:focus-visible`).
- **Deaktiviert:** grau mit Text „nicht verfügbar“, wo nötig.
- **Lädt:** Spinner und „Wird gesendet …“.

### Formulare

- **Fehlerzustand:** roter Rand, Fehlertext mit Icon direkt unter dem Feld. Der Text sagt, was zu tun ist, zum Beispiel „Bitte geben Sie eine 5-stellige Postleitzahl ein“, nicht nur „Ungültig“. Der Fokus springt zum ersten Fehler.
- **Pflicht und optional:** Optionale Felder sind mit „(freiwillig)“ markiert, nicht die Pflichtfelder mit Sternchen.
- **Auswahlkarten:** Radio und Checkbox als große Karten mit Titel und Erklärung. Die ganze Karte ist klickbar; der Zustand ist über Haken, Rand und Fläche erkennbar.
- **Segmentierte Auswahl:** für 2 bis 4 kurze Optionen, zum Beispiel „Begleitung: Nein / 1 / 2“.
- **Code-Eingabe:** ein Feld mit großen Ziffern und `autocomplete="one-time-code"` (SMS-Vorschlag auf dem Handy), statt sechs Einzelfeldern, die mit Screenreadern und beim Einfügen Probleme machen.

### Filter

Nach D-12 gibt es drei Hauptfilter als große, beschriftete Felder mit aktuellem Wert: **Wann · Entfernung · Interesse**.

- Die Felder öffnen ein Auswahlblatt: von unten auf dem Handy, als Dialog am Desktop.
- „Mehr Filter“ zeigt die Zahl aktiver Zusatzfilter.
- Aktive Filter erscheinen als entfernbare Chips über der Ergebnisliste.
- Ohne Treffer zeigt die Seite keinen leeren Bildschirm, sondern konkrete Auswege: „Auf 25 km erweitern“, „Alle Termine zeigen“, „Filter zurücksetzen“.

### Karten

| Karte | Inhalt |
|---|---|
| **Aktivitätskarte** | Foto mit Kategorie, Datum und Uhrzeit mit Regelmäßigkeit, Titel, Ort und Entfernung, Kosten, Anstrengung, Abholzeile in Ziegelrot. Ausgebucht wird als Hinweis-Badge gezeigt, nicht versteckt. **Die Karte erscheint nur, wenn die Zusage „Neue willkommen“ geprüft ist** (`welcomeConfirmed`, D-05). Eine Abholzeile ohne geprüfte Zusage gibt es nicht. |
| **Erwartungskarte** | Elf Fragen in fester Reihenfolge, jede mit Icon. Die Antwort steht als Satz, nicht als Kürzel. |
| **Personenkarte** | Initialen-Avatar, Rolle als Badge (Ansprechperson / Vertretung), Vorname, Funktion. **Keine Telefonnummer auf der Karte.** Im Produkt verlangt NEW-01 ein Foto mit Einwilligung; die Initialen sind eine Prototyp-Abweichung. |
| **Treffpunkt-Telefon** | Erscheint nur nach der Anmeldung (Mein Termin, Erinnerung, „Niemand da?“) und nur, wenn es eine freigegebene Dienstnummer ist (SAF-15). Fehlt sie, steht dort das Team-Telefon mit Sprechzeiten. Nummern werden nie als `tel:`-Link ausgegeben, solange sie erfunden sind. |
| **Listeneintrag** | Für Termine, Aufgaben und Nachrichten: ganze Zeile klickbar, Pfeil rechts |

### Navigation

| Bereich | Navigation |
|---|---|
| **Person, mobil** | Tab-Leiste unten mit 4 Zielen (Start, Entdecken, Termine, Nachrichten) und Zählern für Neues. Oben nur das Logo. |
| **Person, Desktop** | Kopfnavigation mit denselben Zielen und „Konto“. |
| **Anbieter und Team** | Seitennavigation; unter 1000 px eine waagerecht scrollbare Leiste. Der Team-Bereich ist bewusst dunkel und dichter, damit man nie verwechselt, in welcher Rolle man ist. |
| **Demo-Leiste** | Schwarz-gelb gestreift, ganz oben: Rollenwechsel Person / Anbieter / Team und „Zurücksetzen“. Klar als Prototyp-Werkzeug erkennbar, nicht als Produktteil. |
| **E-Mail-Link-Seiten** | Ohne Navigation, nur eine Aufgabe, mit Hinweis „Geöffnet aus Ihrer E-Mail · ohne Anmeldung“ (D-23). |

### Dialoge und Bestätigungen

Dialoge nutzen das native `<dialog>` mit Fokusfalle, Escape zum Schließen und Rückgabe des Fokus.

- Auf dem Handy erscheinen sie als Blatt von unten.
- Bestätigungen nennen die Folge („Die Gruppe wird informiert“).
- Die bestätigende Schaltfläche beschreibt die Handlung („Abmelden“), nicht „OK“.

Nach jeder Aktion erscheint eine kurze Meldung unten:

- Sie wird über `aria-live` vorgelesen.
- Höchstens zwei Meldungen sind gleichzeitig sichtbar; sie verschwinden nach 4 Sekunden.
- Sie enthalten nie die einzige Information: Was wichtig ist, steht auch auf der Seite.

### Rückmeldungs-Zustände

| Zustand | Gestaltung |
|---|---|
| Laden | Skelett-Karten in Kartenform statt Spinner über der ganzen Seite. Zum Testen: `#/entdecken?laden=1`. |
| Leer | Icon, Satz in Klartext, nächster Schritt als Schaltfläche |
| Fehler | Alert-Kasten mit Icon, Ursache und Ausweg (zum Beispiel Team-Telefon) |
| Erfolg | Großes Häkchen, Überschrift mit Vorname („Sie sind dabei, Erika!“), was jetzt passiert |
| Nicht verfügbar | Vom Team ausgesetzte Aktivität: Leer-Zustand „Diese Aktivität ist derzeit nicht verfügbar“ mit Weg zur Übersicht. Bei bestehender Anmeldung: Warn-Alert auf „Mein Termin“ statt Abholversprechen. |
| Prototyp-Hinweis (`.sim-note`) | Gestrichelter, gelblicher Kasten mit Text „Prototyp: …“. Nur für Hinweise an Testende (z. B. „Bitte erfundene Angaben verwenden“). Gehört nicht zum Produkt und fällt beim Bau weg. |

### Icons

- Lucide (ISC-Lizenz), Linien 2 px, 24 px Standard.
- Icons stehen immer **neben** Text, nie allein. Ausnahme: Symbol-Schaltflächen mit `aria-label`.
- Dekorative Icons sind `aria-hidden`.

---

## 6. Bilder

Bildregeln (Herkunft in `prototype/assets/CREDITS.md`):

- **Nur Orte und Dinge, keine Menschen.** Stockfotos lächelnder Älterer wirken austauschbar und stigmatisierend. Fremde Gesichter würden vortäuschen, dass genau diese Menschen in der Gruppe sind.
- **Passend zur Situation:** Waldweg für den Spaziergang, Notenblatt fürs Singen, Werkzeug fürs Reparatur-Café.
- **Treffpunkte als Skizze:** Wo kein echtes Foto vorliegt, zeigt eine schematische Skizze mit rotem Abholpunkt den Ort, zusammen mit einer Wegbeschreibung in Worten. Im echten Betrieb lädt der Anbieter ein eigenes Treffpunkt-Foto hoch; das ist nach ANB-03 Pflicht. Die Skizze ist eine Prototyp-Abweichung.
- **Menschen** erscheinen im Prototyp nur als Initialen-Avatar mit Vornamen. Im Produkt gilt NEW-01: Foto der Ansprechperson mit dokumentierter Einwilligung. Ob Initialen oder Fotos mehr Vertrauen schaffen, ist eine Testfrage ([USABILITY_TESTPLAN](USABILITY_TESTPLAN.md), F13).
- **Beispieldaten:** Web-Adressen auf `.example`, E-Mail-Adressen auf `example.org`, Telefonnummern erfunden (siehe [PROTOTYPE_OVERVIEW §6](PROTOTYPE_OVERVIEW.md#6-sicherheit-und-datenschutz)).

---

## 7. Sprache (Mikrotexte)

- „Sie“, kurze Sätze, aktive Verben.
- Keine Anglizismen, wo es Deutsch gibt („Anmelden“ statt „Booking“).
- Zahlen konkret: „Gerd wartet ab 9:50 Uhr am Kiosk“ statt „Sie werden betreut“.
- Ehrlich bei Grenzen: „Unser Telefon ist Mo–Fr 9–17 Uhr besetzt, also jetzt nicht.“ Keine Versprechen, die der Betrieb nicht hält.
- Druckfrei: „Kein Problem, ein Klick genügt“ beim Abmelden. „Das ist völlig in Ordnung“ beim Nach-Hause-Gehen.
- Neue willkommen heißt im Text immer konkret „Neue werden um X Uhr abgeholt“.
- Keine Versprechen über Erreichbarkeit, die nicht gesichert sind: kein „Anrufbeantworter“, solange er nicht entschieden ist; „SENCON ist keine Notrufstelle. Bei Gefahr: 110“.
- Keine Personenannahmen über Ansprechpersonen: „Gerd sieht nur Ihren Vornamen“ statt „Sie sieht …“.

---

## 8. Barrierefreiheit (Checkliste für den Prototyp)

| Kriterium | Umsetzung |
|---|---|
| Struktur | Sprachangabe `de`, ein H1 pro Seite, Fokus springt nach Seitenwechsel zur H1, Sprunglink „Zum Inhalt“ |
| Bedienung | Alle Funktionen per Tastatur; sichtbarer Fokus; keine Zeitlimits außer der Code-Gültigkeit (10 Min., erklärt) |
| Kontraste und Größen | Kontraste siehe 2; Schrift bis 200 % zoombar ohne Verlust; Treffflächen ≥ 48 px |
| Status | Formularfehler stehen am Feld und sind mit `aria-describedby` verknüpft; Status nie nur über Farbe |
| Bewegung | `prefers-reduced-motion` schaltet alle Übergänge ab |
| Druck | Termin und Teilnehmerliste sind druckbar (Navigation wird ausgeblendet) |

**Nicht geprüft:** Tests mit echten Screenreadern (VoiceOver, TalkBack, NVDA) und mit Menschen mit Seh- oder Motorikeinschränkungen. Das ist Teil der Usability-Tests.
