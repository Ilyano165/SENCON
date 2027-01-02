# 01 · Design-Audit (Ist-Zustand)

Stand: 2. Januar 2027 · Code-Stand `a89d1ad` (Branch `claude/eloquent-tesla-pz3vu1`) · Produkt unter `prototype/`

## Belegkennung

| Kürzel | Bedeutung |
|---|---|
| **[B]** | Im Browser visuell geprüft: Chromium, 390 × 844 und 1366 × 900, eingeloggt mit den Testkonten der Seed-Daten. Screenshots unter `ist-screens/`. |
| **[A]** | Automatisiert geprüft: axe-core 4, WCAG 2.0 A/AA, 2.1 AA, 2.2 AA; DOM-Kennzahlen per Skript. |
| **[C]** | Nur aus dem Quellcode erschlossen, nicht im Browser angesehen. |
| **[N]** | Nicht geprüft. |

Was geprüft wurde: 35 Routen in beiden Viewports [B][A], insgesamt 72 Ansichten. Die übrigen 44 der 79 Routen kenne ich nur aus dem Code [C].

---

## 1. Technische Bestandsaufnahme

### 1.1 Architektur

| Bereich | Befund | Beleg |
|---|---|---|
| Framework | Keins. Vanilla-JS-SPA mit ES-Modulen, Komponenten sind Funktionen, die HTML-Strings liefern (`src/components/ui.js`: `esc`, `html`, `icon`, `btn`, `badge`, `avatar`, `alertBox`, `empty`, `loading`, `field`). | [C] |
| Routing | Hash-Routing, 79 Routen in `src/routes.js` | [C] |
| Layouts | `personShell`, `workspaceShell`, `linkShell` in `src/components/shell.js`; Team-Navigation separat in `src/pages/team/nav.js` (15 Punkte) | [C] |
| Seiten | 30 Dateien, 8 547 Zeilen unter `src/pages/` | [C] |
| Zustand | `src/store.js` (231 Zeilen), Serverdaten über `fetch`; kein globaler UI-Zustand wie Theme | [C] |
| Sicherheit im Frontend | Strenge CSP `script-src 'self'`, keine Inline-Skripte. Das erschwert auch Audit-Werkzeuge; axe lief deshalb mit `bypassCSP`, nur im Testkontext. | [A] |

### 1.2 Styling

| Bereich | Befund | Beleg |
|---|---|---|
| Stylesheets | 5 Dateien, 1 420 Zeilen: `tokens.css` 119, `base.css` 97, `components.css` 281, `layout.css` 108, `pages.css` 815 | [C] |
| Tokens | Gute Grundlage: Farben, 8 Schriftgrößen (`--fs-xs` 14 px bis `--fs-3xl` 48 px), Abstände, Radien 8/12/18/26/pill, 3 Schatten, Bediengrößen (`--btn-h` 52, `--field-h` 54, `--tap` 48) | [C] |
| Token-Treue | **Schwach.** 95 Hex-Werte außerhalb von `tokens.css` (pages 50, components 22, layout 23); 30 verschiedene `border-radius`- und 14 `box-shadow`-Werte | [C] |
| Schriftgrößen | 196 verschiedene `font-size`-Angaben in CSS und Seitencode, darunter 0.75, 0.8, 0.85, 1.1, 1.375, 2.25 und 3.4 rem fest verdrahtet | [C] |
| Inline-Styles | 468 `style=` in JS-Seiten, am häufigsten `font-size:1.25rem` (71), `1.2rem` (69), `margin:0` (51). Spitzenreiter je Seite: Team/Organisationen 52, Vor Ort 33, Organisation 22, Gebühren 20 | [C][A] |
| Breakpoints | Etwa 25 verschiedene Werte: 900 (12×), 960, 640, 600, 720, 800, 700, 520, 1000, 1024, 1100 usw.; teils `min-width`, teils `max-width` | [C] |
| Dark Mode | Nicht vorhanden. Kein `prefers-color-scheme`, kein `data-theme`, `theme-color` fest `#F6F3EC`. Die Team-Seitenleiste ist hart dunkel `#1E2A26`. | [C] |
| Bewegung | `prefers-reduced-motion` an 2 Stellen respektiert | [C] |
| Fokus | Einheitlicher Fokusring über `--focus-ring` (`base.css:23`, `components.css:20`) | [C] |

### 1.3 Schrift, Icons, Bilder

| Bereich | Befund | Beleg |
|---|---|---|
| Schriften | Lokal: Atkinson Hyperlegible Next (400/600/700) für Text, Fraunces variabel für Überschriften und Logo. Die Kombination ist gut lesbar, wirkt aber redaktionell-behördlich. | [B][C] |
| Icons | Lucide, 102 Pfade, einheitliche Strichstärke 2. Keine Emoji im UI-Code gefunden. **Ein Stärke, die bleiben sollte.** | [C] |
| Fotos | 16 lokale Unsplash-Fotos (Orte und Gegenstände, keine Personen), Nachweise in `assets/CREDITS.md` | [C] |
| Avatare | Initialen in Vollfarbkreisen (`.avatar`, Tönungen `#9A4A2E`, `#2F5D7C` hart codiert) | [C] |

### 1.4 Doppelte und konkurrierende Bausteine

| Aufgabe | Parallel existierende Lösungen | Folge |
|---|---|---|
| Beitrag | `.post` (Communities, `feed-ui.js`) und `.post-card` (Gemeinde-Mitteilungen, `municipalities.js`) | Zwei Beitragsdarstellungen, obwohl Gemeinde-Mitteilungen laut Produktregel in Gemeinde-Communities gehören |
| Nachricht | `.msg` (Hinweise im Team- und Kontobereich) und `.chat-msg` (Chat, 28 Regeln) | Namenskollision mit unterschiedlicher Bedeutung |
| Eingabe | `.composer` (Feed) und `.chat-composer` (17 Regeln) | Zwei Schreibfelder mit unterschiedlicher Logik für dieselbe Aufgabe |
| Checkliste | `.check-list` (7 Seiten) und `.checklist` (Prüfung, Events) | Gleicher Zweck, zwei Stile |
| Karten | `activity-card` (18 Regeln), `ticket-card` (11), `offer-card` (7), `person-card` (6), `eticket` (21), `community-card` (1), `org-row` (8) | Jede Domäne hat ihre eigene Karte, ohne gemeinsame Basis |
| Kennzahl | `kpi-grid` in 7 Seiten, aber keine CSS-Klasse `.kpi` (Werte inline) | Kennzahlkacheln ohne gemeinsamen Stil |

### 1.5 Stärken, die erhalten bleiben müssen

- **Barrierefreiheit:** axe fand in 56 Ansichten nur 2 Verstöße [A]. Fokusring, Überschriftenstruktur, Alternativtexte und Formularbeschriftungen sind sauber.
- **Rückmeldungen und Leerzustände:** Texte wie „Noch keine Tickets“ mit nächster Aktion, die Erklärung „keine privaten Nachrichten“ im Chat und Rollenabzeichen in Verwaltungsbereichen („Ihre Rolle: Inhaber/in“) sind vorbildlich [B].
- **Ehrlichkeit:** Nicht gemessene Werte werden als „–, werden nicht gemessen“ angezeigt (Profilaufrufe), Platzhalter als „[Telefonnummer folgt]“ [B].
- **Ein Icon-Set, eine Textschrift, kein Dekor.**

---

## 2. Seiteninventur und Bewertung

Skala 1–5:
- **V** = visuell (Hierarchie, Konsistenz, zeitgemäße Anmutung);
- **U** = Usability (Verständlichkeit, Auffindbarkeit, Rückmeldung);
- **T** = technisch (Responsive, axe, Code-Konsistenz).

Kennzahlen aus dem Skript [A]:
- **Höhe m:** Seitenhöhe auf dem Smartphone in px;
- **Inline:** `style=`-Attribute im gerenderten DOM;
- **<24:** Bedienziele kleiner als 24 px.

### Person und öffentlich

| Route | Seite | Beleg | V | U | T | Begründung |
|---|---|---|---|---|---|---|
| `/` | Start | [B][A] | 2 | 2 | 3 | Die Startseite ist noch die SENCON-Landingpage („Gruppen in Ihrer Nähe, die sich auf Neue freuen“, „Musterstadt · kostenlos · ohne Werbung“) statt eines Social-Feeds. Höhe m 7 382 px, 6–7 Schriftgrößen. Für Angemeldete identisch zu Gästen. |
| `/entdecken` | Entdecken | [B][A] | 3 | 2 | 3 | Segment „Gruppen für Neue \| Veranstaltungen \| Vor Ort“ mischt das alte Aktivitäten-Modell mit dem neuen. Höhe m 8 913 px, 735 DOM-Knoten. |
| `/communities` | Communities | [B][A] | 3 | 4 | 3 | Gute Erklärung („Auf CIRUNO wird nur in Communities geschrieben“), Tabs Beiträge/Entdecken/Gespeichert. Der Desktop-Feed ist schmal und in Karten gepackt. |
| `/community/:slug` | Community-Profil | [B][A] | 3 | 3 | 4 | Das Titelbild ist sehr hoch, Chat und Ankündigungen erscheinen als zwei gleichrangige umrandete Knöpfe. Auf dem Desktop nutzt der Feed etwa ein Drittel der Breite. 1 Ziel <24 px. |
| `/aktivitaet/:id` | Aktivität (alt) | [C] | – | – | – | Legacy-Erwartungskarte; parallel zu Veranstaltungen |
| `/veranstaltungen` | Veranstaltungen | [B][A] | 3 | 2 | 3 | Das Segment „Gruppenangebote \| Veranstaltungen \| Tickets“ vermischt drei Dinge. Karten sind gut lesbar. |
| `/veranstaltung/:id` | Veranstaltung | [B][A] | 4 | 4 | 4 | Die beste Seite: Datum, Ort, Veranstalter, Ticketstatus in klarer Reihenfolge |
| `/gemeinde/:slug` | Gemeinde öffentlich | [B][A] | 3 | 3 | 3 | Hero-Banner, Mitteilungen als eigene `.post-card`, 17 Inline-Styles |
| `/organisation/:slug` | Organisation öffentlich | [B][A] | 3 | 3 | 3 | 22 Inline-Styles, 1 Ziel <24 px auf dem Desktop |
| `/vor-ort` | Vor Ort | [B][A] | 2 | 3 | 2 | 33 Inline-Styles, 4 Ziele <24 px, Höhe m 8 399 px, 13 Kartentypen in einer Liste |
| `/login` | Anmelden | [B][A] | 4 | 4 | 4 | Klar, zweistufig (Kontakt, Code) |
| `/communities?tab=meine` | Meine Communities | [B][A] | 3 | 4 | 4 | Leerzustand gut |
| `/chats` | Chats | [B][A] | 3 | 4 | 4 | Gute Kontextbezeichnung (Ankündigungen/Community-Chat) und die Erklärung „keine privaten Nachrichten“. Auf dem Desktop ist die Liste schmal und die rechte Hälfte leer. |
| `/chat/:id` | Chat-Verlauf | [C] | – | – | – | Nicht angesehen |
| `/termine` | Termine | [B][A] | 3 | 2 | 4 | Alter Begriff neben „Tickets“: Was ist der Unterschied? |
| `/tickets` | Meine Tickets | [B][A] | 4 | 4 | 4 | Guter Leerzustand, aber das Segment „Gruppenangebote \| Veranstaltungen \| Tickets“ oben verwirrt |
| `/tickets/:id` | Eintrittskarte | [C] | – | – | – | Nicht angesehen (kein Ticket im Testkonto) |
| `/postfach` | Postfach | [B][A] | 3 | 4 | 4 | Solide Liste |
| `/konto` | Konto | [B][A] | 3 | 4 | 4 | Export und Löschung gut auffindbar |
| `/erstellen` | Erstellen | [B][A] | 3 | 3 | 4 | Drei Kacheln; die Bedingungen (wer darf was) sind nicht sofort sichtbar |

### Verwaltung

| Route | Seite | Beleg | V | U | T | Begründung |
|---|---|---|---|---|---|---|
| `/gemeinde/:slug/verwaltung` | Gemeindeverwaltung | [B][A] | 3 | 4 | 4 | Tabs, Rollenabzeichen, Kennzahlkacheln mit ehrlichen Untertiteln. 7 Schriftgrößen, Kacheln etwas groß. |
| `/organisation/:slug/verwaltung` | Organisationsverwaltung | [B][A] | 3 | 3 | 4 | 9 Tabs (Übersicht … Einnahmen …), auf dem Desktop horizontal abgeschnitten. Fünf Kacheln mit „0“ wirken leer. |
| `/veranstaltungen/meine` | Meine Veranstaltungen | [B][A] | 3 | 4 | 4 | – |
| `/veranstaltungen/verwalten/:id` | Veranstaltung verwalten | [C] | – | – | – | Nicht angesehen |
| `/einlass/:id` | Einlasskontrolle | [C] | – | – | – | Nicht angesehen; Kamera nur auf echtem Gerät prüfbar |
| `/anbieter` | Bereich für Gruppen | [B][A] | 2 | 2 | 3 | Banner „Vorschau – Beispieldaten“: simulierte Daten im Produkt. 1 Kontrastverstoß (axe), 6 Schriftgrößen. |
| `/meine-organisationen` | Meine Organisationen | [B][A] | 3 | 4 | 4 | – |

### CIRUNO-Team

| Route | Seite | Beleg | V | U | T | Begründung |
|---|---|---|---|---|---|---|
| `/team` | Tagesliste | [B][A] | 3 | 3 | 3 | Hart dunkle Seitenleiste mit 15 Punkten, ohne Gruppierung |
| `/team/moderation` | Moderation | [B][A] | 3 | 4 | 4 | Klare Fallliste |
| `/team/organisationen` | Organisationen | [B][A] | 2 | 3 | 2 | 52 Inline-Styles, 12 Ziele <24 px auf dem Desktop |
| `/team/betrieb` | Betrieb | [B][A] | 3 | 3 | 3 | axe: scrollbarer Bereich ohne Tastaturfokus (mobil) |
| `/team/gebuehren` | Gebühren | [B][A] | 3 | 3 | 3 | 20 Inline-Styles |
| `/team/pruefung`, `/team/meldung/:id`, `/team/pilot`, `/team/kennzahlen`, `/team/zeit` u. a. | übrige Team-Seiten | [C] | – | – | – | Nicht angesehen |

### Nur im Code bekannt [C]

`/anmelden/:id/:date`, `/termin/:id`, `/niemand-da/:id`, `/nachbereitung/:id`, `/rueckfrage/:id`, `/vorlieben`, `/so-funktionierts`, `/hilfe`, `/regeln`, `/melden`, Rechtstexte, `/komponenten`, `/communities/neu`, `/einladung/:token`, `/gemeinden`, `/gemeinde/:slug/mitteilung/:pid`, `/gemeinde-einladung/:token`, `/meine-gemeinden`, `/organisation/neu`, `/organisation-einladung/:token`, `/veranstaltungen/neu`, `/veranstaltung-einladung/:token`, `/einlass-einladung/:token`, `/ticket-uebernehmen/:token`, `/anbieter/*` (7), `/team/aktivitaet/:id`, `/team/abholung`, `/team/fragen`, `/team/aktivitaeten`, `/team/anmeldungen`, `/team/telefon`, `/404`.

---

## 3. Rollenperspektive

| Rolle | Womit sie startet | Was heute stört [B] | Was sie braucht |
|---|---|---|---|
| Gast | SENCON-Landingpage | Versteht nicht, dass CIRUNO eine Community-App ist | Kurz: was CIRUNO ist, Communities und Termine vor Ort, Anmelden |
| Mitglied | dieselbe Landingpage | Kein Feed aus den eigenen Communities; Beiträge liegen unter Communities › Beiträge | Start = Feed der eigenen Kreise |
| Community-Admin | Community-Profil | Verwaltung, Mitglieder und Chat-Einstellungen verteilt; Rechte nicht auf einen Blick | Kontextmenü „Verwalten“ direkt an der Community |
| Moderator | Community-Profil | Moderationszustände sind im Feed kaum von normalen Beiträgen zu unterscheiden [C] | Markierter Moderationszustand, Warteschlange |
| Organisationsmitarbeiter | „Meine Organisationen“ | 9 Tabs; leere Kennzahlen dominieren | Aufgaben zuerst (Entwürfe, Anfragen), Kennzahlen danach |
| Veranstalter | „Meine Veranstaltungen“ | Ticketarten, Teilnehmende und Einlass verteilt [C] | Eine Veranstaltungs-Zentrale mit Status oben |
| Einlasspersonal | Einladungslink → `/einlass/:id` | Nicht angesehen [C] | Vollbild-Scanner, riesige Zustände, Netzstatus |
| Gemeindemitarbeiter | Gemeindeverwaltung | Mitteilungen als eigene Struktur neben Communities | Offizielle Gemeinde-Community als Kanal |
| CIRUNO-Team | `/team` | Dunkle Sonderwelt, 15 ungeordnete Punkte | Gruppiert: Prüfen · Moderieren · Netzwerk · Betrieb |

---

## 4. Gesamturteil

Das aktuelle Design ist **solide gebaut, aber falsch positioniert**:
- **Technisch** (Barrierefreiheit, Icons, Fokus, Leerzustände) liegt es über dem Durchschnitt.
- **Visuell** ist es ein ruhiges, gut lesbares Gemeindeportal für ältere Erwachsene, das Erbe von SENCON. Eine zeitgemäße Social-App ist es nicht.
- **Strukturell** leben zwei Produkte nebeneinander: das alte Aktivitäten- und Gruppenangebotsmodell und das neue Community-, Veranstaltungs- und Ticketmodell.

Den größten Schaden richtet nicht die Farbe an, sondern die Informationsarchitektur (02, 03). Den größten technischen Hebel hat die Token-Treue: 468 Inline-Styles, 196 Schriftgrößen, 25 Breakpoints. Solange diese Werte verstreut sind, kann kein neues Design konsistent umgesetzt werden (05, 10).

Durchschnitt der 27 bewerteten Tabellenzeilen (aus 35 angesehenen Routen, einige zusammengefasst): V 3,0 · U 3,3 · T 3,5.
