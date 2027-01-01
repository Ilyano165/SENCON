# Rollen, Rechte und Sicherheit

Stand: 10.12.2026 · **Nicht rechtlich geprüft.** Offene Rechtsfragen sind mit **[R]** markiert, Sicherheitsentscheidungen der Produktleitung mit **[P]**.

## 1. Rollenmodell

Rechte ergeben sich aus **Konto × Kontext × Ressource**. Eine Rolle gilt nur in ihrem Kontext.

| Ebene | Rollen | Gespeichert in |
|---|---|---|
| Konto | Erwachsener Nutzer (einzige freigeschaltete Altersstufe), später Minderjähriger Nutzer | `user_profiles.age_band` (`adult` / `minor_13_15` / `minor_16_17`; nur `adult` zulässig, Schalter `allowMinors=false`) |
| Plattform | CIRUNO-Administrator | `users.role = 'team'` |
| Community | Eigentümer, Administrator, Moderator, Mitglied | `community_members.role` |
| Organisation | Inhaber/in, Verwaltung, Redaktion, Mitarbeit | `org_members` (Phase 6); `users.provider_id` nur noch für den alten Bereich der Gruppenangebote |
| Gemeinde (Mandant) | Gemeindeadministrator, Gemeinderedaktion | ab Phase 5 `tenant_members` |
| Event | Veranstalter, Teilnehmende, Eingeladene | Aktivität + Buchung/Einladung |

**Grundsatz:** Keine Rolle gibt pauschal Zugriff. Auch CIRUNO-Administratoren lesen keine Chats ohne Meldung und keinen Anlass; Zugriffe zur Moderation werden protokolliert. Gemeindeadministratoren sehen nie private Communities, Chats oder Personendaten ihrer Einwohner, nur Zahlen (ab Schwelle 5, sonst „< 5“).

## 2. Rechte in Communities (umgesetzt in Phase 2)

| Aktion | Nicht angemeldet | Angemeldet | Mitglied | Moderator | Administrator | Eigentümer | CIRUNO-Admin |
|---|---|---|---|---|---|---|---|
| Profil sehen (öffentlich/privat) | ja | ja | ja | ja | ja | ja | ja |
| Profil sehen (versteckt) | nein (404) | nein (404) | ja | ja | ja | ja | ja |
| Mitgliederliste sehen | nein | nein | ja | ja | ja | ja | nur bei Meldung |
| Ankündigungen/Events (öffentlich) | ja | ja | ja | ja | ja | ja | ja |
| Ankündigungen/Events (privat/versteckt) | nein | nein | ja | ja | ja | ja | ja |
| Beitreten (offen) / Anfrage (auf Anfrage) / mit Einladung | – | ja, außer gesperrt | – | – | – | – | – |
| Austreten | – | – | ja | ja | ja | nur nach Übergabe | – |
| Anfragen annehmen/ablehnen | – | – | – | ja | ja | ja | – |
| Mitglied entfernen | – | – | – | Mitglieder | Mitglieder, Moderatoren | alle außer sich | – |
| Sperren (kein Wiedereintritt) | – | – | – | Mitglieder | Mitglieder, Moderatoren | alle außer sich | – |
| Rollen vergeben | – | – | – | – | bis Moderator | bis Administrator | – |
| Eigentum übertragen | – | – | – | – | – | ja | – |
| Einladungslinks erstellen/widerrufen | – | – | – | – | ja | ja | – |
| Ankündigung veröffentlichen | – | – | – | – | ja | ja | – |
| Ankündigung entfernen | – | – | – | ja | ja | ja | – |
| Profil/Einstellungen ändern | – | – | – | – | ja | ja | – |
| Archivieren/Wiederherstellen | – | – | – | – | – | ja | – |
| Aussetzen (Moderation, mit Begründung) | – | – | – | – | – | – | ja |
| Melden | – | ja | ja | ja | ja | ja | – |

Jede Rollen-, Mitglieds-, Einstellungs- und Moderationsänderung steht im unveränderlichen `community_log` (Zeit, ausführendes Konto, Rolle, Ziel, Begründung).

### 2a. Beiträge und Social (umgesetzt, Migration 008)

**Grundregel:** Ein Beitrag ohne Community kann nicht existieren – `community_posts.community_id` ist NOT NULL mit Fremdschlüssel, ein Trigger verbietet das Verschieben, und die API kennt nur `/api/communities/:id/posts`. Der persönliche Feed zeigt ausschließlich Beiträge aus Communities, in denen die Person Mitglied ist, jeweils mit Herkunft.

Neue Rolle **Redaktion** (Rang zwischen Mitglied und Moderation): darf Beiträge schreiben, wenn die Community das auf „Redaktion und höher“ beschränkt; keine Mitglieder- oder Rollenverwaltung.

| Aktion | Außenstehende (öffentliche C.) | Mitglied | Redaktion | Moderation | Administration | Eigentümer | CIRUNO-Team |
|---|---|---|---|---|---|---|---|
| Beiträge lesen (öffentlich) | ja | ja | ja | ja | ja | ja | ja |
| Beiträge lesen (privat/versteckt) | nein (403/404) | ja | ja | ja | ja | ja | nur über Meldung |
| Beitrag schreiben | – | je nach Regel* | ja | ja | ja | ja | – |
| Ankündigung (mit Postfach-Nachricht) | – | – | – | – | ja | ja | – |
| Liken, kommentieren, antworten | – | ja (außer Kommentare aus/geschlossen) | ja | ja | ja | ja | – |
| Eigene Inhalte bearbeiten/löschen | – | ja | ja | ja | ja | ja | – |
| Beiträge vorab freigeben | – | – | – | ja | ja | ja | – |
| Fremde Inhalte entfernen (mit Begründung) | – | – | – | niedrigere Rollen | niedrigere Rollen | alle | ja (Maßnahme) |
| Anheften, Kommentare schließen | – | – | – | ja | ja | ja | – |
| Einschränken (1–30 Tage, Begründung) | – | – | – | niedrigere Rollen | niedrigere Rollen | alle | – |
| Meldungen der Community entscheiden | – | – | – | ja, nie über eigene Inhalte | ja | ja | zweite Stufe |
| Regeln für Beiträge, Profil-/Titelbild | – | – | – | – | ja | ja | – |
| Teilen in eine eigene andere Community | nur aus öffentlichen Communities | ja | ja | ja | ja | ja | – |

\* Regeln je Community: wer schreibt (alle Mitglieder / Redaktion und höher / nur Administration), Kommentare (an/aus), Vorab-Prüfung (keine / neue Mitglieder in den ersten 7 Tagen / alle Beiträge von Mitgliedern).

**Schutzmaßnahmen:**
- Antworten nur eine Ebene tief (Trigger), Kommentar und Beitrag immer in derselben Community (Trigger).
- Likes, Gemerktes und Aufrufe mit zusammengesetztem Primärschlüssel: keine Doppelzählung, auch bei gleichzeitigen Anfragen. Zähler werden bei jedem Abruf aus den Tabellen berechnet.
- Rate-Limits je Konto (im Arbeitsspeicher): 10 Beiträge/h, 40 Kommentare/h, 200 Likes/h, 30 Uploads/h, 10 Teilungen/h. Derselbe Text innerhalb von 24 Stunden wird abgelehnt.
- Links nur https, nur im eigenen Feld; Veranstaltungen nur, wenn öffentlich oder von derselben Community; private Einladungsveranstaltungen nie. Angebote nur durch die Organisation selbst und nur in Communities, die sie betreibt oder mit denen sie verbunden ist.
- Bilder: PNG/JPEG, Inhalt geprüft, Metadaten entfernt, höchstens 4 je Beitrag; nur eigene, noch unbenutzte Uploads lassen sich anhängen. Bilder privater Communities werden nur an Mitglieder ausgeliefert.
- Meldende Personen bleiben der Community-Moderation unbekannt. Wer selbst betroffen ist, kann nur an das Team übergeben.
- Antworten der API enthalten keine Konto-IDs anderer Personen, nur Anzeigename und Rolle.
- **Aufbewahrung:** Selbst gelöschte Inhalte werden sofort geleert. Von der Moderation entfernte Inhalte bleiben 90 Tage (für Einspruch und Nachweis), dann wird der Inhalt gelöscht; der Eintrag im Verlauf bleibt. Nicht verwendete Uploads werden nach 24 Stunden gelöscht. **Die 90 Tage sind ein Vorschlag und rechtlich nicht geprüft.**
- Ereignisse für ein späteres Belohnungssystem (`engagement_events`) werden gesammelt, eigene Likes zählen nie. Es werden keine Credits vergeben.

## 3. Sicherheitskonzept (Kurzfassung je Bereich)

| Bereich | Maßnahme | Stand |
|---|---|---|
| Minderjährige | Keine Konten unter 18 (Bestätigung bei Registrierung). Später: keine Einzelchats Erwachsener ↔ Minderjähriger; Jugend-Communities nur mit verantwortlicher Organisation; Minderjährige nicht als zahlende Veranstalter. **[R]** Jugendschutz, DSGVO Art. 8, JuSchG/JMStV, Einwilligung der Eltern | gesperrt |
| Private Events | Nur Gäste mit Einladungslink sehen sie; Adresse nur für Gäste und Gastgeber (auch nicht für das Team); nie in Suche; Teilnehmerliste nur für Gastgeber; Gäste entfernbar | **umgesetzt** (§5) |
| Communities | Sichtbarkeit öffentlich/privat/versteckt; versteckte liefern 404; Mitgliederliste nur für Mitglieder, nur Anzeigename und Rolle | **umgesetzt** |
| Chats | Nur innerhalb von Community/Event mit Mitgliedschaft bzw. bestätigter Anmeldung; keine DMs; Melden, Blockieren, Rate-Limits, Moderation, Löschfristen **[R]** (§6c) | **umgesetzt** (Migration 009) |
| Profile | Standard: nur Anzeigename sichtbar, Benutzername optional; keine Kontaktdaten öffentlich, nie Telefonnummern | Grundlage umgesetzt |
| Standort | Nur Stadtteil/Ort, keine Live-Position; Entfernung aus Stadtteil geschätzt | besteht |
| Einladungslinks | 32 Byte Zufall, nur SHA-256 gespeichert, Ablauf (Communities 14, Veranstaltungen 1–30, Standard 7 Tage), max. Nutzungen, widerrufbar; Link wird nur einmal angezeigt | **umgesetzt** |
| Veranstaltungsorte | Öffentliche Veranstaltungen nur mit Bestätigung „öffentlich zugänglicher Ort“ (Server-Pflicht); Ortsänderungen nach Freigabe im Verlauf, Angemeldete werden benachrichtigt | **umgesetzt** |
| Tickets/Zahlungen | Kein Kartendatum bei CIRUNO; Zahlungsdienstleister; Idempotenz; signierte Ticketcodes; Einmal-Scan in Transaktion; 2FA für Auszahlungen **[R]** Steuer, Kommissionsgeschäft, Widerrufsrecht bei Freizeitveranstaltungen | Phase 6 |
| Moderation | Meldungen zu Community, Ankündigung, Veranstaltung und Gruppenangebot; Team-Dashboard; Maßnahmen mit Begründung; unveränderlicher Verlauf; Einspruch mit Vier-Augen-Prinzip (§6) **[R]** DSA Art. 16, 17, 20 | **umgesetzt** |
| Spam/Missbrauch | Rate-Limits: Codes (besteht), Community-Gründung (5/Tag), Beitritt/Anfragen (30/Std), Meldungen (20/Tag) | **umgesetzt** (im Speicher) |
| Kontoübernahme | Code-Login, kurze Code-Gültigkeit, Sitzungen widerrufbar; 2FA für Admins Phase 7 | teilweise |
| Datenschutz-Voreinstellungen | Neue Communities: „privat“ + „auf Anfrage“ als Vorschlag; Profile minimal | **umgesetzt** |
| Zweite Linie in der Datenbank | Row-Level Security: Tickets (Phase 12), Gemeinden, Organisationen, Communities, Beiträge, Chats, Veranstaltungen, Buchungen, Angebote, Benachrichtigungen (Phase 14, Migration 012). Rollen bleiben kontextbezogen auch in der Datenbank: Organisationsrolle ≠ Community-Rolle ≠ Einlassrecht. Selbst-Erhöhung per Datenbank ausgeschlossen. Details `04_DATENBANK.md` 9b | **umgesetzt**, Negativ- und Sabotagetests |
| Persönlicher Datenexport | `GET /api/me/export` – nur eigene Daten, ohne Kennungen anderer, ohne Prüfwerte; 5/Std. **[R]** Umfang Art. 15 (`05_…` 7.2) | **umgesetzt** (Phase 14) |

## 4. Offene Entscheidungen mit großer Wirkung

| # | Frage | Optionen | Empfehlung |
|---|---|---|---|
| P-01 | Ab wann und wie Minderjährige? | (a) nie, (b) nur über Schule/Verein als verantwortliche Organisation, (c) frei ab 16 | (b), erst nach Rechtsgutachten und DSFA |
| P-02 | Direktnachrichten zwischen Erwachsenen? | (a) nie, (b) nur nach beidseitiger Zustimmung („Doppeltes Ja“), (c) frei | (b), nicht vor Phase 4+ und Moderationskapazität |
| P-03 | Wer darf Communities gründen? | (a) jedes Konto, (b) nur verifizierte Konten, (c) nur Organisationen | (a) mit Rate-Limit; öffentliche Communities später an Telefonverifizierung koppeln |
| P-04 | Gebührenmodell Tickets | Veranstalter trägt / Käufer trägt ausgewiesen / je Mandant | Konfigurierbar je Organisation; Start: Käufer trägt, kostenlos bleibt gebührenfrei |
| P-05 | PostgreSQL-Hosting (Anbieter, EU-Standort, Vertrag) | – | Technik ist in Phase 10 umgestellt; offen ist nur noch, **wo** die Datenbank betrieben wird |
| P-06 | Dürfen Gemeinden Communities in ihrem Gebiet moderieren? | nein / nur öffentliche / ja | nur öffentliche, mit Begründung und Verlauf |
| P-07 | Wie beantragen Unternehmen/Einzelhandel eigene Communities? | Formular in der App / nur auf Anfrage beim Team | Formular mit Begründung; heute nur über das Team |
| P-08 | Einspruch gegen entfernte Angebote | wie bei Communities / kein Einspruch | wie bei Communities, mit Verlauf |

## 5. Veranstaltungen: Arten, Sichtbarkeit, Freigabe (umgesetzt)

Alle Regeln prüft `server/modules/events.js`. Die Oberfläche zeigt nur, was der Server erlaubt.

| Art | Wer legt an | Sichtbarkeit | Prüfung durch Team | Kostenpflichtig möglich |
|---|---|---|---|---|
| Öffentliche Veranstaltung | verifizierte oder unverifizierte Organisation (Verein, Initiative, Institution, Kommune, Unternehmen, Schule) | öffentlich | ja; Veröffentlichen erst nach Freigabe **und** Verifizierung | vorbereitet, nicht aktiv |
| Vereins-, Schul-, Kommunale Veranstaltung | nur Konto einer Organisation dieser Art | öffentlich | ja | vorbereitet, nicht aktiv |
| Community-Veranstaltung | Eigentümer/Admin einer aktiven Community | „nur Mitglieder“ oder öffentlich | nur wenn öffentlich | nein |
| Private Einladung | jede Person (Konto) | nur Gäste mit Link | nein | nein (DB-Regel) |

**Status:** Entwurf → (Eingereicht → In Prüfung → Überarbeitung erforderlich / Freigegeben / Abgelehnt) → Veröffentlicht → Abgesagt / Abgeschlossen (automatisch nach dem Ende); Ausgesetzt durch das Team. Ohne Prüfpflicht: Entwurf → Veröffentlicht. Ungültige Übergänge → 409. Wer was darf: Organizer (submit, withdraw, publish, cancel), Team (start_review, request_changes, approve, reject, suspend, reinstate). Das Team legt selbst keine Veranstaltungen an.

**Nach der Freigabe** sind Titel, Art, Kategorie, Sichtbarkeit und Preise fest (sonst würde die Prüfung umgangen). Änderbar bleiben Beschreibung, Datum, Uhrzeit, Ort, Plätze (nicht unter die belegten) und Barrierefreiheit. Jede Änderung steht mit Vorher/Nachher im Verlauf; bei Datum, Zeit oder Ort bekommen alle Angemeldeten eine Benachrichtigung. Eine Absage braucht eine Begründung, hebt alle Anmeldungen auf und benachrichtigt die Betroffenen.

**Datenfreigabe:** Teilnehmerlisten nur für die veranstaltende Seite (nicht Team, nicht Gäste), nur Anzeigenamen. Das Team sieht private Einladungen nur, wenn sie gemeldet wurden, und auch dann ohne Adresse. Öffentliche Antworten enthalten keine internen IDs, Kontaktdaten oder Teilnehmernamen.

**Offen:** Warteliste; Bilder hochladen (heute Auswahl aus Beispielbildern); mehrere Verwalter je Organisation; Serien-/Wiederholungstermine für neue Veranstaltungen; Ticketverkauf (Phase 6).

## 6. Moderation (umgesetzt)

- Meldung: Status Offen → In Bearbeitung → Erledigt/Verworfen, wieder öffenbar. Dringende Gründe (Gefahr, Belästigung, Betrug) stehen oben.
- Verlauf je Meldung (`report_events`) per Datenbank-Trigger unveränderlich: gemeldet, übernommen, Notiz, Maßnahme, erledigt, verworfen, wieder geöffnet.
- Maßnahmen aus der Meldung: Community aussetzen, Ankündigung entfernen, Veranstaltung aussetzen. Jede braucht eine Begründung (≥ 10 Zeichen), die die betroffene Seite sieht.
- Einspruch: Eigentümer/Admin (Community) bzw. veranstaltende Seite (Veranstaltung) gegen Aussetzung oder Ablehnung. **Vier-Augen-Prinzip serverseitig:** Wer die Maßnahme getroffen hat, kann nicht entscheiden (403). Stattgeben hebt die Maßnahme auf (abgelehnte Veranstaltung → Überarbeitung).
- Meldende Person sieht das Team nur mit Anzeigenamen, nie mit Kontaktdaten. Gemeldete Seiten erfahren nicht, wer gemeldet hat.
- **[R]** DSA: Begründungspflicht (Art. 17) erfüllt im Kern; internes Beschwerdemanagement (Art. 20) und Fristen müssen rechtlich bestätigt werden. Benachrichtigung der meldenden Person über das Ergebnis fehlt noch.

## 6a. Gemeinden (umgesetzt in Phase 5)

| Aktion | Redaktion | Verwaltung | Inhaber/in | Organisation | Einwohner/in | CIRUNO-Team |
|---|---|---|---|---|---|---|
| Übersicht und Kennzahlen (nur Zahlen) | ✓ | ✓ | ✓ | – | – | nur Zahlen in der Liste |
| Mitteilung schreiben, Entwurf bearbeiten | ✓ | ✓ | ✓ | – | – | – |
| Mitteilung veröffentlichen / ändern / archivieren | – | ✓ | ✓ | – | – | – |
| Veranstaltung vorbereiten (Entwurf) | ✓ | ✓ | ✓ | – | – | – |
| Veranstaltung einreichen, veröffentlichen, ändern, absagen, Teilnehmende sehen | – | ✓ | ✓ | – | – | prüft öffentliche |
| Organisationen einladen, Anfragen annehmen/ablehnen, Verknüpfung beenden | – | ✓ | ✓ | eigene Seite: anfragen, annehmen, zurückziehen, beenden | – | – |
| Profil, Bilder, Veröffentlichung | – | – | ✓ | – | – | – |
| Mitarbeitende einladen, Rollen, entfernen | – | – | ✓ | – | – | Inhaber-Link |
| Verlauf lesen | – | ✓ | ✓ | – | – | – |
| Folgen, öffentliche Inhalte | ✓ | ✓ | ✓ | ✓ | ✓ | – |
| Gemeinde anlegen, pausieren | – | – | – | – | – | ✓ |

Regeln: Rollen gelten nur in der jeweiligen Gemeinde; jede Verwaltungsanfrage prüft die Rolle für die Gemeinde aus dem Pfad, Datensätze werden zusätzlich über `tenant_id` eingeschränkt (fremde ID → 404). Ohne Rolle antwortet die Verwaltung mit 404, damit nicht erkennbar ist, ob es einen Entwurf gibt. Eine Verknüpfung gibt keiner Seite Rechte an der anderen. Folgende sind für die Gemeinde anonym (nur Anzahl). Mitarbeitende sehen voneinander nur Anzeigenamen. Pausierte Gemeinden: keine öffentliche Seite, keine Verwaltung.

## 6b. Organisationen (umgesetzt in Phase 6)

| Aktion | Mitarbeit | Redaktion | Verwaltung | Inhaber/in | Gemeinde / Community | CIRUNO-Team |
|---|---|---|---|---|---|---|
| Übersicht | ✓ | ✓ | ✓ | ✓ | – | – |
| Profiltexte vorschlagen | nur mit Freigabe „Profil“ | ✓ | – (ändert direkt) | – (ändert direkt) | – | – |
| Profil ändern, Bilder, veröffentlichen, Vorschläge übernehmen | – | – | ✓ | ✓ | – | Prüfung zurücknehmen (macht unsichtbar) |
| Veranstaltungen als Entwurf | nur mit Freigabe „Veranstaltungen“ | ✓ | ✓ | ✓ | – | – |
| Veranstaltungen einreichen, veröffentlichen, ändern, absagen, Teilnehmende | – | – | ✓ | ✓ | – | prüft öffentliche |
| Gemeinden / Communities anfragen, Einladungen annehmen, beenden | – | – | ✓ (erst nach Prüfung) | ✓ | entscheidet über Anfragen | – |
| Mitarbeitende einladen | – | – | nur Redaktion/Mitarbeit, wenn freigegeben | ✓ | – | – |
| Rollen ändern, entfernen, Anfragen zur Mitarbeit, übertragen, deaktivieren | – | – | – | ✓ | – | Übernahme ohne Verantwortliche |
| Verlauf | – | – | ✓ | ✓ | – | – |
| Antrag auf neues Profil annehmen/ablehnen | – | – | – | – | – | ✓ (mit Prüfnotiz) |

Regeln: Rolle wird je Anfrage aus `org_members` für die Organisation im Pfad geprüft; ohne Rolle 404, zu niedrige Rolle 403. Eine Verknüpfung mit Gemeinde oder Community gibt keiner Seite Rechte an der anderen. Neue Profile bleiben unveröffentlicht, bis das Team geprüft hat und die Organisation selbst veröffentlicht. Die Prüfung ist eine Handprüfung durch das Team; eine automatische Register- oder Unternehmensprüfung gibt es nicht, und die Oberfläche sagt das. Es gibt immer mindestens eine Inhaberin oder einen Inhaber. Deaktivieren nur ohne kommende Veranstaltungen. Mitarbeitende sehen voneinander nur Anzeigenamen. Offen: rechtliche Verantwortung für Inhalte von Organisationen (Impressumspflicht von Unternehmen), Umgang mit Organisationen, deren Inhaber/innen ihr Konto löschen.

**Ergänzt am 16.12. (Migration 007):**

| Aktion | Mitarbeit | Redaktion | Verwaltung | Inhaber/in | CIRUNO-Team |
|---|---|---|---|---|---|
| Angebote als Entwurf anlegen und Entwürfe ändern | nur mit Freigabe „Angebote“ | ✓ | ✓ | ✓ | – |
| Angebote veröffentlichen, ändern, beenden | – | – | ✓ (nur bei veröffentlichtem Profil) | ✓ | entfernt nach Meldung |
| Community für die Organisation gründen | – | – | ✓ (Profil geprüft und veröffentlicht, **vom Team freigegeben**) | ✓ | gibt frei oder entzieht, mit Begründung; seit Phase 23 gilt das für **alle** Arten (keine automatische Freigabe für Vereine); Personen gründen im Pilot nicht (Migration 023) |
| Einnahmen ansehen | – | – | ✓ | ✓ | – |
| Gebührenregeln festlegen und beenden | – | – | – | – | ✓ (mit Begründung, versioniert) |

Wer eine Community für die Organisation gründet, wird selbst Eigentümer/in der Community. Die übrigen Verantwortlichen der Organisation erhalten dadurch **keine** Rechte in der Community. Angebote erscheinen öffentlich nur von geprüften, veröffentlichten, aktiven Organisationen und nur in ihrem Gültigkeitszeitraum. Links, Kontonummern und Zahlungsaufforderungen in Angeboten werden für das Team markiert.


## 6c. Chats und Ankündigungskanäle (umgesetzt, Migration 009)

**Drei Arten, immer an einen Kontext gebunden** (Datenbank erzwingt das per `CHECK` und Trigger; ein Kanal kann nie in einen anderen Kontext verschoben werden):

| Art | Wer liest | Wer schreibt | Wer moderiert | Wer schaltet ein/aus |
|---|---|---|---|---|
| Community-Chat | Mitglieder (auch bei privaten Communities nur Mitglieder) | Mitglieder, außer eingeschränkt/ausgeschlossen; Links erst 24 h nach Beitritt | Moderation, Administration, Eigentümer/in – nur Personen mit niedrigerem Rang | Administration, Eigentümer/in |
| Ankündigungskanal | Mitglieder | Administration und Eigentümer/in; auf Wunsch auch Moderation. Keine Antworten | wie oben | Administration, Eigentümer/in |
| Veranstaltungs-Chat | Personen mit aktiver Anmeldung und die Verwaltung der Veranstaltung. Nach einer Absage lesen die betroffenen Angemeldeten weiter, schreiben aber nicht | wie Lesen; 7 Tage nach dem Termin nur noch lesen | Verwaltung der Veranstaltung (volle Rechte) | Verwaltung der Veranstaltung |

- **Rechte gelten nur im Kontext.** Rollen in Organisationen oder Gemeinden geben keine Chat-Rechte. Das CIRUNO-Team liest Chats nicht mit; es sieht eine Nachricht (und deren Bilder) nur, wenn sie gemeldet wurde.
- **Keine Direktnachrichten** (P-02 offen). Die Oberfläche sagt das ausdrücklich; die API liefert `directMessages: false`.
- **Kein Zugang = 404**, auch für Kanäle, die es gibt (keine Rückschlüsse auf private Communities oder Einladungs-Veranstaltungen). Nachrichteninhalte gibt es nur über angemeldete, rechtegeprüfte Endpunkte.
- **Echtzeit ohne Inhalte:** Der Datenstrom (SSE) meldet nur „Kanal X hat Nachricht Nr. N“. Bei jedem Signal wird für jede verbundene Person neu geprüft, ob sie den Kanal sehen darf; der Inhalt kommt danach über die normale API. Nach Abmelden oder Ablauf der Sitzung endet der Strom.
- **Blockieren** gilt für die Person in allen Chats: Nachrichten werden ausgeblendet, es gibt keine Benachrichtigungen von ihr. Die blockierte Person erfährt nichts. Blockieren geht nur über eine sichtbare Nachricht (keine Kontosuche); Kennungen in der API sind gehasht.
- **Melden:** Community-Chats zuerst an die Moderation der Community (Übergabe an das Team möglich), Veranstaltungs-Chats direkt an das Team. Eine gemeldete Nachricht kann nicht mehr bearbeitet werden; löscht die Person sie, bleibt der Inhalt für die Prüfung 90 Tage erhalten.
- **Spam- und Missbrauchsschutz:** 12 Nachrichten pro Minute und Kanal, 300 pro Stunde; gleicher Text innerhalb von 2 Minuten wird abgewiesen; höchstens 3 Links; Zahlungsaufforderungen und IBANs werden abgewiesen; höchstens 4 Bilder (PNG/JPEG, ≤ 2 MB, Inhalt geprüft, Metadaten entfernt). Senden ist idempotent (Kennung je Nachricht), Wiederholen nach Verbindungsabbruch erzeugt keine Doppel.
- **Lesestatus datenschutzfreundlich:** Gespeichert wird nur, bis wohin man selbst gelesen hat (für „ungelesen“). Andere sehen keine Lesebestätigungen.
- **Benachrichtigungen ohne Flut:** höchstens eine ungelesene Chat-Benachrichtigung je Kanal und Person; Einstellungen je Chat „jede Nachricht“, „nur Antworten und wichtige Ankündigungen“, „nie“, dazu Stummschalten für 1, 7 oder 30 Tage. Wichtige Ankündigungen benachrichtigen immer (außer stummgeschaltet).
- **Löschfristen [R]:** Selbst gelöschte Nachrichten verlieren ihren Inhalt sofort (außer bei offener Meldung). Von der Moderation entfernte Nachrichten werden nach 90 Tagen geleert. Nicht verwendete Bild-Uploads nach 24 Stunden. Rechtlich zu prüfen: Frist, DSA-Begründungspflicht (Art. 17), Auskunft.
- **Moderationsverlauf** je Kanal (`chat_log`) ist unveränderlich (Trigger verhindern Ändern und Löschen).

**Minderjährige:** Konten unter 18 bleiben gesperrt. Vor einer Öffnung nötig: keine Teilnahme Minderjähriger an Chats mit fremden Erwachsenen ohne verantwortliche Organisation, Moderation mit Reaktionszeiten, Prüfung durch Jugendschutz und Datenschutz **[R]**.

## 6d. Tickets und Einlass (umgesetzt in Phase 11, nur kostenlos)

| Rolle je Veranstaltung | Darf |
|---|---|
| Veranstalter (Gruppe/Organisation/Gemeinde mit Verwaltungsrecht für die Veranstaltung) | Ticketarten anlegen, ändern, pausieren, archivieren; Kennzahlen und Teilnehmerliste; Tickets mit Begründung stornieren; Einlasskräfte und Ticket-Verwaltung einladen und entfernen; Einlass |
| Ticket-Verwaltung (`event_staff.role = 'admin'`) | wie Veranstalter, aber keine Personen einladen |
| Einlasskraft (`event_staff.role = 'checkin'`) | nur Einlass: Code prüfen, Einlass bestätigen; sieht pro Scan Ticketart, Nummer und Anzeigenamen zum Abgleich, **keine Liste** |
| Teilnehmende | eigene Tickets ansehen, drucken, stornieren (bis Beginn, nicht nach Einlass) |

- Rollen aus Communities oder Organisationen geben **keine** Einlass- oder Ticketrechte; es zählt nur `event_staff` bzw. das Verwaltungsrecht an der Veranstaltung.
- Einlasskräfte kommen nur über einen Einladungslink (zufällig, nur als Hash gespeichert, 1–14 Tage gültig (Standard 3), einmalig, widerrufbar). Niemand kann sich selbst Rechte geben (Datenbank-CHECK `granted_by <> user_id`).
- Fremde Tickets, fremde Veranstaltungen und Teilnehmerlisten antworten mit 404; Einlassprüfung und Einlass sind pro Konto begrenzt (600 Prüfungen je 10 Minuten), Bestellungen auf 30 je Stunde; ein Code einer anderen Veranstaltung ergibt „falsche Veranstaltung“, ohne Angaben zum Ticket.
- Konten Minderjähriger bleiben gesperrt; kostenpflichtige Tickets bleiben gesperrt (P-04).

**Phase 12 – zusätzlich in der Datenbank abgesichert:** Row-Level Security auf allen Tickettabellen (Migration 008/010).
Ticketzeilen sieht eine Anfrage nur als Inhaber/in, für Veranstaltungen nach bestandener Rollenprüfung (`need()`)
oder als eng begrenzte Systemarbeit. Ein vergessener Rechtecheck im Code liefert dadurch „nicht gefunden“ statt
fremder Daten (mit absichtlich eingebauten Fehlern geprüft). Einlasskräfte sehen nur ihre **eigenen** letzten Scans.
Weitergabe von Tickets nur, wenn die Veranstaltung sie erlaubt; der neue Inhaber bekommt einen neuen Code, der alte
wird ungültig; die frühere Inhaberin sieht das Ticket nicht mehr. Kontolöschung storniert gültige Tickets.
Einzelheiten: `05_BETRIEB_DATENSCHUTZ_TICKETS.md`.

### Konflikt K-01: Mitteilungen der Gemeinden und die Community-Regel

Die neue Vorgabe lautet: Keine Veröffentlichung außerhalb einer Community. Die Mitteilungen der Gemeinden aus Phase 5 (`tenant_posts`) hängen aber an der Gemeinde, nicht an einer Community. **Nicht geändert, Entscheidung nötig:**
- (a) Die offizielle Gemeindeseite gilt als eigener, geprüfter Kanal; Ausnahme ausdrücklich festhalten.
- (b) Jede Gemeinde bekommt eine offizielle Community, und die Mitteilungen werden dorthin verschoben (Migration, Folgen-Funktion wird zu Mitgliedschaft oder bleibt parallel).
Empfehlung: (b) mittelfristig, weil Moderation, Melden und Sichtbarkeit dann einheitlich sind; bis dahin (a).

**Stand nach Migration 008:** Gemeinden können eine offizielle Community anlegen (öffentlich, offener Beitritt, Beiträge zunächst nur durch die Administration). Die bisherigen Mitteilungen (`tenant_posts`) und das Folgen bleiben **unverändert** bestehen; nichts wurde verschoben. Ob die Mitteilungen in die offizielle Community umziehen (b) oder als Ausnahme bleiben (a), ist weiterhin deine Entscheidung.

**Stand nach Migration 009 (Brücke, keine Parallelstruktur mehr im Kanal):** Veröffentlicht eine Gemeinde eine Mitteilung und hat sie eine offizielle Community, erscheint die Mitteilung automatisch als Eintrag im Ankündigungskanal dieser Community (als Verweis, kein doppelter Text). Wer der Gemeinde folgt und schon benachrichtigt wurde, bekommt keine zweite Benachrichtigung. Die Tabelle `tenant_posts` und das Folgen bleiben bestehen; der endgültige Umzug (b) ist weiter deine Entscheidung.

## 7. Altersgerechtes Berechtigungsmodell (Entwurf, **nicht freigeschaltet**)

Heute gilt: Konten nur ab 18 (Bestätigung bei der Registrierung, technisch `age_band = 'adult'`, Schalter `allowMinors = false`). Keine Altersverifikation – die Angabe beruht auf Selbstauskunft. Das ist für Erwachsene vertretbar, für Minderjährige nicht.

| Stufe | Wie entsteht das Konto | Was darf es | Was nie |
|---|---|---|---|
| Erwachsen (18+) | Selbstregistrierung | alles Freigeschaltete | – |
| 16–17 | nur über eine verantwortliche Organisation (Schule, Verein, Jugendarbeit), die die Person einlädt und dafür haftet; Einwilligung der Eltern dokumentiert **[R]** | Communities und Veranstaltungen dieser Organisation; öffentliche kostenlose Veranstaltungen ansehen und sich anmelden | Private Einladungen von Erwachsenen annehmen, Direktnachrichten mit Erwachsenen, kostenpflichtige oder kommerzielle Veranstaltungen anbieten, öffentlich auffindbares Profil |
| 13–15 | wie 16–17, Einwilligung der Eltern zwingend (DSGVO Art. 8, in DE 16 Jahre) **[R]** | nur Inhalte der verantwortlichen Organisation | alles andere |
| unter 13 | nicht vorgesehen | – | – |

**Grundregeln, die vor jeder Freischaltung technisch umgesetzt sein müssen:**
1. Altersstufe wird von der Organisation bestätigt, nicht selbst gewählt; Änderung nur durch die Organisation oder das Team, mit Verlauf.
2. Server-Regel „kein Kontaktweg Erwachsener → Minderjähriger außerhalb der verantwortlichen Organisation“: keine Direktnachrichten, keine Einladungslinks fremder Erwachsener, keine Sichtbarkeit in Mitgliederlisten außerhalb der Organisation.
3. Veranstaltungen mit minderjährigen Organisatoren laufen immer im Namen der Organisation mit einer erwachsenen verantwortlichen Person (Pflichtfeld, im Verlauf), nie als private Einladung an Fremde, nie kostenpflichtig.
4. Meldungen mit Bezug auf Minderjährige haben höchste Dringlichkeit; eigene Eskalationskette **[P]**.
5. Datenschutz-Folgenabschätzung (DSFA) und Jugendschutzkonzept vor dem Start **[R]**.

**Offene Rechtsfragen [R]:** Einwilligungsalter und Nachweis der Elterneinwilligung (DSGVO Art. 8, § 1626 BGB); Anforderungen aus JuSchG/JMStV an Plattformen mit Nutzern unter 18 (Vorsorgemaßnahmen, § 24a JuSchG); Rolle der Schule als Verantwortliche oder Auftragsverarbeiterin; Aufsichtspflicht bei Veranstaltungen; Altersverifikation ohne unverhältnismäßige Datenerhebung; DSA Art. 28 (Schutz Minderjähriger). **Bis zur Klärung bleiben Minderjährigenkonten und kommerzielle Veranstaltungen von Minderjährigen deaktiviert.**
