# 08 · Accessibility-Audit

Stand: 2. Januar 2027 · Ziel: WCAG 2.2 AA. Automatisierte Werkzeuge finden nur einen Teil der Probleme, grob ein Drittel. Die Ergebnisse unten sind deshalb eine Untergrenze, kein Nachweis der Konformität.

## 1. Produkt heute

### Automatisiert [A]

axe-core 4 mit den Regeln WCAG 2.0 A/AA, 2.1 AA und 2.2 AA; Chromium; 72 Ansichten (36 Routen × 390 px und 1366 px), eingeloggt mit Seed-Konten.

| Route | Viewport | Regel | Befund |
|---|---|---|---|
| `/team/betrieb` | 390 | `scrollable-region-focusable` | Scrollbare Tabelle nicht per Tastatur erreichbar |
| `/anbieter` | 1366 | `color-contrast` | Text im Vorschau-Banner unter 4,5 : 1 |

Alle anderen Ansichten: 0 Verstöße.

### Aus dem Code und im Browser gesehen

| Bereich | Befund | Beleg |
|---|---|---|
| Fokus | Einheitlicher sichtbarer Fokusring (`--focus-ring`) | [C][B] |
| Bediengrößen | `--tap` 48 px, Knöpfe 52 px: über WCAG 2.5.8 (24 px). Aber: das Skript zählte Ziele < 24 px auf `/vor-ort` (4), `/team/organisationen` (12), `/community/:slug` (1), `/organisation/:slug` (1), meist Textlinks in Inline-Stil. | [A] |
| Live-Regionen | 45 Stellen mit `aria-live` oder `role=status`; Toasts werden angesagt | [C] |
| Bewegung | `prefers-reduced-motion` an 2 Stellen | [C] |
| Sprache | `lang="de"` gesetzt | [C] |
| Dark Mode / erhöhter Kontrast | Nicht vorhanden; `forced-colors` nicht berücksichtigt | [C] |
| Screenreader-Bedienung | Nicht geprüft | [N] |
| Kamera/Einlass mit Screenreader | Nicht geprüft | [N] |

## 2. Design Lab

| Prüfung | Ergebnis | Beleg |
|---|---|---|
| axe-core, 156 Ansichten | 0 Verstöße nach drei Korrekturrunden. Die Befunde der Runden sind dokumentiert, weil sie für die Umsetzung lehrreich sind: (1) Graue Textregel traf Initialen in Kreis-Zeichen → 47 Kontrastfehler; (2) Linkfarbe überschrieb Primärknopf-Schrift, Moos-Kennfarbe 4,43 : 1; (3) gelber Aktiv-Marker auf Weiß 1,59 : 1 (nicht-textlicher Kontrast) → Marker aus Tinte. | [A] |
| Kontrastrechnung aller Tokenpaare | 3 Konzepte × 2 Modi, alle Pflichtpaare bestanden; Tabelle in 04 | [A] |
| Tastatur | Fokusfalle in Dialogen, `Esc`, Fokus zurück zum Auslöser, Menüs mit Fokus auf erstem Eintrag | [A] (Funktionstest) |
| Formularfehler | Fehlermeldung am Feld, `aria-invalid`, `aria-describedby`, Fokus springt ins Feld | [A] |
| Zustände ohne Farbe | Abgesagt, ausgebucht, angeheftet, moderiert haben Text + Icon | [B] |
| 320 px / 200 % Zoom | kein horizontaler Überlauf | [A] |
| Reduzierte Bewegung | Like-Puls und Übergänge auf 0 ms | [C] |
| Screenreader | nicht geprüft | [N] |

## 3. Anforderungen für die Umsetzung

| WCAG 2.2 | Anforderung bei CIRUNO | Umsetzung |
|---|---|---|
| 1.1.1 Nicht-Text-Inhalt | Beitragsbilder brauchen Alternativtext. Der Composer bietet ein Feld „Bildbeschreibung“ (optional mit Hinweis, was gut ist). | Composer, Post Card |
| 1.3.1 Info und Beziehungen | Feed als `<article>` je Beitrag mit `aria-labelledby` auf den Titel; Metazeile als Text, nicht nur visuell | Post Card |
| 1.4.1 Farbe | Kennfarben der Communities und Statusfarben nie allein; Ungelesen = Punkt + fett + versteckter Text | alle Status |
| 1.4.3 / 1.4.11 Kontrast | Tokenpaare wie in 04; Feldrahmen ≥ 3 : 1 (`--color-border-strong`); Fokus ≥ 3 : 1 | Tokens |
| 1.4.4 / 1.4.10 / 1.4.12 Textgröße, Reflow, Textabstand | `rem`, 3 Breakpoints, keine festen Höhen um Text | Layout |
| 2.1.1 Tastatur | Like, Speichern, Menü, Tabs, Dialoge, Scanner-Alternativen (Code manuell eingeben) | alle |
| 2.4.3 Fokusreihenfolge | Nach Veröffentlichen Fokus auf den neuen Beitrag bzw. Toast | Composer |
| 2.4.7 / 2.4.11 Fokus sichtbar, nicht verdeckt | Fixe Kopf- und Tab-Leisten dürfen den Fokus nicht verdecken: `scroll-padding-top/bottom` | Shell |
| 2.5.7 Ziehen | Bottom-Sheet schließt auch per Knopf; keine Pflicht-Wischgesten | Sheet |
| 2.5.8 Zielgröße | min. 24 px, Primäraktionen 44 px; Textlinks in Metazeilen mit ausreichendem Abstand | alle |
| 3.2.6 Konsistente Hilfe | Hilfe/Melden an gleicher Stelle (Profil-Menü und Footer) | Shell |
| 3.3.1 / 3.3.3 Fehler | Fehler benennen und Lösung nennen („Bitte wählen Sie eine Community“) | Formulare |
| 3.3.7 Redundante Eingabe | Einladungsannahme füllt bekannte Daten vor | Invite Accept |
| 3.3.8 Zugängliche Authentifizierung | Code-Login ohne Rätsel; Einfügen des Codes erlaubt, `autocomplete="one-time-code"` | Login |
| 4.1.3 Statusmeldungen | Like, Speichern, Beitreten, Ticket geholt: `role=status` | Toast, Button |

Zusätzlich:
- **`forced-colors: active`:** Rahmen um Knöpfe und Felder sichtbar halten; Kennfarben-Zeichen mit Rahmen.
- **Dark Mode:** eigenständige Tokenwerte, keine automatische Invertierung. QR-Code bleibt dunkel auf weiß.
- **Einlass:** Zustandswechsel werden angesagt (`aria-live="assertive"` nur hier) und zusätzlich mit Ton und Vibration signalisiert, beides abschaltbar.

## 4. Was vor dem Pilot manuell geprüft werden muss [N]

1. VoiceOver auf iPhone: Anmeldung, Feed, Beitrag schreiben, Ticket holen, Ticket anzeigen.
2. TalkBack auf Android: dieselben Abläufe.
3. NVDA + Firefox auf Windows: Verwaltung einer Veranstaltung, Team-Moderation.
4. iOS „Größerer Text“ auf höchster Stufe: Feed, Veranstaltung, E-Ticket.
5. Windows Hochkontrast: Navigation, Formulare.
6. Einlass mit Screenreader und mit manueller Codeeingabe.
