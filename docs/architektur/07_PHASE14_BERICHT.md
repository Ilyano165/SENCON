# 07 – Technischer Abschlussbericht Phase 14: Mandantensicherheit und Pilotvorbereitung

Stand 22.12.2026. Lokaler Arbeitsstand, **nicht committet, nicht gepusht** (letzter Commit: `3a127e7`).

Kategorien: **✔ technisch bestanden** · **○ nicht getestet** · **△ noch offen** · **(R) rechtlich zu prüfen**

## 1. Ergebnis in einem Satz

Die Datenbank verweigert jetzt in **allen** Produktbereichen fremde Daten selbst dann, wenn der Anwendungscode eine
Prüfung vergäße. Dazu kamen: löschbare Gruppenkonten, eine idempotente Absage unter Last, eine gemeinsame
Betriebsmessung aller Instanzen und ein echter Datenexport. Zwei bisher unbekannte Fehler wurden gefunden und behoben.

## 2. Umgesetzt

| Auftrag | Umsetzung | Stand |
|---|---|---|
| §1 RLS für alle Bereiche | Migration 012: Richtlinien für Gemeinden, Organisationen, Communities, Beiträge/Kommentare/Moderation, Chats, Veranstaltungen und Veranstaltungsteams, Buchungen, Angebote, Benachrichtigungen; Rangfunktionen je Kontext; Freigaben (`ciruno.grants`) nur nach bestandener Prüfung | ✔ |
| §1 Rollen getrennt | Organisationsrolle ≠ Community-Rolle ≠ Einlassrecht, auch in der Datenbank; Selbst-Erhöhung ausgeschlossen | ✔ |
| §1 Pooling | alle Kontextwerte transaktionslokal; Wechsel von 30 Personen auf derselben Verbindung, Fehler mitten in der Transaktion, 60 parallele Transaktionen auf 3 Verbindungen | ✔ |
| §2 `pickups.user_id` | Migration 013: `ON DELETE SET NULL`; Team-Endpunkt `POST /api/team/accounts/:id/delete` (Bestätigung, Begründung, nur Gruppenkonten, Einladungen widerrufen, Verlaufseintrag, Tickets wie bei Personen) | ✔ |
| §3 Absage unter Last | Zeilensperre, Idempotenz („bereits abgesagt“ = 200), READ COMMITTED statt Wiederholungsschleife | ✔ |
| §4 Gemeinsame Messung | Migration 014 `ops_metrics`, 5-Minuten-Fenster ohne Personenbezug, Verdichtung zu Tagessummen; Team-Seite **„Betrieb“** (neu, mobil und Desktop) | ✔ |
| §5 Datenexport | `GET /api/me/export`, Button „Meine Daten herunterladen“ (vorher **nur simuliert**); Migration 015 | ✔ / (R) Umfang |
| §5 Veranstalter-Export | bewusst **nicht** gebaut (Zweck, Umfang, Frist ungeklärt) | △ (R) |
| §6 Pilot-Checkliste | `06_PILOT_CHECKLISTE.md` | ✔ Dokument, Punkte beim Hoster △ |
| §8 Doku | 01 (ADR 05, 10, 11), 02 (Sicherheitstabelle), 04 (Migrationen 012–015, 9b, 10a, Lastwerte), 05 (Abschnitt 7 Datenschutz-Übersicht) | ✔ |

## 3. Gefundene und behobene Fehler

| # | Fehler | Wirkung | Behebung |
|---|---|---|---|
| F1 | Schutzregel „Verfasser/in einer Chatnachricht ist fest“ blockierte das automatische Leeren beim Löschen | **Kein Konto mit mindestens einer Chatnachricht ließ sich löschen** (auch Personen, 500-Fehler) | Migration 013: nur das Leeren ist erlaubt, Umschreiben bleibt verboten; Test |
| F2 | `pickups.user_id` ohne Löschregel | Gruppenkonten mit bestätigten Abholungen nicht löschbar | Migration 013 + Team-Endpunkt |
| F3 | „Meine Daten herunterladen“ war eine Attrappe („simuliert“) | Auskunftsrecht nicht bedienbar | echter Export |
| F4 | Mit RLS wurden Empfängerlisten verdeckt: Benachrichtigungen an Gemeinde-/Organisations-/Community-Verwaltung, Teilnehmende bei Aussetzung, Doppelschutz bei Benachrichtigungen | Benachrichtigungen wären still ausgeblieben | gezielte Systemabfragen (fest gelistet und gezählt in `rls.test.js`), Tests |
| F5 | Einladung in versteckte Community, persönliche Community-Einladung, Übernahmeentscheidung, Ende einer Community-Verknüpfung – durch RLS gebrochen | 404 bzw. falsche Angaben | Token-Suche + Freigabe nach Prüfung; `ciruno_community_invited` |
| F6 | Community-Seite lud nach **jedem** Bild-Upload im Entwurf alles neu und ersetzte das Formular beim Tippen (zeitabhängig, mit RLS häufiger sichtbar) | Browser-Test „Beitrag mit Bild“ scheiterte 3/3; reale Bedienstörung | Neuzeichnen „nur lokal“ lädt nichts nach (`ctx.local`) |
| F7 | Mehrfache Absage unter vielen parallelen Scans lief in Serialisierungs-Wiederholungen | Wartezeiten, Gefahr doppelter Benachrichtigungen | §3 |

## 4. Tests auf dem Endstand (ein Lauf, nacheinander, 22.12.2026 08:28–08:34)

| Suite | Ergebnis | Vorher (Phase 13) |
|---|---|---|
| API (`npm test`) | **153/153** | 143 |
| Browser Grundablauf | 28/28 | 28 |
| Browser Prüfung | 26/26 | 26 |
| Browser Communities | 10/10 | 10 |
| Browser Veranstaltungen | 14/14 | 14 |
| Browser Gemeinden | 13/13 | 13 |
| Browser Organisationen | 14/14 | 14 |
| Browser Angebote | 13/13 | 13 |
| Browser Social | 13/13 (vor F6-Behebung 10/13) | 13 |
| Browser Tickets | 19/19 | 19 |
| Browser Chat | 18/18 | 18 |
| Browser Phase 14 (neu: Export, Betrieb, Zugriffsschutz) | 6/6 | – |
| Sabotage Tickets (10 Fälle) | 9 erkannt, 1 bekannt redundant (S4, durch S4b abgedeckt, wie Phase 13); alle bytegleich wiederhergestellt | gleich |
| Sabotage Plattform-RLS S1–S4 (Migration 012) | 4/4 erkannt, bytegleich wiederhergestellt | neu |
| Sabotage Phase-14-Code S5–S8 (Idempotenz, Exportfilter ×2, Team-Prüfung Löschung) | 4/4 erkannt, bytegleich wiederhergestellt | neu |
| Deadlock-Gegenprobe | erkannt, bytegleich wiederhergestellt | gleich |
| Last mit Datenbank-Neustart | bestanden | gleich |
| Große Datenbank (`test:scale`) | 2/2 | gleich |

Summe automatisierter Prüfungen: 153 API + 174 Browser + 19 Gegenproben (inkl. Deadlock) + 3 Last/Skalierung. Kein Test wurde
entfernt oder abgeschwächt; die Freigabelisten in `rls.test.js` wurden **verschärft** (jede Sonderstelle gezählt).

## 5. Nicht getestet ○

- **Echtes iPhone/Safari** (nur Chromium-Emulation vorhanden) – Pflichtpunkt der Pilot-Checkliste.
- Betrieb bei einem echten Hoster (TLS, Backups, PITR, Alarme) – nur lokal geübt.
- Mehr als 2 Instanzen gleichzeitig; Netztrennung zwischen Instanz und Datenbank über längere Zeit.
- Screenreader mit echter Sprachausgabe (nur Beschriftungen/Rollen geprüft).

## 6. Noch offen △

- Tabellen `users`, `user_profiles`, `providers`, `contacts`, `media`, `reports` ohne RLS (nur Team-Endpunkte bzw. öffentliche Angaben).
- Die App-Rolle kann technisch `ciruno.system` setzen; Schutz ist die durchgängige Parametrisierung. Härtere Variante: Systemarbeit über eigene Rolle/Verbindung.
- Veranstalter-Export, Export für Organisationskonten, Bilder als Dateien im Export.
- Vorhandene Attrappen außerhalb dieser Phase: „Link kopieren“, Kalenderdatei, Route in `src/components/global-actions.js`.
- Echte E-Mail/SMS-Zustellung (ohne sie kein Pilot mit externen Personen).
- Offene Produktentscheidungen: P-02 Direktnachrichten, P-04 Gebühren, K-01 Gemeindemitteilungen vs. Community-Regel, P-05 Hoster.

## 7. Rechtlich zu prüfen (R)

Fristen für Tickets/Einlass/Verläufe; Texte von Beiträgen/Nachrichten nach Kontolöschung (Art. 17); 90 Tage für
entfernte Inhalte; Frist für Rückrufnummern; Umfang des Exports (Vornamen in Benachrichtigungstexten); Veranstalter-Export;
AV-Vertrag mit Hoster und Zustelldienst; Datenschutzerklärung für den Pilot.

## 8. Einschätzung

Technisch bereit für einen **begleiteten, nicht öffentlichen** Pilot mit kostenlosen Veranstaltungen, sobald die
Punkte A, C, D, E, F und H der Pilot-Checkliste erledigt sind. **Nicht** bereit für öffentliche Freischaltung oder
Zahlungen.
