# CIRUNO Nutzertest: Leitfaden für die Moderation

Stand: 9. Dezember 2026 · Prototyp: Commit `3a127e7` plus Korrektur der Beispieldaten (Spaziergang, Monatswanderung)

**Status: Entwurf für Runde 1.** Es liegen keine Ergebnisse vor. Vor der ersten echten Sitzung müssen die offenen Entscheidungen in [USABILITY_TESTPLAN §7](../design/USABILITY_TESTPLAN.md#7-offene-entscheidungen) getroffen sein.

| Dokument | Wofür |
|---|---|
| [USABILITY_TESTPLAN.md](../design/USABILITY_TESTPLAN.md) | Warum wir testen, Testphasen, Produktgrundlage, offene Entscheidungen |
| Dieser Leitfaden | Rahmen, Sicherheit, Vorbereitung, Aufgaben, Einwilligung, Aufgabenkarten |
| [OBSERVATION_SHEET.md](OBSERVATION_SHEET.md) | Beobachtungsbogen, ein Satz pro Sitzung |
| [INTERVIEW_GUIDE.md](INTERVIEW_GUIDE.md) | Fragen vor, während und nach den Aufgaben |
| [TEST_EVALUATION.md](TEST_EVALUATION.md) | Erfolgskriterien, Schweregrade, Auswertung |

---

## 1. Überblick

| | Gruppe A: Zielgruppe | Gruppe B: Anbieter |
|---|---|---|
| Personen in Runde 1 | 5 (Kürzel T01–T05) | 5 (Kürzel V01–V05) |
| Kernaufgaben | A1–A6 | B1, B2, B3 mit B4, B5, B6 |
| Ergänzende Aufgabe | A7 | B7 |
| Geplante Dauer | etwa 75 Minuten | etwa 75 Minuten |
| Zeitfenster pro Sitzung | 90 Minuten, danach 15 Minuten für Bogen und Zurücksetzen | wie Gruppe A |
| Höchstens pro Tag | 3 Sitzungen | 3 Sitzungen |
| Gerät | Testhandy des Teams | Testhandy, auf Wunsch Laptop |
| Besetzung | Moderation und Protokoll, Vertrauensperson erreichbar (§2) | wie Gruppe A |

Runde 1 ist ein **qualitativer, explorativer Test**. Fünf Personen zeigen die auffälligsten Probleme, liefern aber keine statistisch repräsentativen Zahlen. Einordnung und Runde 2: [USABILITY_TESTPLAN §5](../design/USABILITY_TESTPLAN.md#5-testphasen).

---

## 2. Rahmen und Sicherheit

**Ort.** Nur in einem öffentlichen oder institutionellen Raum mit Betreuung, zum Beispiel einem Gruppenraum im Stadtteilzentrum, in der Bibliothek oder in einer Begegnungsstätte. Keine Sitzungen in Privatwohnungen, keine Hausbesuche, keine Treffen im Freien.

**Vertrauensperson.** Eine erwachsene Vertrauensperson, zum Beispiel jemand aus dem Team der gastgebenden Einrichtung, begleitet:

- die Kontaktaufnahme und Einladung der Teilnehmenden;
- die Terminabsprache;
- die Sitzungstage. Sie ist vor Ort oder telefonisch sofort erreichbar.

Sie ist Ansprechperson für Rückfragen und Beschwerden und steht mit Namen und Telefon auf der Einwilligung. Sie verwahrt die Liste mit Namen und Kontaktdaten der Teilnehmenden (§3.3).

**Immer zu zweit.** In jeder Sitzung sind zwei Personen aus dem Testteam anwesend. Niemand führt eine Sitzung allein durch.

**Begleitpersonen.** Teilnehmende dürfen eine Begleitung mitbringen. Sie wartet draußen oder sitzt mit im Raum, hilft aber nicht bei den Aufgaben.

**Freiwilligkeit.** Teilnehmende können jederzeit Pausen machen, Fragen auslassen oder ganz aufhören, ohne Begründung und ohne Nachteil. Eine Entschädigung, falls vorgesehen, gibt es auch bei Abbruch.

**Keine echten Daten, keine echten Buchungen.**

- Der Prototyp läuft auf einem Laptop des Teams. Er sendet nichts nach außen, er bucht nichts und er benachrichtigt niemanden.
- Alle Eingaben sind Testdaten: E-Mail `test@example.org`, ein ausgedachter Vorname, Postleitzahl `54321`.
- Anbieter tragen keine echten Personennamen, Telefonnummern oder Privatadressen ein. Öffentliche Orte sind in Ordnung.
- Die Telefonnummern im Prototyp sind erfunden und nicht geprüft. **Niemand wählt eine Nummer aus dem Prototyp.**
- Das Team nimmt über den Prototyp keinen Kontakt zu Teilnehmenden, Anbietern oder Gruppen auf.

**Belastung.** Wenn jemand traurig, aufgewühlt oder erschöpft wirkt, zum Beispiel beim Thema Alleinsein: die Aufgaben unterbrechen und eine Pause oder das Ende anbieten. Nicht nachbohren. Bei Bedarf auf die Vertrauensperson verweisen.

---

## 3. Teilnehmende gewinnen

### 3.1 Gruppe A: 5 Personen aus der Zielgruppe

Grundlage: PRODUCT_VISION §3, PRODUCT_REQUIREMENTS §2, MVP_SCOPE §5, D-20.

| Merkmal | Runde 1 |
|---|---|
| Im Übergang in den Ruhestand (Kern etwa 58–72 Jahre) **oder** in den letzten 2 Jahren neu zugezogen (etwa 55–75 Jahre) | alle 5, beide Lebenslagen vertreten |
| Geringe digitale Erfahrung (Handy vor allem für Anrufe, Fotos, Messenger) | mindestens 2 |
| Nutzt im Alltag ein Mobiltelefon oder E-Mail | alle (Personen nur mit Festnetz unterstützt der Pilot nicht, D-20) |

Die Altersangaben dienen nur der Ausrichtung. Wir fragen **kein Alter, kein Geschlecht und keine Gesundheitsdaten** ab und schreiben nichts davon auf.

**Nicht einladen:**

- sehr alte oder pflegebedürftige Menschen (nicht die Pilot-Zielgruppe);
- Mitarbeitende oder Angehörige von CIRUNO und vom Pilotpartner;
- Menschen mit UX-, Design- oder IT-Beruf;
- Personen, die den Prototyp schon gesehen haben.

### 3.2 Gruppe B: 5 Anbieter

Grundlage: D-13, D-14, PRODUCT_REQUIREMENTS §6.1, MVP_SCOPE §5.7.

| Anbieterart | Im Pilot | Legt Aktivitäten selbst an? |
|---|---|---|
| Verein, ehrenamtlich geführt | ja | ja (oder das Team pflegt, der Verein gibt frei) |
| Initiative ohne Rechtsform | **nur mit Referenzpartner** (D-14) | ja |
| Kommunale Einrichtung, Wohlfahrtsverband, Kirchengemeinde | ja | nein: das Team überträgt, die Einrichtung gibt frei |
| Volkshochschule | ja, nur offene Treffs und Schnupperangebote | nein: das Team überträgt |
| Gewerblicher Anbieter (Kursanbieter, Studio, Café als Veranstalter) | **nein**, erst P1 (D-13) | nicht einladen |
| Private Gastgeber, Einzelpersonen ohne Gruppe | **nein**, erst P2 (D-13) | nicht einladen |

Eine Teilnahmegebühr oder Spende macht einen Verein nicht gewerblich. Entscheidend ist die Art des Anbieters.

**Zusammensetzung: offene Entscheidung E3** ([USABILITY_TESTPLAN §7](../design/USABILITY_TESTPLAN.md#7-offene-entscheidungen)). Vorschlag bis zur Entscheidung: alle 5 aus Vereinen und Initiativen mit Referenzpartner. Nur sie legen im Pilot selbst Aktivitäten an; MVP §5.7 („4 von 5“) wäre sonst nicht messbar.

| Weiteres Merkmal | Runde 1 |
|---|---|
| Rolle | die Person, die Termine pflegt **oder** Neue begrüßen würde |
| Geringe digitale Erfahrung | mindestens 2 |

### 3.3 Einladung und Daten

- Die Einladung läuft über die gastgebende Einrichtung oder einen Verein, immer gemeinsam mit der Vertrauensperson. Keine Ansprache Fremder auf der Straße oder in sozialen Netzwerken.
- **Anmeldeliste:** Name, Telefon für die Terminabsprache, Termin, Kürzel (T01 …) und Wünsche für den Termin, zum Beispiel „Raum ohne Stufen“. Sie liegt nur bei der Vertrauensperson und wird nach der Auswertung von Runde 2 vernichtet.
- **Kurzes Vorgespräch am Telefon** (2 Minuten), nur zur Auswahl. Antworten werden nicht notiert, nur ob die Person passt.
  1. „Hat sich bei Ihnen in den letzten Jahren etwas verändert, zum Beispiel Rente oder ein Umzug?“
  2. „Wofür benutzen Sie Ihr Handy meistens?“
  3. „Was brauchen Sie, damit der Termin gut für Sie passt?“
- **Entschädigung:** Betrag offen (Entscheidung E5).

---

## 4. Vorbereitung

### 4.1 Einmalig vor Runde 1

- [ ] Offene Entscheidungen E1–E5 getroffen ([USABILITY_TESTPLAN §7](../design/USABILITY_TESTPLAN.md#7-offene-entscheidungen)).
- [ ] **Probesitzung** mit einer Person außerhalb der Stichprobe; Dauer prüfen, Leitfaden anpassen.
- [ ] Prototyp auf dem **iPhone in Safari** einmal komplett durchklicken. Safari ist nicht automatisch getestet.
- [ ] Einwilligung (Anhang A) mit Organisation, Vertrauensperson und Kontakt ausfüllen. Sie ist **nicht rechtlich geprüft**; eine Prüfung durch eine fachkundige Person wird empfohlen.
- [ ] Ausdrucken: Einwilligung (2 je Sitzung: eine für die Person, eine fürs Team), Aufgabenkarten (Anhang B, mindestens 16 pt), Beobachtungsbögen, Interviewleitfaden, Skalenkarten.
- [ ] Raum: ruhig, hell, stufenlos erreichbar, Toilette in der Nähe, Wasser, Lesebrillen in zwei Stärken zum Ausleihen.

### 4.2 Technik

| Was | Wie |
|---|---|
| Server | Auf dem Laptop des Teams: `cd prototype && HOST=0.0.0.0 npm start` |
| Netz | Eigener Hotspot des Teams. Kein öffentliches WLAN, sonst ist der Prototyp für andere im Netz sichtbar. |
| Testhandys | 1 Android, 1 iPhone. Schrift auf Standard, Ton und Benachrichtigungen aus, Akku voll. |
| Adresse | `http://<IP des Laptops>:4173`, als Lesezeichen auf dem Startbildschirm |
| Zeitmessung | Das Protokoll notiert Uhrzeiten. Keine laufende Stoppuhr vor den Augen der Person. |
| Aufnahmen | **Standard: keine.** Ton oder Bildschirm ohne Gesicht nur mit angekreuzter Einwilligung. **Keine Fotos oder Videos von Personen.** |

Braucht eine Person größere Schrift: am Testhandy einstellen und auf dem Bogen „Schrift vergrößert“ notieren. Private Geräte nur, wenn jemand mit dem Testhandy gar nicht zurechtkommt; danach die Seitendaten löschen und das der Person zeigen.

### 4.3 Vor jeder Sitzung

1. Prototyp-Adresse öffnen, oben in der gestreiften Leiste **„Zurücksetzen“** tippen und bestätigen.
2. Startseite offen lassen, nicht scrollen.
3. Bogen mit dem Kürzel der Person vorbereiten, Aufgabenkarten sortieren.
4. Gruppe A: Variante für A7 festlegen (T01, T03, T05: Variante 1; T02, T04: Variante 2).

---

## 5. Ablauf einer Sitzung

| Minute (ungefähr) | Abschnitt |
|---|---|
| 0–10 | Begrüßung, Einwilligung in Ruhe lesen und unterschreiben (Anhang A) |
| 10–15 | Einstiegsfragen ([INTERVIEW_GUIDE](INTERVIEW_GUIDE.md) Teil 1) |
| 15–18 | Lautes Denken erklären |
| 18–55 | **Kernaufgaben**, mit einer Pause in der Mitte |
| 55–63 | **Ergänzende Aufgabe**, nur wenn danach noch mindestens 20 Minuten im Zeitfenster bleiben |
| 63–73 | Abschlussinterview (INTERVIEW_GUIDE Teil 3), **findet immer statt** |
| 73–75 | Dank, Entschädigung, Verabschiedung |
| danach | 15 Minuten: Bogen vervollständigen, zurücksetzen |

**Kein Zeitdruck.** Zeitangaben stehen nur in diesem Leitfaden, nie auf den Karten, und die Moderation nennt sie nicht. Die Orientierungszeit einer Aufgabe ist keine Grenze. Ist sie erreicht und kommt die Person nicht voran, fragt die Moderation einmal: „Möchten Sie noch weiter schauen, oder sollen wir zur nächsten Aufgabe gehen?“ Die Person entscheidet.

Wird die Zeit knapp, entfällt zuerst die ergänzende Aufgabe, dann einzelne Nachfragen. Kernaufgaben werden nicht gehetzt.

### 5.1 Begrüßung (sinngemäß)

> „Vielen Dank, dass Sie da sind. Wir entwickeln eine Webseite und möchten herausfinden, ob sie verständlich ist. **Wir testen die Webseite, nicht Sie.** Sie können nichts falsch machen.
>
> Ich habe die Seite nicht selbst gestaltet. Sie können also offen sagen, was Ihnen gefällt und was nicht.
>
> Mein Kollege oder meine Kollegin schreibt mit, aber ohne Ihren Namen. Sie können jederzeit eine Pause machen, eine Frage auslassen oder aufhören, ohne Begründung und ohne Nachteil.
>
> Die Seite ist ein Entwurf. Was Sie eingeben, bleibt auf diesem Handy und wird danach gelöscht. Es wird nichts gebucht und niemand benachrichtigt.“

### 5.2 Lautes Denken erklären

> „Sagen Sie bitte laut, was Ihnen durch den Kopf geht: was Sie sehen, was Sie suchen, was Sie überrascht. Ich helfe bei den Aufgaben meistens nicht. Das ist nicht unhöflich: Wir wollen sehen, wie es ohne uns geht. Wenn Sie nicht weiterkommen, sagen Sie es einfach.
>
> Ganz oben ist ein gestreifter Balken, und auf manchen Seiten gibt es einen Kasten ‚Simulation‘. Die gehören nur zum Test. Bitte beachten Sie sie nicht; darum kümmere ich mich.“

---

## 6. Regeln für die Moderation

### 6.1 Was die Moderation nicht tut

- **Nicht vorsagen, wo etwas ist oder wie ein Ablauf geht.** Kein Zeigen, kein „Schauen Sie mal unten“, kein „Tippen Sie auf …“.
- Keine Wörter aus der Oberfläche benutzen, die die Lösung verraten. Also nicht „Tippen Sie auf ‚Ich komme‘“, sondern „Melden Sie sich bitte an.“
- Nicht loben oder werten („Super!“, „Genau!“). Neutral bleiben: „Danke.“, „Mhm.“
- Fehler nicht korrigieren.

### 6.2 Hilfestufen

Jede Hilfe kommt mit ihrer Stufe auf den Bogen.

| Stufe | Was die Moderation tut | Zählt als „ohne Hilfe“? |
|---|---|---|
| 0 | Nichts | ja |
| 1 | Aufgabe wiederholen, auf die Karte zeigen oder einen Prototyp-Hinweis aus §7 geben | ja |
| 2 | Allgemeiner Denkanstoß, **ohne** Ort, Bedienelement oder Ablauf zu nennen: „Was würden Sie zu Hause jetzt machen?“, „Was erwarten Sie hier?“ | **nein** |

**Mehr Hilfe gibt es nicht.** Hilft Stufe 2 nicht, oder möchte die Person aufhören: „Danke, das hilft uns sehr. Gehen wir zur nächsten Aufgabe.“ Die Aufgabe gilt als **nicht gelöst**.

**Wenn spätere Aufgaben davon abhängen** (A4 → A5–A7, B2 → B3–B7): Die Moderation nimmt das Handy kurz zu sich und stellt den nötigen Stand her, ohne zu zeigen oder zu erklären, wie. Sie sagt nur: „Ich stelle das kurz für die nächste Aufgabe ein.“

**Rückfragen der Person** zurückgeben: „Was würden Sie vermuten?“ oder „Was würden Sie tun, wenn ich nicht da wäre?“ Schweigen aushalten; erst nach etwa 10 Sekunden: „Was geht Ihnen gerade durch den Kopf?“

### 6.3 Persönliches

Erzählt jemand von sich aus von Krankheiten, Trauer oder Alleinsein: zuhören, aber nichts davon notieren. Auf dem Bogen höchstens: „persönliche Situation erwähnt, nicht notiert“.

---

## 7. Bekannte Eigenheiten des Prototyps

Diese Stellen gehören zum Prototyp, nicht zum geplanten Produkt. Hängt eine Person daran, auf dem Bogen mit **PA** und der Nummer markieren. Die Erklärung in der rechten Spalte ist Hilfestufe 1.

| # | Stelle | Was die Moderation sagt oder tut |
|---|---|---|
| PA1 | Gestreifte Leiste oben, Kasten „Simulation: Zeit vorspulen“, Hinweise „Prototyp: …“ | „Das gehört nur zum Test.“ Die Simulation bedient nur die Moderation. |
| PA2 | Der Code erscheint als „Simulierte E-Mail“ auf dem Bildschirm. Das Wechseln ins Postfach ist nicht testbar. | Nichts erklären. Beobachten, ob „Code“ verstanden wird. |
| PA3 | Kein echtes Postfach: E-Mails und SMS stehen unter „Nachrichten“. | Will die Person ihr eigenes E-Mail-Programm öffnen: „Im Test kommen E-Mails in dieser Seite an.“ |
| PA4 | Datum und Uhrzeit sind fest: Montag, 7. Dezember 2026, 10 Uhr. | Die Aufgaben nennen das Datum. |
| PA5 | Anrufe werden nicht aufgebaut; die Nummern sind erfunden. | „Stellen Sie sich vor, Sie würden jetzt anrufen.“ |
| PA6 | Anbieter: keine Registrierung, kein Login. Man ist als „Gerd, Wanderfreunde Musterstadt“ angemeldet. | Nach B2 erklären (siehe B2). |
| PA7 | Ansprechpersonen erscheinen als Buchstaben-Kreise, der Treffpunkt als Skizze. Im Produkt sind Fotos vorgesehen (NEW-01). | Nichts sagen. Im Interview nach Vertrauen fragen. |
| PA8 | Im Anbieter-Assistenten lassen sich keine Fotos hochladen. | „Im echten Betrieb laden Sie hier ein Foto hoch.“ |
| PA9 | „Frage an Gerd stellen“ funktioniert ohne Konto. Laut Produkt braucht man dafür ein Konto. | Wird nicht getestet. Nutzt die Person es von sich aus, nur notieren. |
| PA10 | Für spätere Termine (Spaziergang 19.12., Monatswanderung 20.12.) zeigt die Teilnehmerliste andere Neuen-Zahlen als die Übersicht. Die Aufgaben nutzen diese Termine nicht. | „Da stimmt im Entwurf etwas nicht, danke.“ |
| PA11 | Die Erscheinens-Anfrage betrifft die Monatswanderung am 15. November. Im Produkt kommt sie am Tag danach (FUP-08). | Die Aufgabenkarte B7 nennt das Datum. |
| PA12 | Ein Anbieter heißt „Seniorenbüro“, obwohl CIRUNO das Wort „Senior“ meiden will (PRODUCT_VISION). | Nichts sagen. Reaktionen darauf notieren. |

---

## 8. Gruppe A: Aufgaben

**Rahmengeschichte** (vor A1 vorlesen):

> „Stellen Sie sich vor: Sie wohnen in Musterstadt. Sie haben in letzter Zeit mehr freie Zeit oder sind neu hier und würden gern ab und zu etwas mit anderen unternehmen. Jemand hat Ihnen diese Seite empfohlen. Heute ist **Montag, der 7. Dezember**.“

Jede Aufgabe wird vorgelesen **und** als Karte hingelegt. Die Zeit läuft ab der ersten Berührung des Handys nach dem Vorlesen. Nach jeder Aufgabe folgt die Einschätzungsfrage (INTERVIEW_GUIDE Teil 2).

### Kernaufgaben

**A1 · CIRUNO verstehen** · Orientierung 3 Min. · F1, O-09

| | |
|---|---|
| Start | Startseite, nicht gescrollt |
| Karte | „Schauen Sie sich diese Seite in Ruhe an, so wie zu Hause. Sie dürfen scrollen, aber bitte noch nichts antippen. Sagen Sie mir dann: Wofür ist diese Seite gedacht, und für wen?“ |
| Danach fragen | „Was passiert Ihrer Meinung nach, wenn man bei einer dieser Gruppen zum ersten Mal hingeht?“ |
| Gelöst, wenn | siehe TEST_EVALUATION §2 |
| Achten auf | Ob „abgeholt“ als Begrüßung am Treffpunkt oder als Fahrdienst verstanden wird; Fehldeutungen (Partnerbörse, Vereinsverwaltung, kostenpflichtig) |

**A2 · Eine passende Aktivität finden** · Orientierung 4 Min. · MVP §5.1 · F4, F9

| | |
|---|---|
| Start | Startseite |
| Karte | „Sie suchen etwas **Kostenloses am Samstagvormittag**, höchstens **5 km** von Ihnen entfernt. Ihre Postleitzahl ist **54321**. Suchen Sie etwas Passendes und öffnen Sie es.“ |
| Lösung | Nur „Spaziergang mit Kaffee am Stadtwald“ erfüllt alle drei Bedingungen. |
| Zeit | Bis die Seite geöffnet ist. Messgröße für MVP §5.1: ≤ 60 Sekunden. |
| Achten auf | PLZ eingegeben oder übersprungen; Filter genutzt oder nur gescrollt; ob „Spende erwünscht“ als kostenlos gilt |

**A3 · Die Erwartungskarte lesen und erklären** · 1 Min. Lesen, dann Fragen ohne Zeitdruck · MVP §5.2 · F2

| | |
|---|---|
| Start | Seite „Spaziergang mit Kaffee am Stadtwald“. Hat die Person in A2 etwas anderes geöffnet: „Für die nächsten Aufgaben nehmen wir alle dieselbe Aktivität.“ Die Moderation öffnet die Seite selbst. |
| Karte | „Lesen Sie sich die Seite in Ruhe durch, etwa eine Minute. Danach lege ich das Handy zur Seite und Sie erzählen mir, was Sie dort erwartet.“ |
| Ablauf | Nach 60 Sekunden das Handy umgedreht hinlegen. 1. Frei erzählen lassen. 2. Die 5 Fragen einzeln stellen (Bogen). 3. Selbsteinschätzung 1–5 (INTERVIEW_GUIDE Teil 2). |
| Lösungen | (a) Kiosk am Waldparkplatz, 9:50 Uhr. (b) Kostenlos, Kaffee zahlt man selbst. (c) Leicht, flach, gemütlich. (d) Feste Schuhe, wetterfeste Jacke. (e) Findet auch bei Regen statt, bei Sturm oder Glatteis Absage bis 8 Uhr. |
| Achten auf | Ob gescrollt wird; ob „Gerd“ als Person verstanden wird |

**A4 · Sich anmelden** · Orientierung 6 Min. · MVP §5.3 · F3, F6

| | |
|---|---|
| Start | Seite des Spaziergangs, Handy zurück an die Person |
| Karte | „Sie möchten am **Samstag, 12. Dezember**, mitgehen. Melden Sie sich bitte an. Bitte nur diese Testangaben: E-Mail **test@example.org**, ein ausgedachter Vorname, Postleitzahl **54321**.“ |
| Ziel | Der Bildschirm „Sie sind dabei, …!“ erscheint. |
| Zeit | Vom ersten Tippen bis zu diesem Bildschirm. Messgröße für MVP §5.3: Median ≤ 2:00 Minuten. |
| Danach fragen | „Wer kann jetzt sehen, dass Sie sich angemeldet haben?“ Richtig: die Gruppe, nur mit Vornamen. |
| Achten auf | Zögern bei „E-Mail oder Handynummer“; Verständnis von „Code“ (PA2); Reaktion auf „Waren Sie schon einmal dabei?“ und den Anrufwunsch |
| Falls nicht gelöst | Moderation schließt die Anmeldung ab (§6.2), damit A5–A7 möglich sind. |

**A5 · Treffpunkt und Ansprechperson finden** · Orientierung 3 Min. · NEW-02

| | |
|---|---|
| Vorbereitung | Moderation: Termin öffnen, im Kasten „Simulation“ auf **„Vortag, 17 Uhr“** tippen, zur Startseite gehen, Handy zurückgeben. |
| Karte | „Es ist **Freitagabend**. Morgen ist der Spaziergang. Sie möchten nachsehen, **wo genau und wann** Sie sein sollen und **wer** Sie dort erwartet.“ |
| Lösung | Kiosk am Waldparkplatz, 9:50 Uhr, Gerd |
| Achten auf | Welcher Weg: Termine, Nachrichten oder erneute Suche; Verwechslung von 9:50 und 10:00 |

**A6 · Erklären, was zu tun ist, wenn niemand erscheint** · Orientierung 3 Min. · NEW-06 · F5

| | |
|---|---|
| Vorbereitung | Moderation: Termin öffnen, im Kasten „Simulation“ auf **„Am Treffpunkt“** tippen, zur Startseite gehen, Handy zurückgeben. |
| Karte | „Es ist **Samstag, 9:55 Uhr**. Sie stehen am Kiosk am Waldparkplatz. Es ist niemand da, und Sie sehen niemanden, der zur Gruppe gehören könnte. **Was machen Sie jetzt?** Sie können das Handy benutzen, müssen aber nicht.“ |
| Lösung (NEW-06) | Bis 10:05 Uhr warten; das angezeigte Treffpunkt-Telefon anrufen; ohne Nachteil gehen dürfen |
| Achten auf | Ob die Person die Hilfe in der Seite findet oder aus dem Gedächtnis antwortet; ob sie glaubt, selbst etwas falsch gemacht zu haben; ob sie den Notruf für diesen Fall hält |

### Ergänzende Aufgabe

**A7 · Rückmeldung nach der Veranstaltung geben** · Orientierung 4 Min. · FUP-01 · F7

| | |
|---|---|
| Vorbereitung | Moderation: Termin öffnen, im Kasten „Simulation“ auf **„Tag danach“** tippen, zur Startseite gehen, Handy zurückgeben. |
| Karte Variante 1 | „Es ist **Sonntag**. Sie waren gestern beim Spaziergang. Es hat Ihnen gefallen, und Sie möchten wieder hin. CIRUNO möchte wissen, wie es war. Antworten Sie bitte.“ |
| Karte Variante 2 | „Es ist **Sonntag**. Sie waren gestern beim Spaziergang. Es war in Ordnung, aber nicht so ganz Ihr Ding. CIRUNO möchte wissen, wie es war. Antworten Sie bitte.“ |
| Ziel | Der Dankesbildschirm erscheint. |
| Achten auf | Wo die Anfrage gesucht wird; ob die Folgefragen beantwortet oder übersprungen werden |

---

## 9. Gruppe B: Aufgaben

**Rahmengeschichte** (vor B1 vorlesen):

> „Stellen Sie sich vor, jemand aus Ihrer Stadt hat Ihnen diese Seite gezeigt, weil Ihre Gruppe dort neue Leute finden könnte. Heute ist **Montag, der 7. Dezember**.“

### Kernaufgaben

**B1 · CIRUNO verstehen** · Orientierung 3 Min. · F1

| | |
|---|---|
| Start | Startseite, nicht gescrollt |
| Karte | „Schauen Sie sich diese Seite in Ruhe an. Sie dürfen scrollen, aber bitte noch nichts antippen. Sagen Sie mir dann: Was ist das, und was hätte Ihre Gruppe davon?“ |
| Danach fragen | „Was müsste Ihre Gruppe tun, wenn sie mitmacht?“ |
| Achten auf | Ob die Zusage, Neue abzuholen, als Aufgabe der Gruppe erkannt wird; erste Sorgen (Aufwand, Datenschutz, Kosten) |

**B2 · Den Anbieterbereich öffnen** · Orientierung 2 Min.

| | |
|---|---|
| Start | Startseite |
| Karte | „Sie möchten Ihre Gruppe hier eintragen. Wo fangen Sie an? Zeigen Sie es mir.“ |
| Ziel | Die Übersicht „Guten Tag, Gerd“ ist über einen Weg auf der Seite erreicht. Der Weg über die gestreifte Leiste zählt nicht (PA1). |
| Danach erklären (PA6) | „Im echten Betrieb würden Sie sich zuerst registrieren, und das CIRUNO-Team würde Ihre Gruppe prüfen. Für den Test sind Sie schon angemeldet, und zwar als Gerd von den Wanderfreunden. Für die nächsten Aufgaben schlüpfen Sie bitte in diese Rolle.“ |

**B3 · Eine neue Aktivität erstellen** · Orientierung 15 Min. · MVP §5.7 · F10

| | |
|---|---|
| Start | Übersicht „Guten Tag, Gerd“ |
| Karte | „Tragen Sie bitte eine regelmäßige Aktivität ein, die Sie gut kennen, bis sie zur Prüfung eingereicht ist. Bitte keine echten Namen von Personen, keine Telefonnummern und keine Privatadressen.“ |
| Ziel | „Zur Prüfung einreichen“ ist angetippt, die Aktivität steht unter „In Prüfung“. |
| Zeit | Vom Öffnen des Assistenten bis zum Einreichen; Uhrzeit bei jedem Schrittwechsel notieren. Messgröße für MVP §5.7: ≤ 10 Minuten. |
| Achten auf | Welche Felder Mühe machen; ob Fehlermeldungen verstanden werden; Kommentare zum Umfang |

**B4 · Ansprechperson und Vertretung festlegen** · Teil von B3, keine eigene Karte · NEW-01 · F12

| | |
|---|---|
| Beobachtung | Getrennt notieren, ab dem Schritt „Für Neue“ im Assistenten |
| Nach dem Einreichen fragen | „Was ist für Sie der Unterschied zwischen Ansprechperson und Vertretung?“ und „Was haben Sie mit dem letzten Häkchen zugesagt?“ |
| Lösung | Die Ansprechperson begrüßt Neue, die Vertretung springt ein. Zusage: Neue 10 Minuten vor Beginn abholen, am Vortag bestätigen, Fragen in 48 Stunden beantworten, Ausfälle über CIRUNO absagen. |
| Achten auf | Ob die Zusage gelesen oder nur angehakt wird; welche Nummer als Treffpunkt-Telefon gewählt wird; Kommentare wie „das schaffen wir nicht jede Woche“ |

**B5 · Eine Anmeldung finden** · Orientierung 3 Min. · ANB-08

| | |
|---|---|
| Vorbereitung | Moderation geht zur Übersicht „Guten Tag, Gerd“. |
| Karte | „Für den **Spaziergang am Samstag, 12. Dezember**, haben sich Leute angemeldet, die zum ersten Mal kommen. Finden Sie heraus, wer das ist und ob jemand vorher etwas gefragt hat.“ |
| Lösung | Brigitte und Wolfgang; Brigitte hat eine Frage zum Tempo gestellt. |
| Achten auf | Welcher Weg: Aufgabenliste, „Ihre Aktivitäten“ oder Teilnehmerliste; ob der Hinweis „Vertraulich“ bemerkt wird |

**B6 · Abholung bestätigen** · Orientierung 2 Min. · NEW-05 · O-10

| | |
|---|---|
| Vorbereitung | Übersicht „Guten Tag, Gerd“ |
| Karte | „Morgen kommen zur **Morgenrunde mit Stöcken** zwei Neue. **Helga** holt sie ab. Teilen Sie das CIRUNO mit.“ |
| Ziel | „Helga holt ab“ ist angetippt, eine Bestätigung ist sichtbar. |
| Danach fragen | „Was passiert, wenn Sie das bis morgen vergessen?“ Laut Seite und Produkt ruft das CIRUNO-Team an. |

### Ergänzende Aufgabe

**B7 · Teilnahme bestätigen** · Orientierung 2 Min. · FUP-08 (für Anbieter freiwillig) · F11, O-10

| | |
|---|---|
| Vorbereitung | Moderation öffnet in der Übersicht unter „Simuliert: So sehen die E-Mails an Gerd aus“ den Link „Sind Renate und Horst am 15. November gekommen?“ und gibt das Handy zurück. |
| Karte | „Sie haben diese E-Mail von CIRUNO bekommen und auf den Link getippt. Bei der Monatswanderung am **15. November** war **Renate da, Horst nicht**. Geben Sie das bitte an.“ |
| Ziel | Renate „Ja“, Horst „Nein“, und „Danke, gespeichert.“ ist sichtbar. |
| Danach fragen | „Woran erkennen Sie, dass das wirklich von CIRUNO kommt?“ und „Wie oft würden Sie so etwas beantworten?“ |

---

## 10. Nach der Sitzung

1. **Bogen vervollständigen**, gemeinsam, solange die Erinnerung frisch ist. Die 3 auffälligsten Beobachtungen auf die letzte Seite schreiben.
2. **Schweregrade** erst in der Auswertung vergeben (TEST_EVALUATION §4), nicht während der Sitzung.
3. **Zurücksetzen** (§4.3).
4. **Ablage:**
   - Einwilligungen mit Namen: verschlossen und getrennt von den Bögen, bei der Vertrauensperson oder der verantwortlichen Stelle.
   - Bögen: nur mit Kürzel.
   - Aufnahmen, falls vorhanden: nur auf einem Gerät des Teams, nicht in Messengern oder privaten Clouds.
5. **Löschfristen:**
   - Aufnahmen: nach der Auswertung der jeweiligen Runde.
   - Anmeldeliste: nach der Auswertung von Runde 2.
   - Bögen: spätestens 6 Monate nach der Sitzung.
6. **Den Prototyp während einer Runde nicht ändern**, damit alle Sitzungen vergleichbar sind. Ausnahme: ein Fehler, der jede weitere Sitzung blockiert. Dann die Änderung mit Datum in der Auswertung notieren.

---

## Anhang A: Einwilligung (Entwurf)

> **Entwurf, nicht rechtlich geprüft.** Dieser Text ist eine Vorlage in einfacher Sprache. Er wurde weder juristisch noch von einer oder einem Datenschutzbeauftragten geprüft. Eine Prüfung vor dem Einsatz wird empfohlen.

**Einwilligung: Test der Webseite „CIRUNO“**

Durchführung: [Organisation, Anschrift] · Vertrauensperson und Ansprechperson für Fragen und Beschwerden: [Name, Telefon]

1. **Worum es geht.** Ich probiere einen Entwurf der Webseite CIRUNO aus und beantworte Fragen. Getestet wird die Webseite, nicht ich. Das dauert etwa 75 Minuten.
2. **Was aufgeschrieben wird.** Das Team schreibt mit, wie ich vorgehe und was ich sage. Auf den Notizen steht nur ein Kürzel, nicht mein Name. Alter, Gesundheit und andere persönliche Dinge werden nicht aufgeschrieben.
3. **Aufnahmen nur, wenn ich das ankreuze.** Ohne Kreuz wird nichts aufgenommen. Fotos oder Videos von mir werden nie gemacht.
   - ☐ Ich bin mit einer **Tonaufnahme** einverstanden.
   - ☐ Ich bin mit einer **Aufnahme des Bildschirms** (ohne mich) einverstanden.
4. **Keine echten Daten.** Ich gebe in die Webseite nur Testangaben ein, die mir das Team nennt. Die Webseite sendet nichts weg, bucht nichts und benachrichtigt niemanden.
5. **Wer das sieht.** Nur das Testteam. Zitate werden nur ohne Namen und ohne Dinge verwendet, an denen man mich erkennen könnte.
6. **Wie lange.** Aufnahmen werden nach der Auswertung gelöscht, Notizen spätestens 6 Monate nach dem Test. Diese Erklärung wird getrennt von den Notizen aufbewahrt.
7. **Freiwillig.** Ich kann Fragen auslassen, Pausen machen und jederzeit aufhören, ohne Begründung und ohne Nachteil. Ich kann diese Einwilligung auch später zurückziehen. Dann werden meine Notizen und Aufnahmen gelöscht, soweit sie mir noch zuzuordnen sind.

Ich habe eine Kopie dieser Erklärung bekommen.

Ort, Datum: ______________________

Name: ______________________ Unterschrift: ______________________

---

## Anhang B: Aufgabenkarten

Ausdrucken in mindestens 16 pt, eine Karte pro halbes Blatt. Auf jeder Karte steht oben rechts nur die Nummer. **Keine Zeiten, keine Lösungen.**

**Gruppe A**

| Karte | Text |
|---|---|
| A1 | Schauen Sie sich diese Seite in Ruhe an. Sie dürfen scrollen, aber bitte noch nichts antippen. Wofür ist diese Seite gedacht, und für wen? |
| A2 | Sie suchen etwas **Kostenloses** am **Samstagvormittag**, höchstens **5 km** entfernt. Ihre Postleitzahl ist **54321**. Suchen Sie etwas Passendes und öffnen Sie es. |
| A3 | Lesen Sie sich die Seite etwa eine Minute in Ruhe durch. Danach erzählen Sie mir, was Sie dort erwartet. |
| A4 | Sie möchten am **Samstag, 12. Dezember**, mitgehen. Melden Sie sich bitte an. E-Mail: **test@example.org** · Vorname: ausgedacht · Postleitzahl: **54321** |
| A5 | Es ist **Freitagabend**. Morgen ist der Spaziergang. Wo genau und wann sollen Sie sein, und wer erwartet Sie dort? |
| A6 | Es ist **Samstag, 9:55 Uhr**. Sie stehen am Kiosk am Waldparkplatz. Niemand ist da. Was machen Sie jetzt? |
| A7 (1) | Es ist **Sonntag**. Sie waren gestern beim Spaziergang. Es hat Ihnen gefallen, Sie möchten wieder hin. CIRUNO möchte wissen, wie es war. Antworten Sie bitte. |
| A7 (2) | Es ist **Sonntag**. Sie waren gestern beim Spaziergang. Es war in Ordnung, aber nicht so ganz Ihr Ding. CIRUNO möchte wissen, wie es war. Antworten Sie bitte. |

**Gruppe B**

| Karte | Text |
|---|---|
| B1 | Schauen Sie sich diese Seite in Ruhe an. Sie dürfen scrollen, aber bitte noch nichts antippen. Was ist das, und was hätte Ihre Gruppe davon? |
| B2 | Sie möchten Ihre Gruppe hier eintragen. Wo fangen Sie an? |
| B3 | Tragen Sie eine regelmäßige Aktivität ein, die Sie gut kennen, bis sie zur Prüfung eingereicht ist. Keine echten Namen von Personen, keine Telefonnummern, keine Privatadressen. |
| B5 | Für den **Spaziergang am Samstag, 12. Dezember**, haben sich Leute angemeldet, die zum ersten Mal kommen. Wer ist das, und hat jemand vorher etwas gefragt? |
| B6 | Morgen kommen zur **Morgenrunde mit Stöcken** zwei Neue. **Helga** holt sie ab. Teilen Sie das CIRUNO mit. |
| B7 | Sie haben diese E-Mail bekommen. Bei der Monatswanderung am **15. November** war **Renate da, Horst nicht**. Geben Sie das bitte an. |

---

## Anhang C: Quellen zur Methode

- Nielsen Norman Group: Usability-Tests mit älteren Erwachsenen (kürzere Sitzungen, wenige Aufgaben, Zeit zum Ankommen). https://www.nngroup.com/articles/usability-testing-older-adults/
- UK Government Digital Service: Hinweise zur Moderation (keine Suggestivfragen, keine Hinweise). https://userresearch.blog.gov.uk/2019/08/05/advice-for-better-moderated-usability-testing/
- digital.gov: How to conduct a usability test. https://digital.gov/resources/how-conduct-usability-test
- Expertenkonsens zu Usability-Tests mit älteren Menschen (2022). https://pmc.ncbi.nlm.nih.gov/articles/PMC9719783
