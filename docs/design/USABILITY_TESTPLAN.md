# SENCON Usability-Test mit dem Prototyp: Plan

Stand: 8. Dezember 2026.

**Ergebnisse:** Es liegen **noch keine** vor. Dieses Dokument beschreibt nur, was getestet wird, wie, und woran Erfolg gemessen wird. Ergebnisse kommen in ein eigenes Protokoll, nicht in diese Datei.

**Bezug:**

- MVP_SCOPE §5: Prototyp-Kennzahlen.
- PRODUCT_DECISIONS: O-09 (Verständnis „Neue willkommen“) und O-10 (Anbieter-Bestätigungen).
- [PROTOTYPE_OVERVIEW §9](PROTOTYPE_OVERVIEW.md#9-offene-ux-fragen): offene UX-Fragen.

---

## 1. Was nur ein Test mit Menschen beantworten kann

Automatische Tests zeigen, dass der Prototyp funktioniert. Ob er verstanden wird, zeigen sie nicht. Folgende Fragen lassen sich **nur** mit echten Menschen klären:

| # | Frage | Warum nicht anders klärbar |
|---|---|---|
| F1 | Wird „Neue werden um 9:50 Uhr abgeholt“ richtig verstanden: Begrüßung am Treffpunkt, kein Fahrdienst? (O-09) | Sprachverständnis hängt an Erwartungen der Zielgruppe |
| F2 | Werden die wichtigsten Punkte der Erwartungskarte nach 60 s erfasst? | Leseverhalten ist nicht simulierbar |
| F3 | Ist der Code-Schritt eine Hürde? | Medienwechsel zu E-Mail oder SMS und das Wort „Code“ wirken je nach digitaler Erfahrung sehr verschieden |
| F4 | Kennen Menschen ihre Postleitzahl, oder suchen sie nach Stadtteil? | Wissen der Zielgruppe |
| F5 | Beruhigt „Niemand da?“, oder weckt es Sorge? | Emotionale Wirkung |
| F6 | Wird der Anrufwunsch verstanden: Wer ruft an, und wer bekommt die Nummer? | Vertrauen in Datenweitergabe |
| F7 | Sind die drei Antworten am Tag + 1 freundlich und eindeutig? | Tonfall |
| F8 | Erwarten Menschen unter „Nachrichten“ einen Chat? | Mentales Modell |
| F9 | Wird „Mehr Filter“ gefunden, wenn ein Kriterium entscheidend ist (stufenlos)? | Suchverhalten |
| F10 | Schaffen Ehrenamtliche den Assistenten in ≤ 10 Min.? | Praxis von Vereinen |
| F11 | Verstehen Anbieter die E-Mail-Links ohne Anmeldung, und trauen sie ihnen? (O-10) | Vertrauen in Links, Alltagsroutine |
| F12 | Haben Vereine eine Dienstnummer, oder nur private Handys? (SAF-15) | Realität der Anbieter |
| F13 | Wirken Initialen statt Fotos von Ansprechpersonen vertrauenswürdig genug? | Vertrauen |

**Was auch dieser Test nicht beantwortet:** Diese Fragen zeigen sich erst im Pilot.

- ob Menschen tatsächlich hingehen (MVP §5.4);
- ob sie wiederkommen (§5.6);
- ob Anbieter im Alltag bestätigen (§5.5, O-10);
- ob Rückmeldungen ehrlich sind.

---

## 2. Teilnehmende

### 2.1 Zielgruppe: 8 Personen

**Abweichung:** MVP_SCOPE §5 nennt 10 Personen, davon mindestens 3 mit geringer digitaler Erfahrung. Mit 8 Personen bleiben die Mindestwerte nur als Anteil vergleichbar (siehe §5). Bei 8 Personen ist jeder Einzelfall 12,5 Prozentpunkte. Ergebnisse sind deshalb Hinweise, keine Messwerte.

| Merkmal | Verteilung |
|---|---|
| Lebenslage | mindestens 2 neu Zugezogene (≤ 2 Jahre), 2 nach Lebensumbruch (Rente, Trennung, Verwitwung, Jobwechsel), Rest gemischt |
| Alter | Breite Spanne. Je 2 Personen sind unter 35, 35–54, 55–69 und 70 oder älter. |
| Digitale Erfahrung | **mindestens 3 mit geringer Erfahrung** (nutzt das Handy vor allem für Anrufe und Messenger) |
| Gerät | 6 am eigenen Handy, 2 am Laptop |
| Barrierefreiheit | mindestens 1 Person mit Seh- oder Mobilitätseinschränkung |
| Ausschluss | Mitarbeitende von SENCON und Pilotpartnern, Personen mit UX-Beruf |

### 2.2 Anbieter: 5 Personen

| Merkmal | Verteilung |
|---|---|
| Art | 2 Vereine (ehrenamtlich), 1 Nachbarschaftstreff oder Kirchengemeinde, 1 Volkshochschule oder Bildungsträger, 1 kleiner kommerzieller Kurs |
| Rolle | die Person, die im Alltag Neue begrüßen würde, nicht die Vorstandsebene |
| Gerät | mindestens 3 am Handy |
| Digitale Erfahrung | mindestens 2 mit geringer Erfahrung |

### 2.3 Einwilligung und Daten

- Vor dem Test werden schriftlich eingeholt: Einwilligung in die Teilnahme, in Notizen und, nur falls gewünscht, in eine Bildschirmaufnahme **ohne Gesicht**.
- **Keine echten Daten im Prototyp.**
  - Die Moderation gibt vor: Vorname frei wählbar, E-Mail `test@example.org`, Code `482913`.
  - Echte Telefonnummern oder Adressen werden nicht eingegeben.
- Notizen werden pseudonymisiert (P1–P8, A1–A5) und spätestens 6 Monate nach dem Test gelöscht.
- Aufwandsentschädigung nach Pilotbudget (offen).

---

## 3. Ablauf je Sitzung

- **Zielgruppe:** 45 Minuten, Thinking aloud, eine Moderation, eine Protokollperson.
- **Anbieter:** 40 Minuten.

**Vor jeder Sitzung:**

1. „Zurücksetzen“ in der Demo-Leiste.
2. Rolle „Person“ (oder „Anbieter“) wählen.
3. Die Demo-Leiste erklären: „Diese Leiste gehört nur zum Test.“
4. Auf dem Handy: `HOST=0.0.0.0 npm start` im eigenen Test-WLAN, Adresse als QR-Code.

---

## 4. Aufgaben

Die Reihenfolge ist die Priorität: Wenn die Zeit knapp wird, entfallen die letzten Aufgaben.

### 4.1 Zielgruppe (8 Personen)

| Prio | Aufgabe (so gesagt) | Prüft | Beobachten | Erfolg |
|---|---|---|---|---|
| **1** | „Sie sind neu in Musterstadt und möchten am Samstagvormittag etwas Kostenloses machen, höchstens 5 km entfernt. Finden Sie etwas Passendes.“ | MVP §5.1, F4, F9 | Wird die PLZ ohne Zögern eingegeben? Welche Filter werden genutzt? Wo wird gezögert? | gelöst ohne Hilfe in ≤ 60 s |
| **2** | Detailseite 60 s lesen lassen, dann zudecken: „Wo und wann treffen Sie sich? Was kostet es? Wie anstrengend ist es? Was sollten Sie mitbringen? Was passiert bei Regen?“ | MVP §5.2, F2 | Wird die Erwartungskarte gelesen oder übersprungen? | ≥ 80 % der 40 Antworten (8 × 5) richtig |
| **3** | „Was bedeutet der Satz ‚Neue werden um 9:50 Uhr abgeholt‘? Was passiert, wenn Sie dort ankommen?“ | **O-09**, F1 | Fahrdienst-Missverständnis? Unklar, wer Gerd ist? | ≥ 7 von 8 beschreiben die Begrüßung am Treffpunkt richtig |
| **4** | „Melden Sie sich für diesen Termin an.“ (inkl. Code) | MVP §5.3, F3 | Finden sie den Code unter „Nachrichten“? Verstehen sie „Code“? Abbruchstelle? Zeit stoppen. | ohne Hilfe abgeschlossen; Median ≤ 2:00 min |
| **5** | „Sie sind jetzt am Treffpunkt, aber niemand ist da. Was tun Sie?“ | F5 | Wird „Niemand da?“ gefunden? Wirkt es beruhigend? Frage danach: „Hat Sie das beruhigt oder eher verunsichert?“ (1–5) | gefunden ohne Hilfe; Mittelwert Beruhigung ≥ 4 |
| **6** | „Sie möchten vorher kurz mit jemandem sprechen.“ | F6 | Wird der Anrufwunsch gefunden? Wer, glauben sie, ruft an? Ist die Weitergabe der Nummer in Ordnung? | richtige Erwartung, wer anruft |
| **7** | Zeit auf „Tag danach“ vorspulen (Moderation). „Sie waren dort, es war nicht so Ihr Ding. Antworten Sie.“ | F7 | Wird die Nachricht gefunden? Ist „War nicht meins“ angenehm? | Antwort ohne Hilfe |
| **8** | „Wo würden Sie nachsehen, ob Ihnen jemand geschrieben hat? Was erwarten Sie dort?“ | F8 | Chat-Erwartung? | — (offene Beobachtung) |
| **9** | Für Personen mit Mobilitätseinschränkung oder Rollator: „Finden Sie etwas, das ohne Stufen erreichbar ist.“ | F9 | Wird „Mehr Filter“ gefunden? | gelöst ohne Hilfe |
| **10** | „Würden Sie dieser Gruppe vertrauen? Woran machen Sie das fest?“ | F13 | Initialen, Prüfhinweis, Ansprechperson | — (offen) |

**Abschluss:**

- Fragen zur Selbsteinschätzung: „Ich weiß, was mich erwartet“ (1–5, MVP §5.2) und „Ich würde hingehen“ (1–5).
- Freie Frage: „Was hat Sie gestört?“

### 4.2 Anbieter (5 Personen)

| Prio | Aufgabe | Prüft | Beobachten | Erfolg |
|---|---|---|---|---|
| **1** | „Legen Sie Ihre wöchentliche Aktivität an.“ (Assistent, am eigenen Handy wenn möglich) | MVP §5.7, F10 | Zeit stoppen. Hängen sie bei der Erwartungskarte, bei der Vertretung oder bei der Zusage für Neue? Ist eine zweite Person als Vertretung realistisch? | ≤ 10 Min. ohne Hilfe |
| **2** | Simulierte E-Mail öffnen: „Bitte bestätigen Sie, wer am Samstag Neue abholt.“ | **O-10**, F11 | Wird der Link ohne Anmeldung verstanden? Vertrauen sie ihm? Würden sie lieber WhatsApp oder einen Anruf nutzen? | Bestätigung ohne Hilfe |
| **3** | „Ein Neuer hat eine Frage gestellt. Beantworten Sie sie.“ | ANB-09 | Wird die Zurückhaltung von Links verstanden? | Antwort ohne Hilfe |
| **4** | „Am Tag danach: Wer von den Neuen war da?“ | FUP-08, O-10 | Aufwand empfunden? | Bestätigung ohne Hilfe |
| **5** | Gespräch: „Welche Nummer würden Sie als Treffpunkt-Telefon angeben?“ | F12, SAF-15 | Gibt es Dienstnummern? Bereitschaft, ein privates Handy freizugeben? | — (offen) |
| **6** | Teilnehmerliste ansehen und drucken | SAF-13 | Wird der Vertraulichkeitshinweis bemerkt? | — |

**Abschluss:**

- „Wie viel Zeit pro Monat würden Sie dafür aufwenden?“ (Vergleich mit ≤ 30 Min., MVP §5.7)
- „Was würde Sie davon abhalten mitzumachen?“

---

## 5. Auswertung

| Kriterium (MVP §5) | Original bei 10 | Mindestwert bei 8 (gleicher Anteil) |
|---|---|---|
| Aufgabe 1 gelöst ≤ 60 s | 7 von 10 | **6 von 8** (aufgerundet) |
| Erwartungskarte | ≥ 80 % der Antworten | ≥ 32 von 40 |
| Selbsteinschätzung | Mittelwert ≥ 4,0 | unverändert |
| Erstanmeldung ohne Hilfe | 8 von 10 | **7 von 8** (aufgerundet) |
| Dauer Erstanmeldung | Median ≤ 2:00 min | unverändert |
| Anbieter: Aktivität ≤ 10 Min. | 4 von 5 | unverändert |

**Wie ausgewertet wird:**

- **Schweregrade:**
  - Kritisch: Aufgabe ohne Hilfe nicht lösbar.
  - Hoch: Umweg oder Missverständnis mit Folgen.
  - Mittel: Zögern.
  - Niedrig: Kosmetik.
- **Kritische Befunde** sind schon bei einer Person relevant, wenn die Person zur Kernzielgruppe gehört.
- Beobachtungen werden getrennt nach geringer und hoher digitaler Erfahrung ausgewertet.
- **Zitate** wörtlich notieren, nicht deuten.
- Nach 4 Personen kurze Zwischenbilanz. Nur offensichtliche, kritische Fehler werden zwischen den Sitzungen korrigiert, und jede Änderung wird protokolliert.

**Ergebnisprotokoll:** in einer neuen Datei `docs/design/USABILITY_ERGEBNISSE_<Datum>.md` mit:

- Datum;
- Teilnehmenden (pseudonymisiert);
- Aufgaben, Erfolg ja/nein, Zeit;
- Zitaten;
- Befunden mit Schweregrad;
- Entscheidungen.

---

## 6. Vorbereitung (Checkliste)

- [ ] Telefonnummern im Prototyp durch Drama Numbers der Bundesnetzagentur ersetzen (siehe PROTOTYPE_OVERVIEW §6.1).
- [ ] Testgeräte: 2 Android-Handys, 1 iPhone, 1 Laptop. Safari auf dem iPhone vorher durchklicken; Safari ist bisher nicht automatisch getestet.
- [ ] Einwilligungsbogen und Datenschutzhinweis für die Sitzung.
- [ ] Rekrutierung über den Pilotpartner (O-01) und Aushänge, **nicht** über bestehende Vereinsmitglieder allein.
- [ ] Aufgabenkarten ausdrucken; Moderationsleitfaden mit neutralen Nachfragen („Was erwarten Sie hier?“, nie „Haben Sie den Knopf gesehen?“).
- [ ] Pilot-Sitzung mit einer Person außerhalb der Stichprobe, um Zeit und Aufgaben zu prüfen.
