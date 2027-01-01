# CIRUNO Usability-Test mit dem Prototyp: Plan

Stand: 9. Dezember 2026 (überarbeitet; ersetzt die Fassung vom 8. Dezember)

**Ergebnisse:** Es liegen **noch keine** vor. Dieses Dokument beschreibt, warum, mit wem und in welchen Phasen getestet wird. Die Unterlagen für die Durchführung liegen in `docs/testing/`:

| Dokument | Inhalt |
|---|---|
| [USER_TEST_GUIDE.md](../testing/USER_TEST_GUIDE.md) | Rahmen und Sicherheit, Auswahl der Teilnehmenden, Ablauf, Aufgaben, Einwilligung, Aufgabenkarten |
| [OBSERVATION_SHEET.md](../testing/OBSERVATION_SHEET.md) | Beobachtungsbogen |
| [INTERVIEW_GUIDE.md](../testing/INTERVIEW_GUIDE.md) | Interviewfragen für beide Gruppen |
| [TEST_EVALUATION.md](../testing/TEST_EVALUATION.md) | Erfolgskriterien, Schweregrade, Auswertung, Ablage der Ergebnisse |

Bei Widersprüchen gelten die Produktdokumente in `docs/produkt/`. Dieses Dokument trifft keine neuen Produktentscheidungen; offene Punkte stehen in §7.

---

## 1. Produktgrundlage

| Punkt | Festlegung | Quelle |
|---|---|---|
| Zielgruppe (Personen) | Menschen im Übergang in den Ruhestand (Kern etwa 58–72) und neu Zugezogene (etwa 55–75). Altersangaben nur zur Ausrichtung, keine Altersabfrage. | PRODUCT_VISION §3, PRODUCT_REQUIREMENTS §2 |
| Nicht im Fokus | Allgemein Kontaktsuchende werden mitbedient, aber nicht gezielt gestaltet. Personen nur mit Festnetz unterstützt der Pilot nicht. | PRODUCT_VISION §3, D-20 |
| Anbieter im Pilot | Vereine, Institutionen (kommunale Einrichtungen, VHS, Wohlfahrtsverbände, Kirchengemeinden), Initiativen ohne Rechtsform nur mit Referenzpartner. Alle mit „Neue willkommen“-Zusage. | D-05, D-13, D-14 |
| Ausgeschlossen | Gewerbliche Anbieter (erst P1), private Gastgeber (erst P2) | D-13, PRODUCT_REQUIREMENTS §6.1 |
| Wer legt Aktivitäten selbst an | Vereine (oder das Team mit Freigabe) und Initiativen mit Referenzpartner. Institutionen und VHS: Das Team überträgt, die Einrichtung gibt frei. | PRODUCT_REQUIREMENTS §6.1 |
| Testumfang laut MVP | 10 Personen der Zielgruppe (mindestens 3 mit geringer digitaler Erfahrung) und 5 Anbieter, Woche 0–3; Umfang danach eingefroren | MVP_SCOPE §2, §5 |

**Alle Aufgaben testen P0-Funktionen.** Geprüft gegen PRODUCT_REQUIREMENTS: DIS-01 bis DIS-04, REG-01 und REG-02, NEW-01, NEW-02, NEW-05, NEW-06, FUP-01, FUP-08, ANB-03, ANB-05, ANB-08, ANB-10. Keine Aufgabe berührt P1- oder P2-Funktionen (zum Beispiel Kartenansicht, Profile mit Foto, gewerbliche Anbieter).

**Nicht getestet** werden die telefonische Anmeldung über das Team (D-20), die Prüfung neuer Anbieter durch das Team und die Freigabe durch Institutionen. Der Prototyp bildet sie nicht ab.

---

## 2. Was nur ein Test mit Menschen beantworten kann

| # | Frage | Aufgaben |
|---|---|---|
| F1 | Wird „Neue werden um 9:50 Uhr abgeholt“ richtig verstanden: Begrüßung am Treffpunkt, kein Fahrdienst? (O-09) | A1, B1 |
| F2 | Werden die wichtigsten Punkte der Erwartungskarte nach 60 s erfasst? | A3 |
| F3 | Ist der Code-Schritt eine Hürde? Nur teilweise prüfbar: Der Prototyp zeigt den Code an (PA2). | A4 |
| F4 | Kennen Menschen ihre Postleitzahl, oder suchen sie nach Stadtteil? | A2 |
| F5 | Beruhigt „Niemand da?“, oder weckt es Sorge? | A6 |
| F6 | Wird der Anrufwunsch verstanden: Wer ruft an, und wer bekommt die Nummer? | A4 (beobachten) |
| F7 | Sind die drei Antworten am Tag nach dem Termin freundlich und eindeutig? | A7 |
| F8 | Erwarten Menschen unter „Nachrichten“ einen Chat? | Interview A |
| F9 | Wird „Mehr Filter“ gefunden, wenn ein Kriterium entscheidend ist? | A2 |
| F10 | Schaffen Ehrenamtliche den Assistenten in ≤ 10 Minuten? | B3 |
| F11 | Verstehen Anbieter die E-Mail-Links ohne Anmeldung, und trauen sie ihnen? (O-10) | B7 |
| F12 | Haben Vereine eine Dienstnummer oder nur private Handys? (SAF-15) | B4, Interview B |
| F13 | Wirken Initialen statt Fotos von Ansprechpersonen vertrauenswürdig genug? | Interview A |

**Was auch dieser Test nicht beantwortet:** ob Menschen tatsächlich hingehen (MVP §5.4) und wiederkommen (§5.6), ob Anbieter im Alltag bestätigen (§5.5, O-10) und ob Rückmeldungen ehrlich sind. Das zeigt erst der Pilot.

---

## 3. Aufgaben im Überblick

Details, Startpunkte und Karten: [USER_TEST_GUIDE §8–9](../testing/USER_TEST_GUIDE.md#8-gruppe-a-aufgaben).

| Gruppe | Kernaufgaben (immer) | Ergänzend (wenn Zeit bleibt) |
|---|---|---|
| A: Zielgruppe | A1 verstehen · A2 Aktivität finden · A3 Erwartungskarte erklären · A4 anmelden · A5 Treffpunkt und Ansprechperson finden · A6 „Niemand da?“ | A7 Rückmeldung nach dem Termin |
| B: Anbieter | B1 verstehen · B2 Anbieterbereich öffnen · B3 Aktivität anlegen (mit B4 Ansprechperson und Vertretung) · B5 Anmeldung finden · B6 Abholung bestätigen | B7 Teilnahme bestätigen (für Anbieter freiwillig, FUP-08) |

**Warum diese Aufteilung:** Die Kernaufgaben decken alle Prototyp-Kennzahlen aus MVP §5 (A2, A3, A4, B3), die offenen Fragen O-09 und O-10 und den sicherheitsrelevanten Ablauf „Niemand da?“ ab. A7 und B7 sind wichtig, aber weniger riskant und hängen nicht an einer Kennzahl der Prototyp-Phase.

**Sitzungsdauer:** etwa 75 Minuten in einem Zeitfenster von 90 Minuten, höchstens 3 Sitzungen pro Tag. Zeiten werden nicht angesagt; die Orientierungszeiten sind keine Grenzen ([USER_TEST_GUIDE §5](../testing/USER_TEST_GUIDE.md#5-ablauf-einer-sitzung)).

---

## 4. Teilnehmende und Stichprobe

| | Gruppe A | Gruppe B |
|---|---|---|
| Auswahl | Übergang in den Ruhestand oder neu zugezogen; mindestens 2 von 5 mit geringer digitaler Erfahrung (MVP: mindestens 3 von 10 über beide Runden); nutzt Mobiltelefon oder E-Mail | Nicht gewerblich, nach D-13 und D-14 zugelassen; Zusammensetzung nach Entscheidung E3; mindestens 2 mit geringer digitaler Erfahrung |
| Nicht einladen | sehr alte oder pflegebedürftige Menschen, Personen aus CIRUNO oder vom Pilotpartner, UX- und IT-Berufe | gewerbliche Anbieter, private Gastgeber, Initiativen ohne Referenzpartner |
| Erfasst | nur Kürzel, Lebenslage, digitale Erfahrung | nur Kürzel, Anbieterart, digitale Erfahrung |
| Nicht erfasst | Name (nur auf der getrennten Anmeldeliste), Alter, Geschlecht, Gesundheit | Name (nur auf der Anmeldeliste), Personendaten Dritter |

**Keine statistische Repräsentativität.** Fünf Personen pro Runde reichen, um die auffälligsten Verständnis- und Bedienprobleme zu finden. Sie erlauben **keine** Aussage darüber, wie häufig ein Problem in der Zielgruppe ist, und keine Verallgemeinerung auf alle Menschen im Ruhestand, alle Zugezogenen oder alle Vereine. Ergebnisse werden deshalb als Anzahl („3 von 5“) berichtet, nie als Prozentsatz.

**Sicherheit und Datenschutz:** öffentlicher oder institutioneller Ort, erwachsene Vertrauensperson bei Einladung, Kontakt und Sitzungen, immer zwei Personen aus dem Testteam, keine Aufnahmen ohne ausdrückliche Einwilligung, keine echten Daten oder Buchungen. Einzelheiten: [USER_TEST_GUIDE §2–3](../testing/USER_TEST_GUIDE.md#2-rahmen-und-sicherheit). Die Einwilligung ist ein **Entwurf und nicht rechtlich geprüft**.

---

## 5. Testphasen

| Phase | Wer | Zweck | Ergebnis |
|---|---|---|---|
| **0. Probesitzung** | 1 Person außerhalb der Stichprobe | Ablauf, Dauer und Verständlichkeit der Aufgabenkarten prüfen | angepasster Leitfaden; zählt nicht als Ergebnis |
| **1. Runde 1: explorativ** | 5 Personen (Gruppe A), 5 Anbieter (Gruppe B) | Qualitativ herausfinden, wo Menschen den Prototyp nicht verstehen oder nicht bedienen können | Bericht mit Befundliste und Schweregraden ([TEST_EVALUATION](../testing/TEST_EVALUATION.md)) |
| **2. Überarbeitung** | Design, Produkt | Kritische und schwere Befunde beheben; Produktfragen vorlegen statt selbst entscheiden | geänderter Prototyp, Änderungsliste |
| **3. Runde 2: Überprüfung** | 5 weitere Personen (Gruppe A), andere als in Runde 1; Anbieter nach Entscheidung E2 | Prüfen, ob die überarbeiteten Abläufe jetzt funktionieren, und neue Probleme finden, die die Änderungen erzeugt haben | zweiter Bericht; Vergleich mit Runde 1 je Aufgabe |
| **4. Entscheidung** | Produkt | Umfang für den Bau einfrieren (MVP_SCOPE §2, Woche 3) | Liste der Änderungen aus den Tests |

In Runde 2 bleiben Aufgaben und Kriterien gleich, damit die Runden vergleichbar sind. Nur wenn eine Aufgabe selbst missverständlich war, wird sie angepasst und das im Bericht vermerkt.

Während einer Runde wird der Prototyp nicht geändert. Ausnahme: ein Fehler, der jede weitere Sitzung blockiert.

---

## 6. Ablage der Ergebnisse

Ergebnisberichte liegen in `docs/testing/ergebnisse/RUNDE<Nummer>_<Datum>.md`, nur mit Kürzeln und ohne erkennbare Details. Ausgefüllte Bögen, Einwilligungen, die Anmeldeliste und Aufnahmen kommen nie ins Repository. Diese Regel ersetzt den früher genannten Ablageort `docs/design/USABILITY_ERGEBNISSE_<Datum>.md`.

---

## 7. Offene Entscheidungen

Diese Punkte widersprechen sich in den Produktdokumenten oder sind dort nicht geregelt. Sie müssen vor Runde 1 entschieden werden. Die Vorschläge sind Empfehlungen, keine Entscheidungen.

| # | Frage | Konflikt | Optionen | Vorschlag |
|---|---|---|---|---|
| **E1** | Wie zählen die beiden Runden für die MVP-Kennzahlen? | MVP §5 setzt Mindestwerte für 10 Personen in einer Messphase. Wird zwischen den Runden das Design geändert, messen die Runden nicht mehr dasselbe. | (a) Runde 2 allein als Hinweis werten, MVP-Werte nicht formal prüfen · (b) beide Runden nur für **unveränderte** Aufgaben zu „x von 10“ zusammenzählen, geänderte Aufgaben nur mit Runde 2 als Hinweis · (c) Runde 2 auf 10 Personen vergrößern und allein gegen MVP §5 prüfen | **(b):** nutzt alle Daten, ohne Vorher und Nachher zu vermischen |
| **E2** | Testen in Runde 2 wieder Anbieter? | MVP nennt insgesamt 5 Anbieter. Eine Überprüfung geänderter Anbieterabläufe bräuchte weitere Anbieter. | (a) Nein, nur Runde 1 · (b) ja, 3–5 weitere, nur wenn Anbieterabläufe geändert wurden · (c) dieselben 5 noch einmal | **(b)**; (c) ist schwächer, weil die Personen den Ablauf schon kennen |
| **E3** | Welche Anbieterarten kommen in Gruppe B? | PRODUCT_VISION nennt VHS und kommunale Einrichtungen als Zielgruppe 1c. Laut PRODUCT_REQUIREMENTS §6.1 legen sie im Pilot aber **keine** Aktivitäten selbst an. Aufgabe B3 und MVP §5.7 passen nur zu Vereinen und Initiativen. | (a) Alle 5 aus Vereinen und Initiativen mit Referenzpartner · (b) 4 davon plus 1 Einrichtung, die B3 nur ergänzend macht und getrennt ausgewertet wird | **(a)**; Einrichtungen lieber in einem eigenen Gespräch zur Freigabe durch Link |
| **E4** | Passen zwei Runden in den Zeitplan? | MVP §2: Tests in Woche 0–3, danach Umfang eingefroren. Zwei Runden mit Überarbeitung dazwischen brauchen nach unserer Schätzung etwa 3 Wochen. | (a) Zeitplan halten, Runde 2 knapp vor Woche 3 · (b) Einfrieren um 1–2 Wochen verschieben | offen; hängt vom Stand der Rekrutierung ab |
| **E5** | Entschädigung | Nirgends festgelegt | Betrag oder Sachleistung; gleich für alle, auch bei Abbruch | offen |

**Weitere Abweichungen, die bekannt sind, aber den Test nicht blockieren:**

| # | Abweichung | Umgang im Test |
|---|---|---|
| E6 | Im Prototyp zeigt die Teilnehmerliste für spätere Termine (Spaziergang 19.12., Monatswanderung 20.12.) andere Neuen-Zahlen als die Übersicht. Derselbe Fehlertyp wie die beiden korrigierten Datenfehler, aber nicht Teil des Auftrags. | Die Aufgaben nutzen diese Termine nicht (PA10). Entscheidung: vor Runde 1 korrigieren oder so lassen. |
| E7 | „Frage an Gerd stellen“ funktioniert im Prototyp ohne Konto, laut Produkt nur mit Konto. | Wird nicht getestet (PA9). |
| E8 | Ein Beispiel-Anbieter heißt „Seniorenbüro“, obwohl PRODUCT_VISION das Wort „Senior“ in der Oberfläche meiden will. | Reaktionen beobachten (PA12). Entscheidung: Beispieldaten umbenennen oder so lassen. |
| E9 | Die Telefonnummern im Prototyp sind nicht gegen die Nummernpläne der Bundesnetzagentur geprüft (PROTOTYPE_OVERVIEW §6.1). | Regel im Test: niemand wählt eine Nummer aus dem Prototyp. |
