# 14 – Angaben, Zugangsdaten und Rechtstexte, die Sie vor dem Pilot liefern müssen

Stand: 23.12.2026. In CIRUNO sind **keine** echten Kontaktdaten oder rechtlichen Angaben erfunden. Wo sie fehlen, zeigt die
App unübersehbare Platzhalter (gelb gestrichelt, „PLATZHALTER“) bzw. „[Telefonnummer folgt]“. Im Produktivbetrieb startet
CIRUNO ohne Kontaktangaben gar nicht.

## 1. Kontakt und Rechtstexte in der App – Prüfergebnis

| Punkt | Vorher (Phase 15) | Jetzt | Wo pflegen | Status |
|---|---|---|---|---|
| Telefonnummer des Teams | **erfunden** („0800 555 1234, kostenlos“) in Fußzeile und 7 Seiten | aus `CIRUNO_CONTACT_PHONE`; sonst „[Telefonnummer folgt]“, **kein Anruf-Knopf** | Umgebungsvariable | technisch erledigt, **Angabe fehlt** |
| Sprechzeiten | erfunden („Mo–Fr 9–17 Uhr“) | `CIRUNO_CONTACT_PHONE_HOURS`, sonst „[Sprechzeiten folgen]“ | Umgebungsvariable | Angabe fehlt |
| Kontakt-E-Mail | fehlte | `CIRUNO_CONTACT_EMAIL` (im Anruf-Dialog) | Umgebungsvariable | Angabe fehlt |
| Anruf-Dialog | „Im Prototyp … Alle Nummern sind erfunden“ | echter `tel:`-Link nur mit echter Nummer | – | technisch erledigt |
| Impressum | eine Zeile „Entwurf“ | Gliederung mit Platzhaltern | `src/data/legal.js` | **rechtlich zu erstellen** |
| Datenschutzerklärung | eine Zeile „Entwurf“ | Gliederung; tatsächliche Datenverarbeitung beschrieben, Zwecke/Rechtsgrundlagen/Fristen als Platzhalter | `src/data/legal.js` | **rechtlich zu erstellen** |
| Nutzungsbedingungen | fehlte | neue Seite `/nutzungsbedingungen` mit Platzhaltern | `src/data/legal.js` | rechtlich zu erstellen |
| Veranstaltungsbedingungen | fehlte | neue Seite `/veranstaltungsbedingungen` | `src/data/legal.js` | rechtlich zu erstellen |
| Hinweise zur Ticketbestellung | fehlte | neue Seite `/ticket-hinweise`; technischer Ablauf beschrieben (kostenlos, QR nur mit Serverprüfung, Storno bis Beginn, Weitergabe) | `src/data/legal.js` | rechtlich zu ergänzen |
| Informationen zur Kontolöschung | nur Bestätigungsdialog | neue Seite `/konto-loeschen`; getestete Folgen beschrieben, offene Fragen als Platzhalter | `src/data/legal.js` | rechtlich zu ergänzen |
| Fußzeile | „Datenschutz (Entwurf)“, „Impressum (Entwurf)“ | neuer Block „Rechtliches“ mit 5 Seiten | – | erledigt |

Jede Rechtsseite trägt oben „Platzhalter – noch kein gültiger Text“. Wenn ein geprüfter Text vorliegt, wird er in
`src/data/legal.js` eingetragen und der Status der Seite auf `'geprueft'` gesetzt – dann verschwindet der Hinweis.

## 2. Was Sie liefern müssen

### 2.1 Angaben (keine Geheimnisse)
| # | Angabe | Wofür | Pflicht für Pilot |
|---|---|---|---|
| A1 | Betreiber: Name/Firma, Rechtsform, ladungsfähige Anschrift, Vertretungsberechtigte | Impressum, AV-Verträge | ja |
| A2 | Register- und USt-Angaben (falls vorhanden) | Impressum | falls vorhanden |
| A3 | Telefonnummer + Sprechzeiten des Teams | Fußzeile, Anruf-Dialog, `CIRUNO_CONTACT_*` | ja |
| A4 | Kontakt-E-Mail des Teams | Anruf-Dialog, Impressum | ja |
| A5 | Datenschutz-Ansprechperson (ggf. Datenschutzbeauftragte/r) | Datenschutzerklärung, Notfallplan | ja |
| A6 | Domain für App und Absender (z. B. `app.<domain>`, `mail.<domain>`) | TLS, E-Mail | ja |
| A7 | Hoster-Entscheidung (P-05) und E-Mail-Anbieter | Verträge, Datenschutzerklärung | ja |
| A8 | Pilotgemeinde, Organisationen, Testpersonen (Adressen nur für die Einladung) | Einladungen | ja |
| A9 | Namen für die Rollen im Moderationskonzept (13, Abschnitt 4.1) | Moderation, Notfall | ja |
| A10 | Pilotdauer, was danach mit Konten und Daten passiert | Nutzungsbedingungen | ja |
| A11 | Aufbewahrungsfristen (Tickets, Einlass, Verläufe, Zustellprotokoll) | Datenschutzerklärung | **rechtlich zu klären** |

### 2.2 Zugangsdaten (GEHEIMNISSE – nie ins Repository, nie per Chat; nur Secret-Speicher des Hosters)
| # | Variable | Woher |
|---|---|---|
| Z1 | `DATABASE_URL` (App-Rolle `ciruno_app`) | Sie legen die Rolle beim Hoster an |
| Z2 | `CIRUNO_MIGRATION_DATABASE_URL` (Eigentümerrolle) | Hoster |
| Z3 | `SENCON_SECRET` (mind. 32 zufällige Zeichen) | selbst erzeugen, z. B. `openssl rand -base64 48` |
| Z4 | `CIRUNO_MAIL_API_KEY`, `CIRUNO_MAIL_PROJECT_ID` | E-Mail-Anbieter |
| Z5 | Zugang zur Hoster-Konsole (2-Faktor) | Hoster |
| Z6 | DNS-Zugang der Domain (für SPF/DKIM/DMARC, TLS) | Domain-Anbieter |

## 3. Rechtlich zu prüfen (nicht durch die Technik zu entscheiden)
1. Impressumspflicht und Inhalt (abhängig von Rechtsform/Betreiber).
2. Datenschutzerklärung: Zwecke, Rechtsgrundlagen, Empfänger, Speicherdauer, Rechte, Aufsichtsbehörde.
3. AV-Verträge mit Hoster und E-Mail-Anbieter; Unterauftragsverarbeiter außerhalb der EU.
4. Nutzungsbedingungen für einen kostenlosen, begleiteten Pilot; Haftung.
5. Rolle von CIRUNO bei Veranstaltungen und Tickets (Vermittler, nicht Veranstalter?).
6. Ob Beiträge/Chatnachrichten nach Kontolöschung ohne Namen stehen bleiben dürfen.
7. Aufbewahrungsfristen; Meldepflicht bei Datenschutzvorfällen.
8. Telefonische Anmeldung durch das Team (Einwilligung) – Funktion ist im Pilot ausgeblendet.
9. Einwilligungstext für Pilot-Testpersonen (Teilnahme, Beobachtung, Rückmeldungen).
