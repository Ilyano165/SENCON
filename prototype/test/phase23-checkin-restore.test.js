// Phase 23: Erfolgreiche Einlass-Scans stehen im unabhängigen Löschprotokoll. Eine alte Datenbanksicherung macht ein
// bereits eingelassenes Ticket deshalb nie wieder gültig. Ist das Protokoll nicht erreichbar, wird niemand eingelassen.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, login } from './helpers.js';
import { createEmptyDatabase } from './pg.js';

const run = promisify(execFile);
const made = []; const copies = [];
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); made.push(d); return d; };
after(async () => { for (const d of made) rmSync(d, { recursive: true, force: true }); for (const c of copies) await c.drop().catch(() => {}); });
const env = (log, wit) => ({ CIRUNO_DELETION_LOG: `dir:${log}`, CIRUNO_DELETION_LOG_WITNESS: `dir:${wit}` });
async function backup(s, work, name) { const f = join(work, `${name}.dump`); await run('pg_dump', ['--format=custom', '--file', f, '--dbname', s.database.url]); return f; }
async function restore(file) { const c = await createEmptyDatabase('p23r'); copies.push(c); await run('pg_restore', ['--exit-on-error', '--single-transaction', '--dbname', c.url, file]); return c; }
const entries = (dir) => readdirSync(dir).filter((n) => /^\d{12}\.json$/.test(n)).sort().map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')));
const checkins = (dir) => entries(dir).filter((e) => /^checkin:/.test(e.ref || ''));

const FULL = {
  title: 'Herbstkonzert im Bürgerhaus', description: 'Chor und Blasorchester spielen gemeinsam. Einlass ab 18:30 Uhr, Ticket nötig, Eintritt frei.',
  category: 'musik', cover: 'noten', date: '2026-12-19', start: '19:00', end: '21:00',
  place: { name: 'Bürgerhaus Musterstadt', address: 'Marktplatz 1, 54321 Musterstadt', district: 'Mitte' }, publicVenue: true,
  accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free',
};
async function concert(gerd, team) {
  const r = await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, ...FULL });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const id = r.body.event.id;
  assert.equal((await gerd.post(`/api/events/${id}/submit`)).status, 200);
  assert.equal((await team.post(`/api/team/events/${id}/approve`)).status, 200);
  assert.equal((await gerd.post(`/api/events/${id}/publish`)).status, 200);
  const t = await gerd.post(`/api/events/${id}/ticket-types`, { name: 'Eintritt', quota: 50, perOrderMax: 8, status: 'on_sale' });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  return { id, typeId: t.body.type.id };
}
async function buy(s, c, ev, quantity) {
  const o = await c.post(`/api/events/${ev.id}/ticket-orders`, { items: [{ typeId: ev.typeId, quantity }], idempotencyKey: randomUUID() });
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.equal((await c.post(`/api/ticket-orders/${o.body.order.id}/confirm`)).status, 200);
  const ids = (await s.db.prepare('SELECT id FROM tickets WHERE order_id = ? ORDER BY id').all(o.body.order.id)).map((t) => t.id);
  const codes = {};
  for (const id of ids) codes[id] = (await c.get(`/api/tickets/${id}`)).body.ticket.code;
  return { ids, codes };
}
const status = async (db, id) => (await db.prepare('SELECT status FROM tickets WHERE id = ?').get(id)).status;
const admit = (c, ev, code, scanId = randomUUID()) => c.post(`/api/events/${ev.id}/checkin/admit`, { code, scanId });

test('Einlass übersteht alte Sicherungen: eingelassene Tickets lassen nach jeder Wiederherstellung nie wieder ein', { timeout: 420_000 }, async () => {
  const work = tmp('ciruno-p23-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  let r; let open = true;
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const monika = await login(s.base, 'monika@example.org');
    const ev = await concert(gerd, team);
    const { ids: [t1, t2, t3], codes } = await buy(s, monika, ev, 3);
    const b0 = await backup(s, work, 'b0'); // vor dem Einlass: alle drei gültig
    const a1 = await admit(gerd, ev, codes[t1]);
    assert.equal(a1.body.result, 'admitted', JSON.stringify(a1.body));
    const b1 = await backup(s, work, 'b1'); // t1 eingelassen, t2 noch nicht
    assert.equal((await admit(gerd, ev, codes[t2])).body.result, 'admitted');
    // Doppel-Scan: „bereits verwendet“, kein zweiter Protokolleintrag
    assert.equal((await admit(gerd, ev, codes[t1])).body.result, 'already_used');
    // Wiederholung mit derselben Scan-ID (Verbindungsabbruch): gleiches Ergebnis, kein neuer Eintrag
    const sid = randomUUID();
    const w1 = await admit(gerd, ev, codes[t3], sid);
    assert.equal(w1.body.result, 'admitted');
    const w2 = await admit(gerd, ev, codes[t3], sid);
    assert.equal(w2.body.result, 'admitted'); assert.equal(w2.body.replayed, true);
    const ci = checkins(log);
    assert.deepEqual(ci.map((e) => e.ref), [`checkin:${t1}`, `checkin:${t2}`, `checkin:${t3}`], 'genau ein Eintrag je Einlass');
    for (const e of ci) {
      assert.equal(e.account, '', 'keine Konto-ID im Einlass-Eintrag');
      assert.ok(!JSON.stringify(e).includes(codes[t1]) && !/gerd|monika|@/i.test(JSON.stringify(e)), 'kein Code, kein Name im Protokoll');
    }
    await s.stop(); open = false;

    // b0 zweimal hintereinander, danach b1: jedes Mal sind alle drei Tickets eingelassen
    for (const [name, file] of [['b0', b0], ['b0-erneut', b0], ['b1', b1]]) {
      const copy = await restore(file);
      r = await start({ database: copy, dir: join(work, `r-${name}`), env: env(log, wit) });
      for (const t of [t1, t2, t3]) assert.equal(await status(r.db, t), 'checked_in', `${name}: ${t} bleibt eingelassen`);
      const rows = await r.db.prepare("SELECT ticket_id, scanned_by FROM ticket_checkins WHERE activity_id = ? AND result = 'admitted' ORDER BY ticket_id").all(ev.id);
      assert.equal(rows.length, 3, `${name}: je ein Einlass im Verlauf`);
      const g = await login(r.base, 'gerd@example.org');
      for (const t of [t1, t2, t3]) {
        const x = await admit(g, ev, codes[t]);
        assert.equal(x.status, 200); assert.equal(x.body.result, 'already_used', `${name}: ${t} lässt nicht wieder ein`);
      }
      // zweiter Start auf derselben Kopie: nichts mehr zu tun, keine doppelten Einträge
      await r.stop(); r = await start({ database: copy, dir: join(work, `r2-${name}`), env: env(log, wit) });
      assert.equal((await r.db.prepare("SELECT COUNT(*)::int AS n FROM ticket_checkins WHERE activity_id = ? AND result = 'admitted'").get(ev.id)).n, 3, `${name}: idempotent`);
      await r.stop(); r = null;
    }
    assert.equal(checkins(log).length, 3, 'Wiederherstellungen schreiben keine Einlass-Einträge');
  } finally { if (open) await s.stop(); await r?.stop(); }
});

test('Gleichzeitig auf zwei Instanzen: ein Ticket wird genau einmal eingelassen, genau ein Eintrag, lückenloses Protokoll', { timeout: 300_000 }, async () => {
  const work = tmp('ciruno-p23m-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const a = await start({ env: env(log, wit) });
  const b = await start({ database: a.database, dir: join(work, 'b'), env: env(log, wit) });
  let r; let open = true;
  try {
    const ga = await login(a.base, 'gerd@example.org'); const gb = await login(b.base, 'gerd@example.org');
    const team = await login(a.base, 'team@example.org'); const monika = await login(a.base, 'monika@example.org');
    const ev = await concert(ga, team);
    const { ids, codes } = await buy(a, monika, ev, 8);
    const b0 = await backup(a, work, 'b0');
    // dasselbe Ticket sechsmal gleichzeitig über beide Instanzen
    const same = await Promise.all(Array.from({ length: 6 }, (_, i) => admit(i % 2 ? gb : ga, ev, codes[ids[0]])));
    const results = same.map((x) => x.body.result).sort();
    assert.deepEqual(results, ['admitted', 'already_used', 'already_used', 'already_used', 'already_used', 'already_used'], JSON.stringify(same.map((x) => [x.status, x.body.result])));
    // sieben verschiedene Tickets gleichzeitig: alle eingelassen
    const diff = await Promise.all(ids.slice(1).map((t, i) => admit(i % 2 ? gb : ga, ev, codes[t])));
    assert.ok(diff.every((x) => x.body.result === 'admitted'), JSON.stringify(diff.map((x) => [x.status, x.body.result])));
    const all = entries(log);
    assert.deepEqual(all.map((e) => e.seq), all.map((_, i) => i + 1), 'lückenlos');
    const ci = checkins(log);
    assert.equal(ci.length, 8, 'genau acht Einlass-Einträge');
    assert.equal(new Set(ci.map((e) => e.ref)).size, 8, 'kein Ticket doppelt');
    await a.stop(); await b.stop(); open = false;
    const copy = await restore(b0);
    r = await start({ database: copy, dir: join(work, 'r'), env: env(log, wit) });
    for (const t of ids) assert.equal(await status(r.db, t), 'checked_in', t);
  } finally { if (open) { await a.stop().catch(() => {}); await b.stop().catch(() => {}); } await r?.stop(); }
});

test('Protokoll nicht erreichbar: kein Einlass (503, Ticket bleibt gültig, nichts als verarbeitet gemeldet); danach mit derselben Scan-ID möglich', { timeout: 180_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const monika = await login(s.base, 'monika@example.org');
    const ev = await concert(gerd, team);
    const { ids: [t1], codes } = await buy(s, monika, ev, 1);
    const before = entries(log).length;
    renameSync(log, `${log}-weg`); writeFileSync(log, 'kein Verzeichnis');
    const sid = randomUUID();
    const x = await admit(gerd, ev, codes[t1], sid);
    assert.equal(x.status, 503, JSON.stringify(x.body));
    assert.match(x.body.message, /NICHT eingelassen/);
    assert.notEqual(x.body.result, 'admitted');
    assert.equal(await status(s.db, t1), 'valid', 'Ticket bleibt gültig');
    assert.equal((await s.db.prepare("SELECT COUNT(*)::int AS n FROM ticket_checkins WHERE ticket_id = ? AND result = 'admitted'").get(t1)).n, 0);
    // Nachfrage des Scanners (wie nach einem Verbindungsabbruch): nicht verarbeitet
    const q = await gerd.get(`/api/events/${ev.id}/checkin/scans/${sid}`);
    assert.equal(q.status, 200); assert.equal(q.body.found, false);
    // Prüfen (ohne Einlass) bleibt möglich und zeigt „gültig“
    assert.equal((await gerd.post(`/api/events/${ev.id}/checkin/verify`, { code: codes[t1] })).body.result, 'valid');
    // Protokoll wieder da (gleicher Inhalt): derselbe Scan mit derselben Scan-ID lässt jetzt ein
    rmSync(log); renameSync(`${log}-weg`, log);
    const y = await admit(gerd, ev, codes[t1], sid);
    assert.equal(y.status, 200, JSON.stringify(y.body)); assert.equal(y.body.result, 'admitted');
    assert.equal(await status(s.db, t1), 'checked_in');
    assert.equal(entries(log).length, before + 1, 'genau ein neuer Eintrag');
    assert.deepEqual(checkins(log).map((e) => e.ref), [`checkin:${t1}`]);
  } finally { await s.stop().catch(() => {}); }
});

test('Regelmäßige Prüfung eines großen Protokolls blockiert den Einlass nicht (Lesen und Prüfen vor der Sperre)', { timeout: 300_000 }, async () => {
  const { createDeletionLog } = await import('../server/deletion-log.js');
  const { DELETION_LOG_TEST_KEY } = await import('./helpers.js');
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const monika = await login(s.base, 'monika@example.org');
    const ev = await concert(gerd, team);
    const { ids: [t1], codes } = await buy(s, monika, ev, 1);
    // 5000 weitere Einträge (Konten, die diese Datenbank nicht kennt) schnell im Speicher anhängen, dann als Dateien ablegen
    const mem = (dir) => {
      const m = new Map(readdirSync(dir).filter((n) => /^\d{12}\.json$/.test(n)).map((n) => [n, readFileSync(join(dir, n), 'utf8')]));
      return { m, list: async () => [...m.keys()].sort(), get: async (n) => m.get(n), putIfAbsent: async (n, b) => (m.has(n) ? false : (m.set(n, b), true)), protection: async () => ({ driver: 'mem', conditionalWrites: true, lock: { enabled: false } }) };
    };
    const ml = mem(log); const mw = mem(wit);
    const before = new Set(ml.m.keys()); const beforeW = new Set(mw.m.keys());
    const big = createDeletionLog({ url: `dir:${log}`, key: DELETION_LOG_TEST_KEY, witness: { url: `dir:${wit}` } }, { store: ml, witnessStore: mw });
    await big.load();
    for (let i = 0; i < 5000; i++) await big.append({ account: randomUUID(), role: 'person', by: 'self', at: new Date().toISOString() });
    for (const [n, b] of ml.m) if (!before.has(n)) writeFileSync(join(log, n), b);
    for (const [n, b] of mw.m) if (!beforeW.has(n)) writeFileSync(join(wit, n), b);
    assert.equal(await s.api.checkDeletionLog(), true, 'erste Prüfung wendet die neuen Einträge an');
    // Routineprüfung (nichts Neues): liest und prüft alle Einträge. Ein Einlass währenddessen darf nicht warten.
    const t0 = Date.now();
    const chk = s.api.checkDeletionLog().then((ok) => ({ ok, end: Date.now() }));
    await new Promise((r) => setTimeout(r, 30));
    const a = await admit(gerd, ev, codes[t1]);
    const admitEnd = Date.now();
    const c = await chk;
    assert.equal(c.ok, true);
    assert.equal(a.body.result, 'admitted', JSON.stringify(a.body));
    assert.ok(c.end - t0 > 200, `Prüfung dauert messbar (${c.end - t0} ms)`);
    assert.ok(admitEnd < c.end, `Einlass fertig (${admitEnd - t0} ms) bevor die Prüfung endet (${c.end - t0} ms)`);
    assert.equal(checkins(log).length, 1);
  } finally { await s.stop(); }
});
