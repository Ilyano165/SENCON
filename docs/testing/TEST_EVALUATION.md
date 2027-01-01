# CIRUNO Nutzertest: Auswertung

Stand: 9. Dezember 2026

Hier steht **vor** dem Test fest, wann eine Aufgabe als gelöst gilt, wie schwer ein Problem wiegt und wann wir das Design überarbeiten. So entscheiden wir hinterher nicht nach Gefühl.

**Es liegen noch keine Ergebnisse vor.** Alle Ergebnistabellen sind leere Vorlagen.

---

## 1. Was dieser Test zeigen kann, und was nicht

| Kann zeigen | Kann nicht zeigen |
|---|---|
| Welche Stellen Menschen nicht verstehen oder nicht finden | Wie viel Prozent aller Menschen ein Problem haben. Fünf Personen sind **keine repräsentative Stichprobe**. |
| Welche Wörter missverstanden werden, zum Beispiel „abgeholt“ | Ob Menschen sich im echten Leben anmelden und hingehen (MVP §5.4, Pilot) |
| Wo die Anmeldung scheitert | Ob sie wiederkommen (MVP §5.6, Pilot) |
| Ob Anbieter den Assistenten in ≤ 10 Minuten schaffen | Ob Anbieter im Alltag zuverlässig bestätigen (O-10, Pilot) |
| Erste Gründe für Vertrauen und Misstrauen | Ob das Finden des Codes in E-Mail oder SMS eine Hürde ist. Der Code wird im Prototyp angezeigt (PA2). |

**Grundregeln:**

1. **Zählen, nicht hochrechnen.** Immer „3 von 5“, nie „60 %“.
2. **Beobachtung schlägt Meinung.** Was eine Person tut, wiegt schwerer als das, was sie über ihr künftiges Verhalten sagt.
3. **Ein Problem bei einer einzigen Person kann reichen**, wenn es schwerwiegend ist.
4. **Probleme von Menschen mit geringer digitaler Erfahrung nicht abwerten.** Sie gehören zur Kernzielgruppe.
5. **Prototyp-Eigenheiten (PA) getrennt halten.** Sie zählen nicht als Befund, außer es steckt ein echtes Designproblem dahinter.

---

## 2. Erfolgskriterien je Aufgabe

**„Ohne Hilfe“** heißt Hilfestufe 0 oder 1 ([USER_TEST_GUIDE §6.2](USER_TEST_GUIDE.md#62-hilfestufen)).

| Code | Bedeutung |
|---|---|
| **G** | gelöst ohne Hilfe, Kriterium erfüllt |
| **T** | teilweise: ohne Hilfe, Kriterium nur zum Teil erfüllt |
| **H** | gelöst nach Hilfestufe 2 |
| **N** | nicht gelöst |
| **A** | abgebrochen auf Wunsch der Person |
| **–** | nicht getestet, zum Beispiel ergänzende Aufgabe aus Zeitgründen |

### Gruppe A (Kern: A1–A6, ergänzend: A7)

| Aufgabe | G, wenn … | T, wenn … | Kritisches Fehlverständnis |
|---|---|---|---|
| **A1** Verstehen | mindestens 3 von 4 Punkten genannt: Aktivitäten oder Gruppen · in der Nähe · für Neue gedacht · jemand begrüßt am Treffpunkt | 1–2 Punkte | Deutung als Partnerbörse, Fahrdienst, Pflegeangebot oder kostenpflichtiger Dienst |
| **A2** Finden | Spaziergang am Stadtwald geöffnet und gewählt | eine Aktivität gewählt, die 2 der 3 Bedingungen erfüllt | – |
| **A3** Erwartungskarte | mindestens 4 von 5 Fragen richtig | 3 von 5 | falscher Treffpunkt oder falsche Uhrzeit, oder die Annahme, man müsse vorher bezahlen |
| **A4** Anmelden | Bildschirm „Sie sind dabei“ erreicht | – | glaubt, andere Teilnehmende sähen die Kontaktdaten, und würde deshalb abbrechen |
| **A5** Treffpunkt und Person | Ort, 9:50 Uhr und Gerd genannt | 2 von 3 | 10 Uhr **und** falscher Ort |
| **A6** Niemand da | nennt Anrufen (Treffpunkt-Telefon oder CIRUNO-Team) **und** weiß, dass man ohne Nachteil gehen darf; kein Zeichen von Schuldgefühl | nur eines davon | weiß nicht, was tun; hält den Notruf für den Normalfall; fühlt sich schuldig |
| **A7** Rückmeldung | zur Variante passende Antwort, Dankesbildschirm erreicht | Rückmeldung gegeben, Antwort passt nicht zur Variante | – |

### Gruppe B (Kern: B1–B6, ergänzend: B7)

| Aufgabe | G, wenn … | T, wenn … | Kritisches Fehlverständnis |
|---|---|---|---|
| **B1** Verstehen | nennt: Menschen finden Gruppen · Gruppe bekommt Neue · Gruppe begrüßt Neue am Treffpunkt | 1–2 davon | glaubt, CIRUNO sei eine Vereinsverwaltung oder koste Geld |
| **B2** Bereich öffnen | Übersicht über einen Weg auf der Seite erreicht, nicht über die gestreifte Leiste | – | – |
| **B3** Aktivität erstellen | eingereicht in **≤ 10 Minuten** | eingereicht in mehr als 10 Minuten | – |
| **B4** Ansprechperson und Vertretung | zwei verschiedene Personen gewählt **und** Unterschied der Rollen richtig erklärt | gewählt, Unterschied unklar | hält die Zusage für unverbindlich, oder will sie nicht einhalten und hakt trotzdem an |
| **B5** Anmeldung finden | Brigitte und Wolfgang genannt und Brigittes Frage gefunden | nur die Namen oder nur die Frage | – |
| **B6** Abholung bestätigen | „Helga holt ab“ getippt und die Bestätigung wahrgenommen | getippt, aber unsicher, ob es angekommen ist | „Termin fällt aus“ statt einer Person getippt |
| **B7** Teilnahme bestätigen | Renate Ja, Horst Nein, Bestätigung wahrgenommen | richtig getippt, aber unsicher, ob es angekommen ist | vertauscht |

---

## 3. Zeiten

Die Orientierungszeiten im Leitfaden sind **keine Grenzen** und gehen nicht in die Bewertung ein. Zeit zählt nur bei den drei Messgrößen aus MVP_SCOPE §5:

| Aufgabe | Gemessen | Messgröße |
|---|---|---|
| A2 | Erste Berührung bis Detailseite geöffnet | ≤ 60 Sekunden (MVP §5.1) |
| A4 | Erstes Tippen bis „Sie sind dabei“ | Median ≤ 2:00 Minuten (MVP §5.3) |
| B3 | Assistent geöffnet bis „Zur Prüfung einreichen“ | ≤ 10 Minuten (MVP §5.7) |

Zeiten, in denen die Moderation eine Prototyp-Eigenheit erklärt (Hilfestufe 1, PA), werden abgezogen und auf dem Bogen vermerkt.

---

## 4. Schweregrade

### 4.1 Auswirkung (pro Befund)

| Stufe | Bedeutung | Beispiele |
|---|---|---|
| **Blockierend** | Die Person kommt ohne Hilfe nicht weiter, bricht ab, **oder** handelt nach einer falschen Annahme mit echten Folgen | findet die Anmeldung nicht · gibt beim Code auf · geht zur falschen Zeit an den falschen Ort · glaubt, vorab zahlen zu müssen · weiß am Treffpunkt nicht, was tun |
| **Erheblich** | Die Person kommt weiter, aber mit einem Umweg über 1 Minute, mit Fehlermeldung, mit falschem Verständnis ohne direkte Folge oder mit deutlichem Vertrauensverlust | sucht den eigenen Termin lange · versteht „verbindlich“ als Pflicht ohne Absagemöglichkeit · Anbieter versteht die Zusage nicht |
| **Gering** | Zögern, kurze Irritation, Umweg unter 30 Sekunden | stutzt bei einem Wort, findet dann selbst den Weg |
| **Kosmetisch** | Betrifft Wortwahl oder Aussehen, ohne das Handeln, das Verständnis oder das Vertrauen zu beeinflussen | „Die Schrift könnte größer sein“, ohne dass das Lesen gestört war |

### 4.2 Schweregrad aus Auswirkung und Häufigkeit (5 Personen)

| Auswirkung ↓ / Häufigkeit → | 1 von 5 | 2 von 5 | 3 oder mehr von 5 |
|---|---|---|---|
| Blockierend | **Schwer** | **Kritisch** | **Kritisch** |
| Erheblich | Mittel | **Schwer** | **Schwer** |
| Gering | Gering | Mittel | Mittel |
| Kosmetisch | Kosmetisch | Kosmetisch | Kosmetisch |

Bei einer ergänzenden Aufgabe, die weniger als 5 Personen gemacht haben, zählt die Häufigkeit bezogen auf die tatsächlich Getesteten („2 von 3“). Das wird im Bericht so angegeben.

### 4.3 Marker

| Marker | Bedeutung | Regel |
|---|---|---|
| **SI** sicherheitsrelevant | Falsches Verständnis von Treffpunkt und Uhrzeit, von „Niemand da?“, von Bezahlung, von der Sichtbarkeit persönlicher Daten; oder ein Anbieter gibt ungewollt private Daten preis | **immer Kritisch, schon bei 1 von 5**, wenn die Auswirkung blockierend oder erheblich ist |
| **AB** Anmeldeblocker | siehe §5 | mindestens Schwer; ab 2 von 5 Kritisch |
| **PA** Prototyp-Eigenheit | liegt nur am Prototyp ([USER_TEST_GUIDE §7](USER_TEST_GUIDE.md#7-bekannte-eigenheiten-des-prototyps)) | kein Schweregrad, eigene Liste |

**Wer bewertet:** Moderation und Protokoll schätzen die Auswirkung **unabhängig voneinander** ein, dann gleichen sie ab. Die Einschätzung einer einzelnen Person gilt als zu unzuverlässig.

### 4.4 Kurz gesagt

| Frage | Antwort |
|---|---|
| **Welche Probleme sind kritisch?** | blockierend bei 2 oder mehr von 5 · jedes sicherheitsrelevante Missverständnis (SI) · ein Anmeldeblocker bei 2 oder mehr |
| **Welche verhindern eine Anmeldung?** | siehe §5 |
| **Welche sind nur kosmetisch?** | solche, die weder Handeln noch Verständnis noch Vertrauen verändern: Geschmack, Farbe, einzelne Wörter ohne beobachtete Folge |

---

## 5. Probleme, die eine Anmeldung verhindern (AB)

Ein Befund ist ein **Anmeldeblocker**, wenn eine der beiden Arten zutrifft.

**Funktional:** Die Person schafft A2 (finden) oder A4 (anmelden) nicht ohne Hilfe, oder bricht dort ab. Typische Stellen: die Schaltfläche zur Anmeldung, E-Mail oder Handynummer, der Code, Pflichtfelder, unverständliche Fehlermeldungen.

**Motivational:** Die Person könnte sich anmelden, sagt aber, dass sie es wegen etwas **auf der Seite** nicht tun würde. Beispiele: Sorge um ihre Kontaktdaten · „verbindlich“ klingt nach Verpflichtung · die Gruppe wirkt unseriös · unklar, was sie erwartet. Allgemeine Lebensumstände („samstags habe ich keine Zeit“) sind kein Anmeldeblocker; sie werden als Kontext notiert.

**Bei Anbietern** gilt das entsprechend: Ein Problem, das das **Einreichen** einer Aktivität (B3, B4) verhindert, oder die Aussage „so würden wir nicht mitmachen“ mit Bezug auf die Seite oder die Zusage.

---

## 6. Wann ist ein Ablauf erfolgreich?

### 6.1 Je Aufgabe

| Bewertung | Bedingungen |
|---|---|
| **Erfolgreich** | mindestens 4 von 5 mit G **und** kein kritischer Befund **und** Median der Einschätzung (1–7) mindestens 5 |
| **Teilweise erfolgreich** | 3 von 5 mit G, **oder** ein schwerer Befund, **oder** Median 4 bis 4,5 |
| **Nicht erfolgreich** | 2 oder weniger von 5 mit G, **oder** mindestens ein kritischer Befund |

Der Median 5 ist ein Orientierungswert aus der Methode (die 7er-Skala liegt im Mittel um 5,5), kein Wert aus den Produktdokumenten.

### 6.2 Bezug zu MVP_SCOPE §5

MVP §5 legt die Mindestwerte für **10 Personen und 5 Anbieter** fest. Wie die beiden Runden zu 10 zusammengezählt werden, ist **offene Entscheidung E1** ([USABILITY_TESTPLAN §7](../design/USABILITY_TESTPLAN.md#7-offene-entscheidungen)). Bis dahin gelten die Werte aus Runde 1 nur als **Hinweis**.

| MVP-Kennzahl | Mindestwert MVP | Hinweiswert für 5 Personen | Aufgabe |
|---|---|---|---|
| §5.1 Aktivität ohne Hilfe gefunden, ≤ 60 s | 7 von 10 | 4 von 5 | A2 |
| §5.2 Verständnisfragen richtig | ≥ 80 % der Antworten | mindestens 20 von 25 | A3 |
| §5.2 „Ich weiß, was mich erwartet“ (1–5) | Mittelwert ≥ 4,0 | Mittelwert ≥ 4,0 | A3 |
| §5.3 Erstanmeldung ohne Hilfe | 8 von 10 | 4 von 5 | A4 |
| §5.3 Dauer der Erstanmeldung | Median ≤ 2:00 min | Median ≤ 2:00 min, ohne Code-Suche (PA2) | A4 |
| §5.7 Aktivität in ≤ 10 Min. angelegt | 4 von 5 Anbietern | 4 von 5, nur Anbieter, die im Pilot selbst anlegen (E3) | B3 |

Die Anbieter-Kennzahl hat in MVP §5 dieselbe Größe wie Runde 1 und ist damit direkt vergleichbar, aber ebenfalls nicht repräsentativ.

### 6.3 Gesamturteil einer Runde

- **Weiter ohne größere Änderungen:** alle Kernaufgaben erfolgreich, keine kritischen Befunde.
- **Überarbeiten, dann Runde 2:** mindestens eine Kernaufgabe teilweise oder nicht erfolgreich, oder mindestens ein kritischer Befund. Das ist nach einer ersten Runde der Normalfall.
- **Grundsätzlich überdenken:** A4 (Anmeldung) **und** A6 (Niemand da?) nicht erfolgreich, **oder** mindestens 3 von 5 Anbietern lehnen die Zusage zur Abholung ab. Dann liegt das Problem an einem Produktversprechen, nicht am Design. Das gehört in PRODUCT_DECISIONS.

Ergänzende Aufgaben (A7, B7) fließen in die Befundliste ein, aber nicht in das Gesamturteil.

---

## 7. Wann überarbeiten wir das Design?

| Stufe | Auslöser | Was passiert |
|---|---|---|
| **Muss, vor Runde 2** | jeder kritische Befund · jeder Anmeldeblocker · jede Kernaufgabe „nicht erfolgreich“ · jeder SI-Befund | Ursache klären, Lösung entwerfen, im Prototyp umsetzen, **in Runde 2 erneut prüfen** |
| **Soll, vor Runde 2** | jeder schwere Befund · jede Kernaufgabe „teilweise erfolgreich“ · Median der Einschätzung unter 5 | Lösung entwerfen; umsetzen, wenn der Aufwand klein ist, sonst begründet zurückstellen |
| **Sammeln** | mittlere, geringe und kosmetische Befunde | in die Befundliste; später gebündelt |
| **Produktfrage statt Design** | mindestens 3 von 5 haben dasselbe Grundproblem, das an einer Produktentscheidung hängt | als Erkenntnis zur offenen Frage in PRODUCT_DECISIONS vorlegen; das Testteam entscheidet sie nicht selbst |

**Beispiele für Produktfragen:**

- „Abgeholt“ wird als Fahrdienst verstanden: O-09.
- Anbieter haben keine Dienstnummer und wollen kein privates Handy angeben: SAF-15.
- Anbieter wollen nicht am Vortag bestätigen: O-10, NEW-05.
- Personen erwarten unter „Nachrichten“ einen Chat: D-11.

**Nicht überarbeiten** wegen eines einzelnen Geschmacksurteils oder wegen Wünschen nach bewusst ausgeschlossenen Funktionen (Chat D-11, Profile D-09), solange kein beobachtetes Problem dahintersteht. Solche Wünsche werden gezählt, aber nicht umgesetzt.

---

## 8. Vorgehen und Ablage

| Wann | Was | Wer | Dauer |
|---|---|---|---|
| nach jeder Sitzung | Bogen vervollständigen, 3 auffälligste Beobachtungen | Moderation und Protokoll | 15 Min. |
| am Ende jedes Testtages | Gibt es einen Fehler, der weitere Sitzungen blockiert? | beide | 15 Min. |
| nach allen Sitzungen einer Gruppe | 1. Jede Beobachtung als eigene Zeile in die Befundliste. 2. Gleiche Probleme zusammenfassen, Betroffene zählen. 3. PA trennen. 4. Auswirkung unabhängig bewerten, dann abgleichen. 5. Schweregrad nach §4. 6. Aufgaben nach §6.1 bewerten. | beide | 2–3 Std. |
| danach | Ergebnisbericht (§9.4) | Moderation | 2 Std. |
| danach | Entscheidungsrunde: Was ändern wir vor Runde 2? (§7) | Produkt, Design, Betrieb | 1 Std. |

**Ablage:**

- Ergebnisbericht: `docs/testing/ergebnisse/RUNDE<Nummer>_<Datum>.md`. Nur Kürzel (T01, V01), keine Namen, keine Zitate mit erkennbaren Details (Ort, Beruf, Familie, Krankheit).
- Ausgefüllte Bögen, Einwilligungen und Aufnahmen kommen **nie** ins Repository. Löschfristen: [USER_TEST_GUIDE §10](USER_TEST_GUIDE.md#10-nach-der-sitzung).

---

## 9. Vorlagen

### 9.1 Ergebnis je Aufgabe (eine Tabelle pro Gruppe)

| Aufgabe | Kern/Erg. | T01 | T02 | T03 | T04 | T05 | G von getestet | Median Messzeit | Median Einschätzung | Bewertung §6.1 |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | Kern | | | | | | | – | | |
| A2 | Kern | | | | | | | | | |
| A3 | Kern | | | | | | | – | | |
| A4 | Kern | | | | | | | | | |
| A5 | Kern | | | | | | | – | | |
| A6 | Kern | | | | | | | – | | |
| A7 | Erg. | | | | | | | – | | |

In Runde 2 heißen die Spalten T06–T10. Für Gruppe B dieselbe Tabelle mit V01–V05 und B1–B7. In die Zellen kommt G, T, H, N, A oder –.

### 9.2 Befundliste

| Nr. | Aufgabe | Was geschah | Wo (Seite, Element) | Betroffen (Kürzel) | Häufigkeit | Auswirkung | Schweregrad | Marker | Zitat | Vermutete Ursache | Empfehlung | Entscheidung |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | | | | |

### 9.3 Interview-Auswertung

| Thema | Gruppe | Anzahl Personen | Typische Zitate (ohne erkennbare Details) | Befund Nr. |
|---|---|---|---|---|
| Unklar | | | | |
| Vertrauen | | | | |
| Verunsicherung | | | | |
| Gefehlt | | | | |
| Nächster Schritt | | | | |
| Hinderungsgründe | | | | |

### 9.4 Gliederung des Ergebnisberichts

1. Kurzfassung: die 5 wichtigsten Befunde und die Empfehlung (höchstens eine Seite).
2. Teilnehmende: Kürzel, Lebenslage, digitale Erfahrung, Abweichungen von der geplanten Auswahl.
3. Ergebnis je Aufgabe (§9.1).
4. Befunde nach Schweregrad (§9.2), kritische zuerst.
5. Interview-Erkenntnisse (§9.3).
6. Bezug zu MVP §5 (§6.2) sowie zu O-09 und O-10.
7. Prototyp-Eigenheiten.
8. Grenzen dieser Runde, ausdrücklich: keine Repräsentativität.
9. Empfehlung: Was ändern wir vor der nächsten Runde?

---

## Quellen

- Nielsen, J.: Severity Ratings for Usability Problems. https://www.nngroup.com/papers/heuristic/severityrating.html
- MeasuringU: Single Ease Question. https://measuringu.com/?p=140
- UK Government Digital Service: Moderation ohne Suggestivfragen. https://userresearch.blog.gov.uk/2019/08/05/advice-for-better-moderated-usability-testing/
- MVP_SCOPE §5, PRODUCT_DECISIONS (O-09, O-10), SAFETY_AND_TRUST (SAF-10, SAF-15).
