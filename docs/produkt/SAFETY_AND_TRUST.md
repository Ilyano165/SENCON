# SENCON: Sicherheit, Datenschutz und Vertrauen

**Stand:** 7. Dezember 2026 · **Version 2** (nach der zweiten Produktprüfung)
Kennzeichnung: **[F]** Fakt · **[A]** Annahme · **[H]** Hypothese · **[E]** Entscheidung · Prioritäten wie in [FEATURE_PRIORITIES](FEATURE_PRIORITIES.md)
**Rechtlicher Hinweis:** Dieses Dokument ist **keine Rechtsprüfung**. Alle rechtlichen Aussagen in §10 und §11 sind vor dem Start durch eine Datenschutz- und IT-Rechtsberatung zu bestätigen.

**Leitlinie dieser Version [E]:** Im Zweifel konservativ. Funktionen, die Fremde einander digital sichtbar oder erreichbar machen, sind **nicht** im Pilot. Das senkt Risiko und Moderationskosten zugleich.

---

## 1. Risiken

SENCON bringt einander unbekannte Menschen physisch zusammen. Die Zielgruppe ist Ziel bekannter Betrugsmaschen [A; Größenordnung ist mit dem BKA-Lagebild bzw. den Verbraucherzentralen zu belegen].

| # | Risiko | Wahrscheinlichkeit [A] | Schwere | Hauptmaßnahme im Pilot |
|---|---|---|---|---|
| R1 | Betrug über Kontaktaufnahme (Liebes-, Vorschussbetrug) | im Pilot **niedrig**, weil Personen einander digital weder sehen noch erreichen können | hoch | Keine Sichtbarkeit, keine Nachrichten zwischen Personen (SAF-10, SAF-20) |
| R2 | Belästigung bei oder nach einem Treffen | niedrig–mittel | hoch | Öffentliche Orte, verifizierte Anbieter und Ansprechpersonen, Meldeweg, Sperren |
| R3 | Fake-Anbieter bzw. Fake-Veranstaltung (Lockvogel, Verkauf, Geldforderung) | niedrig | sehr hoch | Verifizierung, Referenzpartner, Vorabprüfung 8 Wochen, Prüfung bei Ortsänderung, keine Vorauszahlung, keine Links |
| R4 | Ungeeignete Ansprechperson | niedrig | hoch | Benennung durch die verantwortliche Person, Briefing, Meldeweg, Sperre |
| R5 | Ausforschen (wer geht wann wohin) | niedrig (nur Zahlen sichtbar) | hoch | Keine Namen für Dritte; Teilnehmerliste nur für den Anbieter |
| R6 | Ansprechperson erscheint nicht; Neue stehen allein da | **mittel** | mittel (Vertrauensverlust, Abbruch) | Vertretung, Abholbestätigung, „Niemand da?“-Ablauf, Eskalation (§6.3) |
| R7 | Kontoübernahme; SMS-Kostenmissbrauch (SMS-Pumping) | niedrig | mittel | Code-Login, Ratenbegrenzung, nur deutsche Mobilnummern |
| R8 | Datenpanne | niedrig | hoch | Datensparsamkeit, Verschlüsselung, Zugriffsprotokoll, EU-Hosting |
| R9 | Missbrauch durch Team-Mitarbeitende | sehr niedrig | hoch | Rollen, Protokoll, Vier-Augen-Prinzip bei Exporten |

## 2. Grundsätze [E]

1. **Sicher als Standard.** Teilen ist immer eine aktive, umkehrbare Entscheidung.
2. **Kontext statt Kontakt.** Begegnungen entstehen über Aktivitäten, nicht über Profile.
3. **Öffentlich zuerst.** Treffpunkte und Aktivitäten nur an öffentlichen oder institutionellen Orten.
4. **Vertrauen über Organisationen.** Im Pilot veröffentlichen nur Organisationen, die SENCON persönlich kennt oder die ein bekannter Referenzpartner bestätigt. Keine Privatpersonen als Veranstalter.
5. **Wenige Daten.** Was nicht erhoben wird, kann nicht missbraucht werden oder verloren gehen.
6. **Einfach bleiben.** Schutzmaßnahmen verlängern die Grundanmeldung nicht über 4 Bildschirme.

## 3. Konten

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-01 | Registrierung nur mit Vorname, E-Mail **oder** Mobilnummer, PLZ bzw. Stadtteil | P0 |
| SAF-02 | Einmalcode: 10 Min. gültig, max. 5 Versuche, danach 15 Min. Sperre; Ratenbegrenzung pro Adresse, Nummer und IP | P0 |
| SAF-03 | Gleiche Antwort für bekannte und unbekannte Adressen | P0 |
| SAF-04 | Nachricht bei Anmeldung auf einem neuen Gerät; „Überall abmelden“ | P0 |
| SAF-05 | Mindestalter 18 (Selbstbestätigung) | P0 |
| SAF-06 | SMS nur an **deutsche Mobilnummern**; höchstens 3 Codes pro Nummer und Stunde, 10 pro Tag; Tageslimit für die gesamte Plattform mit Alarm (Schutz vor SMS-Pumping [A]) | P0 |
| SAF-07 | Verifizierte Mobilnummer als Voraussetzung für Sichtbarkeit und Doppeltes Ja | P1 (mit SOC-01/02) |
| SAF-08 | **Aktionslinks** in E-Mail und SMS (abmelden, bestätigen, Feedback): zufällig, nicht erratbar, nur für eine Aktion und eine Person, Ablauf nach 30 Tagen bzw. nach Nutzung; keine Kontoeinsicht über solche Links | P0 |
| SAF-09 | Passkeys | P1 |

**Akzeptanzkriterium:** Ein Sicherheitsreview vor dem Start (Prüfrahmen z. B. OWASP ASVS Stufe 2) findet keine offene Schwachstelle der Stufe „hoch“ oder „kritisch“.

## 4. Verifizierung von Anbietern und Ansprechpersonen

### 4.1 Anbieter (P0, manuell durch das Team)

| Typ | Nachweis | Kennzeichen |
|---|---|---|
| Verein | Eintrag im Vereinsregister **und** Telefonat mit einem Vorstandsmitglied über eine unabhängig ermittelte Nummer (z. B. Vereinswebseite, Verband) | „verifizierter Verein“ |
| Institution | Kontakt über die offizielle Adresse oder Telefonnummer (Rückruf über die Nummer auf der offiziellen Webseite) | „verifizierte Einrichtung“ |
| Initiative | Persönliches Gespräch mit der verantwortlichen Person (vor Ort oder per Video), Ausweis in Augenschein genommen (keine Kopie), **plus schriftliche Bestätigung eines Referenzpartners** (Seniorenbüro, Gemeinde, Kirchengemeinde, Wohlfahrtsverband) | „verifizierte Initiative“ |
| Gewerblich | P1 | — |
| Privatperson (Gastgeber) | **P2**; im Pilot nicht zugelassen | — |

### 4.2 Ansprechpersonen (P0)

| ID | Regel |
|---|---|
| SAF-30 | Ansprechpersonen und Vertretungen werden **von der verantwortlichen Person benannt**; diese bestätigt per Link: „Ich kenne diese Person, sie handelt für [Anbieter]“. |
| SAF-31 | Dem Team bekannt: voller Name, Telefon. Öffentlich: Vorname, Rolle, Foto. |
| SAF-32 | **Briefing vor der Freischaltung** (20 Min., Telefon oder vor Ort, durch das Team): Abholung, Umgang mit Grenzverletzungen, Meldeweg, Datenschutz der Teilnehmerliste. Bestätigung per Link. |
| SAF-33 | Eine Ansprechperson darf nicht gesperrt sein. Bei Meldungen gegen eine Ansprechperson: sofortige Aussetzung bis zur Klärung. |

### 4.3 Laufende Prüfung

| ID | Regel | Prio |
|---|---|---|
| SAF-34 | Vorabprüfung **aller** Aktivitäten in den ersten 8 Wochen eines Anbieters; danach Stichprobe 20 %. **Jede Änderung von Ort oder Treffpunkt wird vorab geprüft** (verhindert den nachträglichen Austausch eines Ortes). | P0 |
| SAF-35 | Ortsprüfung: Adresse existiert, ist öffentlich oder institutionell (Kartenabgleich); Treffpunktfoto passt. | P0 |
| SAF-36 | Beschreibung ohne Links; einziger Link: die bei der Verifizierung geprüfte Webseite. Keine Vorauszahlung, keine Bankdaten, keine externen Anmeldeformulare. | P0 |
| SAF-37 | Protokoll der Verifizierung (wer, wann, welcher Nachweis). Ausweise werden nie gespeichert. | P0 |
| SAF-38 | Erneute Prüfung bei Wechsel der verantwortlichen Person und spätestens alle 24 Monate | P0 (manuell) |

## 5. Daten, Sichtbarkeit und Kommunikation

### 5.1 Wer sieht was im Pilot (verbindlich) [E]

| Daten der Person | Gast / andere Personen | Anbieter / Ansprechperson | Community-Team |
|---|---|---|---|
| Vorname, Erstbesuch ja/nein | — | ja (Teilnehmerliste des Termins) | ja |
| Anzahl der Angemeldeten | Zahl | Zahl | ja |
| E-Mail-Adresse | — | **nie** | ja (protokolliert) |
| Telefonnummer | — | **nur bei Anrufwunsch mit ausdrücklicher Zustimmung**, nur bis zum Termin, protokolliert | ja (protokolliert) |
| PLZ / Stadtteil, Interessen, Vorlieben | — | — | nur aggregiert, im Einzelfall bei Support |
| Teilnahmehistorie | — | nur eigene Termine | ja (protokolliert) |
| Feedback-Freitext | — | anonymisiert, erst ab 3 Antworten | ja |

| Daten von Anbietern | Öffentlich | Personen nach Anmeldung | Team |
|---|---|---|---|
| Name, Verifizierungsstatus, Webseite | ja | ja | ja |
| Ansprechperson: Vorname, Rolle, Foto | ja | ja | ja |
| Treffpunkt-Telefon | — | **nur bei Freigabe**, nur in Bestätigung, Erinnerung und „Ihr erster Besuch“ | ja |
| Voller Name und Telefon der Ansprechperson und der verantwortlichen Person | — | — | ja |

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-10 | Keine Namen, Fotos oder Profile von Personen für andere Personen sichtbar | P0 |
| SAF-11 | Keine Personensuche, keine Profilseiten | P0 |
| SAF-12 | Standort nur als PLZ/Stadtteil gespeichert; GPS nur sitzungsweise für die Suche | P0 |
| SAF-13 | Teilnehmerliste mit Hinweis „Vertraulich, nach dem Termin vernichten“; Online-Ansicht endet 7 Tage nach dem Termin | P0 |
| SAF-14 | Seite „Was andere über Sie sehen“ mit einer verständlichen Übersicht | P0 |
| SAF-15 | Treffpunkt-Telefon: bevorzugt Diensttelefon des Anbieters; private Nummer der Ansprechperson nur mit deren dokumentierter Zustimmung | P0 |

### 5.2 Kommunikation

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-20 | **Keine Nachrichten zwischen Personen.** Fragen gehen nur an Anbieter, vermittelt über SENCON; Anbieter sehen keine E-Mail-Adressen. | P0 |
| SAF-21 | Anbieterantworten werden automatisch auf Links, Bankdaten (IBAN) und Zahlungsaufforderungen geprüft (einfache Mustererkennung). **Nur bei einem Treffer** wird die Antwort vor der Zustellung dem Team zur Freigabe vorgelegt. Telefonnummern sind erlaubt, wenn es die Nummer des Anbieters oder der Ansprechperson ist. | P0 |
| SAF-22 | Doppeltes Ja (P1): Kontaktdaten nur bei Gegenseitigkeit und einzeln gewählter Freigabe; einseitige Wahl unsichtbar, verfällt nach 14 Tagen; Sicherheitshinweis „Öffentlich treffen, nie Geld überweisen“ | P1 |
| SAF-23 | Termin-Chat (P1): nur Angemeldete, Meldefunktion, Mustererkennung (Geldbitten, Bankdaten, externe Links) | P1 |

## 6. Moderation und Meldungen

### 6.1 Meldewege (P0)

| Wo | Was gemeldet werden kann |
|---|---|
| Aktivitätsseite („Problem melden“) | falsche Angaben, findet nicht statt, unangemessen, Verkauf/Werbung, Geldforderung, Sonstiges |
| Nachbereitung („Etwas ist vorgefallen“, unaufdringlich, aber auf jeder Nachbereitung) | Belästigung, Bedrängen, Verkaufsversuch, Geldforderung, nicht abgeholt, Sonstiges |
| Team-Telefon und E-Mail | alles |
| Anbieter (über das Team) | Verhalten einer Person bei einem Termin |

### 6.2 Bearbeitung

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-40 | Melde-Warteschlange mit Kategorien. **Sicherheitsrelevant** (Belästigung, Bedrohung, Geldforderung, Verkauf): Erstreaktion **≤ 24 h, auch am Wochenende** über eine geteilte Rufbereitschaft (Community-Management + Gründungsteam). Sonst: ≤ 3 Werktage. | P0 |
| SAF-41 | Maßnahmen gegen Personen: Hinweis, vorläufige Sperre, dauerhafte Sperre (Konto, E-Mail, Telefonnummer). Gesperrte Personen können sich nicht mehr anmelden; bestehende Anmeldungen werden ohne Begründung gegenüber dem Anbieter storniert. | P0 |
| SAF-42 | Maßnahmen gegen Anbieter und Ansprechpersonen: Aussetzung der Aktivität, Entzug der Verifizierung, Sperre der Ansprechperson | P0 |
| SAF-43 | Begründung jeder Maßnahme an die Betroffenen; Widerspruch per E-Mail; Entscheidung durch eine andere Person im Team | P0 |
| SAF-44 | **Blockieren zwischen Personen**: im Pilot nicht nötig, da Personen einander nicht sehen. Wer jemanden bei einem Termin nicht wiedersehen möchte, meldet das; das Team informiert den Anbieter (ohne Namen der meldenden Person, wenn gewünscht). Technisch lässt sich ein Wiedersehen nicht verhindern; das wird ehrlich gesagt. | P0 (Prozess) |
| SAF-45 | Notfallhinweis: „Bei Gefahr: 110“. SENCON ist keine Notrufstelle. | P0 |
| SAF-46 | Gemeinschaftsregeln in 5 Punkten (respektvoll, ehrlich, nichts verkaufen, kein Geld leihen oder verlangen, Grenzen achten) | P0 |

### 6.3 Wenn die Ansprechperson nicht erscheint

| Stufe | Auslöser | Maßnahme |
|---|---|---|
| Vorbeugen | jeder Termin mit Neuen | Abholbestätigung am Vortag (NEW-05); Vertretung benannt |
| Vor Ort | niemand am Treffpunkt | „Niemand da?“-Ablauf (NEW-06): warten bis Beginn + 5 Min. → Treffpunkt-Telefon bzw. Team-Telefon → direkt zum Startpunkt oder abbrechen |
| Danach | „Nicht abgeholt“ in der Nachbereitung **oder** Meldung | Team ruft die Person innerhalb von 1 Werktag an (Entschuldigung, Alternative, ggf. persönliche Begleitung durch das Team beim nächsten Termin); Team klärt mit dem Anbieter |
| 1. Fall in 8 Wochen | | Gespräch mit dem Anbieter, Hinweis |
| 2. Fall in 8 Wochen | | Aktivität ausgesetzt bis zu einem Gespräch und einer neu bestätigten Vertretung |
| 3. Fall | | Aktivität für 3 Monate entfernt |

Unbeantwortete Fragen (> 48 h) zählen wie folgt: dreimal in 8 Wochen = 1 Fall.

## 7. Datenschutz

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-50 | Keine Erhebung von Nachname, Alter, Geburtsdatum, Geschlecht der Personen | P0 |
| SAF-51 | Zugänglichkeitsangaben sind **Vorlieben zu Orten**, keine Angaben zu Behinderung oder Gesundheit; Freitextfelder mit Hinweis, keine Gesundheitsdaten einzutragen. Ob das ausreicht, um nicht unter Art. 9 DSGVO zu fallen: **rechtlich zu prüfen**. | P0 |
| SAF-52 | Hosting und Auftragsverarbeiter (E-Mail, SMS, Backup) in EU/EWR, mit Auftragsverarbeitungsverträgen | P0 |
| SAF-53 | TLS, Verschlüsselung im Ruhezustand, Secret-Store | P0 |
| SAF-54 | Messung ohne Drittanbieter-Tracking und Werbe-IDs; pseudonymisierte Ereignisse | P0 |
| SAF-55 | Datenschutzerklärung in einfacher Sprache (Kurzfassung + Langfassung) | P0 |
| SAF-56 | Datenexport auf Knopfdruck | P0 |
| SAF-57 | Rollenbasierter Teamzugriff, jeder Zugriff protokolliert; Exporte nur im Vier-Augen-Prinzip | P0 |
| SAF-58 | Datenschutz-Folgenabschätzung vor dem Start: **ob sie gesetzlich erforderlich ist, ist offen**; sie wird in jedem Fall durchgeführt [E]. | P0 |
| SAF-59 | Partnerberichte nur aggregiert, Mindestgröße 10 Personen pro ausgewiesener Zelle | P0 |
| SAF-60 | Telefonische Anmeldung (OPS-10): mündliche Einwilligung mit Datum, Uhrzeit und Teammitglied dokumentiert; Datenschutz-Kurzinfo per SMS | P0 |

## 8. Datenlöschung und Aufbewahrung

| Daten | Aufbewahrung | Danach |
|---|---|---|
| Konto | bis zur Löschung durch die Person | sofortige Löschung („Konto löschen“, zwei Schritte); künftige Anmeldungen werden storniert, der Anbieter erhält eine Absage ohne Namen |
| Inaktives Konto | 24 Monate ohne Login | Erinnerung, nach weiteren 30 Tagen Löschung |
| Anmeldungen, Nachbereitung | 12 Monate nach dem Termin | anonymisiert |
| Teilnehmerliste beim Anbieter (online) | bis 7 Tage nach dem Termin | nur noch Zahlen |
| Telefonnummer bei Anrufwunsch (Anbieteransicht) | bis zum Termin | nicht mehr sichtbar |
| Fragen und Antworten | 12 Monate | gelöscht |
| Meldungen und Maßnahmen | 36 Monate **[A, Frist rechtlich prüfen]** | gelöscht |
| Sperrliste (gehashte E-Mail/Telefon) | Dauer der Sperre | gelöscht |
| Verifizierungsprotokolle | Dauer der Anbieterbeziehung + 36 Monate **[A]** | gelöscht |
| Zugriffs- und Sicherheitsprotokolle | 12 Monate | gelöscht |
| Backups | 30 Tage rollierend | überschrieben |

**Akzeptanzkriterium:** Nach „Konto löschen“ sind binnen 24 h keine personenbezogenen Daten im Live-System abrufbar (automatisierter Test); aus Backups spätestens nach 30 Tagen.

## 9. Sicherheit bei persönlichen Treffen

| ID | Maßnahme | Prio |
|---|---|---|
| SAF-61 | Aktivitäten und Treffpunkte nur an öffentlichen oder institutionellen Orten | P0 |
| SAF-62 | Ansprechperson als bekannte Bezugsperson bei jedem Termin mit Neuen (Abholbestätigung) | P0 |
| SAF-63 | Briefing der Ansprechpersonen (SAF-32) | P0 |
| SAF-64 | „Etwas ist vorgefallen“ in jeder Nachbereitung | P0 |
| SAF-65 | Keine Vermittlung von Treffen zwischen Personen außerhalb der Aktivität im Pilot (D-07) | P0 |

## 10. Verantwortlichkeiten (Arbeitsstand, rechtlich zu prüfen)

| Bereich | SENCON | Anbieter | Person |
|---|---|---|---|
| Richtigkeit der Angaben zur Aktivität | prüft stichprobenartig, entfernt bei Verstoß | **verantwortlich** | — |
| Durchführung, Sicherheit am Ort, Verkehrssicherung, Versicherung | — (vermittelt nur) | **verantwortlich** | eigene Sorgfalt |
| Abholung der Neuen | stellt Ablauf, Erinnerung, Eskalation | **verantwortlich** (NW-Zusage) | meldet sich bei „Niemand da?“ |
| Auswahl der Ansprechpersonen | Briefing, Sperre bei Verstoß | **verantwortlich** (Benennung) | — |
| Daten in der Plattform | **verantwortlich** | — | — |
| Ausgedruckte Teilnehmerlisten | gibt Hinweis | **verantwortlich** für den Umgang | — |
| Meldungen, Sperren | **verantwortlich** | wirkt mit | meldet |
| Eigenes Verhalten | — | — | **verantwortlich** (Gemeinschaftsregeln) |

Offen und **vor Vertragsabschluss mit Anbietern rechtlich zu klären**: Datenschutzrolle von SENCON und Anbieter bei der Teilnehmerliste (getrennte Verantwortliche, gemeinsame Verantwortung oder Auftragsverarbeitung), Haftungsausschlüsse in AGB, Notwendigkeit einer eigenen Vermittler-Haftpflichtversicherung.

## 11. Rechtliche Punkte (Stand der Recherche, keine Rechtsprüfung)

| Thema | Stand |
|---|---|
| Digital Services Act | Art. 19 nimmt Kleinst- und Kleinunternehmen von den Zusatzpflichten für Online-Plattformen (Abschnitt 3) aus, außer Art. 24 Abs. 3 [F] ([lexmea, Art. 19 DSA](https://lexmea.de/de/gesetz/dsa/art-19); [WKO](https://www.wko.at/service/wirtschaftsrecht-gewerberecht/digital-services-act-dsa.html)). Melde- und Abhilfeverfahren für Hostingdienste gelten voraussichtlich unabhängig von der Größe [A, Wortlaut Art. 16 nicht geprüft]. SAF-40–43 sind so gestaltet, dass sie diese Anforderungen voraussichtlich erfüllen. |
| BFSG | Ausnahme für Kleinstunternehmen mit Dienstleistungen [F] ([IHK Schwaben](https://www.ihk.de/schwaben/produktmarken/beratung-und-service/recht-und-steuern/onlinerecht/barrierefreiheitsstaerkungsgesetz-6292836)); Anwendbarkeit auf SENCON ungeprüft; WCAG 2.2 AA gilt unabhängig davon [E]. |
| DSGVO | Rechtsgrundlagen pro Verarbeitung, DSFA, Auftragsverarbeitungsverträge, Verzeichnis der Verarbeitungstätigkeiten, ggf. Datenschutzbeauftragter, Art. 9 (SAF-51) |
| Wochenübersicht | Ausdrückliches Opt-in (NOT-07); ob sie werberechtlich als Werbung gilt, ist ungeprüft. Das Opt-in ist die konservative Lösung. |
| Vereine | Die Teilnehmerliste enthält keine Kontaktdaten. Das vermeidet die bekannte Problematik der Kontaktweitergabe in Vereinen (vgl. die Linie der Sportverbände zu WhatsApp-Gruppen [F], [LSB Niedersachsen](https://www.lsb-niedersachsen.de/fileadmin/user_upload/Fragenkatalog_29112019.pdf)). |
| AGB, Haftung, Versicherung | §10 |
| Marke | „SENCON“ ungeprüft ([Strategiebericht Kap. 10](../strategie/SENCON_Strategiebericht.md#10-namensprüfung-sencon)) |
