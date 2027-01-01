# Zahlungen, Gebühren, Credits und vorbereitete Bereiche

Stand: 16.12.2026. **Es gibt keine echten Zahlungen.** `PAYMENTS_ENABLED = false` in `server/modules/payments.js`. Die Tabellen für Zahlungen sind angelegt, aber kein Code schreibt hinein. Gebührenregeln und die Beispielrechnung funktionieren echt.

## 1. Was umgesetzt ist (Migration 007)

| Bereich | Stand | Wo |
|---|---|---|
| Gebührenregeln je Transaktionsart (`ticket`, `service`, `job`, `offer`, `sponsored`) | **umgesetzt** – Prozent (Basispunkte, höchstens 30 %), fester Betrag, Mindest-/Höchstgebühr, wer zahlt (Empfänger oder Käufer/in), Begründung. Nur das Team legt fest. | `fee_rules`, `/api/team/fees`, Team-Seite „Gebühren“ |
| Versionierung | **umgesetzt** – eine neue Regel beendet die alte. Die Datenbank verbietet Löschen und Ändern außer dem Beenden (Trigger). So lässt sich für jede spätere Zahlung belegen, welche Regel galt. | `fee_rules_no_delete`, `fee_rules_only_end` |
| Gebührenrechnung | **umgesetzt** – nur auf dem Server, ganze Cent: `floor((Betrag × bp + 5000) / 10000) + fest`, dann Mindest-/Höchstgebühr. Wenn der Empfänger die Gebühr trägt, höchstens der Betrag selbst. Bei 0 € ist die Gebühr 0. | `calculateFee()`, `/api/fees/quote` |
| Transparenz | **umgesetzt** – öffentliche Liste `/api/fees`. Der Bereich „Einnahmen“ der Organisation zeigt die Regeln und eine Beispielrechnung. | |
| Einnahmen der Organisation | **vorbereitet** – nur Inhaber/in und Verwaltung (sonst 404). Zeigt ehrlich 0 €, solange es keine Zahlungen gibt. | `/api/organizations/:slug/finance` |
| Zahlungs-, Erstattungs-, Auszahlungs- und Webhook-Tabellen | **nur Schema** | siehe 3. |
| Ticketing-Grundlage (PostgreSQL-Migration 004): `ticket_types`, `ticket_orders`, `ticket_order_items`, `tickets`, `ticket_checkins`, `idempotency_keys`, Webhook-Status | **kostenlose Tickets in Betrieb** (Phase 11): Bestellung, QR, Einlass, Storno. Bezahlte Tickets gesperrt, kein Zahlungsschritt, keine Gebühr; Einzelheiten `04_DATENBANK.md` Abschnitt 9 | `server/modules/tickets.js`, `#/tickets`, `#/einlass/:id` |
| Credits | **nur Schema** – eigenes, unveränderliches Konto (`credit_ledger`), keine Verbindung zu Geldtabellen | siehe 5. |

**Bewusst ohne Startwerte:** Es sind keine Gebührenregeln gesetzt. Die Höhe der Gebühren ist eine Geschäftsentscheidung (P-04). Solange keine Regel besteht, zeigt die Oberfläche „Noch nicht festgelegt“.

## 2. Zahlungsdienstleister: Vergleich und Richtung

| | Stripe Connect | Mollie Connect | Adyen for Platforms |
|---|---|---|---|
| Plattformgebühr pro Zahlung | `application_fee_amount` bei Zahlungen an verbundene Konten | Application Fee bzw. Split Payments (muss Mollie freischalten) | Split-Anweisungen je Zahlung |
| Prüfung der Empfänger (KYC) | übernimmt Stripe (Express-/Custom-Konten, Onboarding-Seiten von Stripe) | übernimmt Mollie über Connect-Onboarding | übernimmt Adyen, aufwendigeres Onboarding |
| Auszahlungen | automatisch (täglich/wöchentlich/monatlich) oder manuell; Auszahlungsgebühr bei „Plattform legt Preise fest“ | automatische Auszahlung an die Empfänger | konfigurierbar |
| Kosten für die Plattform | im Modell „Plattform legt Preise fest“ zusätzlich 2 € je aktivem Konto/Monat und ca. 0,25 % + fester Betrag je Auszahlung (Preisseite DE) | Application Fees müssen von der Plattform inkl. USt. in Rechnung gestellt werden | eher für große Volumen; Konditionen auf Anfrage |
| Erstattungen/Streitfälle | API und Webhooks; Haftung je nach Ladungsart | verbundene Konten haften für Erstattungen | API und Webhooks |
| Eignung für CIRUNO | **gut**: viele kleine Vereine, Self-Service-Onboarding, sehr gute Testumgebung, gute Doku | **gute Alternative** mit Sitz in der EU und bekannten Zahlarten in DE/NL | erst bei großem Volumen sinnvoll |

**Integrationsrichtung (umkehrbar bis zur ersten echten Zahlung): Stripe Connect** mit Express-Konten und „Destination Charges“ plus `application_fee_amount`. CIRUNO speichert nur Stripe-IDs (`psp_account_id`, `psp_payment_id`), nie Karten- oder Kontodaten. Mollie Connect bleibt die Alternative, falls ein EU-Anbieter oder die Zahlarten Vorrang haben. Die Tabellen haben eine `psp`-Spalte, die heute nur `stripe` erlaubt; ein Wechsel braucht eine kleine Migration, sonst keine Umbauten.

Quellen: stripe.com/en-DE/pricing · stripe.com/connect/pricing · docs.stripe.com/connect · docs.mollie.com/docs/connect-splitting-payments · docs.mollie.com/docs/application-fees · docs.adyen.com/platforms. Gebühren ändern sich; vor dem Vertrag neu prüfen.

## 3. Zustände und Abläufe (vorbereitet, nicht aktiv)

```
payment_transactions.status:
  created → pending → succeeded → partially_refunded → refunded
                    ↘ failed / cancelled          ↘ disputed (Streitfall)
```

- **Beträge:** `amount_cents` (Preis), `buyer_total_cents` (was die Käuferin zahlt), `platform_fee_cents`, `psp_fee_cents`, `recipient_cents`, `refunded_cents`, dazu `fee_rule_id` (welche Regel galt). Die Datenbank prüft `buyer_total = recipient + platform_fee` und `refunded ≤ buyer_total`. Die Gebühr des Zahlungsdienstleisters wird gespeichert, sobald er sie meldet; wer sie trägt, ist offen.
- **Idempotenz:** `idempotency_key` ist eindeutig. Dieselbe Bestellung wird nie zweimal angelegt, und derselbe Schlüssel geht an Stripe (`Idempotency-Key`).
- **Wahrheit kommt vom Webhook:** Ein Status wird nur aus einem signierten Webhook (`payment_webhook_events`, eindeutige Ereignis-ID) oder einer serverseitigen Abfrage gesetzt, nie aus dem Browser.
- **Erstattungen:** eigene Zeilen in `payment_refunds` mit Grund, Auslöser und eigenem Idempotenz-Schlüssel. `fee_refunded` hält fest, ob die Plattformgebühr mit erstattet wurde; die Regel dafür ist offen.
- **Auszahlungen:** `payouts` spiegelt nur, was der Zahlungsdienstleister auszahlt: manuell angefordert oder nach Plan, mit Status (`requested` → `pending` → `in_transit` → `paid` / `failed` / `cancelled`) und Fehlergrund. CIRUNO verwaltet keine fremden Gelder selbst.
- **Auszahlungskonten:** `payment_accounts` je Organisation (später auch Personen für Aufträge), mit `payouts_enabled` und `payout_schedule`. Gesetzt wird das nur aus den Daten des Dienstleisters.

## 4. Zuordnung zu den Produktbereichen

| Bereich | Heute | Später über das Transaktionssystem |
|---|---|---|
| Veranstaltungen | kostenlos oder „Bezahlung vor Ort“ | Tickets (`tx_type = ticket`) |
| Angebote lokaler Geschäfte | **umgesetzt** als Hinweis- und Profilinhalt (Aktion, Rabatt, Dienstleistung, Stelle); es wird nichts verkauft | bezahlte Dienstleistungen (`service`) |
| Jobs und Aufträge | Stellenanzeigen als Angebotsart „Stelle“; **keine** Vermittlung, keine Bezahlung | Aufträge (`job`) mit Auftraggeber, ausführender Person, Bestätigung, Streitfall. Bezahlte Aufträge für Minderjährige bleiben gesperrt (siehe 02, Abschnitt 7) |
| Gesponserte Beiträge | nicht umgesetzt | nur innerhalb einer Community, gekennzeichnet als „Anzeige“, Abrechnung über `sponsored` |

Skizze für spätere Tabellen (noch nicht angelegt, um keine ungenutzten Strukturen festzuschreiben):
`community_posts` und `post_comments` sind seit Migration 008 umgesetzt (ohne Art `sponsored`; die kommt mit `sponsor_provider_id` erst mit der Abrechnung) · Ereignisse für Credits: `engagement_events` (gesammelt, nicht verrechnet) · `jobs (poster_type/id, assignee_id, pay_cents, status, confirmed_at, transaction_id)`. Die Pflicht `community_id NOT NULL` setzt die Regel „keine Veröffentlichung außerhalb einer Community“ in der Datenbank um.

## 5. Credits und Level

- Eigenes Konto `credit_ledger (user_id, delta, reason, ref_type, ref_id, granted_by)`, **ohne** Fremdschlüssel zu Geldtabellen. Ein Trigger verhindert Änderungen; korrigiert wird nur mit einer Gegenbuchung.
- Eindeutig je `(user, reason, ref_type, ref_id)`: dieselbe Aktivität bringt nur einmal Credits. Das schützt gegen künstliche Wiederholungen.
- Noch keine Vergabe, keine Level und keine Auszahlung. Credits sind kein Geld und werden nicht umgerechnet.

## 6. Offen vor echten Zahlungen

1. Gebührenhöhe und Träger je Art (P-04). Wer trägt die Gebühr des Zahlungsdienstleisters, wird die Plattformgebühr bei Erstattung zurückgezahlt?
2. Rechtsform der Rolle von CIRUNO: Vermittler oder Verkäufer? Dazu Steuern (USt. auf Plattformgebühren, Rechnungen, DAC7-Meldepflicht für Plattformen), AGB und Widerruf bei Tickets.
3. Zahlungsaufsicht: Mit Stripe Connect und Destination Charges bleibt CIRUNO ohne eigene Erlaubnis nach ZAG. Das muss rechtlich bestätigt werden.
4. Vertrag zur Auftragsverarbeitung und Datenschutz-Folgenabschätzung.
5. ~~PostgreSQL vor dem Start von Echtgeld (ADR-02).~~ Erledigt in Phase 10; offen bleibt das Hosting (P-05).
6. Einspruch gegen entfernte Angebote, gesponserte Beiträge und Jobs: Abläufe für Moderation und Streitfälle.
