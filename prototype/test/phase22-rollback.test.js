// Phase 22: Rollback-Probe in getrennter Umgebung. Ein älterer Programmstand (Verzeichnis in CIRUNO_TEST_OLD_CODE,
// z. B. aus der geprüften Phase-21-Sicherung entpackt) darf auf einer Phase-22-Datenbank bzw. mit einem Phase-22-Protokoll
// NICHT starten. Der richtige Weg zurück – alte Datenbanksicherung + aktueller Code – stellt alles Protokollierte wieder her.
// Aufruf: CIRUNO_TEST_OLD_CODE=/pfad/zu/alt/prototype npm run -s test:rollback
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { start, login, DELETION_LOG_TEST_KEY } from './helpers.js';
import { createEmptyDatabase } from './pg.js';

const OLD = process.env.CIRUNO_TEST_OLD_CODE ? resolve(process.env.CIRUNO_TEST_OLD_CODE) : null;
// Phase 23: Migrationen, die der alte Stand nicht kennt (Phase 21 als alter Stand: 021–023; Phase 22: nur 023)
const migs = (dir) => readdirSync(join(dir, 'server', 'migrations')).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort();
const UNKNOWN = OLD ? migs(process.cwd()).filter((m) => !migs(OLD).includes(m)) : [];
const run = promisify(execFile);
const made = []; const dbs = [];
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); made.push(d); return d; };
after(async () => { for (const d of made) rmSync(d, { recursive: true, force: true }); for (const c of dbs) await c.drop().catch(() => {}); });
const env = (log, wit) => ({ CIRUNO_DELETION_LOG: `dir:${log}`, CIRUNO_DELETION_LOG_WITNESS: `dir:${wit}` });
async function backup(url, file) { await run('pg_dump', ['--format=custom', '--file', file, '--dbname', url]); return file; }
async function restore(file) { const c = await createEmptyDatabase('p22rb'); dbs.push(c); await run('pg_restore', ['--exit-on-error', '--single-transaction', '--dbname', c.url, file]); return c; }

/** Startet den ALTEN Programmstand (node server.js) gegen Datenbank + Protokoll; liefert Exit-Code und Ausgabe oder 'läuft'. */
function startOld(dbUrl, log, wit) {
  if (!existsSync(join(OLD, 'node_modules'))) symlinkSync(resolve('node_modules'), join(OLD, 'node_modules'));
  return new Promise((done) => {
    const p = spawn(process.execPath, ['server.js'], { cwd: OLD, env: { PATH: process.env.PATH, DATABASE_URL: dbUrl, SENCON_SECRET: 'test-secret', PORT: '0', HOST: '127.0.0.1',
      CIRUNO_MEDIA_DIR: join(tmp('ciruno-old-media-'), 'm'), CIRUNO_DELETION_LOG: `dir:${log}`, CIRUNO_DELETION_LOG_WITNESS: `dir:${wit}`, CIRUNO_DELETION_LOG_KEY: DELETION_LOG_TEST_KEY, CIRUNO_DB_QUIET_RLS: '1' } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    const t = setTimeout(() => { p.kill('SIGTERM'); done({ code: 'läuft', out }); }, 30_000);
    p.on('exit', (code) => { clearTimeout(t); done({ code, out }); });
  });
}

const FULL = { title: 'Sommerfest am Vereinsheim', description: 'Ein Nachmittag mit Musik, Kuchen und Spielen für alle Generationen im Ort. Eintritt frei, Ticket nötig.',
  category: 'musik', cover: 'noten', date: '2026-12-19', start: '15:00', end: '18:00',
  place: { name: 'Vereinsheim Wanderfreunde', address: 'Am Sportplatz 2, 54321 Musterstadt', district: 'Nord' }, publicVenue: true,
  accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free' };

test('Rollback: alter Programmstand startet nicht; alte Sicherung + aktueller Code stellt alles Protokollierte wieder her', { timeout: 600_000, skip: OLD ? false : 'CIRUNO_TEST_OLD_CODE nicht gesetzt (Pfad zu einem älteren Programmstand, z. B. aus der Phase-21-Sicherung)' }, async () => {
  const work = tmp('ciruno-p22rb-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  // 1) Ausgangslage mit dem ALTEN Stand: eine Datenbank, die nur bis 020 migriert ist (wie im Betrieb vor dem Update)
  const base = await createEmptyDatabase('p22old'); dbs.push(base); // leer: der alte Stand migriert (bis 020) und befüllt selbst
  const oldLog = tmp('ciruno-loeschprotokoll-alt-'); const oldWit = tmp('ciruno-zeuge-alt-');
  const o0 = await startOld(base.url, oldLog, oldWit);
  assert.equal(o0.code, 'läuft', `alter Stand läuft auf seiner eigenen Datenbank (Gegenprobe): ${o0.out.slice(-400)}`);

  // 2) Neuer Stand auf einer eigenen Datenbank: Aussetzen, Absagen, Stornieren, Löschen, Entfernen, Einladen
  const s = await start({ env: env(log, wit) });
  let r; let open = true;
  try {
    const team = await login(s.base, 'team@example.org'); const gerd = await login(s.base, 'gerd@example.org'); const monika = await login(s.base, 'monika@example.org');
    const erika = await login(s.base, 'erika@example.org'); const werner = await login(s.base, 'werner@example.org');
    const ev = (await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, ...FULL })).body.event.id;
    assert.equal((await gerd.post(`/api/events/${ev}/submit`)).status, 200);
    assert.equal((await team.post(`/api/team/events/${ev}/approve`)).status, 200);
    assert.equal((await gerd.post(`/api/events/${ev}/publish`)).status, 200);
    const type = (await gerd.post(`/api/events/${ev}/ticket-types`, { name: 'Eintritt', quota: 20, perOrderMax: 4, status: 'on_sale' })).body.type.id;
    const o = await monika.post(`/api/events/${ev}/ticket-orders`, { items: [{ typeId: type, quantity: 2 }], idempotencyKey: randomUUID() });
    assert.equal((await monika.post(`/api/ticket-orders/${o.body.order.id}/confirm`)).status, 200);
    const [tk1] = (await s.db.prepare('SELECT id FROM tickets WHERE order_id = ? ORDER BY id').all(o.body.order.id)).map((x) => x.id);
    const post = await werner.post('/api/communities/c-wanderfreunde/posts', { body: 'Wer kommt am Samstag mit zum Sommerfest? Treffpunkt wie immer am Parkplatz.' });
    assert.equal(post.status, 200, JSON.stringify(post.body));
    const inv = await team.post('/api/team/pilot/invites', { email: `probe-${randomUUID().slice(0, 6)}@example.org`, note: 'Rollback-Probe' });
    const mail = `probe-konto-${randomUUID().slice(0, 6)}@example.org`;
    const probe = await login(s.base, mail, { firstName: 'Probe', plz: '54321', rulesAccepted: true });
    const probeId = (await s.db.prepare('SELECT id FROM users WHERE contact = ?').get(mail)).id;
    const b0 = await backup(s.database.url, join(work, 'vor-aenderungen.dump'));

    assert.equal((await team.post('/api/team/communities/c-chor/suspend', { reason: 'Prüfung einer Meldung wegen Geldforderung.' })).status, 200);
    assert.equal((await monika.post(`/api/tickets/${tk1}/cancel`)).status, 200);
    // Phase 23: ein Eintrag einer Art, die jeder ältere Stand nicht kennt (Widerruf der Gründungsfreigabe)
    assert.equal((await team.post('/api/team/organizations/buchhandlung-am-markt/disallow_communities', { reason: 'Rollback-Probe: keine neuen Communities.' })).status, 200);
    const rm = await erika.post(`/api/posts/${post.body.post.id}/moderate`, { action: 'remove', reason: 'Enthält private Telefonnummer einer dritten Person.' });
    const removed = rm.status === 200;
    const del = await probe.post('/api/me/delete', { confirm: true });
    const deleted = del.status === 200;
    await s.stop(); open = false;

    // 3) Alter Stand gegen die aktuelle Datenbank: verweigert und nennt genau die Migrationen, die er nicht kennt
    assert.ok(UNKNOWN.length > 0, `alter Stand muss älter sein (unbekannte Migrationen: ${UNKNOWN.join(', ')})`);
    const o1 = await startOld(s.database.url, log, wit);
    assert.notEqual(o1.code, 'läuft'); assert.notEqual(o1.code, 0);
    assert.match(o1.out, new RegExp(`Migrationen, die dieser Programmstand nicht kennt: ${UNKNOWN.join(', ').replace(/\./g, '\\.')}`));

    // 4) Alter Stand gegen eine Datenbank OHNE 021 (eingespielte Sicherung von vor dem Update), aber mit dem Phase-22-Protokoll:
    //    verweigert, weil das Protokoll Einträge enthält, die er nicht kennt (fail closed)
    const pre = await restore(b0);
    const forget = `${UNKNOWN.includes('021_release_floor.sql') ? 'DROP TABLE release_floor; ' : ''}DELETE FROM schema_migrations WHERE name IN (${UNKNOWN.map((m) => `'${m}'`).join(', ')});`;
    await run('psql', ['-q', '-d', pre.url, '-c', forget]);
    const o2 = await startOld(pre.url, log, wit);
    assert.notEqual(o2.code, 'läuft', 'alter Stand darf mit Phase-22-Protokoll nicht laufen');
    assert.match(o2.out, /kann nicht starten/);

    // 5) Richtiger Rollback: Sicherung von VOR den Änderungen + aktueller Code → alles Protokollierte gilt wieder
    const back = await restore(b0);
    const cli = (cwd, url) => run(process.execPath, ['scripts/deletion-log.js', 'apply', '--after-restore'], { cwd, env: { PATH: process.env.PATH, DATABASE_URL: url, SENCON_SECRET: 'test-secret',
      CIRUNO_MEDIA_DIR: join(work, 'media'), CIRUNO_DELETION_LOG: `dir:${log}`, CIRUNO_DELETION_LOG_WITNESS: `dir:${wit}`, CIRUNO_DELETION_LOG_KEY: DELETION_LOG_TEST_KEY,
      ...(s.role ? { CIRUNO_DB_APP_ROLE: s.role } : {}), SENCON_SEED: '0', CIRUNO_DB_QUIET_RLS: '1' } }).then((o) => ({ code: 0, out: o.stdout }), (e) => ({ code: e.code, out: `${e.stdout}${e.stderr}` }));
    // … auch das Wiederherstellungswerkzeug des ALTEN Stands verweigert (Protokoll mit unbekannten Einträgen)
    const oc = await cli(OLD, pre.url);
    assert.notEqual(oc.code, 0, `altes Werkzeug verweigert: ${oc.out.slice(-300)}`);
    // Ablauf wie restore.sh mit dem AKTUELLEN Stand: Abgleich nach Wiederherstellung (ohne Nutzerzugriff), dann Start
    const nc = await cli(process.cwd(), back.url);
    assert.equal(nc.code, 0, nc.out); assert.equal(JSON.parse(nc.out.trim().split('\n').at(-1)).ok, true);
    r = await start({ database: back, dir: join(work, 'r'), env: env(log, wit) });
    assert.equal((await r.db.prepare("SELECT status FROM communities WHERE id = 'c-chor'").get()).status, 'suspended', 'ausgesetzte Community bleibt ausgesetzt');
    assert.equal((await r.db.prepare('SELECT status FROM tickets WHERE id = ?').get(tk1)).status, 'cancelled', 'storniertes Ticket wird nicht wieder gültig');
    if (removed) assert.notEqual((await r.db.prepare('SELECT status FROM community_posts WHERE id = ?').get(post.body.post.id)).status, 'published', 'entfernter Beitrag erscheint nicht wieder');
    if (deleted) assert.equal((await r.db.prepare('SELECT COUNT(*)::int AS n FROM users WHERE id = ?').get(probeId)).n, 0, 'gelöschtes Konto kommt nicht zurück');
    if (inv.status === 200) assert.equal((await r.db.prepare("SELECT COUNT(*)::int AS n FROM pilot_invites WHERE used_at IS NULL AND revoked_at IS NULL").get()).n, 0, 'offene Einladungen sind nach der Wiederherstellung ungültig');
    assert.equal((await r.db.prepare("SELECT min_release FROM release_floor").get()).min_release, 'phase22');
    assert.ok(removed && deleted && inv.status === 200, `alle Teilschritte liefen (Entfernen ${rm.status}, Löschen ${del.status}, Einladung ${inv.status})`);
  } finally { if (open) await s.stop(); await r?.stop(); }
});
