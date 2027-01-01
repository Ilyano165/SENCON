// SQLite-Datenbank (in Node eingebaut) mit einfachen, nummerierten SQL-Migrationen.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'server', 'migrations-sqlite');

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  migrate(db);
  return db;
}

export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set(db.prepare('SELECT name FROM schema_migrations').all().map((r) => r.name));
  const files = readdirSync(MIGRATIONS).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = readFileSync(join(MIGRATIONS, f), 'utf8');
    // Tabellen-Umbau (SQLite-Empfehlung): Fremdschlüssel während der Migration aus, danach vollständig prüfen.
    const rebuild = sql.includes('-- sencon:rebuild');
    if (rebuild) db.exec('PRAGMA foreign_keys = OFF');
    try {
      transaction(db, () => {
        db.exec(sql);
        if (rebuild) {
          const broken = db.prepare('PRAGMA foreign_key_check').all();
          if (broken.length) throw new Error(`Migration ${f}: ${broken.length} ungültige Verweise`);
        }
        db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(f, new Date().toISOString());
      });
    } finally {
      if (rebuild) db.exec('PRAGMA foreign_keys = ON');
    }
  }
}

/** Führt fn in einer Schreib-Transaktion aus (BEGIN IMMEDIATE sperrt sofort für andere Schreiber). */
const depth = new WeakMap();
/** Transaktion (BEGIN IMMEDIATE). Verschachtelt: innere Aufrufe laufen als SAVEPOINT in der äußeren Transaktion. */
export function transaction(db, fn) {
  const d = depth.get(db) || 0;
  if (d > 0) {
    db.exec(`SAVEPOINT sp${d}`); depth.set(db, d + 1);
    try { const r = fn(); db.exec(`RELEASE sp${d}`); return r; }
    catch (e) { db.exec(`ROLLBACK TO sp${d}`); db.exec(`RELEASE sp${d}`); throw e; }
    finally { depth.set(db, d); }
  }
  db.exec('BEGIN IMMEDIATE'); depth.set(db, 1);
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally { depth.set(db, 0); }
}

/** Schutz der Historie (siehe migrations/002_review.sql). Wird nur beim Zurücksetzen der Entwicklungsdatenbank neu angelegt. */
export const AUDIT_TRIGGERS = `
CREATE TRIGGER activity_events_no_update BEFORE UPDATE ON activity_events
BEGIN SELECT RAISE(ABORT, 'Die Historie kann nicht geändert werden.'); END;
CREATE TRIGGER activity_events_no_delete BEFORE DELETE ON activity_events
BEGIN SELECT RAISE(ABORT, 'Die Historie kann nicht gelöscht werden.'); END;`;

// Gleiche Sperre für den Community-Verlauf (Migration 003); nur das Zurücksetzen in der Entwicklung entfernt sie kurz.
export const COMMUNITY_LOG_TRIGGERS = `
CREATE TRIGGER community_log_no_update BEFORE UPDATE ON community_log BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht geändert werden.'); END;
CREATE TRIGGER community_log_no_delete BEFORE DELETE ON community_log BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht gelöscht werden.'); END;`;

// Bearbeitungsverlauf von Meldungen (Migration 004)
export const REPORT_EVENT_TRIGGERS = `
CREATE TRIGGER report_events_no_update BEFORE UPDATE ON report_events BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht geändert werden.'); END;
CREATE TRIGGER report_events_no_delete BEFORE DELETE ON report_events BEGIN SELECT RAISE(ABORT, 'Der Verlauf kann nicht gelöscht werden.'); END;`;
