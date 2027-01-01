// Gemeinsame Hilfen für die API-Tests: eigener Server je Test, Client mit Cookie, Anmeldung über die Entwicklungsablage.
process.env.TZ = 'Europe/Berlin';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { loadConfig } from '../server/config.js';
import { createDatabase } from '../server/db.js';
import { createTestDatabase, testAppRole } from './pg.js';

export const NOW = '2026-12-07T10:00';

/**
 * Startet einen Test-Server mit eigener, frischer PostgreSQL-Datenbank.
 * database: vorhandene Test-Datenbank weiterverwenden (z. B. für einen Neustart mit denselben Daten)
 */
const databases = new Map(); // Arbeitsordner → Test-Datenbank (Neustart mit { dir } nutzt dieselbe Datenbank)
let cleanup = false;
const createdDirs = new Set(); // von start() selbst angelegte Arbeitsordner (Phase 20: wurden bisher nie gelöscht)
/** Eigener Schlüssel des Löschprotokolls in Tests (unabhängig vom Serverschlüssel, wie im Betrieb) */
export const DELETION_LOG_TEST_KEY = 'ciruno-test-loeschprotokoll-schluessel-0001';
export async function start({ dir, now = NOW, env = {}, database } = {}) {
  const tmp = dir || mkdtempSync(join(tmpdir(), 'ciruno-test-'));
  if (!dir) createdDirs.add(tmp);
  const tdb = database || databases.get(tmp) || await createTestDatabase();
  databases.set(tmp, tdb);
  if (!cleanup) {
    cleanup = true;
    // Am Ende des Testprozesses alle angelegten Test-Datenbanken löschen
    // … und ihre Löschprotokoll-Verzeichnisse (Phase 19), damit keine Testreste in /tmp bleiben
    process.once('beforeExit', async () => {
      for (const d of new Set(databases.values())) {
        await d.drop().catch(() => {});
        rmSync(join(tmpdir(), `ciruno-loeschprotokoll-${d.name}`), { recursive: true, force: true });
      }
      for (const t of createdDirs) rmSync(t, { recursive: true, force: true });
    });
  }
  const role = await testAppRole();
  // Phase 19: ein Löschprotokoll je Datenbank (wie im Betrieb: alle Instanzen derselben Datenbank teilen es).
  // Wiederherstellungstests geben das Protokoll der Ausgangsdatenbank ausdrücklich mit (env.CIRUNO_DELETION_LOG).
  const deletionLog = `dir:${join(tmpdir(), `ciruno-loeschprotokoll-${tdb.name}`)}`;
  const config = loadConfig({ DATABASE_URL: tdb.url, SENCON_SECRET: 'test-secret', SENCON_NOW: now, CIRUNO_DB_POOL_MAX: '5', CIRUNO_MEDIA_DIR: join(tmp, 'media'),
    CIRUNO_DELETION_LOG: deletionLog, CIRUNO_DELETION_LOG_KEY: DELETION_LOG_TEST_KEY,
    ...(role ? { CIRUNO_DB_APP_ROLE: role } : {}), CIRUNO_DB_QUIET_RLS: '1', ...env });
  const app = await createApp(config);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  // db: Verbindung als Eigentümerin für Prüfabfragen der Tests (sieht alles); appDb: die Verbindung der Anwendung (App-Rolle, RLS)
  const ownerDb = createDatabase({ url: tdb.url, poolMax: 3, applicationName: 'test-owner' });
  const stop = () => new Promise((r) => { app.server.close(async () => { await app.db.close(); await ownerDb.close(); r(); }); });
  return { base, tmp, stop, db: ownerDb, appDb: app.db, database: tdb, role, api: app.api, deletionLog: config.deletionLog.url };
}

/** Kleiner HTTP-Client mit eigenem Cookie (wie ein Browser) */
export function client(base) {
  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    let json = null; try { json = await res.json(); } catch { /* leer */ }
    return { status: res.status, body: json };
  };
  return { get: async (p) => await call('GET', p), post: async (p, b = {}, h) => await call('POST', p, b, h), raw: call, get cookie() { return cookie; } };
}

export async function login(base, contact, profile = { firstName: 'Testperson', plz: '54321', rulesAccepted: true }) {
  const c = client(base);
  assert.equal((await c.post('/api/auth/request-code', { contact })).status, 200);
  const code = (await c.get(`/api/dev/outbox?to=${encodeURIComponent(contact)}`)).body.message.body.match(/\d{6}/)[0];
  const v = await c.post('/api/auth/verify', { contact, code });
  assert.equal(v.status, 200);
  if (v.body.status === 'needs_profile') assert.equal((await c.post('/api/auth/register', { signupToken: v.body.signupToken, ...profile })).status, 200);
  return c;
}
export const book = async (c, activityId, date, extra = {}) => await c.post('/api/bookings', { activityId, date, firstVisit: true, companions: 0, ...extra });
