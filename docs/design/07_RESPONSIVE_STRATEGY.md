# 07 · Responsive-Strategie

Stand: 2. Januar 2027 · Mobile first. Smartphone und Desktop sind gleichwertige Zielgeräte, das Tablet ist ein eigener Zustand, keine gestreckte Handy-Ansicht.

## 1. Breakpoints

| Name | Bereich | Bezug |
|---|---|---|
| `phone` | 0–719 px | iPhone SE (320/375) bis große Smartphones quer |
| `tablet` | 720–1099 px | iPad hoch (768/820/834), kleine Laptops mit 200 % Zoom |
| `desktop` | ≥ 1100 px | Laptop (1280/1366/1440), Monitor |

Heute gibt es etwa 25 verschiedene Werte (01, Abschnitt 1.2). Die Umstellung auf drei Werte ist Voraussetzung für konsistente Layouts.

**Warum 720 und 1100 und nicht 768/1024?**
- Bei 1100 passen Seitenleiste (240) + Inhalt (640) + Kontextspalte (320) + Abstände ohne Quetschen.
- Bei 720 passt die Icon-Leiste (76) + Inhalt (≥ 600).
- Die Werte folgen dem Inhalt, nicht Gerätelisten.

## 2. Regeln je Gerät

### Smartphone

- Einspaltig, seitliche Ränder 16 px.
- Tab-Leiste unten (64 px + Safe Area `env(safe-area-inset-bottom)`), Kopfleiste oben (56 px). Beide fest, Inhalt scrollt dazwischen.
- Dialoge werden Bottom-Sheets (max. 90 % Höhe, Griff oben, nach unten wischbar nur zusätzlich zum Schließen-Knopf).
- Kommentare: Einrückung aufgehoben, stattdessen Fadenlinie links (im Lab nachgewiesen: Einrückung führte bei 320 px zu Überlauf).
- Bilder 3:2 bzw. 16:9, volle Inhaltsbreite, nie höher als 60 % der Bildschirmhöhe.
- Community-Kopf: Titelbild max. 140 px hoch (heute etwa die halbe Bildschirmhöhe).
- Primäraktion einer Detailseite darf unten fixiert sein (Veranstaltung: „Kostenloses Ticket holen“).
- Tastatur: Bei geöffneter Bildschirmtastatur verschwindet die Tab-Leiste; Composer und Chat-Eingabe bleiben sichtbar (`visualViewport`). **Nur auf echtem Gerät prüfbar [N].**

### Tablet

- Icon-Seitenleiste 76 px mit Beschriftung darunter (12 px) oder Tooltip-freiem Label; keine Tab-Leiste.
- Inhalt max. 720 px, zentriert im Restraum.
- Kontextspalte wird zu einem Block oberhalb des Feeds („Demnächst“, einklappbar) oder zum Tab „Info“.
- Dialoge zentriert (max. 560 px), keine Bottom-Sheets.
- Verwaltungstabellen: horizontal scrollbar mit fixierter erster Spalte, oder Zeilenliste.

### Desktop

- Seitenleiste 240 px, Inhalt 640 px, Kontextspalte 320 px, Spaltenabstand 32 px. Die Gruppe ist links ausgerichtet bis 1440 px, darüber zentriert.
- Kontextspalte sticky (`top: 24px`), nur wenn ihr Inhalt kürzer ist als der Viewport.
- Verwaltung: Seitenleiste + Inhalt bis 1040 px, keine Kontextspalte.
- Chats: Liste 320 px + Verlauf; sinnvolle Vorauswahl.
- Tastatur: alle Aktionen erreichbar, sichtbarer Fokus, Tastenkürzel nur als Zusatz (kein Pflichtweg).

## 3. Zoom und Textgröße

- Alle Größen in `rem`. Die Browser-Textgröße (iOS „Größerer Text“, Android Schriftgröße) vergrößert die Schrift; das Layout bricht dann über Breakpoints um, nicht über Überlauf.
- **200 % Zoom** bei 1280 px entspricht 640 px Breite, also dem Smartphone-Layout. Im Lab gemessen: kein horizontaler Überlauf bei 640 und 320 px [A].
- WCAG 1.4.10 (Reflow): 320 CSS-px ohne zweidimensionales Scrollen. Ausnahme: Tabellen im Team-Bereich (dürfen horizontal scrollen, müssen dann tastaturfokussierbar sein; heute ein axe-Verstoß auf `/team/betrieb`, 01).
- Optionale Einstellung „Große Schrift“ in der App (setzt `--type-body` auf 19 px), falls E-06 auf 16/17 px entschieden wird.

## 4. Hoch- und Querformat

- Smartphone quer (z. B. 844 × 390): Kopf- und Tab-Leiste zusammen max. 100 px; Bottom-Sheets max. 85 % Höhe mit internem Scroll.
- Einlass-Scanner: funktioniert in beiden Ausrichtungen; Zustandsanzeige nie von der Kamera verdeckt. **[N] auf echtem Gerät zu testen.**
- E-Ticket: hochkant optimiert, quer mit QR links und Daten rechts.

## 5. Bilder und Medien

- `srcset` mit 480/960/1440 px Breite, `loading="lazy"` außer dem ersten Bild, feste `aspect-ratio`, damit nichts springt.
- Im Dark Mode keine Filter auf Fotos; Logos von Organisationen auf hellem Grund im Kreis (Transparenz).
- Avatare und Kreis-Zeichen als CSS mit Initialen, wenn kein Bild vorhanden ist (kein Platzhalterfoto).

## 6. Nachweis

| Prüfung | Produkt heute | Design Lab |
|---|---|---|
| 390 × 844 | [B] 36 Routen | [B][A] 6 Screens × 3 Konzepte × 2 Modi |
| 1366/1440 Breite | [B] 36 Routen | [B][A] gleich |
| 820 (Tablet) | [N] | Ansicht vorhanden, nicht automatisiert geprüft |
| 320 px | [N] | [A] kein Überlauf |
| 640 px (200 % Zoom) | [N] | [A] kein Überlauf |
| echtes iPhone/Safari | [N] | [N] |
