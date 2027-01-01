// Echtzeit über mehrere Serverprozesse: zwei getrennte Node-Prozesse auf derselben PostgreSQL-Datenbank.
// Hinweise laufen über LISTEN/NOTIFY; jeder Prozess prüft die Leserechte seiner eigenen Verbindungen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createTestDatabase } from './pg.js';
import { login } from './helpers.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WF_CHAT = 'ch-seed-wf';

async function server(database, name) {
  const port = 5100 + Math.floor(Math.random() * 800);
  const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(ROOT, 'server.js')], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATABASE_URL: database.url, CIRUNO_MEDIA_DIR: join(mkdtempSync(join(tmpdir(), 'ciruno-rt-')), 'media'), SENCON_SECRET: 'rt-test-secret', SENCON_NOW: '2026-12-07T10:00', NODE_ENV: 'development', CIRUNO_DB_POOL_MAX: '4',
      // Phase 19: alle Instanzen einer Datenbank teilen ein Löschprotokoll (sonst verweigert die zweite den Start)
      CIRUNO_DELETION_LOG: `dir:${join(tmpdir(), `ciruno-loeschprotokoll-${database.name}`)}`, CIRUNO_DELETION_LOG_KEY: 'ciruno-test-loeschprotokoll-schluessel-0001' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  await new Promise((ok, fail) => {
    const t = setTimeout(() => fail(new Error(`${name} startet nicht: ${err}`)), 20000);
    p.stdout.on('data', (d) => { if (String(d).includes('läuft')) { clearTimeout(t); ok(); } });
    p.on('exit', (c) => fail(new Error(`${name} beendet (${c}): ${err}`)));
  });
  return { base: `http://127.0.0.1:${port}`, stop: () => new Promise((r) => { p.once('exit', r); p.kill('SIGTERM'); }), errors: () => err };
}

/** Offener Datenstrom: sammelt Ereignisse, bis close() */
async function stream(base, c) {
  const ctrl = new AbortController();
  const res = await fetch(`${base}/api/chat/stream`, { headers: { Cookie: c.cookie, Accept: 'text/event-stream' }, signal: ctrl.signal });
  const s = { status: res.status, events: [], raw: '', ended: false };
  const reader = res.body.getReader(); const dec = new TextDecoder();
  let ready; const readyP = new Promise((r) => { ready = r; });
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        s.raw += dec.decode(value, { stream: true });
        const evs = [...s.raw.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].map((m) => ({ event: m[1], data: JSON.parse(m[2]) }));
        s.events = evs.filter((e) => e.event === 'chat').map((e) => e.data);
        if (evs.some((e) => e.event === 'ready')) ready();
      }
    } catch { /* abgebrochen */ }
    s.ended = true;
  })();
  await readyP;
  s.close = () => ctrl.abort();
  s.wait = async (pred, ms = 4000) => { for (let i = 0; i < ms / 50; i += 1) { if (pred(s.events)) return true; await new Promise((r) => setTimeout(r, 50)); } return false; };
  return s;
}

test('Zwei Serverprozesse: Nachricht über Prozess B erreicht Mitglieder an Prozess A, Außenstehende nicht; nur Hinweise, keine Inhalte', async () => {
  const database = await createTestDatabase('rt');
  const a = await server(database, 'A'); const b = await server(database, 'B');
  try {
    const hanneA = await login(a.base, 'hanne@example.org');   // Mitglied Wanderfreunde, verbunden mit Prozess A
    const monikaA = await login(a.base, 'monika@example.org'); // kein Mitglied, ebenfalls an Prozess A
    const gerdB = await login(b.base, 'gerd@example.org');     // schreibt über Prozess B
    const sh = await stream(a.base, hanneA); const sm = await stream(a.base, monikaA);
    const text = 'Treffpunkt heute: Parkplatz Seestraße (geheimer Inhalt)';
    const r = await gerdB.post(`/api/chat/channels/${WF_CHAT}/messages`, { text, clientId: 'rt-test-000001' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const seq = r.body.message.seq;
    assert.ok(await sh.wait((ev) => ev.some((e) => e.type === 'message' && e.channelId === WF_CHAT && e.seq === seq)), 'Mitglied an Prozess A bekommt den Hinweis');
    assert.ok(!sh.raw.includes('geheimer Inhalt'), 'kein Nachrichteninhalt im Datenstrom');
    await new Promise((x) => setTimeout(x, 500));
    assert.ok(!sm.events.some((e) => e.channelId === WF_CHAT), 'Außenstehende bekommen nichts, auch nicht die Kanalnummer');
    // Inhalt nur über die API, dort mit Rechteprüfung – nach dem Hinweis genau einmal (keine Dubletten bei erneutem Abruf)
    const after = (await hanneA.get(`/api/chat/channels/${WF_CHAT}/messages?after=${seq - 1}`)).body.messages;
    assert.equal(after.filter((m) => m.seq === seq).length, 1);
    assert.equal((await monikaA.get(`/api/chat/channels/${WF_CHAT}/messages`)).status, 404);
    // Abmelden an Prozess B schließt den Datenstrom derselben Person an Prozess A
    const hanneB = { ...hanneA, cookie: hanneA.cookie };
    await fetch(`${b.base}/api/auth/logout`, { method: 'POST', headers: { Cookie: hanneB.cookie, 'Content-Type': 'application/json' }, body: '{}' });
    for (let i = 0; i < 60 && !sh.ended; i += 1) await new Promise((x) => setTimeout(x, 50));
    assert.ok(sh.ended, 'Datenstrom nach dem Abmelden in jedem Prozess geschlossen');
    sm.close();
    assert.ok(!/Error|Fehler/.test(a.errors() + b.errors()), a.errors() + b.errors());
  } finally { await a.stop(); await b.stop(); await database.drop(); rmSync(join(tmpdir(), `ciruno-loeschprotokoll-${database.name}`), { recursive: true, force: true }); }
});

test('Echtzeit-Verbindung zur Datenbank bricht ab: Prozess verbindet neu, offene Seiten holen nach („resync“), danach wieder live', async () => {
  const database = await createTestDatabase('rt');
  const a = await server(database, 'A');
  const admin = new pg.Client({ connectionString: database.url }); await admin.connect();
  try {
    const hanne = await login(a.base, 'hanne@example.org');
    const gerd = await login(a.base, 'gerd@example.org');
    const s = await stream(a.base, hanne);
    const killed = await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'ciruno-listen'");
    assert.equal(killed.rowCount, 1, 'genau eine LISTEN-Verbindung je Prozess');
    // Nachricht während der Unterbrechung
    const r1 = await gerd.post(`/api/chat/channels/${WF_CHAT}/messages`, { text: 'Während der Unterbrechung', clientId: 'rt-test-000002' });
    assert.equal(r1.status, 200);
    assert.ok(await s.wait((ev) => ev.some((e) => e.type === 'resync'), 8000), 'nach dem Neuverbinden: Aufforderung zum Nachholen');
    // Nachholen über die API liefert die verpasste Nachricht
    const missed = (await hanne.get(`/api/chat/channels/${WF_CHAT}/messages`)).body.messages;
    assert.ok(missed.some((m) => m.seq === r1.body.message.seq));
    const r2 = await gerd.post(`/api/chat/channels/${WF_CHAT}/messages`, { text: 'Wieder live', clientId: 'rt-test-000003' });
    assert.ok(await s.wait((ev) => ev.some((e) => e.type === 'message' && e.seq === r2.body.message.seq)), 'danach wieder live');
    s.close();
  } finally { await admin.end(); await a.stop(); await database.drop(); rmSync(join(tmpdir(), `ciruno-loeschprotokoll-${database.name}`), { recursive: true, force: true }); }
});
