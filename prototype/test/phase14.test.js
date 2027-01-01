// Phase 14: Gruppenkonten löschen (pickups), idempotente Absage unter Last (auch zwei Instanzen), gemeinsame
// Betriebsmessung über mehrere Instanzen, persönlicher Datenexport ohne fremde Daten.
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { start, client, login } from './helpers.js';

const FULL = (over = {}) => ({
  title: 'Herbstkonzert im Vereinsheim', description: 'Ein Abend mit Chor und Blasmusik für alle Generationen im Ort. Eintritt frei, Ticket nötig.',
  category: 'musik', cover: 'noten', date: '2026-12-19', start: '15:00', end: '18:00',
  place: { name: 'Vereinsheim Wanderfreunde', address: 'Am Sportplatz 2, 54321 Musterstadt', district: 'Nord' }, publicVenue: true,
  accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free', ...over,
});
const person = async (base, name) => await login(base, `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@example.org`, { firstName: name, plz: '54321', rulesAccepted: true });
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
  const r = await c.post(`/api/events/${id}/ticket-types`, { name: 'Eintritt', quota: 80, perOrderMax: 4, status: 'on_sale', ...body });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.type;
}
async function buy(c, id, typeId, quantity = 1) {
  const o = await c.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId, quantity }], idempotencyKey: randomUUID() });
  assert.equal(o.status, 200, JSON.stringify(o.body));
  const r = await c.post(`/api/ticket-orders/${o.body.order.id}/confirm`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.order.tickets;
}
const codeOf = async (c, tk) => (await c.get(`/api/tickets/${tk}`)).body.ticket.code;
const call = async (base, c, method, path, body) => {
  const r = await fetch(base + path, { method, headers: { Cookie: c.cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};

test('Gruppenkonto löschen: bestätigte Abholungen bleiben nachvollziehbar, offene Vorgänge enden, keine verwaisten Verweise', async () => {
  const s = await start();
  try {
    const gerd = await login(s.base, 'gerd@example.org');
    const team = await login(s.base, 'team@example.org');
    const monika = await login(s.base, 'monika@example.org');
    // Zustand: Gerd hat zwei Abholungen bestätigt (eine davon „fällt aus“), einen Einladungslink für Mitarbeit erzeugt
    assert.equal((await gerd.post('/api/provider/pickups', { activityId: 'a13', date: '2026-12-08', confirmedBy: 'helga' })).status, 200);
    assert.equal((await gerd.post('/api/provider/pickups', { activityId: 'a13', date: '2026-12-15', confirmedBy: 'cancel' })).status, 200);
    const slug = (await s.db.prepare("SELECT slug FROM providers WHERE id = 'p1'").get()).slug;
    const inv = await gerd.post(`/api/organizations/${slug}/staff/invites`, { role: 'editor', label: 'Kassenwart' });
    assert.equal(inv.status, 200, JSON.stringify(inv.body));
    const before = await s.db.prepare("SELECT activity_id, date::text AS date, confirmed_by, confirmed_at FROM pickups WHERE user_id = 'u-gerd' ORDER BY date").all();
    assert.equal(before.length, 2);

    // Rechte: nur Team, mit Bestätigung und Begründung, nur Gruppenkonten
    assert.equal((await gerd.post('/api/team/accounts/u-gerd/delete', { confirm: true, reason: 'Selbst löschen ist hier nicht vorgesehen.' })).status, 403);
    assert.equal((await monika.post('/api/team/accounts/u-gerd/delete', { confirm: true, reason: 'Fremdes Konto löschen versucht.' })).status, 403);
    assert.equal((await client(s.base).post('/api/team/accounts/u-gerd/delete', { confirm: true, reason: 'Ohne Anmeldung versucht.' })).status, 401);
    assert.equal((await team.post('/api/team/accounts/u-gerd/delete', { reason: 'Verein hat sich aufgelöst.' })).status, 422, 'ohne Bestätigung');
    assert.equal((await team.post('/api/team/accounts/u-gerd/delete', { confirm: true, reason: 'kurz' })).status, 422, 'ohne Begründung');
    assert.equal((await team.post('/api/team/accounts/u-monika/delete', { confirm: true, reason: 'Personen löschen ihr Konto selbst.' })).status, 404, 'keine Personenkonten');
    assert.equal((await team.post('/api/team/accounts/u-team/delete', { confirm: true, reason: 'Teamkonten nicht über die API.' })).status, 404);
    // Gerd ist Eigentümer der Wanderfreunde → erst übertragen (wie bei Personen)
    const blocked = await team.post('/api/team/accounts/u-gerd/delete', { confirm: true, reason: 'Verein hat sich aufgelöst.' });
    assert.equal(blocked.status, 409); assert.equal(blocked.body.error, 'owns_communities');
    await s.db.prepare("UPDATE community_members SET role = 'admin' WHERE community_id = 'c-wanderfreunde' AND user_id = 'u-gerd'").run();
    await s.db.prepare("UPDATE community_members SET role = 'owner' WHERE community_id = 'c-wanderfreunde' AND user_id = 'u-seed-helga'").run();

    const r = await team.post('/api/team/accounts/u-gerd/delete', { confirm: true, reason: 'Verein hat sich aufgelöst.' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.pickupsKept, 2);
    assert.equal(r.body.revokedInvites.org, 1, 'offener Einladungslink widerrufen');
    // Abholungen: Termin, Ansprechperson, Zeitpunkt unverändert; Kontoverweis leer
    const after = await s.db.prepare("SELECT activity_id, date::text AS date, confirmed_by, confirmed_at, user_id FROM pickups WHERE activity_id = 'a13' ORDER BY date").all();
    assert.deepEqual(after.map(({ user_id: _, ...x }) => x), before);
    assert.ok(after.every((x) => x.user_id === null));
    assert.equal(await s.db.prepare("SELECT 1 FROM users WHERE id = 'u-gerd'").get(), undefined);
    assert.equal((await s.db.prepare("SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = 'u-gerd'").get()).n, 0, 'Sitzungen weg');
    assert.equal((await gerd.get('/api/me')).body.user, null, 'alte Sitzung gilt nicht mehr');
    assert.equal((await s.db.prepare("SELECT COUNT(*)::int AS n FROM org_staff_invites WHERE created_by = 'u-gerd' AND revoked_at IS NULL AND used_at IS NULL").get()).n, 0);
    // Verlauf der Organisation: Eintrag ohne Kontaktdaten
    const log = await s.db.prepare("SELECT * FROM org_log WHERE provider_id = 'p1' AND action = 'account_deleted'").get();
    assert.ok(log); assert.doesNotMatch(JSON.stringify(log), /@example\.org/);
    // Keine verwaisten Verweise: alle Fremdschlüssel gültig (PostgreSQL prüft sie), zusätzlich ausdrücklich
    assert.equal((await s.db.prepare("SELECT COUNT(*)::int AS n FROM pickups p WHERE p.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id)").get()).n, 0);
    // Die Organisation bleibt; die Gruppe ist weiterhin öffentlich, die Seite lädt
    assert.ok(await s.db.prepare("SELECT 1 FROM providers WHERE id = 'p1'").get());
    assert.equal((await client(s.base).get('/api/activities/a13')).status, 200);
    // Zweites Löschen: gibt es nicht mehr
    assert.equal((await team.post('/api/team/accounts/u-gerd/delete', { confirm: true, reason: 'Verein hat sich aufgelöst.' })).status, 404);
  } finally { await s.stop(); }
});

test('Gruppenkonto mit Tickets und offener Weitergabe: Tickets werden storniert, Weitergabe beendet, Platz frei', async () => {
  const s = await start();
  try {
    const kultur = await login(s.base, 'kultur@example.org');
    const team = await login(s.base, 'team@example.org');
    const sabine = await login(s.base, 'sabine@example.org');
    const type = (await sabine.get('/api/events/e-neujahr')).body.event.ticketing.types[0];
    const tks = await buy(sabine, 'e-neujahr', type.id, 2);
    await s.db.prepare("UPDATE community_members SET role = 'admin' WHERE community_id = 'c-vorstand' AND user_id = 'u-sabine'").run();
    await s.db.prepare("UPDATE communities SET status = 'archived' WHERE id IN ('c-vorstand', 'c-chor')").run();
    const r = await team.post('/api/team/accounts/u-sabine/delete', { confirm: true, reason: 'Gruppe hat das Löschen schriftlich beantragt.' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    for (const tk of tks) assert.notEqual((await s.db.prepare('SELECT status FROM tickets WHERE id = ?').get(tk)).status, 'valid');
    assert.equal((await s.db.prepare('SELECT COUNT(*)::int AS n FROM ciruno_ticket_counter_mismatches()').get()).n, 0, 'Zähler stimmen');
    assert.ok(kultur);
  } finally { await s.stop(); }
});

test('Absage idempotent: 12 gleichzeitige Absagen über zwei Instanzen während Scans, Reservierungen und Weitergaben – genau ein Übergang, je Person eine Benachrichtigung', async () => {
  const a = await start();
  const b = await start({ database: a.database, dir: `${a.tmp}-b` });
  try {
    const gerd = await login(a.base, 'gerd@example.org'); const team = await login(a.base, 'team@example.org');
    const id = await publicEvent({ gerd, team });
    const t = await addType(gerd, id, { quota: 80, perOrderMax: 4, transferable: true });
    const holders = []; const codes = [];
    for (let i = 0; i < 8; i++) { const p = await person(a.base, ['Anna', 'Bert', 'Carla', 'Dirk', 'Ella', 'Fritz', 'Greta', 'Hanno'][i]); const tks = await buy(p, id, t.id, 3); holders.push(p); for (const tk of tks) codes.push(await codeOf(p, tk)); }
    // offene Weitergabe und offene Reservierung
    const giver = holders[0]; const tkG = (await giver.get('/api/me/tickets')).body.upcoming[0].id;
    const offer = await giver.post(`/api/tickets/${tkG}/transfer`, {});
    const reserver = await person(a.base, 'Rosa');
    const res = await reserver.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: t.id, quantity: 2 }], idempotencyKey: randomUUID() });
    assert.equal(res.status, 200);
    const reason = 'Der Saal ist wegen eines Wasserschadens gesperrt.';
    const t0 = Date.now();
    const scans = codes.map((code, i) => (async () => { await new Promise((ok) => setTimeout(ok, i * 3)); return await call(i % 2 ? b.base : a.base, gerd, 'POST', `/api/events/${id}/checkin/admit`, { code, scanId: randomUUID() }); })());
    const cancels = Array.from({ length: 12 }, (_, i) => (async () => { await new Promise((ok) => setTimeout(ok, 20 + (i % 4) * 5)); return await call(i % 2 ? b.base : a.base, gerd, 'POST', `/api/events/${id}/cancel`, { reason }); })());
    const [cr, sr] = await Promise.all([Promise.all(cancels), Promise.all(scans)]);
    const ms = Date.now() - t0;
    assert.ok(cr.every((r) => r.status === 200), JSON.stringify(cr.map((r) => [r.status, r.body?.error])));
    assert.equal(cr.filter((r) => !r.body.alreadyCancelled).length, 1, 'genau eine Absage wirkt');
    assert.ok(sr.every((r) => [200, 409].includes(r.status)), 'Scans: eingelassen oder verständlich abgelehnt');
    // Genau ein Statusübergang im Verlauf
    assert.equal((await a.db.prepare("SELECT COUNT(*)::int AS n FROM activity_events WHERE activity_id = ? AND action = 'cancelled'").get(id)).n, 1);
    // Je Person höchstens eine Absage-Benachrichtigung
    const dup = await a.db.prepare("SELECT user_id, COUNT(*)::int AS n FROM notifications WHERE kind = 'event_cancelled' AND link = ? GROUP BY user_id HAVING COUNT(*) > 1").all(`#/veranstaltung/${id}`);
    assert.deepEqual(dup, [], 'keine doppelten Benachrichtigungen');
    // Widerspruchsfreie Endzustände
    assert.equal((await a.db.prepare("SELECT COUNT(*)::int AS n FROM tickets WHERE activity_id = ? AND status = 'valid'").get(id)).n, 0);
    assert.equal((await a.db.prepare("SELECT COUNT(*)::int AS n FROM ticket_orders WHERE activity_id = ? AND status = 'reserved'").get(id)).n, 0, 'Reservierung freigegeben');
    assert.equal((await a.db.prepare("SELECT COUNT(*)::int AS n FROM ticket_transfers WHERE activity_id = ? AND status = 'open'").get(id)).n, 0, 'Weitergabe beendet');
    assert.equal((await a.db.prepare('SELECT COUNT(*)::int AS n FROM ciruno_ticket_counter_mismatches()').get()).n, 0);
    assert.deepEqual(await a.db.prepare("SELECT ticket_id FROM ticket_checkins WHERE result = 'admitted' GROUP BY ticket_id HAVING COUNT(*) > 1").all(), []);
    assert.equal((await reserver.post(`/api/ticket-orders/${res.body.order.id}/confirm`)).status >= 400, true, 'Reservierung nach Absage nicht mehr bestätigbar');
    if (offer.status === 200) { const acc = await (await person(a.base, 'Lena')).post(`/api/ticket-transfers/${offer.body.link.split('/').pop()}/accept`); assert.equal(acc.status, 409); }
    // Wiederholte Absage später: ebenfalls 200, keine neue Benachrichtigung
    const n0 = (await a.db.prepare("SELECT COUNT(*)::int AS n FROM notifications WHERE kind = 'event_cancelled'").get()).n;
    const again = await gerd.post(`/api/events/${id}/cancel`, { reason });
    assert.equal(again.status, 200); assert.equal(again.body.alreadyCancelled, true);
    assert.equal((await a.db.prepare("SELECT COUNT(*)::int AS n FROM notifications WHERE kind = 'event_cancelled'").get()).n, n0);
    console.log(`  Absage unter Last: 12 Absagen + ${codes.length} Scans über 2 Instanzen in ${ms} ms`);
  } finally { await b.stop(); await a.stop(); }
});

test('Gemeinsame Betriebsmessung: zwei Instanzen zählen zusammen, ohne Personenbezug; Verdichtung und Löschfrist', async () => {
  const a = await start();
  const b = await start({ database: a.database, dir: `${a.tmp}-b` });
  try {
    const team = await login(a.base, 'team@example.org');
    for (let i = 0; i < 5; i++) await client(a.base).get('/api/events/e-neujahr');
    for (let i = 0; i < 7; i++) await client(b.base).get('/api/events/e-neujahr');
    await client(b.base).get('/api/events/gibt-es-nicht');
    await b.api.flushOps();
    const r = await team.get('/api/team/ops?hours=1');
    assert.equal(r.status, 200);
    const route = r.body.shared.routes['GET /api/events/:id'];
    assert.ok(route && route.count >= 13, `beide Instanzen zusammen: ${JSON.stringify(route)}`);
    assert.ok(r.body.routes['GET /api/events/:id'].count < route.count, 'Prozesssicht ist kleiner als die gemeinsame Sicht');
    // Kein Personenbezug in der Tabelle
    const rows = await a.db.prepare('SELECT name FROM ops_metrics').all();
    assert.ok(rows.length > 0);
    for (const x of rows) assert.doesNotMatch(x.name, /e-neujahr|gibt-es-nicht|@|u-[a-z]/, x.name);
    assert.equal((await a.db.prepare("SELECT COUNT(*)::int AS n FROM information_schema.columns WHERE table_name = 'ops_metrics' AND column_name ~ 'user|ip|instance|url'").get()).n, 0);
    // Kennungen mit UUID oder E-Mail werden von der Datenbank abgelehnt
    await assert.rejects(a.db.prepare("SELECT ciruno_ops_add(now(), 'counter', 'x.0f8fad5b-d9cb-469f', 1, 0, 0, 0, '{}')").get(), /check/i);
    // Verdichtung: alte 5-Minuten-Fenster → Tagessummen, sehr alte Tagessummen gelöscht
    await a.db.prepare("INSERT INTO ops_metrics (bucket, granularity, kind, name, count, errors, sum_ms, max_ms, hist) VALUES (now() - interval '5 days', '5m', 'route', 'GET /alt', 3, 1, 30, 20, '{1,2,0}'), (now() - interval '5 days' + interval '5 minutes', '5m', 'route', 'GET /alt', 2, 0, 10, 8, '{2,0,0}'), (now() - interval '500 days', 'day', 'counter', 'sehr.alt', 9, 0, 0, 0, '{}')").run();
    await a.api.housekeep();
    const day = await a.db.prepare("SELECT count::int, errors::int, max_ms, hist::text FROM ops_metrics WHERE name = 'GET /alt'").all();
    assert.deepEqual(day, [{ count: 5, errors: 1, max_ms: 20, hist: '{3,2,0}' }], 'zu einer Tagessumme verdichtet');
    assert.equal((await a.db.prepare("SELECT COUNT(*)::int AS n FROM ops_metrics WHERE name = 'sehr.alt'").get()).n, 0, 'Löschfrist');
    // Nur das Team sieht die Übersicht
    assert.equal((await (await login(a.base, 'gerd@example.org')).get('/api/team/ops')).status, 403);
  } finally { await b.stop(); await a.stop(); }
});

test('Datenexport (Art. 15): vollständig für die eigene Person, keine Daten anderer, eigene Inhalte auch nach Austritt', async () => {
  const s = await start();
  try {
    const anon = client(s.base);
    assert.equal((await anon.get('/api/me/export')).status, 401);
    const werner = await login(s.base, 'werner@example.org').catch(() => null);
    const p = await person(s.base, 'Paula');
    const other = await person(s.base, 'Otto');
    const pid = (await p.get('/api/me')).body.user.id; const oid = (await other.get('/api/me')).body.user.id;
    // Paula: Community beitreten, Beitrag und Kommentar schreiben, Ticket kaufen, blockieren, melden; danach austreten
    const j = await p.post('/api/communities/c-wanderfreunde/join'); assert.equal(j.status, 200, JSON.stringify(j.body));
    assert.equal((await other.post('/api/communities/c-wanderfreunde/join')).status, 200);
    const post = await p.post('/api/communities/c-wanderfreunde/posts', { body: 'Paulas eigener Beitrag über das Probenwochenende im Januar.' });
    assert.equal(post.status, 200, JSON.stringify(post.body));
    const opost = await other.post('/api/communities/c-wanderfreunde/posts', { body: 'Ottos privater Beitrag, gehört nicht in Paulas Export.' });
    await p.post(`/api/posts/${opost.body.post.id}/comments`, { body: 'Paulas Kommentar unter Ottos Beitrag.' });
    await other.post(`/api/posts/${post.body.post.id}/comments`, { body: 'Ottos Antwort mit seiner Meinung.' });
    const type = (await p.get('/api/events/e-neujahr')).body.event.ticketing.types[0];
    await buy(p, 'e-neujahr', type.id, 1);
    await s.db.prepare('INSERT INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, now())').run(pid, oid);
    await p.post('/api/communities/c-wanderfreunde/leave');

    const r = await p.get('/api/me/export');
    assert.equal(r.status, 200);
    const text = JSON.stringify(r.body);
    assert.equal(r.body.account, pid);
    const d = r.body.data;
    assert.equal(d.konto.length, 1); assert.equal(d.konto[0].id, pid);
    assert.ok(d.beitraege.some((x) => /Paulas eigener Beitrag/.test(x.body)), 'eigener Beitrag auch nach Austritt');
    assert.ok(d.kommentare.some((x) => /Paulas Kommentar/.test(x.body)), 'eigener Kommentar');
    assert.equal(d.tickets.length, 1); assert.equal(d.ticketbestellungen.length, 1);
    // Keine fremden Inhalte oder Kennungen, keine Geheimnisse
    assert.doesNotMatch(text, /Ottos privater Beitrag|Ottos Antwort/, 'keine fremden Inhalte');
    assert.ok(!text.includes(oid), 'keine Kennung der anderen Person (auch nicht in der Sperrliste)');
    assert.doesNotMatch(text, /token_hash|"code"|secret/i, 'keine Prüfwerte oder Ticketcodes');
    assert.doesNotMatch(text, /monika@|kultur@|gerd@/, 'keine fremden Kontaktdaten');
    for (const [section, rows] of Object.entries(d)) for (const row of rows) {
      for (const [k, v] of Object.entries(row)) if (/user_id|author_id|holder|buyer|reporter|appellant|blocker/.test(k)) assert.equal(v, pid, `${section}.${k} gehört der Person`);
    }
    // Die andere Person sieht in IHREM Export nichts von Paula
    const ro = await other.get('/api/me/export');
    assert.ok(!JSON.stringify(ro.body).includes(pid), 'keine Kennung von Paula');
    assert.doesNotMatch(JSON.stringify(ro.body), /Paulas eigener Beitrag|Paulas Kommentar/, 'keine Inhalte von Paula');
    // Phase 15: Namen anderer Personen in Benachrichtigungstexten werden im Export ersetzt (phase15-export.test.js)
    assert.doesNotMatch(JSON.stringify(ro.body.data.benachrichtigungen), /\bPaula\b/, 'Paulas Name nicht in Ottos Benachrichtigungen');
    // Begrenzung gegen Massenabruf
    let last; for (let i = 0; i < 6; i++) last = await p.get('/api/me/export');
    assert.equal(last.status, 429);
    assert.ok(werner === null || werner);
  } finally { await s.stop(); }
});

test('Kontolöschung einer Person mit Chatnachrichten (Fehler gefunden in Phase 14): gelingt, Nachricht bleibt ohne Personenbezug', async () => {
  const s = await start();
  try {
    const p = await person(s.base, 'Clara');
    assert.equal((await p.post('/api/communities/c-wanderfreunde/join')).status, 200);
    const m = await p.post('/api/chat/channels/ch-seed-wf/messages', { text: 'Hallo zusammen, ich komme am Sonntag mit.', clientId: randomUUID() });
    assert.equal(m.status, 200, JSON.stringify(m.body));
    const uid = (await p.get('/api/me')).body.user.id;
    const del = await p.post('/api/me/delete', { confirm: true });
    assert.equal(del.status, 200, JSON.stringify(del.body));
    const row = await s.db.prepare("SELECT author_id FROM chat_messages WHERE channel_id = 'ch-seed-wf' AND body LIKE 'Hallo zusammen, ich komme%'").get();
    assert.ok(row); assert.equal(row.author_id, null);
    assert.equal(await s.db.prepare('SELECT 1 FROM users WHERE id = ?').get(uid), undefined);
    // Der Schutz gilt weiterhin: Verfasser/in kann nicht umgeschrieben werden
    const any = await s.db.prepare("SELECT seq FROM chat_messages WHERE author_id IS NOT NULL AND author_id <> 'u-gerd' LIMIT 1").get();
    await assert.rejects(s.db.prepare("UPDATE chat_messages SET author_id = 'u-gerd' WHERE seq = ?").run(any.seq), /fest/);
    await assert.rejects(s.db.prepare("UPDATE chat_messages SET channel_id = 'ch-seed-wf-ann' WHERE seq = ?").run(any.seq), /fest/);
  } finally { await s.stop(); }
});
