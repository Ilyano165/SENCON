# CIRUNO – Ablauf des geschlossenen Pilotbetriebs (Phase 22, ersetzt die Fassung aus Phase 21)

Stand 01.01.2027. Dies ist der **vollständige, konkrete Ablauf** für einen Pilot mit einer kleinen Gruppe
**erwachsener, eingeladener** Testpersonen in **einer** Partnergemeinde. Er baut auf diesen Unterlagen auf:
- Rollen, Moderationsregeln und die 16 Testabläufe: `docs/architektur/13_PILOT_KONZEPT.md`;
- technische Voraussetzungen: `INFRA_CHECKLISTE.md` und `06_PILOT_CHECKLISTE.md`;
- Pilotende: `PILOTENDE_KONZEPT.md`;
- Rollback: `ROLLBACK_KONZEPT.md`.

> **Nicht Teil des Piloten:** öffentliche Registrierung, Zahlungen, Direktnachrichten, Konten Minderjähriger,
> öffentliche kommerzielle Veranstaltungen. Alle Angaben in `[eckigen Klammern]` legen Sie fest. **Nichts davon ist
> eingerichtet, und es gibt keine automatische Freigabe.** Der Pilot startet erst, wenn Sie die Abnahme in Abschnitt 1
> schriftlich bestätigen.

## 0. Rahmen

| Punkt | Festlegung |
|---|---|
| Teilnehmende | `[Anzahl, Vorschlag 10–25]` Erwachsene aus der Partnergemeinde, persönlich angesprochen |
| Dauer | `[Vorschlag 4 Wochen]`, mit einer Testveranstaltung mit Einlass |
| Betriebsart | `CIRUNO_OPERATION=pilot` (Voreinstellung), `CIRUNO_PILOT_ALLOWLIST=nur-einladungen`. Öffentlicher Betrieb bräuchte **zwei** gesetzte Angaben und ist ausgeschlossen |
| Ort der Daten | EU-Hoster `[D: H1]`; Löschprotokoll und Zeuge in getrennten S3-Konten `[D1]` |
| Verantwortliche | Pilotleitung `[Name]`, Moderation `[2 Namen]`, Technik-Bereitschaft `[Name + Vertretung]`, Datenschutz `[Name]`, Ansprechperson der Gemeinde `[Name]` |

## 1. Vor dem Start (Woche −3 bis 0)

1. **Infrastruktur abnehmen:** `INFRA_CHECKLISTE.md` Abschnitt 9 erfüllt, insbesondere:
   - S3-Prüfskript für Protokoll und Zeuge „BESTANDEN“;
   - `restore.sh` und die Rollback-Probe auf Staging durchgespielt;
   - Alarme empfangen.
2. **Rechtstexte und Kontakt** echt eingetragen. Der Start im Betriebsmodus verweigert Platzhalter und Beispieldomains.
3. **Einwilligung vorbereiten** (`PILOTENDE_KONZEPT.md` Abschnitt 5): Teilnahmeinformation mit Zweck, Daten, Dauer,
   Ausstieg und Pilotende. Den Text rechtlich prüfen lassen.
4. **Erstes Team-Konto** anlegen, ohne Beispieldaten:
   `node scripts/team-account.js --email <adresse> --vorname <name>` (Eigentümer-Verbindung). Für jede betreuende
   Person ein eigenes Team-Konto, kein gemeinsames.
5. **Probelauf intern** mit 2–3 Teamkonten: alle 16 Abläufe einmal, einschließlich Export, Kontolöschung, Aussetzen
   und Wiederherstellung auf Staging.
6. **Abnahme:** Die Pilotleitung bestätigt schriftlich „Pilot darf starten“ (`06_PILOT_CHECKLISTE.md` Abschnitt I).

## 2. Erste Einrichtung der Gemeinde (Woche −2)

| Schritt | Wer | Wie in CIRUNO (vorhanden, getestet) |
|---|---|---|
| Gemeinde anlegen | Team | Team → Gemeinden → „Gemeinde anlegen“ (`POST /api/team/municipalities`): legt die Gemeinde und ein **geprüftes** offizielles Veranstalterkonto an und erzeugt eine **Inhaber-Einladung** (einmalig, mit Ablauf) |
| Inhaber/in übernimmt | Ansprechperson der Gemeinde | registriert sich mit Pilot-Einladung, öffnet den Inhaber-Link. Bei verlorenem Link erzeugt das Team eine neue Einladung |
| Mitarbeitende einladen | Inhaber/in | Gemeinde → Team → einladen (Rollen der Gemeinde); Einladungen widerrufbar |
| Profil vervollständigen | Gemeinde | Beschreibung, Logo, Titelbild; danach **veröffentlichen** |
| Offizielle Gemeinde-Community | Gemeinde (Inhaber/in) | Community anlegen mit Gemeindezuordnung, Beitragsprüfung „alle“ zu Beginn; Moderation aus dem Gemeindeteam benennen |

## 3. Organisationen und Communities (Woche −2 bis −1)

1. **2–3 Organisationen** (Verein, Geschäft, Schule o. ä.) `[Namen]`. Zwei Wege:
   - die Organisation bewirbt sich (`Organisation registrieren`), das Team prüft und gibt frei (Prüfnotiz: wie geprüft);
   - die Gemeinde lädt eine Organisation zur Verknüpfung ein, und die Organisation nimmt an.
2. **Verknüpfung** Gemeinde ↔ Organisation bestätigen; die Organisation erscheint auf der Gemeindeseite.
3. **Communities:** nur solche mit benannter Moderation. Beitragsprüfung „alle“ oder aktive Moderation. Chat nur, wo
   eine moderierende Person zugeordnet ist.
   - **Seit Phase 23 technisch begrenzt (D13):** Gründen dürfen nur das CIRUNO-Team und Organisationen, denen das Team
     es ausdrücklich freigegeben hat (Team → Organisation → „Eigene Communities freigeben“, mit Begründung).
     Personen sehen statt des Formulars einen Hinweis. Die Freigabe ist widerrufbar; bestehende Communities bleiben.
   - Das Team sichtet trotzdem weiter täglich die Liste (Team → Communities).
4. **Keine öffentlichen Bereiche ohne Aufsicht.** Das Aussetzen einer Community durch das Team ist sofort wirksam und
   seit Phase 22 auch gegen alte Sicherungen geschützt.

## 4. Einladung und Registrierung (Woche 0)

1. Das Team erzeugt je Person eine **Pilot-Einladung**: eine Adresse, einmalig, 1–30 Tage gültig, widerrufbar.
   Gespeichert wird nur der Prüfwert des Codes.
2. **Versand erst nach Ihrer Freigabe** des E-Mail-Versands (Testplan M1–M8). Bis dahin wird der Link beim
   Auftakttreffen persönlich übergeben.
3. **Auftakttreffen** vor Ort:
   - Teilnahmeinformation erklären und Einwilligung einholen;
   - Konto gemeinsam anlegen (Volljährigkeit bestätigen, Regeln annehmen);
   - Support-Weg und Meldefunktion zeigen;
   - Wer nicht einwilligt, bekommt keine Einladung, ohne Nachteile.
4. Erste Schritte der Teilnehmenden: Gemeinde folgen, Organisation ansehen, Community beitreten (Abläufe 2–4).
5. Nicht genutzte Einladungen nach Ablauf widerrufen.

## 5. Testveranstaltungen mit kostenlosen Tickets (Woche 1–3)

| Veranstaltung | Veranstalter | Zweck |
|---|---|---|
| öffentliche Veranstaltung mit Tickets (klein, `[Kontingent]`) | Gemeinde oder Verein | Bestellen, Weitergabe, **Einlass mit echten iPhones** |
| Community-Veranstaltung | Verein in seiner Community | Sichtbarkeit nur für Mitglieder, Veranstaltungschat |
| private Einladungsveranstaltung | eine Testperson | Einladungslink, Schutz der Teilnehmerliste |
| kleine Veranstaltung, die **abgesagt** wird | Verein | Absage, Benachrichtigung, Tickets ungültig (Ablauf 13) |

Ablauf für die Veranstaltung mit Einlass:
1. T−7: veröffentlicht, Tickets bestellbar.
2. T−3: Weitergabe eines Tickets ausprobieren.
3. Am Tag: Einlass nur mit Serverbestätigung. Einlasskräfte haben die Rolle „Einlass“ (eingeladen).
   Bei Netzausfall greift die Papier-Ausweichliste des Veranstalters (nur Namen, danach vernichten); ein Nachtragen
   im System ist nicht vorgesehen.
4. ~~Während des Einlasses keine Wiederherstellung~~ – seit Phase 23 stehen Einlass-Scans im Protokoll. Eine
   Wiederherstellung sperrt aber den Zugang für einige Minuten; am Einlass gilt dann die Papier-Ausweichliste.

## 6. Moderation (laufend)

- Zwei benannte Personen, Erreichbarkeit `[Zeiten]`; Entscheidungen mit Begründung im Dashboard (Vier-Augen-Prinzip
  bei Einsprüchen).
- Diese Maßnahmen wirken sofort und stehen ohne Begründung im Löschprotokoll, bleiben also auch nach Einspielen einer
  alten Sicherung bestehen:
  - Entfernen von Beiträgen, Kommentaren, Nachrichten und Bildern;
  - Aussetzen und Freigeben von Communities, Veranstaltungen und Gruppenangeboten;
  - Sperren in Communities und Chats;
  - Rücknahme der Prüfung einer Organisation;
  - Pause einer Gemeinde.
- Einsprüche gibt es für Communities und Veranstaltungen; gegen entfernte Beiträge nicht (D9). Rückfragen dazu gehen
  über den Support, die Entscheidung trifft die Pilotleitung.
- Nach jeder Wiederherstellung: wieder offene Meldungen abschließen.

## 7. Support und Fehlerberichte (laufend)

| Kanal | Wofür | Reaktion |
|---|---|---|
| Kontaktangaben in der App (`CIRUNO_CONTACT_*`) | Fragen, Zugangsprobleme, Widerruf | `[Servicezeiten]`, Antwort innerhalb `[1 Werktag]` |
| Meldefunktion | problematische Inhalte und Personen | Moderation, innerhalb `[24 h]` |
| Fehlerbericht-Vorlage | technische Fehler | Technik sammelt wöchentlich; Sicherheits- und Datenschutzfehler **sofort** |

**Fehlerbericht-Vorlage** (ohne Screenshots mit fremden Personen, ohne Codes): Was wollten Sie tun? · Was ist
passiert? · Gerät/Browser · Uhrzeit · wiederholbar ja/nein. Die Liste wird mit Kennungen geführt („B-01 …“); der
Bezug zur Person bleibt nur, solange eine Rückfrage nötig ist.

## 8. Notabschaltung

| Lage | Maßnahme | Wer |
|---|---|---|
| Datenschutzvorfall, Fremdzugriff, massiver Missbrauch | **App-Instanzen stoppen:** `docker compose -p <projekt> stop app1 app2`. Es werden keine Daten mehr ausgeliefert oder angenommen. Datenbank und Löschprotokoll bleiben unverändert | Technik-Bereitschaft, sofort Info an Pilotleitung und Datenschutz |
| einzelne Community, Veranstaltung, Gemeinde | im Dashboard aussetzen bzw. pausieren (umkehrbar, protokolliert) | Moderation bzw. Team |
| einzelne Person | in Community oder Chat sperren; Konto durch das Team löschen | Moderation + Pilotleitung |
| Löschprotokoll defekt | Instanzen sperren sich **selbst** (503). Nicht umgehen, Ursache beheben | Technik |

Danach den Vorfall dokumentieren. Der Datenschutz entscheidet über eine Meldung (Frist nach Art. 33/34 **rechtlich
prüfen**). Wiederanlauf nur nach Freigabe der Pilotleitung: `docker compose … start app1 app2`, danach
`/api/health` prüfen. *Nicht gegen echte Infrastruktur geprobt → Probelauf (Abschnitt 1).*

## 9. Abschluss und Datenlöschung

Siehe `PILOTENDE_KONZEPT.md`. Kurzfassung:
1. T−14 ankündigen; zum Ende offene Veranstaltungen absagen, Pilot-Einladungen widerrufen.
2. Abfrage „behalten oder löschen“, Export-Hinweis. Ohne Zustimmung löscht das Team nach `[Frist – R]`.
3. Auswertung der 16 Abläufe (erwartet / tatsächlich / Fehler / Verständlichkeit / Vorschläge) ohne Personenbezug.
4. Aufräumen nach festgelegten Fristen (Einladungen, Zustellprotokoll, Logs, Sicherungen). Löschprotokoll und Zeuge
   bleiben, bis die älteste einspielbare Sicherung abgelaufen ist.
5. Entscheidung über eine zweite Phase.
