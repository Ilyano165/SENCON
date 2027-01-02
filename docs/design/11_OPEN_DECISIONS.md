# 11 · Offene Entscheidungen

Stand: 2. Januar 2027 · Jede Entscheidung hat eine Empfehlung mit Begründung. Nichts davon ist umgesetzt. Die Produktentscheidungen (E-03, E-04, E-05, E-07) berühren mehr als Design und brauchen Ihre ausdrückliche Zustimmung.

| # | Entscheidung | Optionen | Empfehlung | Warum | Wer |
|---|---|---|---|---|---|
| **E-01** | Visuelle Richtung | A Social Editorial · B Modern Community · C Refined Social | **C**, mit offizieller Mitteilung aus A und Kennfarbe (nur im Zeichen) aus B | Produktregel als Bildzeichen; eine Sprache für Feed und Verwaltung; eigenständig (04, Abschnitt 4) | Sie |
| **E-02** | Markenfarbe | Tannengrün `#1F5248` behalten · Tinte `#0E2A24` (Tannen-Schwarz) + Aushang-Gelb `#F2C94C` | **Tinte + Gelb** | Tinte ist eine Vertiefung des bisherigen Tannengrüns, kein Bruch; Gelb gibt CIRUNO ein eigenes Signal. Tannengrün bleibt als Kennfarbe einer Community möglich. | Sie |
| **E-03** | Aktivitäten, Gruppenangebote und Termine zu „Veranstaltung“ zusammenführen | zusammenführen · getrennt lassen | **Zusammenführen**, „Für Neue geeignet“ als Eigenschaft | Zwei Modelle nebeneinander sind das größte UX-Problem (02 U-02). Berührt Datenmodell, RLS, Löschprotokoll → eigener Plan (10, D5). | Sie (Produkt) |
| **E-04** | Gemeinde-Mitteilungen als Beiträge einer offiziellen Gemeinde-Community | umstellen · eigene Struktur behalten | **Umstellen** | Entspricht der bestehenden Produktregel „jeder Beitrag gehört zu einer Community“ (02 U-03). Datenmigration nötig. | Sie (Produkt) |
| **E-05** | Startseite für Angemeldete | Feed der eigenen Communities · bisherige Landingpage | **Feed** | Kernversprechen „All your circles“ auf der ersten Seite (02 U-01) | Sie |
| **E-06** | Grundschriftgröße | 16 · 17 · 18 px | **17 px** plus Einstellung „Große Schrift“ (19 px) | 18 px war für SENCON (ältere Zielgruppe) richtig und erzeugt heute sehr lange Seiten; 16 px ist für ältere Nutzer knapp. 17 px + Option hält beide. Das Lab nutzt 16 px. | Sie |
| **E-07** | Sichtbarkeit von Profilen | öffentlich · angemeldete Nutzer · Mitglieder gemeinsamer Communities | **Mitglieder gemeinsamer Communities** als Standard (im Lab als Entwurf gezeigt) | Datenminimierung; passt zu „keine Direktnachrichten“. Datenschutzrechtlich prüfen lassen. | Sie + Datenschutz |
| **E-08** | Kennfarbe einer Community | automatisch (aus ID) · vom Admin wählbar aus 6 | **automatisch**, später wählbar | Kein Datenbankfeld nötig (05) | Sie |
| **E-09** | Bedienziel-Mindestgröße | 44 · 48 px | **44 px** für Primäraktionen, 48 px für Tab-Leiste | 44 ist Plattformstandard (iOS), 48 für die meistgenutzten Ziele | Design |
| **E-10** | Überschriftenschrift | Fraunces behalten · Schibsted Grotesk (OFL, lokal eingebunden) | **Schibsted Grotesk** | Sozialer, kompakter auf dem Smartphone; Fraunces bleibt optional für die Wortmarke | Sie |
| **E-11** | Logo | Arbeitsskizze „Ring + Punkt“ (Circle + One) aus dem Lab · professionelle Markenentwicklung | **Professionell entwickeln lassen**, Skizze als Briefing | Die Skizze ist ein Platzhalter, keine Marke; Markenrecherche (Namensrechte, Verwechslung) steht aus | Sie |
| **E-12** | Team-Bereich | gleiche Designsprache (dichter) · eigene dunkle Welt | **Gleiche Sprache** | Kein zweites Produktdesign (05) | Design |
| **E-13** | Umgang mit „in Vorbereitung“ | sichtbar deaktiviert mit Grund · ausblenden | **Sichtbar deaktiviert**, wo Nutzer danach suchen würden (Community gründen, bezahlte Tickets); sonst ausblenden (Credits, Einnahmen) | Ehrlichkeit ohne Werbung für Nicht-Existierendes | Sie |
| **E-14** | Kommentar-Tiefe | 2 Ebenen · unbegrenzt | **2 Ebenen**, danach „Antworten anzeigen“ | Lesbarkeit auf dem Smartphone (im Lab geprüft) | Design |

## Bereits feststehend (nicht offen)

- Keine Direktnachrichten.
- Keine echten Zahlungen; Gebühren P-04 offen.
- Credits nie wie Geld darstellen.
- Minderjährigenkonten deaktiviert.
- Community-Erstellung im Pilot nur für freigegebene Organisationen und das Team.
- Organisationsrechte verleihen keine Community-Adminrechte.
