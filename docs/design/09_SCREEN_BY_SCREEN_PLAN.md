# 09 · Screen-by-Screen-Plan

Stand: 2. Januar 2027 · Für die empfohlene Richtung C. „Lab“ verweist auf den entsprechenden Screen im Design Lab (`design-lab/app.html#c=c&s=…`). Nummern U-xx aus 02.

Jede Zeile nennt: Ziel der Seite, wichtigste Änderung, Bausteine aus 06, Abhängigkeit von offenen Entscheidungen (11).

## 1. Persönlicher Bereich

| Seite (Route) | Ziel | Neugestaltung | Bausteine | Lab | Abhängig |
|---|---|---|---|---|---|
| Start, angemeldet (`/`) | Was ist in meinen Kreisen los? | Feed aus eigenen Communities, neueste zuerst; angeheftete offizielle Mitteilung oben; Filter-Chips nach Community; Desktop-Kontext: „Demnächst“ (3 Veranstaltungen), „Ihre Communities“. Leerzustand: „Treten Sie einer Community bei“ mit 3 Vorschlägen. | Post Row, Filter Chip, Event Row, Empty | `s=feed` | E-05 |
| Start, Gast (`/`) | Was ist CIRUNO, was gibt es hier? | Ein Satz zur Idee, Anmelden, darunter öffentliche Communities und Veranstaltungen in der Gemeinde. Die SENCON-Landingpage entfällt. | Community Row, Event Row | – | E-05 |
| Profil (`/konto` → `/profil`) | Was gehört zu mir? | Kopf (Avatar, Name, Ort, „Sichtbar für …“), Tabs: Communities · Beiträge · Tickets · Gespeichert; Bereich „Verwalten“ nur mit Rolle; Einstellungen über Zahnrad | Avatar, Tabs, Privacy Hint, Ticket | `s=profile` | E-07 |
| Profil bearbeiten | Angaben ändern | Formular mit Sichtbarkeitshinweis je Feld; Bild hochladen mit Fortschritt und Fehlerzustand | Field, Progress, Privacy Hint | – | E-07 |
| Einstellungen (`/vorlieben`, `/konto`) | Darstellung, Benachrichtigungen, Daten | Abschnitte: Darstellung (Hell/Dunkel/Gerät, große Schrift) · Benachrichtigungen · Datenexport · Konto löschen (destruktiv, Bestätigung) | Switch, Radio, Dialog | – | E-06 |
| Benachrichtigungen (`/postfach`) | Was ist neu für mich? | Liste gruppiert nach Heute/Früher, Ungelesen mit Punkt + fett; „Alle als gelesen markieren“ | Notification Row | Glocke | – |

## 2. Communities

| Seite | Ziel | Neugestaltung | Bausteine | Lab | Abhängig |
|---|---|---|---|---|---|
| Communities / Meine (`/communities`) | Eigene Kreise öffnen | Wird Teil von Start (Feed) und Profil (Liste). Die Route bleibt als Liste „Meine Communities“ erhalten. | Community Row | – | – |
| Entdecken (`/communities?tab=entdecken`) | Neue Kreise finden | In „Entdecken › Communities“: Suche, Kategorien-Chips, Liste mit Zweck, Mitgliedern, Beitrittsart (offen/Anfrage/Einladung) | Search, Chip, Community Row | `s=discover` (Tab) | – |
| Community-Profil (`/community/:slug`) | Verstehen, beitreten, lesen | Schmaler Kopf (U-07): Primäraktion Beitreten bzw. „Mitglied ▾“ (Menü: Benachrichtigungen, Austreten mit Bestätigung). Chat als Sekundärknopf, Ankündigungen als angeheftete Beiträge. Tabs: Beiträge · Über (Regeln, Admins, Beitrittsart) · Veranstaltungen · Mitglieder (nur für Mitglieder). Composer oben nur mit Schreibrecht. | Community Header, Tabs, Composer, Post Row, Role Badge | `s=community` | E-04 |
| Einzelner Beitrag (neu `/beitrag/:id`) | Diskussion lesen und antworten | Beitrag voll, darunter Kommentarfaden (2 Ebenen), Antwortfeld fixiert unten (mobil). Zurück führt zur Community. | Post Row, Comment Thread | `s=post` | – |
| Gespeicherte Beiträge | Wiederfinden | Profil-Tab „Gespeichert“ | Post Row (kompakt) | `s=profile` | – |
| Community-Einstellungen | Regeln, Sichtbarkeit, Chat, Rollen | Verwaltungslayout (Seitenleiste + breiter Inhalt), Abschnitte statt Tabs; jede Änderung mit Rückmeldung | Field, Switch, Member Row | – | – |
| Mitgliederverwaltung | Mitglieder, Anfragen, Einladungen | Tabelle/Zeilen mit Rolle, Filter nach Rolle, Anfragen zuerst | Member Row, Table, Dialog | – | – |
| Moderationsbereich (Community) | Meldungen in der Community | Warteschlange mit Inhalt, Grund, Aktionen (belassen, ausblenden, Nutzer stummschalten); Begründungspflicht | Table, Post Row (moderiert), Dialog | – | – |

## 3. Chats

| Seite | Ziel | Neugestaltung | Bausteine | Lab | Abhängig |
|---|---|---|---|---|---|
| Chat-Übersicht (`/chats`) | Wo wird gesprochen? | Liste mit Kontext-Kennzeichen, Ungelesen; Hinweis „keine Direktnachrichten“ bleibt. Desktop: Liste + Verlauf (U-11). | Chat Channel List | `s=chats` | – |
| Community-Chat / Veranstaltungs-Chat (`/chat/:id`) | Sprechen | Kopf mit Kontext (Community-Zeichen bzw. Veranstaltungsdatum) und Link dorthin; eigene Nachrichten rechts in Primär-Subtil, fremde links ohne Fläche; Menü: Melden, Bearbeiten, Löschen | Chat Message, Composer (chat) | – | – |
| Ankündigungskanal | Lesen | Wie Chat, ohne Eingabe für Nicht-Admins; Hinweis „Nur Admins schreiben hier“ | Chat Message | – | – |
| Chat-Einstellungen / Moderation | Chat an/aus, Stummschaltungen | In Community-Einstellungen integriert | Switch, Member Row | – | – |

## 4. Veranstaltungen und Tickets

| Seite | Ziel | Neugestaltung | Bausteine | Lab | Abhängig |
|---|---|---|---|---|---|
| Entdecken (`/entdecken`, `/veranstaltungen`) | Was läuft? | „Entdecken“ mit Tabs Veranstaltungen · Communities · In der Nähe; Veranstaltungen nach Monat gruppiert, Filter (Diese Woche, Kostenlos, Für Neue geeignet). Segmente „Gruppenangebote/Tickets“ entfallen (U-02). | Tabs, Chip, Event Row | `s=discover` | E-03 |
| Veranstaltungsdetail (`/veranstaltung/:id`) | Entscheiden und Ticket holen | Struktur bleibt (beste Seite). Neu: Veranstalter mit Kreis-Marke, Status-Kennzeichen oben, Primäraktion unten fixiert (mobil), „Zum Kalender“ und „Route“ sekundär | Event Detail Header, Badge | Dialog | – |
| Veranstaltung erstellen/bearbeiten | Anlegen | Schrittfolge (Was · Wann & wo · Tickets · Sichtbarkeit · Prüfen), Zwischenspeichern; bezahlte Tickets als „in Vorbereitung“ deaktiviert | Field, Progress, Alert | – | – |
| Ticketarten | Kontingente | Tabelle mit Kontingent, vergeben, Status; nur „kostenlos“ wählbar | Table | – | P-04 |
| Ticketbestellung | Ticket holen | Ein Schritt: Anzahl (falls erlaubt) → „Kostenloses Ticket holen“ → Bestätigung mit Link zum Ticket | Button (loading, done) | Dialog | – |
| Meine Tickets (`/tickets`, `/termine`) | Meine Termine | Profil-Tab „Tickets“: kommende zuerst, vergangene eingeklappt; Vormerkungen ohne Ticket darunter | Ticket, Event Row | `s=profile` | E-03 |
| Digitale Eintrittskarte (`/tickets/:id`) | Einlass | Vollflächig, QR auf Weiß (auch dunkel), Name, Veranstaltung, Status, „Bildschirm heller stellen“; Weitergeben über Menü | Ticket | Dialog (Attrappe) | – |
| Teilnehmerverwaltung | Wer kommt? | Zeilenliste mit Suche, Status, Export (nur berechtigte Rollen) | Table, Member Row | – | – |
| Einlasskontrolle (`/einlass/:id`) | Scannen | Vollbild-Kamera, große Zustandsfläche (grün ✓ Einlass / gelb bereits eingelöst um HH:MM / rot ungültig), Offline-Hinweis, manuelle Codeeingabe, Zähler „eingelassen x von y“ | Check-in Scanner | – | – |
| Event-Team | Rollen | Member Row mit Veranstaltungsrollen | Member Row | – | – |

## 5. Gemeinden

| Seite | Ziel | Neugestaltung | Bausteine | Abhängig |
|---|---|---|---|---|
| Gemeindeübersicht (`/gemeinden`) | Gemeinden finden | Teil von „Entdecken › In der Nähe“ | Organization Row | – |
| Öffentliches Gemeindeprofil (`/gemeinde/:slug`) | Gemeinde kennenlernen | Community Header (Variante offiziell, Quadrat-Zeichen), Tabs: Mitteilungen (= Beiträge der offiziellen Community) · Veranstaltungen · Organisationen · Über | Community Header, Post Row official | E-04 |
| Gemeindeverwaltung | Gemeinde betreiben | Verwaltungslayout; Übersicht mit Aufgaben (offene Anfragen von Organisationen, Entwürfe) vor Kennzahlen | Stat, Table, Role Badge | – |
| Ankündigungen | Mitteilen | Composer mit festgelegter offizieller Community, Option „Anheften bis …“ | Composer | E-04 |
| Organisationen, Mitarbeiter | Netzwerk, Team | Zeilenlisten mit Anfragen zuerst | Organization Row, Member Row | – |

## 6. Organisationen und Unternehmen

| Seite | Ziel | Neugestaltung | Bausteine | Abhängig |
|---|---|---|---|---|
| Öffentliches Profil (`/organisation/:slug`) | Organisation kennenlernen | Kopf mit Logo, Typ, Ort, Gemeinde; Tabs: Veranstaltungen · Angebote · Communities · Über | Organization Header, Event Row, Offer Card | – |
| Angebote | Angebote zeigen | Offer Card ohne Preise und Kaufen, solange P-04 offen | Offer Card | P-04 |
| Organisationsverwaltung | Organisation betreiben | 5 Tabs statt 9 (U-08); Übersicht mit Aufgaben; „Einnahmen“ als in Vorbereitung gekennzeichnet | Tabs, Stat, Alert | P-04 |
| Mitarbeiter, Communities, Veranstaltungen, Anfragen | Verwalten | Zeilenlisten | Member Row, Community Row, Event Row | – |
| Bereich für Gruppen (`/anbieter/*`) | – | In Organisationsverwaltung überführen (U-04) | – | E-03 |

## 7. CIRUNO-Verwaltung (`/team/*`)

| Seite | Neugestaltung |
|---|---|
| Team-Shell | Gleiche Seitenleiste wie Produkt, gruppiert (03, Abschnitt 7), `data-density="compact"`, keine eigene Farbwelt |
| Tagesliste | Aufgaben nach Dringlichkeit, Zähler je Gruppe |
| Prüfung, Meldung, Moderation | Zweispaltig: Liste links, Fall rechts; Entscheidung mit Pflichtbegründung |
| Gemeinden, Organisationen | Tabelle mit Status, Filter; 52 Inline-Styles auf `/team/organisationen` entfallen |
| Betrieb | Tabellen fokussierbar (axe-Befund), Statuskennzeichen |
| Gebühren | Kennzeichnung „in Vorbereitung, keine Zahlungen aktiv“ bleibt an erster Stelle |
| Pilot, Kennzahlen, Zeit | Tabellenbausteine, gleiche Stat-Komponente |

## 8. Übergreifend

| Seite | Neugestaltung |
|---|---|
| Anmeldung (`/login`) | Bleibt zweistufig; neue Tokens; `autocomplete="one-time-code"` |
| Einladungen (6 Routen) | Eine Vorlage „Einladung annehmen“ (06) |
| Hilfe, Regeln, Rechtstexte | Lesetext-Layout (max. 66 Zeichen), Platzhalter bleiben sichtbar bis zur Freigabe |
| 404 / keine Berechtigung / abgelaufen | Error State mit Weg zurück |
| Komponentenübersicht (`/komponenten`) | Wird die lebende Dokumentation des Designsystems (alle Bausteine, beide Modi) |
