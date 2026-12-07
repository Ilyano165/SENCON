# SENCON: Produktanforderungen (PRD)

**Stand:** 7. Dezember 2026 · **Gilt für:** Pilot (P0) und unmittelbar folgende Ausbaustufe (P1)
Kennzeichnung: **[F]** Fakt · **[A]** Annahme · **[H]** Hypothese · **[E]** Entscheidung
Prioritäten: **P0** = für den Pilotbetrieb zwingend · **P1** = nach ersten erfolgreichen Tests · **P2** = langfristig. Die Begründungen stehen in [FEATURE_PRIORITIES](FEATURE_PRIORITIES.md).
Sicherheitsanforderungen (`SAF-…`) stehen in [SAFETY_AND_TRUST](SAFETY_AND_TRUST.md), Abläufe (`UF-…`) in [USER_FLOWS](USER_FLOWS.md).

---

## 1. Begriffe (verbindlich in allen Dokumenten)

| Begriff | Definition |
|---|---|
| **Person** | Registrierte Privatnutzerin oder registrierter Privatnutzer ab 18 Jahren |
| **Gast** | Nicht angemeldete Besucherin oder nicht angemeldeter Besucher. Kann alles ansehen, aber sich nicht anmelden. |
| **Anbieter** | Verifizierte Organisation oder Person, die Aktivitäten veröffentlicht. Typen: `Verein`, `Institution` (Kommune, VHS, Bibliothek, Wohlfahrtsverband, Kirchengemeinde, Stadtteilzentrum), `Initiative` (informelle Gruppe), `Gastgeber` (verifizierte Privatperson), `Gewerblich` (ab P1) |
| **Aktivität** | Ein Angebot mit gleichbleibendem Inhalt, zum Beispiel „Lauftreff Stadtpark“. Einmalig oder wiederkehrend. |
| **Termin** | Ein konkretes Datum mit Uhrzeit einer Aktivität. Anmeldungen beziehen sich immer auf einen Termin. |
| **Erwartungskarte** | Strukturierte Pflichtangaben dazu, was einen bei der Aktivität erwartet (§5.3) |
| **„Neue willkommen“** (NW) | Freiwillige, verbindliche Zusage eines Anbieters pro Aktivität: benannte Ansprechperson, Antwort auf Fragen innerhalb von 48 h, Neuen-Treffpunkt bei jedem Termin. Nur NW-Aktivitäten bieten die Erstbesuch-Funktionen. |
| **Ansprechperson** | Namentlich benannte Person beim Anbieter, die Neue begrüßt und Fragen beantwortet. Sie braucht im P0 kein eigenes Konto. |
| **Neuen-Treffpunkt** | Ein fester Ort, 10 Minuten vor Beginn, an dem die Ansprechperson alle Erstbesucher eines Termins abholt |
| **Begleitwunsch** | Angabe einer Person bei der Anmeldung, dass sie nicht allein hingehen möchte (§5.6) |
| **Doppeltes Ja** | Kontaktaustausch nur, wenn beide Personen nach einem gemeinsamen Termin unabhängig voneinander „Gern wiedersehen“ wählen |
| **Community-Team** | SENCON-Mitarbeitende in der Pilotstadt (Anbieterpflege, Prüfung, Begleitvermittlung, Moderation) |
| **Team-Konsole** | Internes Werkzeug des Community-Teams |

## 2. Zielgruppen und Priorisierung

| Prio | Zielgruppe | Bedürfnis | Was das Produkt dafür leisten muss | Belege und Status |
|---|---|---|---|---|
| **1a** | **Übergang in den Ruhestand** (Kern 58–72) | Neue Struktur, neue Kontakte, Neues ausprobieren | Wochenübersicht, Einstieg über die Lebenssituation, Erstbesuch | Kontakte aus dem Beruf nehmen im Ruhestand ab [F] ([Apotheken Umschau / Uni Vechta](https://www.apotheken-umschau.de/gesund-bleiben/rente-warum-nachbarn-im-alter-wichtiger-werden-1252613.html)); Bedarf an SENCON [H] |
| **1b** | **Neu Zugezogene** (55–75) | Anschluss vor Ort, Orientierung | Entdecken ohne Vorwissen, Erstbesuch, „Was gibt es hier?“ | [H] |
| **1c** | **Anbieter mit NW-Zusage** (Vereine, Initiativen, VHS, Kommune) | Neue Mitglieder und Teilnehmende, wenig Aufwand | Pflege in unter 10 Minuten, Übernahme der Pflege durch das Team, Teilnehmerliste | Vereine: rund 616.000 e. V. [F] ([Statista/ZiviZ](https://de.statista.com/themen/11714/zivilgesellschaft-in-deutschland)); Nachwuchsbedarf [H] |
| **2** | **Kommunen, Wohnungsunternehmen** | Teilhabe, Quartiersleben, Nachweisbarkeit | Pilotbetrieb, Auswertungen, Partnersichtbarkeit (ohne Werbung) | Zahlungsbereitschaft [H], siehe [BUSINESS_MODEL](BUSINESS_MODEL.md) |
| 3 | Allgemein Kontaktsuchende | Gesellschaft | Werden durch 1a/1b mit abgedeckt | — |
| 3 | Wohlfahrtsverbände, Bildungsträger | Reichweite für eigene Angebote | Als Anbieter vom Typ `Institution` | — |
| 3 | Gewerbliche Anbieter | Kunden | Erst ab P1, mit Regeln (§6.5) | — |

**Ausdrücklich nicht** im Pilot gezielt gestaltet: hochaltrige, pflegebedürftige oder kaum digital erreichbare Menschen. Sie können über Angehörige und den Telefonkanal (P1) erreicht werden, aber das Produkt ist nicht für sie optimiert **[E]**. Grund: Sie brauchen andere Zugänge, und das Risiko für Schutzbedürftige ist höher.

## 3. Plattform und Kanäle [E]

| ID | Anforderung | Prio |
|---|---|---|
| PLT-01 | **Responsive Web-App** (Mobil zuerst, auch am Desktop nutzbar), installierbar als PWA. **Keine nativen Apps im P0.** | P0 |
| PLT-02 | Alles lässt sich ohne Installation nutzen. Jede Aktivität und jeder Termin hat eine teilbare URL mit Vorschau (Open Graph), damit sie per WhatsApp und E-Mail verbreitet werden kann. | P0 |
| PLT-03 | Benachrichtigungskanäle: **E-Mail** (Standard), **SMS** (optional, für Erinnerungen und kurzfristige Absagen), **Web-Push** (optional) | P0 |
| PLT-04 | Native Apps (iOS/Android) | P1 |

**Begründung:** Eine Web-App ist am schnellsten gebaut, braucht keine Store-Freigabe, Links verbreiten sich über WhatsApp, und Anbieter pflegen ihre Daten oft am Laptop **[A]**. Nachteil: Web-Push funktioniert auf iOS nur, wenn die Web-App auf dem Home-Bildschirm installiert ist **[F]** ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)). Deshalb sind E-Mail und SMS die verlässlichen Kanäle für Erinnerungen.

## 4. Konto und Profil

### 4.1 Registrierung und Anmeldung

| ID | Anforderung | Prio |
|---|---|---|
| ACC-01 | Gäste können alle Aktivitäten ansehen, suchen und filtern, ohne ein Konto anzulegen. | P0 |
| ACC-02 | Ein Konto wird erst beim ersten „Ich komme“ angelegt, nicht vorher. | P0 |
| ACC-03 | Pflichtangaben: **Vorname** (Anzeigename), **E-Mail-Adresse oder Mobilnummer**, **Postleitzahl oder Stadtteil**. Sonst nichts. | P0 |
| ACC-04 | Anmeldung ohne Passwort über einen **6-stelligen Einmalcode** per E-Mail oder SMS. Der Code ist 10 Minuten gültig, höchstens 5 Versuche. | P0 |
| ACC-05 | Sitzung auf dem eigenen Gerät bleibt 90 Tage angemeldet. „Überall abmelden“ ist möglich. | P0 |
| ACC-06 | Passkeys als zusätzliche Anmeldemethode | P1 |
| ACC-07 | Bestätigung „Ich bin mindestens 18 Jahre alt“ (Checkbox) und Zustimmung zu Nutzungsbedingungen und Gemeinschaftsregeln (kurz, in einfacher Sprache) | P0 |

**Akzeptanzkriterien:**
- Von „Ich komme“ bis zur bestätigten Anmeldung (ohne die optionalen Funktionen Sichtbarkeit und Begleitwunsch B/C, die eine einmalige Nummernbestätigung brauchen können) braucht eine neue Person **höchstens 4 Bildschirme** und **unter 2 Minuten** (im Usability-Test gemessen; Ziel: 80 % der Testpersonen) **[H]**.
- Ein Konto ist nur mit den Pflichtfeldern aus ACC-03 vollständig. Es gibt keinen Zwang, ein Foto, Interessen oder eine Vorstellung anzugeben.
- Ohne Konto ist keine Funktion außer Suchen und Ansehen erreichbar. Der Wechsel von Ansehen zu Anmelden verliert den Kontext nicht (die Person landet nach dem Login wieder beim Termin).

### 4.2 Profil

Entscheidung: Das Profil ist **kein Selbstdarstellungsraum**, sondern bietet die minimale Information, damit sich Menschen beim Treffen wiedererkennen und Empfehlungen funktionieren **[E]**.

| ID | Feld | Pflicht? | Sichtbar für | Prio |
|---|---|---|---|---|
| PRO-01 | Vorname | ja | Ansprechperson des Anbieters; andere Teilnehmende nur bei Freigabe (SOC-01) | P0 |
| PRO-02 | Ort (PLZ/Stadtteil) | ja | niemand (nur für Entfernungen) | P0 |
| PRO-03 | Interessen (aus festem Katalog, §7.2) | nein | niemand (nur für Empfehlungen) | P0 |
| PRO-04 | Zeitvorlieben (vormittags, nachmittags, abends, Wochenende) | nein | niemand | P0 |
| PRO-05 | Lebenssituation („gerade im Ruhestand“, „neu hier“, „möchte Neues ausprobieren“) | nein | niemand (nur für Einstieg und Empfehlungen) | P0 |
| PRO-06 | Foto | nein | nur andere Teilnehmende desselben Termins **und** nur bei Freigabe | P0 |
| PRO-07 | Kurzvorstellung (max. 140 Zeichen) | nein | wie PRO-06 | P0 |
| PRO-08 | Persönliche Mobilitäts- und Zugänglichkeitsfilter (z. B. „nur stufenlos“) | nein | niemand | P0 |
| PRO-09 | Nachname, Geburtsdatum, Alter, Geschlecht | **wird nicht erhoben** | — | — |

**Entscheidungen zu weiteren sozialen Funktionen:**

| Funktion | Entscheidung | Grund |
|---|---|---|
| Teilnahmehistorie | **P0, nur für die Person selbst sichtbar** („Meine Termine“: kommend und vergangen) | Grundlage für Wiederkehr und Empfehlungen; öffentlich hätte sie keinen Nutzen, aber ein Risiko |
| Favoriten („Merken“) | **P0** | Geringer Aufwand, hilft der zögernden Person, die noch nicht zusagen will |
| Kontaktmöglichkeiten | **Nur über Doppeltes Ja** (SOC-04), keine freien Nachrichten | Schutz vor Betrug und Belästigung; die Moderationslast bleibt beherrschbar |
| „Gemeinsame Aktivitäten“ | **P1:** „Mit X warst du bei …“ nur für Kontakte mit Doppeltem Ja | Ohne bestätigten Kontakt wäre das eine Überwachungsfunktion |
| Öffentliche Bewertungen (Sterne) | **Nie** | Ehrenamtliche Gruppen werden durch Sterne beschädigt; erfundene Bewertungen; kein Mehrwert gegenüber der Erwartungskarte |
| Erfahrungsberichte | **P1:** kurzes, vom Anbieter freigegebenes Zitat „Das sagen Neue“; **P0:** privates Feedback (FUP-03) | Sozialer Beweis ohne Pranger |
| Follower, Likes, Feed, Profilbesucher | **Nie** | Kein Beitrag zu Teilnahmen |

## 5. Kernfunktionen für Personen

### 5.1 Entdecken

| ID | Anforderung | Prio |
|---|---|---|
| DIS-01 | Startseite „**Diese Woche in deiner Nähe**“: Termine der nächsten 7 Tage, sortiert nach Passung (§7.3), in Abschnitten: *Heute & morgen*, *Besonders gut für Neue*, *Jede Woche wieder*. | P0 |
| DIS-02 | Filter als sichtbare Auswahlchips, nicht in einem versteckten Menü: **Wann** (heute, morgen, Wochenende, diese Woche, nächste Woche; vormittags, nachmittags, abends) · **Entfernung** (1, 3, 5, 10, 25 km) · **Interesse** (Katalog §7.2) · **Kosten** (kostenlos, bis 10 €, alle) · **Zugänglichkeit** (stufenlos, Sitzmöglichkeit, ÖPNV unter 300 m, WC vorhanden) · **Anstrengung** (leicht, mittel, anspruchsvoll) · **Gruppengröße** (klein bis 8, mittel 9–20, groß ab 21) · **Art** (einmalig, regelmäßig) · **„Neue willkommen“** | P0 |
| DIS-03 | Freitextsuche über Titel, Beschreibung, Anbieter und Ort; tolerant gegenüber Tippfehlern | P0 |
| DIS-04 | Listenansicht mit Karten-Kacheln: Titel, nächster Termin (Wochentag, Datum, Uhrzeit), Entfernung, Kosten, Symbol für Anstrengung, NW-Kennzeichen, Hinweis „x Neue angemeldet“ | P0 |
| DIS-05 | Kartenansicht | P1 |
| DIS-06 | Leere Ergebnisse nennen immer den Grund und eine Lösung („Keine Termine im Umkreis von 3 km. Auf 10 km erweitern?“) | P0 |
| DIS-07 | Gespeicherte Filter („Meine Suche“) als Grundlage der Wochenübersicht | P1 |

**Akzeptanzkriterien:**
- Die Startseite lädt auf einem Mittelklasse-Smartphone im 4G-Netz in **unter 2,5 s** (Largest Contentful Paint, Median) **[E]**.
- Jeder Filter lässt sich mit einem Tipp setzen und lösen. Aktive Filter sind immer sichtbar, mit „Alle Filter zurücksetzen“.
- Im Usability-Test finden 80 % der Testpersonen innerhalb von **60 Sekunden** eine Aktivität, die zu einer vorgegebenen Aufgabe passt („Etwas Kostenloses am Samstagvormittag, nicht weiter als 5 km“) **[H]**.
- Ein Termin, der vorbei oder abgesagt ist, erscheint nie in den Ergebnissen.

### 5.2 Aktivitätsseite

| ID | Anforderung | Prio |
|---|---|---|
| ACT-01 | Oben: Titel, Anbieter (mit Verifizierungskennzeichen), **nächster Termin**, Ort mit Adresse und Link „Route“, Kosten, NW-Kennzeichen, primäre Schaltfläche **„Ich komme“** | P0 |
| ACT-02 | **Erwartungskarte** (§5.3) direkt darunter, vor der freien Beschreibung | P0 |
| ACT-03 | Freie Beschreibung (max. 1.500 Zeichen) | P0 |
| ACT-04 | Fotos des Ortes bzw. der Gruppe (max. 5), mindestens ein **Foto des Treffpunkts** für NW-Aktivitäten | P0 |
| ACT-05 | Bei wiederkehrenden Aktivitäten: Liste der nächsten 6 Termine, jeder einzeln wählbar | P0 |
| ACT-06 | Teilnahmehinweis: „**8 über SENCON angemeldet, davon 3 zum ersten Mal**“. Zusätzlich sichtbare Teilnehmende gemäß SOC-01 (nur für Angemeldete). | P0 |
| ACT-07 | Ansprechperson mit Vorname, Rolle und Foto (bei NW Pflicht) sowie Schaltfläche **„Frage stellen“** (NEW-04) | P0 |
| ACT-08 | „Merken“, „Teilen“ (System-Teilen-Dialog bzw. Link kopieren), „In Kalender“ (.ics) | P0 |
| ACT-09 | „Stand der Angaben: vom Anbieter bestätigt am TT.MM.JJJJ“ | P0 |
| ACT-10 | „Problem melden“ (falsche Angaben, findet nicht statt, unangemessen) | P0 |
| ACT-11 | „Das sagen Neue“ (vom Anbieter freigegebene Zitate) | P1 |

### 5.3 Erwartungskarte (Pflichtfelder für jede Aktivität)

| Feld | Werte / Format | Pflicht |
|---|---|---|
| Was passiert? | 1–3 Sätze, klar und konkret („Wir gehen 5 km in gemütlichem Tempo, danach Kaffee im Café X.“) | ja |
| Ablauf | Bis zu 5 Zeilen mit Uhrzeit („10:00 Treffen am Eingang · 10:15 Start · 12:00 Einkehr“) | ja |
| Dauer | Minuten | ja |
| Anstrengung | leicht / mittel / anspruchsvoll + optional ein erklärender Satz | ja |
| Gruppengröße | üblich: von–bis | ja |
| Altersmischung | „meist 60–75“ / „gemischt“ / frei (optional, hilft der Einschätzung) | nein |
| Kosten | kostenlos / Betrag + wofür / „Spende erwünscht“; Zahlung vor Ort bar oder per Karte | ja |
| Mitbringen | Freitext oder „nichts“ | ja |
| Vorkenntnisse | keine / Grundkenntnisse / erfahren | ja |
| Anmeldung | „Anmeldung erforderlich (max. N Plätze)“ oder „Einfach kommen, Anmeldung hilft uns bei der Planung“ | ja |
| Zugänglichkeit | stufenlos (ja/nein/teilweise), Sitzmöglichkeit, WC, ÖPNV-Haltestelle + Entfernung, Parken | ja (mind. stufenlos + ÖPNV) |
| Bei schlechtem Wetter | findet statt / Ausweichort / fällt aus (nur bei Aktivitäten draußen) | bedingt |
| Neue willkommen | ja/nein; bei ja: Ansprechperson und Neuen-Treffpunkt (Beschreibung + Foto) | ja |

**Akzeptanzkriterien:**
- Eine Aktivität kann ohne alle Pflichtfelder nicht zur Prüfung eingereicht werden.
- Die Erwartungskarte wird immer in derselben Reihenfolge und mit denselben Symbolen angezeigt. Fehlende optionale Felder werden ausgeblendet, nicht als „k. A.“ angezeigt.

### 5.4 Anmeldung

| ID | Anforderung | Prio |
|---|---|---|
| REG-01 | „Ich komme“ meldet die Person verbindlich für **einen Termin** an. Bei wiederkehrenden Aktivitäten zusätzlich: „Auch für die folgenden Termine?“ (nein / die nächsten 4). | P0 |
| REG-02 | Teil der Anmeldung (ein Bildschirm, alles optional): „**Möchten Sie nicht allein hingehen?**“ → Begleitwunsch (§5.6) · „Frage an die Ansprechperson?“ · „Für andere Teilnehmende sichtbar sein?“ (SOC-01). Die Teilnahme lässt sich auch ohne diese Angaben abschließen. | P0 |
| REG-03 | Bei begrenzten Plätzen: Platz garantiert, solange frei; sonst **Warteliste** mit automatischem Nachrücken und Benachrichtigung (Rückmeldefrist 24 h, bei weniger als 48 h vor Beginn: 4 h) | P0 |
| REG-04 | Abmelden mit einem Tipp, bis zum Beginn möglich. Kein Rechtfertigungszwang; optional ein Grund aus einer Liste. | P0 |
| REG-05 | „Ich bringe jemanden mit“: Anzahl der Begleitpersonen ohne Konto (max. 2) | P0 |
| REG-06 | Bezahlte Buchung über SENCON | P2 |

**Akzeptanzkriterien:**
- Nach der Anmeldung erhält die Person **sofort** eine Bestätigung (Bildschirm und E-Mail bzw. SMS) mit allen Angaben aus NOT-01.
- Der Anbieter sieht die Anmeldung **sofort** in seiner Teilnehmerliste (ANB-08).
- Eine Person kann denselben Termin nicht doppelt buchen. Überschneidungen mit eigenen Terminen werden als Hinweis angezeigt, aber nicht blockiert.

### 5.5 Kennenlernen

| ID | Anforderung | Prio |
|---|---|---|
| SOC-01 | **Sichtbarkeit pro Termin:** Die Person entscheidet bei jeder Anmeldung: „Für andere Angemeldete dieses Termins sichtbar (Vorname, Foto, Kurzvorstellung)“. **Standard: aus.** Sichtbar nur für Personen, die für **denselben Termin** angemeldet sind, nie für Gäste. Voraussetzung: verifizierte Mobilnummer (SAF-06); wer per E-Mail registriert ist, bestätigt beim ersten Einschalten einmalig seine Nummer per Code. | P0 |
| SOC-02 | Bei NW-Aktivitäten zusätzlich die Kennzeichnung „zum ersten Mal dabei“ (nur bei Sichtbarkeit) | P0 |
| SOC-03 | **Keine** freien Direktnachrichten zwischen Personen | P0 |
| SOC-04 | **Doppeltes Ja:** Nach einem gemeinsam besuchten Termin (beide haben „Ich war da“ bestätigt) kann jede Person bei anderen sichtbaren Teilnehmenden „Gern wiedersehen“ wählen. Nur bei Gegenseitigkeit erhalten beide eine Nachricht und können freiwillig eine Kontaktart freigeben (E-Mail oder Telefon). Ohne Gegenseitigkeit erfährt niemand etwas von der Wahl. | P0 |
| SOC-05 | Termin-Chat für Angemeldete (Ankündigungen, „Wer nimmt den Bus um 9:40?“), moderiert, mit Meldefunktion | P1 |
| SOC-06 | 1:1-Nachrichten nur zwischen Kontakten mit Doppeltem Ja | P1 |

### 5.6 Der erste Besuch (das Herzstück)

Ziel: Jede Person, die nicht allein hingehen möchte, hat **vor** dem Termin eine konkrete Verabredung mit einem Menschen. Der vollständige Ablauf steht in [USER_FLOWS UF-06/07](USER_FLOWS.md).

Es gibt drei Wege, nach steigendem Aufwand geordnet. Alle gelten nur für NW-Aktivitäten **[E]**:

| Weg | Was passiert | Wer organisiert es im P0 | Automatisierung |
|---|---|---|---|
| **A: Neuen-Treffpunkt** (Standard) | Jeder NW-Termin hat einen Treffpunkt 10 Minuten vor Beginn. Die Ansprechperson holt dort **alle** Erstbesucher ab. Die Person sieht vorab Namen, Foto und Treffpunktfoto. | Anbieter (Teil der NW-Zusage) | P0 vollständig automatisch (Information, Liste für den Anbieter) |
| **B: Gemeinsam mit anderen Neuen** | Wer „Ich gehe lieber mit jemandem zusammen hin“ wählt, wird mit anderen Neuen desselben Termins für die gemeinsame Anreise oder ein Treffen vorher verbunden. | **Community-Team manuell** (Team-Konsole zeigt offene Wünsche; das Team ruft an oder schreibt, Kontaktdaten werden nur mit Einwilligung weitergegeben) | P1: automatischer Vorschlag + Doppelte Bestätigung |
| **C: Persönlicher Kontakt vorab** | Wer möchte, bekommt vorher einen Anruf von der Ansprechperson oder vom Community-Team („Ich ruf Sie kurz an und erzähle, wie es abläuft“). | Anbieter oder Community-Team, manuell | Bleibt bewusst manuell; P1: Terminbuchung für den Rückruf |

| ID | Anforderung | Prio |
|---|---|---|
| NEW-01 | Jede NW-Aktivität hat Ansprechperson (Vorname, Rolle, Foto) und Neuen-Treffpunkt (Text + Foto). Ohne diese Angaben gibt es keine NW-Kennzeichnung. | P0 |
| NEW-02 | Begleitwunsch bei der Anmeldung: (a) „Ich nutze den Neuen-Treffpunkt“ (Standard bei Erstbesuch), (b) „Ich möchte mit anderen Neuen zusammen hingehen“, (c) „Ich hätte gern vorher einen kurzen Anruf“. Für (b) und (c) ist eine verifizierte Mobilnummer nötig (SAF-06), die bei Bedarf in diesem Schritt einmalig per Code bestätigt wird. | P0 |
| NEW-03 | Begleitwünsche (b) und (c) erscheinen in der Team-Konsole mit Frist (Termin minus 48 h) und Status *offen / in Arbeit / vermittelt / nicht möglich*. Die Person erhält in jedem Fall bis spätestens 24 h vor dem Termin eine Rückmeldung. | P0 |
| NEW-04 | **„Frage stellen“**: Die Frage geht per E-Mail an den Anbieter (die Ansprechperson antwortet über einen Link, ohne Login). Die Antwort erscheint bei der Person (E-Mail + „Meine Termine“). Bleibt die Frage 48 h unbeantwortet, wird sie an das Community-Team eskaliert. | P0 |
| NEW-05 | Ansicht „Mein erster Besuch“ in der Erinnerung und auf der Terminseite: Treffpunktfoto, Uhrzeit (10 Min. vorher), Ansprechperson mit Foto, eventuelle Begleitung, „Was mitbringen“, Telefonnummer für den Notfall (vom Anbieter freigegeben, alternativ Community-Team) | P0 |
| NEW-06 | Kurzfristig verhindert? „Ich komme doch nicht“ benachrichtigt automatisch die vermittelte Begleitung und den Anbieter. | P0 |
| NEW-07 | Ehrenamtliche **SENCON-Lotsen**, die Neue zum ersten Termin begleiten (verifiziert, geschult) | P1 (manuelles Pilotprogramm bei Bedarf schon in P0) |

**Akzeptanzkriterien:**
- **100 %** der Begleitwünsche (b)/(c) haben 24 h vor dem Termin den Status *vermittelt* oder *nicht möglich*, wobei *nicht möglich* der Person mitgeteilt wird, mit Angebot von Weg A **[E]**.
- Mindestens **90 %** der Fragen werden innerhalb von 48 h beantwortet (vom Anbieter oder vom Team).
- Rückmeldung nach dem Termin: Mindestens **85 %** der Erstbesucher eines NW-Termins geben an, dass sie abgeholt bzw. begrüßt wurden **[H]** (Zielwert wie in MVP_SCOPE §5). Liegt ein Anbieter wiederholt darunter, verliert er das NW-Kennzeichen (ANB-12).

### 5.7 Nachbereitung und Wiederkehr

| ID | Anforderung | Prio |
|---|---|---|
| FUP-01 | Am Tag nach dem Termin um 10 Uhr: „**Wie war’s?**“ mit einer Frage und drei Antworten: *War da, komme wieder* · *War da, war nicht meins* · *War nicht da*. Beantwortbar mit einem Tipp direkt aus der E-Mail. | P0 |
| FUP-02 | Bei *komme wieder*: nächster Termin derselben Aktivität mit „**Wieder dabei**“ (1 Tipp) + Option „Jede Woche merken“ | P0 |
| FUP-03 | Optional: privates Feedback in 2 Fragen („Wurden Sie begrüßt?“ ja/nein · „Möchten Sie dem Anbieter etwas sagen?“ Freitext). Der Anbieter sieht Antworten nur gesammelt und erst ab 3 Antworten. Freitext wird ohne Namen weitergegeben. | P0 |
| FUP-04 | „Gern wiedersehen“ (SOC-04) für sichtbare Mit-Teilnehmende | P0 |
| FUP-05 | Bei *war nicht meins*: optionaler Grund (zu anstrengend, zu groß, zu weit, Menschen passten nicht, anderes) → 2 alternative Vorschläge, die diesen Grund berücksichtigen | P0 |
| FUP-06 | Bei *war nicht da*: keine Nachfrage, kein Vorwurf. Nur das Angebot „Nächster Termin?“. | P0 |

### 5.8 Empfehlungen

| ID | Anforderung | Prio |
|---|---|---|
| REC-01 | Regelbasierte Passung (§7.3), **keine Black Box**, kein Machine Learning im P0/P1 | P0 |
| REC-02 | „Ähnliche Aktivitäten“ auf jeder Aktivitätsseite (3 Stück) | P0 |
| REC-03 | Nach FUP-01: „Das könnte Ihnen auch gefallen“ (2 Stück) | P0 |
| REC-04 | Erklärung „Warum sehe ich das?“ (z. B. „Weil Sie *Wandern* gewählt haben und es 2 km entfernt ist“) | P1 |
| REC-05 | Einstiegsplan für neue Personen: „Ihre ersten 4 Wochen“ mit 3 Schnupperterminen aus der Lebenssituation (PRO-05) | P1 |

### 5.9 Benachrichtigungen

Der vollständige Plan mit Zeitpunkten steht in [USER_FLOWS §Benachrichtigungsplan](USER_FLOWS.md#benachrichtigungsplan).

| ID | Anforderung | Prio |
|---|---|---|
| NOT-01 | **Anmeldebestätigung** sofort: Titel, Datum, Uhrzeit, Ort, Route, Kosten, Mitbringen, Neuen-Treffpunkt, Ansprechperson, .ics-Datei, Abmeldelink | P0 |
| NOT-02 | **Erinnerung** am Vortag um 17 Uhr (Beginn vor 13 Uhr) bzw. am Termintag um 9 Uhr (Beginn ab 13 Uhr); Kanal nach Wahl (E-Mail, SMS, Push) | P0 |
| NOT-03 | **Änderung oder Absage** sofort an alle Angemeldeten, bei weniger als 48 h vor dem Termin zusätzlich per SMS, sofern eine Nummer vorliegt | P0 |
| NOT-04 | **Wochenübersicht** (opt-in, Standard: an bei Konten mit Interessen): einmal pro Woche, Donnerstag 16 Uhr **[H, Zeitpunkt wird getestet]**, max. 5 Vorschläge + eigene kommende Termine | P0 |
| NOT-05 | **Nachbereitung** gemäß FUP-01 | P0 |
| NOT-06 | **Warteliste:** Platz frei | P0 |
| NOT-07 | **Antwort auf Frage** (NEW-04) und **Begleitung vermittelt** (NEW-03) | P0 |
| NOT-08 | **Doppeltes Ja** bestätigt | P0 |

**Regeln (verbindlich) [E]:**
1. **Höchstens eine** nicht-transaktionale Nachricht pro Woche (= Wochenübersicht). Transaktional sind nur NOT-01/02/03/05/06/07/08.
2. Keine Benachrichtigungen zwischen **20 und 8 Uhr**. Ausnahme: Absage am selben Tag.
3. Jede Nachrichtenart lässt sich einzeln abbestellen, direkt aus der Nachricht, mit einem Klick.
4. Verboten: „Du hast X verpasst“, „Y hat dein Profil angesehen“, Countdown-Druck, Streaks und Abzeichen, künstliche Verknappung.
5. Nach 8 Wochen ohne Öffnung pausiert die Wochenübersicht automatisch, mit einer letzten Nachricht „Wir pausieren die Übersicht, hier wieder einschalten“.

**Akzeptanzkriterien:** Ein automatisierter Test prüft für einen simulierten Monat, dass keine Person mehr als die erlaubten nicht-transaktionalen Nachrichten erhält und keine Nachricht im Ruhefenster versendet wird.

## 6. Anbieter

### 6.1 Wie Aktivitäten auf SENCON gelangen [E]

| Quelle | Weg im P0 | Weg ab P1 | Wer pflegt |
|---|---|---|---|
| **Vereine** | Persönliche Ansprache durch das Community-Team → Selbstpflege im Anbieterbereich **oder** Pflege durch das Team mit Freigabe per Link | Selbstpflege | Anbieter |
| **Kommunale Einrichtungen** (Seniorenbüro, Stadtteilzentrum, Bibliothek) | Partnerschaft → das Team überträgt das Programm, die Einrichtung bestätigt | iCal-/CSV-Import | Team → Import |
| **Volkshochschule** | Das Team überträgt ausgewählte Kurse (nur solche mit „Neue willkommen“-Charakter, z. B. offene Treffs, Schnupperkurse) | Import aus Kursdaten (Format klären) | Team → Import |
| **Wohlfahrtsverbände, Kirchengemeinden** | Wie kommunale Einrichtungen | Wie oben | Team → Anbieter |
| **Freizeitgruppen / Initiativen** (Stammtisch, Wandergruppe ohne e. V.) | Persönliches Gespräch, Verifizierung einer verantwortlichen Person | Selbstpflege | Anbieter |
| **Private Organisatoren** (Gastgeber) | **Nur nach persönlichem Kennenlernen** durch das Team, Gastgeber-Vereinbarung; nur an öffentlichen Orten | Gastgeber-Programm mit Schulung | Gastgeber |
| **Gewerbliche Anbieter** (Tanzschule, Fitnessstudio, Café-Veranstaltung) | **Nicht im Pilot** | Zugelassen mit Regeln (§6.5) und Kennzeichnung „gewerblich“ | Anbieter |

### 6.2 Anbieterbereich (Web, Desktop und Mobil)

| ID | Anforderung | Prio |
|---|---|---|
| ANB-01 | Anbieterregistrierung: Name, Typ, verantwortliche Person (Vor- und Nachname, E-Mail, Telefon), Webseite bzw. Nachweis | P0 |
| ANB-02 | **Verifizierung** vor der ersten Veröffentlichung, siehe [SAFETY_AND_TRUST §4](SAFETY_AND_TRUST.md#4-verifizierung-von-anbietern) | P0 |
| ANB-03 | Aktivität anlegen: geführtes Formular in 4 Schritten (Grundlagen → Erwartungskarte → Termine → Neue willkommen), Entwurf speicherbar, Vorschau wie für Personen | P0 |
| ANB-04 | Termine: einmalig oder wiederkehrend (wöchentlich, 14-täglich, monatlich am n-ten Wochentag), Ausnahmen einzelner Termine | P0 |
| ANB-05 | Aktivität duplizieren | P0 |
| ANB-06 | Termin absagen (Pflichtgrund, kurzer Text an Angemeldete) / Aktivität pausieren / beenden | P0 |
| ANB-07 | Änderungen an Zeit, Ort oder Kosten lösen NOT-03 aus; sonstige Änderungen nicht | P0 |
| ANB-08 | **Teilnehmerliste pro Termin:** Vorname, „zum ersten Mal“, Begleitwunsch, mitgebrachte Personen, offene Fragen. Druck- und PDF-Ansicht. **Keine** E-Mail-Adressen oder Telefonnummern der Personen. Einzige Ausnahme: Bei einem Anrufwunsch (Weg C), den der Anbieter selbst übernimmt, wird nur diese Telefonnummer bis zum Termin angezeigt, und der Zugriff wird protokolliert (SAF-Matrix §5.1). | P0 |
| ANB-09 | Fragen beantworten über einen Link aus der E-Mail, ohne Login (Link nur für diese Frage gültig, 14 Tage) | P0 |
| ANB-10 | Kennzahlen pro Aktivität: Anmeldungen, Erstbesucher, Anteil „komme wieder“, gesammeltes Feedback (FUP-03) | P0 (einfach) |
| ANB-11 | **Aktualitätsprüfung:** Für jede laufende Aktivität alle 6 Wochen die E-Mail „Läuft das noch so?“ mit 1-Klick-Bestätigung. Ohne Bestätigung nach 14 Tagen: Erinnerung + Info an das Team; nach 21 Tagen wird die Aktivität automatisch verborgen (kein Löschen). | P0 |
| ANB-12 | NW-Kennzeichen wird entzogen, wenn innerhalb von 8 Wochen ≥ 2 Erstbesucher melden, nicht begrüßt worden zu sein, oder Fragen wiederholt unbeantwortet bleiben (Entscheidung durch das Team nach Rücksprache) | P0 (manuell) |
| ANB-13 | Mehrere Benutzer pro Anbieter (Rollen: Verwaltung, Ansprechperson) | P1 |
| ANB-14 | Import iCal/CSV | P1 |
| ANB-15 | Schnittstelle zu Vereinssoftware und VHS-Systemen | P2 |

**Akzeptanzkriterien:**
- Ein verifizierter Anbieter legt eine wöchentliche Aktivität mit Erwartungskarte und NW in **unter 10 Minuten** an (Usability-Test mit 5 Vereinsvertretern; Ziel 4 von 5) **[H]**.
- Pflege durch das Team: Der Anbieter erhält eine E-Mail mit Vorschau und den Optionen „Passt, veröffentlichen“ / „Korrektur“. Ohne Freigabe wird nichts veröffentlicht.
- Nach Ablauf der Frist in ANB-11 ist eine nicht bestätigte Aktivität in keiner Suche mehr sichtbar. Aufruf über einen geteilten Link zeigt „Derzeit nicht aktuell bestätigt“.

### 6.3 Prüfung und Freigabe von Aktivitäten

| Situation | Prüfung | Frist |
|---|---|---|
| Neuer Anbieter, erste **3** Aktivitäten | Vorab durch das Team (Vollständigkeit, Regeln §6.5, Plausibilität des Ortes) | 2 Werktage |
| Verifizierter Anbieter, weitere Aktivitäten | Sofort online, **Stichprobe** von 20 % durch das Team innerhalb von 3 Werktagen | — |
| Änderungen bestehender Aktivitäten | Sofort online; Änderungen an Titel und Beschreibung im Protokoll sichtbar für das Team | — |
| Gastgeber (Privatperson) | **Jede** Aktivität vorab, Ort muss öffentlich sein | 2 Werktage |
| Meldung durch Personen (ACT-10) | Siehe [SAFETY_AND_TRUST §6](SAFETY_AND_TRUST.md#6-moderation-und-meldungen) | — |

### 6.4 Entfernung

- Der Anbieter beendet eine Aktivität → sie ist sofort unsichtbar. Angemeldete künftiger Termine erhalten eine Absage.
- Das Team entfernt eine Aktivität bei Regelverstoß → Begründung an den Anbieter, Widerspruch per E-Mail möglich.
- Beendete Aktivitäten werden nach 12 Monaten gelöscht, Teilnahmedaten anonymisiert (siehe [SAFETY_AND_TRUST §8](SAFETY_AND_TRUST.md#8-datenlöschung-und-aufbewahrung)).

### 6.5 Inhaltsregeln für Aktivitäten [E]

Nicht zugelassen: Verkaufsveranstaltungen (inklusive „Kaffeefahrten“), Finanz-, Versicherungs- und Anlageberatung, Heilsversprechen oder Gesundheitsbehandlungen, Strukturvertrieb, Partnervermittlung und Dating, parteipolitische Werbeveranstaltungen (im Pilot), religiöse Werbung (Gottesdienste und offene Gemeindeangebote sind zulässig, wenn sie offen für alle sind), Treffen in Privatwohnungen beim **ersten** Kontakt, Aktivitäten ohne festen Ort.

Gewerbliche Anbieter (ab P1): nur mit offen ausgewiesenem Preis, kein Abschluss vor Ort, eine kostenlose oder Schnupperteilnahme muss möglich sein.

## 7. Entdeckungslogik

### 7.1 Datenqualität vor Algorithmus [E]

Empfehlungen sind nur so gut wie die Angaben. Deshalb: strukturierte Pflichtfelder (§5.3), Aktualitätsprüfung (ANB-11), Problemmeldungen (ACT-10).

### 7.2 Interessenkatalog (fest, 12 Kategorien) [E]

Bewegung & Sport · Wandern & Natur · Radfahren · Tanzen · Musik & Singen · Kreativ & Handwerk · Kultur & Ausflüge · Sprachen & Lernen · Spiele & Denksport · Essen, Kochen & Geselligkeit · Garten & Umwelt · Engagement & Helfen

Jede Aktivität gehört zu 1–2 Kategorien. Der Katalog wird nach dem Pilot anhand der Suchbegriffe überprüft.

### 7.3 Passung (Ranking-Regel für P0)

Harte Filter: Termin in der Zukunft und nicht abgesagt, Aktivität aktuell bestätigt, innerhalb der gewählten Entfernung, persönliche Zugänglichkeitsfilter (PRO-08) erfüllt.

Punktwert (0–100):

| Faktor | Gewicht | Regel |
|---|---|---|
| Interesse | 35 | Kategorie in PRO-03 = 35; keine Interessen angegeben = 15 für alle |
| Entfernung | 25 | linear: 0 km = 25 … gewählter Radius = 0 |
| Zeit | 15 | passt zu PRO-04 = 15; sonst 5 |
| Neue willkommen | 15 | NW = 15 (bei Personen ohne Teilnahmen); 5 sonst |
| Wiederkehrend | 10 | regelmäßige Aktivität = 10 (begünstigt Gewohnheitsbildung) |

Abzug: Kategorie und Gründe aus „war nicht meins“ (FUP-05) −20 für 60 Tage. Gleichstand: früherer Termin zuerst.
**Vielfalt:** max. 2 Termine desselben Anbieters in den ersten 10 Ergebnissen.
Die Gewichte sind Annahmen **[A]** und werden nach 6 Pilotwochen anhand der Anmeldequote pro Position überprüft.

## 8. Team-Konsole (intern)

| ID | Anforderung | Prio |
|---|---|---|
| OPS-01 | Anbieterprüfung (Warteschlange, Nachweise, Status, Notizen) | P0 |
| OPS-02 | Aktivitätsprüfung (Vorab-Warteschlange, Stichproben) | P0 |
| OPS-03 | Pflege im Auftrag des Anbieters + Freigabe-Mail | P0 |
| OPS-04 | Begleitwünsche (NEW-03) mit Fristen und Kontaktdaten (nur bei Einwilligung) | P0 |
| OPS-05 | Eskalierte Fragen (NEW-04) | P0 |
| OPS-06 | Meldungen und Sperren ([SAFETY_AND_TRUST §6](SAFETY_AND_TRUST.md#6-moderation-und-meldungen)) | P0 |
| OPS-07 | Aktualitätsstatus aller Aktivitäten | P0 |
| OPS-08 | Kennzahlenübersicht (§10) | P0 |
| OPS-09 | Protokoll aller Team-Zugriffe auf personenbezogene Daten | P0 |

**Entscheidung:** Die Team-Konsole darf im P0 einfach sein (ein Admin-Framework bzw. generierte Oberflächen). Was wenige Male pro Woche vorkommt, darf über Tabellen und Telefon laufen. Siehe [MVP_SCOPE §3](MVP_SCOPE.md#3-manuell--automatisiert--später).

## 9. Barrierefreiheit (verbindlich, P0) [E]

- WCAG 2.2 Stufe AA für alle Oberflächen für Personen und Anbieter.
- Funktioniert mit 200 % Systemschriftgröße ohne horizontales Scrollen oder abgeschnittene Texte.
- Mindestgröße für Touch-Ziele 44 × 44 px. Keine Funktion ist ausschließlich über Gesten erreichbar.
- Kontrast mindestens 4,5:1 (Text) bzw. 3:1 (große Schrift, Bedienelemente).
- Tests mit VoiceOver (iOS) und TalkBack (Android) vor dem Start.
- Sprache: einfache, aber erwachsene Sprache; Sie-Form als Standard **[E]** (wird in den Interviews getestet **[H]**).
- Rechtslage: Kleinstunternehmen, die Dienstleistungen erbringen, sind vom BFSG ausgenommen **[F]** ([IHK Schwaben](https://www.ihk.de/schwaben/produktmarken/beratung-und-service/recht-und-steuern/onlinerecht/barrierefreiheitsstaerkungsgesetz-6292836)). Ob SENCON überhaupt in den Anwendungsbereich fällt, ist ungeklärt. **Unabhängig davon gilt der Standard oben, weil er für die Zielgruppe produktentscheidend ist.**

## 10. Messung (P0)

| Ereignis | Zweck |
|---|---|
| Aktivitätsseite angesehen, Anmeldung, Abmeldung, Begleitwunsch (Art) | Trichter |
| „Wie war’s?“-Antwort (inklusive „war nicht da“) | Teilnahme und Wiederkehr (Nordstern) |
| Frage gestellt / beantwortet / Antwortzeit | NW-Qualität |
| Doppeltes Ja angefragt / bestätigt | Kontaktentstehung |
| Wochenübersicht geöffnet / Klick / Anmeldung aus der Übersicht | Kanalwirkung |
| Aktualitätsbestätigung des Anbieters / Fristablauf | Datenqualität |

Datenschutzfreundliche Messung ohne Tracking durch Dritte und ohne Werbe-IDs; Details in [SAFETY_AND_TRUST §7](SAFETY_AND_TRUST.md#7-datenschutz).

## 11. Nicht-funktionale Anforderungen

| ID | Anforderung |
|---|---|
| NFR-01 | Hosting und alle Auftragsverarbeiter mit Datenverarbeitung in der EU/im EWR |
| NFR-02 | Verfügbarkeit ≥ 99,5 % pro Monat (Pilot); Versand von Erinnerungen hat Vorrang (Warteschlange mit Wiederholung) |
| NFR-03 | Backups täglich, verschlüsselt, Wiederherstellung getestet vor dem Start |
| NFR-04 | Alle Zeiten in Europe/Berlin; Sommer- und Winterzeit korrekt bei Serienterminen |
| NFR-05 | Mehrsprachigkeit: im P0 nur Deutsch; die Architektur erlaubt weitere Sprachen |
| NFR-06 | Unterstützte Browser: aktuelle und vorherige Hauptversion von Safari (iOS), Chrome (Android), Edge, Firefox |
