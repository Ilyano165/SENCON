# SENCON: Sicherheit, Datenschutz und Vertrauen

**Stand:** 7. Dezember 2026
Kennzeichnung: **[F]** Fakt · **[A]** Annahme · **[H]** Hypothese · **[E]** Entscheidung · Prioritäten wie in [FEATURE_PRIORITIES](FEATURE_PRIORITIES.md)
**Hinweis:** Dieses Dokument ersetzt keine Rechtsberatung. Die rechtlichen Punkte in §11 sind vor dem Start mit einer Datenschutz- und IT-Rechtsberatung zu klären.

---

## 1. Risiken

SENCON bringt Menschen, die sich nicht kennen, physisch zusammen. Die Zielgruppe ist zudem bekanntes Ziel von Betrugsmaschen wie Love-Scamming und falschen Identitäten [A; Größenordnung ist mit dem BKA-Lagebild bzw. den Verbraucherzentralen zu belegen].

| # | Risiko | Wahrscheinlichkeit [A] | Schwere | Hauptgegenmaßnahme |
|---|---|---|---|---|
| R1 | Betrug über Kontaktaufnahme (Liebes- oder Vorschussbetrug) | mittel | hoch | Keine freien Nachrichten (SAF-20), Doppeltes Ja (SAF-21) |
| R2 | Belästigung bei oder nach einem Treffen | niedrig–mittel | hoch | Öffentliche Orte, verifizierte Anbieter, Melden + Sperren, Ansprechperson vor Ort |
| R3 | Gefälschter Anbieter bzw. Fake-Veranstaltung (Lockvogel, Verkaufsveranstaltung) | niedrig | sehr hoch | Verifizierung vor Veröffentlichung (§4), Inhaltsregeln, Vorabprüfung |
| R4 | Gastgeber (Privatperson) mit schlechten Absichten | niedrig | sehr hoch | Persönliches Kennenlernen, Ausweisprüfung, nur öffentliche Orte, jede Aktivität vorab geprüft |
| R5 | Ausforschen von Personen (wer geht wann wohin) | mittel | hoch | Sichtbarkeit standardmäßig aus, nur für Mit-Angemeldete, keine öffentlichen Teilnehmerlisten (SAF-10–13) |
| R6 | Kontoübernahme | niedrig | mittel | Code-Login, Ratenbegrenzung, Benachrichtigung bei Anmeldung auf einem neuen Gerät |
| R7 | Datenpanne | niedrig | hoch | Datensparsamkeit, Verschlüsselung, Zugriffsprotokoll, EU-Hosting |
| R8 | Missbrauch durch Team-Mitarbeitende | sehr niedrig | hoch | Minimalrechte, Protokoll jedes Zugriffs (OPS-09), Vier-Augen-Prinzip bei Datenexporten |

## 2. Grundsätze [E]

1. **Sicher als Standard, nicht als Einstellung.** Die sichere Wahl ist voreingestellt; wer mehr teilen will, entscheidet das aktiv.
2. **Kontext statt Kontakt.** Menschen begegnen sich im Rahmen einer Aktivität, nicht über Profilsuche.
3. **Öffentlich zuerst.** Erste Begegnungen finden nur an öffentlichen oder institutionellen Orten statt.
4. **Wenige Daten = wenig Risiko.** Was wir nicht erheben, kann nicht missbraucht werden oder verloren gehen.
5. **Einfach bleiben.** Keine Schutzmaßnahme darf die Grundanmeldung über die in ACC definierten 4 Bildschirme hinaus verlängern. Zusätzliche Prüfungen (Mobilnummer, SAF-06) greifen nur, wenn eine Person Funktionen wählt, bei denen andere sie sehen.

## 3. Konten

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-01 | Registrierung nur mit Vorname, E-Mail **oder** Mobilnummer, PLZ bzw. Stadtteil (ACC-03) | P0 |
| SAF-02 | Passwortloser Login per Einmalcode (10 Min. gültig, max. 5 Versuche, danach 15 Min. Sperre); Ratenbegrenzung pro Adresse, Nummer und IP | P0 |
| SAF-03 | Gleiche Antwort für bekannte und unbekannte Adressen (kein Ausforschen von Konten) | P0 |
| SAF-04 | Benachrichtigung bei Anmeldung auf einem neuen Gerät; „Überall abmelden“ | P0 |
| SAF-05 | Mindestalter 18 (Selbstbestätigung) | P0 |
| SAF-06 | Verifizierte Mobilnummer **Pflicht** für: Sichtbarkeit für andere (SOC-01), Doppeltes Ja (SOC-04), Begleitwunsch B (gemeinsam hingehen) und C (Vorab-Anruf). Begründung: Erhöht die Kosten für Fake-Konten genau dort, wo Menschen einander sehen [A]. | P0 |
| SAF-07 | Passkeys | P1 |

**Akzeptanzkriterium:** Ein Penetrationstest bzw. Sicherheitsreview vor dem Start findet keine Schwachstelle der Kategorie „hoch“ oder „kritisch“ (z. B. nach OWASP-ASVS-Stufe 1/2 als Prüfrahmen).

## 4. Verifizierung von Anbietern

| Anbietertyp | Nachweis (P0, manuell durch das Team) | Ergebnis |
|---|---|---|
| Verein | Eintrag im Vereinsregister **oder** Satzung + Telefonat mit einem Vorstandsmitglied | Kennzeichen „verifizierter Verein“ |
| Institution | Kontakt über eine offizielle Adresse bzw. Telefonnummer der Einrichtung (Rückruf über die Nummer auf der offiziellen Webseite) | „verifizierte Einrichtung“ |
| Initiative (ohne Rechtsform) | Verantwortliche Person: persönliches Gespräch (vor Ort oder per Video), Ausweis in Augenschein genommen (keine Kopie gespeichert), Bestätigung durch einen Referenzpartner (z. B. Seniorenbüro, Gemeinde) **oder** sichtbare, öffentliche Gruppenaktivität | „verifizierte Initiative“ |
| Gastgeber (Privatperson) | Wie Initiative **plus** Gastgeber-Vereinbarung (Regeln, nur öffentliche Orte, Verhalten bei Vorfällen) | „verifizierter Gastgeber“; jede Aktivität wird vorab geprüft |
| Gewerblich (ab P1) | Impressum, Handelsregister bzw. Gewerbenachweis | „gewerblich“ (immer sichtbar) |

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-30 | Ohne abgeschlossene Verifizierung ist keine Veröffentlichung möglich (ANB-02). | P0 |
| SAF-31 | Verifizierungsentscheidung, Prüfer und Datum werden protokolliert. Ausweise werden nicht gespeichert, nur „gesehen am, durch“. | P0 |
| SAF-32 | Erneute Prüfung bei Wechsel der verantwortlichen Person und spätestens alle 24 Monate | P0 (manuell) |
| SAF-33 | Inhaltsregeln (PRD §6.5); Vorabprüfung der ersten 3 Aktivitäten, danach Stichproben (PRD §6.3) | P0 |

## 5. Sichtbarkeit und Kommunikation

### 5.1 Wer sieht was (verbindliche Matrix) [E]

| Daten | Gast | Andere Person | Mit-Angemeldete desselben Termins | Anbieter / Ansprechperson | Community-Team |
|---|---|---|---|---|---|
| Vorname | — | — | nur bei Freigabe (SOC-01) | ja (Teilnehmerliste) | ja |
| Foto, Kurzvorstellung | — | — | nur bei Freigabe | nur bei Freigabe | ja |
| „Zum ersten Mal“ | — | — | nur bei Freigabe | ja | ja |
| Anzahl der Angemeldeten | ja (Zahl) | ja | ja | ja | ja |
| E-Mail, Telefon | — | — | nur nach Doppeltem Ja **und** eigener Freigabe | **nein**; Ausnahme: Vorab-Anruf (UF-07c), nur die Nummer, nur bis zum Termin, protokolliert | ja (protokolliert) |
| PLZ / Stadtteil | — | — | — | — | ja |
| Interessen, Lebenssituation, Zugänglichkeitsfilter | — | — | — | — | nur aggregiert |
| Teilnahmehistorie | — | — | — | nur die eigenen Termine | ja (protokolliert) |

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-10 | Sichtbarkeit pro Termin, Standard **aus**; jederzeit änderbar, auch nachträglich | P0 |
| SAF-11 | Keine öffentlichen Teilnehmerlisten, keine Suche nach Personen, keine Profilseiten außerhalb eines Termins | P0 |
| SAF-12 | Der Standort wird nur als PLZ/Stadtteil gespeichert; der GPS-Standort wird nur in der jeweiligen Sitzung für die Suche genutzt und nicht gespeichert. | P0 |
| SAF-13 | Teilnehmerlisten für Anbieter ohne Kontaktdaten; PDF und Druck mit Hinweis „Vertraulich, nach dem Termin vernichten“ | P0 |
| SAF-14 | Seite „Meine Sichtbarkeit“: zeigt verständlich, wer welche Angaben sieht, mit Beispielansicht („So sieht Sie Ingrid“) | P0 |

### 5.2 Kommunikation

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-20 | **Keine freien Nachrichten** zwischen Personen (SOC-03). Fragen gehen nur an Anbieter, vermittelt über SENCON. | P0 |
| SAF-21 | **Doppeltes Ja:** Kontaktdaten nur bei Gegenseitigkeit **und** einzeln gewählter Freigabe; eine einseitige Wahl bleibt unsichtbar und verfällt nach 14 Tagen. | P0 |
| SAF-22 | Weitergabe von Kontaktdaten bei manueller Begleitvermittlung (UF-07b) nur nach ausdrücklicher Zustimmung **beider** Personen, die das Team dokumentiert | P0 |
| SAF-23 | Antworten von Anbietern auf Fragen laufen über SENCON; die E-Mail-Adresse der Person wird dem Anbieter nicht angezeigt. | P0 |
| SAF-24 | Termin-Chat (P1) nur für Angemeldete, mit Meldefunktion, Linkwarnung („Externe Links: Vorsicht bei Geldforderungen“), automatischer Erkennung von Mustern (Telefonnummern, Bankdaten, Bitten um Geld) mit Hinweis an die Person und das Team | P1 |
| SAF-25 | Sicherheitshinweis beim Kontaktaustausch nach Doppeltem Ja: „Treffen Sie sich zunächst an öffentlichen Orten. Überweisen Sie niemals Geld an Menschen, die Sie über SENCON kennengelernt haben.“ | P0 |

## 6. Moderation und Meldungen

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-40 | **Melden** von Aktivitäten (ACT-10), Anbietern und Personen (aus der Teilnehmeransicht, nach Doppeltem Ja, aus der Nachbereitung) mit Gründen: falsche Angaben, findet nicht statt, unangemessenes Verhalten, Belästigung, Betrugsverdacht, Sonstiges + Freitext | P0 |
| SAF-41 | **Blockieren** einer Person: Beide sehen einander nicht mehr in Teilnehmeransichten. Doppeltes Ja ist ausgeschlossen. Ein Wiedersehen bei einem gemeinsamen Termin lässt sich nicht technisch verhindern; das wird ehrlich erklärt, mit dem Angebot, das Team bzw. den Anbieter zu informieren. | P0 |
| SAF-42 | Melde-Warteschlange in der Team-Konsole mit Fristen: **Sicherheitsrelevant** (Belästigung, Betrug, Bedrohung) → Erstreaktion innerhalb von **24 h**, auch am Wochenende (Rufbereitschaft im Pilot); sonst → 3 Werktage | P0 |
| SAF-43 | Maßnahmen: Hinweis, vorläufige Sperre, dauerhafte Sperre (Konto + Telefonnummer), Entzug des NW- oder Verifizierungskennzeichens, Entfernen der Aktivität | P0 |
| SAF-44 | Begründung jeder Maßnahme an die betroffene Person bzw. den Anbieter, Widerspruch per E-Mail; die Entscheidung über den Widerspruch trifft eine andere Person im Team. | P0 |
| SAF-45 | Notfall: Hinweis auf der Seite „Mein erster Besuch“ und in der Hilfe: „Bei Gefahr: 110“. SENCON ist keine Notrufstelle. | P0 |
| SAF-46 | Gemeinschaftsregeln in 5 Punkten (respektvoll, ehrlich, nichts verkaufen, kein Geld leihen oder verlangen, Grenzen achten), bei der Registrierung bestätigt | P0 |

## 7. Datenschutz

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-50 | Datensparsamkeit: keine Erhebung von Nachname, Alter, Geburtsdatum oder Geschlecht der Personen (PRO-09) | P0 |
| SAF-51 | Keine Gesundheitsdaten: Zugänglichkeitsfilter sind **Vorlieben** („stufenlose Orte bevorzugt“), keine Angaben zu Behinderungen; Freitextfelder enthalten einen Hinweis, keine Gesundheitsinformationen einzutragen. **[A]**, rechtlich zu prüfen | P0 |
| SAF-52 | Hosting und Auftragsverarbeiter (E-Mail, SMS, Backup) in der EU/im EWR mit Auftragsverarbeitungsverträgen | P0 |
| SAF-53 | Verschlüsselung bei der Übertragung (TLS) und im Ruhezustand; Geheimnisse in einem Secret-Store | P0 |
| SAF-54 | Messung ohne Drittanbieter-Tracking, ohne Cookies zu Werbezwecken; kennzahlenbezogene Ereignisse pseudonymisiert | P0 |
| SAF-55 | Datenschutzerklärung in einfacher Sprache (Kurzfassung oben, Langfassung darunter) | P0 |
| SAF-56 | Datenexport auf Knopfdruck (Profil, Anmeldungen, Fragen) als lesbare Datei | P0 |
| SAF-57 | Zugriff des Teams auf personenbezogene Daten nur nach Rolle, jeder Zugriff protokolliert (OPS-09) | P0 |
| SAF-58 | Datenschutz-Folgenabschätzung vor dem Start (Treffen von Personen, Standortbezug, potenziell schutzbedürftige Gruppen) **[A: voraussichtlich erforderlich bzw. sinnvoll, mit dem DSB klären]** | P0 |
| SAF-59 | Berichte für Partner nur aggregiert, Mindestgruppengröße 10 Personen pro ausgewiesener Zelle | P0 (Quartalsbericht manuell) |

## 8. Datenlöschung und Aufbewahrung

| Daten | Aufbewahrung | Danach |
|---|---|---|
| Konto (Person) | bis zur Löschung durch die Person | **Sofortige Löschung** über „Konto löschen“ (zwei Schritte, ohne Hürde); Anmeldungen zu künftigen Terminen werden storniert, der Anbieter erhält eine Absage ohne Namen. |
| Inaktives Konto | 24 Monate ohne Anmeldung | Erinnerung per E-Mail, nach weiteren 30 Tagen Löschung |
| Anmeldungen, Nachbereitung | 12 Monate nach dem Termin personenbezogen | danach anonymisiert für Statistiken |
| Teilnehmerlisten beim Anbieter (Ansicht) | bis 7 Tage nach dem Termin | danach nur noch Zahlen |
| Telefonnummer für den Vorab-Anruf (Anbieteransicht) | bis zum Termin | danach nicht mehr sichtbar |
| Fragen und Antworten | 12 Monate | gelöscht |
| Unerwiderter „Gern wiedersehen“-Wunsch | 14 Tage | gelöscht |
| Meldungen und Maßnahmen | 36 Monate (Wiederholungsfälle, rechtliche Nachweise) **[A, rechtlich prüfen]** | gelöscht |
| Verifizierungsprotokoll von Anbietern | Dauer der Anbieterbeziehung + 36 Monate | gelöscht |
| Protokolle (Zugriff, Sicherheit) | 12 Monate | gelöscht |
| Backups | 30 Tage rollierend | überschrieben |

**Akzeptanzkriterium:** Nach „Konto löschen“ sind innerhalb von 24 h keine personenbezogenen Daten der Person mehr im Live-System abrufbar (automatisierter Test). Aus den Backups verschwinden sie spätestens nach 30 Tagen.

## 9. Sicherheit bei persönlichen Treffen

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-60 | Aktivitäten im P0 nur an **öffentlichen oder institutionellen Orten** (keine Privatwohnungen) | P0 |
| SAF-61 | Treffpunkte für gemeinsames Hingehen nur öffentlich und in Sichtweite des Veranstaltungsortes (UF-07b) | P0 |
| SAF-62 | Ansprechperson als bekannte Bezugsperson vor Ort bei jeder NW-Aktivität | P0 |
| SAF-63 | Kurze Gastgeber- und Ansprechpersonen-Schulung (1 Stunde): Begrüßung, Umgang mit Grenzverletzungen, Meldeweg | P0 (manuell) |
| SAF-64 | Nachbereitung enthält einen unaufdringlichen Weg „Etwas ist vorgefallen“ → direkt zur Meldung mit Priorität | P0 |
| SAF-65 | Haftung: SENCON vermittelt, veranstaltet nicht; in den AGB klar geregelt; Veranstalterhaftpflicht ist Sache des Anbieters (Hinweis bei der Verifizierung). Für Gastgeber und Lotsen: Versicherungsfrage vor P1 klären **[A]**. | P0 |

## 10. Vorfallreaktion

| Schwere | Beispiel | Reaktion |
|---|---|---|
| **Kritisch** | Bedrohung, körperlicher Übergriff, Betrug mit Schaden | Erstkontakt mit der betroffenen Person innerhalb von 24 h; vorläufige Sperre der beschuldigten Person bzw. des Anbieters; Hinweis auf Polizei bzw. Beratungsstellen; interne Nachbetrachtung innerhalb von 7 Tagen; Prüfung von Produktänderungen |
| **Hoch** | Belästigung, Verkaufsversuch, Fake-Aktivität | Sperre bzw. Entfernung, Information der Betroffenen |
| **Mittel** | Falsche Angaben, wiederholt fehlende Begrüßung | Hinweis, Entzug des NW-Kennzeichens (ANB-12) |
| **Datenpanne** | Unbefugter Zugriff | Bewertung innerhalb von 24 h; Meldung an die Aufsichtsbehörde innerhalb von 72 h, falls erforderlich (Art. 33 DSGVO); Information der Betroffenen, falls ein hohes Risiko besteht (Art. 34 DSGVO) |

## 11. Rechtliche Punkte (vor dem Start zu klären)

| Thema | Stand |
|---|---|
| **Digital Services Act** | Melde- und Abhilfeverfahren für Inhalte gelten für alle Hostingdienste [A: Art. 16 DSA, Wortlaut nicht geprüft]. Die zusätzlichen Pflichten für Online-Plattformen (Abschnitt 3, u. a. internes Beschwerdemanagement) gelten nicht für Kleinst- und Kleinunternehmen, mit Ausnahme von Art. 24 Abs. 3 [F] ([Art. 19 DSA, lexmea](https://lexmea.de/de/gesetz/dsa/art-19); [WKO](https://www.wko.at/service/wirtschaftsrecht-gewerberecht/digital-services-act-dsa.html)). SAF-40–44 erfüllen die Anforderungen an Melden und Begründen trotzdem **[E]**. |
| **BFSG** | Kleinstunternehmen, die Dienstleistungen erbringen, sind ausgenommen [F] ([IHK Schwaben](https://www.ihk.de/schwaben/produktmarken/beratung-und-service/recht-und-steuern/onlinerecht/barrierefreiheitsstaerkungsgesetz-6292836)); WCAG 2.2 AA gilt trotzdem **[E]**. |
| **DSGVO** | Rechtsgrundlagen pro Verarbeitung, DSFA, Auftragsverarbeitungsverträge, Verzeichnis der Verarbeitungstätigkeiten, ggf. Datenschutzbeauftragter |
| **Vereine und Datenschutz** | Die Teilnehmerliste für Anbieter enthält bewusst keine Kontaktdaten; damit entfällt das typische Problem, dass Vereine Kontaktdaten weitergeben (vgl. die Linie der Sportverbände zu WhatsApp-Gruppen [F], [LSB Niedersachsen](https://www.lsb-niedersachsen.de/fileadmin/user_upload/Fragenkatalog_29112019.pdf)). Rollenverteilung (eigene Verantwortung, gemeinsame Verantwortung, Auftragsverarbeitung) rechtlich klären. |
| **AGB / Nutzungsbedingungen** | Vermittlerrolle, Haftung, Inhaltsregeln, Sperrgründe |
| **Marke** | „SENCON“ ungeprüft, siehe [Strategiebericht Kap. 10](../strategie/SENCON_Strategiebericht.md#10-namensprüfung-sencon) |
