# 04 · Drei visuelle Richtungen

Stand: 2. Januar 2027 · Alle drei Richtungen sind im Design Lab klickbar (`design-lab/`, Anleitung in dessen README). Die Vergleichstafeln liegen unter `lab-screens/`.

Alle drei teilen die verbindlichen Vorgaben aus 00 und dieselbe technische Basis:
- Textschrift Atkinson Hyperlegible Next;
- Lucide-Icons;
- semantische Tokens;
- 44-px-Bedienziele;
- WCAG 2.2 AA.

Sie unterscheiden sich in Haltung, Struktur und Markenzeichen, nicht nur in Farben.

| | A · Social Editorial | B · Modern Community | C · Refined Social |
|---|---|---|---|
| Kurzform | Die Lokalzeitung, die zurückschreibt | Der Vereinsraum mit Farbcode | Der Aushang, den alle lesen |
| Markenzeichen | Rubrikzeile in Ziegelrot über Fraunces-Schlagzeile | Kennfarbe je Community (Leiste, Pille, Punkt) | Kreis-Marke: Community-Zeichen mit Avatar der Person darauf, gelbe Markierung |

---

## 1. Philosophie

**A · Social Editorial.**
- **Lokaljournalismus als Vorbild.** Beiträge werden wie kurze Meldungen gesetzt: Rubrik (Community) in Versalien, Schlagzeile, Text, Bild.
- **Kein Kartenrahmen, Trennlinien statt Boxen.** Das stärkt Vertrauen und passt zu Gemeinden und zur bisherigen Marke (Tannengrün, Ziegel, Fraunces).
- **Risiko:** Es liest sich eher wie ein Nachrichtenportal als wie eine Social-App.

**B · Modern Community.**
- **Die vertrauteste Form** moderner Community-Apps: Seitenleiste mit eigenen Communities, Karten mit weichem Schatten, runde Chips.
- **Jede Community hat eine Kennfarbe** (sechs Töne, in beiden Modi geprüft). Sie erscheint als Leiste am Beitrag, als Pille und als Punkt in der Navigation und hilft bei der Orientierung.
- **Risiko:** am nächsten am Durchschnitt, Karten in Karten, Farbpflege bei vielen Communities.

**C · Refined Social.**
- **Tinte statt Farbe.** Weiß bzw. Fast-Schwarz als Grund, Text in tiefem Tannen-Schwarz.
- **Ein einziger Akzent: Aushang-Gelb.** Es tritt nur als Fläche auf (Markierung „Angeheftet“, Zähler, Like-Füllung) und immer mit Tinte darauf oder darum.
- **Zeilen statt Karten.** Der Feed besteht aus Zeilen mit feinen Trennlinien.
- **Die Kreis-Marke** (Community-Zeichen, darauf klein der Avatar) macht die Produktregel „jeder Beitrag gehört zu einer Community“ zum Bildzeichen.
- **Risiko:** Die Disziplin beim Gelb muss dauerhaft eingehalten werden.

## 2. Alle Gestaltungsaspekte im Vergleich

| Aspekt | A · Social Editorial | B · Modern Community | C · Refined Social |
|---|---|---|---|
| Grundflächen | Kühles Salbeiweiß `#F3F5F2` / Waldnacht `#0E1513` | Morgengrau `#E9EEF1` mit weißen Karten / Schiefernacht `#0F1419` | Reines Weiß `#FFFFFF` / Fast-Schwarz `#0B100F` |
| Primärfarbe | Tannengrün `#1F5248` / Salbei-hell `#8CCBB6` | Smaragd `#1E6B5A` / Minze `#6FC7AE` | Tinte `#0E2A24` / Nebelweiß `#EDF2EF` |
| Akzent | Ziegel `#B4472A` (Text `#9E3C22`) / Koralle `#EC8B6C` | kein eigener Akzent: Primärfarbe plus Kennfarben | Aushang-Gelb `#F2C94C` in beiden Modi |
| Akzentregel | Nur für Rubrikzeile, aktiven Menüpunkt (Unterstrich), Ungelesen-Zähler | Keiner; Aufmerksamkeit über Kennfarbe und Rot für Zähler | Nur als Fläche mit Tinte darauf (Markierung, Zähler, Like-Füllung). Aktiv-Marker im hellen Modus aus Tinte, im dunklen Modus Gelb (gemessen, siehe Abschnitt 5). |
| Kennfarben je Community | Nein, alle Kreise in Primärfarbe | Ja, flächig: Leiste, Pille, Punkt, Kommentar-Faden | Ja, nur im runden Community-Zeichen |
| Überschriften | Fraunces 600, optische Größe, weiche Kurven | Atkinson Hyperlegible Next 700 | Schibsted Grotesk 700–800, enge Laufweite |
| Fließtext | Atkinson 16–18 px, 1,55 Zeilenabstand, max. 62 Zeichen | Atkinson 16 px, 1,5 | Atkinson 16 px, 1,5 |
| Abstände | Großzügig: 28 px zwischen Meldungen, 56 px Spaltenabstand | Mittel: 14 px zwischen Karten, 16 px Innenabstand | Dicht, aber ruhig: 16 px Zeilenpolster, Trennlinie statt Abstand |
| Raster | Kopfleiste + Inhalt (1fr) + Nebenspalte 300 px, max. 1180 px | Seitenleiste 264 px + Inhalt + Kontextkarte 300 px, max. 1040 px | Seitenleiste 240 px + Spalte 620 px + Kontext 320 px, links ausgerichtet |
| Flächen | Keine Karten; offizielle Mitteilung als einziger gerahmter Block (Linksbalken Info-Blau) | Alles auf Karten (Radius 20, Schatten 1–2 px) | Keine Karten im Feed; Rahmen nur um Medien, verknüpfte Veranstaltung, Dialoge |
| Radien | 4/6/8 px (kantig, redaktionell) | 10/14/20 px (weich) | 4/6/10 px |
| Schatten | Keine, außer Dialog und Menü | Karte: `0 1px 2px` + `0 2px 8px` in 5–6 % Deckkraft | Keine, außer Dialog und Menü |
| Icons | Lucide 2 px; in der Kopfleiste ohne Icons (nur Text) | Lucide 2 px, in Navigation mit Text | Lucide 2 px, in Navigation mit Text, aktiver Punkt fetter |
| Primärknopf | Tannengrün, Radius 6, 44 px | Smaragd, Radius 14, 44 px | Tinte, Radius 6, 44 px; im dunklen Modus hell mit dunkler Schrift |
| Sekundärknopf | Umrandet, transparent | Umrandet, transparent | Umrandet, transparent |
| Eingabefelder | Rahmen in gedämpftem Grau, 44 px | gleich, Radius 14 | gleich, Radius 6 |
| Navigation Desktop | Obere Leiste mit Text-Tabs, aktiver Punkt mit Ziegel-Unterstrich | Seitenleiste mit Icons, aktiv als getönte Pille; „Ihre Communities“ mit Kennfarb-Punkten | Seitenleiste, aktiv mit Tinten- bzw. Gelbbalken links und fetter Schrift |
| Navigation Smartphone | Tab-Leiste, aktiv mit Ziegel-Strich oben | Tab-Leiste, aktiv als getönte Pille um das Icon | Tab-Leiste, aktiv mit Balken oben |
| Feed | Meldungen: Rubrik · Zeit → Schlagzeile → Text → Bild 16:9 → Byline → Aktionen | Karte: Avatar + Name + Rolle → Kennfarb-Pille → Titel → Text → Bild 3:2 → Aktionspillen | Zeile: Kreis-Marke → „Community · Person · Rolle · Zeit“ → Titel → Text → Bild 3:2 → Icon-Aktionen |
| Community-Profil | Titelbild randlos, darunter Rubrik, große Fraunces-Überschrift, Fakten, Knöpfe | Titelbild als Karte, Kreis-Zeichen überlappt, Name daneben | Schmales Titelbild, Kopf mit Zeichen, Name, Kennzeichen, Fakten in einer Zeile |
| Nutzerprofil | Avatar links, Name als Schlagzeile, Trennlinie | Zentrierte Profilkarte | Linksbündig, kompakt, Tabs darunter |
| Veranstaltungen | Liste mit großer Tageszahl in Fraunces, Bild rechts | Kartenraster mit Bild und Datumsplakette | Liste nach Monat gruppiert, Datumskasten links, kleines Bild rechts |
| Kommentare | Faden mit Linie, redaktionelle Überschrift „12 Kommentare“ | Kommentar als leicht getönte Fläche, Faden in Kennfarbe | Faden mit feiner Linie, keine Flächen |
| Zustände | Text + Icon + Statusfarbe, abgesagt durchgestrichen | gleich | gleich |
| Bewegung | 140 ms für Rückmeldung, Like-Puls 260 ms, bei reduzierter Bewegung 0 ms | gleich | gleich |
| Dark-Mode-Logik | Waldnacht, Primärfarbe wird hell (Salbei), Ziegel wird Koralle | Schiefer, Karten heller als Grund | Fast-Schwarz, Tinte wird Nebelweiß, Gelb bleibt Gelb |
| Bildsprache | Große Bilder 16:9, randlos im Community-Kopf | Bilder in Karten, abgerundet | Bilder in feinem Rahmen, nie randlos im Feed |
| Logo-Skizze | Kreis mit Punkt, Punkt in Ziegel, Wortmarke Fraunces | Punkt in Primärfarbe, Wortmarke Atkinson | Punkt in Gelb mit Tintenrand, Wortmarke Schibsted Grotesk 800 |

## 3. Vor- und Nachteile

| | A · Social Editorial | B · Modern Community | C · Refined Social |
|---|---|---|---|
| Stärken | Maximale Kontinuität zur bisherigen Marke; hohe Glaubwürdigkeit für Gemeinden; sehr gute Lesbarkeit langer Texte; ohne Karten kaum Verschachtelung | Sofort vertraut; Kennfarben helfen, Kreise zu unterscheiden; freundlich; Kartenraster für Veranstaltungen sehr bildstark | Die Produktregel wird zum Bildzeichen (Kreis-Marke); eigenständigster Look; gleiche Sprache trägt Feed, Verwaltung und Team (Zeilen und Linien skalieren); Dark Mode am elegantesten; Fotos und Gemeindeinhalte bringen die Farbe, nicht die Oberfläche |
| Schwächen | Wirkt eher wie eine Zeitung als eine App; obere Leiste skaliert schlecht für Verwaltung; Serifen-Schlagzeilen auf dem Smartphone lang (zweizeilige Titel häufig) | Am nächsten am generischen Look (Gruppen-Apps, Foren); Karten und Schatten erzeugen Verschachtelung (Kommentar in Karte in Seite); sechs Kennfarben je Modus müssen gepflegt werden; bei mehr als sechs Communities wiederholen sich Farben | Gelb darf nie Textfarbe werden, braucht also Disziplin; die neue Überschriftenschrift (Schibsted Grotesk) entfernt die Wärme von Fraunces; weniger „warm“ als heute |
| Passt besonders zu | Gemeinden, Lokalinformation, älteren Nutzern | Hobby-Communities, jüngeren Nutzern | allen Gruppen, weil neutral und ruhig |
| Technisches Risiko | gering (nahe am heutigen System) | mittel (Kennfarb-Vergabe, Schatten im Dark Mode) | gering bis mittel (neue Schrift, Akzentregeln müssen im Code durchgesetzt werden) |

## 4. Empfehlung

**Richtung C · Refined Social**, ergänzt um zwei Elemente aus A und B:

1. **Aus A:** Offizielle Gemeindemitteilungen bekommen den einzigen gerahmten Block im Feed (Linksbalken in Info-Blau, Kennzeichen „Offiziell“). So sind amtliche Inhalte ohne Behördenoptik unterscheidbar.
2. **Aus B:** Jede Community erhält eine Kennfarbe, aber **nur** im runden Zeichen der Kreis-Marke. Nie als Fläche, Leiste oder Textfarbe.

Begründung in drei Fakten aus diesem Projekt:
- **Produktregel als Bildzeichen.** CIRUNO erlaubt keinen Beitrag außerhalb einer Community. C ist die einzige Richtung, in der das an jedem Beitrag als Zeichen sichtbar ist (Community-Kreis mit Person darauf), nicht nur als Textzeile.
- **Eine Sprache für alle Flächen.** CIRUNO hat ungewöhnlich viele Verwaltungsflächen (Gemeinde, Organisation, Veranstaltung, Einlass, Team). Zeilen und Linien statt Karten tragen vom Feed bis zur Teamliste dieselbe Sprache; B müsste dort auf Karten verzichten und würde zwei Sprachen bekommen.
- **Aushang statt Werbung.** Das lokale Leben findet heute am Schwarzen Brett, im Gemeindeblatt und im Schaukasten statt. Ein Aushang-Gelb als einziger Akzent knüpft daran an, ohne nostalgisch zu wirken, und bleibt in beiden Modi dieselbe Farbe.

Was wir aufgeben: die warme Fraunces-Schlagzeile und den Papierton. Das sind Entscheidungen, die Sie treffen müssen (11, E-01, E-02 und E-10).

## 5. Farbwerte und gemessene Kontraste

Alle Werte stammen aus `design-lab/src/lab.css` und wurden mit der WCAG-2.x-Formel nachgerechnet. Die Tabellen sind aus der Datei erzeugt, nicht abgeschrieben. Im Lab zeigte axe-core danach 0 Kontrastverstöße in 156 Ansichten.

**Regel zu `accent` auf `bg` in C-hell (1,59 : 1):** Gelb darf in C nie allein etwas anzeigen.
- Der Aktiv-Marker in der Navigation ist im hellen Modus deshalb Tinte (15,27 : 1 auf Weiß), im dunklen Modus Gelb (12,08 : 1 auf Fast-Schwarz).
- Gelbe Flächen tragen immer Tinte (`on-accent` auf `accent`: 9,62 : 1 hell, 12,08 : 1 dunkel).

Dieser Befund ist im Lab entstanden: Die erste Version nutzte einen gelben Marker auf Weiß und wurde korrigiert.

**Kennfarben (B flächig, C nur im Zeichen):** sechs Töne je Modus.
- Hell: weiße Initialen auf Kennfarbe, mindestens 4,5 : 1.
- Dunkel: dunkle Initialen auf heller Kennfarbe, mindestens 4,5 : 1.
- B zusätzlich Kennfarbe auf getönter Fläche, mindestens 4,5 : 1. Moos wurde dafür von `#3B7A36` (4,44 : 1) auf `#356F31` (5,15 : 1) abgedunkelt.

#### Konzept A – Token-Werte

| Token | Hell | Dunkel |
|---|---|---|
| `--bg` | `#F3F5F2` | `#0E1513` |
| `--surface` | `#FFFFFF` | `#141D1A` |
| `--surface-raised` | `#FFFFFF` | `#1B2622` |
| `--surface-subtle` | `#E8ECE7` | `#18221F` |
| `--text` | `#15201C` | `#E8EDE9` |
| `--text-2` | `#46534E` | `#B0BDB7` |
| `--text-muted` | `#5C6964` | `#94A29C` |
| `--border` | `#CBD3CC` | `#2E3C37` |
| `--divider` | `#DDE3DD` | `#23302C` |
| `--primary` | `#1F5248` | `#8CCBB6` |
| `--on-primary` | `#FFFFFF` | `#0B1512` |
| `--primary-soft` | `#DDEAE5` | `#1C3630` |
| `--accent` | `#B4472A` | `#EC8B6C` |
| `--on-accent` | `#FFFFFF` | `#1A0D08` |
| `--accent-soft` | `#F5E1D8` | `#3A2119` |
| `--accent-text` | `#9E3C22` | `#F09B7E` |
| `--success` | `#2D6A43` | `#7CC892` |
| `--warning` | `#7F5300` | `#E5B45A` |
| `--danger` | `#A3261C` | `#F08A80` |
| `--info` | `#22557C` | `#8DB8DE` |

#### Konzept A – gemessene Kontraste (WCAG 2.x)

| Paar | Hell | Dunkel | Anforderung |
|---|---|---|---|
| `text` auf `bg` | 15,26 ✓ | 15,61 ✓ | 4,5 : 1 |
| `text-2` auf `bg` | 7,35 ✓ | 9,52 ✓ | 4,5 : 1 |
| `text-muted` auf `bg` | 5,23 ✓ | 6,96 ✓ | 4,5 : 1 |
| `text-muted` auf `surface-subtle` | 4,80 ✓ | 6,14 ✓ | 4,5 : 1 |
| `on-primary` auf `primary` | 8,90 ✓ | 10,03 ✓ | 4,5 : 1 |
| `primary` auf `surface` | 8,90 ✓ | 9,29 ✓ | 4,5 : 1 |
| `accent-text` auf `accent-soft` | 5,33 ✓ | 6,87 ✓ | 4,5 : 1 |
| `on-accent` auf `accent` | 5,42 ✓ | 7,67 ✓ | 4,5 : 1 |
| `accent` auf `bg` | 4,94 ✓ | 7,47 ✓ | 3 : 1, falls Akzent allein etwas anzeigt |
| `success` auf `success-soft` | 5,42 ✓ | 7,13 ✓ | 4,5 : 1 |
| `warning` auf `warning-soft` | 5,70 ✓ | 7,66 ✓ | 4,5 : 1 |
| `danger` auf `danger-soft` | 5,94 ✓ | 6,59 ✓ | 4,5 : 1 |
| `info` auf `info-soft` | 6,53 ✓ | 7,20 ✓ | 4,5 : 1 |

#### Konzept B – Token-Werte

| Token | Hell | Dunkel |
|---|---|---|
| `--bg` | `#E9EEF1` | `#0F1419` |
| `--surface` | `#FFFFFF` | `#171E25` |
| `--surface-raised` | `#FFFFFF` | `#1E2730` |
| `--surface-subtle` | `#F1F4F6` | `#1A222A` |
| `--text` | `#14202A` | `#E7ECF1` |
| `--text-2` | `#44525E` | `#AEB9C4` |
| `--text-muted` | `#5A6874` | `#93A0AD` |
| `--border` | `#D3DBE1` | `#2C3742` |
| `--divider` | `#E3E8EC` | `#242E38` |
| `--primary` | `#1E6B5A` | `#6FC7AE` |
| `--on-primary` | `#FFFFFF` | `#08140F` |
| `--primary-soft` | `#DCEDE8` | `#183530` |
| `--accent` | `#1E6B5A` | `#6FC7AE` |
| `--on-accent` | `#FFFFFF` | `#08140F` |
| `--accent-soft` | `#DCEDE8` | `#183530` |
| `--accent-text` | `#1E6B5A` | `#7DCDB6` |
| `--success` | `#2B6B40` | `#7AC98E` |
| `--warning` | `#7D5200` | `#E3B358` |
| `--danger` | `#A2261C` | `#F08C82` |
| `--info` | `#23587F` | `#8FBAE0` |

#### Konzept B – gemessene Kontraste (WCAG 2.x)

| Paar | Hell | Dunkel | Anforderung |
|---|---|---|---|
| `text` auf `bg` | 14,15 ✓ | 15,57 ✓ | 4,5 : 1 |
| `text-2` auf `bg` | 6,87 ✓ | 9,29 ✓ | 4,5 : 1 |
| `text-muted` auf `bg` | 4,90 ✓ | 6,94 ✓ | 4,5 : 1 |
| `text-muted` auf `surface-subtle` | 5,18 ✓ | 6,03 ✓ | 4,5 : 1 |
| `on-primary` auf `primary` | 6,35 ✓ | 9,36 ✓ | 4,5 : 1 |
| `primary` auf `surface` | 6,35 ✓ | 8,37 ✓ | 4,5 : 1 |
| `accent-text` auf `accent-soft` | 5,24 ✓ | 7,09 ✓ | 4,5 : 1 |
| `on-accent` auf `accent` | 6,35 ✓ | 9,36 ✓ | 4,5 : 1 |
| `accent` auf `bg` | 5,43 ✓ | 9,22 ✓ | 3 : 1, falls Akzent allein etwas anzeigt |
| `success` auf `success-soft` | 5,42 ✓ | 7,17 ✓ | 4,5 : 1 |
| `warning` auf `warning-soft` | 5,81 ✓ | 7,48 ✓ | 4,5 : 1 |
| `danger` auf `danger-soft` | 6,00 ✓ | 6,64 ✓ | 4,5 : 1 |
| `info` auf `info-soft` | 6,32 ✓ | 7,19 ✓ | 4,5 : 1 |

#### Konzept C – Token-Werte

| Token | Hell | Dunkel |
|---|---|---|
| `--bg` | `#FFFFFF` | `#0B100F` |
| `--surface` | `#FFFFFF` | `#0B100F` |
| `--surface-raised` | `#FFFFFF` | `#151C1A` |
| `--surface-subtle` | `#F3F4F2` | `#131917` |
| `--text` | `#0E2A24` | `#EDF2EF` |
| `--text-2` | `#3F524C` | `#B3C0BA` |
| `--text-muted` | `#56675F` | `#96A39D` |
| `--border` | `#D6DCD8` | `#27312E` |
| `--divider` | `#E6EAE7` | `#1D2624` |
| `--primary` | `#0E2A24` | `#EDF2EF` |
| `--on-primary` | `#FFFFFF` | `#0B100F` |
| `--primary-soft` | `#EEF1EF` | `#1A2320` |
| `--accent` | `#F2C94C` | `#F2C94C` |
| `--on-accent` | `#0E2A24` | `#0B100F` |
| `--accent-soft` | `#FBF0C8` | `#3A3014` |
| `--accent-text` | `#0E2A24` | `#F2C94C` |
| `--success` | `#25633B` | `#7AC790` |
| `--warning` | `#7A5000` | `#E8B85B` |
| `--danger` | `#A1251B` | `#F08C82` |
| `--info` | `#22547B` | `#8FB9DE` |

#### Konzept C – gemessene Kontraste (WCAG 2.x)

| Paar | Hell | Dunkel | Anforderung |
|---|---|---|---|
| `text` auf `bg` | 15,27 ✓ | 16,94 ✓ | 4,5 : 1 |
| `text-2` auf `bg` | 8,32 ✓ | 10,19 ✓ | 4,5 : 1 |
| `text-muted` auf `bg` | 6,00 ✓ | 7,32 ✓ | 4,5 : 1 |
| `text-muted` auf `surface-subtle` | 5,44 ✓ | 6,80 ✓ | 4,5 : 1 |
| `on-primary` auf `primary` | 15,27 ✓ | 16,94 ✓ | 4,5 : 1 |
| `primary` auf `surface` | 15,27 ✓ | 16,94 ✓ | 4,5 : 1 |
| `accent-text` auf `accent-soft` | 13,38 ✓ | 8,21 ✓ | 4,5 : 1 |
| `on-accent` auf `accent` | 9,62 ✓ | 12,08 ✓ | 4,5 : 1 |
| `accent` auf `bg` | 1,59 – (Regel: nie allein, siehe Akzentregeln) | 12,08 ✓ | 3 : 1, falls Akzent allein etwas anzeigt |
| `success` auf `success-soft` | 6,10 ✓ | 7,05 ✓ | 4,5 : 1 |
| `warning` auf `warning-soft` | 6,18 ✓ | 7,88 ✓ | 4,5 : 1 |
| `danger` auf `danger-soft` | 6,27 ✓ | 6,64 ✓ | 4,5 : 1 |
| `info` auf `info-soft` | 6,75 ✓ | 7,11 ✓ | 4,5 : 1 |
