// Phase 21: Moderationsentfernungen (Beitrag, nicht freigegebener Beitrag, Kommentar, Chatnachricht, Bild) stehen im
// Löschprotokoll und kommen auch mit einer älteren Sicherung nicht zurück – mit der ursprünglichen Aufbewahrungsfrist.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { start, login, DELETION_LOG_TEST_KEY } from './helpers.js';
import { createEmptyDatabase } from './pg.js';
import { createDatabase } from '../server/db.js';

const run = promisify(execFile);
const made = []; const copies = [];
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); made.push(d); return d; };
after(async () => { for (const d of made) rmSync(d, { recursive: true, force: true }); for (const c of copies) await c.drop().catch(() => {}); });

const WF = 'c-wanderfreunde'; const WF_CHAT = 'ch-seed-wf';
const env = (log, wit) => ({ CIRUNO_DELETION_LOG: `dir:${log}`, CIRUNO_DELETION_LOG_WITNESS: `dir:${wit}` });
async function backup(s, work, name) { const f = join(work, `${name}.dump`); await run('pg_dump', ['--format=custom', '--file', f, '--dbname', s.database.url]); return f; }
async function restore(file) { const c = await createEmptyDatabase('p21r'); copies.push(c); await run('pg_restore', ['--exit-on-error', '--single-transaction', '--dbname', c.url, file]); return c; }
const entries = (d) => readdirSync(d).filter((n) => /^\d{12}\.json$/.test(n)).sort().map((n) => JSON.parse(readFileSync(join(d, n), 'utf8')));
function png() {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const W = 32; const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((W * 3 + 1) * W, 0x40); for (let y = 0; y < W; y++) raw[y * (W * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const upload = async (s, c, path) => { const r = await fetch(s.base + path, { method: 'POST', headers: { 'Content-Type': 'image/png', Cookie: c.cookie }, body: png() }); return { status: r.status, body: await r.json() }; };
const send = async (c, text) => await c.post(`/api/chat/channels/${WF_CHAT}/messages`, { text, clientId: `t-${Math.random().toString(36).slice(2, 12)}` });

/** Inhalte anlegen, Sicherung ziehen, dann alles durch die Moderation entfernen. */
async function scenario(s, work) {
  const gerd = await login(s.base, 'gerd@example.org'); const erika = await login(s.base, 'erika@example.org');
  const werner = await login(s.base, 'werner@example.org'); const team = await login(s.base, 'team@example.org');
  const p = await werner.post(`/api/communities/${WF}/posts`, { body: 'Beitrag mit persönlichen Angaben, später entfernt.' });
  const cm = await werner.post('/api/posts/post-seed-1/comments', { body: 'Kommentar, später entfernt.' });
  const m = await send(werner, 'Chatnachricht, später entfernt.');
  const up = await upload(s, gerd, `/api/communities/${WF}/uploads`);
  assert.equal(up.status, 200, `Upload: ${JSON.stringify(up.body)}`);
  const ip = await gerd.post(`/api/communities/${WF}/posts`, { body: 'Beitrag mit Bild', images: [{ id: up.body.image.id }] });
  for (const [n, x] of Object.entries({ p, cm, m, up, ip })) assert.equal(x.status, 200, `${n}: ${JSON.stringify(x.body)}`);
  // Beitrag, der auf Freigabe wartet (Community mit Vorab-Freigabe) – wird später abgelehnt
  const helga = await login(s.base, 'helga@example.org');
  assert.equal((await helga.raw('PATCH', `/api/communities/${WF}`, { postReview: 'all' })).status, 200);
  const pend = await werner.post(`/api/communities/${WF}/posts`, { body: 'Wartet auf Freigabe, wird abgelehnt.' });
  assert.equal(pend.body.post.status, 'pending');
  const ids = { post: p.body.post.id, comment: cm.body.comment.id, seq: m.body.message.seq, image: up.body.image.id, pending: pend.body.post.id };
  const b0 = await backup(s, work, 'b0');
  // Moderation: Beitrag, Kommentar, Chatnachricht (Community), Bild (Team aus einer Meldung)
  assert.equal((await erika.post(`/api/posts/${ids.post}/moderate`, { action: 'remove', reason: 'Verstößt gegen die Regeln der Community.' })).status, 200);
  assert.equal((await erika.post(`/api/posts/${ids.pending}/moderate`, { action: 'decline', reason: 'Passt nicht zum Thema der Community.' })).status, 200);
  assert.equal((await erika.post(`/api/comments/${ids.comment}/remove`, { reason: 'Verstößt gegen die Regeln der Community.' })).status, 200);
  assert.equal((await erika.post(`/api/chat/messages/${ids.seq}/remove`, { reason: 'Verstößt gegen die Regeln der Community.' })).status, 200);
  assert.equal((await werner.post('/api/reports', { targetType: 'image', targetId: ids.image, reason: 'inappropriate' })).status, 200);
  const q = (await team.get('/api/team/reports?type=image')).body; const rep = (q.reports || q.items || []).find((x) => x.targetId === ids.image);
  assert.ok(rep, 'Meldung zum Bild beim Team');
  const mr = await team.post(`/api/team/reports/${rep.id}/measure`, { measure: 'remove_image', reason: 'Persönliches Foto ohne Einwilligung entfernt.' });
  assert.equal(mr.status, 200, JSON.stringify(mr.body));
  return { ids, b0, erika, werner, gerd, team };
}
const state = async (db, ids) => ({
  post: await db.prepare('SELECT status, body, removed_reason, purge_after FROM community_posts WHERE id = ?').get(ids.post),
  comment: await db.prepare('SELECT status, body, purge_after FROM post_comments WHERE id = ?').get(ids.comment),
  chat: await db.prepare('SELECT status, body, purge_after FROM chat_messages WHERE seq = ?').get(ids.seq),
  image: !!(await db.prepare('SELECT 1 AS x FROM media WHERE id = ?').get(ids.image)),
  pending: (await db.prepare('SELECT status FROM community_posts WHERE id = ?').get(ids.pending)).status,
});

test('Moderationsentfernungen: im Löschprotokoll ohne Konto-ID und Begründung; alte Sicherung → wieder entfernt, ursprüngliche Frist', { timeout: 300_000 }, async () => {
  const work = tmp('ciruno-p21-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  let sOpen = true; let r;
  try {
    const { ids, b0 } = await scenario(s, work);
    const mod = entries(log).filter((e) => e.kind === 'content' && e.ref.startsWith('mod'));
    assert.deepEqual(mod.map((e) => e.ref.split(':')[0]).sort(), ['modchat', 'modcomment', 'moddecline', 'modimage', 'modpost']);
    for (const e of mod) {
      assert.equal(e.account, '', 'keine Konto-ID im Moderationseintrag');
      assert.ok(!JSON.stringify(e).includes('Regeln') && !JSON.stringify(e).includes('Einwilligung'), 'keine Begründung im Protokoll');
    }
    const live = await state(s.db, ids);
    await s.stop(); sOpen = false;
    // Alte Sicherung (vor der Moderation) einspielen: ohne Protokoll wären alle vier Inhalte wieder sichtbar
    const copy = await restore(b0);
    const raw = createDatabase({ url: copy.url, poolMax: 1 });
    try {
      const before = await state(raw, ids);
      assert.equal(before.post.status, 'published'); assert.equal(before.comment.status, 'published'); assert.equal(before.chat.status, 'published');
      assert.equal(before.image, true, 'Sicherung enthält die später entfernten Inhalte'); assert.equal(before.pending, 'pending');
    } finally { await raw.close(); }
    r = await start({ database: copy, dir: join(work, 'r'), env: env(log, wit) });
    const after = await state(r.db, ids);
    assert.equal(after.post.status, 'removed'); assert.equal(after.comment.status, 'removed'); assert.equal(after.chat.status, 'removed');
    assert.equal(after.image, false, 'entferntes Bild bleibt entfernt');
    assert.equal(after.pending, 'declined', 'abgelehnter Beitrag wartet nicht wieder auf Freigabe');
    assert.match(after.post.removed_reason, /Wiederherstellung/, 'Begründung nicht im Protokoll → neutraler Hinweis');
    // ursprüngliche Frist (ab Entfernungszeitpunkt), nicht neu ab Wiederherstellung
    assert.equal(new Date(after.post.purge_after).toISOString(), new Date(live.post.purge_after).toISOString());
    assert.equal(new Date(after.chat.purge_after).toISOString(), new Date(live.chat.purge_after).toISOString());
    // Für andere Mitglieder unsichtbar
    const hanne = await login(r.base, 'hanne@example.org');
    assert.equal((await hanne.get(`/api/posts/${ids.post}`)).status, 404);
    const msgs = (await hanne.get(`/api/chat/channels/${WF_CHAT}/messages`)).body.messages;
    assert.ok(!msgs.some((x) => x.seq === ids.seq && !x.removed && x.text), 'Chatnachricht nicht wieder sichtbar');
    // zweiter Start: nichts mehr anzuwenden (idempotent)
    await r.stop(); r = await start({ database: copy, dir: join(work, 'r2'), env: env(log, wit) });
    assert.deepEqual(await state(r.db, ids), after);
  } finally { await r?.stop(); if (sOpen) await s.stop(); }
});

test('Moderationsentfernung nach Fristablauf eingespielt: Inhalt wird sofort geleert', { timeout: 300_000 }, async () => {
  const work = tmp('ciruno-p21-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  let sOpen = true; let r;
  try {
    const { ids, b0 } = await scenario(s, work);
    await s.stop(); sOpen = false;
    const copy = await restore(b0);
    // 120 Tage später: Frist (90 Tage) ist abgelaufen
    r = await start({ database: copy, dir: join(work, 'r'), env: env(log, wit), now: '2027-06-01T10:00:00Z' });
    const st = await state(r.db, ids);
    assert.equal(st.post.status, 'removed'); assert.equal(st.post.body, ''); assert.equal(st.post.purge_after, null);
    assert.equal(st.comment.status, 'removed'); assert.equal(st.comment.body, '');
    assert.equal(st.chat.status, 'removed'); assert.equal(st.chat.body, '');
  } finally { await r?.stop(); if (sOpen) await s.stop(); }
});

test('Löschprotokoll nicht erreichbar: Moderation entfernt nichts (503), Inhalt unverändert; danach wieder möglich', { timeout: 120_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  try {
    const erika = await login(s.base, 'erika@example.org'); const werner = await login(s.base, 'werner@example.org');
    const p = await werner.post(`/api/communities/${WF}/posts`, { body: 'Beitrag während eines Ausfalls.' });
    const m = await send(werner, 'Nachricht während eines Ausfalls.');
    const { renameSync } = await import('node:fs');
    const { writeFileSync } = await import('node:fs');
    renameSync(log, `${log}-weg`); writeFileSync(log, 'kein Verzeichnis'); // Datenträger fehlt / falsch eingebunden
    const rp = await erika.post(`/api/posts/${p.body.post.id}/moderate`, { action: 'remove', reason: 'Verstößt gegen die Regeln der Community.' });
    assert.equal(rp.status, 503); assert.match(rp.body.message, /Inhalt bleibt unverändert/);
    assert.equal((await erika.post(`/api/chat/messages/${m.body.message.seq}/remove`, { reason: 'Verstößt gegen die Regeln der Community.' })).status, 503);
    assert.equal((await s.db.prepare('SELECT status FROM community_posts WHERE id = ?').get(p.body.post.id)).status, 'published');
    assert.equal((await s.db.prepare('SELECT status FROM chat_messages WHERE seq = ?').get(m.body.message.seq)).status, 'published');
    rmSync(log); renameSync(`${log}-weg`, log);
    assert.equal((await erika.post(`/api/posts/${p.body.post.id}/moderate`, { action: 'remove', reason: 'Verstößt gegen die Regeln der Community.' })).status, 200);
  } finally { await s.stop(); }
});

test('Aufräumen nach Fristablauf: abgelehnter UND entfernter Beitrag werden geleert, Server startet (Fehler bis Phase 21)', { timeout: 120_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  let r;
  try {
    const helga = await login(s.base, 'helga@example.org'); const werner = await login(s.base, 'werner@example.org'); const erika = await login(s.base, 'erika@example.org');
    const p = await werner.post(`/api/communities/${WF}/posts`, { body: 'Wird entfernt.' });
    assert.equal((await erika.post(`/api/posts/${p.body.post.id}/moderate`, { action: 'remove', reason: 'Verstößt gegen die Regeln der Community.' })).status, 200);
    assert.equal((await helga.raw('PATCH', `/api/communities/${WF}`, { postReview: 'all' })).status, 200);
    const d = await werner.post(`/api/communities/${WF}/posts`, { body: 'Wird abgelehnt.' });
    assert.equal((await erika.post(`/api/posts/${d.body.post.id}/moderate`, { action: 'decline', reason: 'Passt nicht zum Thema der Community.' })).status, 200);
    // Fristen liegen in der Vergangenheit (App-Uhr der Tests: 07.12.2026)
    await s.db.prepare("UPDATE community_posts SET purge_after = '2026-12-01T00:00:00Z' WHERE id IN (?, ?)").run(p.body.post.id, d.body.post.id);
    await s.stop();
    r = await start({ database: s.database, dir: s.tmp, env: env(log, wit) }); // Aufräumen läuft beim Start
    const rows = await r.db.prepare('SELECT id, status, body FROM community_posts WHERE id IN (?, ?) ORDER BY id').all(p.body.post.id, d.body.post.id);
    for (const x of rows) assert.equal(x.body, '', `${x.status}: Text nach Fristablauf geleert`);
    assert.deepEqual(rows.map((x) => x.status).sort(), ['declined', 'removed']);
  } finally { await r?.stop(); }
});

test('Protokoll-Verzeichnis verschwindet im Betrieb: keine stille Neuanlage, Löschung abgelehnt (503), Konto bleibt (Fehler bis Phase 21)', { timeout: 120_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  try {
    const a = await login(s.base, `anna-${Date.now()}@example.org`); const b = await login(s.base, `bea-${Date.now()}@example.org`);
    assert.equal((await a.post('/api/me/delete', { confirm: true })).status, 200);
    const { renameSync, existsSync } = await import('node:fs');
    renameSync(log, `${log}-weg`); // Datenträger nicht mehr eingebunden
    const bid = (await b.get('/api/me')).body.user.id;
    const r = await b.post('/api/me/delete', { confirm: true });
    assert.equal(r.status, 503, 'Löschung wird nicht als Erfolg gemeldet');
    assert.equal(existsSync(log), false, 'kein neues, leeres Protokoll angelegt');
    assert.ok(await s.db.prepare('SELECT 1 AS x FROM users WHERE id = ?').get(bid), 'Konto unverändert');
    renameSync(`${log}-weg`, log);
    assert.equal((await b.post('/api/me/delete', { confirm: true })).status, 200);
    assert.equal(readdirSync(log).filter((n) => /^\d{12}\.json$/.test(n)).length, 3, 'lückenlos: Startanker + 2 Löschungen');
  } finally { await s.stop(); }
});

test('Leeres Protokoll-Verzeichnis im Betrieb eingehängt (Datenträger ausgetauscht): Löschung abgelehnt, nichts in das falsche Protokoll geschrieben', { timeout: 120_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  try {
    const a = await login(s.base, `anna-${Date.now()}@example.org`); const b = await login(s.base, `bea-${Date.now()}@example.org`);
    assert.equal((await a.post('/api/me/delete', { confirm: true })).status, 200);
    const { renameSync, mkdirSync } = await import('node:fs');
    renameSync(log, `${log}-alt`); mkdirSync(log); // anderer, leerer Datenträger am selben Ort
    const bid = (await b.get('/api/me')).body.user.id;
    assert.equal((await b.post('/api/me/delete', { confirm: true })).status, 503);
    assert.deepEqual(readdirSync(log), [], 'kein Eintrag im falschen (leeren) Protokoll');
    assert.ok(await s.db.prepare('SELECT 1 AS x FROM users WHERE id = ?').get(bid), 'Konto unverändert');
  } finally { await s.stop(); }
});

test('Weg über restore.sh: „deletion-log.js apply --after-restore“ wendet Moderationsentfernungen an, bevor ein Server startet', { timeout: 300_000 }, async () => {
  const work = tmp('ciruno-p21c-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  let open = true;
  try {
    const { ids, b0 } = await scenario(s, work);
    const role = s.role; await s.stop(); open = false;
    const copy = await restore(b0);
    const out = await run(process.execPath, ['scripts/deletion-log.js', 'apply', '--after-restore'], {
      cwd: new URL('..', import.meta.url).pathname,
      env: { ...process.env, DATABASE_URL: copy.url, SENCON_SECRET: 'test-secret', CIRUNO_MEDIA_DIR: join(work, 'media'), ...env(log, wit),
        CIRUNO_DELETION_LOG_KEY: DELETION_LOG_TEST_KEY, ...(role ? { CIRUNO_DB_APP_ROLE: role } : {}), SENCON_SEED: '0', CIRUNO_DB_QUIET_RLS: '1', SENCON_NOW: '2026-12-07T10:00' },
    });
    const report = JSON.parse(out.stdout.trim().split('\n').at(-1));
    assert.equal(report.ok, true, out.stdout);
    const raw = createDatabase({ url: copy.url, poolMax: 1 });
    try {
      const st = await state(raw, ids);
      assert.equal(st.post.status, 'removed'); assert.equal(st.comment.status, 'removed'); assert.equal(st.chat.status, 'removed');
      assert.equal(st.pending, 'declined'); assert.equal(st.image, false);
      assert.equal((await raw.prepare('SELECT count(*)::int AS n FROM sessions').get()).n, 0, 'alle Sitzungen der Sicherung ungültig');
    } finally { await raw.close(); }
  } finally { if (open) await s.stop(); }
});
