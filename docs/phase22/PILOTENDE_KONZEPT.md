# CIRUNO – Konzept für das Ende des geschlossenen Piloten (Phase 22)

Stand 01.01.2027. Dieses Konzept legt fest, **was technisch geschieht**, **wer entscheidet** und **was rechtlich offen
ist**. Die Angaben zur Technik stammen aus dem Code (Stand Phase 22), nicht aus Annahmen.

> **Keine Fristen in diesem Dokument sind rechtlich geprüft.** Wo eine Zahl steht, ist sie als `[Vorschlag]` markiert
> und braucht Ihre Entscheidung sowie eine rechtliche Prüfung (**R**). CIRUNO löscht am Pilotende **nichts
> automatisch**. Jede Löschung löst das Team bewusst aus.

## 1. Grundsatz

Am Pilotende gibt es für jedes Testkonto genau drei Wege:

| Weg | Voraussetzung | Was geschieht |
|---|---|---|
| **A – Behalten** | ausdrückliche Zustimmung der Person (neue Einwilligung bzw. Nutzungsbedingungen für den Weiterbetrieb, **R**) | Konto läuft in der nächsten Phase weiter |
| **B – Selbst löschen** | Person löscht ihr Konto selbst (Konto → Konto löschen) | wie Abschnitt 3; sofort wirksam, auch gegen alte Sicherungen |
| **C – Löschen durch das Team** | keine Antwort bis `[Frist, Vorschlag 30 Tage nach Pilotende – R]` oder Widerruf der Einwilligung | Team löscht über `POST /api/team/accounts/:id/delete` (gleiche Wirkung wie B) |

Vor A, B oder C erhält jede Person den Hinweis auf den **Datenexport** (Konto → Meine Daten herunterladen). Der Export
enthält nur eigene Daten (seit Phase 15 getestet: keine Namen Dritter in Benachrichtigungen).

## 2. Ablauf (Vorschlag, Zeitangaben relativ zum letzten Pilottag „T“)

| Zeitpunkt | Schritt | Wer |
|---|---|---|
| T − 14 | Ankündigung in der Pilot-Community: Enddatum, drei Wege, Export-Hinweis | Pilotleitung |
| T | Pilotende: keine neuen Veranstaltungen. Offene Veranstaltungen werden **abgesagt**, damit Tickets ungültig werden, Teilnehmende benachrichtigt sind und die Absage im Protokoll steht. Pilot-Einladungen werden widerrufen | Team |
| T + 1 | Abfrage an alle: „Behalten oder löschen?“, mit Export-Link | Pilotleitung |
| bis T + `[Frist]` | Antworten sammeln; Selbstlöschungen laufen von allein | – |
| T + `[Frist]` | Team löscht alle Konten **ohne** Zustimmung zu A (Weg C). Liste der gelöschten Konto-IDs für das Pilotprotokoll (ohne Namen, ohne E-Mail) | Team + Datenschutz (Vier-Augen-Prinzip) |
| danach | Aufräumen nach Abschnitt 4 (Einladungen, Zustellprotokoll, Logs, Sicherungen) gemäß festgelegten Fristen | Technik |
| danach | Abschlussbericht ohne Personenbezug | Pilotleitung |

## 3. Was bei einer Kontolöschung technisch geschieht (Code-Stand Phase 22)

Die Löschung steht **zuerst** im unabhängigen Löschprotokoll. Ist es nicht erreichbar, wird nichts gelöscht (503).
Danach gilt sie auch nach dem Einspielen alter Sicherungen (`ROLLBACK_KONZEPT.md`).

| Datenart | Wirkung | Begründung / Hinweis |
|---|---|---|
| Konto (Vorname, E-Mail/Telefon, PLZ), Profil, Sitzungen, Benachrichtigungen | **gelöscht** | – |
| Anmeldungen (bookings), inkl. Rückrufnummer | **gelöscht** | – |
| Gültige Tickets | **storniert**, Personenbezug entfernt; der Datensatz bleibt (Kontingent, Statistik). Seit Phase 22 steht jede Stornierung im Protokoll | Aufbewahrung von Ticket-Datensätzen: **R** |
| Offene Bestellungen, offene Weitergabe-Angebote | freigegeben bzw. abgebrochen | – |
| Einlassprotokolle | Eintrag bleibt, Verweis auf die scannende Person `NULL`, wenn diese gelöscht wird | Aufbewahrung: **R** |
| Beiträge, Kommentare, Chatnachrichten | Text bleibt **ohne Autor** stehen (anonymisiert) | Ob das genügt oder Texte mitgelöscht werden müssen: **R (Art. 17)**. Alternative: Person löscht vorher selbst (eigene Löschung ist protokolliert) |
| Bilder an Inhalten | bleiben am Inhalt | **R** |
| Offene, nicht abgeschickte Uploads | sofort gelöscht | – |
| Meldungen, Einsprüche, Verwaltungsverläufe | interne Konto-ID bleibt, keine Kontaktdaten | **R** |
| Pilot-Einladung der Person | bleibt **mit E-Mail-Adresse** bis zur Frist **R** (heute keine automatische Löschung) | Aufräumen in Abschnitt 4 |
| Zustellprotokoll E-Mail | nur gekürzte Adresse + HMAC | Frist **R** |
| Löschprotokoll (extern) | **neuer Eintrag**: pseudonyme Konto-ID, Zeitpunkt, keine Kontaktdaten | muss so lange bestehen wie die älteste einspielbare Sicherung. Rechtsgrundlage und Frist: **R** |
| Sicherungen | enthalten das Konto bis zum Ablauf ihrer Aufbewahrung. Beim Einspielen wendet `restore.sh` die Löschung erneut an | Frist der Sicherungen: **R** |

**Grenzen (bekannt):**
- Gruppenkonten mit bestätigten Abholungen werden nicht automatisch gelöscht (Team-Verfahren, Phase 14).
- Team-Konten löscht ausschließlich das Team.

## 4. Aufräumen nach dem Pilot (nur nach festgelegten Fristen)

| Was | Wie (technisch vorhanden?) | Frist |
|---|---|---|
| Widerrufene bzw. abgelaufene Pilot-Einladungen (mit E-Mail) | **nicht automatisch**; manuell per SQL als Eigentümerrolle. Vorschlag: eigenes Aufräum-Skript in Phase 23 | **R** |
| Zustellprotokoll `mail_deliveries` | nicht automatisch | **R**, Vorschlag 90 Tage |
| Technische Logs (Docker/journald, Caddy-Zugriffsprotokoll mit IP) | Rotation beim Hoster | **R** |
| Sicherungen aus der Pilotzeit | Ablauf der Aufbewahrung beim Hoster bzw. S3-Lebenszyklus | **R** |
| Rückfallebenen nach Wiederherstellungen | `drop-fallback.sh --drop` | D5 |
| Löschprotokoll und Zeuge | **nie** vor Ablauf der ältesten einspielbaren Sicherung. Keine Lebenszyklus-Regel (sonst sperrt sich CIRUNO) | D2/D7, **R** |

## 5. Einwilligung und Widerruf

- **Heute im System:** Bei der Registrierung bestätigt die Person die Regeln (`rules_accepted_at`) und ihre
  Volljährigkeit. Eine gesonderte Pilot-Einwilligung mit Text, Version und Zeitpunkt ist **nicht** gespeichert.
- **Vorschlag für den Pilot:** Die Einwilligung wird beim Auftakttreffen auf Papier oder in einem Formular außerhalb
  von CIRUNO eingeholt. Den Text muss eine rechtlich geprüfte Stelle freigeben; CIRUNO gibt ihn nicht als geprüft aus.
  Aufbewahrung: **R**.
- **Widerruf:** jederzeit formlos über den Support. Folge: Weg C (Löschung durch das Team) innerhalb von `[Frist – R]`.
  Die Person kann auch sofort selbst löschen.
- **Technische Lücke (für den Weiterbetrieb):** eine versionierte Einwilligung im System (Text-Version, Zeitpunkt,
  Widerruf). Das ist erst nötig, wenn Konten über den Pilot hinaus bestehen bleiben (Weg A). Empfehlung: vor Weg A
  umsetzen.

## 6. Was Sie entscheiden müssen

| # | Entscheidung | Empfehlung |
|---|---|---|
| D10 | Weg A überhaupt anbieten? | nein für den ersten Pilot. Alle Konten enden (B oder C); wer weitermachen will, registriert sich in der nächsten Phase neu. Das ist datensparsam und braucht keine versionierte Einwilligung |
| D11 | Frist für Weg C | `[Vorschlag 30 Tage]`, **R** |
| D12 | Beiträge gelöschter Konten: anonymisiert stehen lassen oder mitlöschen? | bis zur Rechtsprüfung: Teilnehmende vor dem Löschen auf das Selbstlöschen hinweisen. Technisch wäre „mitlöschen“ eine neue Funktion (mit Protokolleintrag) |
| D7 | Aufbewahrungsfristen (Einladungen, Zustellprotokoll, Logs, Sicherungen, Tickets, Einlass, Löschprotokoll) | rechtlich klären, dann im Betrieb festschreiben |
