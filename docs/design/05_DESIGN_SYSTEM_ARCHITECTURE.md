# 05 · Architektur des Designsystems

Stand: 2. Januar 2027 · Bezieht sich auf die empfohlene Richtung C, ist aber richtungsneutral aufgebaut: A oder B wären ein anderer Wertesatz in derselben Struktur.

## 1. Grundsätze

1. **Ein System, kein zweites Produktdesign.** Das neue System ersetzt `tokens.css` schrittweise, es läuft nicht parallel. Alte Token-Namen bleiben während der Umstellung als Aliase erhalten (Abschnitt 8).
2. **Drei Ebenen.** Primitive (Rohwerte) → semantische Tokens (Bedeutung) → Komponenten-Tokens (nur wo nötig). Seiten dürfen nur semantische Tokens und Komponentenklassen verwenden.
3. **Vanilla CSS, keine neue Abhängigkeit.** Custom Properties, `color-mix()` nur für Hover-Nuancen, kein Build-Schritt nötig. Das passt zur heutigen Architektur ohne Framework.
4. **Durchsetzung im Test.** Ein kleines Prüfskript im vorhandenen Testlauf verbietet neue Hex-Werte außerhalb der Token-Dateien, `font-size` in `style=` und unbekannte Breakpoints (Abschnitt 9).

## 2. Theme-Mechanik

```html
<html data-theme="light|dark" data-density="comfortable|compact">
```

- **Start:** `prefers-color-scheme` entscheidet, solange die Person nichts gewählt hat.
- **Wahl:** Konto › Darstellung: Hell · Dunkel · Wie Gerät. Gespeichert in `localStorage`, kein Serverfeld nötig.
- **Ohne Aufblitzen:** Ein kleines Skript im `<head>` setzt `data-theme` vor dem ersten Rendern. Wegen der CSP `script-src 'self'` muss es eine eigene Datei sein (`theme-boot.js`), nicht inline.
- **`theme-color`:** zwei `<meta name="theme-color" media="(prefers-color-scheme: …)">` plus Aktualisierung beim Umschalten.
- **`color-scheme: light dark`** auf `:root`, damit Formularelemente und Scrollbalken mitziehen.
- **Dichte:** `compact` nur für Team- und Verwaltungstabellen (Zeilenhöhe 40 statt 48 px, Tabellenschrift 14 statt 16 px). Bedienziele bleiben ≥ 24 px (WCAG 2.5.8) und für primäre Aktionen 44 px.

## 3. Semantische Tokens

Namen wie gefordert; Werte für Richtung C (hell / dunkel). Die vollständigen Tabellen aller drei Richtungen stehen in 04, Abschnitt 5.

| Token | Zweck | C hell | C dunkel |
|---|---|---|---|
| `--color-primary` | Primäre Aktion, Links, aktive Elemente | `#0E2A24` | `#EDF2EF` |
| `--color-primary-hover` | Hover auf Primär | `#1F4138` | `#FFFFFF` |
| `--color-on-primary` | Text auf Primär | `#FFFFFF` | `#0B100F` |
| `--color-accent` | Markierung als **Fläche** (angeheftet, Zähler, Like-Füllung) | `#F2C94C` | `#F2C94C` |
| `--color-on-accent` | Text auf Akzent | `#0E2A24` | `#0B100F` |
| `--color-accent-subtle` | Hinterlegung angehefteter Zeilen | `#FBF0C8` | `color-mix(accent 8 %, bg)` |
| `--color-background` | Seitengrund | `#FFFFFF` | `#0B100F` |
| `--color-surface` | Flächen auf Seitengrund (gleich Grund in C) | `#FFFFFF` | `#0B100F` |
| `--color-surface-raised` | Dialog, Menü, Bottom-Sheet | `#FFFFFF` | `#151C1A` |
| `--color-surface-subtle` | Hover, Chips, ruhige Bereiche | `#F3F4F2` | `#131917` |
| `--color-text-primary` | Fließtext, Titel | `#0E2A24` | `#EDF2EF` |
| `--color-text-secondary` | Zweittext | `#3F524C` | `#B3C0BA` |
| `--color-text-muted` | Metadaten (≥ 4,5 : 1 auf allen Flächen) | `#56675F` | `#96A39D` |
| `--color-border` | Rahmen um Medien, Felder (dekorativ) | `#D6DCD8` | `#27312E` |
| `--color-border-strong` | Rahmen von Eingabefeldern (≥ 3 : 1, gemessen 3,61 hell · mind. 3,3 dunkel) | `#7C8A83` | `#6E7D77` |
| `--color-divider` | Trennlinien zwischen Zeilen | `#E6EAE7` | `#1D2624` |
| `--color-focus` | Fokusring | `#0E2A24` | `#F2C94C` |
| `--color-marker` | Aktiv-Marker (Navigation, Tabs) | `#0E2A24` | `#F2C94C` |
| `--color-success` / `-subtle` | Erfolg, gültiges Ticket | `#25633B` / `#E2F0E6` | `#7AC790` / `#15301F` |
| `--color-warning` / `-subtle` | Wenige Plätze, Hinweis | `#7A5000` / `#FBEFD2` | `#E8B85B` / `#33280F` |
| `--color-danger` / `-subtle` | Fehler, abgesagt, melden | `#A1251B` / `#FBE6E3` | `#F08C82` / `#3A1815` |
| `--color-information` / `-subtle` | Offiziell, Info | `#22547B` / `#E3EDF5` | `#8FB9DE` / `#152A3C` |
| `--color-overlay` | Dialog-Hintergrund | `rgba(8,22,19,.5)` | `rgba(0,0,0,.64)` |
| `--hue-1` … `--hue-6` | Kennfarben der Communities (nur im Community-Zeichen) | 6 Töne, siehe 04 | 6 Töne, siehe 04 |

**Kennfarben-Vergabe:** deterministisch aus der Community-ID (Hash modulo 6), damit sie ohne Datenbankfeld stabil ist. Offizielle Gemeinde-Communities bekommen immer `--hue-petrol` und ein abgerundetes Quadrat statt eines Kreises. Ob Admins die Farbe wählen dürfen, ist offen (11, E-08).

## 4. Typografie

| Token | Größe / Zeilenhöhe | Schrift | Einsatz |
|---|---|---|---|
| `--type-display` | 36/44 (mobil 28/34) | Schibsted Grotesk 800, −0,02 em | Seitentitel Profil, Community |
| `--type-title-l` | 28/34 | Schibsted Grotesk 800 | Beitragstitel Einzelansicht |
| `--type-title-m` | 22/28 | Schibsted Grotesk 700 | Abschnittstitel, Dialogtitel |
| `--type-title-s` | 18/24 | Schibsted Grotesk 700 | Beitragstitel im Feed, Veranstaltungstitel |
| `--type-body-l` | 18/28 | Atkinson 400 | Einzelansicht, Über-Texte |
| `--type-body` | 16/24 (Vorschlag 17/26, siehe E-06) | Atkinson 400 | Fließtext, Feed |
| `--type-label` | 14/20 | Atkinson 700 | Knöpfe in Dichte compact, Tabs, Labels |
| `--type-meta` | 13/18 | Atkinson 400/700 | Metazeile, Zähler, Kennzeichen |

Regeln:
- Nicht mehr als vier Größen pro Ansicht.
- Zahlen in Zählern und Zeiten mit `font-variant-numeric: tabular-nums`.
- Alles in `rem`, damit die Browser-Schriftgröße wirkt.

## 5. Abstände, Raster, Flächen

- **Abstände:** 4er-Raster mit den Tokens `--space-1` (4) … `--space-10` (40). Keine anderen Werte in Seiten.
- **Radien:** `--radius-s` 4 (Kennzeichen, Markierung), `--radius-m` 6 (Knöpfe, Felder, Medien), `--radius-l` 10 (Dialoge, Menüs), `--radius-pill` (Chips, Avatare).
- **Elevation:** nur zwei Stufen.
  - `--elevation-0`: keine; Linien trennen.
  - `--elevation-pop`: Menü, Dialog, Toast; Schatten hell `0 10px 30px rgba(8,22,19,.16)`, dunkel `0 10px 30px rgba(0,0,0,.6)` plus `surface-raised`.
- **Inhaltsbreiten:** Feed/Detail max. 640 px, Kontextspalte 320 px, Verwaltung max. 1040 px, Lesetext max. 66 Zeichen.

## 6. Zustände

Jeder interaktive Baustein definiert: `default`, `hover`, `active` (gedrückt, `scale(.98)`), `focus-visible` (2 px `--color-focus`, 2 px Abstand), `disabled` (55 % Deckkraft, `cursor: not-allowed`, Grund als Text daneben, wenn nicht offensichtlich), `pressed` (`aria-pressed="true"`), `selected` (`aria-selected`), `current` (`aria-current`), `loading` (Text „Wird gespeichert …“ + Icon, Knopf deaktiviert), `done` (Erfolgsfläche, 2 s, dann zurück).

Inhaltszustände als eigene Bausteine (06): leer, laden, Fehler, nur für Mitglieder, moderiert, abgesagt, ausgebucht, ungültiges Ticket, bereits eingelöst, offline, in Vorbereitung.

## 7. Breakpoints

Drei Werte statt etwa 25:

| Name | Bereich | Layout |
|---|---|---|
| `phone` | < 720 px | Tab-Leiste unten, einspaltig, Dialoge als Bottom-Sheet |
| `tablet` | 720–1099 px | Icon-Seitenleiste 76 px, einspaltig (max. 720 px) |
| `desktop` | ≥ 1100 px | Seitenleiste 240 px, Inhalt 640 px, Kontext 320 px |

Mobile first (`min-width`-Abfragen). Container-Queries (`@container`) für Bausteine, die in Spalte und Kontextleiste vorkommen (zum Beispiel Veranstaltungszeile).

## 8. Dateistruktur und Migration (Vorschlag für `prototype/src/styles/`)

```
styles/
  primitives.css     Rohwerte (Farbpalette, Schriftgrößen, Abstände) – nur hier Hex-Werte
  theme-light.css    :root, [data-theme="light"] → semantische Tokens
  theme-dark.css     [data-theme="dark"] → semantische Tokens
  aliases.css        alte Namen → neue Tokens (--c-paper → --color-background usw.), wird am Ende gelöscht
  base.css           Reset, Typografie, Fokus
  components/        ein File je Baustein-Familie (button, field, post, event, chat, nav, state, dialog, …)
  layout.css         Shell, Raster, Breakpoints
  utilities.css      wenige Hilfsklassen (stack, cluster, visually-hidden, truncate)
```

**Migration ohne Stillstand:** `aliases.css` ordnet jedem alten Token (`--c-primary`, `--c-paper`, `--fs-md`, …) den neuen semantischen Wert zu. Seiten funktionieren sofort weiter und werden dann Datei für Datei auf Komponentenklassen umgestellt (10, Phase D2). `pages.css` (815 Zeilen) schrumpft dabei.

## 9. Durchsetzung

Ein Node-Skript `test/design-lint.mjs` im normalen Testlauf prüft:
- Hex-Werte nur in `primitives.css`;
- kein `font-size`, `color`, `background` in `style=`-Attributen von `src/pages/**`;
- `@media` nur mit `720px` und `1100px`;
- jede `<button>` hat Text oder `aria-label`;
- keine neuen Klassen mit Präfix einer Domäne, wenn eine Basis existiert (Warnliste, kein harter Fehler).

Die heutigen 468 Inline-Styles werden als Ausgangswert gezählt. Das Skript schlägt fehl, wenn die Zahl **steigt**, nicht schon, wenn sie noch über null liegt. So bricht die Umstellung den Testlauf nicht.

## 10. Bewusst ausgelassen

- Kein CSS-Framework, kein Tailwind, keine UI-Bibliothek: Die App hat kein Build-System, und eine Bibliothek würde ein zweites Designsystem einführen.
- Keine Design-Token-Pipeline (Style Dictionary o. Ä.), solange es nur eine Plattform gibt. Für eine spätere native App wäre `primitives.css` die Quelle für einen Export.
