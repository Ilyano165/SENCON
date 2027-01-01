// Phase 12: realistische, große Datenbank. Ausgangspunkt ist der Stand vor dem Ticketing (Migrationen bis 006)
// mit den Beispieldaten, vervielfacht auf zehntausende Personen, tausende Veranstaltungen, über hunderttausend
// Buchungen und Tickets (im Schema aus 004). Danach Aktualisierung auf den neuesten Stand (007, 008) und Prüfung:
// Zeilenzahlen unverändert, alle Fremdschlüssel und Regeln gültig, Zähler stimmen, Anwendung antwortet zügig.
// Außerdem: eine Aktualisierung, die an Altdaten scheitert, rollt vollständig zurück.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase, migrate, migrationFiles } from '../server/db.js';
import { seedDatabase } from '../server/seed.js';
import { createEmptyDatabase } from './pg.js';
import { start, login } from './helpers.js';

// Alle Migrationen nach 006 (Stand vor dem Ticketing): wächst mit jeder neuen Migration automatisch mit
const AFTER_006 = migrationFiles().map((m) => m.name).filter((n) => n > '006_feed_indexes.sql');

const N = { users: 20000, events: 2000, perEvent: 60, bookings: 120000, posts: 20000, notifications: 60000 };
const TABLES = ['users', 'user_profiles', 'activities', 'bookings', 'community_posts', 'notifications', 'ticket_types', 'ticket_orders', 'ticket_order_items', 'tickets', 'ticket_checkins'];

/** Zeile vervielfachen mit geänderten Feldern (generisch über alle Spalten außer generierten, jsonb_populate_record) */
async function clone(db, table, where, patch, n) {
  const cols = (await db.prepare("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ? AND is_generated = 'NEVER' AND identity_generation IS DISTINCT FROM 'ALWAYS' ORDER BY ordinal_position").all(table)).map((r) => `"${r.column_name}"`);
  await db.exec(`INSERT INTO ${table} (${cols}) SELECT ${cols.map((c) => `r.${c}`)} FROM (SELECT (jsonb_populate_record(NULL::${table}, to_jsonb(x) || ${patch})).*
    FROM ${table} x, generate_series(1, ${n}) g WHERE ${where}) r`);
}

async function bigDatabase(db) {
  const ts = new Date('2026-12-01T09:00:00Z').toISOString();
  await clone(db, 'users', "x.contact = 'monika@example.org'", "jsonb_build_object('id', 'gu-' || g, 'contact', 'person' || g || '@example.org', 'first_name', 'Person', 'is_seed', 0)", N.users);
  await clone(db, 'activities', "x.id = 'e-neujahr'", "jsonb_build_object('id', 'ge-' || g, 'title', 'Veranstaltung ' || g, 'rule_first', (date '2026-12-10' + (g % 40))::text, 'seats', 200)", N.events);
  await clone(db, 'community_posts', "x.id = (SELECT min(id) FROM community_posts)", "jsonb_build_object('id', 'gp-' || g, 'title', 'Beitrag ' || g)", N.posts);
  await db.exec(`
    INSERT INTO bookings (id, user_id, activity_id, date, status, first_visit, companions, call_wish, created_at)
      SELECT 'gb-' || g, 'gu-' || (1 + g % ${N.users}), 'ge-' || (1 + (g / ${N.users} + g) % ${N.events}), date '2026-12-10' + (g % 40), CASE WHEN g % 7 = 0 THEN 'cancelled' ELSE 'active' END, 0, 0, 0, '${ts}'
      FROM generate_series(1, ${N.bookings}) g;
    INSERT INTO notifications (id, user_id, kind, title, body, created_at)
      SELECT 'gn-' || g, 'gu-' || (1 + g % ${N.users}), 'event_changed', 'Änderung', 'Eine Veranstaltung wurde geändert.', '${ts}' FROM generate_series(1, ${N.notifications}) g;
    -- Ticketdaten im Schema aus 004 (vor 007): je Veranstaltung eine Ticketart, Bestellungen und Tickets, ein Teil eingelassen
    INSERT INTO ticket_types (id, activity_id, name, price_cents, quota, sold_count, per_order_max, status, created_at, updated_at)
      SELECT 'gt-' || g, 'ge-' || g, 'Eintritt', 0, 150, ${N.perEvent}, 4, 'on_sale', '${ts}', '${ts}' FROM generate_series(1, ${N.events}) g;
    INSERT INTO ticket_orders (id, buyer_user_id, activity_id, idempotency_key, status, subtotal_cents, total_cents, created_at, updated_at)
      SELECT 'go-' || e || '-' || k, 'gu-' || (1 + (e * ${N.perEvent} + k) % ${N.users}), 'ge-' || e, 'gk-' || e || '-' || k, 'paid', 0, 0, '${ts}', '${ts}'
      FROM generate_series(1, ${N.events}) e, generate_series(1, ${N.perEvent}) k;
    INSERT INTO ticket_order_items (order_id, ticket_type_id, quantity, unit_price_cents, line_total_cents)
      SELECT 'go-' || e || '-' || k, 'gt-' || e, 1, 0, 0 FROM generate_series(1, ${N.events}) e, generate_series(1, ${N.perEvent}) k;
    INSERT INTO tickets (id, order_id, order_item_id, ticket_type_id, activity_id, holder_user_id, token_hash, status, issued_at, checked_in_at)
      SELECT 't-g' || i.order_id, i.order_id, i.id, i.ticket_type_id, o.activity_id, o.buyer_user_id, encode(sha256(convert_to(i.order_id, 'UTF8')), 'hex'),
             CASE WHEN i.id % 3 = 0 THEN 'checked_in' ELSE 'valid' END, '${ts}', CASE WHEN i.id % 3 = 0 THEN timestamptz '${ts}' END
      FROM ticket_order_items i JOIN ticket_orders o ON o.id = i.order_id WHERE i.order_id LIKE 'go-%';
    INSERT INTO ticket_checkins (ticket_id, activity_id, result, created_at)
      SELECT id, activity_id, 'admitted', checked_in_at FROM tickets WHERE status = 'checked_in';
    INSERT INTO ticket_checkins (ticket_id, activity_id, result, created_at)
      SELECT id, activity_id, 'already_used', checked_in_at FROM tickets WHERE status = 'checked_in' AND id LIKE '%-1';
    ANALYZE;`);
}
const counts = async (db) => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, (await db.prepare(`SELECT COUNT(*)::int AS n FROM ${t}`).get()).n])));

test('Große Datenbank: Aktualisierung 006 → neuester Stand mit Daten, Integrität, Zähler, Antwortzeiten', { timeout: 600_000 }, async (t) => {
  const target = await createEmptyDatabase('scale');
  const owner = createDatabase({ url: target.url, poolMax: 4, statementTimeoutMs: 600_000 });
  let s;
  try {
    let at = Date.now();
    await migrate(owner, { upTo: '006_feed_indexes.sql' });
    await owner.tx(() => seedDatabase(owner, new Date('2026-12-07T10:00:00')));
    await bigDatabase(owner);
    const built = Date.now() - at;
    const before = await counts(owner);
    assert.ok(before.tickets >= N.events * N.perEvent && before.bookings >= N.bookings && before.users >= N.users, JSON.stringify(before));
    const size = (await owner.prepare('SELECT pg_size_pretty(pg_database_size(current_database())) AS s').get()).s;

    at = Date.now();
    const applied = await migrate(owner);
    const upgradeMs = Date.now() - at;
    assert.ok(AFTER_006.includes('010_ticket_transfers.sql')); assert.deepEqual(applied, AFTER_006);
    assert.deepEqual(await migrate(owner), [], 'zweiter Lauf: nichts mehr zu tun');
    assert.deepEqual(await counts(owner), before, 'keine Zeile verloren oder hinzugekommen');
    // Alle Fremdschlüssel und Prüfregeln gültig (keine NOT VALID), Zähler und Einlass-Eindeutigkeit stimmen
    assert.equal((await owner.prepare('SELECT COUNT(*)::int AS n FROM pg_constraint WHERE NOT convalidated').get()).n, 0);
    assert.equal((await owner.prepare('SELECT COUNT(*)::int AS n FROM ciruno_ticket_counter_mismatches()').get()).n, 0);
    assert.equal((await owner.prepare("SELECT COUNT(*)::int AS n FROM (SELECT ticket_id FROM ticket_checkins WHERE result = 'admitted' GROUP BY ticket_id HAVING COUNT(*) > 1) d").get()).n, 0);
    assert.equal((await owner.prepare("SELECT COUNT(*)::int AS n FROM tickets t LEFT JOIN ticket_orders o ON o.id = t.order_id WHERE o.id IS NULL OR o.activity_id <> t.activity_id").get()).n, 0);
    await owner.close();

    // Anwendung auf der großen Datenbank (als App-Rolle, mit RLS) – Antwortzeiten wichtiger Abfragen
    s = await start({ database: target });
    const timed = async (label, fn) => { const t0 = performance.now(); const r = await fn(); const ms = Math.round(performance.now() - t0); timings[label] = ms; return r; };
    const timings = {};
    const kultur = await login(s.base, 'kultur@example.org');
    const buyer = await login(s.base, 'person7@example.org');
    assert.equal((await timed('Veranstaltungsliste', () => buyer.get('/api/events'))).status, 200);
    assert.equal((await timed('Veranstaltung', () => buyer.get('/api/events/ge-7'))).status, 200);
    assert.equal((await timed('Meine Tickets', () => buyer.get('/api/me/tickets'))).status, 200);
    const adm = await timed('Ticketverwaltung', () => kultur.get('/api/events/ge-7/tickets/admin'));
    assert.equal(adm.status, 200); assert.equal(adm.body.totals.issued, N.perEvent); assert.equal(adm.body.totals.checkedIn, (await s.db.prepare("SELECT COUNT(*)::int AS n FROM tickets WHERE activity_id = 'ge-7' AND status = 'checked_in'").get()).n);
    const att = await timed('Teilnehmerliste', () => kultur.get('/api/events/ge-7/attendees'));
    assert.equal(att.status, 200); assert.equal(att.body.attendees.length, N.perEvent);
    const o = await timed('Bestellung reservieren', () => buyer.post('/api/events/ge-7/ticket-orders', { items: [{ typeId: 'gt-7', quantity: 2 }], idempotencyKey: randomUUID() }));
    assert.equal(o.status, 200, JSON.stringify(o.body));
    const c = await timed('Bestellung bestätigen', () => buyer.post(`/api/ticket-orders/${o.body.order.id}/confirm`));
    assert.equal(c.status, 200);
    const code = (await buyer.get(`/api/tickets/${c.body.order.tickets[0]}`)).body.ticket.code;
    assert.equal((await timed('Einlass', () => kultur.post('/api/events/ge-7/checkin/admit', { code }))).body.result, 'admitted');
    assert.equal((await s.db.prepare('SELECT COUNT(*)::int AS n FROM ciruno_ticket_counter_mismatches()').get()).n, 0);
    for (const [k, ms] of Object.entries(timings)) assert.ok(ms < 2000, `${k}: ${ms} ms`);
    t.diagnostic(`Daten: ${JSON.stringify(before)}; Größe ${size}; Aufbau ${built} ms; Aktualisierung ${AFTER_006.map((n) => n.slice(0, 3)).join('+')} ${upgradeMs} ms; Antwortzeiten (ms) ${JSON.stringify(timings)}`);
  } finally { if (s) await s.stop(); else await owner.close().catch(() => {}); await target.drop(); }
});

test('Aktualisierung scheitert an unpassenden Altdaten: alles zurückgerollt, Stand bleibt 006, klare Meldung', async () => {
  const target = await createEmptyDatabase('scalefail');
  const db = createDatabase({ url: target.url, poolMax: 2 });
  try {
    await migrate(db, { upTo: '006_feed_indexes.sql' });
    await db.tx(() => seedDatabase(db, new Date('2026-12-07T10:00:00')));
    const ts = new Date().toISOString();
    // Ein ungültig gemachtes Ticket ohne Zeitpunkt: verletzt die Regel aus 007 („storniert/ungültig ⇔ Zeitpunkt gesetzt“)
    await db.exec(`INSERT INTO ticket_orders (id, buyer_user_id, activity_id, idempotency_key, status, subtotal_cents, total_cents, created_at, updated_at)
        VALUES ('o-alt', NULL, 'e-neujahr', 'alt-schluessel-0001', 'cancelled', 0, 0, '${ts}', '${ts}');
      INSERT INTO ticket_order_items (id, order_id, ticket_type_id, quantity, unit_price_cents, line_total_cents) VALUES (999001, 'o-alt', 'tt-neujahr-1', 1, 0, 0);
      INSERT INTO tickets (id, order_id, order_item_id, ticket_type_id, activity_id, token_hash, status, issued_at)
        VALUES ('t-alt', 'o-alt', 999001, 'tt-neujahr-1', 'e-neujahr', repeat('a', 64), 'void', '${ts}');`);
    await assert.rejects(migrate(db), /007_ticketing_free.sql fehlgeschlagen: .*tickets_cancelled_has_time/);
    const last = (await db.prepare('SELECT max(name) AS n FROM schema_migrations').get()).n;
    assert.equal(last, '006_feed_indexes.sql');
    assert.equal((await db.prepare("SELECT COUNT(*)::int AS n FROM information_schema.columns WHERE table_name = 'tickets' AND column_name = 'cancelled_at'").get()).n, 0, 'keine halbe Migration');
    assert.equal(await db.prepare("SELECT to_regclass('public.event_staff') AS t").get().then((r) => r.t), null);
    // Nach Bereinigung der Altdaten läuft dieselbe Aktualisierung durch
    await db.exec("UPDATE tickets SET status = 'valid' WHERE id = 't-alt'");
    assert.deepEqual(await migrate(db), AFTER_006);
  } finally { await db.close(); await target.drop(); }
});
