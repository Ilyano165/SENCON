# SENCON: Nutzerabläufe

**Stand:** 7. Dezember 2026 · **Version 2**
IDs verweisen auf [PRODUCT_REQUIREMENTS](PRODUCT_REQUIREMENTS.md) (Begriffe in §1) und [SAFETY_AND_TRUST](SAFETY_AND_TRUST.md).
Kennzeichnung: **[A]** Annahme · **[H]** Hypothese · **[E]** Entscheidung · ⚙ automatisiert · ✋ manuell (Community-Team oder Anbieter)

**Beispiel:** *Monika, 63*, seit drei Monaten im Ruhestand, vor einem Jahr nach Musterstadt gezogen. Sie nutzt WhatsApp täglich. Ihre Tochter schickt ihr einen SENCON-Link.

---

## Überblick

```
Link · Wochenübersicht · Aushang/QR · Telefon
        │
        ▼
UF-03 Entdecken ─► UF-04 Informieren ─► UF-05 Anmelden ─► UF-06 Nicht allein / UF-07 Fragen, Anruf
  (ohne Konto)       (ohne Konto)       (Konto: UF-01,         │
                                         danach UF-02)         ▼
                         UF-08 Teilnehmen (Treffpunkt, Abholung) ─► UF-09 Nachbereitung (Tag+1, Tag+21) ─► UF-10 Nächste Aktivität
```

**Grundsätze [E]:**
1. Kein Konto vor dem ersten „Ich komme“.
2. Alle wiederkehrenden Handlungen gehen mit einem Tipp aus E-Mail oder SMS.
3. Der erste Besuch hat **einen** Standardweg (Neuen-Treffpunkt) und zwei Sicherheitsnetze (Frage, Anruf).
4. Personen sehen einander im Pilot digital nicht. Kennenlernen passiert vor Ort.

---

## UF-01: Neue Person registriert sich

**Auslöser:** „Ich komme“ auf einer Aktivitätsseite.

| Schritt | Bildschirm | Details |
|---|---|---|
| 1 | „Wie dürfen wir Sie erreichen?“ | E-Mail **oder** deutsche Mobilnummer. „Dafür senden wir Bestätigung und Erinnerung. Keine Werbung.“ |
| 2 | Code eingeben ⚙ | 6 Ziffern; SMS-Code wird auf dem Smartphone automatisch vorgeschlagen. „Code nicht erhalten?“ nach 30 s. |
| 3 | „Wie heißen Sie, und wo wohnen Sie ungefähr?“ | Vorname; PLZ oder Stadtteil; Checkbox 18+ und Gemeinschaftsregeln (5 Punkte) |
| 4 | → UF-05 | Der gewählte Termin bleibt erhalten. |

**Fehlerfälle:** Bekannte Adresse → normaler Login ohne Hinweis. 5 falsche Codes → 15 Min. Sperre + Team-Telefon. Ausländische Nummer → „Bitte E-Mail-Adresse verwenden“.

**Alternative ✋ (OPS-10):** Monikas Nachbar ruft das Team-Telefon an. Das Team erklärt kurz, holt die mündliche Einwilligung ein (dokumentiert), legt das Konto mit Vorname, Mobilnummer und PLZ an und meldet ihn an. Bestätigung und Erinnerung kommen per SMS.

## UF-02: Interessen und Zeiten angeben

**Auslöser:** Einmalig nach der ersten Anmeldung im Bestätigungsbildschirm („Möchten Sie passende Vorschläge?“) oder über „Meine Vorlieben“.

| Schritt | Inhalt |
|---|---|
| 1 | „Was machen Sie gern, oder was wollten Sie schon immer mal ausprobieren?“ 12 Kacheln, Mehrfachauswahl, „Überspringen“ |
| 2 | „Wann haben Sie meistens Zeit?“ vormittags / nachmittags / abends / Wochenende |
| 3 | „Ist Ihnen etwas besonders wichtig?“ stufenlos / Sitzmöglichkeit / gut mit Bus und Bahn |
| 4 | „Möchten Sie jeden Donnerstag 5 Vorschläge per E-Mail?“ **[Ja, gern]** / **[Nein danke]** (nichts vorausgewählt, NOT-07) |

**Standort:** Nur PLZ/Stadtteil wird gespeichert. „Aktuellen Standort verwenden“ dient nur der jeweiligen Suche.

## UF-03: Person entdeckt eine Aktivität

| Schritt | Was Monika sieht und tut |
|---|---|
| 1 | Startseite „Diese Woche in Ihrer Nähe“: *Heute & morgen*, *Jede Woche wieder* |
| 2 | Drei Hauptfilter: **Wann**, **Entfernung**, **Interesse**; darunter „Mehr Filter“ |
| 3 | Kachel: „Spaziergang & Kaffee am Stadtsee · Sa 10:00 · 1,8 km · kostenlos · leicht · 2 Neue angemeldet“ |
| 4 | Öffnen oder Merken |

Jede Aktivität im Pilot heißt Neue willkommen (D-05). Deshalb gibt es kein eigenes Kennzeichen und keinen eigenen Filter dafür; das Versprechen steht einmal oben auf der Startseite: „**Überall hier werden Neue erwartet und am Treffpunkt abgeholt.**“

## UF-04: Person informiert sich

| Bereich (feste Reihenfolge) | Inhalt |
|---|---|
| Kopf | Titel · „Wanderfreunde Musterstadt e. V. ✓ verifiziert“ · nächster Termin · Ort + Route · kostenlos · **Ich komme** |
| Erwartungskarte | Was passiert · Ablauf · 2 h · leicht · 8–15 Personen · meist 60–75 · feste Schuhe · stufenlos · Bus 7, 150 m · bei Regen: findet statt |
| Für Neue | Gerd, Wanderwart (Foto) · Treffpunkt „Kiosk am Haupteingang, 9:50“ (Foto) · **Frage stellen** |
| Wer kommt | „6 über SENCON angemeldet, davon 2 zum ersten Mal“ |
| Weitere Termine | die nächsten 6 Samstage |
| Beschreibung, Fotos | frei |
| Fuß | Angaben bestätigt am … · Teilen · Kalender · Problem melden |

## UF-05: Person meldet sich an

| Schritt | Bildschirm | Details |
|---|---|---|
| 1 | „Ich komme“ | Ohne Konto → UF-01 |
| 2 | **Ein Anmeldebildschirm** | „Samstag, 12.12., 10:00“ · „Waren Sie schon einmal dabei?“ **Nein** (Standard) / Ja · „Ich bringe jemanden mit: 0/1/2“ · ☐ „Ich hätte vorher gern einen kurzen Anruf“ · Feld „Frage an Gerd (optional)“ · **[Verbindlich anmelden]** |
| 3 | Bestätigung ⚙ | „Sie sind dabei!“ + E-Mail/SMS (NOT-01). Bei Erstbesuch mit Block „**Ihr erster Besuch**“ (NEW-02). Danach einmalig UF-02. |

**Ausgebucht:** „Benachrichtigen, wenn ein Platz frei wird“ (REG-03). Alle Vorgemerkten erhalten die Nachricht gleichzeitig.

## UF-06: Person möchte nicht allein hingehen

Im Pilot gibt es dafür keinen eigenen Auswahlschritt mehr **[E, D-06]**. Jeder Erstbesuch bekommt automatisch die Abholung am Treffpunkt.

| Was Monika erlebt | Wer handelt |
|---|---|
| Bestätigung: „**Gerd erwartet Sie um 9:50 am Kiosk am Haupteingang.** Er weiß, dass Sie zum ersten Mal kommen. Weitere Neue werden ebenfalls dort abgeholt.“ Foto von Gerd und vom Treffpunkt. | ⚙ |
| Gerd sieht Monika in seiner Liste mit „Erstbesuch“. | ⚙ |
| Am Vortag bestätigt der Verein, wer abholt (NEW-05). | ✋ Anbieter, ⚙ Erinnerung, ✋ Team bei fehlender Bestätigung |
| Wer zusätzlich Sicherheit möchte: Vorab-Anruf oder Frage (UF-07) | ✋ |

**Warum keine Vermittlung zu zweit:** Alle Neuen eines Termins treffen sich ohnehin am Treffpunkt. Die Vermittlung vorher würde Kontaktdaten zwischen Fremden austauschen und viel Teamzeit kosten, mit unbelegtem Zusatznutzen (D-07).

## UF-07: Fragen und Vorab-Anruf

### UF-07a: Frage stellen
1. „Frage stellen“ → Textfeld (max. 500 Zeichen) + Vorschläge zum Antippen („Wie schnell wird gegangen?“, „Kann ich erst mal zuschauen?“, „Gibt es eine Toilette?“).
2. ⚙ E-Mail an den Anbieter; Antwort über einen Link ohne Login. Der Anbieter sieht nur den Vornamen.
3. ⚙ Prüfung der Antwort auf Links, IBAN und Zahlungsaufforderungen (SAF-21); nur bei Treffer vorher Freigabe durch das Team.
4. ⚙ Monika erhält die Antwort per E-Mail bzw. SMS und unter „Meine Termine“.
5. ⚙ Nach 48 h ohne Antwort bzw. bei Fragen weniger als 48 h vor dem Termin sofort: Kopie an das Team ✋ (OPS-04).

### UF-07b: Vorab-Anruf
1. Monika setzt bei der Anmeldung das Häkchen und bestätigt: „Die Wanderfreunde dürfen mich einmal unter dieser Nummer anrufen.“
2. ⚙ Der Wunsch erscheint in der Tagesliste des Teams und, falls der Anbieter Anrufe übernimmt, in Gerds Teilnehmerliste mit Nummer (bis zum Termin, protokolliert).
3. ✋ Anruf bis spätestens 24 h vor dem Termin; Status „erledigt“ oder „nicht erreicht“.
4. ⚙ Bei „nicht erreicht“: Nachricht an Monika mit dem Team-Telefon (NOT-04).

## UF-08: Person nimmt teil

| Zeitpunkt | Was passiert |
|---|---|
| Vortag 10:00 | ⚙ Abholbestätigung an den Anbieter: „Morgen kommen 2 Neue (Monika, Ingrid). Wer holt sie ab? [Gerd] [Helga] [Termin fällt aus]“ (NEW-05) |
| Vortag 15:00 | ✋ Ohne Bestätigung: Team ruft beim Anbieter an. |
| Vortag 17:00 | ⚙ Erinnerung an Monika: „Morgen 10:00 Spaziergang am Stadtsee. **Gerd erwartet Sie um 9:50 am Kiosk** (Fotos). Findet auch bei Regen statt. Feste Schuhe. Bus 7 bis Seestraße. **Niemand da?** Warten Sie bis 10:05 und rufen Sie dann [Treffpunkt-Telefon] an. Doch verhindert? [Abmelden]“. Falls die Abholung nicht bestätigt ist: Hinweis gemäß NEW-05. |
| Termintag | „Ihr erster Besuch“ in „Meine Termine“: Fotos, Uhrzeit, Route, „Niemand da?“-Ablauf, Notruf-Hinweis |
| 9:50 | ✋ Gerd holt Monika und Ingrid am Kiosk ab; die beiden lernen sich dort kennen. |
| Während des Termins | Keine App-Interaktion vorgesehen, kein Check-in. |
| Niemand da | Monika folgt dem „Niemand da?“-Ablauf (NEW-06). In der Nachbereitung meldet sie „nicht abgeholt“ → Team ruft am nächsten Werktag an (SAFETY §6.3). |
| Kurzfristige Absage des Anbieters | ⚙ E-Mail + SMS sofort (NOT-03) |

## UF-09: Nachbereitung

**Tag + 1, 10:00** ⚙ (FUP-01), Antwort mit einem Tipp aus E-Mail bzw. SMS:

> „Wie war der Spaziergang am Stadtsee?“ [War da, komme wieder] [War da, war nicht meins] [War nicht da]

| Antwort | Folgebildschirm (jeweils max. 2 kurze Fragen, alle optional) |
|---|---|
| Komme wieder | „Nächster Termin: Sa 19.12., 10:00 **[Wieder dabei]**“ → „Wurden Sie am Treffpunkt abgeholt?“ ja/nein (FUP-03) → „Haben Sie jemanden kennengelernt, den Sie gern wiedersehen würden?“ (FUP-04) |
| War nicht meins | „Woran lag’s?“ (optional) → 2 Alternativen → „Wurden Sie abgeholt?“ |
| War nicht da | „Kein Problem. Nächster Termin am …“ |
| Immer, klein unten | „Etwas ist vorgefallen?“ → Meldung (SAFETY §6.1) |

**Parallel Tag + 1** ⚙ an den Anbieter (FUP-08): „Sind diese Neuen gekommen? Monika [ja] [nein] · Ingrid [ja] [nein]“.

**Tag + 21** ⚙ (FUP-07), nur nach Erstbesuch: „Waren Sie seit Ihrem ersten Besuch wieder bei den Wanderfreunden?“ [Ja, mehrmals] [Ja, einmal] [Nein] → bei *Nein*: 2 Vorschläge.

## UF-10: Weitere Aktivität finden

| Weg | Inhalt |
|---|---|
| Aus der Nachbereitung | „Wieder dabei“ oder 2 Alternativen |
| Wochenübersicht (Opt-in) | eigene Termine + 5 Vorschläge, davon mindestens 1 aus einer anderen gewählten Interessenkategorie |
| Aktivitätsseite | „Ähnliche Aktivitäten“ |

---

## UF-A: Anbieter

**Beispiel:** *Gerd, 68*, Wanderwart der Wanderfreunde Musterstadt e. V. (34 Mitglieder, Durchschnittsalter 71). Bisher: WhatsApp-Gruppe und Aushang.

### UF-A1: Gewinnung und Verifizierung

| Schritt | Wer | Was |
|---|---|---|
| 1 | ✋ Team | Persönliche Ansprache: „Wir bringen Ihnen neue Leute. Sie tragen einmal Ihre Termine ein, holen Neue am Treffpunkt ab und bestätigen am Vortag mit einem Klick, wer abholt.“ |
| 2 | Gerd oder Team | Registrierung (ANB-01), Gerd wird verantwortliche Person |
| 3 | ✋ Team | Verifizierung: Vereinsregister + Rückruf beim Vorstand über eine unabhängig ermittelte Nummer (SAFETY §4.1) |
| 4 | Gerd | Benennt sich selbst als Ansprechperson und Helga als Vertretung, bestätigt per Link (SAF-30) |
| 5 | ✋ Team | 20-Minuten-Briefing für Gerd und Helga (SAF-32) |
| 6 | ⚙ | Freischaltung; Willkommens-E-Mail mit einer Seite „So läuft es für Sie“ |

### UF-A2: Aktivität anlegen

| Schritt | Inhalt |
|---|---|
| 1 Grundlagen | Titel, 1–2 Kategorien, Ort (Adresse), Fotos |
| 2 Erwartungskarte | Pflichtfelder mit Beispieltexten, Live-Vorschau |
| 3 Termine | einmalig / wöchentlich / 14-täglich / monatlich, Ausnahmen, optional Plätze |
| 4 Für Neue | Ansprechperson + Vertretung auswählen, Treffpunkt (Text + Foto), Treffpunkt-Telefon (Diensttelefon oder Nummer mit Zustimmung), „Wir übernehmen Vorab-Anrufe“ ja/nein, NW-Zusage bestätigen |
| 5 Einreichen | In den ersten 8 Wochen: „Wird innerhalb von 2 Werktagen geprüft“ ✋ |

**Alternative ✋:** Das Team trägt ein → Gerd erhält eine Vorschau → [Passt, veröffentlichen] / [Korrektur].

### UF-A3: Laufender Betrieb

| Ereignis | Was Gerd bekommt bzw. tut | Aufwand (Ziel) |
|---|---|---|
| Neue Anmeldungen | ⚙ Sammel-E-Mail 18 Uhr | lesen |
| Frage | ⚙ E-Mail → Antwort per Link | 2 Min. |
| Anrufwunsch (falls übernommen) | ⚙ E-Mail mit Nummer → Anruf | 5–10 Min. |
| Vortag, wenn Neue kommen | ⚙ Abholbestätigung → 1 Klick | 10 s |
| Vor dem Termin | Liste drucken oder am Telefon ansehen | 1 Min. |
| Termin fällt aus | Termin absagen → Grund | 1 Min. |
| Tag + 1 | ⚙ Erscheinensbestätigung → 1 Klick pro Neuer/Neuem (optional) | 20 s |
| Alle 6 Wochen | ⚙ „Läuft das noch so?“ → 1 Klick | 10 s |
| Ort ändern | Änderung → Prüfung durch das Team vor Veröffentlichung | 2 Werktage |

### UF-A4: Ende und Wechsel
Aktivität beenden → sofort unsichtbar, Absage an Angemeldete. Neue verantwortliche Person → ✋ Team prüft und bestätigt mit dem Vorstand.

---

## UF-T: Arbeitsablauf des Community-Teams (Pilot) ✋

| Wann | Aufgabe |
|---|---|
| Täglich 9:00 | Tagesliste (OPS-04): Anrufwünsche, eskalierte Fragen, Meldungen, „nicht abgeholt“ |
| Täglich 15:00 | Fehlende Abholbestätigungen für morgen → Anrufe |
| Täglich | Prüfwarteschlange (neue Anbieter, Aktivitäten, Ortsänderungen) |
| Montag | Abgelaufene Aktualitätsbestätigungen nachtelefonieren |
| Di/Mi | Anbieterakquise, Briefings |
| Donnerstag | Stichprobe Wochenübersicht, Kennzahlen, Zeiterfassung (OPS-09) |
| Wochenende | Rufbereitschaft für sicherheitsrelevante Meldungen (geteilt) |
| Monatlich | Offline-Treffen „SENCON vor Ort“, Feedbackrunde mit Anbietern |

---

## Benachrichtigungsplan

Regeln: [PRODUCT_REQUIREMENTS §5.9](PRODUCT_REQUIREMENTS.md#59-benachrichtigungen). Ruhefenster 20–8 Uhr.

**An Personen**

| Nachricht | Zeitpunkt | Kanal | Abbestellbar |
|---|---|---|---|
| Anmeldebestätigung inklusive „Ihr erster Besuch“ (NOT-01) | sofort | Anmeldeweg (E-Mail oder SMS) | nein |
| Erinnerung (NOT-02) | Vortag 17 Uhr (Beginn vor 13 Uhr) / Termintag 9 Uhr (ab 13 Uhr) | Anmeldeweg; SMS zusätzlich wählbar | Kanal wählbar |
| Änderung/Absage (NOT-03) | sofort; < 48 h + SMS | E-Mail (+ SMS) | nein |
| Antwort auf Frage, Anruf nicht erreicht (NOT-04) | sofort (außerhalb des Ruhefensters) | Anmeldeweg | nein |
| Platz frei (NOT-05) | sofort | Anmeldeweg | nein |
| Nachbereitung (NOT-06) | Tag + 1, 10 Uhr; Tag + 21, 10 Uhr (nur Erstbesuch) | Anmeldeweg | ja |
| Wochenübersicht (NOT-07) | Donnerstag 16 Uhr [H] | E-Mail | ja (Opt-in) |

**An Anbieter**

| Nachricht | Zeitpunkt |
|---|---|
| Neue Anmeldungen (Sammel-E-Mail) | täglich 18 Uhr, nur bei Neuigkeiten |
| Frage, Anrufwunsch | sofort |
| Abholbestätigung | Vortag 10 Uhr (Montagstermine: Samstag 10 Uhr), nur wenn Neue angemeldet sind |
| Erscheinensbestätigung | Tag + 1, 10 Uhr, nur wenn Neue angemeldet waren |
| Aktualitätsprüfung | alle 6 Wochen pro Aktivität |
