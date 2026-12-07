# SENCON: Produktanforderungen (PRD)

**Stand:** 7. Dezember 2026 · **Version 2** (nach der zweiten Produktprüfung) · **Gilt für:** Pilot (P0) und Folgestufe (P1)
Kennzeichnung: **[F]** Fakt · **[A]** Annahme · **[H]** Hypothese · **[E]** Entscheidung
Prioritäten: **P0** = für den ersten Pilot zwingend · **P1** = sinnvoll, wird nach messbarem Auslöser gebaut · **P2** = erst nach erfolgreichem Pilot. Begründungen: [FEATURE_PRIORITIES](FEATURE_PRIORITIES.md). Entscheidungslog: [PRODUCT_DECISIONS](PRODUCT_DECISIONS.md).
Sicherheitsanforderungen (`SAF-…`): [SAFETY_AND_TRUST](SAFETY_AND_TRUST.md) · Abläufe (`UF-…`): [USER_FLOWS](USER_FLOWS.md)

**Wesentliche Änderungen gegenüber Version 1** (Begründungen in PRODUCT_DECISIONS):
- Im Pilot sind **nur Aktivitäten mit „Neue willkommen“-Zusage** gelistet (D-05).
- Die Sichtbarkeit von Teilnehmenden, das Doppelte Ja, Fotos und Kurzvorstellungen von Personen sind auf **P1** verschoben (D-09, D-10).
- Die Begleitung „gemeinsam mit anderen Neuen“ ist auf **P1** verschoben (D-07).
- Private Gastgeber sind auf **P2** verschoben (D-13).
- Neu im P0: Abholbestätigung durch den Anbieter am Vortag, eine Vertretung für die Ansprechperson, der Ablauf „Niemand am Treffpunkt“, die Bestätigung des Erscheinens durch den Anbieter, eine Wiederkehr-Abfrage nach 21 Tagen und die telefonische Anmeldung über das Team.
- Vereinfacht wurden: Warteliste, Filter (3 Hauptfilter + „Mehr“), keine Serienanmeldung, kein Web-Push.

---

## 1. Begriffe (verbindlich in allen Dokumenten)

| Begriff | Definition |
|---|---|
| **Person** | Registrierte Privatnutzerin oder registrierter Privatnutzer ab 18 Jahren |
| **Gast** | Nicht angemeldete Besucherin oder nicht angemeldeter Besucher. Kann alles ansehen, aber sich nicht anmelden. |
| **Anbieter** | Verifizierte Organisation, die Aktivitäten veröffentlicht. Typen im Pilot: `Verein`, `Institution` (Kommune, VHS, Bibliothek, Wohlfahrtsverband, Kirchengemeinde, Stadtteilzentrum), `Initiative` (informelle Gruppe **mit Referenzpartner**). Später: `Gewerblich` (P1), `Gastgeber` (Privatperson, P2). |
| **Verantwortliche Person** | Die vom Anbieter benannte Person (Vor- und Nachname, Telefon, E-Mail), die gegenüber SENCON für die Angaben und die Ansprechpersonen einsteht |
| **Aktivität** | Ein Angebot mit gleichbleibendem Inhalt, zum Beispiel „Lauftreff Stadtpark“. Einmalig oder wiederkehrend. |
| **Termin** | Ein konkretes Datum mit Uhrzeit einer Aktivität. Anmeldungen beziehen sich immer auf genau einen Termin. |
| **Erwartungskarte** | Strukturierte Pflichtangaben dazu, was einen bei der Aktivität erwartet (§5.3) |
| **„Neue willkommen“** (NW) | Verbindliche Zusage des Anbieters für jede Aktivität: Ansprechperson + Vertretung, Neuen-Treffpunkt bei jedem Termin, Antwort auf Fragen innerhalb von 48 h, Abholbestätigung am Vortag. **Im Pilot Voraussetzung für jede Aktivität.** |
| **Ansprechperson** | Vom Anbieter benannte Person, die Neue am Treffpunkt abholt und Fragen beantwortet. Öffentlich sichtbar sind Vorname, Rolle und Foto. Dem Team sind voller Name und Telefon bekannt. Sie braucht im P0 kein eigenes Konto. |
| **Vertretung** | Zweite benannte Ansprechperson, die einspringt, wenn die erste verhindert ist |
| **Neuen-Treffpunkt** | Fester, öffentlicher Ort, an dem die Ansprechperson alle Erstbesucher 10 Minuten vor Beginn abholt |
| **Erstbesuch** | Anmeldung einer Person zu einer Aktivität, bei der sie nach eigener Angabe noch nie war |
| **Abholbestätigung** | 1-Klick-Bestätigung des Anbieters am Vortag, wer die angemeldeten Neuen abholt |
| **Bestätigte Teilnahme** | Teilnahme, die durch die Person („war da“), durch den Anbieter (Erscheinensbestätigung) **oder** durch die Wiederkehr-Abfrage nach 21 Tagen belegt ist |
| **Community-Team** | SENCON-Mitarbeitende in der Pilotstadt (Anbieterpflege, Prüfung, Telefon, Moderation) |
| **Team-Konsole** | Internes Werkzeug des Community-Teams |

## 2. Zielgruppen und Priorisierung

| Prio | Zielgruppe | Bedürfnis | Was das Produkt dafür leisten muss | Belege und Status |
|---|---|---|---|---|
| **1a** | **Übergang in den Ruhestand** (Kern 58–72) | Neue Struktur, neue Kontakte, Neues ausprobieren | Wochenübersicht, Erstbesuch | Kontakte aus dem Beruf nehmen im Ruhestand ab [F] ([Apotheken Umschau / Uni Vechta](https://www.apotheken-umschau.de/gesund-bleiben/rente-warum-nachbarn-im-alter-wichtiger-werden-1252613.html)); Bedarf an SENCON [H] |
| **1b** | **Neu Zugezogene** (55–75) | Anschluss vor Ort, Orientierung | Entdecken ohne Vorwissen, Erstbesuch | [H] |
| **1c** | **Anbieter mit NW-Zusage** (Vereine, Initiativen, VHS, kommunale Einrichtungen) | Neue Mitglieder, wenig Aufwand | Pflege in unter 10 Minuten, Pflege durch das Team, druckbare Liste | rund 616.000 e. V. [F] ([Statista/ZiviZ](https://de.statista.com/themen/11714/zivilgesellschaft-in-deutschland)); Bedarf an Nachwuchs [H] |
| **2** | **Kommunen, Kreise, Wohnungsunternehmen** | Teilhabe, Quartiersleben, Nachweis | Pilotbetrieb, aggregierte Berichte | Zahlungsbereitschaft [H], siehe [BUSINESS_MODEL](BUSINESS_MODEL.md) |
| 3 | Allgemein Kontaktsuchende, Wohlfahrtsverbände, Bildungsträger | — | Werden mitbedient (als Personen bzw. Anbieter vom Typ `Institution`) | — |
| — | Gewerbliche Anbieter, private Gastgeber | — | Nicht im Pilot | D-13 |

**Unterschiedliche digitale Fähigkeiten [E]:** Das Produkt muss vollständig nutzbar sein für Personen, die WhatsApp und E-Mail bedienen können, aber keine Apps installieren oder Profile pflegen wollen. Alle wiederkehrenden Handlungen (bestätigen, abmelden, wieder anmelden, Feedback) funktionieren **mit einem Tipp aus einer E-Mail oder SMS**. Wer gar nicht digital kann, wird im Pilot **telefonisch über das Team** angemeldet (OPS-10). Hochaltrige und pflegebedürftige Menschen sind nicht die Zielgruppe des Pilots.

## 3. Plattform und Kanäle [E]

| ID | Anforderung | Prio |
|---|---|---|
| PLT-01 | Responsive Web-App (Mobil zuerst, auch am Desktop nutzbar). **Keine nativen Apps, keine Installation nötig.** | P0 |
| PLT-02 | Jede Aktivität und jeder Termin hat eine teilbare URL mit Vorschau (Open Graph) für WhatsApp und E-Mail. | P0 |
| PLT-03 | Benachrichtigungskanäle: **E-Mail** (Standard) und **SMS** (bei Registrierung per Mobilnummer oder auf Wunsch für Erinnerungen und kurzfristige Absagen) | P0 |
| PLT-04 | Seite „So funktioniert SENCON“ (eine Seite, 5 Schritte mit Bildern) und Team-Telefon mit Sprechzeiten im Fuß jeder Seite | P0 |
| PLT-05 | Web-Push, Installierbarkeit als PWA | P1 |
| PLT-06 | Native Apps (iOS/Android) | P1 |

Begründung für den Verzicht auf Web-Push: Auf iOS funktioniert Web-Push nur, wenn die Web-App auf dem Home-Bildschirm installiert ist [F] ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)). Für den Pilot ist das unzuverlässig und erklärungsbedürftig.

## 4. Konto und Profil

### 4.1 Registrierung und Anmeldung

| ID | Anforderung | Prio |
|---|---|---|
| ACC-01 | Gäste können alles ansehen, suchen und filtern, ohne ein Konto anzulegen. | P0 |
| ACC-02 | Ein Konto entsteht erst beim ersten „Ich komme“. | P0 |
| ACC-03 | Pflichtangaben: **Vorname**, **E-Mail-Adresse oder deutsche Mobilnummer**, **PLZ oder Stadtteil**. Sonst nichts. | P0 |
| ACC-04 | Passwortloser Login per **6-stelligem Einmalcode** (E-Mail oder SMS); 10 Min. gültig; max. 5 Versuche. | P0 |
| ACC-05 | Sitzung bleibt 90 Tage auf dem Gerät angemeldet; „Überall abmelden“. Links in E-Mails und SMS (Bestätigen, Abmelden, Feedback) funktionieren **ohne Login**: personengebunden, nur für diese eine Aktion, mit Ablaufdatum (SAF-08). | P0 |
| ACC-06 | Bestätigung „mindestens 18 Jahre“ + Zustimmung zu Nutzungsbedingungen und Gemeinschaftsregeln (einfache Sprache) | P0 |
| ACC-07 | Passkeys | P1 |

**Akzeptanzkriterien:**
- Von „Ich komme“ bis zur bestätigten Anmeldung braucht eine neue Person höchstens **4 Bildschirme** (Kontakt, Code, Name/Ort, Bestätigen).
- Ohne Konto ist nichts außer Ansehen, Suchen und „So funktioniert’s“ erreichbar. Nach dem Login landet die Person wieder beim gewählten Termin.
- Die Testkriterien für Erfolgsquote und Dauer stehen in [MVP_SCOPE §5](MVP_SCOPE.md#5-testkriterien).

### 4.2 Profil

Das Profil ist **kein Selbstdarstellungsraum**. Im P0 dient es nur Erreichbarkeit, Entfernung und Empfehlungen **[E]**.

| ID | Feld | Pflicht? | Sichtbar für | Prio |
|---|---|---|---|---|
| PRO-01 | Vorname | ja | Anbieter (Teilnehmerliste), Team | P0 |
| PRO-02 | PLZ / Stadtteil | ja | niemand (nur Entfernung); Team | P0 |
| PRO-03 | Interessen (Katalog §7.2) | nein | niemand (nur Empfehlungen) | P0 |
| PRO-04 | Zeitvorlieben | nein | niemand | P0 |
| PRO-05 | Zugänglichkeitsvorlieben (stufenlos, Sitzmöglichkeit, ÖPNV) als harter Filter | nein | niemand | P0 |
| PRO-06 | Lebenssituation („gerade im Ruhestand“, „neu hier“) | nein | niemand | P1 (mit REC-05) |
| PRO-07 | Foto, Kurzvorstellung | nein | nur Mit-Angemeldete bei Freigabe | P1 (mit SOC-01) |
| PRO-08 | Nachname, Geburtsdatum, Alter, Geschlecht | **wird nie erhoben** | — | — |

**Weitere soziale Funktionen:**

| Funktion | Entscheidung | Grund |
|---|---|---|
| Teilnahmehistorie („Meine Termine“: kommend, vergangen) | **P0, nur für die Person selbst** | Grundlage für „Wieder dabei“ |
| Merken | **P0** | Geringer Aufwand; für Zögernde |
| Sichtbarkeit anderer Teilnehmender, Doppeltes Ja | **P1** | Nutzen nicht belegt; Risiko des Ausforschens; erfordert Telefonverifizierung, Blockieren und Moderation. Bedarf wird im P0 per Frage gemessen (FUP-04). |
| Öffentliche Bewertungen, Follower, Likes, Feed | **Nie** | Siehe [FEATURE_PRIORITIES](FEATURE_PRIORITIES.md#nie) |

## 5. Kernfunktionen für Personen

### 5.1 Entdecken

| ID | Anforderung | Prio |
|---|---|---|
| DIS-01 | Startseite „**Diese Woche in Ihrer Nähe**“: Termine der nächsten 7 Tage nach Passung (§7.3), Abschnitte *Heute & morgen* und *Jede Woche wieder*. | P0 |
| DIS-02 | **Drei Hauptfilter** immer sichtbar: **Wann** (heute, morgen, Wochenende, diese Woche, nächste Woche) · **Entfernung** (2, 5, 10, 25 km) · **Interesse** (Katalog §7.2). Unter „**Mehr Filter**“: Tageszeit, Kosten (kostenlos / bis 10 € / alle), Zugänglichkeit (stufenlos, Sitzmöglichkeit, ÖPNV < 300 m, WC), Anstrengung, Gruppengröße (bis 8 / 9–20 / ab 21), einmalig/regelmäßig. | P0 |
| DIS-03 | Einfache Textsuche über Titel, Anbieter und Ort | P0 |
| DIS-04 | Listen-Kachel: Titel, nächster Termin (Wochentag, Datum, Uhrzeit), Entfernung, Kosten, Anstrengung, „x Neue angemeldet“ | P0 |
| DIS-05 | Leere Ergebnisse nennen Grund und Lösung („Auf 10 km erweitern?“). | P0 |
| DIS-06 | Kartenansicht | P1 |
| DIS-07 | Gespeicherte Suchen | P1 |

**Akzeptanzkriterien:** Startseite LCP < 2,5 s (Median, Mittelklasse-Smartphone, 4G). Aktive Filter sind immer sichtbar und mit einem Tipp lösbar. Vergangene, abgesagte oder nicht aktuell bestätigte Termine erscheinen nie in den Ergebnissen.

### 5.2 Aktivitätsseite

| ID | Anforderung | Prio |
|---|---|---|
| ACT-01 | Kopf: Titel, Anbieter mit Verifizierungskennzeichen, nächster Termin, Ort + „Route“, Kosten, **„Ich komme“** | P0 |
| ACT-02 | Erwartungskarte (§5.3) vor der freien Beschreibung | P0 |
| ACT-03 | Block **„Für Neue“**: Ansprechperson (Vorname, Rolle, Foto), Neuen-Treffpunkt (Text + Foto, Uhrzeit = Beginn − 10 Min.), „**Frage stellen**“ | P0 |
| ACT-04 | Freie Beschreibung (max. 1.500 Zeichen, **keine Links**; einziger Link: verifizierte Webseite des Anbieters) | P0 |
| ACT-05 | Fotos (max. 5) | P0 |
| ACT-06 | Bei Serien: die nächsten 6 Termine, jeweils einzeln wählbar | P0 |
| ACT-07 | Teilnahmehinweis: „**8 über SENCON angemeldet, davon 3 zum ersten Mal**“ (nur Zahlen) | P0 |
| ACT-08 | Merken, Teilen, „In Kalender“ (.ics) | P0 |
| ACT-09 | „Angaben bestätigt am TT.MM.JJJJ“ | P0 |
| ACT-10 | „Problem melden“ (falsche Angaben, findet nicht statt, unangemessen, Verkauf/Werbung, Sonstiges) | P0 |
| ACT-11 | „Das sagen Neue“ (freigegebene Zitate) | P1 |

### 5.3 Erwartungskarte (Pflicht für jede Aktivität)

| Feld | Format | Pflicht |
|---|---|---|
| Was passiert? | 1–3 konkrete Sätze | ja |
| Ablauf | bis zu 5 Zeilen mit Uhrzeit | ja |
| Dauer | Minuten | ja |
| Anstrengung | leicht / mittel / anspruchsvoll + optional ein Satz | ja |
| Gruppengröße | üblich von–bis | ja |
| Altersmischung | „meist 60–75“ / „gemischt“ / frei | nein |
| Kosten | kostenlos / Betrag + wofür / „Spende erwünscht“. **Zahlung nur vor Ort.** | ja |
| Mitbringen | Freitext oder „nichts“ | ja |
| Vorkenntnisse | keine / Grundkenntnisse / erfahren | ja |
| Anmeldung | „Plätze begrenzt (N)“ oder „Einfach kommen, Anmeldung hilft bei der Planung“ | ja |
| Zugänglichkeit | stufenlos (ja/nein/teilweise), Sitzmöglichkeit, WC, ÖPNV-Haltestelle + Entfernung | ja |
| Bei schlechtem Wetter | findet statt / Ausweichort / fällt aus | bei Aktivitäten draußen |

Die Erwartungskarte wird immer in derselben Reihenfolge mit denselben Symbolen angezeigt. Leere optionale Felder werden ausgeblendet. Die Verständlichkeitskriterien stehen in [MVP_SCOPE §5](MVP_SCOPE.md#5-testkriterien).

### 5.4 Anmeldung

| ID | Anforderung | Prio |
|---|---|---|
| REG-01 | „Ich komme“ meldet für **genau einen Termin** an. Keine Serienanmeldung (wiederholte Teilnahme läuft über „Wieder dabei“, FUP-02). | P0 |
| REG-02 | Anmeldebildschirm (ein Bildschirm): Termin · „**Waren Sie schon einmal dabei?**“ (nein = Erstbesuch, Standard) · „Ich bringe jemanden mit: 0/1/2“ · optional „**Ich hätte vorher gern einen kurzen Anruf**“ (NEW-03) · optional „Frage an die Ansprechperson“ | P0 |
| REG-03 | Begrenzte Plätze: Wenn ausgebucht, „**Benachrichtigen, wenn ein Platz frei wird**“. Bei Freiwerden erhalten alle Vorgemerkten gleichzeitig eine Nachricht; wer zuerst zusagt, bekommt den Platz. Keine Reservierungsfristen. | P0 |
| REG-04 | Abmelden mit einem Tipp (in der App und per Link aus jeder Nachricht), bis Beginn; optionaler Grund | P0 |
| REG-05 | Bezahlte Buchung | P2 |

**Akzeptanzkriterien:** Bestätigung (Bildschirm + E-Mail bzw. SMS) sofort nach der Anmeldung. Die Anmeldung erscheint sofort in der Teilnehmerliste. Doppelte Anmeldung zum selben Termin ist nicht möglich.

### 5.5 Kennenlernen

Im P0 findet das Kennenlernen **offline** statt: Neue treffen sich am Neuen-Treffpunkt mit der Ansprechperson und untereinander. Digitale Kennenlern-Funktionen sind bewusst P1 **[E, D-09]**.

| ID | Anforderung | Prio |
|---|---|---|
| SOC-01 | Sichtbarkeit pro Termin für Mit-Angemeldete (Vorname, Foto, Kurzvorstellung); Standard aus; verifizierte Mobilnummer nötig | P1 |
| SOC-02 | Doppeltes Ja (gegenseitiges „Gern wiedersehen“ → freiwilliger Austausch von Kontaktdaten) | P1 |
| SOC-03 | Freie Direktnachrichten zwischen Personen | **Nie** |
| SOC-04 | Termin-Chat (moderiert) | P1, nur bei belegtem Bedarf |

**Auslöser für P1:** In der Nachbereitung (FUP-04) antworten ≥ 30 % der Erstbesucher mit „Ja, ich würde gern jemanden wiedersehen, hatte aber keine Gelegenheit, Kontakt auszutauschen“.

### 5.6 Der erste Besuch (Herzstück)

**Prinzip [E]:** Ein einziger Standardweg für alle, der Neuen-Treffpunkt. Dazu kommen zwei Sicherheitsnetze für Unsichere: Frage stellen und Vorab-Anruf. Keine Vermittlung zwischen Personen im P0 (D-07).

| ID | Anforderung | Prio |
|---|---|---|
| NEW-01 | Jede Aktivität hat Ansprechperson + Vertretung (jeweils Vorname, Rolle, Foto; dem Team bekannt: voller Name, Telefon) und einen Neuen-Treffpunkt (öffentlicher Ort, Text + Foto). | P0 |
| NEW-02 | Bei jedem Erstbesuch enthält die Bestätigung automatisch „**Ihr erster Besuch**“: Treffpunkt mit Foto, Uhrzeit (Beginn − 10 Min.), Ansprechperson mit Foto, Mitbringen, Route und den Ablauf „**Niemand da?**“ (NEW-06). | P0 |
| NEW-03 | **Vorab-Anruf** (optional bei der Anmeldung): Die Person gibt ihre Mobil- oder Festnetznummer an und bestätigt ausdrücklich „[Anbieter] darf mich einmal anrufen“. Hat der Anbieter „Wir rufen selbst an“ hinterlegt, sieht die Ansprechperson die Nummer bis zum Termin (protokolliert). Sonst ruft das Team an. Frist: Anruf spätestens 24 h vor dem Termin. | P0 |
| NEW-04 | **Frage stellen**: Die Frage geht per E-Mail an den Anbieter; die Antwort läuft über einen Link ohne Login (ANB-09). Die Person erhält die Antwort per E-Mail bzw. SMS und unter „Meine Termine“. Nach 48 h ohne Antwort: Eskalation an das Team. Bei Fragen weniger als 48 h vor dem Termin: sofortige Kopie an das Team. | P0 |
| NEW-05 | **Abholbestätigung**: Am Vortag um 10 Uhr (bei Terminen am Montag: Samstag 10 Uhr) erhält der Anbieter, wenn Neue angemeldet sind: „Morgen kommen 2 Neue (Monika, Ingrid). Wer holt sie ab? [Gerd] [Vertretung: Helga] [Termin fällt aus]“. Ohne Bestätigung bis 15 Uhr ruft das Team an ✋. Ist bis 17 Uhr niemand erreichbar, erhalten die Neuen mit der Erinnerung den Hinweis: „Die Abholung ist noch nicht bestätigt. Bitte melden Sie sich direkt beim Startpunkt, und im Zweifel erreichen Sie uns unter [Team-Telefon].“ | P0 |
| NEW-06 | **„Niemand da?“-Ablauf** (in Bestätigung, Erinnerung und „Ihr erster Besuch“): 1. bis Beginn + 5 Min. am Treffpunkt warten; 2. Treffpunkt-Telefon anrufen (Diensttelefon des Anbieters oder Telefon der Ansprechperson **mit deren Zustimmung**, sonst Team-Telefon); 3. sonst direkt zum Startpunkt gehen oder abbrechen, ohne Nachteile. In der Nachbereitung erscheint dann automatisch „Wurden Sie abgeholt?“ (FUP-03). | P0 |
| NEW-07 | Kurzfristige Abmeldung eines Erstbesuchers erscheint in der Abholbestätigung bzw. wird dem Anbieter mitgeteilt (wenn < 24 h). | P0 |
| NEW-08 | Gemeinsam mit anderen Neuen hingehen (Vermittlung) | P1 |
| NEW-09 | Ehrenamtliche SENCON-Lotsen | P2 |

**Akzeptanzkriterien:**
- 100 % der Anrufwünsche sind 24 h vor dem Termin erledigt oder als „nicht erreicht“ dokumentiert, mit Nachricht an die Person.
- 100 % der Termine mit angemeldeten Neuen haben bis 17 Uhr am Vortag eine Abholbestätigung **oder** die Neuen haben den Hinweis aus NEW-05 erhalten.
- Ziele für Antwortzeit und Begrüßung: [MVP_SCOPE §5](MVP_SCOPE.md#5-testkriterien).

### 5.7 Nachbereitung und Wiederkehr

| ID | Anforderung | Prio |
|---|---|---|
| FUP-01 | **Tag + 1, 10 Uhr:** „Wie war’s?“: *War da, komme wieder* · *War da, war nicht meins* · *War nicht da*. Ein Tipp aus E-Mail bzw. SMS genügt. | P0 |
| FUP-02 | Bei *komme wieder*: nächster Termin mit „**Wieder dabei**“ (1 Tipp). | P0 |
| FUP-03 | Bei Erstbesuch und *war da*: „**Wurden Sie am Treffpunkt abgeholt?**“ ja/nein. Bei *nein*: automatische Meldung an das Team (Folgeanruf innerhalb von 1 Werktag, ANB-12). Optional Freitext an den Anbieter (anonymisiert, Weitergabe erst ab 3 Antworten pro Aktivität). | P0 |
| FUP-04 | Bei *war da*: „Haben Sie jemanden kennengelernt, den Sie gern wiedersehen würden?“ *Ja, Kontakt ausgetauscht* · *Ja, aber keine Gelegenheit* · *Nein*. Dient nur der Messung (Auslöser für P1, SOC-02). | P0 |
| FUP-05 | Bei *war nicht meins*: optionaler Grund (zu anstrengend · zu groß · zu weit · Menschen passten nicht · **anders als beschrieben** · anderes) → 2 Alternativen; der Grund fließt in die Passung ein (§7.3). „Anders als beschrieben“ geht zusätzlich an das Team (Qualität der Erwartungskarte). | P0 |
| FUP-06 | Bei *war nicht da*: kein Vorwurf, nur „Nächster Termin?“ | P0 |
| FUP-07 | **Tag + 21:** „Waren Sie seit Ihrem ersten Besuch wieder bei [Aktivität]?“ *Ja, mehrmals* · *Ja, einmal* · *Nein*. Nur nach Erstbesuchen, nur einmal. Grund: Wer zu einer wöchentlichen Gruppe wiederkommt, meldet sich meist nicht erneut über SENCON an [A], ohne diese Frage würde Wiederkehr systematisch unterschätzt. | P0 |
| FUP-08 | **Erscheinensbestätigung durch den Anbieter**: Tag + 1, eine E-Mail: „Sind diese Neuen gekommen? Monika [ja/nein] · Ingrid [ja/nein]“. Optional, 1 Klick pro Person. | P0 |

### 5.8 Empfehlungen

| ID | Anforderung | Prio |
|---|---|---|
| REC-01 | Regelbasierte Passung (§7.3), kein Machine Learning | P0 |
| REC-02 | „Ähnliche Aktivitäten“ (3) auf jeder Aktivitätsseite | P0 |
| REC-03 | 2 Vorschläge in der Nachbereitung | P0 |
| REC-04 | „Warum sehe ich das?“ | P1 |
| REC-05 | Einstiegsplan „Ihre ersten 4 Wochen“ | P1 |

### 5.9 Benachrichtigungen

Zeitplan: [USER_FLOWS §Benachrichtigungsplan](USER_FLOWS.md#benachrichtigungsplan).

| ID | Nachricht | Art | Prio |
|---|---|---|---|
| NOT-01 | Anmeldebestätigung inklusive „Ihr erster Besuch“ (bei Erstbesuch), .ics, Abmeldelink | transaktional | P0 |
| NOT-02 | Erinnerung: Vortag 17 Uhr (Beginn vor 13 Uhr) bzw. Termintag 9 Uhr (Beginn ab 13 Uhr) | transaktional | P0 |
| NOT-03 | Änderung oder Absage: sofort; bei < 48 h zusätzlich SMS, falls Nummer vorhanden | transaktional | P0 |
| NOT-04 | Antwort auf Frage; Ergebnis des Vorab-Anrufs („nicht erreicht“) | transaktional | P0 |
| NOT-05 | Platz frei (REG-03) | transaktional | P0 |
| NOT-06 | Nachbereitung Tag + 1 (FUP-01) und Tag + 21 (FUP-07) | Service, abbestellbar | P0 |
| NOT-07 | **Wochenübersicht**: **ausdrückliches Opt-in** (nicht vorausgewählt); Donnerstag 16 Uhr **[H]**; max. 5 Vorschläge + eigene Termine | Empfehlung, abbestellbar | P0 |

**Regeln [E]:**
1. Empfehlungsnachrichten: höchstens **1 pro Woche** (= Wochenübersicht). Service-Nachrichten: höchstens 2 pro Termin (Tag + 1, Tag + 21).
2. Ruhefenster **20–8 Uhr**. Ausnahme: Absage am selben Tag.
3. Jede abbestellbare Nachrichtenart lässt sich mit einem Klick aus der Nachricht abbestellen.
4. Verboten: Verlustangst-Formulierungen, Profilbesuche, Countdowns, Streaks, Abzeichen, künstliche Verknappung.
5. Wochenübersicht pausiert nach 8 Wochen ohne Öffnung, mit einer letzten Hinweisnachricht.

**Akzeptanzkriterium:** Ein automatisierter Test simuliert einen Monat und belegt die Einhaltung der Regeln 1–2.

## 6. Anbieter

### 6.1 Wie Aktivitäten auf SENCON gelangen [E]

| Quelle | Weg im Pilot | Ab P1 | Pflege |
|---|---|---|---|
| Vereine | Persönliche Ansprache → Selbstpflege **oder** Pflege durch das Team mit Freigabe per Link | Selbstpflege | Anbieter |
| Kommunale Einrichtungen, Wohlfahrt, Kirchengemeinden | Partnerschaft → das Team überträgt, die Einrichtung gibt frei | iCal/CSV-Import | Team → Import |
| VHS | Das Team überträgt **nur** offene Treffs und Schnupperangebote; die Kursleitung ist die Ansprechperson | Import | Team → Import |
| Initiativen (ohne Rechtsform) | **Nur mit Referenzpartner** (Seniorenbüro, Gemeinde, Kirchengemeinde, Verband), der die Gruppe kennt | Selbstpflege | Anbieter |
| Gewerbliche Anbieter | nicht im Pilot | P1 mit Regeln (§6.5) | — |
| Private Gastgeber | nicht im Pilot | P2 | — |

### 6.2 Anbieterbereich

| ID | Anforderung | Prio |
|---|---|---|
| ANB-01 | Registrierung: Name, Typ, verantwortliche Person (Vor- und Nachname, E-Mail, Telefon), Webseite bzw. Nachweis | P0 |
| ANB-02 | Verifizierung vor der ersten Veröffentlichung ([SAFETY_AND_TRUST §4](SAFETY_AND_TRUST.md#4-verifizierung-von-anbietern-und-ansprechpersonen)) | P0 |
| ANB-03 | Aktivität anlegen in 4 Schritten (Grundlagen → Erwartungskarte → Termine → Für Neue), Entwurf, Vorschau | P0 |
| ANB-04 | Termine einmalig oder wiederkehrend (wöchentlich, 14-täglich, monatlich am n-ten Wochentag), Ausnahmen | P0 |
| ANB-05 | Ansprechpersonen verwalten (Vorname, Rolle, Foto, Telefon, ob Anrufe übernommen werden) **mit Bestätigung durch die verantwortliche Person** | P0 |
| ANB-06 | Termin absagen (Grund + kurzer Text) / Aktivität pausieren / beenden | P0 |
| ANB-07 | Änderung von Zeit oder Kosten → NOT-03. **Änderung des Ortes oder Treffpunkts → erneute Prüfung vor Veröffentlichung** (SAF-34) + NOT-03. | P0 |
| ANB-08 | Teilnehmerliste pro Termin: Vorname, Erstbesuch ja/nein, mitgebrachte Personen, offene Fragen, Anrufwunsch. Druck- und PDF-Ansicht. **Keine Kontaktdaten** außer der Nummer bei einem Anrufwunsch, den der Anbieter übernimmt (bis zum Termin, protokolliert). | P0 |
| ANB-09 | Fragen beantworten über einen Link ohne Login (gilt für diese Frage, 14 Tage) | P0 |
| ANB-10 | Abholbestätigung (NEW-05) und Erscheinensbestätigung (FUP-08) per 1-Klick-Link | P0 |
| ANB-11 | **Aktualitätsprüfung** alle 6 Wochen pro Aktivität (1 Klick). Ohne Bestätigung: Erinnerung nach 7 Tagen und Info an das Team; nach 14 Tagen automatisch verborgen. | P0 |
| ANB-12 | Qualitätsregeln „Neue willkommen“ (Nichterscheinen der Ansprechperson, unbeantwortete Fragen): siehe [SAFETY_AND_TRUST §6.3](SAFETY_AND_TRUST.md#63-wenn-die-ansprechperson-nicht-erscheint) | P0 (manuell) |
| ANB-13 | Übersicht pro Aktivität: Anmeldungen, Erstbesucher, erschienen, „komme wieder“ | P0 (einfach) |
| ANB-14 | Monatsbericht per E-Mail, mehrere Benutzer pro Anbieter, Import iCal/CSV | P1 |
| ANB-15 | Schnittstellen zu Vereinssoftware und VHS-Systemen | P2 |

**Akzeptanzkriterien:**
- Pflege durch das Team: Nichts wird ohne Freigabe der verantwortlichen Person veröffentlicht.
- Nach Ablauf der Frist in ANB-11 ist eine Aktivität in keiner Suche sichtbar; geteilte Links zeigen „Derzeit nicht aktuell bestätigt“.
- Anlegezeit und Zufriedenheit: [MVP_SCOPE §5](MVP_SCOPE.md#5-testkriterien).

**Anbieter-Benachrichtigungen:** tägliche Sammel-E-Mail um 18 Uhr (nur bei neuen Anmeldungen), sofort bei Fragen und Anrufwünschen, Abholbestätigung am Vortag, Erscheinensbestätigung Tag + 1, Aktualitätsprüfung.

### 6.3 Prüfung und Freigabe

| Situation | Prüfung | Frist |
|---|---|---|
| Neuer Anbieter: alle Aktivitäten der ersten **8 Wochen** | vorab durch das Team | 2 Werktage |
| Danach: neue Aktivität | sofort online, Stichprobe 20 % | 3 Werktage |
| **Änderung von Ort oder Treffpunkt** | **immer vorab** | 2 Werktage (bei Absage-Notfällen: Telefon) |
| Änderung anderer Felder | sofort online, protokolliert | — |
| Meldung | [SAFETY_AND_TRUST §6](SAFETY_AND_TRUST.md#6-moderation-und-meldungen) | — |

### 6.4 Entfernung

Beendete Aktivität → sofort unsichtbar, Absage an Angemeldete. Entfernung durch das Team bei Regelverstoß → Begründung, Widerspruch per E-Mail. Löschfristen: [SAFETY_AND_TRUST §8](SAFETY_AND_TRUST.md#8-datenlöschung-und-aufbewahrung).

### 6.5 Inhaltsregeln [E]

Nicht zugelassen: Verkaufsveranstaltungen (inklusive Kaffeefahrten), Finanz-, Versicherungs- und Anlageberatung, Heilsversprechen und Behandlungen, Strukturvertrieb, Partnervermittlung und Dating, parteipolitische Veranstaltungen (im Pilot), religiöse Werbung (offene Gemeindeangebote sind zulässig), **Vorauszahlung oder Überweisung** an den Anbieter (im Pilot nur Zahlung vor Ort), externe Anmelde- oder Bezahllinks, Privatwohnungen, Orte ohne feste Adresse.

## 7. Entdeckungslogik

### 7.1 Datenqualität vor Algorithmus
Strukturierte Pflichtfelder, Aktualitätsprüfung, Problemmeldungen.

### 7.2 Interessenkatalog (12 Kategorien)
Bewegung & Sport · Wandern & Natur · Radfahren · Tanzen · Musik & Singen · Kreativ & Handwerk · Kultur & Ausflüge · Sprachen & Lernen · Spiele & Denksport · Essen, Kochen & Geselligkeit · Garten & Umwelt · Engagement & Helfen. Jede Aktivität hat 1–2 Kategorien.

### 7.3 Passung (P0)

Harte Filter: Termin in der Zukunft, nicht abgesagt, Aktivität aktuell bestätigt, innerhalb der Entfernung, Zugänglichkeitsvorlieben (PRO-05) erfüllt.

| Faktor | Gewicht [A] | Regel |
|---|---|---|
| Interesse | 40 | Kategorie in PRO-03 = 40; keine Interessen angegeben = 20 für alle |
| Entfernung | 30 | linear: 0 km = 30 … Radius = 0 |
| Zeit | 20 | passt zu PRO-04 = 20; sonst 5; keine Angabe = 10 |
| Regelmäßig | 10 | wiederkehrende Aktivität = 10 |

Abzug −20 für 60 Tage bei Kategorie und Grund aus FUP-05. Gleichstand: früherer Termin zuerst. Vielfalt: höchstens 2 Termine pro Anbieter unter den ersten 10. Die Gewichte werden nach 6 Wochen anhand der Anmeldequote pro Listenposition überprüft.

## 8. Team-Konsole (intern)

| ID | Anforderung | Prio |
|---|---|---|
| OPS-01 | Anbieter- und Ansprechpersonen-Prüfung (Warteschlange, Nachweise, Status, Notizen) | P0 |
| OPS-02 | Aktivitätsprüfung (Vorab-Warteschlange, Ortsänderungen, Stichproben) | P0 |
| OPS-03 | Pflege im Auftrag + Freigabe-Mail | P0 |
| OPS-04 | Tagesliste: Anrufwünsche (NEW-03), fehlende Abholbestätigungen (NEW-05), eskalierte Fragen (NEW-04), „nicht abgeholt“-Meldungen (FUP-03) | P0 |
| OPS-05 | Meldungen und Sperren | P0 |
| OPS-06 | Aktualitätsstatus | P0 |
| OPS-07 | Kennzahlen (§10) | P0 |
| OPS-08 | Protokoll aller Zugriffe auf personenbezogene Daten | P0 |
| OPS-09 | **Zeiterfassung pro Aufgabentyp** (einfaches Formular oder Tabelle) | P0 |
| OPS-10 | **Telefonische Anmeldung**: Das Team legt mit dokumentierter mündlicher Einwilligung ein Konto an und meldet an; Bestätigung und Erinnerung gehen per SMS an die angegebene Mobilnummer. Personen nur mit Festnetz werden im Pilot **nicht** unterstützt (bewusste Grenze, D-20). | P0 |

Die Team-Konsole darf schlicht sein (Admin-Framework). Selten vorkommende Fälle laufen per Telefon und Tabelle.

## 9. Barrierefreiheit (P0) [E]

WCAG 2.2 AA · 200 % Schriftgröße ohne Umbruchfehler · Touch-Ziele ≥ 44 × 44 px · keine reine Gestensteuerung · Kontrast ≥ 4,5:1 · Tests mit VoiceOver und TalkBack · Sie-Form, einfache, erwachsene Sprache · jede Aktion aus E-Mail und SMS mit einem Tipp.
Rechtslage: Kleinstunternehmen, die Dienstleistungen erbringen, sind vom BFSG ausgenommen [F] ([IHK Schwaben](https://www.ihk.de/schwaben/produktmarken/beratung-und-service/recht-und-steuern/onlinerecht/barrierefreiheitsstaerkungsgesetz-6292836)). Ob SENCON in den Anwendungsbereich fiele, ist **nicht geprüft**. Der Standard gilt unabhängig davon.

## 10. Messung (P0)

| Ereignis | Zweck |
|---|---|
| Startseite/Suche → Aktivitätsseite → Anmeldung (Trichter); Abmeldung | Finden und Anmelden |
| Erstbesuch, Anrufwunsch, Frage, Antwortzeit | Erstbesuch-Qualität |
| Abholbestätigung (Zeitpunkt, wer), „Wurden Sie abgeholt?“ | Willkommen |
| „War da“ (Person) / Erscheinensbestätigung (Anbieter) / Tag-21-Antwort | Bestätigte Teilnahme, Wiederkehr |
| FUP-04-Antwort | Bedarf an Kennenlern-Funktionen |
| Wochenübersicht: Öffnung, Klick, Anmeldung | Kanalwirkung |
| Aktualitätsbestätigung, Fristablauf | Datenqualität |
| Teamzeit pro Aufgabentyp (OPS-09) | Betreuungsaufwand |

Ohne Drittanbieter-Tracking; Ereignisse pseudonymisiert ([SAFETY_AND_TRUST §7](SAFETY_AND_TRUST.md#7-datenschutz)).

## 11. Nicht-funktionale Anforderungen

| ID | Anforderung |
|---|---|
| NFR-01 | Hosting und Auftragsverarbeiter in EU/EWR |
| NFR-02 | Verfügbarkeit ≥ 99,5 %/Monat; zeitgesteuerte Nachrichten über eine Warteschlange mit Wiederholung; Ausfall des Versands wird innerhalb von 30 Min. bemerkt (Monitoring) |
| NFR-03 | Tägliche verschlüsselte Backups, Wiederherstellung vor dem Start getestet |
| NFR-04 | Zeitzone Europe/Berlin, Sommer- und Winterzeit korrekt bei Serien |
| NFR-05 | Nur Deutsch im P0; Texte extern verwaltet (später Mehrsprachigkeit) |
| NFR-06 | Aktuelle und vorherige Hauptversion von Safari (iOS), Chrome (Android), Edge, Firefox |
