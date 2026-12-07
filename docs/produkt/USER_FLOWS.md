# SENCON: Nutzerabläufe

**Stand:** 7. Dezember 2026
IDs in Klammern verweisen auf Anforderungen in [PRODUCT_REQUIREMENTS](PRODUCT_REQUIREMENTS.md). Begriffe sind dort in §1 definiert.
Kennzeichnung: **[A]** Annahme · **[H]** Hypothese · **[E]** Entscheidung · ⚙ automatisiert · ✋ manuell durch das Community-Team (P0)

**Beispielperson für die Abläufe:** *Monika, 63*, seit drei Monaten im Ruhestand, vor einem Jahr nach Musterstadt gezogen. Sie nutzt WhatsApp täglich. Ihre Tochter hat ihr einen SENCON-Link geschickt.

---

## Überblick: der Weg einer Person

```
Link / Wochenübersicht / Aushang
        │
        ▼
[UF-03 Entdecken] ──► [UF-04 Informieren] ──► [UF-05 Anmelden] ─┬─► [UF-06 Nicht allein] ─► [UF-07 Begleitung]
   (ohne Konto)          (ohne Konto)        (Konto entsteht:    │
                                              UF-01, UF-02)       │
                                                                  ▼
                                    [UF-08 Teilnehmen] ──► [UF-09 Nachbereitung] ──► [UF-10 Nächste Aktivität]
                                                                                              │
                                                                                              └──► wieder UF-05
```

**Grundsatzentscheidung [E]:** Registrierung (UF-01) und Interessen (UF-02) kommen **nicht** am Anfang. Erst der Wunsch, irgendwo hinzugehen, rechtfertigt ein Konto. Wer über einen geteilten Link kommt, sieht sofort die Aktivität und kein Registrierungsformular.

---

## UF-01: Neue Person registriert sich

**Auslöser:** Monika tippt auf einer Aktivitätsseite auf „Ich komme“ (ACC-02).

| Schritt | Bildschirm / Aktion | Details |
|---|---|---|
| 1 | **„Wie dürfen wir Sie erreichen?“** | Feld für E-Mail **oder** Mobilnummer (Umschalter). Hinweis: „Dafür senden wir Ihnen die Bestätigung und eine Erinnerung. Keine Werbung.“ |
| 2 | **Code eingeben** ⚙ | Sie erhält einen 6-stelligen Code (ACC-04). Auf dem Smartphone wird er aus der SMS automatisch vorgeschlagen. „Code nicht erhalten?“ führt nach 30 s zu: erneut senden / anderen Weg wählen. |
| 3 | **„Wie heißen Sie, und wo wohnen Sie ungefähr?“** | Vorname, PLZ oder Stadtteil (Auswahlliste der Pilotstadt). Checkbox 18+ und Gemeinschaftsregeln (Link öffnet eine Kurzfassung mit 5 Punkten). |
| 4 | → weiter mit **UF-05 Schritt 2** | Der Kontext (der gewählte Termin) bleibt erhalten. |

**Fehlerfälle:** E-Mail-Adresse bereits bekannt → normaler Login ohne Hinweis darauf, dass das Konto existiert (Schutz vor dem Ausforschen von Konten). Mehr als 5 falsche Codes → 15 Minuten Sperre, Hinweis auf den Hilfe-Kontakt.
**Akzeptanz:** höchstens 4 Bildschirme bis zur bestätigten Anmeldung (ACC-AK).

## UF-02: Interessen und Standort angeben

**Auslöser:** (a) direkt nach der ersten Anmeldung im Bestätigungsbildschirm: „Sollen wir Ihnen jede Woche passende Vorschläge schicken?“ oder (b) wenn eine Person ohne Link die Startseite öffnet.

| Schritt | Bildschirm | Details |
|---|---|---|
| 1 | **„Was machen Sie gern, oder was wollten Sie schon immer mal ausprobieren?“** | 12 große Kacheln mit Symbol und Wort (Katalog §7.2), Mehrfachauswahl, „Überspringen“ immer sichtbar |
| 2 | **„Wann haben Sie meistens Zeit?“** | vormittags / nachmittags / abends / am Wochenende (Mehrfachauswahl) |
| 3 | **„Gibt es etwas, das wir berücksichtigen sollen?“** (optional) | „Nur stufenlose Orte“, „Sitzmöglichkeit wichtig“, „Gut mit Bus und Bahn erreichbar“ (PRO-08) |
| 4 | **„Was trifft gerade auf Sie zu?“** (optional) | „Gerade in den Ruhestand gegangen“ · „Neu hier in der Gegend“ · „Möchte einfach Neues ausprobieren“ (PRO-05) |
| 5 | **Wochenübersicht** | „Jeden Donnerstag 5 Vorschläge per E-Mail?“ Ja / Nein (NOT-04) |
| ⚙ | Startseite „Diese Woche in deiner Nähe“ ist sofort personalisiert. | |

**Standort:** Die Ortung per GPS wird **nur** angeboten, nie verlangt („Aktuellen Standort verwenden“ für die Suche unterwegs, wird nicht gespeichert). Gespeichert wird nur PLZ bzw. Stadtteil **[E]**.
**Akzeptanz:** Alle Schritte lassen sich überspringen; das Überspringen verschlechtert die Startseite nicht unter den Stand von Gästen.

## UF-03: Person entdeckt eine Aktivität

**Einstiege:** (1) geteilter Link → direkt UF-04 · (2) Startseite · (3) Wochenübersicht · (4) QR-Code auf Aushang oder Flyer der Pilotstadt.

| Schritt | Was Monika sieht und tut |
|---|---|
| 1 | Startseite: „Diese Woche in Ihrer Nähe“, Abschnitte *Heute & morgen* / *Besonders gut für Neue* / *Jede Woche wieder* (DIS-01) |
| 2 | Filterchips oben: sie tippt „Wochenende“ und „bis 5 km“ (DIS-02). Ergebnis: 14 Termine. |
| 3 | Kachel: „**Spaziergang & Kaffee am Stadtsee** · Sa 10:00 · 1,8 km · kostenlos · leicht · 🟢 Neue willkommen · 2 Neue angemeldet“ (DIS-04) |
| 4 | Sie tippt „Merken“ (Herzsymbol) oder öffnet die Aktivität. |

**Akzeptanz:** siehe DIS-Akzeptanzkriterien (Aufgabe in 60 s).

## UF-04: Person informiert sich über die Aktivität

| Bereich (Reihenfolge fest) | Inhalt |
|---|---|
| Kopf | Titel, Anbieter „Wanderfreunde Musterstadt e. V. ✓ verifiziert“, nächster Termin, Ort + „Route“, kostenlos, 🟢 Neue willkommen, **„Ich komme“** |
| Erwartungskarte | Was passiert · Ablauf mit Uhrzeiten · Dauer 2 h · leicht („ebene Wege, Pausen möglich“) · meist 8–15 Personen · „meist 60–75“ · Mitbringen: festes Schuhwerk · stufenlos: ja · Bus 7 „Seestraße“ 150 m · bei Regen: findet statt |
| Für Neue | Ansprechperson „**Gerd**, Wanderwart“ mit Foto · Neuen-Treffpunkt „Am Kiosk am Haupteingang, 9:50“ mit Foto · **„Frage stellen“** |
| Wer kommt | „6 über SENCON angemeldet, davon 2 zum ersten Mal“; Namen und Fotos nur nach eigener Anmeldung und nur bei Freigabe der anderen (SOC-01) |
| Weitere Termine | Die nächsten 6 Samstage |
| Beschreibung, Fotos | Frei |
| Fuß | „Angaben bestätigt am 02.12.2026“ · Teilen · Kalender · Problem melden |

**Unsicherheitspfad:** Monika ist unsicher, ob sie das Tempo schafft → „Frage stellen“ → **UF-07a**.

## UF-05: Person meldet sich an

| Schritt | Bildschirm | Details |
|---|---|---|
| 1 | „Ich komme“ | Wenn kein Konto → UF-01, danach zurück hierher |
| 2 | **Termin bestätigen** | „Samstag, 12.12., 10:00, Spaziergang & Kaffee am Stadtsee“. Bei Serien: „Auch an den nächsten 4 Samstagen?“ (REG-01). „Ich bringe jemanden mit: 0 / 1 / 2“ (REG-05). |
| 3 | **„Möchten Sie das erste Mal nicht allein hingehen?“** (nur bei Erstbesuch und NW) | Drei Optionen + „Nein danke“ → UF-06 |
| 4 | **„Sollen die anderen Angemeldeten Sie sehen?“** | „Ja, mit Vorname (+ Foto, falls vorhanden)“ / „Nein“ (Standard). Erklärung: „Nur wer zum selben Termin angemeldet ist, sieht das. Sie können es jederzeit ändern.“ (SOC-01) Bei „Ja“ ohne bestätigte Mobilnummer: ein Zwischenschritt mit Code per SMS (SAF-06). |
| 5 | **Bestätigung** ⚙ | Bildschirm „Sie sind dabei!“ + E-Mail/SMS (NOT-01) mit Kalenderdatei. Danach einmalig: UF-02 anbieten. |

**Warteliste:** Wenn alle Plätze belegt sind, heißt die Schaltfläche „Auf die Warteliste“; das Nachrücken läuft automatisch (REG-03).

## UF-06: Person möchte nicht allein hingehen

**Auslöser:** Schritt 3 in UF-05 (oder später über „Meine Termine“ → „Doch lieber nicht allein?“).

| Option (NEW-02) | Was Monika danach erlebt | Wer handelt |
|---|---|---|
| **A: „Ich komme zum Neuen-Treffpunkt“** (vorausgewählt) | Bestätigung: „Gerd erwartet Sie um 9:50 am Kiosk am Haupteingang.“ Foto von Gerd und vom Treffpunkt in Bestätigung und Erinnerung. | ⚙ Information automatisch; Gerd sieht Monika in seiner Liste mit „zum ersten Mal · Treffpunkt“ (ANB-08). |
| **B: „Ich möchte mit anderen Neuen zusammen hingehen“** | „Wir melden uns bis spätestens Donnerstag 10 Uhr bei Ihnen.“ | ✋ Team, siehe UF-07b |
| **C: „Ich hätte gern vorher einen kurzen Anruf“** | „Wann passt es Ihnen?“ (Zeitfenster vormittags/nachmittags, Telefonnummer, falls noch nicht hinterlegt) | ✋ Ansprechperson oder Team, siehe UF-07c |

**Voraussetzung für B und C:** verifizierte Mobilnummer (SAF-06); falls nicht vorhanden, wird sie hier einmalig per Code bestätigt.

**Entscheidung [E]:** Weg A ist der Standard, weil er **ohne** Vermittlung funktioniert und auch für eine einzige Neue skaliert. B und C sind die Sicherheitsnetze für die, denen A nicht reicht. Ihr Anteil wird gemessen, und erst danach wird über eine Automatisierung entschieden (P1).

## UF-07: Person findet eine Begleitung oder einen Ansprechpartner

### UF-07a: Frage vorab stellen

1. „Frage stellen“ → Textfeld (max. 500 Zeichen) + Vorschläge zum Antippen: „Wie schnell wird gegangen?“, „Kann ich einfach mal schauen?“, „Gibt es eine Toilette?“
2. ⚙ Die Frage geht per E-Mail an Gerd (bzw. die hinterlegte Adresse des Anbieters). Gerd antwortet über einen Link, ohne Login (ANB-09). Monikas E-Mail-Adresse sieht er nicht.
3. ⚙ Monika bekommt die Antwort per E-Mail/SMS und unter „Meine Termine“.
4. ⚙ Nach 48 h ohne Antwort: Eskalation an das Team ✋. Das Team ruft beim Anbieter an oder antwortet selbst (NEW-04).

### UF-07b: Gemeinsam mit anderen Neuen (P0 manuell)

1. ⚙ Der Wunsch erscheint in der Team-Konsole: Termin, Vorname, Kontaktweg, Frist (Termin − 48 h) (OPS-04).
2. ✋ Das Team sieht, ob weitere Neue mit Wunsch B angemeldet sind.
   - **Ja:** Das Team ruft bzw. schreibt beide an: „Ingrid geht auch zum ersten Mal. Möchten Sie sich um 9:40 an der Bushaltestelle Seestraße treffen und gemeinsam rübergehen?“ Erst wenn **beide** zustimmen, erhalten beide Vorname + Treffpunkt. Telefonnummern werden nur auf ausdrücklichen Wunsch beider ausgetauscht.
   - **Nein (bis 48 h vorher):** Das Team bietet an: (1) Neuen-Treffpunkt mit dem Hinweis, dass Gerd Bescheid weiß, (2) einen SENCON-Lotsen, falls im Pilot verfügbar (NEW-07), (3) einen Termin später, an dem bereits andere Neue angemeldet sind.
3. ⚙ Status *vermittelt / nicht möglich* → Benachrichtigung an die Person (NOT-07), spätestens 24 h vorher.
4. ⚙ Wenn eine vermittelte Person absagt, werden die andere Person und das Team informiert (NEW-06).

**Sicherheitsregel [E]:** Gemeinsame Treffen vor dem Termin werden nur an **öffentlichen Orten in Sichtweite des Veranstaltungsortes** vorgeschlagen (Haltestelle, Eingang), nie an einer Privatadresse.

### UF-07c: Vorab-Anruf

1. ⚙ Der Wunsch erscheint beim Anbieter (Teilnehmerliste) **und** in der Team-Konsole.
2. ✋ Hat der Anbieter „Wir rufen selbst an“ hinterlegt, ruft die Ansprechperson an. Die Telefonnummer wird ihr nur für diesen Zweck angezeigt, nur bis zum Termin, und der Zugriff wird protokolliert. Sonst ruft das Team an.
3. ✋ Nach dem Anruf: Status „erledigt“ in der Konsole.

**Akzeptanz UF-07:** siehe NEW-Akzeptanzkriterien (100 % Rückmeldung bis 24 h vorher; 90 % der Fragen innerhalb von 48 h beantwortet).

## UF-08: Person nimmt teil

| Zeitpunkt | Was passiert |
|---|---|
| Vortag 17:00 (Beginn vor 13 Uhr) | ⚙ Erinnerung (NOT-02): „**Morgen 10:00 Spaziergang am Stadtsee.** Gerd erwartet Sie um 9:50 am Kiosk (Foto). Wetter: findet auch bei Regen statt. Mitbringen: feste Schuhe. Bus 7 bis Seestraße. Doch verhindert? Hier abmelden.“ |
| Termintag | Unter „Meine Termine“ → „**Mein erster Besuch**“ (NEW-05): Foto des Treffpunkts, Foto der Ansprechperson, Begleitung (falls vermittelt), Notfall-Telefonnummer, Route |
| 9:50 vor Ort | ✋ (Anbieter) Gerd holt Monika und Ingrid am Kiosk ab. Er hat die ausgedruckte Liste mit „zum ersten Mal“ (ANB-08). |
| Während der Aktivität | **Keine** Interaktion mit der App vorgesehen. Kein Check-in-Zwang **[E]**. |
| Kurzfristige Absage durch den Anbieter | ⚙ Sofort E-Mail + SMS (bei < 48 h) an alle Angemeldeten (NOT-03) |

## UF-09: Person erhält eine Nachbereitung

**Am Tag nach dem Termin um 10:00** ⚙ (NOT-05 / FUP-01):

> „Wie war der Spaziergang am Stadtsee?“
> [ War da, komme wieder ]  [ War da, war nicht meins ]  [ War nicht da ]

| Antwort | Folgebildschirm |
|---|---|
| **Komme wieder** | „Schön! Nächster Termin: Sa 19.12., 10:00. **[Wieder dabei]**“ + „Jede Woche merken“ (FUP-02) → optional: „Wurden Sie begrüßt?“ + „Möchten Sie Gerd etwas sagen?“ (FUP-03) → **„Gern wiedersehen?“** mit den sichtbaren Mit-Teilnehmenden (FUP-04/SOC-04) |
| **War nicht meins** | „Danke für die Rückmeldung. Woran lag’s?“ (optional, FUP-05) → 2 passende Alternativen |
| **War nicht da** | „Kein Problem. Der nächste Termin ist am …“ (FUP-06). Keine weitere Frage. |

**Doppeltes Ja (Detail):**
1. Monika wählt bei „Ingrid“ „Gern wiedersehen“. Ingrid erfährt davon **nichts**, solange sie nicht selbst Monika wählt.
2. ⚙ Wählt auch Ingrid Monika (innerhalb von 14 Tagen), erhalten beide: „Sie und Ingrid möchten sich gern wiedersehen. Möchten Sie Ihre Telefonnummer oder E-Mail-Adresse teilen?“ Jede entscheidet separat, was sie freigibt.
3. Ohne Gegenseitigkeit verfällt die Wahl nach 14 Tagen still.

## UF-10: Person findet eine weitere Aktivität

| Weg | Inhalt |
|---|---|
| Direkt aus UF-09 | „Wieder dabei“ oder 2 Alternativen |
| Wochenübersicht (Donnerstag) ⚙ | „Ihre nächsten Termine“ + 5 Vorschläge nach Passung (§7.3), davon mindestens 1 aus einer **neuen** Kategorie, die zu den Interessen passt |
| Aktivitätsseite | „Ähnliche Aktivitäten“ (REC-02) |
| P1 | „Ihre ersten 4 Wochen“ (REC-05); Termin-Chat (SOC-05) |

**Wiederkehr-Ziel:** siehe [MVP_SCOPE §5](MVP_SCOPE.md#5-erfolgskriterien).

---

## UF-A: Anbieter veröffentlicht und verwaltet Aktivitäten

**Beispiel:** *Gerd, 68*, Wanderwart der Wanderfreunde Musterstadt e. V. (34 Mitglieder, Durchschnittsalter 71, kaum Neue). Bisher läuft alles über WhatsApp und den Aushang im Vereinsheim.

### UF-A1: Erstkontakt und Verifizierung

| Schritt | Wer | Was |
|---|---|---|
| 1 | ✋ Team | Persönliche Ansprache (Anruf, Besuch beim Stammtisch, Vermittlung durch das Seniorenbüro). Wertversprechen: „Wir bringen Ihnen neue Leute, Sie müssen nur einmal Ihre Termine eintragen und Neue am Treffpunkt abholen.“ |
| 2 | Gerd | Registriert den Verein im Anbieterbereich (ANB-01) oder sagt: „Machen Sie das für mich.“ |
| 3 | ✋ Team | Verifizierung (Vereinsregister, Telefonat mit dem Vorstand), siehe [SAFETY_AND_TRUST §4](SAFETY_AND_TRUST.md#4-verifizierung-von-anbietern) |
| 4 | ⚙ | Verifizierungskennzeichen aktiv; E-Mail „Willkommen“ mit 1-seitiger Anleitung und dem Ablauf „Neue willkommen“ |

### UF-A2: Aktivität anlegen (Selbstpflege)

| Schritt | Formularseite | Inhalt |
|---|---|---|
| 1 | **Grundlagen** | Titel, 1–2 Kategorien, Ort (Adresssuche + Pin), Fotos |
| 2 | **Erwartungskarte** | Pflichtfelder §5.3; Beispieltexte zu jedem Feld; Live-Vorschau rechts (Desktop) bzw. unten (Mobil) |
| 3 | **Termine** | einmalig / jede Woche / alle 2 Wochen / monatlich; Uhrzeit; Ausnahmen; Plätze (optional) |
| 4 | **Neue willkommen** | Zusage lesen und bestätigen (Ansprechperson, Fragen innerhalb von 48 h beantworten, Neuen-Treffpunkt); Ansprechperson (Name, Rolle, Foto, optional „Ich rufe Neue auf Wunsch an“ + Telefon); Treffpunkt (Text + Foto) |
| 5 | **Vorschau → Einreichen** | Erste 3 Aktivitäten: „Wird innerhalb von 2 Werktagen geprüft“ ✋; danach sofort online ⚙ |

**Alternative: Pflege durch das Team (OPS-03):** Das Team trägt ein ✋ → Gerd erhält eine E-Mail mit Vorschau → „Passt, veröffentlichen“ / „Korrektur“ ⚙.

### UF-A3: Laufender Betrieb

| Ereignis | Was Gerd erhält bzw. tut |
|---|---|
| Neue Anmeldung | ⚙ Sammel-E-Mail einmal täglich um 18 Uhr (nicht pro Anmeldung): „2 neue Anmeldungen für Samstag, davon 1 zum ersten Mal (Treffpunkt), 1 Frage offen“. Sofortige Einzelbenachrichtigung nur bei Fragen und Anrufwünschen. |
| Frage | ⚙ E-Mail → Antwort über den Link (ANB-09) |
| Vor dem Termin | Teilnehmerliste ausdrucken oder am Telefon ansehen (ANB-08) |
| Termin fällt aus | „Termin absagen“ → Grund → ⚙ alle werden benachrichtigt |
| Alle 6 Wochen | ⚙ „Läuft der Spaziergang am Stadtsee noch so?“ → [Ja, alles aktuell] / [Etwas ändern] / [Beenden] (ANB-11) |
| Monatlich | ⚙ Kurzbericht: Anmeldungen, Neue, Anteil „komme wieder“, Feedback (ab 3 Antworten) (ANB-10) |

### UF-A4: Ende

- Gerd beendet die Aktivität → ⚙ sie ist sofort unsichtbar, und Angemeldete künftiger Termine erhalten eine Absage.
- Gerd übergibt das Amt → ✋ das Team ändert die verantwortliche Person nach Bestätigung durch den Vorstand (P1: selbst über die Rollen in ANB-13).

---

## UF-T: Wochenablauf des Community-Teams (Pilot) ✋

| Wann | Aufgabe | Werkzeug |
|---|---|---|
| Täglich 9:00 | Begleitwünsche mit Frist ≤ 72 h; eskalierte Fragen; neue Meldungen | Team-Konsole |
| Täglich | Prüfwarteschlange (neue Anbieter, erste Aktivitäten) | Team-Konsole |
| Montag | Aktualität: abgelaufene Bestätigungen nachtelefonieren | Team-Konsole + Telefon |
| Dienstag/Mittwoch | Anbieterakquise (Ziel: 3–5 neue Anbieter pro Woche im Aufbau) | Telefon, Besuche |
| Donnerstag | Wochenübersicht prüfen (Stichprobe), Kennzahlen | Konsole |
| Monatlich | Kennenlerntreffen „SENCON vor Ort“ (Offline-Einstieg), Anbieter-Feedbackrunde | — |

---

## Benachrichtigungsplan

Regeln: [PRODUCT_REQUIREMENTS §5.9](PRODUCT_REQUIREMENTS.md#59-benachrichtigungen). Ruhefenster 20–8 Uhr.

| Nachricht | Zeitpunkt | Kanal (Standard) | Abbestellbar? |
|---|---|---|---|
| Anmeldebestätigung (NOT-01) | sofort | E-Mail bzw. SMS (der Anmeldeweg) | nein (transaktional) |
| Antwort auf Frage, Begleitung vermittelt (NOT-07) | sofort (außerhalb des Ruhefensters, sonst 8 Uhr) | E-Mail/SMS | nein |
| Warteliste: Platz frei (NOT-06) | sofort | E-Mail + SMS | nein |
| Erinnerung (NOT-02) | Vortag 17 Uhr (Beginn vor 13 Uhr) / Termintag 9 Uhr (Beginn ab 13 Uhr) | Wahl der Person | ja (Kanal wählbar) |
| Änderung / Absage (NOT-03) | sofort; < 48 h zusätzlich SMS | E-Mail (+ SMS) | nein |
| Nachbereitung (NOT-05) | Folgetag 10 Uhr | E-Mail | ja |
| Doppeltes Ja bestätigt (NOT-08) | sofort | E-Mail | ja |
| Wochenübersicht (NOT-04) | Donnerstag 16 Uhr **[H]** | E-Mail | ja; automatische Pause nach 8 Wochen ohne Öffnung |

**Für Anbieter:** Tägliche Sammel-E-Mail um 18 Uhr (nur bei Änderungen), sofortige Nachricht nur bei Fragen und Anrufwünschen, Aktualitätsprüfung alle 6 Wochen, Monatsbericht.
