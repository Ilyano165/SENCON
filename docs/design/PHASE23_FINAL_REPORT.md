# Phase 23 · Designstrategie – Abschlussbericht

Stand: 2. Januar 2027 · Analyse- und Konzeptphase. **Am Produkt (`prototype/`) wurde nichts verändert**: keine Komponenten, keine Seiten, keine Datenbank, keine API, keine Rechte. Neu sind ausschließlich `docs/design/00–11`, dieser Bericht, `docs/design/ist-screens/`, `docs/design/lab-screens/` und der isolierte Prototyp `design-lab/`. Die bestehenden Dokumente `DESIGN_SYSTEM.md`, `PROTOTYPE_OVERVIEW.md` und `USABILITY_TESTPLAN.md` sind unverändert.

## Dokumente

| Datei | Inhalt |
|---|---|
| [00_CIRUNO_DESIGN_BRIEF.md](00_CIRUNO_DESIGN_BRIEF.md) | Marken- und Designvision, Prinzipien, Empfehlung |
| [01_DESIGN_AUDIT.md](01_DESIGN_AUDIT.md) | Technische Bestandsaufnahme, Seiteninventur mit Noten, Rollenperspektiven |
| [02_UX_AUDIT.md](02_UX_AUDIT.md) | 18 UX-Probleme mit Priorität, getrennt von Geschmacksfragen |
| [03_INFORMATION_ARCHITECTURE.md](03_INFORMATION_ARCHITECTURE.md) | Navigation je Gerät, Begriffe, Rollen-Sichtbarkeit |
| [04_VISUAL_DIRECTIONS.md](04_VISUAL_DIRECTIONS.md) | Drei Richtungen, alle Aspekte, Paletten hell/dunkel mit gemessenen Kontrasten, Empfehlung |
| [05_DESIGN_SYSTEM_ARCHITECTURE.md](05_DESIGN_SYSTEM_ARCHITECTURE.md) | Tokens, Theme-Mechanik, Typografie, Breakpoints, Migration, Durchsetzung |
| [06_COMPONENT_INVENTORY.md](06_COMPONENT_INVENTORY.md) | Bestehende und geplante Bausteine, Dubletten |
| [07_RESPONSIVE_STRATEGY.md](07_RESPONSIVE_STRATEGY.md) | Regeln für Smartphone, Tablet, Desktop, Zoom |
| [08_ACCESSIBILITY_AUDIT.md](08_ACCESSIBILITY_AUDIT.md) | axe-Ergebnisse Produkt und Lab, WCAG-2.2-Anforderungen, manuelle Prüfliste |
| [09_SCREEN_BY_SCREEN_PLAN.md](09_SCREEN_BY_SCREEN_PLAN.md) | Neugestaltung jeder relevanten Seite |
| [10_DESIGN_IMPLEMENTATION_ROADMAP.md](10_DESIGN_IMPLEMENTATION_ROADMAP.md) | Phasen D0–D7 |
| [11_OPEN_DECISIONS.md](11_OPEN_DECISIONS.md) | 14 offene Entscheidungen mit Empfehlung |
| [`design-lab/README.md`](../../design-lab/README.md) | Bedienung des Prototyps |

## Bilder

- **Ist-Zustand** (Kontaktbögen, Produkt mit Seed-Daten): `ist-screens/ist-mobil-1…3.jpg`, `ist-screens/ist-desk-1…4.jpg`
- **Drei Richtungen nebeneinander** (A | B | C): `lab-screens/<screen>-desktop-light.jpg`, `-desktop-dark.jpg`, `-smartphone.jpg` für die Screens feed, community, post, discover, profile

Beispiel: ![Feed, drei Richtungen, hell](lab-screens/feed-desktop-light.jpg)

Die Bilder wurden vor der letzten Korrektur des Feldrahmens im Dark Mode (Kontrast 3 : 1) aufgenommen. Diese Änderung ist im Bild kaum sichtbar; der aktuelle Stand ist im Lab zu sehen.

## Was wie geprüft wurde

| Stufe | Umfang |
|---|---|
| Tatsächlich im Browser angesehen [B] | 36 Produktrouten × 2 Viewports (390/1366 px) mit passenden Testkonten; alle Lab-Screens in 3 Richtungen × 2 Modi × Desktop/Smartphone |
| Automatisiert [A] | axe-core 4 (WCAG 2.0 A/AA, 2.1 AA, 2.2 AA): 72 Produktansichten → 2 Verstöße; 156 Lab-Ansichten → 0 Verstöße (auf finalem Stand erneut ausgeführt). Lab-Funktionstest 222/222, 0 JS-Fehler. Überlauftest bei 320/390/640 px. Kontrastrechnung aller Tokenpaare. DOM-Kennzahlen (Inline-Styles, Schriftgrößen, Zielgrößen) |
| Nur aus dem Code [C] | 43 der 79 Routen, u. a. Chat-Verlauf, E-Ticket, Einlass, Veranstaltung verwalten, Community-Einstellungen, die meisten Team-Seiten (Liste in 01) |
| Nicht geprüft [N] | echte Geräte, Safari/iOS, Screenreader, Tablet-Ansicht automatisiert, Hochkontrastmodus, Firefox |

---

## Antworten auf die 14 Fragen

### 1. Wie gut ist das aktuelle CIRUNO-Design wirklich?

Technisch gut, gestalterisch veraltet, strukturell gespalten.
- **Technisch:** Barrierefreiheit (axe fast fehlerfrei), ein Icon-Set, gute Leer- und Fehlerzustände und ehrliche Kennzeichnungen sind überdurchschnittlich.
- **Gestalterisch:** Die Oberfläche ist das SENCON-Gemeindeportal für ältere Erwachsene geblieben: Papierton, Fraunces, 18 px, große Karten. Nach einer Social-App sieht sie nicht aus.
- **Strukturell:** Die Startseite verkauft noch das alte Produkt.

Durchschnittsnoten der bewerteten Seiten: visuell 3,0 · Usability 3,3 · technisch 3,5 von 5.

### 2. Was sind die größten gestalterischen Schwächen?

1. Kein Dark Mode und keine Theme-Architektur.
2. Die Token-Disziplin ist gebrochen: 468 Inline-Styles, 196 Schriftgrößen, 95 Hex-Werte außerhalb der Tokens, etwa 25 Breakpoints.
3. Jede Domäne hat ihre eigene Karte (7 Kartentypen ohne gemeinsame Basis).
4. Desktop-Layouts verschenken Fläche (Feed auf einem Drittel der Breite, leere Chat-Hälfte).
5. Die Herkunft eines Beitrags (Community) ist schwächer gestaltet als die Person, obwohl sie die Kernregel des Produkts ist.

### 3. Was sind die größten UX-Probleme?

Drei sind kritisch (02):
- **U-01:** Die Startseite ist die SENCON-Landingpage statt des eigenen Feeds.
- **U-02:** Aktivitäten, Gruppenangebote und Termine laufen parallel zu Veranstaltungen und Tickets, zwei Produktmodelle in einer Navigation.
- **U-03:** Gemeinde-Mitteilungen sind eine eigene Beitragsstruktur außerhalb von Communities.

Dazu kommen hohe Probleme:
- der Community-Kopf mit schwacher Primäraktion und „Austreten“ als Link;
- 9 Tabs in der Organisationsverwaltung;
- „Erstellen“ zeigt Optionen, die man nicht nutzen darf;
- der Vorschaubereich mit Beispieldaten (`/anbieter`).

### 4. Welche Komponenten sind inkonsistent?

- Beitrag: `.post` und `.post-card`.
- Eingabe: `.composer` und `.chat-composer`.
- Hinweis: `.msg` und `.chat-msg`.
- Liste: `.check-list` und `.checklist`.
- Sieben Kartentypen: `activity-card`, `ticket-card`, `offer-card`, `person-card`, `eticket`, `community-card`, `org-row`.
- `kpi-grid` ohne eigenen Stil.
- `muni-logo` auch für Organisationen.
- Drei Shells (`person`, `workspace`, `link`) plus eine eigene Team-Navigation.

Details und Zielbausteine in 06.

### 5. Welche Seiten benötigen die meiste Aufmerksamkeit?

1. Start (`/`).
2. Entdecken, Veranstaltungen, Tickets, Termine (Begriffschaos).
3. Community-Profil.
4. Vor Ort.
5. Organisationsverwaltung.
6. Team/Organisationen (52 Inline-Styles, 12 zu kleine Ziele).
7. Bereich für Gruppen (`/anbieter`).

### 6. Wie sollte die zukünftige Navigation aussehen?

Fünf Ziele auf allen Geräten: **Start · Entdecken · Erstellen · Chats · Profil**. Benachrichtigungen über die Glocke.
- **Smartphone:** untere Tab-Leiste.
- **Tablet:** Icon-Seitenleiste.
- **Desktop:** Seitenleiste mit „Ihre Communities“ und eine Kontextspalte.

Tickets gehören ins Profil, Veranstaltungen und „In der Nähe“ in Entdecken. Verwaltung erscheint nur im Kontext (am Objekt und im Profil unter „Verwalten“), nie als globaler Punkt. Der Team-Bereich nutzt dieselbe Shell, gruppiert in 6 Gruppen statt 15 Punkten (03).

### 7. Welche drei visuellen Konzepte wurden entwickelt?

- **A · Social Editorial:** Lokaljournalismus, Rubrikzeilen, Fraunces-Schlagzeilen, keine Karten, Tannengrün + Ziegel.
- **B · Modern Community:** Seitenleiste, Karten mit weichem Schatten, Kennfarbe je Community (Leiste, Pille, Punkt), Smaragd.
- **C · Refined Social:** Tinte auf Weiß bzw. Nebelweiß auf Fast-Schwarz, Aushang-Gelb als einziger Akzent, Zeilen statt Karten, Kreis-Marke (Community-Zeichen mit Autor-Avatar).

Alle drei sind im Lab in hell und dunkel, auf Desktop und Smartphone klickbar.

### 8. Was unterscheidet diese Konzepte?

Nicht die Farbe allein, sondern das **Ordnungsprinzip**:
- **A** ordnet wie eine Zeitung: Rubrik, Schlagzeile, Trennlinie.
- **B** ordnet wie eine App-Sammlung: Karte je Inhalt, Farbe je Community.
- **C** ordnet wie ein Aushang: Zeile je Inhalt, Herkunft als Zeichen, ein einziges Signal in Gelb.

Daraus folgen unterschiedliche Navigationen (obere Leiste bei A, Seitenleiste bei B und C), Radien (4–8 / 10–20 / 4–10), Schatten (keine / durchgehend / keine) und Schriften (Fraunces / Atkinson / Schibsted Grotesk). Vollständige Tabelle in 04.

### 9. Welches Konzept empfiehlst du?

**C · Refined Social**, ergänzt um die offizielle Mitteilung aus A und die Kennfarbe aus B, diese aber nur im Zeichen. Gründe:
- Nur C macht die harte Produktregel „jeder Beitrag gehört zu einer Community“ an jedem Beitrag als Bildzeichen sichtbar.
- Zeilen und Linien tragen vom Feed bis zu den vielen Verwaltungsflächen dieselbe Sprache.
- Der neutrale Grund lässt Fotos und lokale Inhalte die Farbe bringen.
- Aushang-Gelb knüpft an Schwarzes Brett und Schaukasten an, ohne nostalgisch zu wirken.

Aufgegeben werden Papierton und Fraunces. Das Risiko liegt in der Disziplin beim Gelb; es wird durch eine Regel im Lint abgesichert (05).

### 10. Wie soll das endgültige Designsystem aufgebaut werden?

Drei Ebenen: Primitive → semantische Tokens (`--color-*`, `--type-*`, `--space-*`, `--radius-*`, `--elevation-*`) → Bausteine.
- **Themes** über `data-theme` und Dichte über `data-density`; Start nach `prefers-color-scheme`; Vorbelegung ohne Aufblitzen per eigener Datei (CSP-konform).
- **Breakpoints:** drei (720/1100).
- **Kein Framework**, Vanilla CSS, passend zur heutigen Architektur.
- **Migration** über `aliases.css`, das die alten Tokennamen auf die neuen Werte legt, damit nichts bricht.
- **Durchsetzung** durch `design-lint` im Testlauf: Die Zahl der Verstöße darf nur sinken.

### 11. Welche Änderungen haben den größten positiven Effekt?

1. Start = eigener Feed (E-05).
2. Ein Begriff „Veranstaltung“ (E-03).
3. Token- und Theme-Schicht mit Dark Mode (D1); hebt die ganze App auf einmal.
4. Neue Navigation mit 5 Zielen (D3).
5. Einheitliche Post Row mit Kreis-Marke.
6. Community-Kopf mit klarer Primäraktion.

### 12. Welche technischen Risiken gibt es?

- **Inline-Styles:** 468 Stück verhindern, dass der Dark Mode vollständig greift. Sie müssen vor oder mit D2 weg, sonst gibt es helle Flecken im dunklen Modus.
- **Browser-Tests:** Die 210 Browser-Prüfungen hängen teilweise an Selektoren der Navigation. D3 erfordert Anpassungen, ohne Prüfungen abzuschwächen.
- **Strukturfragen:** E-03 und E-04 berühren Datenmodell, RLS und das Löschprotokoll der Phasen 19–23. Sie sind bewusst aus der Designumsetzung herausgenommen (D5).
- **Neue Schrift:** etwa 100 KB woff2 für 4 Gewichte (gemessen: 99,8 KB); mit `font-display: swap` und Teilmenge (Latin) beherrschbar.
- **Unbekannte Bereiche:** Für E-Ticket und Einlass gibt es ohne echte Geräte keine Aussage über Kamera, Helligkeit und Tastatur.

### 13. Wie sollte die Implementierung priorisiert werden?

- **D0** Leitplanken
- **D1** Tokens und Dark Mode
- **D2** Bausteine
- **D3** Shell und Navigation
- **D4** Kernseiten, dann ein Usability-Test mit dem vorhandenen Leitfaden
- **D6** Verwaltung
- **D7** Prüfung auf echten Geräten

**D5** (Strukturfragen) läuft getrennt und erst nach Ihrer Entscheidung. Die Begründung steht in 10.

### 14. Welche Entscheidungen benötigen noch Ihre Zustimmung?

Vor jeder Umsetzung:
- **E-01:** Richtung;
- **E-02:** Markenfarbe;
- **E-10:** Überschriftenschrift.

Als Produktentscheidungen:
- **E-03:** Begriffe zusammenführen;
- **E-04:** Gemeinde-Mitteilungen als Community;
- **E-05:** Feed als Start;
- **E-07:** Profilsichtbarkeit, zusätzlich mit Datenschutzprüfung.

Dazu kommen E-06 (Schriftgröße), E-11 (Logo professionell entwickeln), E-13 (Umgang mit „in Vorbereitung“). Alle 14 mit Empfehlung in 11.

---

## Selbstprüfung

| Frage | Antwort |
|---|---|
| Ist die Designrichtung eindeutig? | Ja, mit Empfehlung C und zwei begrenzten Übernahmen |
| Ist CIRUNO als eigenständige Marke erkennbar? | In C ja: Kreis-Marke und Aushang-Gelb gibt es so bei keiner der Referenzplattformen. Das Logo ist nur eine Skizze (E-11). |
| Sind die drei Konzepte tatsächlich unterscheidbar? | Ja, sie unterscheiden sich im Ordnungsprinzip, in der Navigation und in der Schrift, nicht nur in Farben (Vergleichstafeln `lab-screens/`) |
| Sind Light und Dark Mode vollständig berücksichtigt? | Im Lab ja: eigene Paletten, gemessen, axe in beiden Modi. Im Produkt ist der Dark Mode geplant (D1). |
| Sind Desktop und Mobile gleichwertig? | Ja. Tablet ist gestaltet, aber nicht automatisiert geprüft. |
| Wurde die komplette Plattform untersucht? | 36 von 79 Routen im Browser, alle im Code. Die Lücke ist benannt (01). |
| Sind die wichtigsten Nutzergruppen berücksichtigt? | Ja, 9 Rollen (01, 03). Einlasspersonal nur aus dem Code. |
| Sind die UX-Probleme konkret nachgewiesen? | Ja, mit Belegkennung. Geschmack ist getrennt aufgeführt. |
| Ist das Designsystem technisch realistisch? | Ja, ohne neue Abhängigkeiten, mit Migrationspfad über Aliase |
| Sind Accessibility-Anforderungen eingeplant? | Ja. WCAG 2.2 AA ist je Kriterium der Umsetzung zugeordnet; die manuelle Prüfliste ist offen. |
| Sind alle relevanten UI-Zustände berücksichtigt? | Ja, im Lab gebaut: laden, leer, Fehler, Formularfehler, deaktiviert mit Grund, abgesagt, ausgebucht, moderiert, nur für Mitglieder. Offline und Einlass-Zustände nur beschrieben. |
| Bleiben sämtliche Produkt- und Sicherheitsregeln erhalten? | Ja. Im Lab automatisch geprüft: kein Veröffentlichen ohne Community, offizielle Gemeinde-Community nicht wählbar, keine Direktnachrichten, keine Preise/Credits/Kaufen-Texte, Community gründen deaktiviert mit Grund. |
| Kann das Entwicklungsteam direkt weiterarbeiten? | Ja für D0–D4, nachdem E-01, E-02 und E-10 entschieden sind. |

## Grenzen dieser Arbeit

- Die Lab-Screens zeigen 6 Kernbildschirme. Verwaltung, Einlass und Chat-Verlauf sind nur beschrieben (09), nicht gestaltet.
- Die Inspiration durch Instagram, TikTok und Reddit ist funktional übernommen (Hierarchie, direkter Zugang, Community zuerst). Es wurden keine Layouts, Farben oder Begriffe kopiert.
- Alle Personen, Orte und Inhalte im Lab sind erfunden (Musterstadt). Fotos stammen aus dem vorhandenen Bestand des Prototyps (Unsplash, Nachweise in `design-lab/assets/CREDITS.md`).
