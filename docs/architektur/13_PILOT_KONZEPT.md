# 13 – Pilotkonzept (Phase 16): Konfiguration, Oberfläche, Testplan, Moderation, iPhone

Stand: 23.12.2026. Der Pilot ist **begleitet, nicht öffentlich, nur Volljährige, nur kostenlose Veranstaltungen,
keine Direktnachrichten**. Nichts davon ist durch eine einzelne Konfigurationsänderung aufzuheben (siehe 1.2).

## 1. Pilotkonfiguration

### 1.1 Zugang für Testpersonen (umgesetzt und getestet)
- `CIRUNO_PILOT_ALLOWLIST=nur-einladungen`: Neue Konten nur mit einer Einladung aus **Team → Pilot-Zugänge**.
- Einladung = genau eine E-Mail-Adresse, **einmal** verwendbar, Ablauf nach **1–30 Tagen** (Standard 14), jederzeit
  **widerrufbar**, solange sie nicht angenommen ist. Die Einladung wird erst beim Anlegen des Kontos verbraucht, in derselben
  Transaktion (Datenbankfunktion `ciruno_pilot_invite_consume`). Widerruf zwischen Code-Eingabe und Kontoanlage → kein Konto.
- *(Korrigiert in Phase 17 – die frühere Aussage „bekommt gar keinen Code, Prüfung schon beim Anfordern“ war falsch.)* Einen Code bekommt **jede** gültige Adresse, damit niemand von außen erkennen kann, ob eine Adresse eingeladen ist oder ein Konto hat (gleiche Antwort für alle, SAF-03). Geprüft wird **nach** der Code-Bestätigung: Ohne Einladung meldet `verify` 403 „begleiteter Pilot“, und kein Konto entsteht. `register` prüft ein zweites Mal und verbraucht die Einladung in derselben Transaktion. Folge: Auch nicht eingeladene Adressen können Code-Mails auslösen – begrenzt auf 5 je Adresse und Stunde und 60 je IP und Stunde.
- Bot-Schutz: Code-Anforderung ist pro Adresse und pro IP begrenzt (bestehend), dazu ein unsichtbares Fangfeld
  (`website`). Ausgefülltes Fangfeld → ehrlicher Fehler 422, kein Code. Kontoanlage braucht einen gültigen, signierten
  Code-Nachweis; gefälschte Nachweise → 401.
- Volljährigkeit: unverändert Pflichtbestätigung bei der Registrierung; Minderjährigenkonten bleiben gesperrt.
- Suchmaschinen: im Pilot liefert `/robots.txt` `Disallow: /`. Private Communities/Veranstaltungen sind ohnehin nur für
  Mitglieder bzw. Eingeladene abrufbar (RLS, Phase 14/15).
- Alternative für geschlossene Gruppen (z. B. alle Adressen einer Gemeinde): Liste mit Adressen/Domains statt
  `nur-einladungen`. Für den ersten Pilot **nicht empfohlen**, weil sich damit jede Person der Domain selbst anmelden kann.

### 1.2 Schutz gegen versehentliche Freischaltung (umgesetzt und getestet)
| Absicherung | Wirkung |
|---|---|
| Betriebsart `pilot` ist Voreinstellung | ohne Angabe nie öffentlich |
| `CIRUNO_OPERATION=public` startet nur zusammen mit `CIRUNO_PUBLIC_LAUNCH_CONFIRMED=oeffentlicher-betrieb-freigegeben` | Tippfehler oder eine einzelne Variable reichen nicht |
| Pilot im Betrieb ohne Liste/`nur-einladungen` → Start verweigert | keine offene Registrierung durch vergessene Variable |
| `*`, `alle`, `@` in der Liste → Start verweigert | kein „Joker“ |
| Beispieldaten im Betrieb aus; `SENCON_SEED=1` → Start verweigert | keine erfundenen Konten/Gruppen im Pilot |
| Kontaktangaben im Betrieb Pflicht | keine erfundene Nummer live |
| Entwicklungsversand (`dev`) im Betrieb → Start verweigert | keine Codes in einer lokalen Ablage statt im Postfach |

### 1.3 Erstes Team-Konto
Im Betrieb gibt es keine Beispielkonten. `scripts/team-account.js --email … --vorname …` legt ein Team-Konto an (läuft
mit der Eigentümer-Verbindung, nie über die App; `--list` zeigt alle Team-Konten; Beispieladressen im Betrieb abgelehnt).

## 2. Die 16 Vorschauseiten

**Befund:** Alle 16 Seiten arbeiten **ausschließlich mit Beispieldaten im Browser** (`src/data/seed.js`, erfundene
Personen wie „Monika“). Es gibt dafür **keine Serverfunktionen** – nichts wird gespeichert, niemand informiert. Im Pilot
würden echte Testpersonen dort erfundene Namen und Zahlen sehen.

**Umgesetzt (umkehrbar):** In der Entwicklungsumgebung bleiben die Seiten mit dem Hinweis „Vorschau“ unverändert für
UX-Tests erhalten. **Im Betrieb** zeigen sie „In Vorbereitung“ mit Links zu den verfügbaren Bereichen und fehlen im Menü.
Nichts wurde gelöscht. Sobald eine Seite echte Serverfunktionen hat, entfernt man ihr Kennzeichen `preview: true`.

| # | Seite (Route) | Zweck | Heutiger Umfang | Erreichbar (Entwicklung / Betrieb) | Datenquelle | Funktionierende Aktionen | Fehlende Serverfunktionen | Empfehlung |
|---|---|---|---|---|---|---|---|---|
| 1 | Übersicht für Gruppen (`/anbieter`) | Startseite einer Gruppe: Termine, Abholung, Anwesenheit, Fragen | vollständige Oberfläche | Menü / „In Vorbereitung“ | Browser | keine (nur lokal) | Abholung/Anwesenheit je Termin, Fragen-Postfach | **ausblenden**; im Pilot nutzen Gruppen „Aktivitäten“, „Gemeinden“, Veranstaltungen und Organisationen. Später implementieren (wichtig für das ursprüngliche Abhol-Versprechen) |
| 2 | Ansprechpersonen (`/anbieter/personen`) | Personen der Gruppe pflegen | Liste + Hinzufügen | Menü / – | Browser | keine | Kontakte je Gruppe mit Einladung | ausblenden; später – Organisationen haben bereits echte **Mitarbeitende mit Rollen** (Phase 6), daher dort zusammenführen statt neu bauen |
| 3 | Profil und Prüfung (`/anbieter/profil`) | Gruppenprofil, Prüfstatus | Anzeige | Menü / – | Browser | keine | – | ausblenden; ersetzt durch echte **Organisationsprofile** (Phase 6) |
| 4 | Abholung bestätigen (Link) | Ein-Klick-Bestätigung per E-Mail-Link | Seite | nur per Link / – | Browser | keine | signierte Links, Versand | später (nach E-Mail-Versand) |
| 5 | Erscheinen bestätigen (Link) | dito für Anwesenheit | Seite | nur per Link / – | Browser | keine | dito | später |
| 6 | Aktualität bestätigen (Link) | Gruppe bestätigt, dass Aktivität noch läuft | Seite | nur per Link / – | Browser | keine | dito | später |
| 7 | Frage beantworten (Link) | Antwort auf Interessenten-Frage | Seite | nur per Link / – | Browser | keine | Fragen-Modul | später |
| 8 | Tagesliste (`/team`) | Tagesaufgaben des Teams | vollständige Oberfläche | Menü / „In Vorbereitung“ mit Links | Browser | keine | Aufgaben aus Abholung, Rückrufen, Fragen | ausblenden; später, wenn 1/9/10 echt sind |
| 9 | Prüfung → Reiter Anbieter/Ortsänderungen (`/team/pruefung?tab=…`) | Gruppen und Ortsänderungen prüfen | Teil der echten Prüfseite | Link / Link ausgeblendet | Browser | keine | – | ausblenden; Gruppenprüfung läuft echt über **Organisationsanträge** (Phase 6). Der Reiter „Aktivitäten“ ist echt. **Vorher fehlte hier die Vorschau-Kennzeichnung – behoben** |
| 10 | Abholbestätigungen (`/team/abholung`) | Überblick, welche Gruppe bestätigt hat | Liste | Menü / – | Browser | keine | wie 1 | ausblenden; später |
| 11 | Fragen (`/team/fragen`) | Fragen freigeben/beantworten | Liste + Dialoge | Menü / – | Browser | keine | Fragen-Modul | ausblenden; später |
| 12 | Alle Aktivitäten (alt) | alte Liste | **nicht mehr verlinkt** – durch echte Seite `/team/aktivitaeten` ersetzt | – / – | Browser | – | – | kann bei nächster Aufräumrunde entfernt werden (nach Ihrer Zustimmung) |
| 13 | Anmeldungen (`/team/anmeldungen`) | alle Anmeldungen | Liste | Menü / – | Browser | keine | Team-Übersicht über Buchungen | ausblenden; später (Daten existieren serverseitig, nur keine Team-Ansicht) |
| 14 | Telefonische Anmeldung (`/team/telefon`) | Team bucht für Anrufende | Formular | Menü / – | Browser | keine | Buchung im Namen einer Person + Einwilligung | ausblenden; **rechtlich zu klären** (Einwilligung am Telefon) |
| 15 | Zeiterfassung (`/team/zeit`) | Arbeitszeit des Teams | Formular | Menü / – | Browser | keine | – | ausblenden; laut früherer Vorgabe bewusst nicht Teil des Produkts |
| 16 | Kennzahlen (`/team/kennzahlen`) | Pilot-Kennzahlen | Diagramme | Menü / – | Browser (erfunden) | keine | Auswertung echter Daten | ausblenden; echte Betriebswerte gibt es unter **Team → Betrieb** |

Getestet: `test/e2e-phase16.mjs` (im Betrieb: „In Vorbereitung“, keine Beispielpersonen, Menü ohne diese Einträge,
echte Seiten weiter nutzbar).

## 3. Pilot-Testplan (16 Abläufe)

**Vorbereitung:** 5–8 volljährige Testpersonen, eingeladen über Pilot-Zugänge; 1 Gemeinde, 1–2 Organisationen,
2 Communities (eine offen, eine geschlossen), 2 kostenlose Testveranstaltungen (eine mit Weitergabe erlaubt), 1 Einlasskraft
mit iPhone. Beobachtung durch eine Person aus dem Team, die **nicht hilft**, solange niemand feststeckt.
Spalte „Automatisch belegt“ = bestehender automatisierter Test, **ersetzt nicht** den Test mit echten Personen.
Spalten „Tatsächlich“, „Fehler“, „Verständlich?“, „Vorschläge“ werden **im Pilot ausgefüllt – nicht vorab**.

| # | Ablauf | Erwartetes Verhalten | Automatisch belegt | Tatsächlich | Fehler | Verständlich? (1–5) | Vorschläge |
|---|---|---|---|---|---|---|---|
| 1 | Registrierung und Anmeldung | Einladungs-E-Mail kommt an; mit genau dieser Adresse Code anfordern; Code kommt binnen 1 Min.; Vorname, PLZ, Regeln, Volljährigkeit; danach angemeldet. Andere Adresse → verständliche Ablehnung | phase16-pilot, e2e | | | | |
| 2 | Gemeinde entdecken und folgen | „Vor Ort“ zeigt die Pilotgemeinde; Folgen-Knopf; Mitteilungen erscheinen im Postfach | municipalities | | | | |
| 3 | Organisation entdecken | Suche/Filter findet die Organisation; Profil mit Veranstaltungen, ohne interne Kontakte | organizations | | | | |
| 4 | Community beitreten | offen: sofort Mitglied; geschlossen: Anfrage, Owner nimmt an, Benachrichtigung | communities, social | | | | |
| 5 | Beitrag veröffentlichen | Beitrag nur in einer Community; erscheint sofort im Feed; bearbeiten/löschen möglich | social | | | | |
| 6 | Bilder hochladen | Foto vom Handy (auch Hochformat, HEIC → Hinweis falls nicht unterstützt); Vorschau; zu groß → klare Meldung | social, phase15 | | | | |
| 7 | Kommentar und Reaktion | Kommentar, Antwort, Like; Zähler stimmen; kein Doppel-Like | social | | | | |
| 8 | Chat verwenden | Community-Chat: Nachricht kommt bei zweitem Gerät ohne Neuladen an; melden, blockieren; keine Direktnachrichten | chat | | | | |
| 9 | Veranstaltung entdecken | Liste/Filter; Detail mit Ort, Zeit, Veranstalter, „Route“, Kalenderdatei | events, phase15 | | | | |
| 10 | Kostenlose Tickets bestellen | Kategorie, Anzahl, Prüfen, Abschließen; Ticket unter „Meine Tickets“ mit QR-Code; Doppelklick erzeugt keine zweite Bestellung | tickets | | | | |
| 11 | Ticket weitergeben | Link an zweite Testperson; Annahme; alter QR-Code ungültig; zurückziehen vor Annahme möglich | release, tickets | | | | |
| 12 | Ticket am Einlass prüfen | Einlasskraft scannt mit iPhone; grün/„eingelassen“; zweiter Scan → „bereits eingelassen“; ohne Netz → kein grün | tickets, phase14 | | | | |
| 13 | Veranstaltung absagen | Veranstalter sagt ab, Grund; alle Ticketinhabenden einmal benachrichtigt; Tickets ungültig; Scan → „abgesagt“ | events, release | | | | |
| 14 | Benachrichtigungen erhalten | Postfach-Zähler; Einträge verständlich; keine Flut bei aktivem Chat | social, chat | | | | |
| 15 | Persönliche Daten exportieren | Profil → herunterladen; JSON-Datei; enthält nur eigene Daten; Netzfehler → Fehlermeldung | phase15 | | | | |
| 16 | Konto löschen | Bestätigung; danach abgemeldet; Tickets storniert; Community-Owner muss vorher übertragen | phase14 | | | | |

Abbruchkriterien während des Piloten: Datenschutzvorfall (siehe 4.6), doppelter Einlass, falscher Ticketinhaber,
Inhalte für Unbefugte sichtbar → Pilot pausieren (Betriebsart bleibt `pilot`, Einladungen widerrufen, Ursache klären).

## 4. Moderations- und Schutzkonzept für den Pilot

### 4.1 Rollen (Namen tragen Sie ein)
| Rolle | Person | Aufgaben | Erreichbar |
|---|---|---|---|
| Pilotleitung | **[PLATZHALTER: Name]** | Gesamtverantwortung, Abbruchentscheidung, Kommunikation mit Gemeinde | **[PLATZHALTER]** |
| Moderation (CIRUNO-Team) | **[PLATZHALTER: 2 Personen, Vertretung]** | Meldungen binnen 24 h (werktags), Entscheidungen, Sperren | Team-Konto, **[PLATZHALTER: Zeiten]** |
| Technik / Bereitschaft | **[PLATZHALTER]** | Ausfälle, Wiederherstellung, Datenbank | **[PLATZHALTER: Telefon]** |
| Datenschutz-Ansprechperson | **[PLATZHALTER]** | Datenschutzvorfälle, Auskunft, Löschung | **[PLATZHALTER]** |
| Community-Owner/Moderatoren | Testpersonen mit Rolle | erste Moderation in ihrer Community | in der App |
| Veranstalter / Einlasskräfte | Organisation | Absagen, Einlass | vor Ort |

**Keine unbeaufsichtigten Bereiche:** Jede Pilot-Community hat eine Owner-Person aus dem Team oder einer bekannten
Organisation; öffentliche Communities nur, wenn die Moderation zu den Pilotzeiten erreichbar ist. Community-Chats werden
nur in Communities mit benannter Moderation eingeschaltet (Owner/Admin schaltet Chat ein, Phase Chat).

### 4.2 Meldungen
Melden ist für Beiträge, Kommentare, Bilder, Chatnachrichten, Communities, Mitglieder und Veranstaltungen eingebaut.
Ablauf: Meldung → **Team → Moderation** → übernehmen („claim“) → Maßnahme oder Abschluss mit Begründung → Verlauf
unveränderlich protokolliert. Ziel: Sichtung binnen 24 h werktags; offensichtlich rechtswidrige Inhalte sofort entfernen.

### 4.3 Entscheidungen und Sperren
Maßnahmen (eingebaut): Inhalt entfernen, Community aussetzen/wieder freigeben, Mitglied entfernen/sperren (Community),
Konto löschen (Team). Jede Maßnahme braucht eine Begründung. **Offen:** plattformweite Kontosperre ohne Löschung gibt es
nicht – im Pilot: Einladung widerrufen + Konto löschen, nach Rücksprache mit der Pilotleitung.

### 4.4 Einsprüche
Eingebaut (Team → Moderation → Einsprüche). Einspruch wird von einer **anderen** Person aus dem Team geprüft als der,
die entschieden hat (organisatorische Regel; technisch nicht erzwungen – **offen**).

### 4.5 Veranstaltungsabsagen
Veranstalter sagt in der App ab (idempotent, Benachrichtigung an alle Ticketinhabenden). Bei Absage vor Ort zusätzlich
mündlich; das Team prüft am selben Tag, dass die Benachrichtigungen im Postfach angekommen sind.

### 4.6 Problematische Inhalte und Datenschutzvorfälle
- Gewalt, Bedrohung, Hinweise auf Gefährdung: sofort entfernen, Pilotleitung informieren; Notfall → 110/112 (Hinweis
  steht in der App).
- Datenschutzvorfall (Daten für Unbefugte sichtbar, falscher Versand, verlorenes Gerät mit Team-Zugang): sofort Pilotleitung
  und Datenschutz-Ansprechperson; betroffene Funktion stoppen (Einladungen widerrufen, ggf. Server anhalten); dokumentieren.
  **Rechtlich zu prüfen:** Meldepflicht an die Aufsichtsbehörde (72 h) – Entscheidung nicht durch die Technik.
### 4.7 Technische Notfälle
Siehe Betriebs- und Wiederherstellungsplan (05_BETRIEB_DATENSCHUTZ_TICKETS.md) und Pilot-Checkliste (06). Bei Ausfall am
Veranstaltungstag: Einlass **nicht** ohne Serverbestätigung; Ausweichliste auf Papier vorher mit dem Veranstalter vereinbaren
(nur Namen, nach der Veranstaltung vernichten).

## 5. iPhone-Test – praktische Vorbereitung
Der 34-Punkte-Plan steht in 11_IPHONE_TESTPLAN.md. **Bisher kein einziger Punkt auf einem echten iPhone geprüft** – alle
Browser-Tests liefen in Chromium.
- Geräte: mindestens 1 aktuelles iPhone (iOS 18/19) und 1 älteres (iOS 16/17), Safari; optional iPad.
- Voraussetzung: Pilot-Server mit **echtem TLS-Zertifikat** (Kamera funktioniert in Safari nur über https).
- Testkonten: 3 Personenkonten (eingeladen), 1 Veranstalter-Konto, 1 Einlasskraft.
- Ablauf: 60–90 Minuten, Plan 11 Punkt für Punkt, Ergebnis pro Punkt mit iOS-Version, Gerät, Bildschirmfoto bei Fehlern.
- Dokumentation in der Tabelle von Plan 11 (Spalte „Ergebnis echtes Gerät“); nicht geprüfte Punkte bleiben „nicht getestet“.
