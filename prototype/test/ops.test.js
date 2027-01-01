// Phase 12: Betriebsmessung – Erkennung von Datenbankausfällen, keine Personendaten in Zählern und Protokollzeilen,
// Betriebsübersicht nur für das CIRUNO-Team, Lebenszeichen ohne Daten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOps, isDbUnavailable } from '../server/modules/ops.js';
import { start, client, login } from './helpers.js';

test('Erkennung „Datenbank nicht erreichbar“: nur Verbindungsfehler, keine fachlichen Fehler', () => {
  for (const e of [{ code: '57P01' }, { code: '57P03' }, { code: '08006' }, { code: 'ECONNREFUSED' }, { message: 'Connection terminated unexpectedly' },
    { code: 'ENOENT', message: 'connect ENOENT /var/run/postgresql/.s.PGSQL.5432' }, { message: 'timeout exceeded when trying to connect' }]) assert.equal(isDbUnavailable(e), true, JSON.stringify(e));
  for (const e of [{ code: '23505' }, { code: '40001' }, { code: 'ENOENT', message: "open '/srv/media/x.jpg'" }, new Error('kaputt'), null]) assert.equal(isDbUnavailable(e), false, JSON.stringify(e));
});

test('Protokollzeile und Übersicht enthalten keine Eingabewerte', () => {
  const ops = createOps();
  const lines = []; const orig = console.error; console.error = (l) => lines.push(l);
  try { ops.logError('server_error', 'POST /api/events/:id/checkin/admit', Object.assign(new Error('duplicate key value violates unique constraint "x" Key (contact)=(monika@example.org) already exists'), { code: '23505' })); }
  finally { console.error = orig; }
  const line = JSON.parse(lines[0]);
  assert.equal(line.route, 'POST /api/events/:id/checkin/admit'); assert.doesNotMatch(lines[0], /monika|example\.org/);
  ops.observe('GET /api/events/:id', 12, 200); ops.observe('GET /api/events/:id', 700, 503); ops.inc('tickets.scan.admitted');
  const snap = ops.snapshot();
  assert.equal(snap.routes['GET /api/events/:id'].count, 2); assert.equal(snap.routes['GET /api/events/:id'].errors5xx, 1);
  assert.equal(snap.routes['GET /api/events/:id'].p50Ms, 25); assert.equal(snap.counters['tickets.scan.admitted'], 1);
  // Quantile nie über dem gemessenen Höchstwert (Eimergrenze 1000 ms, gemessen höchstens 700 ms)
  assert.equal(snap.routes['GET /api/events/:id'].p95Ms, 700); assert.equal(snap.routes['GET /api/events/:id'].maxMs, 700);
});

test('Betriebsübersicht nur für das Team; Lebenszeichen ohne Anmeldung, ohne Daten', async () => {
  const s = await start();
  try {
    const anon = client(s.base);
    assert.deepEqual((await anon.get('/api/health')).body, { ok: true });
    assert.equal((await anon.get('/api/team/ops')).status, 401);
    const monika = await login(s.base, 'monika@example.org');
    assert.equal((await monika.get('/api/team/ops')).status, 403);
    const gerd = await login(s.base, 'gerd@example.org');
    assert.equal((await gerd.get('/api/team/ops')).status, 403, 'auch Veranstalter nicht');
    await monika.get('/api/events/e-neujahr');
    const team = await login(s.base, 'team@example.org');
    const ops = (await team.get('/api/team/ops')).body;
    assert.ok(ops.routes['GET /api/events/:id'].count >= 1, 'Routen nur als Muster');
    assert.ok(Object.keys(ops.routes).every((k) => !/e-neujahr|@/.test(k)));
    assert.equal(typeof ops.pool.max, 'number'); assert.ok(ops.database.xact_commit >= 0);
    assert.equal(ops.rls.enforced, !!s.role);
    assert.doesNotMatch(JSON.stringify(ops), /example\.org|Monika|Gerd/);
  } finally { await s.stop(); }
});
