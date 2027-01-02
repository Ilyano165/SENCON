# 02 · UX-Audit

Stand: 2. Januar 2027 · Belegkennung wie in 01: [B] Browser, [A] automatisiert, [C] Code, [N] nicht geprüft.

Prioritäten:
- **Kritisch:** verhindert das Verständnis des Produkts oder widerspricht einer Produktregel.
- **Hoch:** kostet bei jeder Nutzung Orientierung oder Vertrauen.
- **Mittel:** spürbar, aber umgehbar.
- **Niedrig:** Feinschliff.

Die Tabelle trennt **Problem** (nachweisbar, betrifft Verständnis, Bedienung, Zugänglichkeit oder Konsistenz) von **Geschmack** (eigener Abschnitt am Ende).

## 1. Probleme

| # | Seite | Problem | Auswirkung | Prio | Vorschlag | Komponenten |
|---|---|---|---|---|---|---|
| U-01 | `/` Start [B] | Die Startseite ist die SENCON-Landingpage („Gruppen in Ihrer Nähe, die sich auf Neue freuen“). Angemeldete sehen dasselbe wie Gäste. | Wer CIRUNO öffnet, sieht nicht, was in den eigenen Communities passiert. Das Kernversprechen „All your circles“ fehlt auf der ersten Seite. | Kritisch | Angemeldet: Start = Feed der eigenen Communities plus „Demnächst“. Gast: kurze Einführung und öffentliche Communities/Termine in der Nähe. | Feed, Post Card, Event Row |
| U-02 | `/entdecken`, `/veranstaltungen`, `/tickets`, `/termine` [B] | Zwei Modelle nebeneinander: „Gruppen für Neue / Gruppenangebote / Aktivitäten / Termine“ (SENCON) und „Veranstaltungen / Tickets“ (CIRUNO). Die Segmente mischen beides. | Niemand kann erklären, ob ein Chorabend ein Gruppenangebot, eine Aktivität, ein Termin oder eine Veranstaltung ist. Die Navigation verdoppelt sich. | Kritisch | Ein Begriff: **Veranstaltung**. Aktivitäten mit Anmeldung werden zu Veranstaltungen mit kostenlosem Ticket oder „ohne Anmeldung“. „Termine“ und „Tickets“ werden zu „Meine Tickets und Vormerkungen“. Produktentscheidung, siehe 11 E-03. | Segmented Control, Event Card |
| U-03 | Gemeinde-Mitteilungen [B][C] | Mitteilungen der Gemeinde sind eine eigene Struktur (`.post-card`, `/gemeinde/:slug/mitteilung/:pid`) neben Community-Beiträgen (`.post`). | Widerspricht der Produktregel „jeder Beitrag gehört zu einer Community“ und verdoppelt Darstellung, Moderation und Benachrichtigung. | Kritisch | Offizielle Gemeinde-Community als Kanal. Mitteilungen sind Beiträge mit Kennzeichen „Offiziell“ und optional angeheftet. Datenmodell-Frage, siehe 11 E-04. | Post Card (Variante official) |
| U-04 | `/anbieter` [B][A] | Der „Bereich für Gruppen“ zeigt „Vorschau – Beispieldaten“: simulierte Inhalte mitten im Produkt, dazu 1 Kontrastverstoß. | Simulierte Zahlen in einem echten Verwaltungsbereich untergraben Vertrauen. Zusätzlich gibt es eine Dopplung zu „Meine Organisationen“. | Hoch | Bereich in die Organisationsverwaltung überführen oder klar als „in Vorbereitung“ kennzeichnen, ohne Beispielzahlen | Workspace Shell |
| U-05 | Desktop-Feeds (`/community/:slug`, `/communities`) [B] | Der Beitragsfeed nutzt auf 1366 px etwa ein Drittel der Breite; links und rechts bleibt Leere, es gibt keine Nebenspalte. | Die Seite wirkt leer und unfertig. Wichtige Kontextinfos (nächster Termin, Regeln) liegen weit unten. | Hoch | Dreispaltiges Raster ab 1100 px: Navigation · Feed (max. 640 px) · Kontextspalte (300–320 px) | Layout, Side Rail |
| U-06 | Alle Seiten mit Toasts [B] | Der Willkommens-Toast „Willkommen zurück, …“ überdeckt auf dem Smartphone Inhalte und auf dem Desktop die Mitte des Feeds. | Verdeckt Tabs und Schaltflächen für etwa 4 Sekunden nach jeder Anmeldung. | Mittel | Toast oberhalb der Tab-Leiste, kürzer; Willkommensgruß nur beim ersten Start | Toast |
| U-07 | Community-Profil [B] | „Chat 2“ und „Ankündigungen 1“ sind gleichrangige umrandete Knöpfe unter dem Titel; „Mitglied / Austreten“ steht daneben als Text und Link. | Die wichtigste Handlung (Beitreten bzw. Status) ist schwächer als die Nebenkanäle. „Austreten“ als Link direkt neben dem Status ist riskant. | Hoch | Primär: Beitreten/Mitglied (Knopf mit Zustand). Sekundär: Chat. Ankündigungen als Tab oder angehefteter Beitrag. Austreten ins Menü „…“ mit Bestätigung. | Community Header |
| U-08 | Organisationsverwaltung [B] | 9 Tabs, auf dem Desktop abgeschnitten („… Einnahmen V…“); fünf Kennzahlkacheln mit „0“ | Funktionen werden übersehen. Leere Kacheln wirken wie ein Fehler. | Hoch | Tabs auf 5 reduzieren (Übersicht · Profil · Veranstaltungen & Angebote · Netzwerk · Team); Übersicht zeigt Aufgaben vor Kennzahlen; leere Kennzahlen als Satz statt Kachel | Tabs, KPI |
| U-09 | Team-Bereich [B][C] | 15 gleichrangige Navigationspunkte in einer hart dunklen Seitenleiste (`#1E2A26`) | Lange Suchwege, optische Sonderwelt. Der dunkle Stil wird im kommenden Dark Mode zum Problem. | Mittel | Gruppieren (Prüfen · Moderieren · Netzwerk · Betrieb · Auswertung), gleiche Tokens wie das Produkt, Dichte über `data-density="compact"` | Sidebar, Nav Group |
| U-10 | `/vor-ort` [B][A] | 13 Karten verschiedener Typen untereinander, 4 Ziele <24 px, 33 Inline-Styles, Höhe 8 399 px auf dem Smartphone | Endloses Scrollen ohne Filter oder Ordnung | Mittel | In „Entdecken“ als Tab „In der Nähe“ mit Filter (Organisationen, Angebote, Gemeinden) | Organization Card, Filter |
| U-11 | Chats Desktop [B] | Liste etwa 300 px breit, rechts eine leere Fläche „Wählen Sie links einen Chat“, Footer ragt ins Bild | Die Desktopfläche ist verschenkt | Niedrig | Zweispaltig mit sinnvoller Vorauswahl (zuletzt aktiver Chat), Footer in Chat-Ansicht weglassen | Chat Channel List |
| U-12 | Erstellen [B] | Drei Kacheln ohne Hinweis, wer was darf. Community gründen ist im Pilot beschränkt (Phase 23). | Nutzer wählen, was sie nicht dürfen, und landen in einem Fehler | Hoch | Nicht erlaubte Optionen deaktiviert mit Grund („Im Pilot nur für freigegebene Organisationen“) | Create Sheet |
| U-13 | Footer auf allen Seiten [B] | SENCON-Texte („Gruppen in Musterstadt, die sich auf Neue freuen“) und Platzhalter „[Telefonnummer folgt]“ in jedem Seitenende | Veraltetes Produktversprechen auf jeder Seite | Mittel | Footer nur auf öffentlichen Seiten und im Profil, Text auf CIRUNO anpassen. Platzhalter bleiben bis zur Freigabe sichtbar (Ehrlichkeit). | Footer |
| U-14 | Entwicklungsleiste [B] | Schwarze Leiste „Entwicklungsversion · lokale Testdaten“ mit Rollenwechsel ganz oben | Korrekt für die Entwicklung, verfälscht aber Screenshots und Tests der Mobilhöhe | Niedrig | Bleibt, weil sie für Pilot und Entwicklung richtig ist; im Designsystem als „Umgebungsbanner“ führen | Environment Banner |
| U-15 | Leere Kennzahlen (Gemeinde, Organisation) [B] | Große Kacheln mit „0“ oder „–“ | Wirkt leer und entmutigend | Niedrig | Bei 0 ein Satz mit nächster Aktion („Noch keine Veranstaltung – jetzt anlegen“) | KPI, Empty State |
| U-16 | Beitragskarte [B] | „Teilen“, „Speichern“, Like und Kommentare sind gleich laut; die Community steht unter dem Namen in kleiner Schrift | Herkunft (Produktregel) schwächer als Person | Hoch | Herkunft zuerst (Kreis-Marke), Aktionen als ruhige Icon-Leiste, „Speichern“ rechts abgesetzt | Post Card, Reaction Bar |
| U-17 | Fehler- und Ladezustände [C][N] | Vorhanden (`loading`, `skeletonCards`, `alertBox`), aber je Seite unterschiedlich eingesetzt | Uneinheitliches Verhalten bei schlechtem Netz | Mittel | Ein Satz Zustandskomponenten (05/06), jede Liste nutzt sie | State Components |
| U-18 | Rollenhinweise [B] | In Verwaltungen gut („Ihre Rolle: Inhaber/in“), in Communities fehlt ein Hinweis auf die eigene Rolle | Admins sehen nicht, warum sie mehr Optionen haben | Niedrig | Rollenabzeichen im Community-Kopf für die eigene Rolle | Role Badge |

## 2. Geschmack (kein Defekt, aber Teil der Richtungsentscheidung)

| Beobachtung | Warum es kein Fehler ist | Warum es trotzdem zur Neugestaltung gehört |
|---|---|---|
| Fraunces-Überschriften | Sehr lesbar, eigenständig | Wirken redaktionell bis behördlich, weniger „social“. Richtung A behält sie, C ersetzt sie. |
| Papierton `#F6F3EC` | Warm und ruhig | Verbindet CIRUNO optisch mit Druck und Verwaltung. Für den Dark Mode gibt es kein Gegenstück. |
| 18 px Grundschrift, 52 px Knöpfe | Bewusste Entscheidung für ältere Nutzer | Führt zu sehr langen Seiten (bis 8 900 px) und „großen“ Karten. Vorschlag: 17 px, Knöpfe 44–48 px, siehe 11 E-06. |
| Hero-Titelbilder | Schöne Fotos | Nehmen auf dem Smartphone die erste Bildschirmhälfte ein |

## 3. Was bereits gut funktioniert und bleiben soll

- Die Erklärung „keine privaten Nachrichten“ an der Stelle, an der man sie sucht (Chats) [B].
- Rollenabzeichen und ehrliche Untertitel bei Kennzahlen („Nur die Anzahl, keine Namen“) [B].
- Die Veranstaltungsdetailseite als Informationsvorbild [B].
- Leerzustände mit genau einer nächsten Aktion [B].
- Zweistufige Anmeldung mit Code, ohne Passwort [B].
