# Testplan: echte iPhones (Safari) – Phase 15, erweitert in Phase 17

> **Stand 24.12.2026 (Phase 17):** weiterhin **kein einziger Punkt auf einem echten iPhone geprüft.** Ergänzt wurden die Abläufe Einladung, Abmeldung, Kommentare, Benachrichtigungen und Kontolöschung, die Prüfpunkte Tastatur, Dialoge, Scrollen und Bildschirmgrößen, die neuen Sicherheits-Kopfzeilen (CSP, Kamera-Erlaubnis) sowie ein Protokollbogen zum Ausdrucken (Abschnitt 5).

**Ehrlicher Stand:**
- Kein CIRUNO-Ablauf ist bisher auf einem echten iPhone oder in echtem Safari (WebKit) geprüft worden.
- Die Testumgebung hat nur Chromium. Die automatischen Browser-Tests laufen in Chromium, mit einem Smartphone-Fenster von 390×844 und mit Desktop.
- **Chromium mit Handy-Fenstergröße ist kein Safari-Test.** iOS-Safari unterscheidet sich gerade in den Punkten, auf die es hier ankommt: Kamera, Zwischenablage, Downloads, Teilen, Zoom bei Eingabefeldern, Zurück-Wischen und das Verhalten im Hintergrund.

## 1. Rahmen

| | |
|---|---|
| Geräte | mindestens 2 iPhones: ein aktuelles (iOS 18 oder neuer) und ein älteres kleines Gerät (z. B. iPhone SE, iOS 16/17). Optional ein iPad. |
| Browser | Safari (Hauptweg); zusätzlich einmal „Zum Home-Bildschirm“, also im Vollbild ohne Adressleiste |
| Umgebung | Pilot-Umgebung mit **HTTPS** (Kamera und Zwischenablage gibt es nur auf sicheren Seiten), echter Domain und echtem E-Mail-Versand im Testkonto |
| Konten | 3 Testpersonen (Teilnehmende), 1 Veranstalter/in, 1 Einlasskraft, 1 Team-Konto. Team-Konto per `scripts/team-account.js`; alle anderen werden **im Test selbst** über Team → Pilot-Zugänge eingeladen (Punkt A6) |
| Daten | eine Testgemeinde, eine Testorganisation, eine öffentliche Community, eine **Testveranstaltung mit kostenlosen Tickets** und eine private Einladungsveranstaltung |
| Protokoll | je Prüfpunkt: Gerät, iOS-Version, Ergebnis (✔ / ✖ / Einschränkung), Bildschirmfoto bei Fehlern, Uhrzeit (zum Abgleich mit dem Serverprotokoll) |
| Dauer | etwa 2–3 Stunden für alle Punkte auf zwei Geräten |

## 2. Prüfpunkte

„Automatisch (Chromium)“ sagt, was die Browser-Tests schon abdecken. Auf dem iPhone muss trotzdem jeder Punkt einzeln geprüft werden.

### A. Anmeldung und Registrierung
| # | Schritt | Erwartung | Automatisch (Chromium) |
|---|---|---|---|
| A1 | E-Mail eingeben, Code anfordern | Code kommt per E-Mail an und landet nicht im Spam; Absender „CIRUNO“ | nur mit Ersatzdienst (`phase15-mail.test.js`) |
| A2 | Code aus der Mail eintippen bzw. über den iOS-Vorschlag „Aus Mail“ einsetzen | iOS bietet den Code über der Tastatur an; das Feld nimmt ihn an | ✖ (nur echtes iOS) |
| A3 | Eingabefeld antippen | Safari zoomt **nicht** in das Feld (Schriftgröße ≥ 16 px) | ✖ |
| A4 | Adresse ohne Pilot-Freigabe | verständliche Meldung „begleiteter Pilot“, kein Konto entsteht | API-Test |
| A5 | 10 Minuten warten, dann Code eingeben | „abgelaufen“, neuer Code möglich | API-Test |
| A6 | Team lädt die Testperson ein; Einladungs-Mail auf dem iPhone öffnen, Link antippen, registrieren | Mail kommt an, Link öffnet CIRUNO in Safari, Registrierung mit genau dieser Adresse klappt; Einladung steht danach im Team-Bereich auf „Verwendet“ | Chromium (`e2e-phase16`), Mail nur Ersatzdienst |
| A7 | Gleiche Adresse mit Großbuchstaben/Leerzeichen eintippen (iOS setzt gern einen Großbuchstaben an den Anfang) | wird als dieselbe Adresse erkannt, kein zweites Konto | API-Test (`phase17-auth`) |
| A8 | Abmelden (Konto → Abmelden), dann Zurück-Wischen | Abmeldung bestätigt; Zurück zeigt keine geschützten Inhalte mehr | Chromium |
| A9 | Sechsmal falschen Code eingeben | nach 5 Versuchen gesperrt, verständliche Meldung; neuer Code möglich | API-Test (auch parallel) |

### B. Navigation und Darstellung
| # | Schritt | Erwartung | Automatisch |
|---|---|---|---|
| B1 | Untere Leiste auf allen Hauptseiten | über der Home-Leiste (Safe Area), nichts verdeckt | Chromium ohne Safe Area |
| B2 | Zurück-Wischen vom linken Rand | vorige Seite, kein leerer Bildschirm | ✖ |
| B3 | Hoch- und Querformat auf Ticket- und Einlassseite | kein Abschneiden, kein waagerechtes Scrollen | Chromium (Breiten) |
| B4 | Textgröße in iOS auf „sehr groß“ und Safari-Zoom 200 % | lesbar, Knöpfe erreichbar | Chromium 200 % (Phase 12) |
| B5 | VoiceOver: Ticket öffnen, Einlass-Ergebnis | Status wird vorgelesen, nicht nur als Farbe | Chromium-Prüfung der Beschriftungen |
| B6 | Tastatur: in Code-, Beitrags- und Chat-Feld tippen | Tastatur verdeckt weder Feld noch Absende-Knopf; „Fertig“ schließt sie; Seite springt nicht | ✖ |
| B7 | Dialoge: Ticket stornieren, Einladung widerrufen, Konto löschen | Dialog vollständig sichtbar (auch kleines Gerät), mit Tastatur offen bedienbar, „Abbrechen“ ändert nichts | Chromium |
| B8 | Scrollen: lange Community-Liste und Chatverlauf; am Seitenanfang nach unten ziehen | flüssig, kein Hängenbleiben; Chat springt beim Laden älterer Nachrichten nicht | ✖ |
| B9 | Bildschirmgrößen: kleines Gerät (SE, 375×667) und großes (Pro Max, 430×932) | kein waagerechtes Scrollen, Knöpfe ≥ 44 pt | Chromium 390 px und 1366 px |
| B10 | Safari-Entwicklermenü bzw. Mac-Safari „Webinformationen“: Konsole auf Ticket-, Einlass- und Upload-Seite | **keine** Meldung „Content Security Policy“ (seit Phase 17 aktiv) | Chromium-Konsole (alle Suiten) |

### C. Communities, Feed, Bilder, Chat
| # | Schritt | Erwartung | Automatisch |
|---|---|---|---|
| C1 | Community beitreten, Beitrag mit Foto aus der Mediathek | Upload klappt, Foto richtig gedreht, keine Standortdaten | Chromium (Datei) |
| C2 | Foto direkt mit der Kamera aufnehmen (HEIC) | Ergebnis: angenommen **oder** verständliche Meldung „Format nicht unterstützt“ | ✖ – **offen**: Der Server nimmt nur JPEG/PNG an, iOS wandelt beim Upload meist in JPEG um; zu prüfen |
| C3 | Chat öffnen, Nachricht schreiben, App 2 min in den Hintergrund, zurück | neue Nachrichten erscheinen ohne Neuladen; nichts doppelt | Chromium (Verbindungsabbruch) |
| C4 | Nachricht melden, Person blockieren | Bestätigung erst nach Serverantwort | Chromium |
| C5 | Beitrag kommentieren, auf Kommentar antworten, Reaktion setzen und zurücknehmen | Zähler stimmt nach Neuladen; doppeltes Antippen ergibt keine doppelte Reaktion | API und Chromium |

### D. Veranstaltung, Teilen, Kalender, Route (Phase 15)
| # | Schritt | Erwartung | Automatisch |
|---|---|---|---|
| D1 | „Teilen“ → „Link kopieren“ | „Link kopiert.“; in Notizen einfügen ergibt den echten CIRUNO-Link | Chromium mit Zwischenablage |
| D2 | „Teilen …“ (Teilen-Menü von iOS) | iOS-Teilen-Menü öffnet sich; Abbrechen ergibt keine Fehlermeldung | ✖ (nur echtes iOS) |
| D3 | „In den Kalender“ | iOS zeigt „Zum Kalender hinzufügen“ mit richtigem Titel, Ort und **richtiger Uhrzeit** (MEZ/MESZ) | Datei geprüft (Parser), Import ✖ |
| D4 | Kalender bei ganztägiger Veranstaltung | erscheint als ganztägig, nicht um 0:00 | Datei geprüft |
| D5 | „Route“ → „Apple Karten“ | Karten-App öffnet mit der Adresse als Ziel | Link geprüft, Öffnen ✖ |
| D6 | Private Einladung als Außenstehende/r öffnen | keine Adresse, kein Route-Knopf | API- und Chromium-Test |

### E. Tickets und Einlass (wichtigster Teil)
| # | Schritt | Erwartung | Automatisch |
|---|---|---|---|
| E1 | Kostenloses Ticket bestellen | erscheint unter „Meine Tickets“; kein Zahlungsschritt | Chromium |
| E2 | Ticket mit QR-Code öffnen, Helligkeit niedrig | QR-Code bei 30 cm vom zweiten iPhone lesbar | ✖ |
| E3 | Einlassseite: Kamera starten | iOS fragt nach Kamera-Erlaubnis; Rückkamera ist voreingestellt | ✖ |
| E4 | Kamera-Erlaubnis **ablehnen** | verständliche Meldung und Weg über „Foto aufnehmen“ bzw. Code-Eingabe | Chromium (ohne Kamera) |
| E5 | Kamera wechseln (vorne/hinten) | Wechsel funktioniert oder Knopf fehlt | ✖ |
| E6 | Scannen: gültiges Ticket | grüne Meldung **mit Text** „Eingelassen“, Ton/Vibration falls vorhanden | Chromium (Foto-Upload) |
| E7 | Dasselbe Ticket noch einmal | „bereits eingelassen“ mit Uhrzeit, kein zweiter Einlass | API und Chromium |
| E8 | Zwei iPhones scannen dasselbe Ticket gleichzeitig | genau eines „Eingelassen“ | API (Parallelität) |
| E9 | WLAN und Mobilfunk aus, scannen | „keine Verbindung“, **kein** Einlass angezeigt; nach Wiederverbindung Ergebnis abrufbar | Chromium (Netzabbruch) |
| E10 | Einlassseite verlassen, Bildschirm sperren, zurück | Kamera startet wieder oder Knopf „Kamera starten“ | ✖ |
| E11 | Foto eines QR-Codes über „Foto aufnehmen“ | wird erkannt (jsQR-Ersatz, da Safari keinen BarcodeDetector hat) | Chromium (jsQR-Pfad) |

### F. Weitergabe und Datenexport
| # | Schritt | Erwartung | Automatisch |
|---|---|---|---|
| F1 | Ticket weitergeben, Link per iMessage an zweites iPhone | Annahme klappt; altes Ticket auf Gerät 1 ungültig, nach Neuladen sichtbar | API und Chromium |
| F2 | „Meine Daten herunterladen“ | Datei landet in „Dateien → Downloads“ und lässt sich öffnen (JSON) | Chromium (Download), iOS ✖ |
| F3 | Export ohne Netz | Fehlermeldung, keine Erfolgsmeldung | Chromium (`e2e-phase15`) |
| F4 | Konto löschen (Wegwerf-Testkonto!) | Bestätigungsdialog, danach abgemeldet; Anmeldung mit derselben Adresse legt ein **neues** Konto an (bzw. wird im Pilot ohne neue Einladung abgewiesen) | API und Chromium |

### G. Benachrichtigungen
| # | Schritt | Erwartung | Automatisch |
|---|---|---|---|
| G1 | Zweite Person kommentiert einen Beitrag der Testperson | Glocke/Postfach zeigt Hinweis nach Neuladen bzw. beim nächsten Öffnen | API und Chromium |
| G2 | Veranstalter/in sagt die Testveranstaltung ab | Ticketinhaber/in sieht die Absage im Postfach und auf dem Ticket | API und Chromium |
| G3 | Push-Mitteilung auf dem Sperrbildschirm | **nicht erwartet**: CIRUNO hat keine Push-Mitteilungen. Kein Fehler, aber im Protokoll als Erwartung der Testpersonen notieren | – |

## 3. Abbruchkriterien

Ein **✖** bei A1, A6, E3, E6, E7, E8 oder E9 blockiert den Pilot. Ohne verlässlichen Login oder sicheren Einlass findet keine Veranstaltung mit echten Gästen statt. Alle anderen Fehler werden gesammelt und vor dem Pilot bewertet.

## 4. Was nach dem Test zu tun ist

- Ergebnisse in diese Datei als Tabelle eintragen: Gerät, iOS-Version, Datum, Ergebnis je Punkt.
- Bei Fehlern: Uhrzeit notieren und das Serverprotokoll prüfen. Darin stehen keine Personendaten, aber Fehlerart und Dauer.
- Bestehende Prüfpunkte nicht als „bestanden“ markieren, nur weil sie in Chromium grün sind.

## 5. Protokollbogen (zum Ausdrucken, je Gerät ein Bogen)

Gerät: ____________  iOS: ______  Safari/Home-Bildschirm: ______  Datum: ________  Prüfer/in: ____________

| Punkt | ✔ / ✖ / Einschr. | Uhrzeit | Bemerkung / Foto-Nr. |
|---|---|---|---|
| A1–A9 | | | |
| B1–B10 | | | |
| C1–C5 | | | |
| D1–D6 | | | |
| E1–E11 | | | |
| F1–F4 | | | |
| G1–G3 | | | |

**Ablauf am Testtag (Vorschlag, ca. 3 Stunden):**
1. Vorher (Team, 15 min): Testveranstaltung mit kostenlosem Ticket anlegen; Einlasskraft einladen; Pilot-Einladungen für die Testpersonen vorbereiten, aber erst im Test verschicken (A6).
2. Block 1 (45 min): A, B auf beiden Geräten.
3. Block 2 (45 min): C, D, G.
4. Block 3 (60 min): E und F – zwei iPhones nebeneinander, eines zeigt das Ticket, eines scannt. E9 mit Flugmodus.
5. Danach (15 min): Fehler mit Uhrzeit gegen das Serverprotokoll abgleichen; Wegwerf-Konten löschen; Ergebnis in dieses Dokument übertragen.
