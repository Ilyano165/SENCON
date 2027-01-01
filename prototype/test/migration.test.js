// Übernahme SQLite → PostgreSQL (scripts/migrate-sqlite-to-pg.js): vollständig, prüfbar, wiederholbar, ohne halbe Zustände.
// Die Quelle wird mit den alten SQLite-Migrationen (server/migrations-sqlite) angelegt und mit absichtlich
// kniffligen Daten gefüllt: NULL neben leerem Text, Datum ohne Uhrzeit, Lücken in fortlaufenden Nummern,
// Antworten und Selbstbezüge, Umlaute und Sonderzeichen, echte Bildbytes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { deflateSync, crc32 } from 'node:zlib';
import pg from 'pg';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase as openSqlite } from '../scripts/lib/sqlite-source.js';
import { importSqlite, convertValue } from '../scripts/migrate-sqlite-to-pg.js';
import { createEmptyDatabase } from './pg.js';
import { start, client } from './helpers.js';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const TS = '2026-12-07T09:00:00.000Z';
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}
function png(w = 24, h = 24) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 0x7a); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const IMG = png();

/** Legt eine SQLite-Quelle im Stand 009 mit Testdaten an */
function makeSource(dir, { broken } = {}) {
  const path = join(dir, 'quelle.db');
  const db = openSqlite(path);
  const ins = (sql, ...a) => db.prepare(sql).run(...a);
  ins("INSERT INTO users (id, contact, contact_type, first_name, plz, role, rules_accepted_at, created_at) VALUES ('u-anna', 'anna@example.org', 'email', 'Änne', '54321', 'person', '2026-10-12', ?)", TS); // Datum ohne Uhrzeit
  ins("INSERT INTO users (id, contact, contact_type, first_name, plz, role, rules_accepted_at, created_at) VALUES ('u-bert', '+4915112345678', 'sms', 'Bert', '54321', 'person', NULL, ?)", TS);
  ins("UPDATE user_profiles SET username = 'Anna_M', bio = '' WHERE user_id = 'u-anna'"); // leerer Text bleibt leer, nicht NULL
  ins("INSERT INTO communities (id, slug, name, category, visibility, join_policy, description, created_by, created_at, updated_at) VALUES ('c-test', 'test-runde', 'Test-Runde „Grüße“ ✓', 'natur', 'public', 'open', '', 'u-anna', ?, ?)", TS, TS);
  ins("INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES ('c-test', 'u-anna', 'owner', ?), ('c-test', 'u-bert', 'member', ?)", TS, TS);
  ins("INSERT INTO community_posts (id, community_id, author_id, title, body, created_at, updated_at, published_at) VALUES ('p-1', 'c-test', 'u-anna', 'Erster Beitrag', 'Zeile 1\nZeile 2 – mit ß und 😊', ?, ?, ?)", TS, TS, TS);
  ins("INSERT INTO community_posts (id, community_id, author_id, kind, shared_post_id, created_at, updated_at, published_at) VALUES ('p-2', 'c-test', 'u-bert', 'share', 'p-1', ?, ?, ?)", TS, TS, TS);
  ins("INSERT INTO post_comments (id, post_id, community_id, author_id, body, created_at) VALUES ('k-1', 'p-1', 'c-test', 'u-bert', 'Schön!', ?)", TS);
  ins("INSERT INTO post_comments (id, post_id, community_id, parent_id, author_id, body, created_at) VALUES ('k-2', 'p-1', 'c-test', 'k-1', 'u-anna', 'Danke', ?)", TS);
  ins("INSERT INTO media (id, owner_type, owner_id, purpose, mime, width, height, bytes, size, sha256, created_by, created_at) VALUES ('m-test1', 'post', 'p-1', 'post', 'image/png', 24, 24, ?, ?, ?, 'u-anna', ?)", IMG, IMG.length, sha(IMG), TS);
  ins("INSERT INTO post_media (post_id, media_id, sort, alt) VALUES ('p-1', 'm-test1', 0, 'Testbild')");
  ins("INSERT INTO chat_channels (id, kind, community_id, created_by, created_at, updated_at) VALUES ('ch-test', 'community', 'c-test', 'u-anna', ?, ?)", TS, TS);
  for (const [b, reply] of [['eins', null], ['zwei', null], ['drei', null], ['vier', 1]]) ins("INSERT INTO chat_messages (channel_id, author_id, body, reply_to, created_at) VALUES ('ch-test', 'u-anna', ?, ?, ?)", b, reply, TS);
  ins('DELETE FROM chat_messages WHERE seq = 2'); // Lücke in der fortlaufenden Nummer bleibt erhalten
  if (broken === 'timestamp') ins("UPDATE community_posts SET created_at = 'gestern' WHERE id = 'p-2'");
  if (broken === 'fk') { db.exec('PRAGMA foreign_keys = OFF'); ins("INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES ('c-gibt-es-nicht', 'u-anna', 'member', ?)", TS); }
  db.close();
  return path;
}

async function pgQuery(url, sql, params = []) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { return (await c.query(sql, params)).rows; } finally { await c.end(); }
}
const tableCount = async (url) => (await pgQuery(url, "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public'"))[0].n;

test('Umwandlung einzelner Werte: Zeitpunkte, Datum, Zahlen, Text, Binärdaten', () => {
  assert.deepEqual(convertValue(null, 'text'), { value: null });
  assert.deepEqual(convertValue('', 'text'), { value: '' }, 'leerer Text bleibt leer');
  assert.equal(convertValue('2026-12-07T09:00:00.000Z', 'timestamp with time zone').value, '2026-12-07T09:00:00.000Z');
  assert.equal(convertValue('2026-12-07T10:00:00+01:00', 'timestamp with time zone').value, '2026-12-07T09:00:00.000Z');
  const d = convertValue('2026-10-12', 'timestamp with time zone');
  assert.equal(d.value, '2026-10-12T00:00:00.000Z'); assert.match(d.note, /UTC/);
  assert.ok(convertValue('gestern', 'timestamp with time zone').error);
  assert.equal(convertValue('2026-12-24', 'date').value, '2026-12-24');
  assert.ok(convertValue('24.12.2026', 'date').error);
  assert.equal(convertValue(42, 'bigint').value, 42);
  assert.ok(convertValue('4,5', 'bigint').error);
  assert.equal(convertValue(7, 'text').value, '7');
  assert.ok(convertValue(new Uint8Array([1]), 'text').error, 'Binärdaten nie still in Text verwandeln');
});

test('Vollständige Übernahme: Zeilen, Schlüssel, Beziehungen, Werte, Bilder; Original unverändert; App läuft auf den Daten', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ciruno-mig-'));
  const src = makeSource(dir);
  const before = sha(readFileSync(src));
  const target = await createEmptyDatabase('imp');
  try {
    const r = await importSqlite({ sqlite: src, target: target.url, backupDir: join(dir, 'sicherung'), report: join(dir, 'bericht') });
    assert.equal(r.result, 'ok', `${r.error} ${r.problems.join(' | ')}`);
    // Original unverändert, Sicherung vorhanden und prüfbar
    assert.equal(sha(readFileSync(src)), before); assert.equal(r.source.unchanged, true);
    assert.ok(existsSync(r.backup.path)); assert.equal(sha(readFileSync(r.backup.path)), r.backup.sha256);
    assert.match(readFileSync(`${r.backup.path}.sha256`, 'utf8'), new RegExp(r.backup.sha256));
    // Bericht
    assert.ok(existsSync(join(dir, 'bericht', 'bericht.json'))); assert.match(readFileSync(join(dir, 'bericht', 'bericht.md'), 'utf8'), /Übernahme bestanden/);
    for (const t of r.tables.filter((x) => x.missing !== undefined)) assert.deepEqual([t.table, t.target, t.missing, t.differing, t.extra], [t.table, t.source, 0, 0, 0]);
    assert.ok(r.foreignKeys.length > 50); assert.equal(r.foreignKeys.filter((f) => f.invalid).length, 0);
    assert.deepEqual(r.conversions.map((c) => `${c.table}.${c.column}`).sort(), ['user_profiles.adult_confirmed_at', 'users.rules_accepted_at'], 'nur die bewusst eingetragenen Datumswerte werden umgedeutet');
    assert.deepEqual(r.media, { images: 1, verified: 1, broken: [] });
    // Stichproben direkt in PostgreSQL
    const u = await pgQuery(target.url, "SELECT u.first_name, u.rules_accepted_at, p.username, p.bio, b.rules_accepted_at AS b_rules FROM users u JOIN user_profiles p ON p.user_id = u.id, users b WHERE u.id = 'u-anna' AND b.id = 'u-bert'");
    assert.equal(u[0].first_name, 'Änne'); assert.equal(u[0].rules_accepted_at, '2026-10-12T00:00:00.000Z');
    assert.equal(u[0].bio, ''); assert.equal(u[0].b_rules, null, 'NULL bleibt NULL');
    assert.equal(u[0].username, 'Anna_M');
    assert.equal((await pgQuery(target.url, "SELECT body FROM community_posts WHERE id = 'p-1'"))[0].body, 'Zeile 1\nZeile 2 – mit ß und 😊');
    assert.deepEqual((await pgQuery(target.url, 'SELECT seq, reply_to FROM chat_messages ORDER BY seq')).map((m) => [m.seq, m.reply_to]), [[1, null], [3, null], [4, 1]], 'Nummern samt Lücke erhalten');
    assert.equal((await pgQuery(target.url, "SELECT parent_id FROM post_comments WHERE id = 'k-2'"))[0].parent_id, 'k-1');
    // Zähler nachgezogen: die nächste Nachricht bekommt eine neue Nummer
    assert.equal((await pgQuery(target.url, "INSERT INTO chat_messages (channel_id, author_id, body, created_at) VALUES ('ch-test', 'u-bert', 'neu', now()) RETURNING seq"))[0].seq, 5);
    // Alle Migrationen eingetragen; Bildbytes am neuen Ort
    assert.deepEqual((await pgQuery(target.url, 'SELECT name FROM schema_migrations ORDER BY name')).map((m) => m.name), r.migrations.postgres);
    const blob = (await pgQuery(target.url, "SELECT data FROM media_blobs WHERE media_id = 'm-test1'"))[0].data;
    assert.equal(sha(blob), sha(IMG));
    // Groß-/Kleinschreibung beim Benutzernamen wie in SQLite (COLLATE NOCASE)
    await assert.rejects(pgQuery(target.url, "UPDATE user_profiles SET username = 'anna_m' WHERE user_id = 'u-bert'"), /unique constraint/);

    // Die Anwendung startet auf den übernommenen Daten (keine Beispieldaten darüber) und liefert Beitrag und Bild aus
    const s = await start({ database: target, dir });
    try {
      const anon = client(s.base);
      const posts = (await anon.get('/api/communities/test-runde/posts')).body;
      assert.ok(JSON.stringify(posts).includes('Erster Beitrag'));
      const res = await fetch(`${s.base}/api/media/m-test1`);
      assert.equal(res.status, 200); assert.equal(sha(Buffer.from(await res.arrayBuffer())), sha(IMG));
      assert.equal((await s.db.prepare("SELECT count(*)::int AS n FROM users WHERE id = 'u-gerd'").get()).n, 0, 'keine Beispieldaten in übernommene Datenbank geschrieben');
    } finally { await s.stop(); }
  } finally { await target.drop(); }
});

test('Wiederholbar: nicht leeres Ziel wird abgelehnt; ausdrückliches Neuanlegen ergibt denselben Bestand; Probelauf speichert nichts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ciruno-mig-'));
  const src = makeSource(dir);
  const target = await createEmptyDatabase('imp');
  try {
    const opts = { sqlite: src, target: target.url, backupDir: join(dir, 'sicherung') };
    const dry = await importSqlite({ ...opts, dryRun: true, report: join(dir, 'b0') });
    assert.equal(dry.result, 'dry-run-ok'); assert.equal(await tableCount(target.url), 0, 'Probelauf hinterlässt nichts');
    const first = await importSqlite({ ...opts, report: join(dir, 'b1') });
    assert.equal(first.result, 'ok');
    const n = (await pgQuery(target.url, 'SELECT count(*)::int AS n FROM community_posts'))[0].n;
    const again = await importSqlite({ ...opts, report: join(dir, 'b2') });
    assert.equal(again.result, 'failed'); assert.match(again.error, /nicht leer/);
    assert.equal((await pgQuery(target.url, 'SELECT count(*)::int AS n FROM community_posts'))[0].n, n, 'bestehende Daten unangetastet');
    const wrong = await importSqlite({ ...opts, recreate: 'falscher_name', report: join(dir, 'b3') });
    assert.equal(wrong.result, 'failed', 'Neuanlegen nur mit dem richtigen Datenbanknamen');
    const re = await importSqlite({ ...opts, recreate: target.name, report: join(dir, 'b4') });
    assert.equal(re.result, 'ok');
    assert.deepEqual(re.tables.map((t) => [t.table, t.rowHash]), first.tables.map((t) => [t.table, t.rowHash]), 'gleiche Quelle → identischer Bestand');
  } finally { await target.drop(); }
});

test('Abbruch hinterlässt nichts: ungültiger Zeitpunkt und ungültiger Verweis werden gemeldet, Ziel bleibt leer', async () => {
  for (const broken of ['timestamp', 'fk']) {
    const dir = mkdtempSync(join(tmpdir(), 'ciruno-mig-'));
    const src = makeSource(dir, { broken });
    const before = sha(readFileSync(src));
    const target = await createEmptyDatabase('imp');
    try {
      const r = await importSqlite({ sqlite: src, target: target.url, backupDir: join(dir, 'sicherung'), report: join(dir, 'bericht') });
      assert.equal(r.result, 'failed', broken);
      assert.equal(await tableCount(target.url), 0, `${broken}: keine halbe Übernahme`);
      assert.equal(sha(readFileSync(src)), before);
      const md = readFileSync(join(dir, 'bericht', 'bericht.md'), 'utf8');
      assert.match(md, /NICHT bestanden/);
      if (broken === 'timestamp') { assert.equal(r.conversionErrors[0].table, 'community_posts'); assert.match(md, /gestern/); }
      else assert.match(r.problems.join(' '), /ungültige Verweise/);
    } finally { await target.drop(); }
  }
});

test('Ältere SQLite-Stände werden vor der Übernahme auf der Arbeitskopie nachgezogen, die Sicherung bleibt unverändert', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ciruno-mig-'));
  const path = join(dir, 'alt.db');
  // Stand nach Migration 001: nur die erste Datei anwenden
  const db = new DatabaseSync(path);
  db.exec(readFileSync(new URL('../server/migrations-sqlite/001_init.sql', import.meta.url), 'utf8'));
  db.exec("CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL); INSERT INTO schema_migrations VALUES ('001_init.sql', '2026-10-01T00:00:00.000Z')");
  db.close();
  const target = await createEmptyDatabase('imp');
  try {
    const r = await importSqlite({ sqlite: path, target: target.url, backupDir: join(dir, 'sicherung'), report: join(dir, 'bericht') });
    assert.equal(r.result, 'ok', `${r.error} ${r.problems.join(' | ')}`);
    assert.ok(r.migrations.sqlite.some((m) => /009_chat.sql \(bei der Übernahme nachgeholt\)/.test(m)));
    assert.equal(sha(readFileSync(r.backup.path)), r.backup.sha256);
    const v = new DatabaseSync(r.backup.path, { readOnly: true });
    assert.equal(v.prepare('SELECT count(*) AS n FROM schema_migrations').get().n, 1, 'Sicherung = Stand des Originals');
    v.close();
  } finally { await target.drop(); }
});
