// Test-Datenbanken: jeder Test-Server bekommt eine eigene, frische PostgreSQL-Datenbank.
// Schnell durch eine Vorlage (CREATE DATABASE … TEMPLATE): Migrationen laufen nur einmal je Migrationsstand.
// Benötigt CIRUNO_TEST_DATABASE_URL: Verbindung mit dem Recht CREATEDB, z. B. postgresql://ciruno_test@localhost/postgres
import pg from 'pg';
import { createHash, randomBytes } from 'node:crypto';
import { createDatabase, migrate, migrationFiles } from '../server/db.js';

const ADMIN = process.env.CIRUNO_TEST_DATABASE_URL;
export const testDbConfigured = !!ADMIN;
function requireAdmin() {
  if (!ADMIN) throw new Error('CIRUNO_TEST_DATABASE_URL fehlt. Tests brauchen einen PostgreSQL-Server, auf dem sie Wegwerf-Datenbanken anlegen dürfen (siehe README, „Tests“).');
  return ADMIN;
}
export function urlFor(name) { const u = new URL(requireAdmin()); u.pathname = `/${name}`; return u.toString(); }

async function withAdmin(fn) {
  const c = new pg.Client({ connectionString: requireAdmin() });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}

/** Vorlage mit allen Migrationen (einmal je Migrationsstand, unter Advisory-Lock, damit parallele Testprozesse nicht kollidieren) */
async function template() {
  const tag = createHash('sha256').update(migrationFiles().map((m) => m.checksum).join()).digest('hex').slice(0, 12);
  const name = `ciruno_tpl_${tag}`;
  await withAdmin(async (c) => {
    await c.query('SELECT pg_advisory_lock(4711001)');
    try {
      const exists = (await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])).rowCount;
      if (exists) return;
      await c.query(`CREATE DATABASE ${name}`);
      const db = createDatabase({ url: urlFor(name), poolMax: 2 });
      try { await migrate(db); } finally { await db.close(); }
      // Alte Vorlagen früherer Migrationsstände entfernen
      for (const r of (await c.query("SELECT datname FROM pg_database WHERE datname LIKE 'ciruno_tpl_%' AND datname <> $1", [name])).rows) {
        await c.query(`DROP DATABASE IF EXISTS ${r.datname} WITH (FORCE)`).catch(() => {});
      }
    } finally { await c.query('SELECT pg_advisory_unlock(4711001)'); }
  });
  return name;
}

/** Legt eine frische Test-Datenbank an. Rückgabe: { url, name, drop() } */
export async function createTestDatabase(prefix = 't') {
  const tpl = await template();
  const name = `ciruno_${prefix}_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  await withAdmin(async (c) => {
    await c.query('SELECT pg_advisory_lock(4711001)');
    try { await c.query(`CREATE DATABASE ${name} TEMPLATE ${tpl}`); } finally { await c.query('SELECT pg_advisory_unlock(4711001)'); }
  });
  return { url: urlFor(name), name, drop: () => withAdmin((c) => c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)) };
}

/** Leere Datenbank ohne Schema (Ziel für die Übernahme aus SQLite). Rückgabe: { url, name, drop() } */
export async function createEmptyDatabase(prefix = 'e') {
  const name = `ciruno_${prefix}_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  await withAdmin((c) => c.query(`CREATE DATABASE ${name}`));
  return { url: urlFor(name), name, drop: () => withAdmin((c) => c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)) };
}

/**
 * App-Rolle für Tests (ohne Superuser, ohne BYPASSRLS, nicht Eigentümerin): damit Row-Level Security in allen API-Tests wirkt.
 * Wird einmal angelegt, wenn die Test-Verbindung Rollen anlegen darf. Sonst null (RLS-Tests melden das ausdrücklich).
 */
export const TEST_APP_ROLE = 'ciruno_app_test';
let roleReady;
export async function testAppRole() {
  if (process.env.CIRUNO_TEST_NO_APP_ROLE === '1') return null;
  roleReady ??= withAdmin(async (c) => {
    try {
      await c.query('SELECT pg_advisory_lock(4711002)');
      if (!(await c.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [TEST_APP_ROLE])).rowCount) await c.query(`CREATE ROLE ${TEST_APP_ROLE} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
      return TEST_APP_ROLE;
    } catch (e) { console.warn(`Hinweis: Test-App-Rolle nicht verfügbar (${e.message}); Row-Level Security wird in den API-Tests nicht wirksam geprüft.`); return null; }
    finally { await c.query('SELECT pg_advisory_unlock(4711002)').catch(() => {}); }
  });
  return roleReady;
}
