# SENCON: Funktionsprioritäten

**Stand:** 7. Dezember 2026 · **Version 2** (nach der zweiten Produktprüfung; ersetzt Version 1)
IDs verweisen auf [PRODUCT_REQUIREMENTS](PRODUCT_REQUIREMENTS.md), Entscheidungen (D-xx) auf [PRODUCT_DECISIONS](PRODUCT_DECISIONS.md).

**Maßstab für P0 [E]:** Eine Funktion ist nur P0, wenn ohne sie **der erste echte Einsatz** (eine Person findet eine Aktivität, geht zum ersten Mal hin und wird abgeholt, kommt wieder) **nicht funktioniert, nicht sicher ist oder nicht gemessen werden kann**. Alles, was manuell durch das Team lösbar ist, wird nicht programmiert.

- **P0:** zwingend für den ersten Pilot. Jede Zeile nennt ihren **Zweck**.
- **P1:** sinnvoll, aber nicht zwingend. Wird gebaut, wenn der genannte Auslöser im Pilot eintritt.
- **P2:** erst nach einem erfolgreichen Pilot und abhängig vom Geschäftsmodell.
- **Nie:** widerspricht der Vision ([PRODUCT_VISION §6/§7](PRODUCT_VISION.md#6-leitprinzipien-für-alle-produktentscheidungen-e)).

---

## Was sich gegenüber Version 1 geändert hat

| Funktion | v1 | v2 | Grund |
|---|---|---|---|
| Sichtbarkeit von Mit-Angemeldeten (SOC-01) | P0 | **P1** | Macht Fremde füreinander sichtbar; braucht Verifizierung und Moderation; Nutzen unbelegt (D-09) |
| Doppeltes Ja (SOC-02) | P0 | **P1** | Kontaktaustausch zwischen Fremden ist das höchste Risiko im P0; vorher Bedarf per FUP-04 messen (D-10) |
| Begleitwunsch B (mit anderen Neuen hingehen) | P0 manuell | **P1** (NEW-08) | Doppelt zum Treffpunkt; Vermittlung zwischen Fremden = Sicherheitsrisiko + Teamaufwand (D-07) |
| Auswahlschritt Begleitung A/B/C | P0 | **entfällt** | Jeder Erstbesuch wird automatisch abgeholt (D-06) |
| Lebenssituation, Foto, Kurzvorstellung (PRO-06/07) | P0 | **P1** | Ohne Sichtbarkeit und Einstiegsplan ohne Zweck |
| Warteliste mit Reservierungsfrist | P0 | **vereinfacht** (REG-03) | Fristenlogik ist fehleranfällig; „wer zuerst zusagt“ reicht im Pilotvolumen |
| Serienanmeldung | P0 | **entfällt** | Wiederholung läuft über „Wieder dabei“; Serienanmeldung erzeugt Geister-Anmeldungen |
| Web-Push | P0-Option | **P1** (PLT-05) | iOS nur für installierte Web-Apps [F]; unzuverlässig für die Zielgruppe |
| Private Gastgeber | P0 eingeschränkt | **P2** | Vertrauen über Organisationen statt über Privatpersonen (D-13) |
| — | — | **neu P0:** Vertretung, Abholbestätigung, „Niemand da?“, Erscheinensbestätigung, Tag-21-Abfrage, telefonische Anmeldung, Zeiterfassung, Ortsänderungsprüfung | Schließen die größten Lücken der v1: Nichterscheinen der Ansprechperson, untererfasste Wiederkehr, Ausschluss weniger digitaler Menschen, unbekannter Betreuungsaufwand |

---

## P0: zwingend für den ersten Pilot

### Plattform und Konto

| Funktion | IDs | Zweck |
|---|---|---|
| Responsive Web-App, teilbare Links mit Vorschau | PLT-01, 02 | Erreichbar ohne Installation; Verbreitung über WhatsApp-Links und Anbieter |
| E-Mail + SMS | PLT-03 | Erinnerungen und Absagen müssen ankommen, auch ohne App |
| „So funktioniert SENCON“ + Team-Telefon | PLT-04 | Einstieg für Menschen mit wenig digitaler Erfahrung; Rückfallebene bei jedem Problem |
| Ansehen ohne Konto; Konto erst bei „Ich komme“ | ACC-01, 02 | Keine Hürde vor dem ersten Nutzen |
| Login per Einmalcode, 1-Tipp-Links ohne Login | ACC-03–05 | Keine Passwörter; jede Pflichtaktion ist aus E-Mail/SMS mit einem Tipp erledigt |
| 18+ und Gemeinschaftsregeln | ACC-06 | Rechtliche und soziale Grundlage für Treffen |
| Minimalprofil: Vorname, PLZ, Interessen, Zeiten, Zugänglichkeit | PRO-01–05 | Wiedererkennen am Treffpunkt; Passung; Zugänglichkeit als harter Filter |

### Entdecken und Verstehen

| Funktion | IDs | Zweck |
|---|---|---|
| Startseite „Diese Woche in Ihrer Nähe“ | DIS-01 | Sofort Relevantes ohne Suche |
| 3 Hauptfilter + „Mehr Filter“, Textsuche, Liste, leere Ergebnisse mit Lösung | DIS-02–05 | Hürde 1 (Unsichtbarkeit) lösen, ohne zu überfordern |
| Aktivitätsseite mit Kopf, Fotos, Termine, Merken/Teilen/Kalender, Bestätigungsdatum | ACT-01, 04–06, 08, 09 | Entscheidungsgrundlage; Vertrauen durch Aktualität |
| **Erwartungskarte** (Pflichtfelder) | ACT-02, §5.3 | Hürde 2 (Unsicherheit) lösen; günstigste Funktion mit größtem Vertrauensgewinn [H] |
| Block „Für Neue“ | ACT-03 | Macht das NW-Versprechen konkret: wer, wo, wann |
| Teilnahmezahlen (nur Zahlen) | ACT-07 | Sozialer Beweis ohne personenbezogene Daten |
| „Problem melden“ | ACT-10 | Falsche Angaben und Missbrauch schnell erkennen |

### Anmelden und erster Besuch

| Funktion | IDs | Zweck |
|---|---|---|
| Anmeldung für einen Termin (ein Bildschirm), Begleitperson, Abmelden | REG-01, 02, 04 | Grundlage für Erinnerung, Abholung, Nachbereitung und Messung |
| „Benachrichtigen, wenn ein Platz frei wird“ | REG-03 | Ausgebuchte Termine nicht zur Sackgasse machen |
| **Nur Aktivitäten mit „Neue willkommen“** | D-05 | Ein einziges, verlässliches Versprechen auf jeder Seite |
| Ansprechperson + **Vertretung**, Neuen-Treffpunkt | NEW-01 | Hürde „allein in eine fremde Gruppe“ lösen; Ausfall einer Person abfangen |
| „Ihr erster Besuch“ automatisch | NEW-02 | Alles Nötige in einer Nachricht |
| Vorab-Anruf (mit ausdrücklicher Zustimmung) | NEW-03 | Für Menschen, die vorher eine Stimme hören möchten; ersetzt die riskante Vermittlung |
| Frage stellen (Antwortlink, Eskalation 48 h) | NEW-04 | Offene Fragen vor dem Erstbesuch klären, ohne Chat |
| **Abholbestätigung** am Vortag | NEW-05 | Wichtigste Gegenmaßnahme gegen das größte Erlebnisrisiko: niemand holt ab |
| **„Niemand da?“-Ablauf** | NEW-06 | Klarer Plan B vor Ort, ohne Gesichtsverlust |
| Kurzfristige Abmeldung an Anbieter | NEW-07 | Ansprechperson wartet nicht umsonst |

### Fortsetzung und Messung

| Funktion | IDs | Zweck |
|---|---|---|
| Nachbereitung Tag + 1, „Wieder dabei“, Gründe, „War nicht da“ | FUP-01, 02, 05, 06 | Hürde 3 (Fortsetzung); Datenquelle für Nordstern |
| „Wurden Sie abgeholt?“ | FUP-03 | Misst das Kernversprechen; löst Folgeanruf aus |
| „Jemanden kennengelernt?“ (nur Messung) | FUP-04 | Entscheidet, ob P1-Kennenlernfunktionen gebaut werden |
| **Tag-21-Abfrage** | FUP-07 | Wiederkehr in Gruppen erfassen, zu denen man sich nicht neu anmeldet |
| **Erscheinensbestätigung durch Anbieter** | FUP-08 | Zweite, unabhängige Quelle für „erschienen“ |
| Regelbasierte Empfehlungen (ähnlich, nach dem Besuch) | REC-01–03 | Zweite Aktivität finden, wenn die erste nicht passte |
| Benachrichtigungen inkl. Wochenübersicht (Opt-in) | NOT-01–07 | Erinnern, informieren, Wiederkehr anstoßen, ohne zu bedrängen |

### Anbieter

| Funktion | IDs | Zweck |
|---|---|---|
| Registrierung + Verifizierung | ANB-01, 02 | Nur echte, geprüfte Organisationen |
| Aktivität anlegen (4 Schritte), Serien, Absagen | ANB-03, 04, 06 | Selbstpflege, damit der Teamaufwand nicht linear wächst |
| Ansprechpersonen mit Bestätigung der verantwortlichen Person | ANB-05 | Klare Verantwortung für jede Person, die Neue abholt |
| Ortsänderung → erneute Prüfung | ANB-07 | Verhindert, dass eine geprüfte Aktivität an einen ungeprüften Ort verlegt wird |
| Teilnehmerliste ohne Kontaktdaten | ANB-08 | Anbieter weiß, wen er erwartet; Datensparsamkeit |
| Antwort-, Abhol- und Erscheinenslinks (1 Klick, ohne Login) | ANB-09, 10 | Machbar für Ehrenamtliche ohne Konto-Routine |
| Aktualitätsprüfung alle 6 Wochen | ANB-11 | Veraltete Termine zerstören Vertrauen beim ersten Versuch |
| Qualitätsregeln NW (manuell) | ANB-12 | Durchsetzung des Versprechens |
| Einfache Übersicht pro Aktivität | ANB-13 | Anbieter sieht den Nutzen (Neue, erschienen, wiederkommend) |

### Team, Sicherheit, Qualität

| Funktion | IDs | Zweck |
|---|---|---|
| Team-Konsole: Prüfung, Pflege, Tagesliste, Meldungen/Sperren, Aktualität, Kennzahlen, Protokoll | OPS-01–08 | Manueller Betrieb muss möglich und nachvollziehbar sein |
| **Zeiterfassung** | OPS-09 | Ohne sie keine Aussage über die Wirtschaftlichkeit ([MVP_SCOPE §5.8](MVP_SCOPE.md#58-der-betreuungsaufwand-bleibt-vertretbar)) |
| **Telefonische Anmeldung** | OPS-10 | Menschen mit wenig digitaler Erfahrung nicht ausschließen |
| Sicherheitsbasis (alle P0-SAF) | [SAFETY_AND_TRUST](SAFETY_AND_TRUST.md) | Persönliche Treffen ohne Verifizierung, Meldewege, Sperren, Limits und Löschung sind nicht verantwortbar |
| Barrierefreiheit WCAG 2.2 AA | PRD §9 | Produktkern; nachträglich teurer |
| Messung der Kernereignisse | PRD §10 | Ohne Messung keine Pilotentscheidung |
| Betrieb: Backups, Monitoring des Versands, EU-Hosting | NFR-01–06 | Ausgefallene Erinnerungen = nicht abgeholte Neue |

---

## P1: sinnvoll, aber nicht zwingend

| Funktion | IDs | Auslöser | Warum nicht P0 |
|---|---|---|---|
| Sichtbarkeit pro Termin für Mit-Angemeldete, Foto, Kurzvorstellung | SOC-01, PRO-07 | ≥ 30 % der FUP-04-Antworten „Ja, aber keine Gelegenheit“ **und** Moderationsprozess stabil | Risiko und Moderationslast vor belegtem Nutzen (D-09) |
| Doppeltes Ja | SOC-02 | wie oben; zusätzlich Telefonverifizierung (SAF-07) | Kontaktaustausch zwischen Fremden (D-10) |
| Gemeinsam mit anderen Neuen hingehen | NEW-08 | ≥ 20 % der Erstbesucher wünschen das in Interviews/Freitext **und** Abholquote ≥ 85 % | Treffpunkt löst das Problem bereits (D-07) |
| Termin-Chat (moderiert) | SOC-04 | Belegter Bedarf, Moderationskapazität vorhanden | Höchste Moderationslast |
| Web-Push, PWA | PLT-05 | > 30 % nutzen SENCON mehrmals im Monat | iOS-Einschränkung [F] |
| Native Apps | PLT-06 | wie oben, nach PLT-05 | Kosten, Store-Freigaben |
| Passkeys | ACC-07 | Login-Supportfälle > 5 % | Code-Login reicht |
| Telefonverifizierung | SAF-07 | mit SOC-01/02 | Ohne Sichtbarkeit nicht nötig |
| Karte, gespeicherte Suchen | DIS-06, 07 | Häufig gewünscht | Liste mit Entfernung genügt |
| „Das sagen Neue“ | ACT-11 | Genug freigegebenes Feedback | Braucht erst Inhalte |
| „Warum sehe ich das?“, Einstiegsplan „Ihre ersten 4 Wochen“, Lebenssituation | REC-04, 05, PRO-06 | Empfehlungen werden genutzt | Verbessert eine funktionierende Basis |
| Monatsbericht, mehrere Benutzer pro Anbieter, Import iCal/CSV | ANB-14 | Institutionen mit > 10 Aktivitäten; > 20 % fragen danach | Im Pilot übernimmt das Team |
| Gewerbliche Anbieter (mit Regeln) | PRD §6.1 | Bestand gemeinnütziger Angebote stabil | Erst Vertrauen, dann Öffnung (D-13) |
| Automatischer Partnerbericht | — | ≥ 2 zahlende Partner | Quartalsbericht manuell |
| Regelbasierte Vorprüfung von Aktivitäten | — | Prüfaufwand > 5 h/Woche | Im Pilot manuell |

## P2: erst nach erfolgreichem Pilot

| Funktion | IDs | Bedingung |
|---|---|---|
| Ehrenamtliche SENCON-Lotsen | NEW-09 | Belegter Bedarf über NEW-08 hinaus; Schulung, Versicherung, Verifizierung geklärt |
| Private Gastgeber | — | Sicherheitskonzept für Privatpersonen, Versicherung, Erfahrung aus P1 (D-13) |
| Buchung und Zahlung | REG-05 | Kostenpflichtige Angebote relevant; Erlösmodell (siehe [BUSINESS_MODEL](BUSINESS_MODEL.md)) |
| Schnittstellen zu Vereinssoftware, VHS-Systemen | ANB-15 | ≥ 3 Städte |
| Teilhabe-Auswertungen für Kommunen | — | Bezahlter Partner fordert sie; Datenschutzkonzept mit Mindestgruppengrößen |
| Engagement-Vermittlung, Mitfahrgelegenheiten, Mehrsprachigkeit | — | Stabiler Kern; Bedarf in einer Pilotstadt |

## Nie

| Funktion | Grund |
|---|---|
| Allgemeiner Feed, Follower, Likes | Maximiert Zeit in der App statt Teilnahmen |
| Freie Direktnachrichten zwischen Personen (SOC-03) | Haupteinfallstor für Betrug und Belästigung |
| Öffentliche Sternebewertungen | Beschädigt Ehrenamtsgruppen, lädt zu Manipulation ein |
| Streaks, Abzeichen, Punkte | Widerspricht „Würde“ und „Ruhe“ |
| Bezahltes Ranking, Werbung | Zerstört Neutralität |
| Dating | Anderer Markt, anderes Risiko |
| Mitglieder- und Beitragsverwaltung | Bei Wettbewerbern kostenlos [F] ([Klubraum](https://klubraum.com/pricing/), [Spond](https://help.spond.com/en/articles/25998-spond-is-free-to-download-and-use)) |
| Marktplatz, Nachbarschaftshilfe-Börse | Verwässert den Fokus |
| Erhebung von Nachname, Geburtsdatum, Alter, Geschlecht (PRO-08) | Für den Zweck nicht nötig |
