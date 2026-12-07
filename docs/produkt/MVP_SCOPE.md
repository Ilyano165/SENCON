# SENCON: MVP-Umfang und Pilot

**Stand:** 7. Dezember 2026
Kennzeichnung: **[F]** Fakt · **[A]** Annahme · **[H]** Hypothese · **[E]** Entscheidung

---

## 1. Was das MVP beweisen muss

| # | Hypothese | Messung | Ziel im Pilot |
|---|---|---|---|
| H1 | Menschen in der Lebensphase rund um den Ruhestand melden sich über SENCON zu Aktivitäten an, die sie vorher nicht kannten. | Anmeldungen von Personen, die noch nie bei diesem Anbieter waren | siehe §5 |
| H2 | Die Erstbesuch-Funktionen (Erwartungskarte, Treffpunkt, Begleitung) führen dazu, dass Menschen tatsächlich erscheinen. | Anteil „war da“ an allen Antworten zur Nachbereitung | ≥ 70 % |
| H3 | Ein relevanter Teil kommt wieder. | Erstbesucher mit zweiter Teilnahme innerhalb von 30 Tagen | ≥ 35 % |
| H4 | Anbieter machen mit und halten ihre Daten aktuell. | Aktive Anbieter, Aktualitätsquote | ≥ 40 Anbieter; ≥ 85 % aktuell |
| H5 | Eine Institution zahlt für den Betrieb. | Unterschriebene Absichtserklärung oder Vertrag | ≥ 1 |

Alle Zielwerte sind **gesetzte Annahmen [A]**, keine Branchenwerte. Sie werden mit dem Pilotpartner vereinbart, bevor der Pilot startet.

## 2. Pilot-Setup [E]

| Punkt | Entscheidung | Begründung |
|---|---|---|
| Ort | **Eine** Stadt mit 80.000–300.000 Einwohnern, mit kooperationswilliger Kommune oder einem großen Wohnungsunternehmen, Pendeldistanz zum Team | Dichte vor Reichweite; Großstädte sind teuer, Dörfer zu dünn [A]. |
| Dauer | 12 Wochen Live-Betrieb nach einer Vorbereitung von 8–10 Wochen | Genug Zyklen wöchentlicher Aktivitäten für die Wiederkehr-Messung (30 Tage) |
| Angebot zum Start | ≥ 40 Anbieter, ≥ 80 laufende Aktivitäten, davon ≥ 50 % „Neue willkommen“ | Weniger ergibt leere Ergebnisse bei 5 km Radius [A]. |
| Team | 1 Person Community-Management in Vollzeit vor Ort (+ studentische Hilfe zur Akquise in der Vorbereitung), Produkt und Entwicklung zentral | Siehe Kosten in [BUSINESS_MODEL §5](BUSINESS_MODEL.md#5-kosten) |
| Nutzergewinnung | Über die Anbieter (sie teilen ihren SENCON-Link), Seniorenbüro und VHS, Lokalpresse, Aushänge mit QR-Code, monatliches Offline-Kennenlerntreffen, Angehörige | Vertraute Kanäle vor bezahlter Werbung |

### Zeitplan

| Woche | Produkt und Technik | Betrieb in der Pilotstadt |
|---|---|---|
| 0–2 | Klickbarer Prototyp der Kernabläufe (UF-03 bis UF-09, UF-A2); 8 Usability-Tests mit der Zielgruppe, 5 mit Anbietern | Pilotpartner gewinnen; 25 Interviews ([Validierungsplan im Strategiebericht](../strategie/SENCON_Strategiebericht.md#anhang-a-offene-hypothesen-validierungs-backlog)) |
| 2–10 | Bau des P0 (siehe §4) | Anbieterakquise: 40+ Anbieter, Daten erfassen (zuerst in einer Tabelle, Übernahme beim Start) |
| 8–10 | Barrierefreiheitstest, Sicherheitsprüfung, geschlossene Beta mit 30 Personen aus dem Umfeld der Anbieter | Gastgeber und Ansprechpersonen schulen (1 Stunde, vor Ort) |
| 10 | **Start** | Pressetermin, Aushänge, Auftakt-Treffen |
| 10–22 | Wöchentliche Auswertung, Fehlerbehebung, keine großen neuen Funktionen | Betrieb nach dem Wochenplan (UF-T) |
| 16 | Zwischenauswertung: Rankinggewichte, Zeitpunkt der Wochenübersicht, Anteil der Begleitwünsche | |
| 22 | **Entscheidung** (§6) | |

**Bewusst parallel statt nacheinander [E]:** Der Strategiebericht empfahl, zuerst konzierge-basiert zu validieren. Wir ziehen das zusammen: Anbieterakquise und Interviews laufen **parallel** zum Bau, weil beides ohnehin Voraussetzung für den Start ist. Die Interviews in Woche 0–2 können den P0-Umfang noch ändern. Danach wird der Umfang eingefroren.

## 3. Manuell / automatisiert / später

| Bereich | Manuell im Pilot ✋ | Automatisiert im P0 ⚙ | Später |
|---|---|---|---|
| Anbieterakquise | Persönliche Ansprache, Besuche | — | Stadt-Playbook, Partnerverbände (Jahr 2) |
| Verifizierung von Anbietern | Prüfung von Nachweisen, Telefonat | Status, Kennzeichen, Freischaltung | Teilautomatische Registerabfrage (P2) |
| Erfassung der Aktivitäten | Das Team trägt für Institutionen und auf Wunsch ein | Formular, Freigabe-Mail, Vorschau | Import iCal/CSV (P1), Schnittstellen (P2) |
| Prüfung der Aktivitäten | Vorabprüfung der ersten 3, Stichproben 20 % | Prüfwarteschlange, Pflichtfeldprüfung | Regelbasierte Vorprüfung (P1) |
| Aktualität | Nachtelefonieren bei Fristablauf | 6-Wochen-Prüfung, Erinnerung, automatisches Verbergen | — |
| Entdecken und Empfehlungen | — | vollständig (regelbasiert) | Erklärungen, Einstiegsplan (P1) |
| Anmeldung, Warteliste, Erinnerungen | — | vollständig | — |
| Neuen-Treffpunkt (Weg A) | Begrüßung durch den Anbieter vor Ort | Information, Teilnehmerliste | — |
| Begleitung mit anderen Neuen (Weg B) | **Vermittlung per Telefon/E-Mail** | Erfassung, Fristen, Status, Benachrichtigung | Automatischer Vorschlag + Doppelte Bestätigung (P1) |
| Vorab-Anruf (Weg C) | Anruf durch Anbieter oder Team | Erfassung, Zuordnung | Buchung von Rückruf-Zeitfenstern (P1) |
| Fragen vorab | Eskalation nach 48 h | Weiterleitung, Antwortlink ohne Login | — |
| Nachbereitung, Doppeltes Ja | — | vollständig | — |
| Moderation, Meldungen | Bearbeitung durch das Team | Meldeformular, Warteschlange, Sperrfunktion | Musterbasierte Vorfilter (P1) |
| Datenlöschung | — | Selbstlöschung, Fristen | — |
| Kennzahlen | Wöchentliche Auswertung | Ereigniserfassung, einfache Übersicht | Anbieter- und Kommunenberichte (P1/P2) |
| Support | Telefon- und E-Mail-Sprechzeiten des Teams | Hilfeseite (FAQ) | — |

## 4. Umfang P0 (eingefroren ab Woche 2)

Vollständige Liste mit Begründungen: [FEATURE_PRIORITIES §P0](FEATURE_PRIORITIES.md#p0-pilotbetrieb).

**Für Personen:** Entdecken (Startseite, Filter, Suche) · Aktivitätsseite mit Erwartungskarte · Konto per Code · Anmeldung, Warteliste, Abmeldung · Neue willkommen (Treffpunkt, Ansprechperson, Frage stellen, Begleitwunsch A/B/C) · Sichtbarkeit pro Termin · Erinnerungen · Nachbereitung · Doppeltes Ja · Empfehlungen (regelbasiert) · Wochenübersicht · Meine Termine, Merken · Einstellungen (Sichtbarkeit, Benachrichtigungen, Konto löschen, Daten herunterladen) · Melden und Blockieren.

**Für Anbieter:** Registrierung · Verifizierung · Aktivität anlegen (4 Schritte) · Serien · Absagen · Teilnehmerliste (druckbar) · Fragen beantworten ohne Login · Aktualitätsprüfung · Monatsbericht.

**Für das Team:** Konsole mit Prüfung, Pflege im Auftrag, Begleitwünschen, Eskalationen, Meldungen, Aktualität, Kennzahlen, Zugriffsprotokoll.

**Nicht im P0:** alles aus P1/P2/Nie in [FEATURE_PRIORITIES](FEATURE_PRIORITIES.md).

### Technische Leitplanken (Empfehlung, keine Detailarchitektur) [A]

| Thema | Empfehlung | Grund |
|---|---|---|
| Client | Eine responsive Web-App (PWA-fähig) für Personen und Anbieter, getrennte Bereiche | Eine Codebasis, kein Store, teilbare Links |
| Backend | Relationale Datenbank mit Geodaten-Erweiterung (z. B. PostgreSQL + PostGIS), eine schlanke API | Umkreissuche, Serientermine, Transaktionen bei Wartelisten |
| Dienste | E-Mail- und SMS-Versand über EU-Anbieter mit Auftragsverarbeitungsvertrag; Job-Queue für zeitgesteuerte Nachrichten | Erinnerungen dürfen nicht verloren gehen (NFR-02). |
| Team-Konsole | Admin-Framework bzw. generierte Oberflächen, keine eigene UX-Arbeit | Interne Nutzung durch 1–3 Personen |
| Bewusst nicht | Microservices, eigene Chat-Infrastruktur, ML-Empfehlungen, native Apps | Kein Nutzen im Pilot |

**Kernobjekte des Datenmodells:** Person · Anbieter · Verifizierung · Ansprechperson · Aktivität · Serie/Terminregel · Termin · Anmeldung (inklusive Begleitwunsch, Sichtbarkeit, Status) · Frage/Antwort · Nachbereitung · Wiedersehen-Wunsch · Meldung · Sperre · Benachrichtigung · Protokolleintrag.

**Aufwandsschätzung [A]:** P0 mit 2 Personen in der Entwicklung (Full-Stack), 1 Person für Design und UX (Teilzeit), 1 Person für Produkt (Gründungsteam) in **8 Wochen** Bauzeit. Das ist ambitioniert, aber realistisch, wenn der Umfang eingefroren bleibt und die Team-Konsole schlicht bleibt. Puffer: 2 Wochen.

## 5. Erfolgskriterien

Gemessen nach 12 Wochen Live-Betrieb in der Pilotstadt:

| Kennzahl | Definition | Ziel [A] | Untergrenze („Kill“) |
|---|---|---|---|
| **Nordstern** | Personen mit ≥ 2 bestätigten Teilnahmen im letzten Pilotmonat | ≥ 120 | < 40 |
| Registrierte Personen | Konten in der Pilotstadt | ≥ 500 | < 150 |
| Bestätigte Teilnahmen gesamt | „War da“ in der Nachbereitung | ≥ 600 | < 150 |
| Erscheinensquote | „war da“ / alle Antworten | ≥ 70 % | < 50 % |
| Wiederkehr von Erstbesuchern | zweite Teilnahme (beliebige Aktivität) innerhalb von 30 Tagen | ≥ 35 % | < 20 % |
| Begrüßungsquote bei NW | „Wurde begrüßt“ = ja | ≥ 85 % | < 65 % |
| Antwortquote auf Fragen ≤ 48 h | | ≥ 90 % | < 70 % |
| Aktive Anbieter | ≥ 1 kommender Termin und Aktualität bestätigt | ≥ 40 | < 20 |
| Datenaktualität | Aktivitäten mit gültiger Bestätigung | ≥ 85 % | < 70 % |
| Sicherheitsvorfälle | schwere Vorfälle (Belästigung beim Treffen, Betrugsversuch mit Schaden) | 0 | ≥ 1 ungeklärter Vorfall → sofortige Überprüfung |
| Zahlender Partner | Absichtserklärung oder Vertrag | ≥ 1 | 0 bei ≥ 5 qualifizierten Gesprächen → Geschäftsmodell neu denken |

**Teamaufwand messen:** Stunden pro Woche für Akquise, Pflege, Begleitvermittlung, Moderation. Das ist die Grundlage der Wirtschaftlichkeit pro Stadt ([BUSINESS_MODEL §6](BUSINESS_MODEL.md#6-wirtschaftlichkeit-pro-stadt)).

## 6. Entscheidung nach dem Pilot

| Ergebnis | Konsequenz |
|---|---|
| Alle Ziele oder Nordstern + Wiederkehr + zahlender Partner erreicht | P1 beginnen, zweite Stadt vorbereiten |
| Nordstern erreicht, kein zahlender Partner | Produkt funktioniert, Geschäftsmodell nicht: 3 Monate Fokus auf Vertrieb und Prüfung alternativer Zahler, keine neue Stadt |
| Anmeldungen ja, Wiederkehr < 20 % | Erstbesuch-Erlebnis oder Angebotsqualität untersuchen (Interviews mit Abbrechern), Pilot um 8 Wochen verlängern |
| Unter mehreren Kill-Grenzen | Konzept grundsätzlich überarbeiten; kein Ausbau |
