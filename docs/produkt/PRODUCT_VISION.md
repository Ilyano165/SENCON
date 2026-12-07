# SENCON: Produktvision und Positionierung

**Stand:** 7. Dezember 2026 · **Version 2** (nach der zweiten Produktprüfung) · **Status:** verbindliche Arbeitsgrundlage für den UX-Prototyp und den Pilot
**Basis:** [Strategiebericht](../strategie/SENCON_Strategiebericht.md)
**Zugehörige Dokumente:** [PRODUCT_REQUIREMENTS](PRODUCT_REQUIREMENTS.md) · [MVP_SCOPE](MVP_SCOPE.md) · [USER_FLOWS](USER_FLOWS.md) · [FEATURE_PRIORITIES](FEATURE_PRIORITIES.md) · [BUSINESS_MODEL](BUSINESS_MODEL.md) · [SAFETY_AND_TRUST](SAFETY_AND_TRUST.md) · [PRODUCT_DECISIONS](PRODUCT_DECISIONS.md)

Kennzeichnung: **[F]** Fakt mit Quelle · **[A]** Annahme · **[H]** Hypothese, im Pilot zu prüfen · **[E]** Entscheidung des Produktteams

> **Name:** „SENCON“ ist in allen Dokumenten **Arbeitstitel**. Die Marke ist rechtlich nicht geprüft, und der Bestandteil „Sen-“ steht im Konflikt mit der altersneutralen Positionierung (siehe Strategiebericht, Kap. 10). In Nutzertexten und Oberflächen wird deshalb nirgends „Senior“ verwendet **[E]**.

---

## 1. Das Problem

Menschen in einer Umbruchphase (Ruhestand, Umzug, Verlust des gewohnten Umfelds) wollen neue Menschen treffen und etwas unternehmen. Drei Hürden halten sie davon ab:

| # | Hürde | Belegt durch |
|---|---|---|
| 1 | **Unsichtbarkeit:** Angebote gibt es, aber sie sind über VHS-Hefte, Vereinsseiten, Aushänge und geschlossene WhatsApp-Gruppen verstreut. | [A]; WhatsApp-Gruppen setzen eine Einladung voraus [F] ([Meta](https://about.fb.com/news/2024/05/events-in-whatsapp-communities/)) |
| 2 | **Unsicherheit beim ersten Mal:** Man weiß nicht, was einen erwartet, und mag nicht allein in eine eingespielte Gruppe gehen. | [H], wird in den Pilot-Interviews geprüft |
| 3 | **Fehlende Fortsetzung:** Nach dem ersten Treffen verläuft es sich, und aus einer Begegnung wird keine Gewohnheit. | [H] |

Auf der Anbieterseite gibt es das Gegenstück: Vereine und Gruppen erreichen keine neuen Menschen **[H]**.

**SENCON löst genau diese drei Hürden und nichts anderes [E].**

## 2. Produktversprechen und Positionierung

> **Finde heraus, was in deiner Nähe los ist, wisse genau, was dich erwartet, und geh beim ersten Mal nicht allein.**

*(Interne Formulierung. In Nutzertexten gilt „Sie“, D-04.)*

**Positionierung [E]:** SENCON ist eine **Mitmach-Plattform**: Sie bringt Menschen zu bestehenden Gruppen vor Ort. SENCON ist **kein soziales Netzwerk**. Menschen sehen und kontaktieren sich im Pilot nicht gegenseitig über SENCON; Kontakte entstehen vor Ort. Daraus folgt der Satz für Nutzertexte: *„Hier finden Sie Gruppen in Ihrer Nähe, die sich auf Neue freuen, und beim ersten Mal holt Sie jemand ab.“* Er wird im UX-Prototyp auf Verständlichkeit getestet [H].

Die Wirkung wird nicht an der Zeit in der App gemessen, sondern daran, **wie viele Menschen wiederholt an echten Treffen teilnehmen [E]**.

**Nordstern-Kennzahl:** Anzahl der Personen, die im Monat an **mindestens zwei Terminen bestätigt teilgenommen** haben. Als bestätigt zählt eine Teilnahme, wenn die Person sie in der Nachbereitung bestätigt, der Anbieter das Erscheinen bestätigt oder die Tag-21-Abfrage eine Wiederkehr meldet. Definition und Zielwerte: [MVP_SCOPE §5.6](MVP_SCOPE.md#56-nutzer-nehmen-erneut-teil).

### Die drei Bausteine [E]

| Baustein | Löst Hürde | Kernfunktionen im Pilot |
|---|---|---|
| **1. Finden und Verstehen** | Unsichtbarkeit, Unsicherheit | Katalog geprüfter Aktivitäten, 3 Hauptfilter, **Erwartungskarte** |
| **2. Neue willkommen** | Allein in eine fremde Gruppe | Nur Aktivitäten mit NW-Zusage; Ansprechperson + Vertretung; Neuen-Treffpunkt; Abholbestätigung; „Niemand da?“ |
| **3. Wiederkommen** | Fehlende Fortsetzung | Erinnerung, Nachbereitung mit „Wieder dabei“, Tag-21-Abfrage, Empfehlungen, Wochenübersicht (Opt-in) |

Diese drei Bausteine reichen für den Pilot. Soziale Funktionen zwischen Personen (Sichtbarkeit, Doppeltes Ja, Vermittlung) werden erst gebaut, wenn der Pilot einen Bedarf zeigt, der nicht schon vor Ort gelöst wird (D-07, D-09, D-10 in [PRODUCT_DECISIONS](PRODUCT_DECISIONS.md)).

## 3. Für wen (priorisiert)

Details in [PRODUCT_REQUIREMENTS §2](PRODUCT_REQUIREMENTS.md#2-zielgruppen-und-priorisierung).

| Priorität | Gruppe | Rolle |
|---|---|---|
| **1** | Menschen im Übergang in den Ruhestand (Kern ca. 58–72) | Hauptnutzer |
| **1** | Neu Zugezogene (ca. 55–75) | Hauptnutzer |
| **1** | Vereine, Initiativen (mit Referenzpartner), VHS und kommunale Einrichtungen, die „Neue willkommen“ heißen | Angebotsseite, ohne sie gibt es kein Produkt; im Pilot **nur** Aktivitäten mit NW-Zusage (D-05) |
| **2** | Kommunen und Wohnungsunternehmen | Zahlende Partner (B2B2C) |
| 3 | Allgemein Kontaktsuchende, Wohlfahrtsverbände | Werden mitbedient, aber nicht gezielt gestaltet. Gewerbliche Anbieter erst P1, private Gastgeber erst P2 (D-13) |

Die Altersangaben dienen nur der Ausrichtung. Im Produkt gibt es **keine Altersgrenze und keine Altersabfrage [E]**, nur das Mindestalter von 18 Jahren.

## 4. Warum SENCON statt bestehender Angebote

| Alternative | Was sie gut macht | Was SENCON anders macht |
|---|---|---|
| WhatsApp | Kommunikation in *bestehenden* Gruppen, inklusive Terminen [F] | SENCON bringt Menschen **in** Gruppen, die sie noch nicht kennen. Danach darf die Gruppe gern auf WhatsApp weitermachen. |
| Facebook-Gruppen | Reichweite | Kein Algorithmus-Feed, keine Werbung, verifizierte Anbieter, strukturierte Angaben statt Posts |
| nebenan.de | Nachbarschaft allgemein: Marktplatz, Hilfe, Gruppen, Veranstaltungen [F] ([utopia.de](https://utopia.de/ratgeber/nebenande-die-app-fuer-gute-nachbarschaft-im-test/)) | Nur Aktivitäten, dafür vollständig: Erwartungskarte, Neuen-Treffpunkt, Nachbereitung, Wiederkehr |
| Spond, Klubraum, Vereinssoftware | Organisation von Mitgliedern [F] | SENCON verwaltet keine Mitglieder, sondern bringt **neue**. Ergänzung statt Konkurrenz. |
| Meetup, Timeleft | Entdecken bzw. Treffen mit Fremden [F] | Lokal auch außerhalb der Großstädte, deutschsprachig, bestehende Vereine statt eigener Events, für die Lebensphase um den Ruhestand gestaltet [A] |
| VHS-Heft, Gemeindeblatt | Vertrauenswürdige Angebote | Alle Träger an einem Ort, filterbar, mit Anmeldung, Erinnerung und Begleitung |

## 5. Der tatsächliche Wettbewerbsvorteil

Funktionen lassen sich kopieren. Dauerhaft verteidigen lassen sich nur drei Dinge **[A]**:

1. **Ein lokal gepflegter, aktueller Angebotsbestand.** Jede Stadt braucht Anbieterbeziehungen, Verifizierung und regelmäßige Pflege. Das ist operativ teuer und deshalb schwer zu kopieren.
2. **Das „Neue willkommen“-Versprechen der Anbieter.** Anbieter sagen verbindlich zu, eine Ansprechperson zu benennen, Fragen innerhalb von 48 Stunden zu beantworten und Neue vor Ort abzuholen. Das ist ein Standard, den SENCON definiert und durchsetzt; kein Wettbewerber bietet ihn [H].
3. **Vertrauen.** Keine Werbung, keine Fremdnachrichten, verifizierte Anbieter. Im Segment 55+ ist das ein Wechselgrund und bei Kommunen ein Verkaufsargument [A].

**Konsequenz [E]:** Ein großer Teil der Investition fließt in **lokale Abläufe** (Community-Management, Anbieterpflege), nicht nur in Software. Das Geschäftsmodell muss das tragen, siehe [BUSINESS_MODEL](BUSINESS_MODEL.md).

> **Wirtschaftlicher Vorbehalt [A]:** Nach dem transparenten Beispielmodell trägt sich SENCON nur, wenn pro Stadt **mindestens zwei Zahler** zusammen rund 50.000 €/Jahr zahlen **und** der Betreuungsaufwand auf etwa **0,3 Vollzeitstellen** sinkt. Beides ist unbelegt. Der Pilot misst deshalb die Teamzeit von Anfang an ([MVP_SCOPE §5.8](MVP_SCOPE.md#58-der-betreuungsaufwand-bleibt-vertretbar)).

## 6. Leitprinzipien für alle Produktentscheidungen [E]

1. **Offline vor online.** Jede Funktion muss nachweisbar zu mehr oder besseren Teilnahmen führen. Sonst kommt sie nicht ins Produkt.
2. **Erst manuell, dann automatisiert.** Was das Team in der Pilotstadt von Hand erledigen kann, wird erst programmiert, wenn es nachweislich funktioniert und nicht mehr skaliert.
3. **Würde statt Vereinfachung.** Das Produkt ist barrierefrei für alle (WCAG 2.2 AA). Es gibt keinen „Seniorenmodus“, keine Kindersprache und keine Mitleidsbilder.
4. **Ruhe statt Engagement-Tricks.** Keine Streaks, keine Abzeichen, keine Likes, keine künstlichen Push-Nachrichten.
5. **Privat als Standard.** Im Pilot sind Personen für andere Teilnehmende gar nicht sichtbar. Wenn Sichtbarkeit später kommt (P1), ist sie immer eine aktive, umkehrbare Entscheidung der Person.
6. **Anbieterneutralität.** Kein bezahltes Ranking, keine Werbung. Geld fließt nur für Leistungen, nie für Sichtbarkeit.
7. **Im Zweifel sicher.** Bei Sicherheitsfragen wird konservativ entschieden: lieber eine Funktion später als ein Risiko, das nur mit Moderation beherrschbar ist.

## 7. Bewusste Nicht-Ziele [E]

- Kein allgemeiner Feed, keine Follower, keine Likes.
- Keine freien Direktnachrichten zwischen Fremden, siehe [SAFETY_AND_TRUST](SAFETY_AND_TRUST.md).
- Keine Mitglieder- oder Beitragsverwaltung für Vereine.
- Kein Marktplatz, keine Nachbarschaftshilfe-Börse.
- Kein Dating, keine Partnersuche.
- Keine Pflege-, Notruf- oder Gesundheitsfunktionen.
- Keine öffentlichen Sternebewertungen von Gruppen oder Menschen.

## 8. Langfristige Entwicklung

| Stufe | Zeitraum (Ziel) | Inhalt | Bedingung für den Start |
|---|---|---|---|
| **0: UX-Prototyp** | Woche 0–3 | Klickbarer Prototyp, Usability-Tests (MVP_SCOPE §5) | — |
| **1: Pilot** | Monat 0–6 | Eine Stadt, P0-Umfang, viel manuelle Arbeit | Prototyp-Kriterien erfüllt, Start-Gate (MVP_SCOPE §2) |
| **2: Produkt-Markt-Passung in einer Stadt** | Monat 6–12 | P1 nach Auslösern: Kennenlernfunktionen (Sichtbarkeit, Doppeltes Ja) nur bei belegtem Bedarf, Web-Push/Apps, Importe, Automatisierung des Teambetriebs | Mindestwerte aus MVP_SCOPE §5 erreicht, ≥ 1 zahlender Partner |
| **3: Stadt-Playbook** | Jahr 2 | 3–5 Städte mit bezahlten Partnern | Teamzeit ≤ 15 h/Woche in der Pilotstadt, ≥ 2 Zahler in mindestens einer Stadt |
| **4: Infrastruktur** | Jahr 3+ | Teilhabe-Auswertungen für Kommunen, Schnittstellen zu Vereinssoftware und VHS-Systemen, Engagement-Vermittlung, DACH | Wiederholbare Wirtschaftlichkeit pro Stadt |

**Leitbild:** SENCON wird die lokale Infrastruktur, über die eine Stadt Menschen in neuen Lebensphasen mit ihren Angeboten verbindet. Für Menschen ist es ein ruhiges Werkzeug, für Anbieter eine Quelle neuer Mitglieder, für Kommunen ein Bild darüber, wo Teilhabe gelingt und wo Angebote fehlen.
