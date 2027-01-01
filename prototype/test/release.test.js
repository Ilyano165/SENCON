// Phase 13: Release-Prüfung. Grenzfälle der Ticketweitergabe und des Einlasses, die in den Phasen 11/12 noch fehlten,
// und zwei Anwendungsinstanzen auf derselben Datenbank (wie mehrere Serverprozesse hinter einem Lastverteiler).
// Invariante überall: nie zwei gültige Inhaber, nie zweimal eingelassen, nie "eingelassen" ohne gespeicherten Einlass.
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { start, client, login } from './helpers.js';
import { createDatabase } from '../server/db.js';

const FULL = (over = {}) => ({
  title: 'Herbstkonzert im Vereinsheim', description: 'Ein Abend mit Chor und Blasmusik für alle Generationen im Ort. Eintritt frei, Ticket nötig.',
  category: 'musik', cover: 'noten', date: '2026-12-19', start: '15:00', end: '18:00',
  place: { name: 'Vereinsheim Wanderfreunde', address: 'Am Sportplatz 2, 54321 Musterstadt', district: 'Nord' }, publicVenue: true,
  accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free', ...over,
});
const NAMES = ['Anna', 'Bert', 'Carla', 'Dirk', 'Ella', 'Fritz', 'Greta', 'Hanno', 'Ida', 'Jonas', 'Karla', 'Lutz', 'Mara', 'Nils', 'Olga', 'Paul'];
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
  const r = await c.post(`/api/events/${id}/ticket-types`, { name: 'Eintritt', quota: 50, perOrderMax: 4, status: 'on_sale', ...body });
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
const tokenOf = (r) => r.body.link.split('/').pop();

/** Invarianten direkt in der Datenbank (Eigentümer-Verbindung) */
async function invariants(db, label) {
  assert.equal((await db.prepare('SELECT COUNT(*)::int AS n FROM ciruno_ticket_counter_mismatches()').get()).n, 0, `${label}: Zähler stimmen nicht`);
  assert.deepEqual(await db.prepare("SELECT ticket_id FROM ticket_checkins WHERE result = 'admitted' GROUP BY ticket_id HAVING COUNT(*) > 1").all(), [], `${label}: zweimal eingelassen`);
  assert.deepEqual(await db.prepare("SELECT t.id FROM tickets t WHERE t.status = 'checked_in' AND NOT EXISTS (SELECT 1 FROM ticket_checkins c WHERE c.ticket_id = t.id AND c.result = 'admitted')").all(), [], `${label}: eingecheckt ohne Protokoll`);
  assert.deepEqual(await db.prepare("SELECT c.ticket_id FROM ticket_checkins c JOIN tickets t ON t.id = c.ticket_id WHERE c.result = 'admitted' AND t.status <> 'checked_in'").all(), [], `${label}: Protokoll ohne Einlass`);
  assert.deepEqual(await db.prepare("SELECT ticket_id FROM ticket_transfers WHERE status = 'open' GROUP BY ticket_id HAVING COUNT(*) > 1").all(), [], `${label}: zwei offene Angebote`);
  assert.deepEqual(await db.prepare("SELECT x.id FROM ticket_transfers x JOIN tickets t ON t.id = x.ticket_id WHERE x.status = 'accepted' AND t.holder_user_id IS DISTINCT FROM x.to_user_id AND NOT EXISTS (SELECT 1 FROM ticket_transfers y WHERE y.ticket_id = x.ticket_id AND y.status = 'accepted' AND y.decided_at > x.decided_at)").all(), [], `${label}: angenommen, aber anderer Inhaber`);
}

test('Weitergabe: Annehmen und Zurückziehen gleichzeitig – genau ein Ausgang, nie zwei Inhaber', async () => {
  const s = await start();
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const id = await publicEvent({ gerd, team });
    const t = await addType(gerd, id, { name: 'Übertragbar', quota: 40, perOrderMax: 1, perPersonMax: 1, transferable: true });
    let accepted = 0; let withdrawn = 0;
    for (let i = 0; i < 12; i++) {
      const giver = await person(s.base, NAMES[i % NAMES.length]);
      const taker = await person(s.base, NAMES[(i + 5) % NAMES.length]);
      const [tk] = await buy(giver, id, t.id);
      const oldCode = await codeOf(giver, tk);
      const off = await giver.post(`/api/tickets/${tk}/transfer`); assert.equal(off.status, 200, JSON.stringify(off.body));
      // Reihenfolge abwechseln, damit beide Seiten mal zuerst ankommen
      // Rückzug mit wachsendem Abstand (0–22 ms), damit beide Ausgänge und der echte Gleichstand vorkommen
      const delay = (i % 6) * 4.5;
      const [acc, can] = await Promise.all([
        taker.post(`/api/ticket-transfers/${tokenOf(off)}/accept`),
        (async () => { await new Promise((ok) => setTimeout(ok, delay)); return await giver.post(`/api/tickets/${tk}/transfer/cancel`); })(),
      ]);
      const row = await s.db.prepare('SELECT t.holder_user_id, t.status, x.status AS offer, x.to_user_id FROM tickets t JOIN ticket_transfers x ON x.ticket_id = t.id WHERE t.id = ?').get(tk);
      // Rückzug nach erfolgter Annahme: 409 (kein offenes Angebot) oder 404 (Ticket gehört ihr nicht mehr) – beides richtig
      assert.ok([200, 409].includes(acc.status) && [200, 404, 409].includes(can.status), `nur 200/404/409: ${acc.status}/${can.status}`);
      assert.ok((acc.status === 200) !== (can.status === 200), `genau eines gewinnt (Annahme ${acc.status} ${acc.body?.error}, Rückzug ${can.status} ${can.body?.error})`);
      assert.equal(row.status, 'valid');
      if (acc.status === 200) {
        accepted++;
        assert.equal(row.offer, 'accepted'); assert.equal(row.holder_user_id, row.to_user_id);
        assert.ok(can.status === 404 || can.body.error === 'no_offer', JSON.stringify(can.body));
        assert.equal((await giver.get(`/api/tickets/${tk}`)).status, 404, 'bisherige Inhaberin sieht das Ticket nicht mehr');
        assert.equal((await gerd.post(`/api/events/${id}/checkin/verify`, { code: oldCode })).body.result, 'invalid', 'alter Code gilt nicht mehr');
      } else {
        withdrawn++;
        assert.equal(row.offer, 'cancelled'); assert.equal(row.to_user_id, null);
        assert.match(acc.body.error, /^offer_/, JSON.stringify(acc.body));
        assert.equal((await taker.get(`/api/tickets/${tk}`)).status, 404, 'abgewiesene Person hat kein Ticket');
        assert.equal(await codeOf(giver, tk), oldCode, 'Code bleibt nach Rückzug gleich');
      }
    }
    assert.equal(accepted + withdrawn, 12);
    await invariants(s.db, 'Annehmen gegen Zurückziehen');
    console.log(`  Annehmen gegen Zurückziehen: ${accepted}× angenommen, ${withdrawn}× zurückgezogen`);
  } finally { await s.stop(); }
});

test('Weitergabe und Absage: offene Angebote enden mit der Absage; Annahme danach und gleichzeitig scheitert', async () => {
  const s = await start();
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const anon = client(s.base);
    const id = await publicEvent({ gerd, team });
    const t = await addType(gerd, id, { name: 'Übertragbar', quota: 40, perOrderMax: 4, transferable: true });
    const giver = await person(s.base, 'Hanne');
    const tks = await buy(giver, id, t.id, 4);
    const offers = [];
    for (const tk of tks) { const r = await giver.post(`/api/tickets/${tk}/transfer`); assert.equal(r.status, 200); offers.push(tokenOf(r)); }
    // „Meine Tickets“ lädt gesammelt (Phase 13): gleiche Angaben wie die Einzelansicht, offene Angebote sichtbar
    const list = (await giver.get('/api/me/tickets')).body.upcoming;
    assert.equal(list.length, 4);
    for (const x of list) {
      const one = (await giver.get(`/api/tickets/${x.id}`)).body.ticket; delete one.code; delete one.codeGroups;
      assert.deepEqual(x, one, 'Liste und Einzelansicht stimmen überein');
      assert.equal(x.transfer?.open, true); assert.equal(x.event.title, 'Herbstkonzert im Vereinsheim'); assert.equal(x.type, 'Übertragbar');
    }
    // Erstes Angebot: Annahme vor der Absage gelingt (Ticket gehört danach der neuen Person, wird mit der Absage ungültig)
    const early = await person(s.base, 'Erik');
    assert.equal((await early.post(`/api/ticket-transfers/${offers[0]}/accept`)).status, 200);
    // Zwei Annahmen laufen gleichzeitig mit der Absage
    const racers = [await person(s.base, 'Rita'), await person(s.base, 'Rolf')];
    const [cancel, ...accs] = await Promise.all([
      gerd.post(`/api/events/${id}/cancel`, { reason: 'Der Saal ist wegen eines Wasserschadens gesperrt.' }),
      racers[0].post(`/api/ticket-transfers/${offers[1]}/accept`),
      racers[1].post(`/api/ticket-transfers/${offers[2]}/accept`),
    ]);
    assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
    for (const a of accs) assert.ok(a.status === 200 || (a.status === 409 && /^offer_|^event_/.test(a.body.error)), JSON.stringify(a.body));
    // Nach der Absage: kein gültiges Ticket mehr, kein offenes Angebot, Annahme scheitert verständlich
    assert.equal((await s.db.prepare("SELECT COUNT(*)::int AS n FROM tickets WHERE activity_id = ? AND status = 'valid'").get(id)).n, 0);
    assert.equal((await s.db.prepare("SELECT COUNT(*)::int AS n FROM ticket_transfers WHERE activity_id = ? AND status = 'open'").get(id)).n, 0);
    const late = await person(s.base, 'Lena');
    const lr = await late.post(`/api/ticket-transfers/${offers[3]}/accept`);
    assert.equal(lr.status, 409); assert.match(lr.body.error, /^offer_/);
    const pv = await anon.get(`/api/ticket-transfers/${offers[3]}`);
    assert.equal(pv.status, 200); assert.notEqual(pv.body.state, 'open', 'Vorschau zeigt das Angebot nicht mehr als offen');
    assert.equal((await late.get('/api/me/tickets')).body.upcoming.length + (await late.get('/api/me/tickets')).body.past.length, 0);
    // Wer vorher angenommen hat, hat ein ungültiges (abgesagtes) Ticket und wurde benachrichtigt
    const mb = (await early.get('/api/me/tickets')).body; const mine = [...mb.upcoming, ...mb.past];
    assert.equal(mine.length, 1); assert.notEqual(mine[0].status, 'valid');
    assert.ok((await early.get('/api/me/notifications')).body.notifications.some((n) => /Abgesagt/.test(n.title)), 'neue Inhaberin erfährt von der Absage');
    await invariants(s.db, 'Weitergabe und Absage');
  } finally { await s.stop(); }
});

test('Einlass während der Absage: jedes Ticket endet entweder eingelassen oder ungültig, nie beides; danach kein Einlass', async () => {
  const s = await start();
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const id = await publicEvent({ gerd, team });
    const t = await addType(gerd, id, { quota: 60, perOrderMax: 4 });
    const codes = [];
    for (let i = 0; i < 10; i++) { const p = await person(s.base, NAMES[i]); for (const tk of await buy(p, id, t.id, 4)) codes.push({ tk, code: await codeOf(p, tk) }); }
    const scans = codes.map(({ tk, code }, i) => (async () => {
      await new Promise((ok) => setTimeout(ok, i * 12));
      return { tk, r: await gerd.post(`/api/events/${id}/checkin/admit`, { code, scanId: randomUUID() }) };
    })());
    const cancel = (async () => { await new Promise((ok) => setTimeout(ok, 150)); return await gerd.post(`/api/events/${id}/cancel`, { reason: 'Unwetterwarnung, die Feuerwehr hat abgesagt.' }); })();
    const [res, c] = await Promise.all([Promise.all(scans), cancel]);
    assert.equal(c.status, 200, JSON.stringify(c.body));
    let admitted = 0; let refused = 0;
    for (const { tk, r } of res) {
      const st = (await s.db.prepare('SELECT status FROM tickets WHERE id = ?').get(tk)).status;
      assert.ok([200, 409].includes(r.status), `${r.status} ${JSON.stringify(r.body)}`);
      if (r.status === 200 && r.body.result === 'admitted') { admitted++; assert.equal(st, 'checked_in', '"eingelassen" gemeldet → in der Datenbank eingecheckt'); }
      else { refused++; assert.notEqual(st, 'checked_in', 'abgelehnt gemeldet → nicht eingecheckt'); assert.ok(r.body.error === 'not_open' || ['cancelled', 'void', 'invalid'].includes(r.body.result), JSON.stringify(r.body)); }
      assert.ok(['checked_in', 'void'].includes(st), `Endzustand ${st}`);
    }
    assert.equal((await s.db.prepare("SELECT COUNT(*)::int AS n FROM tickets WHERE activity_id = ? AND status = 'valid'").get(id)).n, 0);
    const after = await gerd.post(`/api/events/${id}/checkin/admit`, { code: codes.at(-1).code, scanId: randomUUID() });
    assert.equal(after.status, 409); assert.equal(after.body.error, 'not_open', 'nach der Absage kein Einlass');
    await invariants(s.db, 'Einlass gegen Absage');
    console.log(`  Einlass gegen Absage: ${admitted} eingelassen, ${refused} abgelehnt (von ${codes.length})`);
  } finally { await s.stop(); }
});

test('Zwei Anwendungsinstanzen auf derselben Datenbank: kein Überverkauf, kein doppelter Einlass, keine doppelte Weitergabe', async () => {
  const a = await start();
  const b = await start({ database: a.database, dir: `${a.tmp}-b` });
  try {
    const gerdA = await login(a.base, 'gerd@example.org'); const team = await login(a.base, 'team@example.org');
    const id = await publicEvent({ gerd: gerdA, team });
    const t = await addType(gerdA, id, { quota: 15, perOrderMax: 1, transferable: true });
    // Sitzungen liegen in der Datenbank: dieselbe Sitzung gilt auf beiden Instanzen
    const call = async (base, c, method, path, body) => {
      const r = await fetch(base + path, { method, headers: { Cookie: c.cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, body: await r.json().catch(() => null) };
    };
    const raw = async (base, c, path, body = {}) => await call(base, c, 'POST', path, body);
    // 40 Personen bestellen abwechselnd über A und B
    const buyers = []; for (let i = 0; i < 40; i++) buyers.push(await person(i % 2 ? b.base : a.base, `${NAMES[i % NAMES.length]}`));
    const orders = await Promise.all(buyers.map(async (p, i) => {
      const base = i % 2 ? a.base : b.base; // Bestellung über die jeweils andere Instanz als die Anmeldung
      const o = await raw(base, p, `/api/events/${id}/ticket-orders`, { items: [{ typeId: t.id, quantity: 1 }], idempotencyKey: randomUUID() });
      if (o.status !== 200) return o;
      return await raw(i % 3 ? a.base : b.base, p, `/api/ticket-orders/${o.body.order.id}/confirm`);
    }));
    const ok = orders.filter((o) => o.status === 200);
    assert.equal(ok.length, 15, `genau das Kontingent: ${ok.length}`);
    assert.ok(orders.every((o) => [200, 409].includes(o.status)), JSON.stringify(orders.map((o) => o.status)));
    // Gleiches Ticket gleichzeitig über A und B einlassen (20 Versuche je Ticket, verteilt)
    const winners = buyers.filter((_, i) => orders[i].status === 200);
    const pairs = await Promise.all(winners.slice(0, 8).map(async (p) => {
      const tk = (await call(a.base, p, 'GET', '/api/me/tickets')).body.upcoming[0].id;
      return { tk, code: (await call(b.base, p, 'GET', `/api/tickets/${tk}`)).body.ticket.code };
    }));
    const scans = await Promise.all(pairs.flatMap(({ code }) => Array.from({ length: 10 }, (_, k) => raw(k % 2 ? a.base : b.base, gerdA, `/api/events/${id}/checkin/admit`, { code, scanId: randomUUID() }))));
    assert.equal(scans.filter((r) => r.body?.result === 'admitted').length, pairs.length, 'je Ticket genau ein Einlass über beide Instanzen');
    assert.equal(scans.filter((r) => r.body?.result === 'already_used').length, pairs.length * 9);
    // Weitergabe: Angebot über A, zehn Annahmen verteilt über A und B
    const giver = winners[10];
    const gtk = (await call(b.base, giver, 'GET', '/api/me/tickets')).body.upcoming[0].id;
    const off = await raw(a.base, giver, `/api/tickets/${gtk}/transfer`);
    assert.equal(off.status, 200, JSON.stringify(off.body));
    const takers = []; for (let i = 0; i < 10; i++) takers.push(await person(a.base, NAMES[(i + 3) % NAMES.length]));
    const accs = await Promise.all(takers.map((p, i) => raw(i % 2 ? a.base : b.base, p, `/api/ticket-transfers/${tokenOf(off)}/accept`)));
    assert.equal(accs.filter((r) => r.status === 200).length, 1, 'genau eine Annahme über beide Instanzen');
    await invariants(a.db, 'Zwei Instanzen');
  } finally { await b.stop(); await a.stop(); }
});

test('RLS-Kontext: Weitergaben ohne Kontext unsichtbar; Fehler beim Setzen des Kontexts bricht die Anfrage ab (keine Daten ohne Kontext)', async (t) => {
  const s = await start();
  try {
    if (!s.role) { t.skip('Keine Test-App-Rolle – RLS nicht prüfbar'); return; }
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const id = await publicEvent({ gerd, team });
    const ty = await addType(gerd, id, { transferable: true });
    const monika = await login(s.base, 'monika@example.org');
    const [tk] = await buy(monika, id, ty.id, 1);
    assert.equal((await monika.post(`/api/tickets/${tk}/transfer`)).status, 200);
    const mId = (await s.db.prepare("SELECT id FROM users WHERE contact = 'monika@example.org'").get()).id;
    const app = createDatabase({ url: s.database.url, poolMax: 1, role: s.role });
    try {
      const n = async () => (await app.prepare('SELECT COUNT(*)::int AS n FROM ticket_transfers').get()).n;
      assert.equal(await n(), 0, 'ohne Kontext: keine Weitergaben');
      assert.equal(await app.tx(async () => { await app.setUser(mId); return await n(); }), 1, 'abgebende Person sieht ihr Angebot');
      assert.equal(await app.tx(async () => { await app.setUser('u-fremd'); return await n(); }), 0, 'fremde Person nicht');
      assert.equal(await n(), 0, 'danach wieder nichts (gleiche Verbindung)');
      // Selbst die App-Rolle kann den Systemschalter setzen – RLS schützt vor Programmfehlern, nicht vor eingeschleustem SQL.
      // Abgesichert wird das durch ausschließlich parametrisierte Abfragen (siehe Dokumentation, Restrisiko).
    } finally { await app.close(); }
    // Fehler beim Setzen des Kontexts: Anfrage scheitert (503/500), liefert nie Daten aus
    const orig = s.appDb.setUser;
    s.appDb.setUser = async () => { throw Object.assign(new Error('connection terminated'), { code: '57P01' }); };
    try {
      const r = await monika.get('/api/me/tickets');
      assert.ok(r.status >= 500, `Anfrage bricht ab: ${r.status}`); assert.equal(r.body?.upcoming, undefined, 'keine Ticketdaten');
      const r2 = await monika.get(`/api/tickets/${tk}`);
      assert.ok(r2.status >= 500); assert.equal(r2.body?.ticket, undefined);
    } finally { s.appDb.setUser = orig; }
    assert.equal((await monika.get('/api/me/tickets')).body.upcoming.length, 1, 'danach normal');
  } finally { await s.stop(); }
});
