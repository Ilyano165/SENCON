# SENCON: MVP-Umfang, Pilot und Testkriterien

**Stand:** 7. Dezember 2026 · **Version 2** (nach der zweiten Produktprüfung; ersetzt Version 1)
Kennzeichnung: **[F]** Fakt · **[A]** Annahme · **[H]** Hypothese · **[E]** Entscheidung

---

## 1. Was der Pilot beweisen muss

| # | Hypothese | Testbereich (§5) |
|---|---|---|
| H1 | Menschen finden über SENCON passende Aktivitäten, die sie vorher nicht kannten. | 5.1, 5.3 |
| H2 | Die Erwartungskarte macht die Aktivität so verständlich, dass Unsicherheit sinkt. | 5.2 |
| H3 | Neue erscheinen tatsächlich und fühlen sich willkommen. | 5.4, 5.5 |
| H4 | Ein relevanter Teil kommt wieder. | 5.6 |
| H5 | Anbieter erleben SENCON als Gewinn, nicht als Last. | 5.7 |
| H6 | Der Betreuungsaufwand pro Stadt kann auf ein wirtschaftliches Maß sinken. | 5.8 + [BUSINESS_MODEL §6](BUSINESS_MODEL.md#6-wirtschaftlichkeit-und-skalierung) |
| H7 | Mindestens ein Zahlertyp zahlt. | [BUSINESS_MODEL §7](BUSINESS_MODEL.md#7-vertrieb-im-pilot) |

## 2. Pilot-Setup [E]

| Punkt | Entscheidung |
|---|---|
| Ort | Eine Stadt mit 80.000–300.000 Einwohnern, kooperierende Kommune oder großes Wohnungsunternehmen |
| Angebot zum Start | ≥ 40 verifizierte Anbieter, ≥ 80 laufende Aktivitäten, **alle mit „Neue willkommen“-Zusage** (D-05) |
| Team | 1 Vollzeitstelle Community-Management vor Ort; Rufbereitschaft am Wochenende geteilt mit dem Gründungsteam; zentral 2 Entwickler, 0,5 Design, Produkt |
| Nutzergewinnung | Anbieter teilen ihren Link, Partnerinstitutionen (Seniorenbüro, VHS, Wohnungsunternehmen), Lokalpresse, Aushänge mit QR-Code, monatliches Offline-Treffen |
| Messung | Alle Kennzahlen aus §5 ab Tag 1; Teamzeit wird pro Aufgabentyp erfasst (OPS-09) |

### Zeitplan

| Woche | Produkt | Betrieb und Vertrieb |
|---|---|---|
| 0–3 | **UX-Prototyp** (klickbar) der Abläufe UF-01 bis UF-09 und UF-A2; Usability-Tests (§5, Prototyp-Kriterien) mit 10 Personen der Zielgruppe und 5 Anbietern | Pilotpartner gewinnen; 20–25 Interviews |
| 3 | **Umfang eingefroren** (Änderungen nur noch aus den Testergebnissen) | |
| 3–11 | Bau P0 (8 Wochen) | Anbieterakquise, Datenerfassung in einer Tabelle, Briefings |
| 11–12 | Puffer, Barrierefreiheits- und Sicherheitsprüfung, geschlossene Beta (30 Personen) | Rechtsprüfung abgeschlossen (siehe [SAFETY_AND_TRUST §11](SAFETY_AND_TRUST.md#11-rechtliche-punkte-stand-der-recherche-keine-rechtsprüfung)) |
| 13 | **Start** | Presse, Aushänge, Auftakt-Treffen |
| 13–25 | Wöchentliche Auswertung, nur Fehlerbehebung | Betrieb nach UF-T |
| 19 | Zwischenauswertung (Ranking, Zeitpunkt der Wochenübersicht, Teamzeit) | |
| 25 | **Entscheidung** (§6) | |

**Startvoraussetzungen (Gate, alle erfüllt) [E]:** Rechtsprüfung der Punkte in SAFETY §10/§11 · Sicherheitsreview ohne offene hohe oder kritische Befunde · Barrierefreiheitstest bestanden · ≥ 40 Anbieter und ≥ 80 Aktivitäten freigegeben · alle Ansprechpersonen gebrieft · Rufbereitschaft geplant.

## 3. Manuell / automatisiert / später

| Bereich | Manuell im Pilot ✋ | Automatisiert im P0 ⚙ | Später |
|---|---|---|---|
| Anbieterakquise | Ansprache, Besuche | — | Stadt-Playbook (Jahr 2) |
| Verifizierung von Anbietern und Ansprechpersonen | Nachweise, Rückruf, Briefing | Status, Bestätigungslinks | — |
| Erfassung von Aktivitäten | Team trägt für Institutionen ein | Formular, Freigabe-Mail | Import (P1) |
| Prüfung | Vorab 8 Wochen, Ortsänderungen, Stichproben | Warteschlange, Pflichtfeldprüfung | Regelbasierte Vorprüfung (P1) |
| Aktualität | Nachtelefonieren | 6-Wochen-Prüfung, automatisches Verbergen | — |
| Entdecken, Anmelden, Erinnern | — | vollständig | — |
| Erster Besuch | Abholung durch den Anbieter | Info „Ihr erster Besuch“, Abholbestätigung, „Niemand da?“ | — |
| Abholbestätigung fehlt | Anruf durch das Team um 15 Uhr | Erkennung, Hinweis an Neue um 17 Uhr | — |
| Vorab-Anruf | Anruf durch Anbieter oder Team | Erfassung, Fristen, Status | — |
| Fragen | Eskalation > 48 h | Weiterleitung, Antwortlink, Musterprüfung | — |
| Nachbereitung und Wiederkehr | — | Tag + 1, Tag + 21, Anbieterbestätigung | — |
| „Nicht abgeholt“ | Folgeanruf ≤ 1 Werktag | Erkennung, Tagesliste | — |
| Telefonische Anmeldung | vollständig manuell | Konto-Anlage in der Konsole | — |
| Moderation | Bearbeitung, Rufbereitschaft | Meldeformular, Warteschlange, Sperrfunktion | — |
| Berichte an Partner | Quartalsbericht aus Kennzahlen | Kennzahlenübersicht | Automatischer Bericht (P1) |

## 4. Endgültiger P0-Umfang

Vollständige Einordnung mit Begründungen: [FEATURE_PRIORITIES](FEATURE_PRIORITIES.md).

**Personen (Web-App, ohne Installation)**
1. Entdecken: Startseite, 3 Hauptfilter + „Mehr Filter“, Textsuche, Liste
2. Aktivitätsseite mit Erwartungskarte und Block „Für Neue“
3. Konto per Einmalcode (E-Mail oder SMS), Minimalprofil
4. Anmeldung (ein Termin), „ausgebucht → benachrichtigen“, Abmeldung
5. Erster Besuch: „Ihr erster Besuch“, Frage stellen, Vorab-Anruf, „Niemand da?“
6. Erinnerung und Änderungen (E-Mail/SMS)
7. Nachbereitung Tag + 1 und Tag + 21, „Wieder dabei“, „Etwas ist vorgefallen“
8. Empfehlungen (regelbasiert), Wochenübersicht (Opt-in)
9. Meine Termine, Merken, Vorlieben, „Was andere über Sie sehen“, Daten exportieren, Konto löschen
10. „So funktioniert SENCON“, Team-Telefon

**Anbieter**
11. Registrierung, Verifizierung, Ansprechpersonen mit Vertretung
12. Aktivität anlegen (4 Schritte), Serien, Absagen, Ortsänderung mit Prüfung
13. Teilnehmerliste (druckbar), Fragen per Link beantworten
14. Abholbestätigung, Erscheinensbestätigung, Aktualitätsprüfung (je 1 Klick)
15. Einfache Übersicht pro Aktivität

**Team**
16. Konsole: Prüfung, Pflege im Auftrag, Tagesliste, Meldungen und Sperren, Aktualität, Kennzahlen, Zeiterfassung, telefonische Anmeldung, Zugriffsprotokoll

**Nicht im P0:** Sichtbarkeit von Teilnehmenden, Doppeltes Ja, Chat, Vermittlung zwischen Neuen, Lotsen, Gastgeber, gewerbliche Anbieter, Web-Push, native Apps, Karte, Serienanmeldung, Importe, Zahlungen.

### Technische Leitplanken [A]

| Thema | Empfehlung |
|---|---|
| Client | Eine responsive Web-App für Personen und Anbieter |
| Backend | Relationale Datenbank mit Geodaten (z. B. PostgreSQL + PostGIS), schlanke API |
| Nachrichten | E-Mail- und SMS-Dienst mit EU-Verarbeitung; Job-Queue mit Wiederholung und Monitoring |
| Aktionslinks | Signierte Einmal-Tokens (SAF-08) |
| Team-Konsole | Admin-Framework, keine eigene UX-Arbeit |
| Bewusst nicht | Microservices, Chat-Infrastruktur, ML, native Apps |

**Kernobjekte:** Person · Anbieter · Verantwortliche Person · Ansprechperson · Verifizierung · Aktivität · Terminregel · Termin · Anmeldung · Frage/Antwort · Abholbestätigung · Erscheinensbestätigung · Nachbereitung · Meldung · Sperre · Benachrichtigung · Zeiteintrag · Protokolleintrag.

**Aufwand [A]:** 8 Wochen Bau mit 2 Full-Stack-Entwicklern, 0,5 Design, 1 Produkt; 1 Woche Puffer. Die Streichungen dieser Version (Sichtbarkeit, Doppeltes Ja, Vermittlung, Serienanmeldung, Warteliste mit Fristen, Web-Push) machen den Zeitplan realistischer als in Version 1.

## 5. Testkriterien

**Zwei Messphasen:** **Prototyp** = moderierte Usability-Tests in Woche 0–3 (10 Personen der Zielgruppe mit gemischten digitalen Fähigkeiten, davon mindestens 3 mit geringer Erfahrung; 5 Anbieter). **Pilot** = Live-Betrieb in Woche 13–25.
**Mindestwert** = darunter wird der Bereich vor einem Ausbau überarbeitet. **Ambitioniert** = Zielwert für einen überzeugenden Pilot.
Alle Werte sind gesetzte Annahmen **[A]**, keine Branchenwerte. Mit dem Pilotpartner werden sie vor dem Start vereinbart.

### 5.1 Nutzer finden eine passende Aktivität

| Kennzahl | Phase | Mindest | Ambitioniert |
|---|---|---|---|
| Aufgabe „Etwas Kostenloses am Samstagvormittag, höchstens 5 km“ ohne Hilfe gelöst, ≤ 60 s | Prototyp | 7 von 10 | 9 von 10 |
| Anteil der Startseitenbesuche, die eine Aktivitätsseite öffnen | Pilot | ≥ 40 % | ≥ 60 % |
| Suchen bzw. Filterkombinationen ohne Ergebnis | Pilot | ≤ 15 % | ≤ 5 % |

### 5.2 Nutzer verstehen die Erwartungskarte

| Kennzahl | Phase | Mindest | Ambitioniert |
|---|---|---|---|
| 5 Verständnisfragen nach 60 s Lesen (Treffpunkt + Uhrzeit, Kosten, Anstrengung, Mitbringen, Wetter) richtig beantwortet | Prototyp | ≥ 80 % der Antworten | ≥ 95 % |
| Selbsteinschätzung „Ich weiß, was mich erwartet“ (1–5) | Prototyp | Mittelwert ≥ 4,0 | ≥ 4,5 |
| Anteil der „Frage stellen“-Fragen, die schon in der Erwartungskarte beantwortet waren (Einordnung durch das Team) | Pilot | ≤ 50 % | ≤ 25 % |
| „War nicht meins“ mit Grund „anders als beschrieben“, bezogen auf alle „war da“ | Pilot | ≤ 10 % | ≤ 5 % |

### 5.3 Nutzer melden sich erfolgreich an

| Kennzahl | Phase | Mindest | Ambitioniert |
|---|---|---|---|
| Erstanmeldung inklusive Konto ohne Hilfe abgeschlossen | Prototyp | 8 von 10 | 10 von 10 |
| Dauer der Erstanmeldung (Median) | Prototyp | ≤ 2:00 min | ≤ 1:30 min |
| Code angefordert → Konto angelegt | Pilot | ≥ 80 % | ≥ 90 % |
| Supportanfragen zur Anmeldung, bezogen auf neue Konten | Pilot | ≤ 5 % | ≤ 2 % |
| Konten in der Pilotstadt nach 12 Wochen | Pilot | ≥ 250 | ≥ 600 |

### 5.4 Neue Teilnehmer erscheinen tatsächlich

| Kennzahl | Phase | Mindest | Ambitioniert |
|---|---|---|---|
| **Erscheinensquote Erstbesuch**: bestätigt erschienen (Person oder Anbieter) ÷ Erstbesuch-Anmeldungen ohne rechtzeitige Abmeldung | Pilot | ≥ 60 % | ≥ 75 % |
| **Rücklaufquote** (Antwort der Person **oder** des Anbieters) zu Erstbesuchen. **Voraussetzung dafür, dass die übrigen Werte aussagekräftig sind.** | Pilot | ≥ 50 % | ≥ 70 % |
| Bestätigte Teilnahmen gesamt | Pilot | ≥ 300 | ≥ 800 |

### 5.5 Neue Teilnehmer fühlen sich willkommen

| Kennzahl | Phase | Mindest | Ambitioniert |
|---|---|---|---|
| „Am Treffpunkt abgeholt“ = ja | Pilot | ≥ 85 % | ≥ 95 % |
| Abholbestätigung durch den Anbieter ohne Teamanruf | Pilot | ≥ 80 % | ≥ 95 % |
| Fragen in ≤ 48 h beantwortet | Pilot | ≥ 90 % | ≥ 98 % |
| „Ich habe mich willkommen gefühlt“ (Kurzumfrage nach 12 Wochen, 1–5) | Pilot | Mittelwert ≥ 4,0 | ≥ 4,5 |

### 5.6 Nutzer nehmen erneut teil

| Kennzahl | Phase | Mindest | Ambitioniert |
|---|---|---|---|
| **Wiederkehr**: Erstbesucher mit zweiter bestätigter Teilnahme in ≤ 30 Tagen (SENCON-Anmeldung + „war da“, Anbieterbestätigung **oder** Tag-21-Antwort „ja“) | Pilot | ≥ 30 % | ≥ 45 % |
| **Nordstern**: Personen mit ≥ 2 bestätigten Teilnahmen im letzten Pilotmonat | Pilot | ≥ 60 | ≥ 150 |
| Anmeldungen aus „Wieder dabei“ bzw. der Wochenübersicht | Pilot | ≥ 20 % aller Anmeldungen | ≥ 35 % |

### 5.7 Anbieter empfinden SENCON als hilfreich

| Kennzahl | Phase | Mindest | Ambitioniert |
|---|---|---|---|
| Wöchentliche Aktivität angelegt in ≤ 10 Min. | Prototyp | 4 von 5 | 5 von 5 |
| Aktive Anbieter mit ≥ 1 erschienenem Erstbesuch | Pilot | ≥ 60 % | ≥ 80 % |
| „Wir möchten weitermachen“ (Abschlussbefragung) | Pilot | ≥ 70 % der aktiven Anbieter | ≥ 90 % |
| Eigener Aufwand für SENCON ≤ 30 Min./Monat (Selbsteinschätzung) | Pilot | ≥ 70 % stimmen zu | ≥ 90 % |
| Aktualitätsquote (gültig bestätigte Aktivitäten) | Pilot | ≥ 85 % | ≥ 95 % |
| Aktive Anbieter am Ende | Pilot | ≥ 35 | ≥ 60 |

### 5.8 Der Betreuungsaufwand bleibt vertretbar

Gemessen in Pilotwoche 5–12 (nach der Startspitze), **ohne** Akquise und Vertrieb.

| Kennzahl | Phase | Mindest | Ambitioniert |
|---|---|---|---|
| Teamzeit für den Betrieb (Prüfung, Pflege, Tagesliste, Telefon, Moderation, Aktualität) | Pilot | ≤ 30 h/Woche | ≤ 15 h/Woche |
| Teamminuten pro bestätigter Teilnahme | Pilot | ≤ 30 Min. | ≤ 10 Min. |
| Termine mit Neuen, die einen Teamanruf wegen fehlender Abholbestätigung brauchen | Pilot | ≤ 20 % | ≤ 5 % |
| Anteil der Aktivitäten, die das Team statt des Anbieters pflegt | Pilot | ≤ 50 % | ≤ 25 % |
| Sicherheitsrelevante Meldungen mit Erstreaktion ≤ 24 h | Pilot | 100 % | 100 % |
| Kritische Vorfälle ohne Abschluss | Pilot | 0 | 0 |

**Einordnung:** ≤ 15 h/Woche entspricht etwa 0,4 VZÄ. Erst dann wird das Szenario S3/S4 im Geschäftsmodell realistisch (0,3 VZÄ im Regelbetrieb nach weiteren Automatisierungen).

## 6. Entscheidung nach dem Pilot (Woche 25)

| Ergebnis | Konsequenz |
|---|---|
| Alle Mindestwerte erreicht **und** ≥ 1 zahlender Partner **und** Teamzeit ≤ 15 h/Woche | P1 beginnen, zweite Stadt vorbereiten |
| Mindestwerte erreicht, Teamzeit > 15 h/Woche | Keine neue Stadt; 3 Monate Fokus auf Automatisierung des Betriebs |
| Mindestwerte erreicht, kein zahlender Partner | Keine neue Stadt; Vertrieb und Zahlertypen neu prüfen ([BUSINESS_MODEL §7](BUSINESS_MODEL.md#7-vertrieb-im-pilot)) |
| 5.4 oder 5.5 unter dem Mindestwert | Erstbesuch-Erlebnis überarbeiten (Interviews mit Nicht-Erschienenen und Nicht-Abgeholten), Pilot um 8 Wochen verlängern |
| 5.6 unter dem Mindestwert, Rest erfüllt | Angebotsqualität und Wiederkehr-Mechanik untersuchen, P1-Kennenlern-Funktionen prüfen (FUP-04-Daten) |
| Nordstern < 40 **oder** Erscheinensquote < 50 % **oder** Wiederkehr < 20 % | Konzept grundsätzlich überarbeiten; kein Ausbau |
| Ein kritischer Sicherheitsvorfall mit Ursache im Produkt bzw. Prozess | Sofortige Prüfung; Fortsetzung nur nach Behebung |
