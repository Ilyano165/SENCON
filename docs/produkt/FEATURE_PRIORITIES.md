# SENCON: Funktionsprioritäten

**Stand:** 7. Dezember 2026
Maßstab für jede Einordnung **[E]**: *Führt die Funktion im Pilot nachweisbar dazu, dass mehr Menschen ein erstes Mal hingehen oder wiederkommen? Und kann man sie nicht vorerst manuell lösen?*

- **P0:** Ohne sie scheitert der Pilot, oder das Nutzererlebnis ist unvollständig bzw. unsicher.
- **P1:** Wird gebaut, wenn der Pilot die zugehörige Hypothese bestätigt oder die manuelle Lösung nicht mehr reicht.
- **P2:** Langfristig, abhängig vom Geschäftsmodell und der Skalierung.
- **Nie:** Widerspricht der Vision ([PRODUCT_VISION §6/7](PRODUCT_VISION.md#6-leitprinzipien-für-alle-produktentscheidungen-e)).

IDs verweisen auf [PRODUCT_REQUIREMENTS](PRODUCT_REQUIREMENTS.md).

---

## P0: Pilotbetrieb

| Funktion | IDs | Begründung |
|---|---|---|
| Web-App ohne Installation, teilbare Links | PLT-01/02 | Schnellster Weg zum Pilot; Verbreitung über WhatsApp-Links ist der realistischste Kanal in die Zielgruppe [A]. Native Apps würden 2–3 Monate und Store-Freigaben kosten, ohne dass die Kernhypothesen davon abhängen. |
| E-Mail + SMS als Benachrichtigungskanäle | PLT-03 | Erinnerungen sind entscheidend für das tatsächliche Erscheinen [A]. Web-Push ist auf iOS nur nach Installation auf dem Home-Bildschirm möglich [F] ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)) und deshalb nicht verlässlich. |
| Ansehen ohne Konto, Konto erst beim „Ich komme“ | ACC-01/02 | Jede Hürde vor dem ersten Wert kostet Menschen [A]. |
| Passwortloser Login per Code | ACC-03–05, 07 | Keine vergessenen Passwörter (häufigster Supportfall [A]), datensparsam |
| Minimalprofil, Interessen, Zeiten, Zugänglichkeit, Lebenssituation | PRO-01–08 | Nötig für Wiedererkennen vor Ort und für Empfehlungen; alles außer dem Vornamen ist optional. |
| Entdecken: Startseite, Filterchips, Suche, Liste | DIS-01–04, 06 | Kernhürde 1 (Unsichtbarkeit). Ohne gute Filter keine Passung. |
| Aktivitätsseite + **Erwartungskarte** | ACT-01–10 | Kernhürde 2 (Unsicherheit). Die Erwartungskarte ist die günstigste Funktion mit dem höchsten Vertrauensgewinn [H]. |
| Anmeldung, Warteliste, Abmeldung, Begleitpersonen | REG-01–05 | Ohne Anmeldung keine Erinnerung, keine Nachbereitung und keine Messung des Nordsterns |
| **Neue willkommen** + Neuen-Treffpunkt + Ansprechperson | NEW-01, 05, 06 | Das Alleinstellungsmerkmal; skaliert ohne Vermittlung, weil der Anbieter es leistet. |
| Begleitwunsch B/C (Erfassung automatisch, Vermittlung **manuell**) | NEW-02, 03 | Wir müssen lernen, wie viele Menschen mehr als den Treffpunkt brauchen, bevor wir eine Vermittlungslogik bauen. Manuell ist das im Pilotvolumen machbar [A]. |
| „Frage stellen“ mit Antwortlink ohne Login und Eskalation | NEW-04, ANB-09 | Häufigster Wunsch vor dem Erstbesuch [H]. Ein Antwortlink ohne Login senkt die Hürde für Ehrenamtliche. |
| Sichtbarkeit pro Termin (Standard aus) | SOC-01, 02 | Sozialer Beweis („2 Neue kommen auch“) ohne Datenschutzrisiko |
| **Doppeltes Ja** | SOC-04, FUP-04 | Einziger Weg zu Kontakten im P0. Sicher, einfach, ohne Chat-Infrastruktur und ohne Moderationslast. |
| Nachbereitung mit einem Tipp, „Wieder dabei“, privates Feedback | FUP-01–06 | Kernhürde 3 (Fortsetzung) und **einzige Datenquelle für den Nordstern** |
| Regelbasierte Empfehlungen (ähnlich, nach dem Besuch) | REC-01–03 | Wenig Aufwand, direkt wirksam; erklärbar |
| Benachrichtigungen NOT-01–08 mit Regeln | NOT-* | Bestätigung, Erinnerung und Absage sind Grundfunktionen; die Wochenübersicht ist der Wiederkehrkanal. |
| Anbieterbereich: Registrierung, Anlegen, Serien, Absagen, Teilnehmerliste, Kennzahlen | ANB-01–10 | Selbstpflege ist die Bedingung dafür, dass der Pflegeaufwand nicht linear mit der Stadt wächst. |
| Aktualitätsprüfung alle 6 Wochen | ANB-11 | Veraltete Termine zerstören Vertrauen beim ersten Versuch [A]. Ein automatischer Mechanismus statt manueller Kontrolle. |
| Team-Konsole (einfach) | OPS-01–09 | Notwendig für Prüfung, Vermittlung und Moderation; darf technisch schlicht sein. |
| Sicherheitsbasis | SAF-* (P0) in [SAFETY_AND_TRUST](SAFETY_AND_TRUST.md) | Persönliche Treffen mit Unbekannten: ohne Melden, Blockieren, Verifizierung und Löschung kein verantwortbarer Start |
| Barrierefreiheit WCAG 2.2 AA | §9 | Produktkern, keine Zusatzfunktion. Nachträglich wird es teurer [A]. |
| Messung der Kernereignisse | §10 | Ohne Messung keine Aussage über den Erfolg des Pilots |

## P1: Nach den ersten erfolgreichen Tests

| Funktion | IDs | Auslöser bzw. Bedingung | Begründung, warum nicht P0 |
|---|---|---|---|
| Native Apps iOS/Android | PLT-04 | Wiederkehr-Ziel erreicht; > 30 % nutzen SENCON mehr als 2× im Monat | Verlässlicher Push und Präsenz auf dem Home-Bildschirm lohnen sich erst bei wiederkehrender Nutzung. |
| Passkeys | ACC-06 | Supportfälle zum Login > 5 % der aktiven Personen | Der Code-Login reicht zunächst. |
| Kartenansicht | DIS-05 | Häufig gewünscht in den Interviews | Liste mit Entfernung genügt zum Testen. |
| Gespeicherte Suchen | DIS-07 | Wochenübersicht wird genutzt | Verfeinert ein bestehendes Verhalten. |
| „Das sagen Neue“ (freigegebene Zitate) | ACT-11 | Genug Feedback gesammelt | Braucht erst Inhalte. |
| Termin-Chat (moderiert) | SOC-05 | Personen organisieren sich nachweislich ohnehin vor dem Termin (Interviews, Anfragen an das Team) | Höchste Moderations- und Missbrauchslast aller Funktionen; Nutzen nicht belegt. |
| 1:1-Nachrichten nach Doppeltem Ja | SOC-06 | Doppeltes Ja wird oft genutzt, aber der Austausch von Telefonnummern wird gescheut | Erst lernen, ob Menschen nicht einfach Nummern tauschen wollen. |
| **Automatische Begleitvermittlung** | NEW-03 (Automatisierung) | > 20 Begleitwünsche B pro Woche in einer Stadt **oder** das Team braucht > 4 h/Woche dafür | Manuell im Pilot billiger und lehrreicher |
| SENCON-Lotsen (Ehrenamtsprogramm, unterstützt durch Software) | NEW-07 | Begleitwünsche ohne Partner > 30 % | Ehrenamt braucht Schulung, Verifizierung und Versicherung. Erst den Bedarf belegen. |
| Erklärung „Warum sehe ich das?“, Einstiegsplan 4 Wochen | REC-04/05 | Empfehlungen werden angeklickt | Verbessert eine funktionierende Basis. |
| Mehrere Benutzer pro Anbieter, Rollen | ANB-13 | > 20 % der Anbieter fragen danach | Im Pilot genügt ein Konto pro Anbieter + Ansprechpersonen ohne Login. |
| Import iCal/CSV | ANB-14 | Institutionen mit > 10 Aktivitäten | Im Pilot überträgt das Team die Daten. |
| Gewerbliche Anbieter (mit Regeln) | §6.5 | Bestand an nicht-gewerblichen Angeboten stabil | Erst Vertrauen aufbauen, dann öffnen. |
| Telefonischer Zugang (Hotline für Anmeldung und Fragen) | — | Bedarf außerhalb der digital affinen Kernzielgruppe belegt | Organisatorisch teuer; im Pilot übernimmt das das Team-Telefon. |
| Selbstständiger Wechsel der verantwortlichen Person | UF-A4 | — | Selten; manuell lösbar. |

## P2: Langfristige Erweiterungen

| Funktion | Bedingung |
|---|---|
| Buchung und Zahlung über SENCON (Transaktionsgebühr) | Gewerbliche bzw. kostenpflichtige Angebote machen einen relevanten Anteil aus; Erlösmodell, siehe [BUSINESS_MODEL](BUSINESS_MODEL.md) |
| Schnittstellen zu Vereinssoftware und VHS-Systemen | ≥ 3 Städte; Partnerschaften mit Softwareanbietern |
| Teilhabe-Auswertungen für Kommunen (aggregiert, anonymisiert) | Bezahlter Partner fordert sie; Datenschutzkonzept mit Mindestgruppengrößen |
| Engagement-Vermittlung („Können teilen“, Ehrenamt) | Stabiler Aktivitätskern |
| Mitfahrgelegenheiten zu Aktivitäten (ländlicher Raum) | Pilot im ländlichen Raum |
| Mehrsprachigkeit | Bedarf in der Pilotstadt |
| Gastgeber-Programm in größerem Umfang (Schulung, Material) | Gastgeber im Pilot erfolgreich und sicher |

## Nie

| Funktion | Grund |
|---|---|
| Allgemeiner Feed, Follower, Likes, Profilbesucher | Maximiert die Zeit in der App statt der Teilnahmen; leer beim Start; Moderationslast |
| Freie Nachrichten zwischen Unbekannten | Haupteinfallstor für Betrug und Belästigung |
| Öffentliche Sternebewertungen von Gruppen oder Personen | Beschädigt ehrenamtliche Gruppen, lädt zu Manipulation ein |
| Streaks, Abzeichen, Punkte, Ranglisten | Künstliches Engagement; passt nicht zum Leitprinzip „Würde“ |
| Bezahltes Ranking, Werbung | Zerstört Neutralität und Vertrauen |
| Dating- oder Partnerfunktionen | Anderer Markt, anderes Risiko, verändert die Wahrnehmung aller Treffen |
| Mitglieder-, Beitrags- und Vereinsverwaltung | Kostenlos bei Wettbewerbern vorhanden [F] ([Klubraum](https://klubraum.com/pricing/), [Spond](https://help.spond.com/en/articles/25998-spond-is-free-to-download-and-use)) |
| Marktplatz, Nachbarschaftshilfe-Börse | nebenan.de-Terrain, verwässert den Fokus |
