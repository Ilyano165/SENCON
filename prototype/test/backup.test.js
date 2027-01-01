// Phase 13: Sicherung und Wiederherstellung praktisch geprüft (ein Backup gilt erst als zuverlässig, wenn die
// Wiederherstellung getestet ist). Ablauf wie im Betriebsplan: pg_dump (Custom-Format) → pg_restore in eine NEUE,
// leere Datenbank → Vergleich jeder Tabelle (Zeilenzahl und Inhalt) → Migrationsprüfung auf der Kopie → Anwendung
// startet auf der Kopie: Anmeldung, Tickets, Einlass, Weitergabe-Link, Chat-Bild funktionieren weiter.
// Die Ausgangsdatenbank wird nur gelesen. Braucht pg_dump/pg_restore (gleiche Hauptversion wie der Server).
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { deflateSync, crc32 } from 'node:zlib';
import { start, login } from './helpers.js';
import { createEmptyDatabase } from './pg.js';
import { createDatabase, migrate } from '../server/db.js';

const run = promisify(execFile);
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}
function png(w = 24, h = 24) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 0x55); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
/** Je Tabelle: Zeilenzahl und Prüfsumme über alle Zeilen (sortiert) – erkennt fehlende und veränderte Datensätze */
async function fingerprint(db) {
  const tables = (await db.prepare("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename").all()).map((r) => r.tablename);
  const out = {};
  for (const t of tables) {
    const r = await db.prepare(`SELECT COUNT(*)::int AS n, COALESCE(md5(string_agg(x::text, '|' ORDER BY x::text)), '') AS h FROM ${t} x`).get();
    out[t] = `${r.n}:${r.h}`;
  }
  return out;
}

test('Sicherung und Wiederherstellung: pg_dump → pg_restore in neue Datenbank → identisch, Anwendung läuft auf der Kopie', { timeout: 180_000 }, async (t) => {
  try { await run('pg_dump', ['--version']); await run('pg_restore', ['--version']); }
  catch { t.skip('pg_dump/pg_restore nicht installiert – Wiederherstellung hier nicht prüfbar'); return; }
  const s = await start();
  const work = mkdtempSync(join(tmpdir(), 'ciruno-backup-'));
  let copy = null; let s2 = null;
  try {
    // ---------- Daten, die eine Wiederherstellung überstehen müssen ----------
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const monika = await login(s.base, 'monika@example.org'); const hanne = await login(s.base, 'hanne@example.org');
    const ev = await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, title: 'Frühjahrsputz am Bachufer', description: 'Gemeinsam räumen wir das Bachufer auf. Handschuhe und Säcke sind da. Danach gibt es Suppe.',
      category: 'natur', cover: 'blatt', date: '2026-12-19', start: '10:00', end: '13:00', place: { name: 'Brücke am Mühlbach', address: 'Mühlweg 1, 54321 Musterstadt', district: 'Süd' },
      publicVenue: true, accessibility: 'Unebener Weg.', visibility: 'public', seats: null, pricing: 'free' });
    assert.equal(ev.status, 200, JSON.stringify(ev.body)); const id = ev.body.event.id;
    for (const [c, p] of [[gerd, 'submit'], [team, 'approve'], [gerd, 'publish']]) assert.equal((await c.post(p === 'approve' ? `/api/team/events/${id}/approve` : `/api/events/${id}/${p}`)).status, 200);
    const ty = (await gerd.post(`/api/events/${id}/ticket-types`, { name: 'Teilnahme', quota: 10, perOrderMax: 3, status: 'on_sale', transferable: true })).body.type;
    const o = await monika.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: ty.id, quantity: 3 }], idempotencyKey: randomUUID() });
    const tks = (await monika.post(`/api/ticket-orders/${o.body.order.id}/confirm`)).body.order.tickets;
    const codes = []; for (const tk of tks) codes.push((await monika.get(`/api/tickets/${tk}`)).body.ticket.code);
    assert.equal((await gerd.post(`/api/events/${id}/checkin/admit`, { code: codes[0], scanId: randomUUID() })).body.result, 'admitted');
    const offer = await monika.post(`/api/tickets/${tks[1]}/transfer`); assert.equal(offer.status, 200);
    const up = await fetch(`${s.base}/api/chat/channels/ch-seed-wf/uploads`, { method: 'POST', headers: { 'Content-Type': 'image/png', Cookie: hanne.cookie }, body: png() }).then((r) => r.json());
    const msg = await hanne.post('/api/chat/channels/ch-seed-wf/messages', { text: 'Foto vom Bachufer', clientId: randomUUID(), images: [{ id: up.upload.id, alt: 'Bachufer' }] });
    assert.equal(msg.status, 200, JSON.stringify(msg.body));
    const imgUrl = msg.body.message.images[0].url;
    const imgBefore = Buffer.from(await (await fetch(s.base + imgUrl, { headers: { Cookie: hanne.cookie } })).arrayBuffer());
    assert.ok(imgBefore.length > 50);

    // ---------- Sicherung (wie im Betrieb: Custom-Format, komprimiert, mit Rechten) ----------
    const before = await fingerprint(s.db);
    const file = join(work, 'ciruno.dump');
    const t0 = performance.now();
    await run('pg_dump', ['--format=custom', '--file', file, '--dbname', s.database.url]);
    const dumpMs = Math.round(performance.now() - t0);
    assert.ok(statSync(file).size > 10_000, 'Sicherungsdatei ist nicht leer');
    await run('pg_restore', ['--list', file]); // Datei lesbar (Inhaltsverzeichnis)
    assert.deepEqual(await fingerprint(s.db), before, 'Sicherung verändert die Ausgangsdatenbank nicht');

    // ---------- Wiederherstellung in eine NEUE Datenbank (nie über die bestehende) ----------
    copy = await createEmptyDatabase('restore');
    const t1 = performance.now();
    await run('pg_restore', ['--exit-on-error', '--single-transaction', '--dbname', copy.url, file]);
    const restoreMs = Math.round(performance.now() - t1);
    const owner = createDatabase({ url: copy.url, poolMax: 2 });
    try {
      const after = await fingerprint(owner);
      assert.deepEqual(Object.keys(after), Object.keys(before), 'alle Tabellen wiederhergestellt');
      for (const k of Object.keys(before)) assert.equal(after[k], before[k], `Tabelle ${k}: Zeilen oder Inhalt weichen ab`);
      // Struktur: Constraints, Trigger, RLS, Sicherheitsfunktion sind wieder da
      const q = async (sql) => (await owner.prepare(sql).get()).n;
      const src = createDatabase({ url: s.database.url, poolMax: 1 });
      try {
        for (const sql of [
          "SELECT COUNT(*)::int AS n FROM pg_constraint c JOIN pg_namespace ns ON ns.oid = c.connamespace WHERE ns.nspname = 'public'",
          "SELECT COUNT(*)::int AS n FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace ns ON ns.oid = c.relnamespace WHERE ns.nspname = 'public' AND NOT t.tgisinternal",
          "SELECT COUNT(*)::int AS n FROM pg_indexes WHERE schemaname = 'public'",
          "SELECT COUNT(*)::int AS n FROM pg_policies WHERE schemaname = 'public'",
          "SELECT COUNT(*)::int AS n FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace WHERE ns.nspname = 'public' AND c.relrowsecurity",
          "SELECT COUNT(*)::int AS n FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace WHERE ns.nspname = 'public' AND p.prosecdef",
        ]) assert.equal(await q(sql), (await src.prepare(sql).get()).n, `Struktur weicht ab: ${sql.slice(0, 60)}`);
        // Sequenzen stehen nicht zurück (sonst doppelte IDs bei der nächsten Einfügung)
        const seq = "SELECT COALESCE(string_agg(sequencename || '=' || COALESCE(last_value, 0), ',' ORDER BY sequencename), '') AS n FROM pg_sequences WHERE schemaname = 'public'";
        assert.equal(await q(seq), (await src.prepare(seq).get()).n, 'Sequenzen');
      } finally { await src.close(); }
      assert.equal((await owner.prepare('SELECT COUNT(*)::int AS n FROM ciruno_ticket_counter_mismatches()').get()).n, 0, 'Ticketzähler stimmen');
      // Migration auf der Kopie: Prüfsummen passen, nichts nachzuholen
      assert.deepEqual(await migrate(owner), [], 'Kopie ist auf dem aktuellen Migrationsstand');
    } finally { await owner.close(); }

    // ---------- Anwendung startet auf der Kopie (eigener Server; die Ausgangsdatenbank läuft unverändert weiter) ----------
    s2 = await start({ database: copy, dir: `${s.tmp}-restored`, env: { CIRUNO_DELETION_LOG: s.deletionLog, CIRUNO_DELETION_LOG: s.deletionLog } });
    const get = async (c, p) => { const r = await fetch(s2.base + p, { headers: { Cookie: c.cookie } }); return { status: r.status, body: await r.json().catch(() => null), raw: r }; };
    const post = async (c, p, b = {}) => { const r = await fetch(s2.base + p, { method: 'POST', headers: { Cookie: c.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json().catch(() => null) }; };
    assert.equal((await fetch(`${s2.base}/api/health`)).status, 200);
    const mine = await get(monika, '/api/me/tickets');
    assert.equal(mine.status, 200, 'Sitzung aus der Sicherung gilt weiter'); assert.equal(mine.body.upcoming.length, 3);
    assert.equal((await post(gerd, `/api/events/${id}/checkin/admit`, { code: codes[0], scanId: randomUUID() })).body.result, 'already_used', 'Einlass vor der Sicherung bleibt erhalten');
    assert.equal((await post(gerd, `/api/events/${id}/checkin/admit`, { code: codes[2], scanId: randomUUID() })).body.result, 'admitted', 'gültiger Code funktioniert nach der Wiederherstellung (gleicher Schlüssel)');
    const acc = await post(hanne, `/api/ticket-transfers/${offer.body.link.split('/').pop()}/accept`);
    assert.equal(acc.status, 200, `offener Weitergabe-Link gilt weiter: ${JSON.stringify(acc.body)}`);
    const img = await fetch(s2.base + imgUrl, { headers: { Cookie: hanne.cookie } });
    assert.equal(img.status, 200); assert.deepEqual(Buffer.from(await img.arrayBuffer()), imgBefore, 'Bild byte-gleich wiederhergestellt');
    // Neue Daten auf der Kopie: IDs und Sequenzen kollidieren nicht
    const o2 = await post(hanne, `/api/events/${id}/ticket-orders`, { items: [{ typeId: ty.id, quantity: 1 }], idempotencyKey: randomUUID() });
    assert.equal(o2.status, 200, JSON.stringify(o2.body));
    assert.equal((await post(hanne, `/api/ticket-orders/${o2.body.order.id}/confirm`)).status, 200);
    assert.equal((await post(hanne, '/api/chat/channels/ch-seed-wf/messages', { text: 'Nach der Wiederherstellung', clientId: randomUUID() })).status, 200);
    // Gegenprobe Schlüssel: Der Serverschlüssel (SENCON_SECRET bzw. data/secret.key) liegt NICHT in der Datenbank.
    // Beim Einlass wird nur der Prüfwert des Codes verglichen – schon gespeicherte/ausgedruckte Codes gelten weiter.
    // Die App erzeugt den angezeigten Code aber aus dem Schlüssel: Mit einem anderen Schlüssel zeigt sie allen
    // Ticketinhaberinnen einen falschen Code, der am Eingang abgewiesen wird. Der Schlüssel gehört deshalb in die Sicherung.
    const htk = (await get(hanne, '/api/me/tickets')).body.upcoming.find((x) => x.status === 'valid').id;
    const hcode = (await get(hanne, `/api/tickets/${htk}`)).body.ticket.code;
    await s2.stop(); s2 = null;
    const s3 = await start({ database: copy, dir: `${s.tmp}-restored`, env: { CIRUNO_DELETION_LOG: s.deletionLog, SENCON_SECRET: 'ein-anderer-schluessel' } });
    try {
      const g3 = await login(s3.base, 'gerd@example.org'); const h3 = await login(s3.base, 'hanne@example.org');
      const shown = (await h3.get(`/api/tickets/${htk}`)).body.ticket.code;
      assert.notEqual(shown, hcode, 'anderer Schlüssel → anderer angezeigter Code');
      assert.equal((await g3.post(`/api/events/${id}/checkin/verify`, { code: shown })).body.result, 'invalid', 'angezeigter Code wird abgewiesen');
      assert.equal((await g3.post(`/api/events/${id}/checkin/verify`, { code: hcode })).body.result, 'valid', 'gespeicherter alter Code gilt weiter');
    } finally { await s3.stop(); }
    // Seit Phase 13 fällt das beim Start auf: Fingerabdruck passt nicht → lokal Warnung, im Betrieb (streng) kein Start
    assert.equal(s3.appDb.secretCheck, 'mismatch');
    await assert.rejects(start({ database: copy, dir: `${s.tmp}-restored`, env: { CIRUNO_DELETION_LOG: s.deletionLog, SENCON_SECRET: 'ein-anderer-schluessel', CIRUNO_REQUIRE_SECRET_MATCH: '1' } }),
      /Serverschlüssel .* passt nicht/, 'streng: Start mit falschem Schlüssel verweigert');
    const s4 = await start({ database: copy, dir: `${s.tmp}-restored`, env: { CIRUNO_DELETION_LOG: s.deletionLog, CIRUNO_REQUIRE_SECRET_MATCH: '1' } });
    try { assert.equal(s4.appDb.secretCheck, 'ok', 'richtiger Schlüssel: Start wie gewohnt'); } finally { await s4.stop(); }
    // Ausgangsdatenbank ist von alledem unberührt
    assert.deepEqual(await fingerprint(s.db), before, 'Ausgangsdatenbank unverändert');
    console.log(`  Sicherung ${Math.round(statSync(file).size / 1024)} KB in ${dumpMs} ms, Wiederherstellung in ${restoreMs} ms, ${Object.keys(before).length} Tabellen identisch`);
  } finally {
    if (s2) await s2.stop();
    await s.stop();
    if (copy) await copy.drop().catch(() => {});
    rmSync(work, { recursive: true, force: true });
  }
});
