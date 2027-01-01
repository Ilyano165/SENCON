// Phase 20: Zeuge gegen ein verkürztes Löschprotokoll, Sperre im laufenden Betrieb, Schutzprüfung des Objektspeichers,
// Schlüsselrotation, Invalidierung offener Ticket-Weitergaben nach einer Wiederherstellung.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { start, client, login, DELETION_LOG_TEST_KEY } from './helpers.js';
import { createEmptyDatabase } from './pg.js';
import { createDeletionLog } from '../server/deletion-log.js';
import { createDeletions } from '../server/modules/deletions.js';

const run = promisify(execFile);
const made = [];
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); made.push(d); return d; };
const copies = [];
after(async () => { for (const d of made) rmSync(d, { recursive: true, force: true }); for (const c of copies) await c.drop().catch(() => {}); });

const env = (log, witness, extra = {}) => ({ CIRUNO_DELETION_LOG: `dir:${log}`, ...(witness ? { CIRUNO_DELETION_LOG_WITNESS: `dir:${witness}` } : {}), ...extra });
const entries = (d) => readdirSync(d).filter((n) => /^\d{12}\.json$/.test(n)).sort();
async function backup(s, work, name) { const f = join(work, `${name}.dump`); await run('pg_dump', ['--format=custom', '--file', f, '--dbname', s.database.url]); return f; }
async function restore(file) { const c = await createEmptyDatabase('p20r'); copies.push(c); await run('pg_restore', ['--exit-on-error', '--single-transaction', '--dbname', c.url, file]); return c; }
const person = async (s, name) => {
  const c = await login(s.base, `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@example.org`, { firstName: name, plz: '54321', rulesAccepted: true });
  return { c, id: (await c.get('/api/me')).body.user.id };
};
const exists = async (db, id) => !!(await db.prepare('SELECT 1 AS x FROM users WHERE id = ?').get(id));

test('Kernfall: alte Sicherung + verkürztes Protokoll → ohne Zeugen kommt das Konto zurück, MIT Zeugen startet die Instanz nicht', { timeout: 240_000 }, async () => {
  const work = tmp('ciruno-p20-');
  for (const withWitness of [false, true]) {
    const log = tmp('ciruno-loeschprotokoll-'); const wit = withWitness ? tmp('ciruno-zeuge-') : null;
    const s = await start({ env: env(log, wit) });
    const a = await person(s, 'Anna'); const b = await person(s, 'Bruno');
    const b0 = await backup(s, work, `b0-${withWitness}`);
    assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
    assert.equal((await b.c.post('/api/me/delete', { confirm: true })).status, 200);
    await s.stop();
    if (wit) assert.equal(entries(wit).at(-1), entries(log).at(-1), 'Zeuge kennt das Ende des Protokolls');
    // Angreifer/Fehler: letzten Eintrag (Löschung von Bruno) entfernen, dann alte Sicherung einspielen
    const lastName = entries(log).at(-1); const saved = readFileSync(join(log, lastName));
    rmSync(join(log, lastName));
    const copy = await restore(b0);
    if (!withWitness) {
      const r = await start({ database: copy, dir: `${work}/ohne`, env: env(log, null) });
      assert.equal(await exists(r.db, b.id), true, 'Lücke aus Phase 19: ohne Zeugen ist die Löschung von Bruno verloren');
      assert.equal(await exists(r.db, a.id), false);
      await r.stop();
    } else {
      await assert.rejects(start({ database: copy, dir: `${work}/mit`, env: env(log, wit) }), (e) => e.code === 'incomplete' && /verkürzt/.test(e.message));
      // Eintrag zurück → startet, beide Konten bleiben gelöscht
      writeFileSync(join(log, lastName), saved);
      const r = await start({ database: copy, dir: `${work}/mit2`, env: env(log, wit) });
      assert.equal(await exists(r.db, a.id), false); assert.equal(await exists(r.db, b.id), false);
      await r.stop();
    }
  }
});

test('Zeuge beschädigt, gefälscht, leer, fremd: Start verweigert; einmaliges Neuanlegen nur mit ausdrücklicher Freigabe', { timeout: 180_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  const a = await person(s, 'Carla');
  assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
  await s.stop();
  const again = (w, extra) => start({ database: s.database, dir: `${s.tmp}-${randomUUID().slice(0, 6)}`, env: env(log, w, extra) });
  const copyWit = () => { const d = tmp('ciruno-zeuge-'); for (const f of entries(wit)) writeFileSync(join(d, f), readFileSync(join(wit, f))); return d; };
  // 1. Kontrollpunkt verändert (höhere Nummer behauptet) → Signatur ungültig
  let d = copyWit(); const top = entries(d).at(-1); const c = JSON.parse(readFileSync(join(d, top), 'utf8')); c.hash = 'a'.repeat(64);
  writeFileSync(join(d, top), JSON.stringify(c));
  await assert.rejects(again(d), (e) => e.code === 'corrupt');
  // 2. Kein JSON
  d = copyWit(); writeFileSync(join(d, entries(d).at(-1)), '{kaputt'); await assert.rejects(again(d), (e) => e.code === 'corrupt');
  // 3. Leerer Zeuge (verloren) → verweigert; mit BOOTSTRAP=1 legt die Instanz ihn neu an
  d = tmp('ciruno-zeuge-');
  await assert.rejects(again(d), (e) => e.code === 'incomplete' && /BOOTSTRAP/.test(e.message));
  const boot = await again(d, { CIRUNO_DELETION_LOG_WITNESS_BOOTSTRAP: '1' }); await boot.stop();
  assert.equal(entries(d).at(-1), entries(log).at(-1), 'Zeuge neu angelegt, auf dem Stand des Protokolls');
  const plain = await again(d); await plain.stop(); // danach ohne Freigabe startbar
  // 4. Zeuge eines anderen Protokolls → passt nicht
  const otherLog = tmp('ciruno-loeschprotokoll-'); const otherWit = tmp('ciruno-zeuge-');
  const o = await start({ env: env(otherLog, otherWit) }); const op = await person(o, 'Dora');
  await op.c.post('/api/me/delete', { confirm: true }); await o.stop();
  await assert.rejects(again(otherWit), (e) => e.code === 'mismatch');
  // 5. Zeuge nicht erreichbar (Pfad ist eine Datei) → verweigert
  const asFile = join(tmp('ciruno-p20-'), 'zeuge'); writeFileSync(asFile, 'x');
  await assert.rejects(again(asFile), (e) => e.code === 'unreachable');
  // 6. Zeuge darf nicht derselbe Ort wie das Protokoll sein (Konfiguration)
  await assert.rejects(again(log), /anderer Speicherort/);
});

test('Zeuge fällt während des Betriebs aus: Löschung trotzdem protokolliert und wirksam, Alarm; Abgleich zieht den Zeugen nach', { timeout: 120_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  try {
    const a = await person(s, 'Emil');
    const errors = []; const orig = console.error; console.error = (...x) => { errors.push(x.join(' ')); };
    let res;
    try {
      renameSync(wit, `${wit}-weg`); writeFileSync(wit, 'kein Verzeichnis');
      res = await a.c.post('/api/me/delete', { confirm: true });
    } finally { console.error = orig; }
    assert.equal(res.status, 200, 'Löschung hängt nicht am Zeugen – sie steht sicher im Protokoll');
    assert.equal(await exists(s.db, a.id), false);
    assert.ok(errors.some((l) => l.includes('deletion_log_witness_failed')), 'Alarm im Fehlerprotokoll');
    rmSync(wit); renameSync(`${wit}-weg`, wit);
    assert.notEqual(entries(wit).at(-1), entries(log).at(-1), 'Zeuge hinkt nach');
    assert.equal(await s.api.checkDeletionLog(), true);
    assert.equal(entries(wit).at(-1), entries(log).at(-1), 'Abgleich hat den Zeugen nachgezogen');
  } finally { await s.stop(); }
});

test('Laufender Betrieb: Protokoll wird beschädigt → Instanz nimmt keine Anfragen mehr an (503, health 503), nach Reparatur wieder', { timeout: 120_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  try {
    const a = await person(s, 'Frida'); const b = await person(s, 'Gustav');
    assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
    assert.equal((await b.c.get('/api/me')).status, 200);
    const name = entries(log).at(-1); const saved = readFileSync(join(log, name));
    writeFileSync(join(log, name), saved.toString().replace(a.id, randomUUID()));
    const orig = console.error; console.error = () => {};
    try { assert.equal(await s.api.checkDeletionLog(), false); } finally { console.error = orig; }
    const me = await b.c.get('/api/me');
    assert.equal(me.status, 503); assert.equal(me.body.error, 'deletion_log_unavailable');
    assert.equal((await client(s.base).get('/api/health')).status, 503, 'Lastverteiler nimmt die Instanz heraus');
    assert.equal((await b.c.post('/api/me/delete', { confirm: true })).status, 503, 'auch Schreibzugriffe gesperrt');
    assert.equal(await exists(s.db, b.id), true);
    // Verkürzt statt beschädigt: ebenfalls gesperrt
    writeFileSync(join(log, name), saved); rmSync(join(log, name));
    console.error = () => {};
    try { assert.equal(await s.api.checkDeletionLog(), false); } finally { console.error = orig; }
    writeFileSync(join(log, name), saved);
    assert.equal(await s.api.checkDeletionLog(), true);
    assert.equal((await b.c.get('/api/me')).status, 200); assert.equal((await client(s.base).get('/api/health')).status, 200);
  } finally { await s.stop(); }
});

test('Schlüsselrotation: neuer Schlüssel signiert, alter prüft nur noch; ohne alten Schlüssel startet nichts', { timeout: 120_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const K1 = DELETION_LOG_TEST_KEY; const K2 = 'neuer-schluessel-fuer-das-loeschprotokoll-2027';
  const s = await start({ env: env(log, wit) });
  const a = await person(s, 'Hanna'); assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
  await s.stop();
  const again = (extra) => start({ database: s.database, dir: `${s.tmp}-${randomUUID().slice(0, 6)}`, env: env(log, wit, extra) });
  await assert.rejects(again({ CIRUNO_DELETION_LOG_KEY: K2 }), (e) => e.code === 'corrupt', 'alte Einträge brauchen den alten Schlüssel');
  const r = await again({ CIRUNO_DELETION_LOG_KEY: K2, CIRUNO_DELETION_LOG_KEY_PREVIOUS: K1 });
  const b = await person(r, 'Ilse'); assert.equal((await b.c.post('/api/me/delete', { confirm: true })).status, 200);
  await r.stop();
  // Neuer Eintrag ist mit K2 signiert: nur mit K1 schlägt er fehl
  await assert.rejects(again({ CIRUNO_DELETION_LOG_KEY: K1 }), (e) => e.code === 'corrupt');
  const ok = await again({ CIRUNO_DELETION_LOG_KEY: K2, CIRUNO_DELETION_LOG_KEY_PREVIOUS: K1 });
  assert.equal(await exists(ok.db, a.id), false); assert.equal(await exists(ok.db, b.id), false);
  await ok.stop();
});

test('Wiederherstellung: offene Ticket-Weitergaben aus der Sicherung werden ungültig', { timeout: 180_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-'); const work = tmp('ciruno-p20-');
  const s = await start({ env: env(log, wit) });
  let r; let sOpen = true;
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org'); const monika = await login(s.base, 'monika@example.org');
    const ev = await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, title: 'Sommerfest am Vereinsheim',
      description: 'Ein Nachmittag mit Musik, Kuchen und Spielen für alle Generationen im Ort. Eintritt frei, Ticket nötig.', category: 'musik', cover: 'noten',
      date: '2026-12-19', start: '15:00', end: '18:00', place: { name: 'Vereinsheim Wanderfreunde', address: 'Am Sportplatz 2, 54321 Musterstadt', district: 'Nord' },
      publicVenue: true, accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free' });
    assert.equal(ev.status, 200, JSON.stringify(ev.body)); const id = ev.body.event.id;
    assert.equal((await gerd.post(`/api/events/${id}/submit`)).status, 200);
    assert.equal((await team.post(`/api/team/events/${id}/approve`)).status, 200);
    assert.equal((await gerd.post(`/api/events/${id}/publish`)).status, 200);
    const t = await gerd.post(`/api/events/${id}/ticket-types`, { name: 'Übertragbar', quota: 10, perOrderMax: 2, status: 'on_sale', transferable: true });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    const o = await monika.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: t.body.type.id, quantity: 1 }], idempotencyKey: randomUUID() });
    const conf = await monika.post(`/api/ticket-orders/${o.body.order.id}/confirm`); assert.equal(conf.status, 200, JSON.stringify(conf.body));
    const tk = (await monika.get('/api/me/tickets')).body.upcoming.find((x) => x.orderId === o.body.order.id).id;
    const off = await monika.post(`/api/tickets/${tk}/transfer`); assert.equal(off.status, 200, JSON.stringify(off.body));
    const token = off.body.link.split('/').pop();
    const b0 = await backup(s, work, 'b0');
    await s.stop(); sOpen = false;
    const copy = await restore(b0);
    r = await start({ database: copy, dir: `${work}/r`, env: env(log, wit) });
    assert.equal((await client(r.base).get(`/api/ticket-transfers/${token}`)).status, 200, 'vor dem Abgleich nach Wiederherstellung noch offen');
    const st = await r.api.reconcileDeletions({ afterRestore: true });
    assert.equal(st.invalidated.ticketTransfers, 1);
    const pv = await client(r.base).get(`/api/ticket-transfers/${token}`);
    assert.notEqual(pv.status === 200 && pv.body?.transfer?.status === 'open', true, 'Link nicht mehr offen');
    assert.equal((await r.db.prepare("SELECT count(*)::int AS n FROM ticket_transfers WHERE status = 'open'").get()).n, 0);
  } finally { await r?.stop(); if (sOpen) await s.stop(); }
});

// ---------------------------------------------------------------- Objektspeicher (lokaler S3-Testserver mit Objektsperre)
const S3 = process.env.CIRUNO_TEST_S3_ENDPOINT;
const s3cfg = (bucket, prefix) => ({ url: `s3://${bucket}/${prefix}`, s3: { endpoint: S3, region: 'eu-central-1', accessKey: 'test', secretKey: 'test' } });

test('Objektspeicher: Schutzprüfung (Versionierung, Objektsperre COMPLIANCE, Frist, bedingtes Schreiben) und Zeuge im zweiten Bucket', { timeout: 120_000 }, async (t) => {
  if (!S3) { t.skip('CIRUNO_TEST_S3_ENDPOINT nicht gesetzt (lokaler S3-Testserver)'); return; }
  const p = `p20-${randomUUID().slice(0, 8)}`;
  const cfgFor = (logBucket, witBucket, extra = {}) => ({ ...s3cfg(logBucket, p), key: DELETION_LOG_TEST_KEY, create: true, witness: s3cfg(witBucket, p), ...extra });
  const prot = await createDeletionLog(cfgFor('ciruno-loeschprotokoll', 'ciruno-zeuge')).protection();
  assert.equal(prot.log.versioning, 'Enabled'); assert.equal(prot.log.lock.mode, 'COMPLIANCE'); assert.equal(prot.log.lock.days, 30);
  assert.equal(prot.log.conditionalWrites, true, 'Anbieter beachtet If-None-Match'); assert.equal(prot.witness.lock.mode, 'COMPLIANCE');
  const noBucket = await createDeletionLog(cfgFor('ciruno-ohne-sperre', 'ciruno-zeuge')).protection();
  assert.equal(noBucket.log.lock.enabled, false); assert.notEqual(noBucket.log.versioning, 'Enabled');
  const gov = await createDeletionLog(cfgFor('ciruno-governance', 'ciruno-zeuge')).protection();
  assert.equal(gov.log.lock.mode, 'GOVERNANCE');

  // checkStores über das Modul (wie beim Start): Anforderungen durchspielen
  const fakeDb = {}; const clock = () => new Date('2026-12-07T10:00:00Z');
  const check = async (logBucket, witBucket, extra) => {
    const d = createDeletions({ db: fakeDb, config: { deletionLog: cfgFor(logBucket, witBucket, extra) }, clock, secret: 'x', tickets: {}, media: {} });
    return await d.checkStores();
  };
  const quiet = async (fn) => { const o = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = o; } };
  assert.ok(await check('ciruno-loeschprotokoll', 'ciruno-zeuge', { requireImmutable: true, minLockDays: 30, requireWitness: true }));
  await assert.rejects(check('ciruno-loeschprotokoll', 'ciruno-zeuge', { requireImmutable: true, minLockDays: 60 }), /Sperrfrist 30 Tage < verlangt 60/);
  await assert.rejects(check('ciruno-ohne-sperre', 'ciruno-zeuge', { requireImmutable: true, minLockDays: 30 }), /Protokoll: Versionierung nicht aktiv/);
  await assert.rejects(check('ciruno-governance', 'ciruno-zeuge', { requireImmutable: true, minLockDays: 30 }), /GOVERNANCE/);
  await assert.rejects(check('ciruno-loeschprotokoll', 'ciruno-ohne-sperre', { requireImmutable: true, minLockDays: 30 }), /Zeuge: Versionierung nicht aktiv/);
  const warned = await quiet(() => check('ciruno-ohne-sperre', 'ciruno-zeuge', { requireImmutable: false }));
  assert.equal(warned.warnings.length, 1, 'ohne Pflicht nur Warnung');
  // Verzeichnis-Treiber mit Pflicht → abgelehnt
  const dir = tmp('ciruno-loeschprotokoll-');
  const d = createDeletions({ db: fakeDb, config: { deletionLog: { url: `dir:${dir}`, key: DELETION_LOG_TEST_KEY, create: true, requireImmutable: true, minLockDays: 30 } }, clock, secret: 'x', tickets: {}, media: {} });
  await assert.rejects(d.checkStores(), /Verzeichnis \(keine Objektsperre möglich\)/);

  // Anwendung mit Protokoll UND Zeuge im Objektspeicher, Kernfall: Verkürzen geht dort gar nicht (Löschen gesperrt)
  const s = await start({ env: { CIRUNO_DELETION_LOG: `s3://ciruno-loeschprotokoll/${p}a`, CIRUNO_DELETION_LOG_S3_ENDPOINT: S3, CIRUNO_DELETION_LOG_S3_REGION: 'eu-central-1',
    CIRUNO_DELETION_LOG_S3_ACCESS_KEY: 'test', CIRUNO_DELETION_LOG_S3_SECRET_KEY: 'test', CIRUNO_DELETION_LOG_WITNESS: `s3://ciruno-zeuge/${p}a`,
    CIRUNO_DELETION_LOG_REQUIRE_IMMUTABLE: '1', CIRUNO_DELETION_LOG_MIN_LOCK_DAYS: '30' } });
  try {
    const a = await person(s, 'Jakob');
    assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
    const w = await createDeletionLog(cfgFor('ciruno-loeschprotokoll', 'ciruno-zeuge', { ...s3cfg('ciruno-loeschprotokoll', `${p}a`), witness: s3cfg('ciruno-zeuge', `${p}a`) })).readWitness();
    assert.equal(w.seq, 2, 'Kontrollpunkt im zweiten Bucket');
    assert.ok(s.api.deletionStores.log.lock.mode === 'COMPLIANCE');
  } finally { await s.stop(); }
});
