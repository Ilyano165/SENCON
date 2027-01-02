# 06 · Komponenteninventar

Stand: 2. Januar 2027 · Bestand aus `prototype/src/components/*.js` und `prototype/src/styles/*.css` [C], Verhalten soweit im Browser gesehen [B]. „Lab“ = im Design Lab gebaut und getestet.

Status-Spalte:
- **behalten:** funktioniert, wird nur auf Tokens umgestellt;
- **vereinheitlichen:** mehrere Varianten werden eine;
- **neu:** gibt es noch nicht;
- **ersetzen:** fachlich falsches Muster.

## 1. Allgemeine Bausteine

| Baustein | Heute | Status | Zustände / Varianten | Lab |
|---|---|---|---|---|
| Button | `btn()` in `ui.js`; `.btn--primary/secondary/ghost/danger`, `--block`, `--sm` | behalten, Radius und Höhe neu | primary, secondary, ghost, danger; sm 36 / md 44; loading, disabled mit Grund, done | ja |
| Icon Button | ad hoc (`.icon-btn`, `.chip-x`, Glocke) | vereinheitlichen | 44 × 44, `aria-label` Pflicht, pressed | ja |
| Input / Textarea / Select | `field()` in `ui.js`, gut beschriftet | behalten | default, focus, invalid (Text + Icon + `aria-invalid` + `aria-describedby`), disabled, readonly | ja |
| Checkbox / Radio / Switch | native mit Styling | behalten, Switch **neu** | checked, indeterminate, disabled | nein |
| Search Field | `/entdecken` | behalten | leer, mit Text (Löschen-Knopf), Vorschläge | ja |
| Filter Chip | `.chip` (Entdecken, Veranstaltungen) | vereinheitlichen | selected (`aria-pressed`), mit Zähler | ja |
| Segmented Control | `.segmented` auf Veranstaltungen/Tickets | **ersetzen** durch Tabs (die heutigen Segmente mischen Begriffe, 02 U-02) | – | – |
| Tabs | `.tabs` (Community, Verwaltung) | behalten, Überlauf lösen | `role=tablist`, Pfeiltasten, scrollbar mit Schatten-Hinweis bei Überlauf | ja |
| Dropdown Menu | „…“-Menüs ad hoc | vereinheitlichen | Fokus ins Menü, Pfeiltasten, `Esc`, Klick außerhalb | ja |
| Dialog | `.dialog` mit `<dialog>`? uneinheitlich [C] | vereinheitlichen | Fokusfalle, `Esc`, Titel `aria-labelledby`; Bestätigung, Formular, destruktiv | ja |
| Bottom Sheet | fehlt | neu | Smartphone-Variante des Dialogs | ja |
| Toast | `toast()` in `store.js` | behalten, Position neu (02 U-06) | success, error (mit „Erneut versuchen“), info; `role=status` | ja |
| Alert / Inline Notice | `alertBox()` | behalten | info, success, warning, danger; mit Aktion | ja |
| Badge / Kennzeichen | `badge()`, `.tag`, `.pill`, `.status` (4 Varianten) | vereinheitlichen | neutral, offiziell, angeheftet, moderiert, abgesagt, ausgebucht, wenige Plätze, für Neue geeignet, in Vorbereitung, Rolle | ja |
| Avatar | `avatar()` (Initialen) | behalten | Bild, Initialen, Größen 24/32/40/56/88, Gruppe | ja |
| Tooltip | fehlt | bewusst nicht | Tooltips sind auf Touch unzugänglich; stattdessen sichtbarer Text | – |
| Skeleton | `skeletonCards()` | behalten | Zeile, Karte, Veranstaltung; `aria-busy` am Container | ja |
| Empty State | `empty()` | behalten | Icon, Satz, eine Aktion | ja |
| Error State | `alertBox()` + Knopf, uneinheitlich | vereinheitlichen | Netzfehler, nicht gefunden, keine Berechtigung, abgelaufen | ja |
| Pagination / Mehr laden | „Mehr anzeigen“ in einigen Listen [C] | vereinheitlichen | „Weitere laden“ mit Zähler, kein Endlos-Scroll | nein |
| Table | Team-Seiten, inline gestylt | neu als Baustein | sortierbar, dichte Variante, mobil als Zeilenliste | nein |
| Stat / KPI | `kpi-grid` ohne CSS-Klasse | ersetzen | Zahl + Bezeichnung + Erklärung; bei 0 als Satz (02 U-15) | nein |
| Progress | fehlt | neu | Upload, Einrichtung (Schritte) | nein |
| Environment Banner | `.demobar` | behalten | Entwicklung, Pilot, Staging | – |

## 2. Struktur und Navigation

| Baustein | Heute | Status | Lab |
|---|---|---|---|
| App Shell | `personShell`, `workspaceShell`, `linkShell` | vereinheitlichen zu einer Shell mit Varianten (Person, Verwaltung, Einladungslink) | ja |
| Sidebar | nur Team (dunkel, 15 Punkte) | neu für alle Desktop-Nutzer, Team nutzt dieselbe | ja |
| Bottom Tab Bar | `.tabbar` (Person, mobil) | behalten, 5 Ziele (03) | ja |
| Top Bar (mobil) | `.topbar` | behalten | ja |
| Nav Group | fehlt | neu (Team-Gruppen, „Ihre Communities“) | ja |
| Context Rail | fehlt | neu (Desktop-Kontextspalte) | ja |
| Page Header | ad hoc je Seite | neu: Titel, Zurück, Aktionen | ja |
| Footer | überall | nur öffentlich (02 U-13) | nein |

## 3. CIRUNO-spezifische Bausteine

| Baustein | Heute | Status | Inhalt und Regeln | Lab |
|---|---|---|---|---|
| **Community Mark** (Kreis-Marke) | fehlt; `muni-logo` für Gemeinden und Organisationen | neu | Rundes Zeichen mit Kennfarbe und Initialen bzw. Bild. Gemeinde: abgerundetes Quadrat. Mit kleinem Autor-Avatar als Überlagerung in Beiträgen. | ja |
| **Post Card / Post Row** | `.post` und `.post-card` | vereinheitlichen | Kopf: Kreis-Marke · Community · Person · Rolle · Zeit · „…“. Titel, Text (gekürzt mit „Weiterlesen“), Medien, verknüpfte Veranstaltung, Reaction Bar. Varianten: normal, offiziell (Linksbalken Info), angeheftet (Akzentfläche), moderiert (Hinweis statt Inhalt), nur für Mitglieder. | ja |
| Reaction Bar | in `feed-ui.js` | vereinheitlichen | Gefällt mir (pressed, Zähler), Kommentare, Teilen (Link kopieren), Speichern rechts. Keine Emoji-Reaktionen. | ja |
| Comment Thread | in `feed-ui.js` | behalten, Struktur neu | Zwei Ebenen, danach „Antworten anzeigen“; moderierter Kommentar als Hinweis; Antwortfeld mit Senden erst bei Text | ja |
| Composer | `.composer` und `.chat-composer` | vereinheitlichen (Feed) | **Pflicht:** Community-Auswahl zuerst; nur Communities mit Schreibrecht; offizielle Gemeinde-Community nur für Gemeindeteam. Bild-Upload mit Fortschritt und Fehler. | ja (ohne Upload) |
| Community Header | Community-Seite | neu | Titelbild (schmal), Zeichen, Name, Kennzeichen (offiziell/privat/geschlossen), Fakten, Primäraktion (Beitreten/Mitglied ▾/Anfrage gesendet), Chat, „…“ | ja |
| Community Row | `.community-card`, Entdecken | vereinheitlichen | Zeichen, Name, Zweck, Mitglieder, Beitrittsart, Aktion | ja |
| Member Row | Verwaltung | vereinheitlichen | Avatar, Name, Rolle, Aktionen nach Recht | ja |
| **Event Row / Event Card** | `activity-card` + Veranstaltungskarten | vereinheitlichen | Datumskasten, Titel, Ort, Veranstalter (Kreis-Marke), Ticketstatus (kostenlos · wenige Plätze · ausgebucht · abgesagt); Karte nur im Entdecken-Raster | ja |
| Event Detail Header | `/veranstaltung/:id` (gut) | behalten | – | ja (Dialog) |
| Ticket (E-Ticket) | `.eticket` (21 Regeln) | behalten, auf Tokens | QR groß auf weißem Grund **auch im Dark Mode** (Scanner-Lesbarkeit), Status (gültig, eingelöst, storniert, übertragen), Helligkeitshinweis | ja (Attrappe) |
| Check-in Scanner | `/einlass/:id` [C] | behalten, Zustände neu | Vollbild, Kamera, großer Zustand: Einlass ✓ / bereits eingelöst / ungültig / offline, Ton und Vibration optional, Zähler | nein |
| Chat Channel List | `/chats` | behalten | Kontext-Kennzeichen (Community-Chat, Ankündigungen, Veranstaltung), Ungelesen-Zähler mit Zahl, Hinweis „keine Direktnachrichten“ | ja |
| Chat Message | `.chat-msg` | umbenennen, behalten | eigene/fremde, bearbeitet, gelöscht, moderiert, Melden im Menü | nein |
| Announcement Channel | Teil von Chats | behalten | nur Admins schreiben, sichtbar als Kanal mit Megafon-Icon | ja (Liste) |
| Organization Card / Header | `org-row`, Organisationsseite | vereinheitlichen | Logo, Typ, Ort, verknüpfte Gemeinde, „verifiziert“ nur wenn geprüft | nein |
| Municipality Header | Gemeindeseite | vereinheitlichen mit Community Header (Variante official) | Wappen/Logo als Quadrat, „Offizielle Gemeinde“ | nein |
| Offer Card | `.offer-card` | behalten, auf Tokens | Keine Preise, solange Zahlungen inaktiv; „in Vorbereitung“ statt Kaufen | nein |
| Notification Row | `/postfach` | behalten | Icon nach Typ, Text, Zeit, ungelesen (Punkt + fett + „ungelesen“ für Screenreader) | ja (Menü) |
| Role Badge | „Ihre Rolle: …“ | behalten, ausweiten (02 U-18) | Kontext + Rolle, nie abgeleitete Rollen | ja |
| Privacy Hint | verstreut | neu | „Sichtbar für: Mitglieder von …“ an Formularen und Profilen | ja |
| Report Dialog | `/melden` | als Dialog vereinheitlichen | Grund, Freitext, Bestätigung, was danach passiert | ja |
| Invite Accept | 6 Einladungsrouten | vereinheitlichen | Wer lädt ein, wozu, welche Rolle, Ablaufdatum, Annehmen/Ablehnen | nein |
| Create Sheet | `/erstellen` | neu als Sheet | Nur erlaubte Optionen aktiv, Rest mit Grund deaktiviert | ja |

## 4. Zu entfernende Dubletten

| Entfernen | Ersetzt durch |
|---|---|
| `.post-card` | Post Card, Variante offiziell |
| `.msg` | Alert / Inline Notice |
| `.chat-composer` vs. `.composer` | ein Composer mit Variante `chat` (einzeilig, Enter sendet) |
| `.checklist` | `.check-list` |
| `activity-card`, `community-card`, `org-row`, `person-card` | Event Row, Community Row, Organization Row, Member Row auf gemeinsamer Basis `row` |
| `muni-logo` für Organisationen | Organization Logo (Kreis-Marke-Variante) |
| `kpi-grid` mit Inline-Styles | Stat |
