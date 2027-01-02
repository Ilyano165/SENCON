# CIRUNO Design Lab

Ein isolierter Klick-Prototyp für die drei visuellen Richtungen aus [docs/design/04_VISUAL_DIRECTIONS.md](../docs/design/04_VISUAL_DIRECTIONS.md).

Das Lab ist **kein Teil des Produkts**:
- Es importiert nichts aus `prototype/` (Fotos, Schriften und Icon-Pfade sind Kopien).
- Es ruft keinen Server auf und schreibt in keine Datenbank.
- Es verwendet nur erfundene Daten aus Musterstadt.

Alles, was man anklickt, lebt im Browser-Speicher der Seite und ist nach dem Neuladen weg.

## Öffnen

**Variante 1, ohne Werkzeuge:** `design-lab/index.html` im Browser öffnen (Doppelklick). Chromium-basierte Browser und Firefox funktionieren über `file://`; getestet ist Chromium.

**Variante 2, lokaler Server (empfohlen für Safari):**

```bash
cd design-lab
python3 -m http.server 4190
# → http://localhost:4190
```

`index.html` ist die Lab-Steuerung mit diesen Reglern:
- Konzept A/B/C;
- hell/dunkel;
- Screen;
- Zustand (Normal, Laden, Leer, Fehler);
- Ansicht (Desktop + Handy, Desktop, Tablet, Handy, Vergleich A·B·C).

Die Auswahl steht im Adressfeld und lässt sich als Link weitergeben.

Ein einzelner Screen ohne Rahmen ist direkt aufrufbar, zum Beispiel:
`app.html#c=c&t=dark&s=post&id=p1`

| Parameter | Werte |
|---|---|
| `c` | `a` Social Editorial · `b` Modern Community · `c` Refined Social |
| `t` | `light` · `dark` |
| `s` | `feed` · `community` (mit `id=wander`, `chor`, `garten`, `schach`, `repair`, `gemeinde`) · `post` (mit `id=p1` … `p5`) · `discover` · `profile` · `chats` |
| `st` | `normal` · `loading` · `empty` · `error` (wirkt auf `feed` und `discover`) |

## Was funktioniert

| Interaktion | Wo | Verhalten |
|---|---|---|
| Theme wechseln | Mond/Sonne in Kopf oder Seitenleiste | Umschalten ohne Neuladen. Beide Modi sind eigene Paletten, nicht invertiert. |
| Navigation | Seitenleiste (B, C), Kopfleiste (A), Tab-Leiste (Smartphone) | Start, Entdecken, Chats, Profil, Erstellen |
| Tabs | Community, Entdecken, Profil | `role="tablist"`, aktiver Tab mit `aria-selected` |
| Filter-Chips | Start, Entdecken | Filtern die Liste tatsächlich |
| Like | Beiträge, Kommentare | Zähler ±1, `aria-pressed`, kurze Skalierung (aus bei „Bewegung reduzieren“) |
| Kommentare öffnen | Beitrag | Verschachtelte Antworten ein- und ausklappen, Antworten-Vorbelegung, Senden erst mit Text aktiv |
| Dropdown | „…“ an Beiträgen und Communities, Glocke | Tastatur: Fokus ins Menü, `Esc` schließt |
| Dialog | Erstellen, Beitrag schreiben, Veranstaltung, Ticket, Melden | Fokusfalle, `Esc`, Klick auf den Hintergrund schließt. Auf dem Smartphone als Bottom-Sheet. |
| Pflichtfeld Community | Beitrag schreiben | Ohne Community erscheint eine Fehlermeldung am Feld und der Fokus springt dorthin. Die offizielle Gemeinde-Community ist nicht wählbar. |
| Button-Rückmeldung | Beitreten, Vormerken, Ticket holen, Speichern | Zustandswechsel und Statusmeldung (`role="status"`) |
| Zustände | Regler „Zustand“ | Skeleton beim Laden, Leerzustand mit nächster Aktion, Fehler mit „Erneut versuchen“ |

## Bewusst nicht enthalten

Diese Punkte sind im Produkt vorhanden, im Lab aber nicht nachgebaut. Ein Klick darauf erklärt das in einer Statusmeldung, statt tot zu sein:
- Nachrichtenansicht im Chat;
- Veranstaltung anlegen;
- Bild-Upload;
- Einstellungen;
- Postfach.

„Community gründen“ ist deaktiviert und begründet („Im Pilot nur für freigegebene Organisationen“). Das entspricht der Produktregel aus Phase 23.

Es gibt keine Preise, keine Bezahlschritte und keine Credits. Tickets sind ausschließlich kostenlos, wie im Pilot.

## Geprüft (2. Januar 2027, Chromium über Playwright)

| Prüfung | Ergebnis |
|---|---|
| axe-core 4, Regeln WCAG 2.0 A/AA, 2.1 AA, 2.2 AA | 156 Ansichten, 0 Verstöße. Geprüft wurden 3 Konzepte × 2 Modi × 2 Geräte mit je 6 Screens, 3 Zuständen, offenem Menü, Formularfehler, Veranstaltungsdialog und Ticketdialog. |
| Funktionstest der Interaktionen oben | 222 von 222 Prüfungen bestanden, 0 JavaScript-Fehler |
| Horizontaler Überlauf | 390 px, 320 px und 640 px (entspricht 200 % Zoom bei 1280 px): kein Überlauf |
| Kontraste aller Tokenpaare | nachgerechnet, Tabelle in `docs/design/04_VISUAL_DIRECTIONS.md` |

Die Prüfskripte liegen nicht im Repository (Arbeitsbereich der Sitzung). Die Ergebnisse stehen in `docs/design/PHASE23_FINAL_REPORT.md`.

**Nicht geprüft:**
- echtes iPhone/Safari;
- Screenreader mit Sprachausgabe (VoiceOver, TalkBack, NVDA);
- Windows-Hochkontrastmodus;
- Firefox.

## Aufbau

```
design-lab/
  index.html        Lab-Steuerung (Rahmen, Regler)
  app.html          ein Screen, steuerbar über den Hash
  src/lab.css       Tokens je Konzept × Modus, Bausteine, Layouts, Breakpoints
  src/app.js        Renderer und Interaktionen (ohne Framework)
  src/data.js       erfundene Beispieldaten
  src/icons.js      Lucide-Pfade
  src/lab-shell.js  Steuerung der Rahmen
  assets/           Fotos, Schriften, Lizenzen, CREDITS.md
```

Das CSS ist so aufgebaut, wie das spätere Designsystem aussehen soll:
- semantische Tokens pro Konzept und Modus (`[data-concept][data-theme]`);
- darüber gemeinsame Bausteine;
- darüber die Layouts je Konzept.

Das Lab ist trotzdem ein Wegwerfprototyp: Inline-Styles in `app.js` sind hier erlaubt, im Produkt nicht.
