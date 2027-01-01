// API-Tests Ticketing (Phase 11): kostenlose Tickets, Kontingente, gleichzeitige Bestellungen, QR-Code, Einlass,
// Doppel-Scan, Storno, Rollen je Veranstaltung, Mandantentrennung, Datenbank-Absicherungen. Keine Zahlungen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { start, client, login } from './helpers.js';

const put = (c, path, body) => c.raw('PUT', path, body);
const FULL = (over = {}) => ({
  title: 'Sommerfest am Vereinsheim', description: 'Ein Nachmittag mit Musik, Kuchen und Spielen für alle Generationen im Ort. Eintritt frei, Ticket nötig.',
  category: 'musik', cover: 'noten', date: '2026-12-19', start: '15:00', end: '18:00',
  place: { name: 'Vereinsheim Wanderfreunde', address: 'Am Sportplatz 2, 54321 Musterstadt', district: 'Nord' }, publicVenue: true,
  accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free', ...over,
});
const person = async (s, name) => await login(s.base, `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@example.org`, { firstName: name, plz: '54321', rulesAccepted: true });
const key = () => randomUUID();

async function setup(opts) {
  const s = await start(opts);
  const anon = client(s.base);
  const gerd = await login(s.base, 'gerd@example.org');     // Verein p1, Eigentümer Wanderfreunde
  const team = await login(s.base, 'team@example.org');
  const monika = await login(s.base, 'monika@example.org');
  const kultur = await login(s.base, 'kultur@example.org');
  return { s, anon, gerd, team, monika, kultur };
}
/** Öffentliche Vereinsveranstaltung von Gerd: anlegen → einreichen → Team gibt frei → veröffentlichen */
async function publicEvent({ gerd, team }, over = {}) {
  const r = await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, ...FULL(over) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const id = r.body.event.id;
  assert.equal((await gerd.post(`/api/events/${id}/submit`)).status, 200);
  assert.equal((await team.post(`/api/team/events/${id}/approve`)).status, 200);
  assert.equal((await gerd.post(`/api/events/${id}/publish`)).status, 200);
  return id;
}
async function addType(c, id, body = {}) {
  const r = await c.post(`/api/events/${id}/ticket-types`, { name: 'Eintritt', quota: 20, perOrderMax: 4, status: 'on_sale', ...body });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.type;
}
async function buy(c, id, typeId, quantity = 1) {
  const o = await c.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId, quantity }], idempotencyKey: key() });
  if (o.status !== 200) return o;
  return await c.post(`/api/ticket-orders/${o.body.order.id}/confirm`);
}
const codeOf = async (c, ticketId) => (await c.get(`/api/tickets/${ticketId}`)).body.ticket.code;

test('Ticketarten: anlegen, ändern, Status, Prüfungen auf dem Server', async () => {
  const ctx = await setup();
  const { s, gerd, monika, anon } = ctx;
  try {
    const id = await publicEvent(ctx, { seats: 50 });
    assert.equal((await anon.post(`/api/events/${id}/ticket-types`, { name: 'X', quota: 5 })).status, 401);
    assert.equal((await monika.post(`/api/events/${id}/ticket-types`, { name: 'Fremd', quota: 5 })).status, 404, 'Fremde dürfen keine Ticketarten anlegen');
    const bad = await gerd.post(`/api/events/${id}/ticket-types`, { name: 'A', quota: 0, perOrderMax: 30 });
    assert.equal(bad.status, 422); assert.ok(bad.body.fields.name && bad.body.fields.quota && bad.body.fields.perOrderMax);
    assert.equal((await gerd.post(`/api/events/${id}/ticket-types`, { name: 'VIP', quota: 5, priceCents: 1500 })).status, 422, 'Kein Preis > 0');
    const reg = await addType(gerd, id, { name: 'Regulär', quota: 30 });
    const erm = await addType(gerd, id, { name: 'Ermäßigt', quota: 20, status: 'draft' });
    assert.equal(erm.status, 'draft');
    const over = await gerd.post(`/api/events/${id}/ticket-types`, { name: 'Gruppe', quota: 5 });
    assert.equal(over.status, 422, 'Summe der Kontingente darf die Plätze nicht übersteigen'); assert.match(over.body.fields.quota, /50 Plätze/);
    const late = await gerd.post(`/api/events/${id}/ticket-types`, { name: 'Spät', quota: 1, salesEnd: '2026-12-20T10:00' });
    assert.equal(late.status, 422); assert.match(late.body.fields.salesEnd, /spätestens/);
    // Ändern und Status
    const ch = await put(gerd, `/api/events/${id}/ticket-types/${reg.id}`, { name: 'Regulärer Eintritt', description: 'Für alle', quota: 25, perOrderMax: 2 });
    assert.equal(ch.status, 200); assert.equal(ch.body.type.quota, 25); assert.equal(ch.body.type.perOrderMax, 2);
    assert.equal((await gerd.post(`/api/events/${id}/ticket-types/${erm.id}/status`, { status: 'on_sale' })).status, 200);
    assert.equal((await gerd.post(`/api/events/${id}/ticket-types/${erm.id}/status`, { status: 'published' })).status, 422);
    assert.equal((await gerd.post(`/api/events/${id}/ticket-types/${erm.id}/status`, { status: 'closed' })).status, 200);
    assert.equal((await put(gerd, `/api/events/${id}/ticket-types/${erm.id}`, { name: 'Wieder', quota: 3 })).status, 409, 'Archiviert bleibt archiviert');
    assert.equal((await gerd.post(`/api/events/${id}/ticket-types/${erm.id}/status`, { status: 'on_sale' })).status, 409);
    // Typen-ID einer anderen Veranstaltung über diese Veranstaltung ansprechen: nicht gefunden
    const other = await publicEvent(ctx, { title: 'Andere Veranstaltung' });
    const ot = await addType(gerd, other, { name: 'Andere' });
    assert.equal((await put(gerd, `/api/events/${id}/ticket-types/${ot.id}`, { name: 'Gekapert', quota: 3 })).status, 404);
    // Öffentliche Seite zeigt nur aktive/pausierte Arten, ohne Verwaltungszahlen
    const pub = (await anon.get(`/api/events/${id}`)).body.event;
    assert.equal(pub.ticketing.enabled, true); assert.equal(pub.me.canRegister, false);
    assert.deepEqual(pub.ticketing.types.map((t) => t.name), ['Regulärer Eintritt']);
    assert.equal(pub.ticketing.types[0].left, 25);
    assert.doesNotMatch(JSON.stringify(pub.ticketing), /reserved|issued|quota/);
    // Anmelden ohne Ticket geht nicht mehr
    assert.equal((await monika.post(`/api/events/${id}/register`)).status, 409);
    // Protokoll
    const log = (await s.db.prepare('SELECT action FROM ticket_log WHERE activity_id = ? ORDER BY id').all(id)).map((r) => r.action);
    assert.deepEqual(log, ['type_created', 'type_created', 'type_updated', 'type_status', 'type_status']);
    await assert.rejects(async () => await s.db.prepare('DELETE FROM ticket_log WHERE activity_id = ?').run(id), /unveränderlich/);
  } finally { await s.stop(); }
});

test('Bestellung: reservieren → prüfen → verbindlich → Meine Tickets; Idempotenz und Grenzen je Person', async () => {
  const ctx = await setup();
  const { s, gerd, monika, anon } = ctx;
  try {
    const id = await publicEvent(ctx);
    const t = await addType(gerd, id, { quota: 5, perOrderMax: 2 });
    assert.equal((await anon.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: t.id, quantity: 1 }], idempotencyKey: key() })).status, 401);
    assert.equal((await monika.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: t.id, quantity: 1 }] })).status, 422, 'ohne Kennung');
    assert.equal((await monika.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: t.id, quantity: 3 }], idempotencyKey: key() })).status, 409, 'mehr als pro Person erlaubt');
    const k = key();
    const o = await monika.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: t.id, quantity: 2 }], idempotencyKey: k });
    assert.equal(o.status, 200); assert.equal(o.body.order.status, 'reserved'); assert.match(o.body.order.id, /^CIR-[A-Z2-9]{8}$/);
    assert.equal(o.body.order.totalCents, 0);
    // Doppelklick / erneutes Absenden mit derselben Kennung: dieselbe Bestellung, nichts doppelt
    const again = await monika.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: t.id, quantity: 2 }], idempotencyKey: k });
    assert.equal(again.status, 200); assert.equal(again.body.order.id, o.body.order.id); assert.equal(again.body.repeated, true);
    assert.equal((await monika.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: t.id, quantity: 1 }], idempotencyKey: k })).status, 409, 'gleiche Kennung, andere Angaben');
    assert.equal((await s.db.prepare('SELECT reserved_count FROM ticket_types WHERE id = ?').get(t.id)).reserved_count, 2);
    // Fremde sehen die Bestellung nicht
    const rosa = await person(s, 'Rosa');
    assert.equal((await rosa.get(`/api/ticket-orders/${o.body.order.id}`)).status, 404);
    assert.equal((await rosa.post(`/api/ticket-orders/${o.body.order.id}/confirm`)).status, 404);
    // Verbindlich bestellen, zweimal → einmal ausgegeben
    const c1 = await monika.post(`/api/ticket-orders/${o.body.order.id}/confirm`);
    assert.equal(c1.status, 200); assert.equal(c1.body.order.status, 'confirmed'); assert.equal(c1.body.order.tickets.length, 2);
    const c2 = await monika.post(`/api/ticket-orders/${o.body.order.id}/confirm`);
    assert.equal(c2.body.repeated, true); assert.deepEqual(c2.body.order.tickets, c1.body.order.tickets);
    const tt = await s.db.prepare('SELECT reserved_count, sold_count FROM ticket_types WHERE id = ?').get(t.id);
    assert.deepEqual([tt.reserved_count, tt.sold_count], [0, 2]);
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE order_id = ?').get(o.body.order.id)).n, 2);
    // Grenze je Person gilt über alle Bestellungen
    assert.equal((await buy(monika, id, t.id, 1)).status, 409);
    // Meine Tickets
    const mine = await monika.get('/api/me/tickets');
    assert.equal(mine.body.upcoming.length, 2);
    const first = mine.body.upcoming[0];
    assert.equal(first.statusLabel, 'Gültig'); assert.equal(first.type, 'Eintritt'); assert.equal(first.orderId, o.body.order.id);
    assert.equal(first.event.place.address, 'Am Sportplatz 2, 54321 Musterstadt');
    assert.equal(first.code, undefined, 'Liste enthält keinen Code');
    const one = (await monika.get(`/api/tickets/${first.id}`)).body.ticket;
    assert.match(one.code, /^[A-HJ-NP-Z2-9]{32}$/);
    // Benachrichtigung einmal
    const notes = (await monika.get('/api/me/notifications')).body.notifications.filter((n) => /Ihre Tickets/.test(n.title));
    assert.equal(notes.length, 1);
    // Öffentlich: Restmenge stimmt
    assert.equal((await anon.get(`/api/events/${id}`)).body.event.ticketing.types[0].left, 3);
    // Ausverkauft
    for (const n of ['Anna', 'Bert', 'Carla']) assert.equal((await buy(await person(s, n), id, t.id, 1)).status, 200);
    const so = await buy(rosa, id, t.id, 1);
    assert.equal(so.status, 409); assert.match(so.body.message, /ausverkauft/);
  } finally { await s.stop(); }
});

test('100 gleichzeitige Bestellversuche bei 20 Tickets: höchstens 20 gültige Tickets', async () => {
  const ctx = await setup({ env: { CIRUNO_DB_POOL_MAX: '20' } });
  const { s, gerd } = ctx;
  try {
    const id = await publicEvent(ctx);
    const t = await addType(gerd, id, { quota: 20, perOrderMax: 1 });
    const people = [];
    for (let i = 0; i < 100; i++) {
      // Testkonten anlegen: die Sperre für Anmeldecodes je IP (60/Stunde) gilt für echte Nutzer, nicht für den Testaufbau
      if (i % 50 === 0) await s.db.prepare("DELETE FROM rate_limit_hits WHERE bucket = 'auth.code_ip'").run();
      people.push(await person(s, `Person${'abcdefghij'[Math.floor(i / 10)]}${'abcdefghij'[i % 10]}`));
    }
    // Alle gleichzeitig: reservieren und sofort bestätigen
    const results = await Promise.all(people.map((p) => buy(p, id, t.id, 1)));
    const ok = results.filter((r) => r.status === 200).length;
    const soldOut = results.filter((r) => r.status === 409 && r.body.error === 'sold_out').length;
    assert.equal(ok, 20, `erfolgreich: ${ok}`);
    assert.equal(soldOut, 80, `Statuswerte: ${JSON.stringify(results.filter((r) => r.status !== 200 && r.body?.error !== 'sold_out').map((r) => [r.status, r.body?.error]))}`);
    const n = (await s.db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE activity_id = ? AND status IN ('valid','checked_in')").get(id)).n;
    const tt = await s.db.prepare('SELECT reserved_count, sold_count FROM ticket_types WHERE id = ?').get(t.id);
    assert.equal(n, 20); assert.equal(tt.sold_count, 20); assert.equal(tt.reserved_count, 0);
    // Zweite Welle mit doppelten Anfragen (gleiche Kennung) nach Storno von 5 Tickets: genau 5 neue
    const holders = results.map((r, i) => (r.status === 200 ? [people[i], r.body.order.tickets[0]] : null)).filter(Boolean);
    for (const [p, tk] of holders.slice(0, 5)) assert.equal((await p.post(`/api/tickets/${tk}/cancel`)).status, 200);
    const waiting = people.filter((_, i) => results[i].status !== 200).slice(0, 30);
    const wave = await Promise.all(waiting.flatMap((p) => { const k = key(); const body = { items: [{ typeId: t.id, quantity: 1 }], idempotencyKey: k }; return [p.post(`/api/events/${id}/ticket-orders`, body), p.post(`/api/events/${id}/ticket-orders`, body)]; }));
    const orders = new Set(wave.filter((r) => r.status === 200).map((r) => r.body.order.id));
    assert.equal(orders.size, 5, `neue Reservierungen: ${orders.size}`);
    const tt2 = await s.db.prepare('SELECT reserved_count, sold_count, quota FROM ticket_types WHERE id = ?').get(t.id);
    assert.equal(tt2.reserved_count + tt2.sold_count, 20);
    // Die Datenbank selbst verhindert Überverkauf
    await assert.rejects(async () => await s.db.prepare('UPDATE ticket_types SET sold_count = sold_count + 1 WHERE id = ?').run(t.id), /check constraint/);
  } finally { await s.stop(); }
});

test('Verkaufszeitraum, abgelaufene Reservierung, Freigabe des Kontingents', async () => {
  const ctx = await setup();
  const { s, gerd, monika } = ctx;
  let later;
  try {
    const id = await publicEvent(ctx);
    const future = await addType(gerd, id, { name: 'Vorverkauf ab 10.', quota: 5, salesStart: '2026-12-10T09:00' });
    const past = await addType(gerd, id, { name: 'Frühbucher', quota: 5, salesStart: '2026-12-01T09:00', salesEnd: '2026-12-05T09:00' });
    const now = await addType(gerd, id, { name: 'Eintritt', quota: 2, perOrderMax: 2 });
    const f = await buy(monika, id, future.id); assert.equal(f.status, 409); assert.match(f.body.message, /ab 10\.12/);
    const p = await buy(monika, id, past.id); assert.equal(p.status, 409); assert.match(p.body.message, /vorbei/);
    const pub = (await monika.get(`/api/events/${id}`)).body.event.ticketing.types;
    assert.equal(pub.find((x) => x.id === future.id).onSale, false);
    // Reservierung hält das Kontingent zurück …
    const rosa = await person(s, 'Rosa');
    const r = await rosa.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: now.id, quantity: 2 }], idempotencyKey: key() });
    assert.equal(r.status, 200);
    assert.equal((await buy(monika, id, now.id)).status, 409, 'alles reserviert');
    // … Freigabe durch die Person gibt es sofort zurück
    assert.equal((await rosa.post(`/api/ticket-orders/${r.body.order.id}/release`)).status, 200);
    assert.equal((await s.db.prepare('SELECT reserved_count FROM ticket_types WHERE id = ?').get(now.id)).reserved_count, 0);
    const r2 = await rosa.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: now.id, quantity: 2 }], idempotencyKey: key() });
    assert.equal(r2.status, 200);
    await s.stop();
    // 11 Minuten später: Reservierung abgelaufen, Bestätigung geht nicht mehr, Kontingent ist wieder frei
    later = await start({ dir: s.tmp, now: '2026-12-07T10:11' });
    const m2 = await login(later.base, 'monika@example.org');
    const b = await buy(m2, id, now.id, 1);
    assert.equal(b.status, 200, 'abgelaufene Reservierung gibt das Kontingent frei');
    assert.equal((await later.db.prepare('SELECT status FROM ticket_orders WHERE id = ?').get(r2.body.order.id)).status, 'expired');
    const actions = (await later.db.prepare('SELECT action FROM ticket_log WHERE activity_id = ? ORDER BY id').all(id)).map((x) => x.action);
    assert.ok(actions.includes('order_released') && actions.includes('order_expired'));
  } finally { if (later) await later.stop(); else await s.stop(); }
});

test('QR-Code und Einlass: gültig → eingelassen → bereits eingecheckt; manipulierte Codes; gleichzeitige Scans', async () => {
  const ctx = await setup();
  const { s, gerd, monika, team } = ctx;
  try {
    const id = await publicEvent(ctx);
    const t = await addType(gerd, id, { quota: 10 });
    const order = (await buy(monika, id, t.id, 2)).body.order;
    const [tk1, tk2] = order.tickets;
    const code = await codeOf(monika, tk1);
    // Nur der Prüfwert steht in der Datenbank
    const row = await s.db.prepare('SELECT token_hash FROM tickets WHERE id = ?').get(tk1);
    assert.notEqual(row.token_hash, code); assert.equal(row.token_hash.length, 64);
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE token_hash = ?').get(code)).n, 0);
    // QR-Bild nur für die Inhaberin, ohne personenbezogene Daten
    const qr = await fetch(`${s.base}/api/tickets/${tk1}/qr.svg`, { headers: { Cookie: monika.cookie } });
    assert.equal(qr.status, 200); assert.match(qr.headers.get('content-type'), /svg/); assert.match(qr.headers.get('cache-control'), /no-store/);
    const svg = await qr.text(); assert.match(svg, /<svg/); assert.doesNotMatch(svg, /Monika|example\.org/);
    const rosa = await person(s, 'Rosa');
    assert.equal((await rosa.get(`/api/tickets/${tk1}`)).status, 404, 'fremdes Ticket');
    assert.equal((await fetch(`${s.base}/api/tickets/${tk1}/qr.svg`, { headers: { Cookie: rosa.cookie } })).status, 404);
    assert.equal((await team.get(`/api/tickets/${tk1}`)).status, 404, 'auch das Team sieht keine fremden Tickets');
    // Einlass nur mit Rolle
    for (const c of [rosa, monika, team]) assert.equal((await c.post(`/api/events/${id}/checkin/admit`, { code })).status, 404);
    // Prüfen (ohne Einlass)
    const v = await gerd.post(`/api/events/${id}/checkin/verify`, { code: `CIRUNO-T1:${code}` });
    assert.equal(v.body.result, 'valid'); assert.equal(v.body.ticket.type, 'Eintritt'); assert.equal(v.body.ticket.holder, 'Monika');
    assert.doesNotMatch(JSON.stringify(v.body), /example\.org|Am Sportplatz/);
    // Manipulierte Codes: anderes Zeichen, erfundener Code, sichtbare Nummer, Ticket-ID
    const flipped = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
    for (const bad of [flipped, 'A'.repeat(32), tk1.slice(-6).toUpperCase(), tk1, '', 'x'.repeat(500), `CIRUNO-T1:${flipped}`]) {
      const r = await gerd.post(`/api/events/${id}/checkin/admit`, { code: bad });
      assert.equal(r.status, 200); assert.equal(r.body.result, 'invalid', bad); assert.equal(r.body.ticket, null);
    }
    // Code in Vierergruppen (Handeingabe) wird erkannt
    const grouped = code.match(/.{4}/g).join(' ').toLowerCase();
    assert.equal((await gerd.post(`/api/events/${id}/checkin/verify`, { code: grouped })).body.result, 'valid');
    // Zwei gleichzeitige Scans desselben Tickets: genau einer lässt ein
    const both = await Promise.all([gerd.post(`/api/events/${id}/checkin/admit`, { code }), gerd.post(`/api/events/${id}/checkin/admit`, { code })]);
    const results = both.map((r) => r.body.result).sort();
    assert.deepEqual(results, ['admitted', 'already_used'], JSON.stringify(both.map((r) => [r.status, r.body])));
    const third = await gerd.post(`/api/events/${id}/checkin/admit`, { code });
    assert.equal(third.body.result, 'already_used'); assert.ok(third.body.ticket.checkedInAt);
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM ticket_checkins WHERE ticket_id = ? AND result = 'admitted'").get(tk1)).n, 1);
    // Viele gleichzeitige Scans des zweiten Tickets: genau ein Einlass
    const code2 = await codeOf(monika, tk2);
    const many = await Promise.all(Array.from({ length: 10 }, () => gerd.post(`/api/events/${id}/checkin/admit`, { code: code2 })));
    assert.equal(many.filter((r) => r.body.result === 'admitted').length, 1);
    // Eingecheckt: kein Code mehr, nicht stornierbar, Datenbank verbietet Rückweg
    const after = (await monika.get(`/api/tickets/${tk1}`)).body.ticket;
    assert.equal(after.statusLabel, 'Eingecheckt'); assert.equal(after.code, undefined); assert.equal(after.canCancel, false);
    assert.equal((await monika.post(`/api/tickets/${tk1}/cancel`)).status, 409);
    await assert.rejects(async () => await s.db.prepare("UPDATE tickets SET status = 'valid', checked_in_at = NULL WHERE id = ?").run(tk1), /nicht mehr geändert/);
    await assert.rejects(async () => await s.db.prepare('DELETE FROM tickets WHERE id = ?').run(tk1), /nicht gelöscht/);
    await assert.rejects(async () => await s.db.prepare("INSERT INTO ticket_checkins (ticket_id, activity_id, result, created_at) VALUES (?, ?, 'admitted', now())").run(tk1, id), /duplicate key|unique/i);
    // Protokoll: Einlass mit Einlasskraft und Zeit
    const log = await s.db.prepare("SELECT scanned_by, result FROM ticket_checkins WHERE activity_id = ? AND result = 'admitted'").all(id);
    assert.equal(log.length, 2); assert.ok(log.every((l) => l.scanned_by));
    const summary = (await gerd.get(`/api/events/${id}/checkin`)).body;
    assert.equal(summary.issued, 2); assert.equal(summary.checkedIn, 2);
  } finally { await s.stop(); }
});

test('Storno: durch Person und Veranstaltung, Kontingent wird frei, abgesagte Veranstaltung macht Tickets ungültig', async () => {
  const ctx = await setup();
  const { s, gerd, monika } = ctx;
  try {
    const id = await publicEvent(ctx);
    const t = await addType(gerd, id, { quota: 3, perOrderMax: 3 });
    const mo = (await buy(monika, id, t.id, 2)).body.order;
    const rosa = await person(s, 'Rosa');
    const ro = (await buy(rosa, id, t.id, 1)).body.order;
    assert.equal((await buy(await person(s, 'Tom'), id, t.id, 1)).status, 409, 'voll');
    // Person storniert eigenes Ticket → Kontingent frei, Code ungültig
    const code = await codeOf(monika, mo.tickets[0]);
    const c = await monika.post(`/api/tickets/${mo.tickets[0]}/cancel`);
    assert.equal(c.status, 200); assert.equal(c.body.ticket.statusLabel, 'Storniert');
    assert.equal((await monika.post(`/api/tickets/${mo.tickets[0]}/cancel`)).status, 409);
    assert.equal((await rosa.post(`/api/tickets/${mo.tickets[0]}/cancel`)).status, 404, 'fremdes Ticket');
    assert.equal((await gerd.post(`/api/events/${id}/checkin/admit`, { code })).body.result, 'cancelled');
    assert.equal((await s.db.prepare('SELECT sold_count FROM ticket_types WHERE id = ?').get(t.id)).sold_count, 2);
    assert.equal((await buy(await person(s, 'Ute'), id, t.id, 1)).status, 200, 'frei gewordenes Ticket ist wieder buchbar');
    // Veranstaltung storniert mit Begründung
    assert.equal((await gerd.post(`/api/events/${id}/tickets/${ro.tickets[0]}/cancel`, { reason: 'x' })).status, 422);
    assert.equal((await monika.post(`/api/events/${id}/tickets/${ro.tickets[0]}/cancel`, { reason: 'Ich bin nicht berechtigt' })).status, 404);
    assert.equal((await gerd.post(`/api/events/${id}/tickets/${ro.tickets[0]}/cancel`, { reason: 'Doppelt angemeldet, bitte melden.' })).status, 200);
    const rn = (await rosa.get('/api/me/notifications')).body.notifications.find((n) => /storniert/.test(n.title));
    assert.match(rn.body, /Doppelt angemeldet/);
    const rt = (await rosa.get(`/api/tickets/${ro.tickets[0]}`)).body.ticket;
    assert.equal(rt.cancelledByOrganizer, true); assert.equal(rt.cancelReason, 'Doppelt angemeldet, bitte melden.');
    // Teilnehmerliste: nur Verwaltung; ohne Kontaktdaten
    const att = await gerd.get(`/api/events/${id}/attendees`);
    assert.equal(att.status, 200); assert.equal(att.body.attendees.length, 4);
    assert.doesNotMatch(JSON.stringify(att.body), /@example\.org|token|code/i);
    for (const c2 of [monika, rosa]) assert.equal((await c2.get(`/api/events/${id}/attendees`)).status, 404);
    const adm = (await gerd.get(`/api/events/${id}/tickets/admin`)).body.totals;
    assert.deepEqual([adm.quota, adm.issued, adm.cancelled, adm.available], [3, 2, 2, 1]);
    // Absage der Veranstaltung: gültige Tickets werden ungültig, Inhaber werden benachrichtigt
    const cancel = await gerd.post(`/api/events/${id}/cancel`, { reason: 'Unwetterwarnung für Samstag.' });
    assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
    const left = (await s.db.prepare("SELECT status, COUNT(*) AS n FROM tickets WHERE activity_id = ? GROUP BY status ORDER BY status").all(id)).map((r) => `${r.status}:${r.n}`);
    assert.deepEqual(left, ['cancelled:2', 'void:2']);
    const mt = (await monika.get(`/api/tickets/${mo.tickets[1]}`)).body.ticket;
    assert.equal(mt.statusLabel, 'Ungültig'); assert.match(mt.cancelReason, /Unwetter/); assert.equal(mt.code, undefined);
    assert.ok((await monika.get('/api/me/notifications')).body.notifications.some((n) => /abgesagt/i.test(n.title)));
    assert.equal((await gerd.post(`/api/events/${id}/checkin/admit`, { code: 'A'.repeat(32) })).status, 409, 'kein Einlass bei Absage');
    assert.ok((await s.db.prepare('SELECT status FROM ticket_types WHERE activity_id = ?').all(id)).every((r) => r.status === 'closed'));
  } finally { await s.stop(); }
});

test('Rollen je Veranstaltung: Einlasskraft, Administration, keine Rechte aus Community- oder Organisationsrollen', async () => {
  const ctx = await setup();
  const { s, gerd, monika, kultur, anon } = ctx;
  try {
    const id = await publicEvent(ctx);
    const t = await addType(gerd, id, { quota: 10 });
    const order = (await buy(monika, id, t.id, 1)).body.order;
    const code = await codeOf(monika, order.tickets[0]);
    // Nur die volle Verwaltung lädt ein
    assert.equal((await monika.post(`/api/events/${id}/staff-invites`, { role: 'admin' })).status, 404);
    const inv = await gerd.post(`/api/events/${id}/staff-invites`, { role: 'checkin', label: 'Kasse 1', days: 1 });
    assert.equal(inv.status, 200);
    const token = inv.body.link.split('/').pop();
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM event_staff_invites WHERE token_hash = ?').get(token)).n, 0, 'Link nur als Prüfwert gespeichert');
    assert.equal((await anon.post(`/api/event-staff-invites/${token}/accept`)).status, 401);
    const helfer = await person(s, 'Helga');
    assert.equal((await helfer.post(`/api/events/${id}/checkin/admit`, { code })).status, 404, 'vor der Einladung kein Einlass');
    const pre = await helfer.get(`/api/event-staff-invites/${token}`);
    assert.equal(pre.status, 200); assert.equal(pre.body.roleLabel, 'Einlasskraft');
    assert.equal((await helfer.post(`/api/event-staff-invites/${token}/accept`)).status, 200);
    assert.equal((await person(s, 'Zweite').then((c) => c.post(`/api/event-staff-invites/${token}/accept`))).status, 404, 'Link nur einmal nutzbar');
    // Einlasskraft: prüfen und einlassen, aber keine Liste, keine Ticketarten, keine Stornos, keine Einladungen
    assert.equal((await helfer.get(`/api/events/${id}/checkin`)).body.role, 'checkin');
    assert.equal((await helfer.post(`/api/events/${id}/checkin/admit`, { code })).body.result, 'admitted');
    assert.equal((await helfer.get(`/api/events/${id}/attendees`)).status, 404);
    assert.equal((await helfer.get(`/api/events/${id}/tickets/admin`)).status, 404);
    assert.equal((await helfer.post(`/api/events/${id}/ticket-types`, { name: 'Gratis', quota: 5 })).status, 404);
    assert.equal((await helfer.post(`/api/events/${id}/staff-invites`, { role: 'admin' })).status, 404, 'keine Selbsterhöhung');
    assert.equal((await helfer.post(`/api/events/${id}/tickets/${order.tickets[0]}/cancel`, { reason: 'Darf ich nicht' })).status, 404);
    assert.ok((await helfer.get('/api/me/event-staff')).body.events.some((e) => e.id === id && e.role === 'checkin'));
    // Administration: Ticketarten und Liste, aber keine Helfer verwalten
    const ai = await gerd.post(`/api/events/${id}/staff-invites`, { role: 'admin' });
    const admin = await person(s, 'Adam');
    assert.equal((await admin.post(`/api/event-staff-invites/${ai.body.link.split('/').pop()}/accept`)).status, 200);
    const adm = await admin.get(`/api/events/${id}/tickets/admin`);
    assert.equal(adm.status, 200); assert.equal(adm.body.role, 'admin'); assert.equal(adm.body.staff, null); assert.equal(adm.body.canManageStaff, false);
    assert.equal((await admin.get(`/api/events/${id}/attendees`)).status, 200);
    assert.equal((await admin.post(`/api/events/${id}/ticket-types`, { name: 'Ermäßigt', quota: 5 })).status, 200);
    assert.equal((await admin.post(`/api/events/${id}/staff-invites`, { role: 'checkin' })).status, 404);
    // Administration verwaltet die Veranstaltung selbst nicht (kein Bearbeiten, keine Absage)
    assert.equal((await put(admin, `/api/events/${id}`, FULL({ title: 'Gekapert' }))).status, 404);
    assert.equal((await admin.post(`/api/events/${id}/cancel`, { reason: 'Ich sage ab, weil ich es kann.' })).status, 404);
    // Entfernen: sofort ohne Rechte
    const uid = (await gerd.get(`/api/events/${id}/tickets/admin`)).body.staff.find((x) => x.name === 'Helga').userId;
    assert.equal((await gerd.post(`/api/events/${id}/staff/${uid}/remove`)).status, 200);
    assert.equal((await helfer.get(`/api/events/${id}/checkin`)).status, 404);
    // Widerrufener Link
    const inv3 = await gerd.post(`/api/events/${id}/staff-invites`, { role: 'checkin' });
    assert.equal((await gerd.post(`/api/events/${id}/staff-invites/${inv3.body.invite.id}/revoke`)).status, 200);
    assert.equal((await person(s, 'Spät').then((c) => c.post(`/api/event-staff-invites/${inv3.body.link.split('/').pop()}/accept`))).status, 404);
    // Andere Rollen geben keine Einlassrechte: Gemeinde-Verwaltung (anderer Mandant), Mitglied der Community, Team
    for (const c of [kultur, monika, ctx.team]) {
      assert.equal((await c.get(`/api/events/${id}/checkin`)).status, 404);
      assert.equal((await c.get(`/api/events/${id}/attendees`)).status, 404);
    }
    // Datenbank: niemand vergibt sich selbst eine Rolle
    const me = (await s.db.prepare("SELECT user_id FROM event_staff WHERE role = 'admin'").get()).user_id;
    await assert.rejects(async () => await s.db.prepare("INSERT INTO event_staff (activity_id, user_id, role, granted_by, created_at) VALUES (?, ?, 'admin', ?, now())").run(id, me, me), /check constraint|duplicate/i);
  } finally { await s.stop(); }
});

test('Mandantentrennung: Tickets und Einlass sind auf die eigene Veranstaltung begrenzt', async () => {
  const ctx = await setup();
  const { s, gerd, monika } = ctx;
  try {
    const a = await publicEvent(ctx, { title: 'Veranstaltung A' });
    const b = await publicEvent(ctx, { title: 'Veranstaltung B' });
    const ta = await addType(gerd, a, { quota: 5 }); const tb = await addType(gerd, b, { quota: 5 });
    // Einlasskraft nur für B
    const inv = await gerd.post(`/api/events/${b}/staff-invites`, { role: 'checkin' });
    const helfer = await person(s, 'Helga');
    await helfer.post(`/api/event-staff-invites/${inv.body.link.split('/').pop()}/accept`);
    const tkA = (await buy(monika, a, ta.id)).body.order.tickets[0];
    const codeA = await codeOf(monika, tkA);
    // Ticket von A am Eingang von B: „andere Veranstaltung“, ohne Angaben zur Person
    const r = await gerd.post(`/api/events/${b}/checkin/admit`, { code: codeA });
    assert.equal(r.body.result, 'wrong_event'); assert.equal(r.body.ticket, null);
    assert.equal((await helfer.post(`/api/events/${a}/checkin/admit`, { code: codeA })).status, 404, 'Einlasskraft von B hat bei A keine Rechte');
    assert.equal((await s.db.prepare('SELECT status FROM tickets WHERE id = ?').get(tkA)).status, 'valid');
    // Bestellung mit Ticketart einer anderen Veranstaltung
    const x = await monika.post(`/api/events/${a}/ticket-orders`, { items: [{ typeId: tb.id, quantity: 1 }], idempotencyKey: key() });
    assert.equal(x.status, 422);
    // Fremde Ticket-ID über eine andere Veranstaltung stornieren
    assert.equal((await gerd.post(`/api/events/${b}/tickets/${tkA}/cancel`, { reason: 'Falsche Veranstaltung' })).status, 404);
    // Datenbank verhindert falsche Zuordnungen auch bei direktem Schreiben
    const o = await s.db.prepare("SELECT id FROM ticket_orders WHERE activity_id = ? AND status = 'confirmed'").get(a);
    await assert.rejects(async () => await s.db.prepare('INSERT INTO ticket_order_items (order_id, ticket_type_id, quantity, unit_price_cents, line_total_cents) VALUES (?,?,1,0,0)').run(o.id, tb.id), /selben Veranstaltung|nicht zur Veranstaltung/);
    await assert.rejects(async () => await s.db.prepare("INSERT INTO ticket_checkins (ticket_id, activity_id, result, created_at) VALUES (?, ?, 'admitted', now())").run(tkA, b), /Einlass nur/);
    await assert.rejects(async () => await s.db.prepare('UPDATE tickets SET activity_id = ? WHERE id = ?').run(b, tkA), /unveränderlich|selben/);
  } finally { await s.stop(); }
});

test('Kostenpflichtig bleibt gesperrt, private Einladungen und Community-Veranstaltungen nur für Berechtigte', async () => {
  const ctx = await setup();
  const { s, gerd, monika, anon } = ctx;
  try {
    // Kostenpflichtige Veranstaltung: keine Ticketarten
    // (kostenpflichtige Veranstaltungen lassen sich ohnehin nicht einreichen; der Entwurf genügt)
    const paid = (await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, ...FULL({ pricing: 'paid', title: 'Konzert mit Eintritt', tickets: [{ name: 'Eintritt', price: 1500 }] }) })).body.event.id;
    const p = await gerd.post(`/api/events/${paid}/ticket-types`, { name: 'Eintritt', quota: 10 });
    assert.equal(p.status, 409, JSON.stringify(p.body)); assert.equal(p.body.error, 'payments_disabled');
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM ticket_orders WHERE status IN ('awaiting_payment','paid')").get()).n, 0);
    // Private Einladung: Tickets nur für eingeladene Gäste; Adresse nur mit Ticket
    const priv = await monika.post('/api/events', { kind: 'private', organizer: { type: 'user' }, ...FULL({ title: 'Spieleabend', place: { name: 'Bei Monika', address: 'Rosenweg 7, 54321 Musterstadt', district: 'Süd' }, publicVenue: false, visibility: 'invite' }) });
    const pid = priv.body.event.id;
    const pt = await addType(monika, pid, { quota: 4 });
    assert.equal((await monika.post(`/api/events/${pid}/publish`)).status, 200);
    const rosa = await person(s, 'Rosa');
    assert.equal((await rosa.post(`/api/events/${pid}/ticket-orders`, { items: [{ typeId: pt.id, quantity: 1 }], idempotencyKey: key() })).status, 404, 'nicht eingeladen');
    assert.equal((await anon.get(`/api/events/${pid}`)).status, 404);
    const inv = await monika.post(`/api/events/${pid}/invites`, {});
    assert.equal((await rosa.post(`/api/event-invites/${inv.body.invite.token}/accept`)).status, 200);
    const bought = await buy(rosa, pid, pt.id);
    assert.equal(bought.status, 200);
    const rt = (await rosa.get(`/api/tickets/${bought.body.order.tickets[0]}`)).body.ticket;
    assert.equal(rt.event.place.address, 'Rosenweg 7, 54321 Musterstadt');
    assert.equal((await gerd.get(`/api/events/${pid}/attendees`)).status, 404, 'Fremde sehen keine Gästeliste');
    // Chat der Veranstaltung: Ticketinhaber gehören dazu
    assert.equal((await monika.post(`/api/events/${pid}/chat`, { enabled: true })).status, 200);
    const chats = (await rosa.get('/api/chats')).body;
    assert.ok(JSON.stringify(chats).includes(pid), 'Ticketinhaberin sieht den Veranstaltungschat');
    // Community-Veranstaltung: nur Mitglieder bestellen
    const cev = await gerd.post('/api/events', { kind: 'community', organizer: { type: 'community', id: 'c-wanderfreunde' }, ...FULL({ title: 'Mitgliederwanderung', visibility: 'community' }) });
    const cid = cev.body.event.id;
    const ct = await addType(gerd, cid, { quota: 10 });
    assert.equal((await gerd.post(`/api/events/${cid}/publish`)).status, 200);
    const fremd = await person(s, 'Fremd');
    assert.equal((await buy(fremd, cid, ct.id)).status, 404);
    // Anmeldungen und Tickets schließen sich aus
    const reg = await publicEvent(ctx, { title: 'Mit Anmeldung' });
    assert.equal((await monika.post(`/api/events/${reg}/register`)).status, 200);
    const blocked = await gerd.post(`/api/events/${reg}/ticket-types`, { name: 'Eintritt', quota: 10 });
    assert.equal(blocked.status, 409); assert.equal(blocked.body.error, 'has_bookings');
  } finally { await s.stop(); }
});

test('Einlass bei Netzproblemen: Wiederholung mit derselben Scan-ID lässt nie doppelt ein, Nachfragen nach dem letzten Scan', async () => {
  const ctx = await setup();
  const { s, gerd, monika } = ctx;
  try {
    const id = await publicEvent(ctx);
    const t = await addType(gerd, id, { quota: 10 });
    const [tk1, tk2, tk3] = (await buy(monika, id, t.id, 3)).body.order.tickets;
    const code = await codeOf(monika, tk1);
    const sid = randomUUID();
    // Antwort geht "verloren": das Gerät fragt mit der Scan-ID nach, bevor es erneut sendet
    assert.deepEqual((await gerd.get(`/api/events/${id}/checkin/scans/${sid}`)).body, { found: false, scanId: sid }, 'noch nicht verarbeitet');
    const first = await gerd.post(`/api/events/${id}/checkin/admit`, { code, scanId: sid });
    assert.equal(first.body.result, 'admitted'); assert.equal(first.body.scanId, sid); assert.equal(first.body.replayed, undefined);
    const asked = (await gerd.get(`/api/events/${id}/checkin/scans/${sid}`)).body;
    assert.equal(asked.found, true); assert.equal(asked.result, 'admitted'); assert.equal(asked.replayed, true); assert.equal(asked.ticket.holder, 'Monika');
    // Erneutes Senden mit derselben Scan-ID: dasselbe Ergebnis, kein zweiter Protokolleintrag
    const again = await gerd.post(`/api/events/${id}/checkin/admit`, { code, scanId: sid });
    assert.equal(again.body.result, 'admitted'); assert.equal(again.body.replayed, true);
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM ticket_checkins WHERE client_scan_id = ?').get(sid)).n, 1);
    // Kopie des Tickets (neuer Scan, neue ID): bereits eingecheckt
    assert.equal((await gerd.post(`/api/events/${id}/checkin/admit`, { code, scanId: randomUUID() })).body.result, 'already_used');
    assert.equal((await gerd.post(`/api/events/${id}/checkin/admit`, { code })).body.result, 'already_used', 'ohne Scan-ID wie bisher');
    // Scan-ID mit anderem Code wiederverwendet: liefert das ursprüngliche Ergebnis, lässt das andere Ticket NICHT ein
    const code2 = await codeOf(monika, tk2);
    const reused = await gerd.post(`/api/events/${id}/checkin/admit`, { code: code2, scanId: sid });
    assert.equal(reused.body.replayed, true); assert.equal((await monika.get(`/api/tickets/${tk2}`)).body.ticket.statusLabel, 'Gültig');
    // Viele gleichzeitige Wiederholungen mit derselben Scan-ID: genau ein Einlass, alle melden "eingelassen"
    const sid2 = randomUUID();
    const burst = await Promise.all(Array.from({ length: 12 }, () => gerd.post(`/api/events/${id}/checkin/admit`, { code: code2, scanId: sid2 })));
    assert.ok(burst.every((r) => r.status === 200 && r.body.result === 'admitted'), JSON.stringify(burst.map((r) => [r.status, r.body.result, r.body.error])));
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM ticket_checkins WHERE ticket_id = ? AND result = 'admitted'").get(tk2)).n, 1);
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM ticket_checkins WHERE client_scan_id = ?').get(sid2)).n, 1);
    // Gleichzeitig mit verschiedenen Scan-IDs (zwei Geräte): genau einer lässt ein
    const code3 = await codeOf(monika, tk3);
    const two = await Promise.all(Array.from({ length: 8 }, () => gerd.post(`/api/events/${id}/checkin/admit`, { code: code3, scanId: randomUUID() })));
    assert.equal(two.filter((r) => r.body.result === 'admitted').length, 1); assert.equal(two.filter((r) => r.body.result === 'already_used').length, 7);
    // Abgelehnter Versuch ist ebenfalls wiederholbar
    const sid3 = randomUUID();
    assert.equal((await gerd.post(`/api/events/${id}/checkin/admit`, { code: 'A'.repeat(32), scanId: sid3 })).body.result, 'invalid');
    const rep = await gerd.post(`/api/events/${id}/checkin/admit`, { code: 'A'.repeat(32), scanId: sid3 });
    assert.equal(rep.body.result, 'invalid'); assert.equal(rep.body.replayed, true);
    // Letzter Scan dieser Person
    const last = (await gerd.get(`/api/events/${id}/checkin/last`)).body;
    assert.equal(last.found, true); assert.equal(last.result, 'invalid'); assert.equal(last.scanId, sid3);
    // Eingaben prüfen; fremde Scan-IDs und fremde Personen
    for (const bad of ['kurz', 'x'.repeat(65), '<script>alert(1)</script>-abcdefgh', 42]) assert.equal((await gerd.post(`/api/events/${id}/checkin/admit`, { code, scanId: bad })).status, 422, String(bad));
    assert.equal((await gerd.get(`/api/events/${id}/checkin/scans/kurz`)).status, 422);
    assert.equal((await monika.get(`/api/events/${id}/checkin/scans/${sid}`)).status, 404, 'Ticketinhaberin hat keinen Einlasszugang');
    assert.equal((await monika.get(`/api/events/${id}/checkin/last`)).status, 404);
    const rosa = await person(s, 'Rosa');
    assert.equal((await rosa.get(`/api/events/${id}/checkin/scans/${sid}`)).status, 404);
    const other = await publicEvent(ctx, { title: 'Andere Veranstaltung' });
    assert.equal((await gerd.get(`/api/events/${other}/checkin/scans/${sid}`)).body.found, false, 'Scan einer anderen Veranstaltung ist dort unsichtbar');
    const ot = await addType(gerd, other, { quota: 5 });
    const [otk] = (await buy(monika, other, ot.id, 1)).body.order.tickets;
    const cross = await gerd.post(`/api/events/${other}/checkin/admit`, { code: await codeOf(monika, otk), scanId: sid });
    assert.equal(cross.status, 409); assert.equal(cross.body.error, 'scan_id_reused');
    assert.equal((await monika.get(`/api/tickets/${otk}`)).body.ticket.statusLabel, 'Gültig', 'nichts eingelassen');
    assert.equal((await gerd.get(`/api/events/${other}/checkin/last`)).body.found, false);
  } finally { await s.stop(); }
});

test('Weitergabe: einmaliger Link, neuer Code, alter Code ungültig; gleichzeitige Annahme; Grenzen und Rechte', async () => {
  const ctx = await setup();
  const { s, gerd, monika, anon, team } = ctx;
  let later;
  try {
    const id = await publicEvent(ctx);
    const closed = await addType(gerd, id, { name: 'Nicht übertragbar', quota: 5 });
    const t = await addType(gerd, id, { name: 'Übertragbar', quota: 10, perOrderMax: 2, transferable: true });
    assert.equal(t.transferable, true); assert.equal(closed.transferable, false, 'Standard: keine Weitergabe');
    const [tkClosed] = (await buy(monika, id, closed.id)).body.order.tickets;
    assert.equal((await monika.get(`/api/tickets/${tkClosed}`)).body.ticket.canTransfer, false);
    assert.equal((await monika.post(`/api/tickets/${tkClosed}/transfer`)).status, 409);

    const [tk, tk2] = (await buy(monika, id, t.id, 2)).body.order.tickets;
    const oldCode = await codeOf(monika, tk);
    assert.equal((await monika.get(`/api/tickets/${tk}`)).body.ticket.canTransfer, true);
    // Nur die Inhaberin kann weitergeben
    const rosa = await person(s, 'Rosa');
    assert.equal((await rosa.post(`/api/tickets/${tk}/transfer`)).status, 404);
    assert.equal((await anon.post(`/api/tickets/${tk}/transfer`)).status, 401);
    const off = await monika.post(`/api/tickets/${tk}/transfer`);
    assert.equal(off.status, 200, JSON.stringify(off.body));
    const token = off.body.link.split('/').pop();
    assert.equal(token.length, 32);
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM ticket_transfers WHERE token_hash = ?').get(token)).n, 0, 'nur der Prüfwert wird gespeichert');
    assert.equal((await monika.post(`/api/tickets/${tk}/transfer`)).status, 409, 'nur ein offenes Angebot je Ticket');
    assert.ok((await monika.get(`/api/tickets/${tk}`)).body.ticket.transfer.open);
    // Vorschau: auch ohne Anmeldung, ohne Anschrift und ohne Kontaktdaten
    const pv = await anon.get(`/api/ticket-transfers/${token}`);
    assert.equal(pv.status, 200); assert.equal(pv.body.state, 'open'); assert.equal(pv.body.type, 'Übertragbar');
    assert.doesNotMatch(JSON.stringify(pv.body), /Am Sportplatz|example\.org|token|code/i);
    assert.equal((await anon.get('/api/ticket-transfers/xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx')).status, 404);
    assert.equal((await anon.get('/api/ticket-transfers/kurz')).status, 404);
    assert.equal((await anon.post(`/api/ticket-transfers/${token}/accept`)).status, 401);
    const selfAcc = await monika.post(`/api/ticket-transfers/${token}/accept`);
    assert.equal(selfAcc.status, 409); assert.equal(selfAcc.body.error, 'own_offer', 'nicht an sich selbst');

    // Zehn Personen nehmen gleichzeitig an: genau eine bekommt das Ticket
    const people = []; for (const n of ['Anna', 'Bert', 'Carla', 'Dirk', 'Ella', 'Fritz', 'Greta', 'Hanno', 'Ida', 'Jonas']) people.push(await person(s, n));
    const res = await Promise.all(people.map((c) => c.post(`/api/ticket-transfers/${token}/accept`)));
    const won = res.filter((r) => r.status === 200);
    assert.equal(won.length, 1, res.map((r) => r.status).join(','));
    assert.ok(res.filter((r) => r.status !== 200).every((r) => r.status === 409 && r.body.error === 'offer_accepted'));
    const winner = people[res.indexOf(won[0])];
    // Erneute Annahme durch dieselbe Person: wiederholbar ohne Wirkung
    const again = await winner.post(`/api/ticket-transfers/${token}/accept`);
    assert.equal(again.status, 200); assert.equal(again.body.repeated, true);
    // Neuer Inhaber, neuer Code; die frühere Inhaberin sieht das Ticket nicht mehr
    const newCode = await codeOf(winner, tk);
    assert.ok(newCode && newCode !== oldCode);
    assert.equal((await monika.get(`/api/tickets/${tk}`)).status, 404);
    assert.ok(!(await monika.get('/api/me/tickets')).body.upcoming.some((x) => x.id === tk));
    assert.equal((await monika.post(`/api/tickets/${tk}/cancel`)).status, 404, 'frühere Inhaberin kann nicht mehr stornieren');
    // Alter Code (auch als Bildschirmfoto) ist ungültig, neuer Code lässt ein
    assert.equal((await gerd.post(`/api/events/${id}/checkin/verify`, { code: oldCode })).body.result, 'invalid');
    assert.equal((await gerd.post(`/api/events/${id}/checkin/admit`, { code: oldCode })).body.result, 'invalid');
    assert.equal((await gerd.post(`/api/events/${id}/checkin/verify`, { code: newCode })).body.result, 'valid');
    // Teilnehmerliste zeigt den neuen Namen; Zähler unverändert (kein zusätzliches Ticket)
    const att = (await gerd.get(`/api/events/${id}/attendees`)).body.attendees.find((a) => a.ticketId === tk);
    assert.equal(att.name, (await winner.get('/api/me')).body.user?.displayName ?? att.name); assert.notEqual(att.name, 'Monika');
    const tt = await s.db.prepare('SELECT sold_count FROM ticket_types WHERE id = ?').get(t.id);
    assert.equal(tt.sold_count, 2);
    const actions = (await s.db.prepare('SELECT action, actor_role FROM ticket_log WHERE ticket_id = ? ORDER BY id').all(tk)).map((x) => x.action);
    assert.deepEqual(actions.filter((a) => a.startsWith('transfer_')), ['transfer_offered', 'transfer_accepted']);
    // Frühere Inhaberin und neue Person wurden benachrichtigt (Postfach)
    const nm = (await monika.get('/api/me/notifications')).body.notifications;
    assert.ok(nm.some((n) => /^Ticket weitergegeben/.test(n.title) && /QR-Code ist damit ungültig/.test(n.body)));
    assert.ok(nm.every((n) => !/@/.test(n.body)), 'keine E-Mail-Adressen im Postfach');
    assert.ok((await winner.get('/api/me/notifications')).body.notifications.some((n) => n.link === `#/tickets/${tk}`));
    // Die Datenbank selbst verbietet einen Inhaberwechsel ohne neuen Code
    const other = (await s.db.prepare('SELECT holder_user_id FROM tickets WHERE id = ?').get(tk)).holder_user_id;
    await assert.rejects(s.db.prepare('UPDATE tickets SET holder_user_id = ? WHERE id = ?').run(other, tk2), /neuen Code/);
    await assert.rejects(s.db.prepare("UPDATE tickets SET code_version = code_version + 1, token_hash = repeat('a', 64) WHERE id = ?").run(tk2), /unveränderlich/);
    // Team oder andere sehen das Angebot nicht über die Ticketansicht
    assert.equal((await team.get(`/api/tickets/${tk}`)).status, 404);

    // Grenze je Person: wer schon 2 hat, bekommt kein drittes; Weitergeben öffnet kein Hamstern
    const off2 = await monika.post(`/api/tickets/${tk2}/transfer`);
    const tok2 = off2.body.link.split('/').pop();
    const full = await person(s, 'Voll');
    assert.equal((await buy(full, id, t.id, 2)).status, 200);
    const lim = await full.post(`/api/ticket-transfers/${tok2}/accept`);
    assert.equal(lim.status, 409); assert.equal(lim.body.error, 'per_person');
    const hoard = await buy(monika, id, t.id, 1);
    assert.equal(hoard.status, 409, 'Monika hat 2 bestellt (eins weitergegeben) und darf nicht nachkaufen');
    // Zurückziehen: Link ist danach wertlos
    assert.equal((await monika.post(`/api/tickets/${tk2}/transfer/cancel`)).status, 200);
    assert.equal((await monika.post(`/api/tickets/${tk2}/transfer/cancel`)).status, 409);
    const gone = await rosa.post(`/api/ticket-transfers/${tok2}/accept`);
    assert.equal(gone.status, 409); assert.equal(gone.body.error, 'offer_cancelled');
    assert.equal((await anon.get(`/api/ticket-transfers/${tok2}`)).body.state, 'cancelled');
    // Storno beendet ein offenes Angebot
    const tok3 = (await monika.post(`/api/tickets/${tk2}/transfer`)).body.link.split('/').pop();
    assert.equal((await monika.post(`/api/tickets/${tk2}/cancel`)).status, 200);
    assert.equal((await rosa.post(`/api/ticket-transfers/${tok3}/accept`)).status, 409);
    // Eingelassenes Ticket: Angebot wird bei der Annahme hinfällig
    const [tk4] = (await buy(rosa, id, t.id, 1)).body.order.tickets;
    const tok4 = (await rosa.post(`/api/tickets/${tk4}/transfer`)).body.link.split('/').pop();
    assert.equal((await gerd.post(`/api/events/${id}/checkin/admit`, { code: await codeOf(rosa, tk4) })).body.result, 'admitted');
    const late = await people[0].post(`/api/ticket-transfers/${tok4}/accept`);
    assert.equal(late.status, 409); assert.equal(late.body.error, 'offer_cancelled');
    assert.equal((await s.db.prepare('SELECT status FROM ticket_transfers WHERE token_hash = encode(sha256(?::bytea), \'hex\')').get(tok4)).status, 'cancelled');
    // Veranstaltung schaltet Weitergabe ab: offene Angebote enden
    const [tk5] = (await buy(people[1], id, t.id, 1)).body.order.tickets;
    const tok5 = (await people[1].post(`/api/tickets/${tk5}/transfer`)).body.link.split('/').pop();
    assert.equal((await put(gerd, `/api/events/${id}/ticket-types/${t.id}`, { name: 'Übertragbar', quota: 10, perOrderMax: 2, transferable: false })).status, 200);
    assert.equal((await anon.get(`/api/ticket-transfers/${tok5}`)).body.state, 'cancelled');
    assert.equal((await people[1].post(`/api/tickets/${tk5}/transfer`)).status, 409);
    // Ablauf: Link gilt höchstens 48 Stunden bzw. bis Beginn
    assert.equal((await put(gerd, `/api/events/${id}/ticket-types/${t.id}`, { name: 'Übertragbar', quota: 10, perOrderMax: 2, transferable: true })).status, 200);
    const off6 = await people[1].post(`/api/tickets/${tk5}/transfer`);
    assert.equal(off6.status, 200);
    assert.ok(new Date(off6.body.expiresAt) <= new Date('2026-12-09T10:00:00Z'));
    const tok6 = off6.body.link.split('/').pop();
    await s.stop();
    later = await start({ dir: s.tmp, now: '2026-12-09T12:00' });
    const p2 = await login(later.base, 'gerd@example.org');
    const ex = await p2.post(`/api/ticket-transfers/${tok6}/accept`);
    assert.equal(ex.status, 409); assert.equal(ex.body.error, 'offer_expired');
    assert.equal((await later.db.prepare('SELECT status FROM ticket_transfers WHERE token_hash = encode(sha256(?::bytea), \'hex\')').get(tok6)).status, 'expired', 'Ablauf wird gespeichert');
  } finally { if (later) await later.stop(); else await s.stop(); }
});

test('Konto löschen: gültige Tickets werden storniert (Platz frei, alter Code lässt nicht ein), Reservierungen und Weitergabe-Links enden', async () => {
  const ctx = await setup();
  const { s, gerd } = ctx;
  try {
    const id = await publicEvent(ctx);
    const t = await addType(gerd, id, { quota: 3, perOrderMax: 3, transferable: true });
    const rosa = await person(s, 'Rosa');
    const [tk1, tk2] = (await buy(rosa, id, t.id, 2)).body.order.tickets;
    const code1 = await codeOf(rosa, tk1);
    const tok = (await rosa.post(`/api/tickets/${tk2}/transfer`)).body.link.split('/').pop();
    const res = await rosa.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: t.id, quantity: 1 }], idempotencyKey: key() });
    assert.equal(res.status, 200);
    let tt = await s.db.prepare('SELECT reserved_count, sold_count FROM ticket_types WHERE id = ?').get(t.id);
    assert.deepEqual([tt.reserved_count, tt.sold_count], [1, 2]);
    assert.equal((await rosa.post('/api/me/delete', { confirm: true })).status, 200);
    tt = await s.db.prepare('SELECT reserved_count, sold_count FROM ticket_types WHERE id = ?').get(t.id);
    assert.deepEqual([tt.reserved_count, tt.sold_count], [0, 0], 'Kontingent ist wieder frei');
    const rows = await s.db.prepare('SELECT status, holder_user_id, cancel_reason FROM tickets WHERE id = ANY(?::text[]) ORDER BY id').all([tk1, tk2]);
    assert.ok(rows.every((r) => r.status === 'cancelled' && r.holder_user_id === null && r.cancel_reason === 'Konto gelöscht'));
    assert.equal((await gerd.post(`/api/events/${id}/checkin/admit`, { code: code1 })).body.result, 'cancelled', 'gespeicherter QR-Code lässt nicht mehr ein');
    const other = await person(s, 'Otto');
    assert.equal((await other.post(`/api/ticket-transfers/${tok}/accept`)).status, 409, 'Weitergabe-Link ist beendet');
    assert.equal((await buy(other, id, t.id, 3)).status, 200, 'alle 3 Plätze wieder buchbar');
    // Keine Namen der gelöschten Person in der Teilnehmerliste
    const att = (await gerd.get(`/api/events/${id}/attendees`)).body.attendees;
    assert.ok(att.filter((a) => [tk1, tk2].includes(a.ticketId)).every((a) => a.name === 'gelöschtes Konto'));
  } finally { await s.stop(); }
});
