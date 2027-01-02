# 10 · Umsetzungs-Roadmap

Stand: 2. Januar 2027 · Voraussetzung für D1: Freigabe der Richtung (11, E-01) und der Markenfarbe (E-02). Vorher wird am Produkt nichts geändert.

Prinzip: Jede Phase ist für sich auslieferbar, die App bleibt dazwischen voll funktionsfähig, und die bestehende Testsuite (252 API- und 210 Browser-Prüfungen) bleibt grün. Keine Phase ändert Datenbank, API oder Berechtigungen. Einzige Ausnahme ist D5: Sie hängt an Produktentscheidungen und wird dann separat geplant.

| Phase | Inhalt | Ergebnis / Abnahme | Risiko | Aufwand (grob) |
|---|---|---|---|---|
| **D0 · Leitplanken** | `test/design-lint.mjs` (05, Abschnitt 9) mit dem heutigen Zählerstand als Obergrenze; `/komponenten` als Referenzseite vorbereiten | Lint im Testlauf; Zahl der Inline-Styles und Hex-Werte kann nur noch sinken | gering | 0,5–1 Tag |
| **D1 · Tokens und Theme** | `primitives.css`, `theme-light.css`, `theme-dark.css`, `aliases.css` (alte Namen → neue Werte), `theme-boot.js`, Umschalter in Einstellungen | Die gesamte App läuft in beiden Modi ohne Layoutänderung; axe auf allen 36 geprüften Routen in beiden Modi ohne neue Verstöße; Screenshot-Vergleich | mittel: harte Farben in Inline-Styles erscheinen im Dark Mode falsch → werden hier gefunden und in D2 beseitigt | 3–5 Tage |
| **D2 · Bausteine** | Button, Field, Chip, Tabs, Menu, Dialog/Sheet, Toast, Alert, Badge, Avatar, Community Mark, States; Dubletten aus 06 Abschnitt 4 entfernen | `/komponenten` zeigt alle Bausteine in beiden Modi; Inline-Styles ≤ 200 | mittel | 5–8 Tage |
| **D3 · Shell und Navigation** | Eine Shell mit Seitenleiste/Icon-Leiste/Tab-Leiste, 3 Breakpoints, Kopfzeilen, Footer nur öffentlich, Toast-Position, Team-Navigation gruppiert | Navigation nach 03; Browser-Tests angepasst (Selektoren), nicht abgeschwächt | mittel: viele Browser-Tests hängen an Selektoren der Navigation | 4–6 Tage |
| **D4 · Kernseiten** | Feed (Start angemeldet), Community-Profil, Beitrag, Entdecken, Veranstaltung, Profil, Chats, E-Ticket | Lab-Screens in echter App; Usability-Test mit 5 Personen (vorhandener Leitfaden unter `docs/testing/`) | mittel | 8–12 Tage |
| **D5 · Strukturfragen** | Nur nach Entscheidung: Aktivitäten → Veranstaltungen (E-03), Gemeinde-Mitteilungen → offizielle Community (E-04), `/anbieter` → Organisationsverwaltung | eigener Plan mit Datenmigration, RLS-Prüfung, Löschprotokoll-Verträglichkeit; **nicht Teil der Designumsetzung** | hoch (Daten, Rechte) | separat |
| **D6 · Verwaltung** | Gemeinde-, Organisations-, Veranstaltungsverwaltung, Einlass, Team auf Bausteine und Dichte `compact` | Inline-Styles = 0; Lint ohne Ausnahmen | gering bis mittel | 6–10 Tage |
| **D7 · Feinschliff und Prüfung** | Bewegung, Bildoptimierung (`srcset`), `forced-colors`, manuelle Prüfungen aus 08 Abschnitt 4 auf echten Geräten | Prüfprotokoll mit echten Geräten | abhängig von Geräten | 3–5 Tage |

Die Aufwände sind Schätzungen für eine Person mit Kenntnis des Codes, keine Zusagen.

## Reihenfolge und Begründung

1. **D0 vor allem anderen.** Ohne Leitplanke wächst die Zahl der Inline-Styles während der Umstellung weiter; das ist heute schon der größte technische Schuldenposten (01, Abschnitt 1.2).
2. **Tokens vor Seiten.** Der Dark Mode ist nur über Tokens erreichbar; jede Seite, die vorher umgebaut wird, müsste später noch einmal angefasst werden.
3. **Shell vor Kernseiten.** Die neue Navigation verändert, was auf den Seiten stehen muss (zum Beispiel wandern Tickets ins Profil).
4. **Strukturfragen getrennt.** Begriffszusammenführung und Gemeinde-Communities berühren Datenmodell, RLS und das Löschprotokoll der Phasen 19–23. Sie gehören nicht in eine Designphase.
5. **Verwaltung zuletzt.** Sie wird von weniger Personen genutzt und profitiert am meisten von fertigen Bausteinen.

## Was wir nicht tun

- Kein Big-Bang-Redesign in einem Branch über Wochen.
- Kein paralleles „neues Frontend“.
- Keine neue UI-Bibliothek und kein Framework-Wechsel.
- Keine Aktivierung vorbereiteter Funktionen (bezahlte Tickets, Credits) als Nebeneffekt.
