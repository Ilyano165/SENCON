// Datenbankschicht (server/db.js) und Bildablage (server/storage.js) gegen ein echtes PostgreSQL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, writeFileSync, utimesSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createDatabase, transaction, toPg, isUniqueViolation, migrate, migrationFiles, checkMigrationOrder, openDatabase, DatabaseConfigError, maskUrl } from '../server/db.js';
import { loadConfig } from '../server/config.js';
import { limiter, HttpError } from '../server/http.js';
import { createStorage } from '../server/storage.js';
import { createTestDatabase, createEmptyDatabase } from './pg.js';

async function withDb(fn, { poolMax = 5 } = {}) {
  const t = await createTestDatabase('db');
  const db = createDatabase({ url: t.url, poolMax });
  try {
    await db.exec('CREATE TABLE t_konto (id TEXT PRIMARY KEY, stand BIGINT NOT NULL CHECK (stand >= 0))');
    await db.prepare("INSERT INTO t_konto VALUES ('a', 100), ('b', 0)").run();
    return await fn(db, t);
  } finally { await db.close(); await t.drop(); }
}
const stand = async (db, id) => (await db.prepare('SELECT stand FROM t_konto WHERE id = ?').get(id)).stand;

test('Platzhalter: ? wird zu $n, aber nicht in Texten, Bezeichnern und Kommentaren', () => {
  assert.equal(toPg('SELECT * FROM x WHERE a = ? AND b = ?'), 'SELECT * FROM x WHERE a = $1 AND b = $2');
  assert.equal(toPg("SELECT '?' AS q, \"wer?\" FROM x WHERE a = ? -- wirklich?\nAND b = ?"), "SELECT '?' AS q, \"wer?\" FROM x WHERE a = $1 -- wirklich?\nAND b = $2");
  assert.equal(toPg("SELECT 'it''s ?' WHERE a = ?"), "SELECT 'it''s ?' WHERE a = $1");
});

test('Konfiguration: fehlende oder falsche Angaben führen zu verständlichen Meldungen, keine Zugangsdaten in Ausgaben', async () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production', SENCON_SECRET: 'x'.repeat(40) }), /DATABASE_URL fehlt/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', SENCON_SECRET: 'x'.repeat(40), DATABASE_URL: 'postgresql://a@b/c', CIRUNO_DB_SSL: 'off' }), /unverschlüsselte/);
  assert.throws(() => loadConfig({ DATABASE_URL: 'postgresql://a@b/c', CIRUNO_DB_POOL_MAX: '1' }), /CIRUNO_DB_POOL_MAX/);
  assert.throws(() => loadConfig({ DATABASE_URL: 'postgresql://a@b/c', CIRUNO_DB_SSL: 'vielleicht' }), /unbekannt/);
  assert.throws(() => createDatabase({ url: '' }), DatabaseConfigError);
  assert.equal(maskUrl('postgresql://ciruno:geheim@db.example.org:5432/ciruno'), 'postgresql://ciruno:***@db.example.org:5432/ciruno');
  // Kein Server erreichbar: klare Meldung, Passwort maskiert
  const cfg = loadConfig({ DATABASE_URL: 'postgresql://ciruno:geheim@127.0.0.1:1/ciruno', SENCON_SECRET: 'x' });
  await assert.rejects(openDatabase(cfg), (e) => e instanceof DatabaseConfigError && /Keine Verbindung/.test(e.message) && /\*\*\*/.test(e.message) && !/geheim/.test(e.message));
});

test('Transaktionen: Festschreiben, Zurückrollen, Savepoints, Nachlauf erst nach COMMIT', async () => withDb(async (db) => {
  await db.tx(async () => { await db.prepare("UPDATE t_konto SET stand = stand - 30 WHERE id = 'a'").run(); await db.prepare("UPDATE t_konto SET stand = stand + 30 WHERE id = 'b'").run(); });
  assert.deepEqual([await stand(db, 'a'), await stand(db, 'b')], [70, 30]);
  const after = [];
  await assert.rejects(db.tx(async () => {
    await db.prepare("UPDATE t_konto SET stand = stand + 1000 WHERE id = 'b'").run();
    db.afterCommit(() => after.push('nie'));
    await db.prepare("UPDATE t_konto SET stand = stand - 1000 WHERE id = 'a'").run(); // CHECK verletzt
  }), /check constraint/);
  assert.deepEqual([await stand(db, 'a'), await stand(db, 'b')], [70, 30], 'alles oder nichts');
  assert.deepEqual(after, [], 'Nachlauf nur nach erfolgreichem COMMIT');
  // Fachlicher Fehler mit commitOn: Änderungen davor bleiben (wie bei abgelehnten Anfragen, z. B. gezählte Fehlversuche)
  await assert.rejects(db.tx(async () => { await db.prepare("UPDATE t_konto SET stand = 71 WHERE id = 'a'").run(); throw new HttpError(422, 'x', 'fachlich'); }, { commitOn: (e) => e instanceof HttpError }), /fachlich/);
  assert.equal(await stand(db, 'a'), 71);
  // Innere Transaktion (Savepoint) schlägt fehl, äußere läuft weiter
  await db.tx(async () => {
    await db.prepare("UPDATE t_konto SET stand = 72 WHERE id = 'a'").run();
    await assert.rejects(transaction(db, async () => { await db.prepare("UPDATE t_konto SET stand = 0 WHERE id = 'a'").run(); throw new Error('innen'); }), /innen/);
    assert.equal(await stand(db, 'a'), 72, 'nur bis zum Savepoint zurückgerollt');
  });
  assert.equal(await stand(db, 'a'), 72);
  // Parallel gestartete Abfragen in einer Transaktion laufen nacheinander über dieselbe Verbindung
  const warnings = []; const onWarn = (w) => warnings.push(w.message); process.on('warning', onWarn);
  const r = await db.tx(async () => Promise.all(Array.from({ length: 20 }, (_, i) => db.prepare('SELECT ?::int AS i, txid_current() AS tx').get(i))));
  process.off('warning', onWarn);
  assert.deepEqual(r.map((x) => x.i), Array.from({ length: 20 }, (_, i) => i));
  assert.equal(new Set(r.map((x) => x.tx)).size, 1, 'alles in derselben Transaktion');
  assert.ok(!warnings.some((w) => /already executing a query/.test(w)));
}));

test('Gleichzeitige Schreibzugriffe: serialisierbar, automatische Wiederholung, kein verlorenes Update, eindeutige Werte', async () => withDb(async (db) => {
  // 40 parallele Umbuchungen von je 1: ohne Isolation gingen Updates verloren (lesen → rechnen → schreiben)
  await Promise.all(Array.from({ length: 40 }, () => db.tx(async () => {
    const a = await stand(db, 'a');
    await db.prepare("UPDATE t_konto SET stand = ? WHERE id = 'a'").run(a - 1);
    const b = await stand(db, 'b');
    await db.prepare("UPDATE t_konto SET stand = ? WHERE id = 'b'").run(b + 1);
  }, { retries: 30 })));
  assert.deepEqual([await stand(db, 'a'), await stand(db, 'b')], [60, 40]);
  // Eindeutigkeit: von 10 gleichzeitigen Versuchen gewinnt genau einer, die anderen erkennen die Verletzung
  const rs = await Promise.allSettled(Array.from({ length: 10 }, () => db.tx(async () => { await db.prepare("INSERT INTO t_konto VALUES ('c', 1)").run(); })));
  assert.equal(rs.filter((r) => r.status === 'fulfilled').length, 1);
  assert.ok(rs.filter((r) => r.status === 'rejected').every((r) => isUniqueViolation(r.reason, 't_konto')));
}, { poolMax: 10 }));

test('Migrationen: einmalig, unter Sperre, gleichzeitige Starts sicher; nachträglich geänderte Migration wird abgelehnt', async () => {
  const t = await createEmptyDatabase('mig');
  const dir = mkdtempSync(join(tmpdir(), 'ciruno-migs-'));
  writeFileSync(join(dir, '001_a.sql'), 'CREATE TABLE eins (id INT PRIMARY KEY);');
  writeFileSync(join(dir, '002_b.sql'), 'INSERT INTO eins VALUES (1);');
  const dbs = Array.from({ length: 3 }, () => createDatabase({ url: t.url, poolMax: 2 }));
  try {
    const applied = await Promise.all(dbs.map((d) => migrate(d, { dir })));
    assert.deepEqual(applied.flat().sort(), ['001_a.sql', '002_b.sql'], 'jede Migration genau einmal, obwohl drei Prozesse gleichzeitig starten');
    assert.equal((await dbs[0].prepare('SELECT count(*)::int AS n FROM eins').get()).n, 1);
    writeFileSync(join(dir, '002_b.sql'), 'INSERT INTO eins VALUES (2);');
    await assert.rejects(migrate(dbs[0], { dir }), /verändert/);
    writeFileSync(join(dir, '002_b.sql'), 'INSERT INTO eins VALUES (1);');
    writeFileSync(join(dir, '003_c.sql'), 'INSERT INTO eins VALUES (3); SELECT 1/0;');
    await assert.rejects(migrate(dbs[0], { dir }), /003_c.sql fehlgeschlagen/);
    assert.equal((await dbs[0].prepare('SELECT count(*)::int AS n FROM eins').get()).n, 1, 'fehlgeschlagene Migration vollständig zurückgerollt');
    assert.equal((await dbs[0].prepare("SELECT count(*)::int AS n FROM schema_migrations WHERE name = '003_c.sql'").get()).n, 0);
  } finally { for (const d of dbs) await d.close(); await t.drop(); }
});

test('Migrationen: Reihenfolge eindeutig – doppelte Nummer, eingeschobene ältere Nummer und unbekannte angewandte Migration werden abgelehnt', async () => {
  const t = await createEmptyDatabase('mord');
  const dir = mkdtempSync(join(tmpdir(), 'ciruno-migo-'));
  writeFileSync(join(dir, '001_a.sql'), 'CREATE TABLE eins (id INT PRIMARY KEY);');
  writeFileSync(join(dir, '003_c.sql'), 'INSERT INTO eins VALUES (3);');
  const db = createDatabase({ url: t.url, poolMax: 2 });
  try {
    assert.deepEqual(await migrate(db, { dir }), ['001_a.sql', '003_c.sql']);
    // nachträglich mit kleinerer Nummer eingeschoben → abgelehnt, nichts angewandt
    writeFileSync(join(dir, '002_b.sql'), 'INSERT INTO eins VALUES (2);');
    await assert.rejects(migrate(db, { dir }), /002_b.sql ist vor der bereits angewandten 003_c.sql einsortiert/);
    assert.equal((await db.prepare('SELECT count(*)::int AS n FROM eins').get()).n, 1);
    unlinkSync(join(dir, '002_b.sql'));
    // zwei Dateien mit derselben Nummer
    writeFileSync(join(dir, '004_d.sql'), 'SELECT 1;'); writeFileSync(join(dir, '004_e.sql'), 'SELECT 1;');
    await assert.rejects(migrate(db, { dir }), /dieselbe Nummer 004/);
    unlinkSync(join(dir, '004_e.sql'));
    assert.deepEqual(await migrate(db, { dir }), ['004_d.sql']);
    assert.deepEqual(await migrate(db, { dir }), [], 'wiederholte Ausführung ändert nichts');
    // Datenbank kennt eine Migration, die als Datei fehlt (älterer Programmstand)
    unlinkSync(join(dir, '004_d.sql'));
    await assert.rejects(migrate(db, { dir }), /nicht kennt: 004_d.sql/);
  } finally { await db.close(); await t.drop(); }
});

test('Echte Migrationen: eindeutige Nummern, Reihenfolge PostgreSQL getrennt von der früheren SQLite-Reihe', () => {
  const files = migrationFiles();
  assert.doesNotThrow(() => checkMigrationOrder(files, new Map()));
  assert.deepEqual(files.map((f) => f.name.slice(0, 3)), files.map((_, i) => String(i + 1).padStart(3, '0')), 'lückenlos 001, 002, …');
});

test('Verbindungsabbruch: Pool verwirft tote Verbindungen; LISTEN verbindet sich neu und meldet es', async () => withDb(async (db) => {
  // Alle Sitzungen dieser Datenbank (außer der eigenen Prüfverbindung) hart beenden
  await db.prepare('SELECT 1').get();
  const killer = createDatabase({ url: db.url.replace('***', ''), poolMax: 2 });
  const got = []; let reconnected = 0;
  const l = db.listen(['t_kanal'], (ch, p) => got.push(p), { onReconnect: () => { reconnected += 1; } });
  await l.ready;
  try {
    await db.prepare("SELECT pg_notify('t_kanal', 'eins')").get();
    await new Promise((r) => setTimeout(r, 200));
    await killer.prepare('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()').all();
    // Erste Anfrage nach dem Abbruch darf scheitern, danach arbeitet der Pool mit neuen Verbindungen
    await db.prepare('SELECT 1').get().catch(() => {});
    assert.equal((await db.prepare('SELECT 41 + 1 AS n').get()).n, 42);
    for (let i = 0; i < 50 && !reconnected; i += 1) await new Promise((r) => setTimeout(r, 100));
    assert.equal(reconnected, 1, 'Echtzeit-Empfang neu verbunden');
    await db.prepare("SELECT pg_notify('t_kanal', 'zwei')").get();
    for (let i = 0; i < 30 && got.length < 2; i += 1) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(got, ['eins', 'zwei']);
  } finally { await l.close(); await killer.close(); }
}));

test('Anfragebegrenzung: gilt über gleichzeitige Anfragen und Prozesse hinweg, genau bis zur Grenze', async () => withDb(async (db, t) => {
  const other = createDatabase({ url: t.url, poolMax: 2 }); // zweiter „Prozess“
  try {
    const a = limiter(db, 'test.x', 5, 60_000); const b = limiter(other, 'test.x', 5, 60_000);
    const rs = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => (i % 2 ? a : b)('schluessel')));
    assert.equal(rs.filter((r) => r.status === 'fulfilled').length, 5);
    assert.ok(rs.filter((r) => r.status === 'rejected').every((r) => r.reason.status === 429));
    await a('anderer-schluessel'); // getrennte Zähler
  } finally { await other.close(); }
}));

test('Bildablage: Datenbank und Dateisystem, Prüfsumme beim Lesen, Löschen erst nach COMMIT, Aufräumen verwaister Dateien', async () => withDb(async (db) => {
  const dir = mkdtempSync(join(tmpdir(), 'ciruno-media-'));
  const sha = (b) => createHash('sha256').update(b).digest('hex');
  const data = Buffer.from('bildbytes');
  const row = (id, storage) => ({ id, storage, storage_key: id, sha256: sha(data) });
  const insMedia = (id, storage) => db.prepare("INSERT INTO media (id, owner_type, owner_id, purpose, mime, width, height, size, sha256, created_at, storage, storage_key) VALUES (?, 'upload', 'x', 'post', 'image/png', 16, 16, ?, ?, now(), ?, ?)").run(id, data.length, sha(data), storage, id);
  // Datenbank
  const sdb = createStorage(db, { mediaStorage: 'database', mediaDir: dir });
  await db.tx(async () => { await insMedia('m-db1', 'database'); await sdb.put('m-db1', data); });
  assert.deepEqual(await sdb.read(row('m-db1', 'database')), data);
  // Dateisystem
  const sfs = createStorage(db, { mediaStorage: 'filesystem', mediaDir: dir });
  await db.tx(async () => { await insMedia('m-fs1', 'filesystem'); await sfs.put('m-fs1', data); });
  assert.deepEqual(await sfs.read(row('m-fs1', 'filesystem')), data);
  assert.deepEqual(await sfs.read(row('m-db1', 'database')), data, 'alte Bilder bleiben lesbar, wenn der Speicher gewechselt wird');
  // Beschädigte Datei wird nicht ausgeliefert
  writeFileSync(join(dir, 'm-fs1'), 'manipuliert');
  assert.equal(await sfs.read(row('m-fs1', 'filesystem')), null);
  // Abgebrochene Transaktion: Datei bleibt zunächst, Zeile nicht – das Aufräumen entfernt sie (nach Karenzzeit)
  await assert.rejects(db.tx(async () => { await insMedia('m-fs2', 'filesystem'); await sfs.put('m-fs2', data); throw new Error('Abbruch'); }), /Abbruch/);
  assert.ok(readdirSync(dir).includes('m-fs2'));
  assert.equal(await sfs.sweep(), 0, 'frische Dateien bleiben (Upload könnte noch laufen)');
  utimesSync(join(dir, 'm-fs2'), new Date(Date.now() - 2 * 3600_000), new Date(Date.now() - 2 * 3600_000));
  assert.equal(await sfs.sweep(), 1);
  assert.ok(!readdirSync(dir).includes('m-fs2') && readdirSync(dir).includes('m-fs1'));
  // Löschen: bei Abbruch bleibt die Datei, nach COMMIT ist sie weg
  await assert.rejects(db.tx(async () => { await db.prepare("DELETE FROM media WHERE id = 'm-fs1'").run(); await sfs.delete(row('m-fs1', 'filesystem')); throw new Error('Abbruch'); }), /Abbruch/);
  assert.ok(readdirSync(dir).includes('m-fs1'));
  await db.tx(async () => { await db.prepare("DELETE FROM media WHERE id = 'm-fs1'").run(); await sfs.delete(row('m-fs1', 'filesystem')); });
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(!readdirSync(dir).includes('m-fs1'));
  // Keine Pfade aus Schlüsseln
  await assert.rejects(sfs.put('../../etc/passwd', data), /Ungültiger Speicherschlüssel/);
  assert.throws(() => createStorage(db, { mediaStorage: 'ftp', mediaDir: dir }), /Unbekannter Bildspeicher/);
}));
