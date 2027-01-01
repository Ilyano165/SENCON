# CIRUNO – Ablauf des geschlossenen Pilotbetriebs (Phase 21)

> **Ersetzt durch `docs/phase22/PILOT_ABLAUF.md`** (Einrichtung der Gemeinde, Organisationen, Communities, Pilotende). Diese Fassung bleibt nur zur Nachvollziehbarkeit.

Stand 30.12.2026. Dies ist der **konkrete Ablauf** für einen späteren Pilot mit einer kleinen Gruppe **erwachsener,
eingeladener** Testpersonen. Rollen, Moderationsregeln und die 16 Testabläufe stehen im Pilotkonzept
(`docs/architektur/13_PILOT_KONZEPT.md`), die technischen Voraussetzungen in der Pilot-Checkliste
(`docs/architektur/06_PILOT_CHECKLISTE.md`). Hier steht, **wer wann was tut**.

> Nicht Teil des Piloten: öffentliche Registrierung, Zahlungen, Direktnachrichten, Konten Minderjähriger.
> Alle Angaben in `[eckigen Klammern]` sind von Ihnen festzulegen. Nichts davon ist eingerichtet.

## 0. Rahmen

| Punkt | Festlegung |
|---|---|
| Teilnehmende | `[Anzahl, Vorschlag 10–25]` Erwachsene aus der Partnergemeinde, persönlich angesprochen |
| Dauer | `[Vorschlag 4 Wochen]`, davon eine Testveranstaltung mit Einlass |
| Betriebsart | `CIRUNO_OPERATION=pilot`, `CIRUNO_PILOT_ALLOWLIST=nur-einladungen` (Registrierung nur mit Team-Einladung) |
| Ort der Daten | EU-Hoster `[Entscheidung D1 / Hoster]`; Löschprotokoll und Zeuge in getrennten S3-Konten |
| Verantwortliche | Pilotleitung `[Name]`, Moderation `[2 Namen]`, Technik-Bereitschaft `[Name + Vertretung]`, Datenschutz `[Name]` |

## 1. Vor dem Start (Woche −2 bis 0)

1. **Technik abnehmen** (Pilot-Checkliste, alle **P**-Punkte ☑): Anbieterprüfung `scripts/s3-provider-check.js`
   für Protokoll **und** Zeuge bestanden; `restore.sh` einmal auf dem Zielsystem geprobt; Alarme eingerichtet.
2. **Rechtstexte und Kontakt** echt eingetragen (keine Platzhalter; der Start im Betriebsmodus verweigert Beispieldomains).
3. **Einwilligung vorbereiten:** Teilnahmeinformation (was getestet wird, welche Daten entstehen, wie lange sie bleiben,
   wie man aussteigt) – Text **rechtlich prüfen lassen**, nicht von CIRUNO als geprüft ausgeben.
4. **Testveranstaltung anlegen** (Gemeinde oder Verein): kostenlose Tickets, kleines Kontingent, Einlass-Personal mit
   Rolle „Einlass“ eingeladen; Papier-Ausweichliste mit dem Veranstalter vereinbart (nur Namen, danach vernichten).
5. **Communities für den Pilot**: nur moderierte (Beitragsprüfung „alle“ oder aktive Moderation); Chat nur dort, wo
   eine benannte Moderatorin bzw. ein Moderator zugeordnet ist. Keine unbeaufsichtigten offenen Bereiche.
6. **Probelauf intern** mit 2–3 Teamkonten: alle 16 Abläufe einmal, einschließlich Export und Kontolöschung.

## 2. Einladung (Woche 0)

1. Team erzeugt je Person eine **Einladung** (einmalig, mit Ablauf, widerrufbar; Code nur gehasht gespeichert).
2. Versand **erst nach Ihrer Freigabe** des E-Mail-Versands (Testplan M1–M8 bestanden). Bis dahin: Übergabe des
   Einladungslinks persönlich beim Auftakttreffen.
3. Auftakttreffen (vor Ort): Teilnahmeinformation erklären, Einwilligung einholen, Konto gemeinsam anlegen,
   Support-Weg zeigen. Wer nicht einwilligt, bekommt keine Einladung – ohne Nachteile.
4. Nicht genutzte Einladungen nach Ablauf **widerrufen**; Liste der Einladungen nach dem Pilot löschen (Frist **R**).

## 3. Support und Fehlerberichte (laufend)

| Kanal | Wofür | Reaktion |
|---|---|---|
| Kontaktangaben in der App (`CIRUNO_CONTACT_*`) | Fragen, Zugangsprobleme | `[Servicezeiten]`, Antwort innerhalb `[1 Werktag]` |
| Meldefunktion in der App | problematische Inhalte, Personen | Moderation, innerhalb `[24 h]` |
| Fehlerbericht-Vorlage (unten) | technische Fehler | Technik sammelt wöchentlich; Sicherheits-/Datenschutzfehler **sofort** |

**Fehlerbericht-Vorlage** (ohne Screenshots mit fremden Personen, ohne Passwörter/Codes):
Was wollten Sie tun? · Was ist passiert? · Gerät und Browser · Uhrzeit · Wiederholbar ja/nein.

Fehlerberichte werden ohne Namen in einer Liste geführt (Kennung „B-01 …“); die Zuordnung zur Person nur, solange
eine Rückfrage nötig ist.

## 4. Moderation (laufend)

- Zwei benannte Personen; Erreichbarkeit `[Zeiten]`; Entscheidungen mit Begründung im Dashboard.
- **Seit Phase 21:** Entfernte Beiträge, Kommentare, Chatnachrichten und Bilder stehen (ohne Konto-ID, ohne Begründung)
  im Löschprotokoll und bleiben auch nach dem Einspielen einer alten Sicherung entfernt.
- Einsprüche gibt es für Communities und Veranstaltungen; gegen entfernte Beiträge **nicht** (Produktentscheidung offen).
  Im Pilot: Rückfragen dazu über den Support, Entscheidung durch die Pilotleitung.
- Nach jeder Wiederherstellung: wieder offene Meldungen im Dashboard abschließen (Ziel ist bereits entfernt).

## 5. Testveranstaltung mit kostenlosen Tickets

1. T−7: Veranstaltung veröffentlicht, Tickets bestellbar; Teilnehmende bestellen selbst (Ablauf 10).
2. T−3: Weitergabe eines Tickets ausprobieren (Ablauf 11).
3. Am Tag: Einlass mit **echten iPhones** (Testplan `11_IPHONE_TESTPLAN.md`); Einlass nur mit Serverbestätigung;
   Netzausfall → Ausweichliste, danach Einlass im System nachtragen ist **nicht** vorgesehen.
4. Optional: Absage einer zweiten, kleinen Testveranstaltung (Ablauf 13) – Benachrichtigung prüfen.

## 6. Notfallabschaltung

| Lage | Maßnahme | Wer |
|---|---|---|
| Datenschutzvorfall, Fremdzugriff, massiver Missbrauch | **App-Instanzen stoppen:** `docker compose -p <projekt> stop app1 app2`. Caddy antwortet dann mit einem Fehler, es werden keine Daten mehr ausgeliefert oder angenommen. Datenbank und Löschprotokoll bleiben unverändert. | Technik-Bereitschaft, Info an Pilotleitung + Datenschutz |
| Einzelne Community / Veranstaltung | im Moderations-Dashboard **aussetzen** (umkehrbar, Einspruch möglich) | Moderation |
| Einzelnes Konto | durch das Team sperren bzw. löschen | Moderation + Pilotleitung |
| Löschprotokoll defekt | Instanzen sperren sich **selbst** (503) – nicht umgehen; Ursache beheben (Betriebsanleitung) | Technik |

Danach: Vorfall dokumentieren (was, wann, wer betroffen), Datenschutz entscheidet über Meldung an Behörde/Betroffene
(Frist nach Art. 33 DSGVO **rechtlich zu prüfen**). Wiederanlauf erst nach Freigabe durch die Pilotleitung:
`docker compose … start app1 app2`, `/api/health` prüfen.

*Hinweis:* Die Notabschaltung per Stoppen der Container ist ein Betriebsverfahren, kein Schalter in der App. In
Phase 21 **nicht** gegen echte Infrastruktur geprobt; im Probelauf vor dem Start einmal durchspielen.

## 7. Datenexport und Kontolöschung

- Jede Person kann ihre Daten selbst exportieren (Ablauf 15) und ihr Konto selbst löschen (Ablauf 16).
- Ende des Pilots: Teilnehmende werden gefragt, ob sie ihr Konto behalten oder löschen wollen; ohne Antwort
  `[Vorschlag: Löschung durch das Team nach 30 Tagen]` – **Entscheidung und Rechtsprüfung nötig**.
- Löschungen stehen im Löschprotokoll und wirken auch nach dem Einspielen alter Sicherungen.
- Grenzen (bekannt): Gruppenkonten mit bestätigten Abholungen lassen sich nicht automatisch löschen (Team-Verfahren);
  Inhalte gelöschter Konten bleiben anonymisiert stehen (Rechtsfrage Art. 17).

## 8. Abschluss

1. Auswertung der 16 Abläufe (erwartet / tatsächlich / Fehler / Verständlichkeit / Vorschläge – Vorlage im Pilotkonzept).
2. Fehlerliste priorisieren; Sicherheits- und Datenschutzfehler zuerst.
3. Pilotdaten nach den festgelegten Fristen löschen; Rückfallebenen und alte Sicherungen nach Frist entfernen.
4. Entscheidung über eine zweite Pilotphase oder den Ausbau.
