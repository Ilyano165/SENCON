# CIRUNO: Produktentscheidungen

**Stand:** 7. Dezember 2026 · Entscheidungsprotokoll nach der zweiten Produktprüfung
Dieses Dokument sammelt alle wichtigen Entscheidungen an einer Stelle. Die anderen Dokumente verweisen über die IDs (D-xx) hierher. Eine Änderung wird hier zuerst eingetragen, danach in den Fachdokumenten.

**Status:**
- **Entschieden:** gilt für Prototyp und Pilot; Änderung nur bei neuem Beleg.
- **Vorläufig:** gilt bis zum genannten Prüfzeitpunkt.
- **Offen:** muss vor dem genannten Zeitpunkt entschieden werden.

Kennzeichnung der Begründungen: **[F]** Fakt · **[A]** Annahme · **[H]** Hypothese.

---

## 1. Positionierung und Umfang

| ID | Entscheidung | Begründung | Status | Neu prüfen, wenn … |
|---|---|---|---|---|
| D-01 | CIRUNO ist eine **Mitmach-Plattform** für bestehende lokale Gruppen, **kein soziales Netzwerk**. | Wert entsteht vor Ort; ein Netzwerk wäre beim Start leer und moderationsintensiv [A] | Entschieden | — |
| D-02 | **Drei Bausteine:** Finden und Verstehen · Neue willkommen · Wiederkommen. Alles andere muss einem davon dienen. | Deckt die drei Hürden ab ([VISION §1](PRODUCT_VISION.md#1-das-problem)) | Entschieden | Pilot zeigt eine vierte relevante Hürde |
| D-03 | Keine Altersgrenze und keine Altersabfrage, nur 18+. Kein „Senior“ in Nutzertexten. | Altersneutrale Positionierung; Stigma vermeiden [A] | Entschieden | — |
| D-04 | Ansprache mit **„Sie“** in allen Nutzertexten. | Zielgruppe; Vertrauen; im Prototyp prüfen [H] | Vorläufig | Usability-Tests zeigen Ablehnung |
| D-05 | **Im Pilot nur Aktivitäten mit „Neue willkommen“-Zusage.** | Ein Versprechen auf jeder Seite statt zwei Klassen von Aktivitäten; einfachere Oberfläche | Entschieden | Zu wenig Angebot (< 80 Aktivitäten zum Start) |
| D-06 | **Kein Auswahlschritt** für Begleitung. Jeder Erstbesuch wird automatisch am Treffpunkt abgeholt; zusätzlich optional Vorab-Anruf. | Ein Schritt weniger bei der Anmeldung; Abholung ist der Standard, nicht eine Option | Entschieden | — |
| D-07 | **Keine Vermittlung zwischen Neuen** im P0 (NEW-08 → P1). | Doppelt zum Treffpunkt; Vermittlung zwischen Fremden = Sicherheitsrisiko und Teamaufwand | Entschieden | P1-Auslöser in [FEATURE_PRIORITIES](FEATURE_PRIORITIES.md#p1-sinnvoll-aber-nicht-zwingend) |
| D-08 | Keine Serienanmeldung; Wiederholung über „Wieder dabei“. | Serienanmeldungen erzeugen Geister-Anmeldungen und verfälschen Erinnerungen [A] | Entschieden | Anbieter fordern es mehrheitlich |
| D-09 | **Sichtbarkeit von Mit-Angemeldeten → P1.** Im Pilot nur Zahlen („3 zum ersten Mal“). | Macht Fremde füreinander sichtbar; erfordert Verifizierung und Moderation; Nutzen unbelegt | Entschieden | ≥ 30 % „Ja, aber keine Gelegenheit“ (FUP-04) |
| D-10 | **Doppeltes Ja → P1.** | Kontaktaustausch zwischen Fremden ist das größte Risiko der v1; vorher Bedarf messen | Entschieden | wie D-09, zusätzlich Telefonverifizierung |
| D-11 | Kein Chat, keine Direktnachrichten. Fragen laufen über „Frage stellen“ an den Anbieter. | Haupteinfallstor für Betrug und Belästigung | Entschieden (DMs: nie) | Termin-Chat nur bei belegtem Bedarf (P1) |
| D-12 | Filter: **3 Hauptfilter** (Wann, Entfernung, Interesse) + „Mehr Filter“. | Weniger Überforderung, besonders bei geringer digitaler Erfahrung [H] | Vorläufig | Usability-Tests (MVP §5.1) |
| D-13 | Anbieter im Pilot: Vereine, Institutionen, Initiativen. **Gewerbliche Anbieter P1, private Gastgeber P2.** | Vertrauen über geprüfte Organisationen; private Treffpunkte schwer prüfbar | Entschieden | Stabiler gemeinnütziger Bestand (gewerblich) bzw. Sicherheitskonzept (Gastgeber) |
| D-14 | **Initiativen ohne Rechtsform** nur mit schriftlicher Bestätigung eines Referenzpartners. | Kein Registereintrag als Prüfgrundlage | Entschieden | — |

## 2. Erster Besuch und Wiederkehr

| ID | Entscheidung | Begründung | Status | Neu prüfen, wenn … |
|---|---|---|---|---|
| D-15 | Jede Aktivität hat **Ansprechperson + Vertretung**. | Ausfall einer Person ist das größte Erlebnisrisiko (R6) | Entschieden | — |
| D-16 | **Abholbestätigung** am Vortag 10 Uhr, Teamanruf 15 Uhr, Hinweis an Neue 17 Uhr; dazu der Ablauf **„Niemand da?“**. | Verhindert, dass Neue allein am Treffpunkt stehen; gibt einen klaren Plan B | Entschieden; Uhrzeiten vorläufig | Teamanrufe > 20 % der Termine (MVP §5.8) |
| D-17 | **Tag-21-Abfrage** und **Erscheinensbestätigung** durch den Anbieter. | Ohne sie wird Wiederkehr systematisch unterschätzt, weil Stammgäste sich nicht neu anmelden [A] | Entschieden | — |
| D-18 | **Nordstern = Personen mit ≥ 2 bestätigten Teilnahmen im Monat** (Person, Anbieter oder Tag-21). | Misst echte Teilnahme statt Nutzung der App | Entschieden | — |
| D-19 | **Wochenübersicht nur mit Opt-in**, Versand Donnerstag 16 Uhr. | Ruhe statt Bedrängen; Einwilligung klar | Opt-in entschieden; Zeitpunkt vorläufig [H] | Zwischenauswertung Woche 19 |

## 3. Plattform und Zugang

| ID | Entscheidung | Begründung | Status | Neu prüfen, wenn … |
|---|---|---|---|---|
| D-20 | **Telefonische Anmeldung über das Team** (Konto mit SMS-Bestätigung). Personen **nur mit Festnetz** werden im Pilot nicht unterstützt. | Einbeziehung weniger digitaler Menschen; Festnetz-only bräuchte Briefpost oder Anrufe für jede Nachricht | Vorläufig | > 10 Anfragen von Festnetz-only-Personen im Pilot |
| D-21 | **Responsive Web-App**, keine nativen Apps im Pilot. | Schnellster Weg; Verbreitung über Links | Entschieden | P1-Auslöser |
| D-22 | **Kein Web-Push** im Pilot; E-Mail + SMS. | Web-Push auf iOS nur für zum Home-Bildschirm hinzugefügte Web-Apps [F] | Entschieden | — |
| D-23 | **Login per 6-stelligem Einmalcode**, 1-Tipp-Links ohne Login für einzelne Aktionen. | Keine Passwörter; jede Pflichtaktion aus E-Mail/SMS erledigbar | Entschieden | Login-Supportfälle > 5 % |
| D-24 | Platz frei: alle Vorgemerkten gleichzeitig, **wer zuerst zusagt**. Keine Fristen. | Einfach, fehlerarm | Vorläufig | Beschwerden über Fairness |

## 4. Sicherheit und Vertrauen

| ID | Entscheidung | Begründung | Status | Neu prüfen, wenn … |
|---|---|---|---|---|
| D-25 | **Keine Links und keine Vorauszahlung** in Aktivitäten; Bezahlung nur vor Ort. Antworten von Anbietern werden auf Links, IBAN und Zahlungsaufforderungen geprüft. | Wichtigste Betrugsmuster abfangen | Entschieden | — |
| D-26 | **Vorabprüfung** aller Aktivitäten in den ersten 8 Wochen eines Anbieters; **jede Ortsänderung** wird vor Veröffentlichung geprüft. | Geprüfte Aktivität darf nicht an einen ungeprüften Ort wandern | Entschieden | Prüfaufwand > 5 h/Woche → regelbasierte Vorprüfung (P1) |
| D-27 | Verein: Registereintrag **und** Rückruf über unabhängig gefundene Nummer. | Gefälschte Anbieter ausschließen | Entschieden | — |
| D-28 | Erstreaktion auf sicherheitsrelevante Meldungen ≤ 24 h, **auch am Wochenende** (Rufbereitschaft). | Persönliche Treffen finden am Wochenende statt | Entschieden | — |
| D-29 | Eskalationsstufen bei nicht erschienener Ansprechperson (Gespräch → Aussetzen → 3 Monate entfernt). | Durchsetzung des NW-Versprechens | Vorläufig | Erfahrung aus dem Pilot |
| D-30 | **DSFA wird durchgeführt**, auch wenn die Pflicht nicht abschließend geklärt ist. | Konservativ; Gesundheitsnahe Angaben (Zugänglichkeit) möglich | Entschieden | — |

## 5. Geschäftsmodell

| ID | Entscheidung | Begründung | Status | Neu prüfen, wenn … |
|---|---|---|---|---|
| D-31 | **Kostenlos für Menschen.** Zahlende sind Institutionen (B2B2C). | Zielgruppe und Vertrauen; Kommunen kaufen Teilhabe | Entschieden | — |
| D-32 | CIRUNO verkauft eine **betreute Dienstleistung**, keine Software-Lizenz. | Kostenlose kommunale Plattformen existieren [F]; der Unterschied ist der Betrieb | Entschieden | — |
| D-33 | **Bedingung für Skalierung:** ≥ 2 Zahler pro Stadt (≈ 50.000 €/Jahr) **und** ≤ 0,3 VZÄ Betreuung im Regelbetrieb. | Ergebnis des Beispielmodells ([BUSINESS_MODEL §6](BUSINESS_MODEL.md#6-wirtschaftlichkeit-und-skalierung)) [A] | Vorläufig | Echte Preise und Teamzeit aus dem Pilot |
| D-34 | Keine zweite Stadt ohne zahlenden Partner und ohne Teamzeit ≤ 15 h/Woche. | Verhindert Wachstum mit Verlust pro Stadt | Entschieden | — |

## 6. Name

| ID | Entscheidung | Begründung | Status | Neu prüfen, wenn … |
|---|---|---|---|---|
| D-35 | **„CIRUNO“ ist Arbeitstitel.** | Marke nicht geprüft; „Sen-“ widerspricht altersneutraler Positionierung ([Strategiebericht Kap. 10](../strategie/SENCON_Strategiebericht.md#10-namensprüfung-sencon)) | Vorläufig | Vor Außenkommunikation des Pilots |

---

## 7. Offene Fragen

| # | Frage | Bis wann | Wer | Hinweis |
|---|---|---|---|---|
| O-01 | Welche Pilotstadt, welcher Partner? | Woche 3 | Gründung | Voraussetzung für alles Weitere |
| O-02 | Zahlt die Kommune bzw. das Wohnungsunternehmen, und aus welchem Budget? | Woche 11 | Gründung | [BUSINESS_MODEL §3](BUSINESS_MODEL.md#3-zahler-bewertung-und-beleglage) |
| O-03 | Finanzierung von Jahr 1 und 2 (≈ 1,2–2 Mio. € kumuliert, Annahme) | vor Bau | Gründung | Fördermittel prüfen; ESF-Plus-Programm passt nicht |
| O-04 | Endgültiger Name, Marken- und Domainprüfung | vor Außenkommunikation | Gründung + Anwalt | D-35 |
| O-05 | Rechtliche Rollen: Verantwortlichkeit nach DSGVO (CIRUNO, Anbieter), AGB, Haftung bei Treffen, Versicherung | Woche 11 (Start-Gate) | Anwalt | [SAFETY_AND_TRUST §10/§11](SAFETY_AND_TRUST.md#10-verantwortlichkeiten-arbeitsstand-rechtlich-zu-prüfen) |
| O-06 | Gelten DSA-Pflichten (Art. 16) und BFSG für CIRUNO konkret? | Woche 11 | Anwalt | Recherche liegt vor, keine Rechtsprüfung |
| O-07 | Wochenendlast: Abholbestätigung samstags, Rufbereitschaft. Wer trägt sie, was kostet sie? | Woche 11 | Betrieb | Nicht im Kostenmodell enthalten |
| O-08 | Zeitpunkt der Wochenübersicht und der Erinnerungen | Woche 19 | Produkt | D-19 |
| O-09 | Verstehen Menschen „Neue willkommen“ und die Abholung beim ersten Lesen? | Woche 3 | UX | Prototyp-Test |
| O-10 | Wie viele Anbieter übernehmen Abhol- und Erscheinensbestätigung selbst? | Woche 19 | Betrieb | MVP §5.5/§5.8 |

## 8. Abgelöst durch die erweiterte Produktvision (10.12.2026)

Die Produktleitung hat CIRUNO zu einer Plattform für Communities, Veranstaltungen und Ticketing für alle Altersgruppen erweitert. Begründung und Einzelheiten: [00_BESTANDSAUFNAHME §4](../architektur/00_BESTANDSAUFNAHME.md#4-widersprüche-alte-entscheidungen--neue-vision), Zielbild: [01_ZIELARCHITEKTUR](../architektur/01_ZIELARCHITEKTUR.md).

| Entscheidung | Status | Was technisch vorerst gilt |
|---|---|---|
| D-01 „kein soziales Netzwerk“ | abgelöst | Communities sind umgesetzt. Kein algorithmischer Feed, keine Likes. |
| D-03 nur ab 18 | eingeschränkt | Technisch weiter nur Konten ab 18 (Bestätigung bei der Kontoanlage). Altersstufen sind im Datenmodell vorbereitet, aber gesperrt, bis Jugendschutz rechtlich geprüft ist (P-01). |
| D-11 kein Chat | abgelöst für Gruppen-, Community- und Event-Chats (Phase 4) | Direktnachrichten bleiben gesperrt (P-02). |
| D-13 gewerbliche erst P1, private Gastgeber P2 | abgelöst | Freischaltung je Veranstaltertyp an einen Prüfprozess gebunden; noch nicht umgesetzt. |
| D-25 keine Vorauszahlung | abgelöst ab Phase 6 | Bis dahin kein Geld über CIRUNO. Keine Bezahllinks oder IBAN in Freitexten. |
| D-31, D-32 Einnahmen nur von Institutionen | erweitert um Ticketgebühren | Gebührenmodell offen (P-04). |
| D-05 nur „Neue willkommen“ | eingeschränkt | Gilt für offene Gruppenangebote; andere Veranstaltungstypen ab Phase 3. |

Weiter gültig: D-15/16, D-23, D-26/27, D-28, D-30. Offene Entscheidungen P-01 bis P-06 stehen in [02_ROLLEN_RECHTE_SICHERHEIT](../architektur/02_ROLLEN_RECHTE_SICHERHEIT.md).
