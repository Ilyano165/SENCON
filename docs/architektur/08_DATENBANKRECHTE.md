# 08 – Datenbankrechte: alle Tabellen (Phase 15)

Stand: Migration 016. Die Spalten „RLS“, „erzwungen“ und „Richtlinien“ sind **aus der Datenbank erzeugt**
(`node --env-file=.env scripts/db-rights-report.js`), nicht von Hand gepflegt. „Zugriff im Code“ und „Regel“ fassen
den Code bzw. die Migrationen 008, 012, 015 und 016 zusammen.

## Grundregeln

1. **Die App meldet sich als eigene Rolle an**: nicht Superuser, kein BYPASSRLS, nicht Eigentümerin der Tabellen.
   Die Startprüfung (`rlsStatus`) verweigert sonst den gehärteten Betrieb.
2. **Kontext je Transaktion**: Person, Systemarbeit und gezielte Freigaben werden mit `set_config(…, true)` gesetzt
   und gelten nur bis zum Ende der Transaktion. Eine Pool-Verbindung trägt nie den Kontext einer früheren Anfrage weiter
   (geprüft in `rls.test.js` und `rls-platform.test.js`).
3. **Systemarbeit (`asSystem`)** gibt es nur an einer festen, im Test gezählten Liste von Stellen
   (`rls.test.js`, „Systemarbeit nur an festgelegten Stellen“). Jede neue Stelle muss dort begründet eingetragen werden.
4. **Kein FORCE ROW LEVEL SECURITY.** FORCE würde auch die Eigentümerin einschränken, also Migrationen und Wartung.
   Die App läuft nicht als Eigentümerin, deshalb wirkt RLS für sie auch ohne FORCE. Geprüft wird das in
   `phase15-rls.test.js` („keine erzwingt sie“) und bei jedem Start.
5. **Spaltenrechte für private Kontodaten** (neu in Phase 15). Die App-Rolle darf `users.contact`, `contact_type`, `plz`,
   `rules_accepted_at` sowie `user_profiles.age_band` und `adult_confirmed_at` **nicht direkt lesen**.
   - Eigene Daten liefert `ciruno_account_private(uid)`: nur für die Person selbst, das Team oder Systemarbeit.
   - Die Suche nach einem Konto über die Kontaktangabe (`ciruno_user_by_contact`) funktioniert nur im Anmeldemodul.
     Sie kann also nicht verraten, ob es zu einer fremden Adresse ein Konto gibt.
   - Vergeben werden die Spaltenrechte bei jedem Start in `grantAppRole()`. `rlsStatus` meldet es, wenn die App-Rolle
     die Kontaktspalte doch lesen darf. Eine Gegenprobe mit absichtlich falsch vergebenem Recht steht im Test.
6. **Rolle, Gruppe und Kontaktangabe** eines Kontos ändert nur das Team oder Systemarbeit. Das erzwingt der Trigger
   `users_guard_privileged`, auch bei direktem SQL.

## Zusammenfassung

- 78 Tabellen, davon 71 mit RLS, insgesamt 132 Richtlinien (Stand mit Migration 018).
- 7 Tabellen bleiben bewusst ohne RLS. Sie sind in `phase15-rls.test.js` fest gelistet: Eine neue Tabelle ohne RLS lässt
  den Test scheitern.
  - `chat_channels`: nur Metadaten. Die Nachrichten selbst sind geschützt.
  - `fee_rules`, `org_kinds`: Stammdaten ohne Personenbezug.
  - `providers`, `tenants`: Profile von Organisationen und Gemeinden. Unveröffentlichte filtert der Code. Interne Kontakte
    liegen nicht in diesen Tabellen.
  - `ticket_types`: auf der Veranstaltungsseite ohnehin öffentlich.
  - `schema_migrations`: keine Personendaten; Schreiben ist der App-Rolle entzogen.
- Teamzugriffe: Das Team (`role = 'team'`, geprüft in `ciruno_ctx_team()`) liest Meldungen, Einsprüche, Messwerte und
  Zahlungsdaten. Es liest **keine** Chats mit (nur Gemeldetes) und keine Anmeldecodes, Sitzungen oder Registrierungs-Token.
- Systemzugriffe: Anmeldemodul, Hausmeister, Messwerte, Benachrichtigungs-Empfänger, Einladungslinks. Alle Stellen sind
  im Test gezählt und in `rls.test.js` begründet.
- Neu (Migration 018): `pilot_invites` – siehe Tabelle; Personen, Gruppen und Anonyme sehen keine Zeile.
- Neu (Migration 017): `mail_deliveries` (Zustellprotokoll) – lesen nur Team und System, anlegen nur System, ändern und
  löschen niemand über die App-Rolle. Enthält weder Nachrichteninhalt noch vollständige Adresse (siehe `10_EMAIL.md`).

## Je Tabelle

| Tabelle | Bereich | RLS | erzwungen | Richtlinien (Befehl) | Zugriff im Code | Regel / begründete Ausnahme |
|---|---|---|---|---|---|---|
| `activities` | Veranstaltungen | ja | nein | activities_delete (löschen), activities_insert (anlegen), activities_read (lesen), activities_update (ändern) | events.js, api.js (Rollenprüfung im Code) | Öffentlich nur veröffentlicht+öffentlich; Rest über ciruno_event_related/-manager (012) |
| `activity_events` | Veranstaltungen | ja | nein | activity_events_insert (anlegen), activity_events_read (lesen) | events.js addHistory, api.js, organizations.js, moderation.js | Verlauf: Veranstaltungsverwaltung, Team, System (016) |
| `auth_codes` | Anmeldung | ja | nein | auth_codes_system (alles) | nur server/auth.js (Systemstelle) | nur Systemarbeit (016) |
| `bookings` | Buchungen | ja | nein | bookings_access (alles) | api.js, events.js | eigene + Veranstaltungsverwaltung (012) |
| `chat_bans` | Chat | ja | nein | chat_bans_access (alles) | chat.js | Kanal-Moderation (012) |
| `chat_channels` | Chat | **nein** | nein | – | chat.js | **Ausnahme ohne RLS:** nur Metadaten (Kanal-Art, Community/Veranstaltung, Status); Nachrichten selbst sind geschützt. Zugriff prüft channelCtx() |
| `chat_log` | Chat | ja | nein | chat_log_insert (anlegen), chat_log_read (lesen) | chat.js | Moderationsverlauf: lesbar wie der Kanal, Team, System (016) |
| `chat_message_edits` | Chat | ja | nein | chat_message_edits_access (alles) | chat.js | wie Nachricht (012) |
| `chat_message_media` | Chat | ja | nein | chat_message_media_access (alles) | chat.js | wie Nachricht (012) |
| `chat_messages` | Chat | ja | nein | chat_messages_access (alles), chat_messages_own_read (lesen) | chat.js | nur lesbare Kanäle; Team nur Gemeldetes (012) |
| `chat_reads` | Chat | ja | nein | chat_reads_own (alles) | chat.js | eigene (012) |
| `communities` | Communities | ja | nein | communities_delete (löschen), communities_insert (anlegen), communities_read (lesen), communities_update (ändern) | communities.js | versteckt/privat nur Mitglieder/Eingeladene (012) |
| `community_bans` | Communities | ja | nein | community_bans_access (alles) | communities.js, social.js | Moderation + Betroffene (012) |
| `community_invites` | Communities | ja | nein | community_invites_access (alles) | communities.js | Verwaltung + Eingeladene (012) |
| `community_join_requests` | Communities | ja | nein | community_join_requests_access (alles) | communities.js | Verwaltung + Anfragende (012) |
| `community_log` | Communities | ja | nein | community_log_insert (anlegen), community_log_read (lesen) | communities.js | Verwaltung, Team (012) |
| `community_members` | Communities | ja | nein | community_members_delete (löschen), community_members_insert (anlegen), community_members_read (lesen), community_members_update (ändern) | communities.js | sichtbar wie die Community (012) |
| `community_posts` | Beiträge | ja | nein | community_posts_access (alles), community_posts_own_read (lesen) | social.js | sichtbar wie die Community; eigene immer (012/015) |
| `contacts` | Gruppen | ja | nein | contacts_read (lesen), contacts_write (alles) | api.js contactsById | Zeilen öffentlich (Ansprechpersonen erscheinen bei Aktivitäten); Telefon gibt der Code nur bei phone_released frei; schreiben nur Gruppe/Team/System (016). **Rest-Risiko:** Telefonspalte ist für die App-Rolle lesbar |
| `credit_ledger` | Credits | ja | nein | credit_ledger_insert (anlegen), credit_ledger_read (lesen) | ungenutzt (vorbereitet) | eigene lesen; gutschreiben nur Team/System (016) |
| `dev_outbox` | Anmeldung | ja | nein | dev_outbox_system (alles) | delivery.js (nur Entwicklung) | nur Systemarbeit (016) |
| `engagement_events` | Credits | ja | nein | engagement_events_delete (löschen), engagement_events_insert (anlegen), engagement_events_read (lesen) | social.js | eigene/als Auslöser, Moderation der Community, Team (016) |
| `event_guests` | Veranstaltungen | ja | nein | event_guests_read (lesen), event_guests_write (alles) | events.js | Verwaltung + Gast (012) |
| `event_invites` | Veranstaltungen | ja | nein | event_invites_access (alles) | events.js | Verwaltung; Einladungslink über db.grant (012) |
| `event_staff` | Veranstaltungen | ja | nein | event_staff_read (lesen), event_staff_write (alles) | events.js, tickets.js | Verwaltung + eigene Rolle (008/012) |
| `event_staff_invites` | Veranstaltungen | ja | nein | event_staff_invites_access (alles) | tickets.js | Verwaltung; Link über asSystem (008) |
| `fee_rules` | Zahlungen | **nein** | nein | – | payments.js | **Ausnahme ohne RLS:** öffentliche Stammdaten (Gebührenregeln, keine Personen); Schreiben nur per Migration/Team |
| `idempotency_keys` | Tickets | ja | nein | idempotency_keys_access (alles) | tickets.js | eigene (008) |
| `mail_deliveries` | Versand | ja | nein | mail_deliveries_read (lesen), mail_deliveries_write (anlegen) | delivery.js (eigene Systemtransaktion) | lesen Team + System, anlegen System, ändern/löschen niemand (017) |
| `media` | Bilder | ja | nein | media_delete (löschen), media_insert (anlegen), media_read (lesen), media_update (ändern) | media.js, social.js, chat.js, organizations.js, municipalities.js | sichtbar wie der Inhalt (Beitrag, Community, Chatkanal, veröffentlichtes Profilbild); eigene Uploads (016) |
| `media_blobs` | Bilder | ja | nein | media_blobs_access (alles) | storage.js | wie media (016) |
| `moderation_appeals` | Moderation | ja | nein | moderation_appeals_insert (anlegen), moderation_appeals_read (lesen), moderation_appeals_update (ändern) | moderation.js | Einspruchsteller/in, Community-Admin, Veranstaltungsverwaltung, Team (016) |
| `notifications` | Benachrichtigungen | ja | nein | notifications_delete (löschen), notifications_insert (anlegen), notifications_read (lesen), notifications_update (ändern) | alle Module (notify) | nur Empfänger/in; Anlegen für andere über Empfängerliste (012) |
| `ops_metrics` | Betrieb | ja | nein | ops_metrics_read (lesen), ops_metrics_write (alles) | api.js flushOps/Hausmeister, /api/team/ops | lesen nur Team, schreiben nur System (016) |
| `org_applications` | Organisationen | ja | nein | org_applications_access (alles) | organizations.js | Antragsteller/in, Team (012) |
| `org_community_links` | Organisationen | ja | nein | org_community_links_read (lesen), org_community_links_write (alles) | social.js, events.js, organizations.js | angenommene öffentlich; offene nur beide Seiten (016) |
| `org_kinds` | Organisationen | **nein** | nein | – | organizations.js | **Ausnahme ohne RLS:** Stammdaten (Organisationsarten) |
| `org_log` | Organisationen | ja | nein | org_log_insert (anlegen), org_log_read (lesen) | organizations.js | Organisation, Team (012) |
| `org_members` | Organisationen | ja | nein | org_members_delete (löschen), org_members_insert (anlegen), org_members_read (lesen), org_members_update (ändern) | organizations.js, orgAccess | Mitglieder der Organisation, eigene, Team (012) |
| `org_offers` | Angebote | ja | nein | org_offers_read (lesen), org_offers_write (alles) | offers.js | veröffentlicht öffentlich, sonst Organisation (012) |
| `org_staff_invites` | Organisationen | ja | nein | org_staff_invites_access (alles) | organizations.js | Verwaltung; Link über db.grant (012) |
| `payment_accounts` | Zahlungen (gesperrt) | ja | nein | payment_accounts_read (lesen), payment_accounts_write (alles) | payments.js (nur lesen) | Verwaltung der Organisation/Gemeinde, Team; schreiben nur System (016) |
| `payment_refunds` | Zahlungen (gesperrt) | ja | nein | payment_refunds_access (alles) | – | Team lesen, System schreiben (016) |
| `payment_transactions` | Zahlungen (gesperrt) | ja | nein | payment_transactions_read (lesen), payment_transactions_write (alles) | payments.js (nur lesen) | Käufer/in, Empfängerkonto, Team; schreiben nur System (016) |
| `payment_webhook_events` | Zahlungen (gesperrt) | ja | nein | payment_webhook_events_access (alles) | – | nur System (016) |
| `payouts` | Zahlungen (gesperrt) | ja | nein | payouts_access (alles) | – | Team lesen, System schreiben (016) |
| `pickups` | Gruppen | ja | nein | pickups_access (alles) | api.js | eigene, Veranstaltungsverwaltung, Team (016) |
| `pilot_invites` | Pilot-Zugänge | ja | nein | pilot_invites_read (lesen), pilot_invites_insert (anlegen), pilot_invites_update (ändern) | pilot.js; Prüfung/Verbrauch nur über `ciruno_pilot_invite_open`/`ciruno_pilot_invite_consume` (SECURITY DEFINER) | lesen Team und System; anlegen/ändern nur Team; **löschen niemand** (Nachweis bleibt). Verbrauch nur für das eigene, gerade angelegte Konto mit genau der eingeladenen Adresse (018) |
| `post_comments` | Beiträge | ja | nein | post_comments_access (alles), post_comments_own_read (lesen) | social.js | wie Beitrag (012) |
| `post_likes` | Beiträge | ja | nein | post_likes_access (alles) | social.js | wie Beitrag (012) |
| `post_media` | Beiträge | ja | nein | post_media_access (alles) | social.js | wie Beitrag (012) |
| `post_saves` | Beiträge | ja | nein | post_saves_own (alles) | social.js | eigene (012) |
| `post_views` | Beiträge | ja | nein | post_views_access (alles) | social.js | eigene (012) |
| `providers` | Organisationen | **nein** | nein | – | organizations.js, api.js | **Ausnahme ohne RLS:** Organisationsprofile; unveröffentlichte filtert der Code (isPublic). Interne Kontaktdaten liegen nicht hier, sondern in contacts/org_members |
| `rate_limit_hits` | Betrieb | ja | nein | rate_limit_hits_system (alles) | http.js limiter (eigene Systemtransaktion), Hausmeister | nur Systemarbeit (016) |
| `report_events` | Moderation | ja | nein | report_events_insert (anlegen), report_events_read (lesen) | moderation.js, social.js | wie die Meldung (016) |
| `reports` | Moderation | ja | nein | reports_delete (löschen), reports_insert (anlegen), reports_read (lesen), reports_update (ändern) | moderation.js, social.js, chat.js, events.js | Meldende/r, Moderation der Community, Team; Ja/Nein über ciruno_report_exists (016) |
| `schema_migrations` | Betrieb | **nein** | nein | – | db.js migrate | **Ausnahme ohne RLS:** keine Personendaten; Schreiben für die App-Rolle entzogen (REVOKE) |
| `server_keys` | Anmeldung | ja | nein | server_keys_system (alles) | auth.js checkSecretFingerprint | nur Systemarbeit (016); enthält nur einen HMAC-Fingerabdruck |
| `sessions` | Anmeldung | ja | nein | sessions_delete (löschen), sessions_insert (anlegen), sessions_read (lesen), sessions_update (ändern) | auth.js (Systemstelle), api.js Export/Löschung | eigene lesen/löschen; anlegen nur System (016) |
| `signup_tokens` | Anmeldung | ja | nein | signup_tokens_system (alles) | auth.js | nur Systemarbeit (016) |
| `tenant_followers` | Gemeinden | ja | nein | tenant_followers_own (alles) | municipalities.js | eigene, Verwaltung (012) |
| `tenant_log` | Gemeinden | ja | nein | tenant_log_insert (anlegen), tenant_log_read (lesen) | municipalities.js | Verwaltung, Team (012) |
| `tenant_members` | Gemeinden | ja | nein | tenant_members_delete (löschen), tenant_members_insert (anlegen), tenant_members_read (lesen), tenant_members_update (ändern) | municipalities.js | Verwaltung, eigene, Team (012) |
| `tenant_org_links` | Gemeinden | ja | nein | tenant_org_links_read (lesen), tenant_org_links_write (alles) | municipalities.js, organizations.js | angenommene öffentlich, sonst beide Seiten (012) |
| `tenant_posts` | Gemeinden | ja | nein | tenant_posts_read (lesen), tenant_posts_write (alles) | municipalities.js | veröffentlicht öffentlich, sonst Verwaltung (012) |
| `tenant_staff_invites` | Gemeinden | ja | nein | tenant_staff_invites_access (alles) | municipalities.js | Verwaltung; Link über db.grant (012) |
| `tenants` | Gemeinden | **nein** | nein | – | municipalities.js | **Ausnahme ohne RLS:** Gemeindeprofile; unveröffentlichte filtert der Code. Schreiben nur nach Rangprüfung |
| `ticket_checkins` | Tickets | ja | nein | ticket_checkins_access (alles) | tickets.js | Einlass der Veranstaltung, Inhaber/in (008) |
| `ticket_log` | Tickets | ja | nein | ticket_log_read (lesen), ticket_log_write (anlegen) | tickets.js | Verwaltung, Inhaber/in (008) |
| `ticket_order_items` | Tickets | ja | nein | ticket_order_items_access (alles) | tickets.js | wie Bestellung (008) |
| `ticket_orders` | Tickets | ja | nein | ticket_orders_access (alles) | tickets.js | Käufer/in, Verwaltung (008) |
| `ticket_transfers` | Tickets | ja | nein | ticket_transfers_access (alles) | tickets.js | beide Seiten, Verwaltung (008/011) |
| `ticket_types` | Tickets | **nein** | nein | – | tickets.js | **Ausnahme ohne RLS:** Ticketarten sind auf der Veranstaltungsseite öffentlich; Schreiben nur Veranstaltungsverwaltung (Code) |
| `tickets` | Tickets | ja | nein | tickets_access (alles) | tickets.js | Inhaber/in, Einlass, Verwaltung (008) |
| `user_blocks` | Konten | ja | nein | user_blocks_own (alles) | chat.js, social.js | eigene (012) |
| `user_profiles` | Konten | ja | nein | user_profiles_delete (löschen), user_profiles_insert (anlegen), user_profiles_read (lesen), user_profiles_update (ändern) | alle Module (Anzeigenamen), api.js | Zeilen öffentlich (Anzeigename); **Spalten age_band, adult_confirmed_at gesperrt**; ändern nur selbst/Team/System (016) |
| `users` | Konten | ja | nein | users_delete (löschen), users_insert (anlegen), users_read (lesen), users_update (ändern) | auth.js, api.js, chat.js, organizations.js | Zeilen öffentlich (Vorname als Verfasser/in); **Spalten contact, contact_type, plz, rules_accepted_at gesperrt** (nur über ciruno_account_private); Rolle/Gruppe/Kontakt nur Team/System (Trigger) (016) |


## Bekannte Restpunkte

- `contacts.phone`: Die Spalte ist für die App-Rolle lesbar. Freigegeben wird die Nummer im Code nur, wenn
  `phone_released` gesetzt ist. Eine Spaltensperre wie bei `users` wäre möglich, braucht aber einen Umbau von
  `contactsById` (läuft heute global).
- `providers` und `tenants` ohne RLS: Ein Fehler in der Veröffentlichungsprüfung im Code würde einen unveröffentlichten
  Entwurf zeigen (Name, Beschreibung), aber keine Personendaten.
- Die Spalten für Team und Systemarbeit beruhen auf `users.role = 'team'`. Wer Teamrechte vergibt, entscheidet
  organisatorisch (Pilot-Checkliste, Abschnitt Konten).
