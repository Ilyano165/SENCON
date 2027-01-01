#!/usr/bin/env node
// Übernahme einer bestehenden CIRUNO-SQLite-Datenbank nach PostgreSQL.
//
//   npm run db:import-sqlite -- --sqlite data/sencon.db --target postgresql://…/ciruno_neu [--dry-run] [--report DIR]
//
// Ablauf (Einzelheiten: docs/architektur/04_DATENBANK.md):
//  1. Sicherung: Die Originaldatei wird nur lesend geöffnet und per VACUUM INTO kopiert (mit SHA-256).
//     Die Prüfsumme des Originals wird vorher und nachher verglichen. Das Original wird nie verändert.
//  2. Die Kopie wird mit den alten SQLite-Migrationen auf den letzten SQLite-Stand (009) gebracht.
//  3. Ziel muss eine LEERE PostgreSQL-Datenbank sein (sonst Abbruch; --recreate=<name> leert sie ausdrücklich).
//  4. Alles in EINER Transaktion: Schema 001, Daten in Abhängigkeitsreihenfolge, Zähler (Identity) nachziehen,
//     Prüfung (Zeilenzahlen, Zeilen-Prüfsummen, Fremdschlüssel), Folge-Migrationen 002 ff., Prüfung der Bilder.
//     Schlägt irgendetwas fehl, wird zurückgerollt: Die Ziel-Datenbank bleibt leer. Mit --dry-run wird immer zurückgerollt.
//  5. Prüfbericht als JSON und Markdown.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { migrationFiles } from '../server/db.js'; // registriert auch die Typ-Umwandlungen (timestamptz → ISO-Text usw.)
import { migrate as migrateSqlite } from './lib/sqlite-source.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = '001_baseline.sql';
const LOCK_KEY = 0x43495258; // nur eine Übernahme gleichzeitig je Ziel
const SKIP_SQLITE = new Set(['sqlite_sequence', 'schema_migrations']);

// ---------- Hilfen ----------
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const fileSha = (p) => sha256(readFileSync(p));
/** Prüfsumme der SQLite-Datenbank inklusive Write-Ahead-Log (ungeschriebene Änderungen liegen dort) */
const dbSha = (p) => { const h = createHash('sha256').update(readFileSync(p)); if (existsSync(`${p}-wal`)) h.update(readFileSync(`${p}-wal`)); return h.digest('hex'); };
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
const qi = (s) => `"${String(s).replace(/"/g, '""')}"`;

function parseArgs(argv) {
  const a = { sqlite: process.env.SENCON_DB || join(ROOT, 'data/sencon.db'), target: process.env.CIRUNO_IMPORT_TARGET_URL || '', dryRun: false, recreate: null, report: null, backupDir: join(ROOT, 'data/backups') };
  for (let i = 0; i < argv.length; i += 1) {
    const [k, inline] = argv[i].split(/=(.*)/s);
    const val = () => (inline !== undefined ? inline : argv[++i]);
    if (k === '--sqlite') a.sqlite = val();
    else if (k === '--target') a.target = val();
    else if (k === '--dry-run') a.dryRun = true;
    else if (k === '--recreate') a.recreate = val();
    else if (k === '--report') a.report = val();
    else if (k === '--backup-dir') a.backupDir = val();
    else if (k === '--help' || k === '-h') a.help = true;
    else throw new Error(`Unbekannte Option ${k}`);
  }
  return a;
}

const ISO_ZONED = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})$/;
const ISO_LOCAL = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Wandelt einen SQLite-Wert in den Wert für die PostgreSQL-Spalte um.
 * Gibt { value } zurück, bei bewusster Umdeutung zusätzlich { note }, bei Unmöglichkeit { error }.
 */
export function convertValue(v, type) {
  if (v === null || v === undefined) return { value: null };
  switch (type) {
    case 'timestamp with time zone': {
      const s = String(v);
      if (ISO_ZONED.test(s) && !Number.isNaN(Date.parse(s))) return { value: new Date(Date.parse(s)).toISOString() };
      let m = DATE_ONLY.exec(s);
      // Die SQLite-Version verglich Zeitpunkte als UTC-Text; 00:00 UTC erhält den Datumsteil und das bisherige Verhalten
      if (m) return { value: `${s}T00:00:00.000Z`, note: 'Datum ohne Uhrzeit als 00:00 UTC übernommen (Datum bleibt gleich)' };
      m = ISO_LOCAL.exec(s);
      if (m) return { value: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0))).toISOString(), note: 'Zeit ohne Zeitzone als UTC übernommen (wie bisher verglichen)' };
      return { error: `kein gültiger Zeitpunkt: ${JSON.stringify(s).slice(0, 60)}` };
    }
    case 'date': {
      const s = String(v);
      if (DATE_ONLY.test(s) && !Number.isNaN(Date.parse(s))) return { value: s };
      if (ISO_ZONED.test(s) || ISO_LOCAL.test(s)) return { value: s.slice(0, 10), note: 'Zeitpunkt in einer Datumsspalte auf das Datum gekürzt' };
      return { error: `kein gültiges Datum: ${JSON.stringify(s).slice(0, 60)}` };
    }
    case 'bigint': case 'integer': case 'smallint': {
      if (typeof v === 'bigint') return { value: Number(v) };
      if (typeof v === 'number' && Number.isInteger(v)) return { value: v };
      if (typeof v === 'string' && /^-?\d{1,15}$/.test(v.trim())) return { value: Number(v), note: 'Zahl als Text gespeichert, als Ganzzahl übernommen' };
      return { error: `keine Ganzzahl: ${JSON.stringify(String(v)).slice(0, 40)}` };
    }
    case 'numeric': case 'double precision': case 'real': {
      const n = typeof v === 'bigint' ? Number(v) : Number(v);
      return Number.isFinite(n) ? { value: n } : { error: `keine Zahl: ${String(v).slice(0, 40)}` };
    }
    case 'boolean': return { value: !!v };
    case 'bytea': {
      if (v instanceof Uint8Array) return { value: Buffer.from(v) };
      return { error: 'Binärdaten erwartet' };
    }
    case 'jsonb': case 'json': {
      try { JSON.parse(String(v)); return { value: String(v) }; } catch { return { error: 'kein gültiges JSON' }; }
    }
    default: {
      if (v instanceof Uint8Array) return { error: 'Binärdaten in einer Textspalte' };
      if (typeof v === 'string') return { value: v };
      return { value: String(v), note: 'Zahl in einer Textspalte als Text übernommen' };
    }
  }
}

/** Vergleichsform eines Werts (gleich für Quelle und Ziel) */
function canon(v, type) {
  if (v === null || v === undefined) return null;
  if (type === 'timestamp with time zone') return Date.parse(v);
  if (type === 'bytea') return sha256(Buffer.from(v));
  if (['bigint', 'integer', 'smallint', 'numeric', 'double precision', 'real'].includes(type)) return Number(v);
  if (type === 'boolean') return !!v;
  return String(v);
}

// ---------- Hauptablauf ----------
export async function importSqlite(opts) {
  const started = new Date();
  const report = {
    tool: 'scripts/migrate-sqlite-to-pg.js', startedAt: started.toISOString(), finishedAt: null, result: 'failed', dryRun: !!opts.dryRun,
    source: { path: resolve(opts.sqlite) }, backup: null, target: { url: maskUrl(opts.target) },
    migrations: { sqlite: [], postgres: [] }, tables: [], conversions: [], conversionErrors: [], missingRows: [], differingRows: [], extraRows: [],
    foreignKeys: [], constraintErrors: [], media: null, problems: [],
  };
  const fail = (msg) => { report.problems.push(msg); };
  if (!opts.target) throw new Error('Kein Ziel angegeben (--target postgresql://… oder CIRUNO_IMPORT_TARGET_URL).');
  if (!existsSync(opts.sqlite)) throw new Error(`SQLite-Datei nicht gefunden: ${opts.sqlite}`);

  // 1. Sicherung (Original nur lesend)
  mkdirSync(opts.backupDir, { recursive: true, mode: 0o700 });
  const shaBefore = dbSha(opts.sqlite);
  report.source.sha256 = shaBefore; report.source.bytes = statSync(opts.sqlite).size;
  const backupPath = join(opts.backupDir, `${basename(opts.sqlite, '.db')}-${stamp()}-${randomBytes(3).toString('hex')}.db`);
  {
    const orig = new DatabaseSync(opts.sqlite, { readOnly: true });
    try { orig.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`); } finally { orig.close(); }
  }
  const backupSha = fileSha(backupPath);
  writeFileSync(`${backupPath}.sha256`, `${backupSha}  ${basename(backupPath)}\n`);
  report.backup = { path: backupPath, sha256: backupSha, bytes: statSync(backupPath).size };

  // 2. Arbeitskopie (zweite Kopie, damit die Sicherung selbst unverändert bleibt) auf SQLite-Stand 009 bringen
  const workPath = `${backupPath}.arbeitskopie`;
  { const b = new DatabaseSync(backupPath, { readOnly: true }); try { b.exec(`VACUUM INTO '${workPath.replace(/'/g, "''")}'`); } finally { b.close(); } }
  const src = new DatabaseSync(workPath);
  src.exec('PRAGMA foreign_keys = ON');
  const appliedBefore = new Set(src.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'").get() ? src.prepare('SELECT name FROM schema_migrations').all().map((r) => r.name) : []);
  migrateSqlite(src);
  report.migrations.sqlite = src.prepare('SELECT name FROM schema_migrations ORDER BY name').all().map((r) => r.name).map((n) => (appliedBefore.has(n) ? n : `${n} (bei der Übernahme nachgeholt)`));
  const integrity = src.prepare('PRAGMA integrity_check').all().map((r) => Object.values(r)[0]);
  if (integrity.join() !== 'ok') fail(`SQLite-Quelle beschädigt: ${integrity.slice(0, 5).join('; ')}`);
  const fkBroken = src.prepare('PRAGMA foreign_key_check').all();
  if (fkBroken.length) fail(`SQLite-Quelle enthält ${fkBroken.length} ungültige Verweise (PRAGMA foreign_key_check), z. B. ${JSON.stringify(fkBroken[0])}`);

  const client = new pg.Client({ connectionString: opts.target, application_name: 'ciruno-import' });
  await client.connect();
  try {
    await client.query("SET TimeZone = 'UTC'");
    await client.query('SET statement_timeout = 0');
    const dbName = (await client.query('SELECT current_database() AS n')).rows[0].n;
    report.target.database = dbName;
    const got = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_KEY]);
    if (!got.rows[0].ok) throw new Error('Auf dieser Datenbank läuft bereits eine Übernahme.');

    // 3. Ziel muss leer sein
    const existing = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname = current_schema()")).rows.map((r) => r.tablename);
    if (existing.length) {
      if (opts.recreate !== dbName) throw new Error(`Die Ziel-Datenbank "${dbName}" ist nicht leer (${existing.length} Tabellen). Abbruch, nichts verändert. Zum ausdrücklichen Leeren: --recreate=${dbName}`);
      await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
      report.target.recreated = true;
    }
    if (problemsBlock(report)) throw new Error(report.problems.join(' | '));

    // 4. Eine Transaktion für alles
    await client.query('BEGIN');
    await client.query(`CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const files = migrationFiles();
    const baseIdx = files.findIndex((f) => f.name === BASELINE);
    if (baseIdx !== 0) throw new Error(`Erste PostgreSQL-Migration muss ${BASELINE} sein.`);
    const applyMig = async (m) => { await client.query(m.sql); await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [m.name, m.checksum]); report.migrations.postgres.push(m.name); };
    await applyMig(files[0]);
    await client.query('SET CONSTRAINTS ALL DEFERRED');
    await client.query("SELECT set_config('ciruno.bulk_load', 'on', true)"); // Trigger, die Zeilen nachbilden (z. B. Profil zu Konto), ruhen
    await client.query('DELETE FROM org_kinds'); // Stammdaten kommen aus der Quelle

    // Spalten und Fremdschlüssel des Zielschemas
    const cols = new Map();
    for (const r of (await client.query(`SELECT table_name, column_name, data_type, is_identity, ordinal_position FROM information_schema.columns WHERE table_schema = current_schema()
      AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE') ORDER BY table_name, ordinal_position`)).rows) {
      if (!cols.has(r.table_name)) cols.set(r.table_name, []);
      cols.get(r.table_name).push({ name: r.column_name, type: r.data_type, identity: r.is_identity === 'YES' });
    }
    const fks = (await client.query(`SELECT c.conname, c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent,
        (SELECT array_agg(a.attname::text ORDER BY k.n) FROM unnest(c.conkey) WITH ORDINALITY k(att, n) JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.att) AS child_cols,
        (SELECT array_agg(a.attname::text ORDER BY k.n) FROM unnest(c.confkey) WITH ORDINALITY k(att, n) JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.att) AS parent_cols
      FROM pg_constraint c WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace ORDER BY 1`)).rows;
    const pks = new Map((await client.query(`SELECT c.conrelid::regclass::text AS t, (SELECT array_agg(a.attname::text ORDER BY k.n) FROM unnest(c.conkey) WITH ORDINALITY k(att, n) JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.att) AS cols
      FROM pg_constraint c WHERE c.contype = 'p' AND c.connamespace = current_schema()::regnamespace`)).rows.map((r) => [r.t, r.cols]));

    // Abhängigkeitsreihenfolge (Eltern vor Kindern; Selbstbezüge werden über die Zeilenreihenfolge gelöst)
    const srcTables = src.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().filter((t) => !SKIP_SQLITE.has(t.name));
    const srcNames = new Set(srcTables.map((t) => t.name));
    for (const t of srcNames) if (!cols.has(t)) fail(`Tabelle ${t} gibt es in SQLite, aber nicht im PostgreSQL-Schema – ihre Daten würden verloren gehen.`);
    for (const t of cols.keys()) if (t !== 'schema_migrations' && !srcNames.has(t)) report.tables.push({ table: t, source: 0, target: 0, note: 'nur in PostgreSQL (leer angelegt)' });
    if (problemsBlock(report)) throw new Error(report.problems.join(' | '));
    const order = topoOrder([...srcNames], fks);

    // 4a. Daten kopieren
    const tableInfo = new Map();
    for (const t of order) {
      const target = cols.get(t);
      const srcCols = src.prepare(`PRAGMA table_info(${qi(t)})`).all().map((c) => c.name);
      const missingInPg = srcCols.filter((c) => !target.some((x) => x.name === c));
      if (missingInPg.length) {
        const nonNull = missingInPg.filter((c) => src.prepare(`SELECT 1 FROM ${qi(t)} WHERE ${qi(c)} IS NOT NULL LIMIT 1`).get());
        if (nonNull.length) fail(`${t}: Spalten ${nonNull.join(', ')} fehlen im Zielschema und enthalten Daten.`);
      }
      const use = target.filter((c) => srcCols.includes(c.name));
      const hasRowid = !/WITHOUT ROWID/i.test(srcTables.find((x) => x.name === t).sql || '');
      const orderBy = t === 'chat_messages' ? 'ORDER BY seq' : t === 'post_comments' ? 'ORDER BY (parent_id IS NOT NULL), rowid' : hasRowid ? 'ORDER BY rowid' : '';
      const rows = src.prepare(`SELECT ${use.map((c) => qi(c.name)).join(', ')} FROM ${qi(t)} ${orderBy}`).all();
      const pk = pks.get(t) || [];
      const expected = new Map(); const converted = [];
      for (const r of rows) {
        const out = []; const canonRow = {};
        for (const c of use) {
          const res = convertValue(r[c.name], c.type);
          if (res.error) report.conversionErrors.push({ table: t, column: c.name, key: pk.map((k) => r[k]).join('|'), error: res.error });
          if (res.note) noteConversion(report, t, c.name, res.note, r[c.name], res.value);
          out.push(res.error ? null : res.value);
          canonRow[c.name] = canon(res.error ? null : res.value, c.type);
        }
        converted.push(out);
        const key = pk.length ? JSON.stringify(pk.map((k) => canonRow[k])) : sha256(JSON.stringify(canonRow));
        expected.set(key, (expected.get(key) ? `${expected.get(key)}\n` : '') + JSON.stringify(canonRow));
      }
      const overriding = use.some((c) => c.identity) ? 'OVERRIDING SYSTEM VALUE' : '';
      const per = Math.max(1, Math.floor(30000 / Math.max(1, use.length)));
      for (let i = 0; i < converted.length; i += per) {
        const chunk = converted.slice(i, i + per); const params = [];
        const values = chunk.map((row) => `(${row.map((v) => { params.push(v); return `$${params.length}`; }).join(',')})`).join(',');
        await client.query(`INSERT INTO ${qi(t)} (${use.map((c) => qi(c.name)).join(', ')}) ${overriding} VALUES ${values}`, params);
      }
      tableInfo.set(t, { use, pk, expected, source: rows.length });
    }

    // 4b. Fortlaufende Nummern nachziehen
    for (const [t, list] of cols) for (const c of list.filter((x) => x.identity)) {
      await client.query(`SELECT setval(pg_get_serial_sequence($1, $2), COALESCE((SELECT max(${qi(c.name)}) FROM ${qi(t)}), 0) + 1, false)`, [t, c.name]);
    }

    // 4c. Prüfung: Zeilenzahl und Inhalt je Zeile
    for (const t of order) {
      const { use, pk, expected, source } = tableInfo.get(t);
      const got = (await client.query(`SELECT ${use.map((c) => qi(c.name)).join(', ')} FROM ${qi(t)}`)).rows;
      const seen = new Map();
      for (const r of got) {
        const canonRow = Object.fromEntries(use.map((c) => [c.name, canon(r[c.name], c.type)]));
        const key = pk.length ? JSON.stringify(pk.map((k) => canonRow[k])) : sha256(JSON.stringify(canonRow));
        seen.set(key, (seen.get(key) ? `${seen.get(key)}\n` : '') + JSON.stringify(canonRow));
      }
      let missing = 0; let differing = 0; let extra = 0;
      for (const [k, v] of expected) {
        if (!seen.has(k)) { missing += 1; if (report.missingRows.length < 200) report.missingRows.push({ table: t, key: k }); }
        else if (seen.get(k) !== v) { differing += 1; if (report.differingRows.length < 200) report.differingRows.push({ table: t, key: k, source: v.slice(0, 400), target: seen.get(k).slice(0, 400) }); }
      }
      for (const k of seen.keys()) if (!expected.has(k)) { extra += 1; if (report.extraRows.length < 200) report.extraRows.push({ table: t, key: k }); }
      report.tables.push({ table: t, source, target: got.length, missing, differing, extra, rowHash: sha256([...expected.values()].sort().join('\n')) });
    }

    // 4d. Fremdschlüssel einzeln zählen (für den Bericht), dann alle Einschränkungen sofort prüfen lassen
    for (const fk of fks) {
      const cond = fk.child_cols.map((c) => `ch.${qi(c)} IS NOT NULL`).join(' AND ');
      const join = fk.child_cols.map((c, i) => `p.${qi(fk.parent_cols[i])} = ch.${qi(c)}`).join(' AND ');
      const n = (await client.query(`SELECT count(*)::int AS n FROM ${fk.child} ch WHERE ${cond} AND NOT EXISTS (SELECT 1 FROM ${fk.parent} p WHERE ${join})`)).rows[0].n;
      report.foreignKeys.push({ constraint: fk.conname, child: fk.child, columns: fk.child_cols, parent: fk.parent, invalid: n });
    }
    try { await client.query('SAVEPOINT immediate_check'); await client.query('SET CONSTRAINTS ALL IMMEDIATE'); await client.query('RELEASE SAVEPOINT immediate_check'); }
    catch (e) { report.constraintErrors.push({ constraint: e.constraint || null, table: e.table || null, message: e.message, detail: e.detail || null }); await client.query('ROLLBACK TO SAVEPOINT immediate_check'); }

    // 4e. Folge-Migrationen (002 ff.) in derselben Transaktion
    for (const m of files.slice(1)) {
      try { await applyMig(m); } catch (e) { throw new Error(`Folge-Migration ${m.name} fehlgeschlagen: ${e.message}`); }
    }
    // Bilder: Bytes am neuen Speicherort gegen die gespeicherte Prüfsumme
    const media = (await client.query("SELECT m.id, m.sha256, m.storage, b.data FROM media m LEFT JOIN media_blobs b ON b.media_id = m.id")).rows;
    const bad = media.filter((m) => m.storage !== 'database' || !m.data || sha256(m.data) !== m.sha256).map((m) => m.id);
    report.media = { images: media.length, verified: media.length - bad.length, broken: bad };
    // Nach allen Migrationen: Zeilenzahlen unverändert
    for (const row of report.tables) {
      if (!tableInfo.has(row.table)) continue;
      row.afterAllMigrations = (await client.query(`SELECT count(*)::int AS n FROM ${qi(row.table)}`)).rows[0].n;
      if (row.afterAllMigrations !== row.target) fail(`${row.table}: Zeilenzahl hat sich durch die Folge-Migrationen verändert (${row.target} → ${row.afterAllMigrations}).`);
    }

    // Gesamturteil
    const errors = [
      ...report.conversionErrors.map((e) => `Umwandlung ${e.table}.${e.column} (${e.key}): ${e.error}`),
      ...report.tables.filter((t) => t.missing || t.differing || t.extra || (t.source !== t.target)).map((t) => `${t.table}: Quelle ${t.source}, Ziel ${t.target}, fehlend ${t.missing}, abweichend ${t.differing}, zusätzlich ${t.extra}`),
      ...report.foreignKeys.filter((f) => f.invalid).map((f) => `${f.constraint}: ${f.invalid} ungültige Verweise`),
      ...report.constraintErrors.map((c) => `Einschränkung verletzt: ${c.message}`),
      ...(report.media.broken.length ? [`${report.media.broken.length} Bilder fehlerhaft`] : []),
    ];
    report.problems.push(...errors);
    if (report.problems.length) throw new Error(`Prüfung nicht bestanden (${report.problems.length} Befunde)`);
    if (opts.dryRun) { await client.query('ROLLBACK'); report.result = 'dry-run-ok'; }
    else { await client.query('COMMIT'); report.result = 'ok'; }
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    report.result = 'failed'; report.error = e.message;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    await client.end().catch(() => {});
    src.close();
    try { (await import('node:fs')).rmSync(workPath, { force: true }); (await import('node:fs')).rmSync(`${workPath}-wal`, { force: true }); (await import('node:fs')).rmSync(`${workPath}-shm`, { force: true }); } catch { /* egal */ }
    report.source.sha256After = existsSync(opts.sqlite) ? dbSha(opts.sqlite) : null;
    report.source.unchanged = report.source.sha256After === shaBefore;
    if (!report.source.unchanged) { report.result = 'failed'; report.problems.push('Die SQLite-Originaldatei hat sich während der Übernahme verändert (anderer Prozess schreibt?). Ergebnis nicht verwenden.'); }
    report.backup.sha256Verified = existsSync(report.backup.path) && fileSha(report.backup.path) === report.backup.sha256;
    report.finishedAt = new Date().toISOString();
  }
  const dir = opts.report || join(ROOT, 'data/migration-reports', stamp());
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'bericht.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(dir, 'bericht.md'), markdown(report));
  report.reportDir = dir;
  return report;
}

function problemsBlock(report) { return report.problems.length > 0; }
function noteConversion(report, table, column, note, from, to) {
  let e = report.conversions.find((c) => c.table === table && c.column === column && c.note === note);
  if (!e) { e = { table, column, note, count: 0, examples: [] }; report.conversions.push(e); }
  e.count += 1; if (e.examples.length < 3) e.examples.push({ from: String(from), to: String(to) });
}
function maskUrl(u) { try { const x = new URL(u); if (x.password) x.password = '***'; return x.toString(); } catch { return '(ungültige Adresse)'; } }

/** Eltern vor Kindern; bei Zyklen (über aufgeschobene Fremdschlüssel erlaubt) bleibt die Restreihenfolge alphabetisch */
function topoOrder(tables, fks) {
  const set = new Set(tables); const deps = new Map(tables.map((t) => [t, new Set()]));
  for (const f of fks) if (set.has(f.child) && set.has(f.parent) && f.child !== f.parent) deps.get(f.child).add(f.parent);
  const out = []; const done = new Set();
  let progress = true;
  while (out.length < tables.length && progress) {
    progress = false;
    for (const t of [...tables].sort()) if (!done.has(t) && [...deps.get(t)].every((d) => done.has(d))) { out.push(t); done.add(t); progress = true; }
  }
  for (const t of [...tables].sort()) if (!done.has(t)) out.push(t);
  return out;
}

function markdown(r) {
  const ok = r.result === 'ok' || r.result === 'dry-run-ok';
  const lines = [
    `# Prüfbericht SQLite → PostgreSQL`, '',
    `**Ergebnis:** ${ok ? (r.dryRun ? 'Probelauf bestanden (nichts gespeichert)' : 'Übernahme bestanden und gespeichert') : 'NICHT bestanden – Ziel-Datenbank unverändert (zurückgerollt)'}`, '',
    `- Start: ${r.startedAt} · Ende: ${r.finishedAt}`,
    `- Quelle: \`${r.source.path}\` (SHA-256 ${r.source.sha256}) – Original unverändert: **${r.source.unchanged ? 'ja' : 'NEIN'}**`,
    `- Sicherung: \`${r.backup?.path}\` (SHA-256 ${r.backup?.sha256}, geprüft: ${r.backup?.sha256Verified ? 'ja' : 'nein'})`,
    `- Ziel: ${r.target.url} (Datenbank ${r.target.database || '?'})${r.target.recreated ? ' – vorher ausdrücklich geleert' : ''}`,
    `- SQLite-Migrationen der Quelle: ${r.migrations.sqlite.join(', ') || '–'}`,
    `- PostgreSQL-Migrationen: ${r.migrations.postgres.join(', ') || '–'}`, '',
  ];
  if (r.error) lines.push(`**Abbruchgrund:** ${r.error}`, '');
  if (r.problems.length) lines.push('## Befunde', '', ...r.problems.slice(0, 100).map((p) => `- ${p}`), '');
  lines.push('## Tabellen', '', '| Tabelle | Quelle | Ziel | fehlend | abweichend | zusätzlich |', '|---|---:|---:|---:|---:|---:|',
    ...r.tables.map((t) => `| ${t.table} | ${t.source} | ${t.target} | ${t.missing ?? '–'} | ${t.differing ?? '–'} | ${t.extra ?? '–'} |`), '');
  lines.push(`Summe: ${r.tables.reduce((n, t) => n + t.source, 0)} Zeilen in der Quelle, ${r.tables.reduce((n, t) => n + t.target, 0)} im Ziel.`, '');
  lines.push('## Umwandlungen', '', r.conversions.length ? '| Tabelle.Spalte | Art | Anzahl | Beispiel |\n|---|---|---:|---|' : 'Keine Umdeutungen nötig.',
    ...r.conversions.map((c) => `| ${c.table}.${c.column} | ${c.note} | ${c.count} | ${c.examples[0].from} → ${c.examples[0].to} |`), '');
  lines.push('## Umwandlungsfehler', '', r.conversionErrors.length ? r.conversionErrors.slice(0, 50).map((e) => `- ${e.table}.${e.column} (${e.key}): ${e.error}`).join('\n') : 'Keine.', '');
  const badFk = r.foreignKeys.filter((f) => f.invalid);
  lines.push('## Fremdschlüssel', '', `${r.foreignKeys.length} geprüft, ${badFk.length} mit ungültigen Verweisen.`, ...badFk.map((f) => `- ${f.constraint}: ${f.invalid}`), '');
  lines.push('## Einschränkungen (CHECK, UNIQUE, Trigger)', '', r.constraintErrors.length ? r.constraintErrors.map((c) => `- ${c.message}`).join('\n') : 'Alle sofort geprüft, keine Verletzung.', '');
  if (r.media) lines.push('## Bilder', '', `${r.media.images} Bilder, ${r.media.verified} mit passender Prüfsumme am neuen Speicherort.${r.media.broken.length ? ` Fehlerhaft: ${r.media.broken.join(', ')}` : ''}`, '');
  if (r.missingRows.length || r.differingRows.length || r.extraRows.length) lines.push('## Abweichende Zeilen (Auszug)', '', '```json', JSON.stringify({ missing: r.missingRows.slice(0, 20), differing: r.differingRows.slice(0, 20), extra: r.extraRows.slice(0, 20) }, null, 2), '```', '');
  return `${lines.join('\n')}\n`;
}

// ---------- Kommandozeile ----------
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  if (args.help) {
    console.log('Aufruf: npm run db:import-sqlite -- --sqlite <datei.db> --target <postgresql-url> [--dry-run] [--report <ordner>] [--backup-dir <ordner>] [--recreate=<datenbankname>]');
    process.exit(0);
  }
  try {
    const r = await importSqlite(args);
    const ok = r.result === 'ok' || r.result === 'dry-run-ok';
    console.log(`${ok ? 'Bestanden' : 'NICHT bestanden'}: ${r.tables.reduce((n, t) => n + t.source, 0)} Zeilen aus ${r.tables.length} Tabellen${r.dryRun ? ' (Probelauf, nichts gespeichert)' : ''}.`);
    if (r.error) console.log(`Grund: ${r.error}`);
    for (const p of r.problems.slice(0, 10)) console.log(`  - ${p}`);
    console.log(`Sicherung: ${r.backup.path}\nBericht:   ${join(r.reportDir, 'bericht.md')}`);
    process.exit(ok ? 0 : 1);
  } catch (e) { console.error(`Abbruch: ${e.message}`); process.exit(1); }
}
