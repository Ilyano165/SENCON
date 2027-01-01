# E-Mail-Versand (Phase 15)

Stand: 22.12.2026. Es ist **kein** echter Anbieter angebunden und es wird keine E-Mail verschickt. Die Schnittstelle ist fertig und mit einem lokalen Ersatzdienst getestet. Bis zur Einrichtung echter Zugangsdaten arbeitet die Entwicklung mit der lokalen Ablage (`dev_outbox`). Im Produktivbetrieb ohne Anbieter meldet die Anmeldung ehrlich, dass der Versand nicht eingerichtet ist (Status 503).

## 1. Was verschickt CIRUNO heute per E-Mail?

| Anlass | Heute | Anmerkung |
|---|---|---|
| Anmeldecode (Login und Registrierung) | über `delivery.send` | einzige E-Mail, ohne die CIRUNO nicht nutzbar ist |
| Benachrichtigungen (Absage, Ticket, Einladung …) | nur im CIRUNO-Postfach | E-Mail-Kopie ist bewusst **nicht** gebaut: Sie braucht eine Einwilligungs- und Abmeldelogik (offen, siehe Abschnitt 6) |
| Einladungslinks (Gemeinde, Organisation, Community, Einlass) | Link wird **von der einladenden Person** weitergegeben | CIRUNO verschickt keine Einladungen an fremde Adressen, also auch keine Werbe-E-Mails an Unbeteiligte |

## 2. Aufbau

`server/delivery.js` enthält eine austauschbare Schnittstelle mit einer Methode:

```
send({ channel, to, subject, text, purpose }) → { ok: true, provider, messageId } | { ok: false, error }
```

| Anbieter (`CIRUNO_MAIL_PROVIDER`) | Verhalten |
|---|---|
| `dev` | Es wird nichts verschickt. Die Nachricht wird in `dev_outbox` abgelegt. Im Produktivbetrieb ist diese Einstellung verboten, der Start bricht dann ab. |
| `scaleway` | REST-Aufruf an `api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails` mit dem Kopf `X-Auth-Token` |
| `brevo` | REST-Aufruf an `api.brevo.com/v3/smtp/email` mit dem Kopf `api-key` |
| `none` | Kein Versand. Die Anmeldung antwortet mit 503 „noch nicht eingerichtet“. |

Ein weiterer Anbieter braucht nur einen neuen Eintrag in `PROVIDERS`. Dazu gehören die Pflichtangaben, der Aufbau der Anfrage und das Auslesen der Nachrichten-ID.

**Regeln:**
- **Ehrlicher Erfolg:** Die Anmeldung meldet „Code verschickt“ nur, wenn der Anbieter die Nachricht angenommen hat. Vorher wurde das Ergebnis ignoriert und immer Erfolg gemeldet; dieser Fehler ist behoben. „Zugestellt“ lässt sich erst mit Zustell-Webhooks feststellen, die noch nicht eingerichtet sind.
- **Wiederholung:** Ein zweiter Versuch folgt nur bei vorübergehenden Fehlern, also bei Netzfehlern, Zeitüberschreitung (10 s), HTTP 429 und 5xx. Dauerhafte Ablehnungen (4xx), etwa ein nicht bestätigter Absender, werden nicht wiederholt.
- **Geheimnisse:** Der API-Schlüssel kommt nur aus der Umgebung. Er steht nie in Logs, Fehlermeldungen oder dem Protokoll. Das ist getestet, auch für den Fall, dass ein Anbieter den Schlüssel in seiner Fehlerantwort zurückgibt.
- **Zustellprotokoll** (`mail_deliveries`, Migration 017):
  - gespeichert werden Zeitpunkt, Zweck, Anbieter, Status (`sent`, `failed`, `rejected`), Zahl der Versuche, Fehlerart und Nachrichten-ID des Anbieters;
  - **nicht** gespeichert werden der Inhalt (also auch kein Code) und die vollständige Adresse. Es gibt nur eine gekürzte Anzeige (`g***@example.org`) und einen HMAC-Prüfwert der Adresse. So kann der Support die Frage „Warum kam mein Code nicht an?“ zuordnen, ohne Adressen zu sammeln;
  - lesen dürfen nur das Team und Systemarbeit (RLS); niemand kann es über die App ändern oder löschen;
  - es wird in einer eigenen kurzen Transaktion geschrieben und bleibt deshalb auch bei abgebrochenen Anfragen erhalten.
- **SMS:** Es gibt noch keinen Anbieter. Außerhalb der Entwicklung antwortet die Anmeldung mit einer Telefonnummer deshalb vorab mit „Codes per SMS können wir noch nicht verschicken“, und es wird kein Code erzeugt.

**Einladungslinks einmalig und befristet:** Das ist für alle fünf Einladungsarten geprüft (Gemeinde, Organisation, Community, Veranstaltung, Einlass-Team). Neu in Phase 15: Bei Gemeinde- und Organisationseinladungen sitzt die Einmaligkeit zusätzlich direkt in der UPDATE-Anweisung (`used_at IS NULL AND expires_at > now`) und nicht mehr allein in der serialisierbaren Transaktion. Der Test schickt sechs gleichzeitige Annahmen; genau eine gelingt, die anderen bekommen eine saubere 404/410-Antwort. Abgelaufene Links werden mit „abgelaufen“ abgelehnt.

## 3. Anbietervergleich

Quellen: die Herstellerseiten und unabhängige Vergleiche (Stand Dezember 2026, siehe unten). **Preise und Vertragsbedingungen ändern sich.** Vor der Entscheidung bitte die aktuellen Preisseiten und den AVV des Anbieters selbst lesen; das hier ist keine Rechtsberatung.

| | **Scaleway TEM** | **Brevo** | **Mailjet** | **Amazon SES (Frankfurt)** |
|---|---|---|---|---|
| Sitz / Mutterkonzern | Frankreich (Iliad), keine US-Mutter | Frankreich | Frankreich (gehört zu Sinch, Schweden) | USA (Amazon) |
| Datenverarbeitung | laut Scaleway ausschließlich in der EU (Paris) | Datenbanken in der EU (Frankreich, Deutschland); laut AVV Unterauftragnehmer u. a. in den USA und Indien (Support, Dienste) | Google Cloud in Frankfurt/Belgien; Quellen sind sich bei der Kette der Unterauftragnehmer uneinig | Region eu-central-1 wählbar, Anbieter unterliegt aber US-Recht (CLOUD Act) |
| AVV (Art. 28 DSGVO) | gilt laut Quellen automatisch für alle Kunden | im Konto abzuschließen | Teil der Kundenvereinbarung | AWS-DPA |
| Absenderdomain | SPF + DKIM, Prüfung in Konsole oder per API; Sperre bei hoher Fehlerquote | SPF, DKIM, DMARC | SPF, DKIM | SPF, DKIM, DMARC; Sandbox bis zur Freischaltung |
| Grenzen | keine Stundenquote mehr; 10.000/Monat voreingestellt, erhöhbar | Gratis-Tarif 300/Tag | je nach Tarif | Sandbox: nur bestätigte Empfänger, 200/24 h, 1/s |
| Kosten (ungefähr) | Essential: 300 frei, danach ca. 0,25 € / 1.000; Scale: 80 €/Monat inkl. 100.000 und eigene IP | Gratis 300/Tag; bezahlte Tarife ab ca. 9–25 $/Monat | ab ca. 8–17 €/Monat | ca. 0,10 $ / 1.000 |
| Zustell-Webhooks | ja (Essential: einer je Domain) | ja | ja | ja (über SNS) |
| Passung zu CIRUNO | **sehr gut**: reine Versand-API, EU-only, geringe Mengen günstig | gut; Marketingfunktionen nicht nötig, Unterauftragnehmer außerhalb der EU sind zu prüfen | möglich | technisch gut, aber US-Anbieter: für Gemeinden als Kunden schwerer zu vermitteln |

**Empfehlung für den Pilot: Scaleway Transactional Email**, Tarif Essential.
- Begründung: Verarbeitung nur in der EU, kein US-Mutterkonzern, Abrechnung nach Verbrauch und sehr geringe Kosten bei Pilotmengen (einige hundert Codes im Monat).
- Brevo ist als zweiter Adapter fertig angebunden, als Ausweichmöglichkeit.
- Das passt zur offenen Entscheidung **P-05 (EU-Hoster)**: Liegt der Hoster ebenfalls bei Scaleway, bleibt alles bei einem EU-Anbieter. Das ist praktisch, aber keine Voraussetzung.
- **Entscheidung liegt bei euch.**

Quellen:
- [Scaleway TEM: Grenzen](https://scaleway.com/en/docs/transactional-email/reference-content/tem-capabilities-and-limits)
- [Scaleway TEM: Produktseite](https://scaleway.com/en/transactional-email-tem)
- [Scaleway TEM: Domain einrichten](https://scaleway.com/en/docs/transactional-email/how-to/configure-domain-with-transactional-email)
- [Scaleway TEM: Tarife](https://www.scaleway.com/en/docs/transactional-email/how-to/manage-tem-plans/)
- [Brevo: Email-API](https://www.brevo.com/features/email-api/)
- [Brevo: Tarife](https://help.brevo.com/hc/en-us/articles/208589409)
- [Amazon SES: Preise](https://aws.amazon.com/ses/pricing/)
- [Amazon SES: Endpunkte und Grenzen](https://docs.aws.amazon.com/general/latest/gr/ses.html)
- [Vergleich europäischer Anbieter 2026](https://ahasend.com/blog/best-european-transactional-email-providers-2026-9-esps-compared)
- [Mailjet vs. Scaleway](https://dracon.uk/tools/email-api-compare/vs/mailjet-vs-scaleway)

## 4. Einrichtung (später, außerhalb des Codes)

1. Konto beim Anbieter anlegen, AVV abschließen bzw. prüfen.
2. Absenderdomain (z. B. `mail.ciruno.de`) hinzufügen und SPF, DKIM und DMARC im DNS eintragen. Dann die Prüfung beim Anbieter abwarten.
3. Einen API-Schlüssel nur mit Senderecht erzeugen und **im Secret-Speicher des Hosters** ablegen, nicht in Dateien.
4. Umgebung setzen:
   - `CIRUNO_MAIL_PROVIDER=scaleway`
   - `CIRUNO_MAIL_API_KEY` als Geheimnis
   - `CIRUNO_MAIL_FROM=noreply@mail.ciruno.de`
   - `CIRUNO_MAIL_PROJECT_ID=…`
5. Fehlen Angaben, bricht der Start mit einer Meldung ab, die nur die Namen der Variablen nennt, nie Werte.
6. Probe mit einer Testadresse:
   - Code anfordern;
   - prüfen, ob er im Postfach ankommt, nicht im Spam landet und ob Absender und Text stimmen;
   - im Zustellprotokoll `status = sent` prüfen.
7. Später, optional: Zustell-Webhooks (bounce, complaint) an einen eigenen Endpunkt. Die Tabelle `mail_deliveries` ist dafür vorbereitet: Eine Zeile lässt sich über `provider_message_id` zuordnen.

## 5. Tests

`test/phase15-mail.test.js`, 6 Tests, alle mit lokalem Ersatzdienst und ohne echte E-Mail:
- Konfiguration: Pflichtangaben; Fehlermeldungen ohne Schlüssel; `dev` im Betrieb verboten; Test-API-Adresse im Betrieb verboten.
- Adapter: Scaleway- und Brevo-Format; eine Wiederholung bei 5xx; keine Wiederholung bei 4xx; Zeitüberschreitung; Netzfehler; kein Schlüssel und keine vollständige Adresse im Log.
- Anmeldung über Anbieter:
  - Der Code aus der „E-Mail“ funktioniert.
  - Fällt der Anbieter aus, kommt 503 statt „verschickt“.
  - Bei SMS wird kein Code erzeugt.
  - Das Protokoll ist ohne Code und Adresse; gleiche Adresse ergibt den gleichen Prüfwert.
- RLS des Protokolls.
- Pilot-Liste.
- Einladungslinks: einmalig auch bei 6 gleichzeitigen Annahmen; Ablauf.

## 6. Offen

- **Rechtlich zu prüfen:**
  - AVV mit dem gewählten Anbieter;
  - Eintrag im Verzeichnis der Verarbeitungstätigkeiten;
  - Speicherdauer des Zustellprotokolls (technisch gibt es noch keine automatische Löschung; Vorschlag zur Prüfung: 90 Tage).
- **Produktentscheidung:** Sollen Benachrichtigungen zusätzlich per E-Mail kommen? Dafür sind Einstellungen je Person, ein Abmeldelink in jeder Mail und gegebenenfalls eine Einwilligung nötig. Bewusst nicht gebaut.
- **SMS-Anbieter:** keiner ausgewählt. Bis dahin funktioniert die Anmeldung im Betrieb nur per E-Mail.

## Nachtrag Phase 17 (24.12.2026)

- **Erst speichern, dann senden.** Code- und Einladungs-Mails gehen jetzt erst raus, wenn Code bzw. Einladung gespeichert sind (`server/api.js` request-code, `server/modules/pilot.js`).
  - Gefundener Fehler: Bei gleichzeitigen Anforderungen hat die automatische Transaktionswiederholung Mails mehrfach ausgelöst. In der Messung waren es 28 Versendungen für 20 Anforderungen, darunter 8 Mails mit Codes, die nie gespeichert wurden.
  - Test: `phase17-auth.test.js`.
- **DNS-Prüfung und Testversand vorbereitet, nicht aktiviert:** `npm run mail:check -- --dns <domain> --dkim-name <aus der Konsole>` und `--testversand --an <Team-Postfach> --freigabe-erteilt`.
  - Der Testversand verweigert ohne die Freigabe-Angabe, ohne eingerichteten Anbieter, mit Beispieldomains und bei mehr als einem Empfänger.
  - Die Testmail enthält keinen Code.
- **Beispieldomains** sind als Absender (`CIRUNO_MAIL_FROM`) im Betrieb verboten.
- **Einrichtung und Testplan für den ersten echten Versand (M1–M8):** `17_BETRIEBSANLEITUNG.md` Abschnitt 7.
