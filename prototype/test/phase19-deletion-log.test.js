// Phase 19: Gelöschte Konten bleiben gelöscht – auch nach dem Einspielen älterer Datenbanksicherungen.
// Echte Abläufe: pg_dump (Custom-Format) → pg_restore in eine NEUE Datenbank → Anwendung startet auf der Kopie mit
// demselben unabhängigen Löschprotokoll (Verzeichnis außerhalb der Datenbank) → fehlende Löschungen werden angewandt.
// Außerdem: Protokoll nicht erreichbar / beschädigt / unvollständig / fremd, wiederholte und gleichzeitige Löschungen,
// Folgen für Tickets, Chat, Benachrichtigungen, Bilder und Sitzungen.
process.env.TZ = 'Europe/Berlin';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { deflateSync, crc32 } from 'node:zlib';
import { start, client, login, DELETION_LOG_TEST_KEY } from './helpers.js';
import { createEmptyDatabase } from './pg.js';
import { createDeletionLog, DeletionLogError } from '../server/deletion-log.js';
import { loadConfig } from '../server/config.js';

const run = promisify(execFile);
let pgTools = null;
const havePgTools = async () => { if (pgTools === null) { try { await run('pg_dump', ['--version']); await run('pg_restore', ['--version']); pgTools = true; } catch { pgTools = false; } } return pgTools; };

const copies = [];
process.once('beforeExit', async () => { for (const c of copies) await c.drop().catch(() => {}); });

/** Gemeinsames Löschprotokoll außerhalb der Datenbank (wie ein eigener Datenträger) */
const made = [];
function logDir() { const d = mkdtempSync(join(tmpdir(), 'ciruno-loeschprotokoll-')); made.push(d); return d; }
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const envFor = (dir) => ({ CIRUNO_DELETION_LOG: `dir:${dir}` });
async function backup(s, work, name) {
  const file = join(work, `${name}.dump`);
  await run('pg_dump', ['--format=custom', '--file', file, '--dbname', s.database.url]);
  return file;
}
async function restore(file) {
  const copy = await createEmptyDatabase('p19r'); copies.push(copy);
  await run('pg_restore', ['--exit-on-error', '--single-transaction', '--dbname', copy.url, file]);
  return copy;
}
const person = async (s, name) => {
  const contact = `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@example.org`;
  const c = await login(s.base, contact, { firstName: name, plz: '54321', rulesAccepted: true });
  const me = (await c.get('/api/me')).body;
  return { c, contact, id: me.user?.id || me.id };
};
const exists = async (db, id) => !!(await db.prepare('SELECT 1 AS x FROM users WHERE id = ?').get(id));
const entriesIn = (dir) => readdirSync(dir).filter((n) => /^\d{12}\.json$/.test(n)).sort();

test('Grundlage: Löschung steht vor dem Löschen im externen Protokoll (Kette, Signatur, keine Kontaktdaten)', async () => {
  const dir = logDir();
  const s = await start({ env: envFor(dir) });
  try {
    assert.deepEqual(entriesIn(dir), ['000000000001.json'], 'Startanker beim ersten Start angelegt');
    const anker = JSON.parse(readFileSync(join(dir, '000000000001.json'), 'utf8'));
    assert.equal(anker.kind, 'genesis'); assert.ok(anker.log.length >= 16);
    const a = await person(s, 'Ada');
    assert.ok(a.id, 'Konto-ID ermittelt');
    const r = await a.c.post('/api/me/delete', { confirm: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(await exists(s.db, a.id), false);
    const files = entriesIn(dir); assert.equal(files.length, 2);
    const raw = readFileSync(join(dir, files[1]), 'utf8'); const e = JSON.parse(raw);
    assert.equal(e.kind, 'account'); assert.equal(e.account, a.id); assert.equal(e.by, 'self'); assert.equal(e.seq, 2);
    assert.ok(!raw.includes(a.contact) && !raw.includes('Ada') && !raw.includes('@'), 'keine E-Mail, kein Name im Protokoll');
    const row = await s.db.prepare('SELECT seq, account_id, source FROM account_deletions WHERE seq = 2').get();
    assert.equal(row.account_id, a.id); assert.equal(row.source, 'request');
    // Zweite Löschung desselben Kontos ist nicht möglich: Sitzung ist weg
    assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 401);
  } finally { await s.stop(); }
});

test('Alte Sicherung: Konto gelöscht, Sicherung von VORHER eingespielt → Konto bleibt gelöscht; Sicherung von NACHHER → nichts nachzuholen', { timeout: 180_000 }, async (t) => {
  if (!(await havePgTools())) { t.skip('pg_dump/pg_restore fehlen'); return; }
  const dir = logDir(); const work = mkdtempSync(join(tmpdir(), 'ciruno-p19-'));
  const s = await start({ env: envFor(dir) });
  let s2; let s3;
  try {
    const a = await person(s, 'Berta');
    const vorher = await backup(s, work, 'vorher');
    assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
    const nachher = await backup(s, work, 'nachher'); // „unmittelbar danach“
    await s.stop();

    const copy = await restore(vorher);
    assert.equal(await (async () => { const { createDatabase } = await import('../server/db.js'); const d = createDatabase({ url: copy.url, poolMax: 1 }); try { return await exists(d, a.id); } finally { await d.close(); } })(), true, 'die alte Sicherung enthält das Konto noch');
    s2 = await start({ database: copy, dir: `${work}/r1`, env: envFor(dir) });
    assert.equal(await exists(s2.db, a.id), false, 'nach dem Start ist das Konto wieder gelöscht');
    assert.equal((await s2.db.prepare('SELECT count(*)::int AS n FROM account_deletions').get()).n, 2);
    // Anmeldung mit der alten Sitzung (Cookie aus der Zeit vor der Löschung) geht nicht
    const old = client(s2.base);
    const me = await old.raw('GET', '/api/me', undefined, { Cookie: a.c.cookie });
    assert.equal(me.body.user, null, 'alte Sitzung meldet niemanden an');
    await s2.stop(); s2 = null;

    const copy2 = await restore(nachher);
    s3 = await start({ database: copy2, dir: `${work}/r2`, env: envFor(dir) });
    assert.equal(await exists(s3.db, a.id), false);
  } finally { await s2?.stop(); await s3?.stop(); rmSync(work, { recursive: true, force: true }); }
});

test('Mehrere Sicherungen, mehrere Konten, älteste eingespielt; Wiederherstellung mehrfach hintereinander; Team-Löschung', { timeout: 240_000 }, async (t) => {
  if (!(await havePgTools())) { t.skip('pg_dump/pg_restore fehlen'); return; }
  const dir = logDir(); const work = mkdtempSync(join(tmpdir(), 'ciruno-p19-'));
  const s = await start({ env: envFor(dir) });
  const started = [];
  try {
    const team = await login(s.base, 'team@example.org');
    const [a, b, c, d] = [await person(s, 'Anna'), await person(s, 'Bernd'), await person(s, 'Clara'), await person(s, 'Dora')];
    const b0 = await backup(s, work, 'b0');
    assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
    const b1 = await backup(s, work, 'b1');
    assert.equal((await b.c.post('/api/me/delete', { confirm: true })).status, 200);
    assert.equal((await c.c.post('/api/me/delete', { confirm: true })).status, 200);
    const b2 = await backup(s, work, 'b2');
    assert.equal((await d.c.post('/api/me/delete', { confirm: true })).status, 200);
    // Gruppenkonto vom Team gelöscht (zweiter Löschweg)
    // ein Gruppenkonto ohne eigene Community (solche Konten darf das Team löschen)
    const grp = await s.db.prepare("SELECT u.id FROM users u WHERE u.role = 'provider' AND NOT EXISTS (SELECT 1 FROM community_members m WHERE m.user_id = u.id AND m.role = 'owner') ORDER BY u.id LIMIT 1").get();
    assert.ok(grp, 'Beispieldaten enthalten ein Gruppenkonto ohne Community');
    const tg = await team.post(`/api/team/accounts/${grp.id}/delete`, { confirm: true, reason: 'Pilot beendet, Konto auf Wunsch gelöscht' });
    assert.equal(tg.status, 200, JSON.stringify(tg.body));
    const teamDeleted = [grp.id];
    await s.stop();
    const gone = [a.id, b.id, c.id, d.id, ...teamDeleted];

    for (const [file, label] of [[b0, 'b0'], [b1, 'b1'], [b2, 'b2'], [b0, 'b0 erneut']]) {
      const copy = await restore(file);
      const sx = await start({ database: copy, dir: `${work}/${label.replace(' ', '-')}`, env: envFor(dir) }); started.push(sx);
      for (const id of gone) assert.equal(await exists(sx.db, id), false, `${label}: Konto ${id.slice(0, 8)} bleibt gelöscht`);
      assert.equal((await sx.db.prepare('SELECT count(*)::int AS n FROM account_deletions').get()).n, 1 + gone.length, `${label}: alle Einträge angewandt`);
      // Neustart auf derselben Kopie: idempotent, nichts mehr nachzuholen
      await sx.stop(); started.pop();
      const again = await start({ database: copy, dir: `${work}/${label.replace(' ', '-')}-2`, env: envFor(dir) }); started.push(again);
      assert.equal(again.api.deletionCheck.applied, 0, `${label}: zweiter Start wendet nichts erneut an`);
      await again.stop(); started.pop();
    }
    // Personen, die nicht gelöscht wurden, sind in jeder Kopie noch da (Abgleich löscht nichts Fremdes)
    const copy = await restore(b2);
    const sx = await start({ database: copy, dir: `${work}/b2-check`, env: envFor(dir) }); started.push(sx);
    assert.equal(await exists(sx.db, (await sx.db.prepare("SELECT id FROM users WHERE contact = 'monika@example.org'").get()).id), true);
  } finally { for (const x of started) await x.stop().catch(() => {}); rmSync(work, { recursive: true, force: true }); }
});

test('Protokoll nicht erreichbar: Löschen wird abgelehnt (503), Konto bleibt unverändert; Start verweigert', async () => {
  const dir = logDir();
  const s = await start({ env: envFor(dir) });
  try {
    const a = await person(s, 'Emil');
    renameSync(dir, `${dir}-weg`); writeFileSync(dir, 'kein Verzeichnis'); // Datenträger fehlt / falsch eingebunden
    const r = await a.c.post('/api/me/delete', { confirm: true });
    assert.equal(r.status, 503, JSON.stringify(r.body));
    assert.equal(r.body.error, 'deletion_log_unavailable');
    assert.equal(await exists(s.db, a.id), true, 'nichts gelöscht, was eine Wiederherstellung nicht überleben würde');
    assert.equal((await a.c.get('/api/me')).status, 200, 'Sitzung noch gültig');
    // Ein zweiter Prozess startet mit diesem Protokoll nicht
    await assert.rejects(start({ database: s.database, dir: `${s.tmp}-b`, env: envFor(dir) }), (e) => e instanceof DeletionLogError && e.code === 'unreachable');
    // Datenträger wieder da → Löschen klappt
    rmSync(dir); renameSync(`${dir}-weg`, dir);
    assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
    assert.equal(await exists(s.db, a.id), false);
  } finally { await s.stop(); }
});

test('Protokoll beschädigt, verändert, unvollständig, fremd oder mit falschem Schlüssel: Start wird verweigert', { timeout: 120_000 }, async () => {
  const dir = logDir();
  const s = await start({ env: envFor(dir) });
  const people = [];
  for (const n of ['Fritz', 'Greta', 'Hugo']) people.push(await person(s, n));
  for (const p of people) assert.equal((await p.c.post('/api/me/delete', { confirm: true })).status, 200);
  await s.stop();
  const files = entriesIn(dir); assert.equal(files.length, 4);
  const tryStart = (d, env = {}) => start({ database: s.database, dir: `${s.tmp}-${randomUUID().slice(0, 6)}`, env: { ...envFor(d), ...env } });
  const copyDir = () => { const d = logDir(); for (const f of files) writeFileSync(join(d, f), readFileSync(join(dir, f))); return d; };

  // 1. Unverändert: startet
  const ok = await tryStart(dir); assert.equal(ok.api.deletionCheck.applied, 0); await ok.stop();
  // 2. Inhalt verändert (andere Konto-ID eingesetzt) → Signatur passt nicht
  let d = copyDir(); const e3 = JSON.parse(readFileSync(join(d, files[2]), 'utf8')); e3.account = randomUUID();
  writeFileSync(join(d, files[2]), JSON.stringify(e3));
  await assert.rejects(tryStart(d), (e) => e.code === 'corrupt');
  // 3. Kein JSON mehr (Datenträgerfehler)
  d = copyDir(); writeFileSync(join(d, files[1]), '{"v":1,"seq":2,'); await assert.rejects(tryStart(d), (e) => e.code === 'corrupt');
  // 4. Eintrag in der Mitte fehlt → Lücke
  d = copyDir(); rmSync(join(d, files[2])); await assert.rejects(tryStart(d), (e) => e.code === 'incomplete');
  // 5. Letzter Eintrag fehlt, die Datenbank kennt ihn aber → unvollständig
  d = copyDir(); rmSync(join(d, files[3])); await assert.rejects(tryStart(d), (e) => e.code === 'incomplete');
  // 6. Eintrag gegen eine gültig signierte Kopie aus einem anderen Protokoll getauscht → Kette bricht
  const other = logDir(); const o = await start({ env: envFor(other) }); const op = await person(o, 'Ida');
  await op.c.post('/api/me/delete', { confirm: true }); await o.stop();
  d = copyDir(); writeFileSync(join(d, files[1]), readFileSync(join(other, '000000000002.json'))); await assert.rejects(tryStart(d), (e) => e.code === 'corrupt');
  // 7. Fremdes Protokoll (anderer Startanker) → passt nicht zu dieser Datenbank
  await assert.rejects(tryStart(other), (e) => ['mismatch', 'incomplete'].includes(e.code));
  // 8. Leeres Protokoll (verloren, neu angelegt) → verweigert
  await assert.rejects(tryStart(logDir()), (e) => e.code === 'incomplete');
  // 9. Falscher Schlüssel → Signaturen ungültig
  await assert.rejects(tryStart(dir, { CIRUNO_DELETION_LOG_KEY: 'x'.repeat(40) }), (e) => e.code === 'corrupt');
  // Die Datenbank blieb unverändert: alle drei Konten weiterhin gelöscht
  const fin = await tryStart(dir); for (const p of people) assert.equal(await exists(fin.db, p.id), false); await fin.stop();
});

test('Wiederherstellung ohne gültiges Protokoll: alte Sicherung + leeres/beschädigtes Protokoll startet nicht', { timeout: 120_000 }, async (t) => {
  if (!(await havePgTools())) { t.skip('pg_dump/pg_restore fehlen'); return; }
  const dir = logDir(); const work = mkdtempSync(join(tmpdir(), 'ciruno-p19-'));
  const s = await start({ env: envFor(dir) });
  try {
    const a = await person(s, 'Jonas');
    const b0 = await backup(s, work, 'b0');
    assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
    await s.stop();
    const copy = await restore(b0);
    // Die alte Sicherung kennt schon den Startanker → ein leeres Protokoll wird erkannt
    await assert.rejects(start({ database: copy, dir: `${work}/x1`, env: envFor(logDir()) }), (e) => e.code === 'incomplete');
    const broken = logDir(); for (const f of entriesIn(dir)) writeFileSync(join(broken, f), readFileSync(join(dir, f)));
    writeFileSync(join(broken, '000000000002.json'), 'kaputt');
    await assert.rejects(start({ database: copy, dir: `${work}/x2`, env: envFor(broken) }), (e) => e.code === 'corrupt');
    // Mit dem richtigen Protokoll: Konto gelöscht
    const ok = await start({ database: copy, dir: `${work}/x3`, env: envFor(dir) });
    assert.equal(await exists(ok.db, a.id), false); await ok.stop();
  } finally { rmSync(work, { recursive: true, force: true }); }
});

test('Gleichzeitig: viele Löschungen über zwei Instanzen + Abgleich parallel → lückenlose Kette, alles angewandt', { timeout: 120_000 }, async () => {
  const dir = logDir();
  const s = await start({ env: envFor(dir) });
  const s2 = await start({ database: s.database, dir: `${s.tmp}-zwei`, env: envFor(dir) }); // zweite Instanz, gleiche Datenbank, gleiches Protokoll
  try {
    const people = [];
    for (const n of ['Karl', 'Lena', 'Mia', 'Nils', 'Olga', 'Paul', 'Rosa', 'Sven']) people.push(await person(s, n));
    const c2 = people.map((p, i) => (i % 2 ? client(s2.base) : p.c));
    // Sitzung auf die zweite Instanz übertragen (gleiche Datenbank)
    const calls = people.map((p, i) => (i % 2 ? c2[i].raw('POST', '/api/me/delete', { confirm: true }, { Cookie: p.c.cookie }) : p.c.post('/api/me/delete', { confirm: true })));
    const recon = [s.api.reconcileDeletions(), s2.api.reconcileDeletions(), s.api.reconcileDeletions()];
    const res = await Promise.all([...calls, ...recon]);
    res.slice(0, 8).forEach((r, i) => assert.equal(r.status, 200, `${i}: ${JSON.stringify(r.body)}`));
    for (const p of people) assert.equal(await exists(s.db, p.id), false);
    const log = createDeletionLog({ url: `dir:${dir}`, key: DELETION_LOG_TEST_KEY });
    const entries = await log.load(); // prüft Lückenlosigkeit, Kette und Signaturen
    assert.equal(entries.length, 9);
    assert.deepEqual(new Set(entries.slice(1).map((e) => e.account)), new Set(people.map((p) => p.id)));
    assert.equal((await s.db.prepare('SELECT count(*)::int AS n FROM account_deletions').get()).n, 9);
  } finally { await s2.stop(); await s.stop(); }
});

test('Protokoll allein: gleichzeitige Schreiber ohne Sperre erzeugen keine Lücken und keine doppelten Nummern', async () => {
  const dir = logDir();
  const a = createDeletionLog({ url: `dir:${dir}`, key: 'k'.repeat(40), create: true });
  const b = createDeletionLog({ url: `dir:${dir}`, key: 'k'.repeat(40), create: true });
  await a.init('2026-12-01T00:00:00Z');
  const res = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).append({ account: `konto-${i}`, role: 'person', by: 'self', at: '2026-12-01T00:00:00Z' })));
  assert.equal(new Set(res.map((r) => r.seq)).size, 20);
  const entries = await a.load(); assert.equal(entries.length, 21);
  assert.deepEqual(entries.map((e) => e.seq), Array.from({ length: 21 }, (_, i) => i + 1));
  // Doppelte Löschung desselben Kontos ist erlaubt und schadet nicht (Abgleich ist idempotent)
  await a.append({ account: 'konto-1', role: 'person', by: 'team', at: '2026-12-01T00:00:00Z' });
  assert.equal((await a.load()).length, 22);
  // Ohne Startanker wird nichts angehängt
  const empty = createDeletionLog({ url: `dir:${logDir()}`, key: 'k'.repeat(40) });
  await assert.rejects(empty.append({ account: 'x', at: 'y' }), (e) => e.code === 'incomplete');
});

test('Löschregeln nach Abgleich: Tickets, Chat, Benachrichtigungen, offene Bild-Uploads, Sitzungen; nach Wiederherstellung alle Zugänge ungültig', { timeout: 180_000 }, async (t) => {
  if (!(await havePgTools())) { t.skip('pg_dump/pg_restore fehlen'); return; }
  const dir = logDir(); const work = mkdtempSync(join(tmpdir(), 'ciruno-p19-'));
  const s = await start({ env: envFor(dir) });
  let s2;
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const monika = await login(s.base, 'monika@example.org');
    const monikaId = (await s.db.prepare("SELECT id FROM users WHERE contact = 'monika@example.org'").get()).id;
    // Veranstaltung mit Tickets
    const ev = await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, title: 'Laternenumzug durch den Ortskern', description: 'Wir ziehen mit Laternen durch den Ort. Treffpunkt am Brunnen, danach Kinderpunsch im Gemeindehaus.',
      category: 'natur', cover: 'blatt', date: '2026-12-19', start: '17:00', end: '19:00', place: { name: 'Brunnen am Markt', address: 'Marktplatz 1, 54321 Musterstadt', district: 'Mitte' },
      publicVenue: true, accessibility: 'Ebener Weg.', visibility: 'public', seats: null, pricing: 'free' });
    assert.equal(ev.status, 200, JSON.stringify(ev.body)); const id = ev.body.event.id;
    for (const [c, p] of [[gerd, 'submit'], [team, 'approve'], [gerd, 'publish']]) assert.equal((await c.post(p === 'approve' ? `/api/team/events/${id}/approve` : `/api/events/${id}/${p}`)).status, 200);
    const ty = (await gerd.post(`/api/events/${id}/ticket-types`, { name: 'Teilnahme', quota: 10, perOrderMax: 3, status: 'on_sale' })).body.type;
    const o = await monika.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: ty.id, quantity: 2 }], idempotencyKey: randomUUID() });
    assert.equal((await monika.post(`/api/ticket-orders/${o.body.order.id}/confirm`)).status, 200);
    // Offener Bild-Upload (Beitrag begonnen, nie abgeschickt) – als Datensatz wie vom Upload-Endpunkt
    const mid = `m-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    await s.db.prepare("INSERT INTO media (id, owner_type, owner_id, purpose, mime, width, height, size, sha256, created_by, created_at, storage, storage_key) VALUES (?, 'upload', ?, 'post', 'image/png', 16, 16, 10, ?, ?, now(), 'database', ?)")
      .run(mid, `c-x|${monikaId}`, 'a'.repeat(64), monikaId, mid);
    // Benachrichtigung für Monika
    const notes = (await s.db.prepare('SELECT count(*)::int AS n FROM notifications WHERE user_id = ?').get(monikaId)).n;
    // Andere Person mit gültiger Sitzung + offene Pilot-Einladung (werden nach einer Wiederherstellung ungültig)
    const hanne = await login(s.base, 'hanne@example.org');
    assert.ok((await hanne.get('/api/me')).body.user, 'Hanne ist im laufenden System angemeldet …');
    const b0 = await backup(s, work, 'b0');
    // Monika löscht ihr Konto
    const del = await monika.post('/api/me/delete', { confirm: true });
    assert.equal(del.status, 200, JSON.stringify(del.body));
    assert.equal((await s.db.prepare('SELECT count(*)::int AS n FROM media WHERE id = ?').get(mid)).n, 0, 'offener Upload sofort entfernt');
    await s.stop();

    const copy = await restore(b0);
    const { createDatabase } = await import('../server/db.js');
    const raw = createDatabase({ url: copy.url, poolMax: 1 });
    const before = {
      tickets: (await raw.prepare("SELECT count(*)::int AS n FROM tickets WHERE holder_user_id = ? AND status = 'valid'").get(monikaId)).n,
      sessions: (await raw.prepare('SELECT count(*)::int AS n FROM sessions').get()).n,
      upload: (await raw.prepare('SELECT count(*)::int AS n FROM media WHERE id = ?').get(mid)).n,
    };
    await raw.close();
    assert.equal(before.tickets, 2, 'alte Sicherung: gültige Tickets'); assert.ok(before.sessions >= 3); assert.equal(before.upload, 1);

    // Ablauf wie restore.sh: erst Abgleich nach Wiederherstellung (ohne Nutzerzugriff), dann Start
    const out = await run(process.execPath, ['scripts/deletion-log.js', 'apply', '--after-restore'], {
      cwd: new URL('..', import.meta.url).pathname,
      env: { ...process.env, DATABASE_URL: copy.url, SENCON_SECRET: 'test-secret', CIRUNO_MEDIA_DIR: join(work, 'media'), CIRUNO_DELETION_LOG: `dir:${dir}`, CIRUNO_DELETION_LOG_KEY: DELETION_LOG_TEST_KEY, ...(s.role ? { CIRUNO_DB_APP_ROLE: s.role } : {}), SENCON_SEED: '0', CIRUNO_DB_QUIET_RLS: '1', SENCON_NOW: '2026-12-07T10:00' },
    });
    const report = JSON.parse(out.stdout.trim().split('\n').at(-1));
    assert.equal(report.ok, true, out.stdout);
    assert.ok(report.invalidated.sessions >= 2, 'alle Sitzungen der Sicherung ungültig');
    s2 = await start({ database: copy, dir: `${work}/r`, env: envFor(dir) });
    assert.equal(await exists(s2.db, monikaId), false, 'Konto gelöscht');
    const tk = await s2.db.prepare('SELECT status, holder_user_id FROM tickets WHERE order_id = ?').all(o.body.order.id);
    assert.equal(tk.length, 2); assert.ok(tk.every((x) => x.status !== 'valid' && x.holder_user_id === null), 'Tickets beendet, ohne Personenbezug');
    assert.equal((await s2.db.prepare('SELECT count(*)::int AS n FROM notifications WHERE user_id = ?').get(monikaId)).n, 0, `Benachrichtigungen entfernt (vorher ${notes})`);
    assert.equal((await s2.db.prepare('SELECT count(*)::int AS n FROM media WHERE id = ?').get(mid)).n, 0, 'offener Upload entfernt');
    assert.equal((await s2.db.prepare('SELECT count(*)::int AS n FROM sessions').get()).n, 0, 'keine alte Sitzung gültig');
    const h2 = client(s2.base); assert.equal((await h2.raw('GET', '/api/me', undefined, { Cookie: hanne.cookie })).body.user, null, '… ihre Sitzung aus der Sicherung gilt nicht mehr');
    // Chat/Beiträge: Texte bleiben ohne Verfasser (geltende Regel ON DELETE SET NULL) – kein Verweis auf das Konto mehr
    for (const tbl of ['chat_messages', 'community_posts', 'post_comments', 'tenant_posts', 'tickets', 'ticket_orders']) {
      const col = tbl.startsWith('ticket') ? (tbl === 'tickets' ? 'holder_user_id' : 'buyer_user_id') : 'author_id';
      const has = (await s2.db.prepare('SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = ? AND column_name = ?').get(tbl, col)).n;
      assert.equal(has, 1, `${tbl}.${col} vorhanden`);
      assert.equal((await s2.db.prepare(`SELECT count(*)::int AS n FROM ${tbl} WHERE ${col} = ?`).get(monikaId)).n, 0, `${tbl}: kein Verweis auf das gelöschte Konto`);
    }
  } finally { await s2?.stop(); rmSync(work, { recursive: true, force: true }); }
});

test('Konfiguration: Löschprotokoll im Betrieb Pflicht, eigener Schlüssel, nur dir:/s3://, S3 nur über https', () => {
  const base = { NODE_ENV: 'production', SENCON_SECRET: 'x'.repeat(40), DATABASE_URL: 'postgresql://a@b/c', CIRUNO_PUBLIC_URL: 'https://pilot.ciruno-pruefung.de',
    CIRUNO_CONTACT_EMAIL: 'team@ciruno-pruefung.de', CIRUNO_CONTACT_PHONE: '+49 30 1234567', CIRUNO_CONTACT_PHONE_HOURS: 'Mo–Fr 9–16 Uhr', CIRUNO_MAIL_PROVIDER: 'none', CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' };
  assert.throws(() => loadConfig(base), /CIRUNO_DELETION_LOG fehlt/);
  assert.throws(() => loadConfig({ ...base, CIRUNO_DELETION_LOG: 'dir:/var/lib/ciruno/deletion-log' }), /CIRUNO_DELETION_LOG_KEY/);
  assert.throws(() => loadConfig({ ...base, CIRUNO_DELETION_LOG: 'dir:/x', CIRUNO_DELETION_LOG_KEY: 'kurz' }), /CIRUNO_DELETION_LOG_KEY/);
  assert.throws(() => loadConfig({ ...base, CIRUNO_DELETION_LOG: 'ftp://x', CIRUNO_DELETION_LOG_KEY: 'k'.repeat(40) }), /ungültig/);
  assert.throws(() => loadConfig({ ...base, CIRUNO_DELETION_LOG: 's3://ciruno-loeschprotokoll', CIRUNO_DELETION_LOG_KEY: 'k'.repeat(40), CIRUNO_DELETION_LOG_S3_ENDPOINT: 'http://s3.example' }), /https/);
  // Phase 20: Zeuge an einem anderen Ort Pflicht; im Betrieb (production) zusätzlich Mindest-Sperrfrist der Objektsperre
  const lg = { ...base, CIRUNO_DELETION_LOG: 'dir:/var/lib/ciruno/deletion-log', CIRUNO_DELETION_LOG_KEY: 'k'.repeat(40) };
  assert.throws(() => loadConfig(lg), /CIRUNO_DELETION_LOG_WITNESS fehlt/);
  assert.throws(() => loadConfig({ ...lg, CIRUNO_DELETION_LOG_WITNESS: 'dir:/var/lib/ciruno/deletion-log/' }), /anderer Speicherort/);
  assert.throws(() => loadConfig({ ...lg, CIRUNO_DELETION_LOG_WITNESS: 'dir:/w' }), /CIRUNO_DELETION_LOG_MIN_LOCK_DAYS fehlt/);
  assert.throws(() => loadConfig({ ...lg, CIRUNO_DELETION_LOG_WITNESS: 'dir:/w', CIRUNO_DELETION_LOG_MIN_LOCK_DAYS: '0' }), /ganze Zahl/);
  assert.throws(() => loadConfig({ ...lg, CIRUNO_DELETION_LOG_WITNESS: 's3://zeuge', CIRUNO_DELETION_LOG_WITNESS_S3_ENDPOINT: 'http://s3.example', CIRUNO_DELETION_LOG_MIN_LOCK_DAYS: '35' }), /https/);
  const c = loadConfig({ ...lg, CIRUNO_DELETION_LOG_WITNESS: 'dir:/var/lib/ciruno/deletion-log-witness', CIRUNO_DELETION_LOG_MIN_LOCK_DAYS: '35', CIRUNO_DELETION_LOG_KEY_PREVIOUS: 'a'.repeat(40) + ',' + 'b'.repeat(40) });
  assert.equal(c.deletionLog.requireWitness, true); assert.equal(c.deletionLog.requireImmutable, true, 'Betrieb verlangt Objektsperre');
  assert.equal(c.deletionLog.minLockDays, 35); assert.equal(c.deletionLog.previousKeys.length, 2);
  assert.equal(c.deletionLog.create, false, 'im Betrieb legt die Anwendung das Verzeichnis nicht selbst an (fehlender Datenträger fällt auf)');
  assert.ok(!JSON.stringify(loadConfig({})).includes('deletion-log') || loadConfig({}).deletionLog.create === true);
});

test('Eintrag steht im Protokoll, Datenbank-Transaktion scheiterte danach → nächster Abgleich holt die Löschung nach; neues Konto mit gleicher Adresse bleibt', async () => {
  const dir = logDir();
  const s = await start({ env: envFor(dir) });
  try {
    const a = await person(s, 'Tilda');
    // Wie nach einem Absturz zwischen Protokolleintrag und Commit: Eintrag vorhanden, Konto noch da
    const log = createDeletionLog({ url: `dir:${dir}`, key: DELETION_LOG_TEST_KEY });
    await log.append({ account: a.id, role: 'person', by: 'self', at: new Date().toISOString() });
    assert.equal(await exists(s.db, a.id), true);
    const r = await s.api.reconcileDeletions();
    assert.equal(r.applied, 1); assert.equal(r.accountsRemoved, 1);
    assert.equal(await exists(s.db, a.id), false);
    assert.equal((await a.c.get('/api/me')).body.user, null, 'Sitzung beendet');
    // Dieselbe Adresse registriert sich neu → neues Konto (neue ID), vom Protokoll nicht betroffen
    const again = await login(s.base, a.contact, { firstName: 'Tilda', plz: '54321', rulesAccepted: true });
    const id2 = (await again.get('/api/me')).body.user.id;
    assert.notEqual(id2, a.id);
    assert.equal((await s.api.reconcileDeletions()).applied, 0);
    assert.equal(await exists(s.db, id2), true, 'Abgleich löscht nur protokollierte Konto-IDs');
  } finally { await s.stop(); }
});

// Objektspeicher (S3-kompatibel, Versionierung + Objektsperre). Läuft nur, wenn ein Test-Endpunkt angegeben ist
// (z. B. lokaler S3-Testserver): CIRUNO_TEST_S3_ENDPOINT, CIRUNO_TEST_S3_BUCKET. Sonst übersprungen – nicht als bestanden gezählt.
test('Objektspeicher: anhängen, gleichzeitig, bedingtes Schreiben, Überschreiben/Löschen erkannt, Anwendung startet damit', { timeout: 120_000 }, async (t) => {
  const endpoint = process.env.CIRUNO_TEST_S3_ENDPOINT; const bucket = process.env.CIRUNO_TEST_S3_BUCKET;
  if (!endpoint || !bucket) { t.skip('Kein S3-Testendpunkt (CIRUNO_TEST_S3_ENDPOINT) – Objektspeicher hier nicht geprüft'); return; }
  const prefix = `test-${randomUUID().slice(0, 8)}`;
  const cfg = { url: `s3://${bucket}/${prefix}`, key: 's'.repeat(40), s3: { endpoint, region: 'eu-central-1', accessKey: 'test', secretKey: 'test' } };
  const a = createDeletionLog(cfg); const b = createDeletionLog(cfg);
  await a.init('2026-12-01T00:00:00Z'); await b.init('2026-12-01T00:00:00Z'); // zweiter Anker wird durch bedingtes Schreiben abgewiesen
  const res = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? a : b).append({ account: `konto-${i}`, role: 'person', by: 'self', at: '2026-12-01T00:00:00Z' })));
  assert.equal(new Set(res.map((r) => r.seq)).size, 10);
  const entries = await a.load(); assert.equal(entries.length, 11); assert.equal(entries[0].kind, 'genesis');
  // Überschreiben eines Eintrags (z. B. mit gestohlenem Zugang ohne If-None-Match): Original bleibt maßgeblich
  const name = '000000000003.json'; const orig = entries[2];
  const fake = JSON.stringify({ ...orig, account: 'jemand-anderes' });
  const { createHmac, createHash } = await import('node:crypto');
  const sign = async (method, key, body = '') => {
    // kleiner SigV4-Aufruf ohne Bedingung – nur für diesen Angriffstest
    const u = new URL(endpoint); const d = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); const day = d.slice(0, 8);
    const path = `/${bucket}/${key}`; const ph = createHash('sha256').update(body).digest('hex');
    const h = { host: u.host, 'x-amz-content-sha256': ph, 'x-amz-date': d, 'content-md5': createHash('md5').update(body).digest('base64') };
    const sh = Object.keys(h).sort(); const creq = [method, path, '', sh.map((k) => `${k}:${h[k]}\n`).join(''), sh.join(';'), ph].join('\n');
    const scope = `${day}/eu-central-1/s3/aws4_request`; const hm = (k, x) => createHmac('sha256', k).update(x).digest();
    const sig = createHmac('sha256', hm(hm(hm(hm('AWS4test', day), 'eu-central-1'), 's3'), 'aws4_request')).update(['AWS4-HMAC-SHA256', d, scope, createHash('sha256').update(creq).digest('hex')].join('\n')).digest('hex');
    return await fetch(`${u.origin}${path}`, { method, headers: { ...h, authorization: `AWS4-HMAC-SHA256 Credential=test/${scope}, SignedHeaders=${sh.join(';')}, Signature=${sig}` }, body: method === 'PUT' ? body : undefined });
  };
  assert.equal((await sign('PUT', `${prefix}/${name}`, fake)).status, 200, 'Speicher nimmt eine neue Version an');
  const after = await createDeletionLog(cfg).load();
  assert.equal(after[2].account, orig.account, 'gelesen wird die Originalversion');
  // Löschen (setzt nur einen Löschmarker) → Original bleibt lesbar
  await sign('DELETE', `${prefix}/000000000004.json`);
  assert.equal((await createDeletionLog(cfg).load()).length, 11);
  // Falscher Zugang → klarer Fehler
  await assert.rejects(createDeletionLog({ ...cfg, s3: { ...cfg.s3, endpoint: 'http://127.0.0.1:1' } }).load(), (e) => e.code === 'unreachable');

  // Anwendung mit S3-Protokoll: Löschung landet im Objektspeicher
  const p2 = `app-${randomUUID().slice(0, 8)}`;
  const s = await start({ env: { CIRUNO_DELETION_LOG: `s3://${bucket}/${p2}`, CIRUNO_DELETION_LOG_S3_ENDPOINT: endpoint, CIRUNO_DELETION_LOG_S3_REGION: 'eu-central-1', CIRUNO_DELETION_LOG_S3_ACCESS_KEY: 'test', CIRUNO_DELETION_LOG_S3_SECRET_KEY: 'test' } });
  try {
    const u = await person(s, 'Ute');
    assert.equal((await u.c.post('/api/me/delete', { confirm: true })).status, 200);
    const l = await createDeletionLog({ ...cfg, url: `s3://${bucket}/${p2}`, key: DELETION_LOG_TEST_KEY }).load();
    assert.equal(l.length, 2); assert.equal(l[1].account, u.id);
  } finally { await s.stop(); }
});

test('Eigene Inhalte (Beitrag, Kommentar, Chatnachricht) gelöscht → alte Sicherung eingespielt → bleiben gelöscht', { timeout: 180_000 }, async (t) => {
  if (!(await havePgTools())) { t.skip('pg_dump/pg_restore fehlen'); return; }
  const dir = logDir(); const work = mkdtempSync(join(tmpdir(), 'ciruno-p19-'));
  const s = await start({ env: envFor(dir) });
  let s2; let stopped = false;
  try {
    const helga = await login(s.base, 'helga@example.org'); const erika = await login(s.base, 'erika@example.org'); const hanne = await login(s.base, 'hanne@example.org');
    const geheim = 'Meine Handynummer ist 0170 0000000, ruft mich an';
    const chat = await hanne.post('/api/chat/channels/ch-seed-wf/messages', { text: geheim, clientId: `p19-${randomUUID().slice(0, 8)}` });
    assert.equal(chat.status, 200, JSON.stringify(chat.body)); const seq = chat.body.message.seq;
    const b0 = await backup(s, work, 'b0');
    // Erika löscht ihren Kommentar, Helga ihren Beitrag, Hanne ihre Nachricht
    const dc = await erika.post('/api/comments/cm-seed-1/delete'); assert.equal(dc.status, 200, `Kommentar: ${JSON.stringify(dc.body)}`);
    const dp = await helga.post('/api/posts/post-seed-1/delete'); assert.equal(dp.status, 200, `Beitrag: ${JSON.stringify(dp.body)}`);
    const d = await hanne.raw('DELETE', `/api/chat/messages/${seq}`);
    assert.equal(d.status, 200, JSON.stringify(d.body));
    const kinds = entriesIn(dir).slice(1).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
    assert.deepEqual(kinds.map((e) => e.ref), ['comment:cm-seed-1', 'post:post-seed-1', `chat:${seq}`]);
    for (const e of kinds) { const raw = JSON.stringify(e); assert.ok(!raw.includes('0170') && !raw.includes('Mühlbach'), 'kein Inhalt im Protokoll'); }
    await s.stop(); stopped = true;

    const copy = await restore(b0);
    s2 = await start({ database: copy, dir: `${work}/r`, env: envFor(dir) });
    assert.equal(s2.api.deletionCheck.contentReapplied, 3, 'drei Inhalte erneut gelöscht');
    assert.equal(s2.api.deletionCheck.accountsRemoved, 0, 'Konten bleiben');
    const p = await s2.db.prepare('SELECT status, body FROM community_posts WHERE id = ?').get('post-seed-1');
    assert.equal(p.status, 'deleted'); assert.equal(p.body, '');
    const c = await s2.db.prepare('SELECT status, body FROM post_comments WHERE id = ?').get('cm-seed-1');
    assert.equal(c.status, 'deleted'); assert.equal(c.body, '');
    const m = await s2.db.prepare('SELECT status, body FROM chat_messages WHERE seq = ?').get(seq);
    assert.equal(m.status, 'deleted'); assert.equal(m.body, '', 'Nachrichtentext nicht mehr vorhanden');
    assert.equal((await s2.db.prepare('SELECT count(*)::int AS n FROM post_likes WHERE post_id = ?').get('post-seed-1')).n, 0);
  } finally { if (!stopped) await s.stop(); await s2?.stop(); rmSync(work, { recursive: true, force: true }); }
});

test('Betriebsskript: verify / status melden Zustand und Fehlercode (status nach Wiederherstellung ohne Abgleich ≠ ok)', { timeout: 180_000 }, async (t) => {
  if (!(await havePgTools())) { t.skip('pg_dump/pg_restore fehlen'); return; }
  const dir = logDir(); const work = mkdtempSync(join(tmpdir(), 'ciruno-p19-'));
  const s = await start({ env: envFor(dir) });
  let stopped = false;
  const script = (args, url) => run(process.execPath, ['scripts/deletion-log.js', ...args], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, DATABASE_URL: url, SENCON_SECRET: 'test-secret', CIRUNO_MEDIA_DIR: join(work, 'media'), CIRUNO_DELETION_LOG: `dir:${dir}`, CIRUNO_DELETION_LOG_KEY: DELETION_LOG_TEST_KEY,
      ...(s.role ? { CIRUNO_DB_APP_ROLE: s.role } : {}), SENCON_SEED: '0', CIRUNO_DB_QUIET_RLS: '1', SENCON_NOW: '2026-12-07T10:00' },
  }).then((r) => ({ code: 0, out: JSON.parse(r.stdout.trim().split('\n').at(-1)) }), (e) => ({ code: e.code, out: JSON.parse(String(e.stdout).trim().split('\n').at(-1)) }));
  try {
    const a = await person(s, 'Vera');
    const b0 = await backup(s, work, 'b0');
    assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
    const v = await script(['verify'], s.database.url);
    assert.equal(v.code, 0); assert.equal(v.out.entries, 2);
    const st = await script(['status'], s.database.url);
    assert.equal(st.code, 0, JSON.stringify(st.out)); assert.equal(st.out.ok, true); assert.equal(st.out.appliedInDatabase, 2, 'App-Rolle sieht die Einträge im System-Kontext');
    await s.stop(); stopped = true;
    const copy = await restore(b0);
    const st2 = await script(['status'], copy.url);
    assert.equal(st2.code, 2, 'eingespielte Sicherung ohne Abgleich: Fehlercode'); assert.equal(st2.out.ok, false);
    assert.equal(st2.out.deletedAccountsStillPresent, 1); assert.equal(st2.out.missing, 1);
    const ap = await script(['apply', '--after-restore'], copy.url);
    assert.equal(ap.code, 0); assert.equal(ap.out.appliedAtStart, 1);
    const st3 = await script(['status'], copy.url);
    assert.equal(st3.code, 0); assert.equal(st3.out.ok, true);
    // Protokoll beschädigt → verify und apply schlagen mit Code 2 fehl
    writeFileSync(join(dir, '000000000002.json'), '{}');
    assert.equal((await script(['verify'], copy.url)).code, 2);
    assert.equal((await script(['apply', '--after-restore'], copy.url)).code, 2);
  } finally { if (!stopped) await s.stop(); rmSync(work, { recursive: true, force: true }); }
});

test('Gefälschter, korrekt verketteter Eintrag ohne gültige Signatur löscht kein Konto (nur die Signatur schützt davor)', { timeout: 120_000 }, async () => {
  const { createHash } = await import('node:crypto');
  const dir = logDir();
  const s = await start({ env: envFor(dir) });
  const victim = await person(s, 'Kim'); const gone = await person(s, 'Lea');
  assert.equal((await gone.c.post('/api/me/delete', { confirm: true })).status, 200);
  await s.stop();
  const files = entriesIn(dir); const last = JSON.parse(readFileSync(join(dir, files.at(-1)), 'utf8'));
  const canon = (e) => JSON.stringify({ v: e.v, seq: e.seq, kind: e.kind, log: e.log, account: e.account, ref: e.ref, role: e.role, by: e.by, at: e.at, prev: e.prev });
  const forged = { v: 1, seq: last.seq + 1, kind: 'account', account: victim.id, role: 'person', by: 'self', at: last.at,
    prev: createHash('sha256').update(canon(last)).digest('hex') };
  forged.mac = 'f'.repeat(64);
  writeFileSync(join(dir, `${String(forged.seq).padStart(12, '0')}.json`), JSON.stringify(forged));
  await assert.rejects(start({ database: s.database, dir: `${s.tmp}-f`, env: envFor(dir) }), (e) => e.code === 'corrupt');
  rmSync(join(dir, `${String(forged.seq).padStart(12, '0')}.json`));
  const fin = await start({ database: s.database, dir: `${s.tmp}-g`, env: envFor(dir) });
  try { assert.equal(await exists(fin.db, victim.id), true, 'Konto der gefälschten Löschung besteht weiter'); } finally { await fin.stop(); }
});

test('Selbstprüfung: taucht ein bereits gelöschtes Konto wieder auf (Eintrag schon angewandt), startet die Anwendung nicht', { timeout: 120_000 }, async () => {
  const dir = logDir();
  const s = await start({ env: envFor(dir) });
  const a = await person(s, 'Moritz');
  assert.equal((await a.c.post('/api/me/delete', { confirm: true })).status, 200);
  await s.stop();
  const { createDatabase } = await import('../server/db.js');
  const raw = createDatabase({ url: s.database.url, poolMax: 1 });
  try {
    await raw.prepare("INSERT INTO users (id, contact, contact_type, first_name, plz, role, rules_accepted_at, created_at) VALUES (?, 'zurueck@example.org', 'email', 'Moritz', '54321', 'person', now(), now())").run(a.id);
  } finally { await raw.close(); }
  await assert.rejects(start({ database: s.database, dir: `${s.tmp}-h`, env: envFor(dir) }), (e) => e.code === 'verify');
});
