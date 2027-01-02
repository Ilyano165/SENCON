# 00 · CIRUNO Design Brief

Stand: 2. Januar 2027 · Phase 23 (Designstrategie) · Grundlage für 01–11 und das Design Lab unter `design-lab/`

## 1. Was CIRUNO ist

CIRUNO ist die Plattform, auf der das lokale Leben einer Gemeinde stattfindet:
- Vereine schreiben ihren Mitgliedern.
- Die Stadt kündigt Baustellen an.
- Ein Chor sucht Altstimmen.
- Das Bürgerhaus verteilt kostenlose Tickets.
- Am Eingang scannt jemand den QR-Code.

Markenidee: **CIR** = Circle (Kreise, Gemeinschaften, Verbindungen), **UNO** = One (ein gemeinsamer Ort). Claim: *One place. All your circles.*

Die Herleitung ist eine Markenidee, keine Übersetzung.

## 2. Der eine Satz, der das Design trägt

> **Jeder Inhalt gehört sichtbar zu einem Kreis.**

Das ist keine Gestaltungsidee, sondern eine harte Produktregel:
- Es gibt keinen freien globalen Veröffentlichungsbereich; jeder Beitrag gehört zu genau einer Community.
- Chats gibt es nur in Communities und Veranstaltungen.
- Es gibt keine Direktnachrichten.

Die Oberfläche muss diese Regel so zeigen, dass man sie ohne Erklärung versteht:
- Bei jedem Beitrag steht zuerst, **wo** er steht, dann **wer** ihn geschrieben hat.
- Der Schreibdialog beginnt mit der Frage „In welcher Community?“.
- Chats tragen immer ihren Kontext (Community-Chat, Ankündigungen, Veranstaltungs-Chat).

Daraus folgen die konkreten Entscheidungen in 03, 04 und 09.

## 3. Für wen

| Gruppe | Was sie öffnen will | Was für sie zählt |
|---|---|---|
| Einwohnerinnen und Einwohner (Erwachsene jeden Alters; Minderjährige sind im Pilot deaktiviert) | Neues aus den eigenen Kreisen, Termine, Tickets | Lesbarkeit, Ruhe, klare Herkunft jedes Inhalts |
| Community-Mitglieder und -Admins | Beiträge, Kommentare, Chat, Mitglieder | Schnelles Schreiben, Moderation ohne Umwege |
| Vereine, Organisationen, lokale Geschäfte | Eigenes Profil, Veranstaltungen, Angebote | Sichtbarkeit ohne Werbeoptik |
| Gemeinden | Offizielle Mitteilungen, Organisationen im Netz, Veranstaltungen | Vertrauen, Amtlichkeit ohne Behördenoptik |
| Veranstalter und Einlasspersonal | Tickets, Teilnehmende, Scanner | Eindeutige Zustände, große Ziele, Verlässlichkeit bei schlechtem Netz |
| CIRUNO-Team | Prüfung, Moderation, Betrieb | Dichte, Übersicht, keine Verwechslung von Rollen |

Das bisherige Designsystem (`DESIGN_SYSTEM.md`) war für ältere Erwachsene optimiert: 18 px Grundschrift, 52 px Schaltflächen, warmes Papier. Dieser Anspruch an Lesbarkeit bleibt. Verändert wird die Anmutung: von „Gemeindeportal“ zu „lebendiger Social-App mit Haltung“.

## 4. Verbindliche Vorgaben (unverändert übernommen)

| Entscheidung | Vorgabe |
|---|---|
| Grundrichtung | Contemporary Social |
| Darstellung | Light Mode und Dark Mode |
| Informationsdichte | Balanced |
| Akzentfarbe | Medium |
| Gesamtwirkung | Modern, hochwertig, sozial, intuitiv |
| Designidentität | Eigenständig und wiedererkennbar |
| Zielgeräte | Smartphone, Tablet und Desktop |

Inspiration nur funktional:
- **Instagram:** Bildpräsentation, Profil-Hierarchie;
- **TikTok:** direkter Zugang, reduzierte Ablenkung;
- **Reddit:** Community zuerst, Diskussionsstruktur.

Keine Kopie von Layout, Farbe, Ikonografie oder Begriffen dieser Dienste.

## 5. Designprinzipien

1. **Kreis vor Person.** Die Herkunft eines Inhalts (Community, Gemeinde, Veranstaltung) steht vor dem Namen der Person.
2. **Fläche nur mit Aufgabe.** Eine Karte, ein Rahmen, ein Schatten braucht einen Grund: Gruppierung, Anklickbarkeit oder Erhöhung. Eine Liste ist meist eine Liste, keine Kartensammlung.
3. **Ein Akzent, eine Bedeutung.** Die Akzentfarbe markiert „Aufmerksamkeit hier“: angeheftet, ungelesen, aktiv. Sie ist nie Dekoration und nie die einzige Information.
4. **Zustände sind Inhalte.** Abgesagt, ausgebucht, moderiert, nur für Mitglieder, in Vorbereitung: Jeder Zustand hat Text, Icon und Farbe, in dieser Reihenfolge der Wichtigkeit.
5. **Dieselbe Sprache für Nutzer- und Verwaltungsflächen.** Verwaltung ist dichter, aber nicht anders gebaut. Kein zweites Produktdesign für Team-, Gemeinde- und Organisationsbereiche.
6. **Keine Erfindung von Fähigkeiten.** Was vorbereitet, aber nicht aktiv ist (bezahlte Tickets, Credits, Community-Gründung für alle), erscheint als „in Vorbereitung“ oder gar nicht, nie als funktionierender Knopf.
7. **Lesbarkeit ist nicht verhandelbar.** WCAG 2.2 AA als Untergrenze, 44 × 44 px für Bedienziele, 200 % Zoom ohne horizontales Scrollen.

## 6. Was CIRUNO nicht wird

- keine SaaS-Dashboard-Ästhetik mit Kachelzeilen auf der Startseite;
- kein Glas, kein Blur als Stilmittel, keine zufälligen Verläufe, kein Neon;
- keine Emoji als Icons, kein Stilmix bei Icons (es bleibt Lucide mit einer Strichstärke);
- keine riesigen Karten mit wenig Inhalt, keine verschachtelten Boxen;
- keine Zähler, die Druck machen („Nur noch 2 Plätze!“ in Rot), keine Follower-Zahlen als Statussymbol;
- kein Werbe-Look für gesponserte Inhalte, die es noch nicht gibt.

## 7. Empfehlung in einem Absatz

Von den drei Richtungen in 04 empfehlen wir **C · Refined Social**:
- **Tinte statt Farbe:** Grundflächen in Weiß bzw. Fast-Schwarz, Text in einem tiefen Tannen-Schwarz (`#0E2A24`).
- **Aushang-Gelb als einziger Akzent** (`#F2C94C`), nur als Fläche mit Tinte darauf.
- **Zeilen statt Karten** im Feed.
- **Kreis-Marke:** Jeder Beitrag zeigt das Zeichen seiner Community mit dem kleinen Avatar der Person darauf. Damit wird die Kernregel aus Abschnitt 2 zum wiedererkennbaren Bildzeichen von CIRUNO.

Aus A übernehmen wir die redaktionelle Behandlung offizieller Gemeindemitteilungen, aus B die Kennfarbe je Community, allerdings nur im Kreis-Zeichen. Begründung und Gegenargumente stehen in 04, die Freigabe ist eine offene Entscheidung (11, E-01).
