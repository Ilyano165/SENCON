// Zentrale Datenbankschicht von CIRUNO: PostgreSQL über node-postgres (pg) mit Connection-Pool.
//
// Alle Module greifen ausschließlich über das hier erzeugte `db`-Objekt zu:
//   await db.prepare('SELECT … WHERE id = ?').get(id)   → erste Zeile oder undefined
//   await db.prepare(sql).all(...params)                 → alle Zeilen
//   await db.prepare(sql).run(...params)                 → { changes }
//   await transaction(db, async () => { … })             → Transaktion bzw. SAVEPOINT, wenn schon eine läuft
// Platzhalter `?` werden in PostgreSQL-Platzhalter ($1, $2, …) übersetzt; Werte gehen immer als Parameter an den Server.
//
// Transaktionen: Jede API-Anfrage läuft in einer eigenen SERIALIZABLE-Transaktion (siehe api.js). Die laufende
// Verbindung steckt in einem AsyncLocalStorage, daher braucht kein Modul eine Verbindung als Parameter.
// Bei Serialisierungskonflikten (SQLSTATE 40001/40P01) wird die ganze Transaktion automatisch wiederholt.
import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), 'migrations');

// ---------- Typumwandlung: JavaScript sieht dieselben Werte wie bisher ----------
// bigint/COUNT/SUM → Zahl (Beträge in Cent und Zähler bleiben weit unter 2^53)
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));
// date → 'JJJJ-MM-TT' (keine Zeitzonenverschiebung)
pg.types.setTypeParser(1082, (v) => v);
// timestamptz → ISO-8601 in UTC mit Millisekunden, genau das Format von Date#toISOString(), das die Anwendung schreibt
pg.types.setTypeParser(1184, (v) => {
  const d = new Date(v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
  if (Number.isNaN(d.getTime())) throw new Error(`Ungültiger Zeitstempel aus der Datenbank: ${v}`);
  return d.toISOString();
});

/** Fehler der Datenbankschicht mit verständlicher Meldung (Konfiguration, Verbindung) */
export class DatabaseConfigError extends Error {}

/** true, wenn e eine verletzte Eindeutigkeitsregel ist (optional: in Tabelle `table` bzw. Index `constraint`) */
export function isUniqueViolation(e, table, constraint) {
  return e?.code === '23505' && (!table || e.table === table) && (!constraint || e.constraint === constraint);
}
const RETRYABLE = new Set(['40001', '40P01']); // serialization_failure, deadlock_detected

/** `?` → `$n`; Fragezeichen in '…'-Literalen, "…"-Bezeichnern und Kommentaren bleiben unverändert. */
export function toPg(sql) {
  let out = ''; let n = 0; let q = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (q) { out += c; if (c === q) q = null; continue; }
    if (c === "'" || c === '"') { q = c; out += c; continue; }
    if (c === '-' && sql[i + 1] === '-') { const e = sql.indexOf('\n', i); const end = e < 0 ? sql.length : e; out += sql.slice(i, end); i = end - 1; continue; }
    out += c === '?' ? `$${++n}` : c;
  }
  return out;
}

/** Verbindungsangabe ohne Passwort, für Meldungen und Protokolle */
export function maskUrl(url) {
  try { const u = new URL(url); if (u.password) u.password = '***'; return u.toString(); } catch { return '(ungültige Angabe)'; }
}

/**
 * Öffnet den Pool. Prüft die Verbindung NICHT selbst – dafür `await db.check()` (macht createApp beim Start).
 * @param {{ url: string, poolMax?: number, ssl?: boolean|object, applicationName?: string, statementTimeoutMs?: number }} opts
 */
export function createDatabase({ url, poolMax = 10, ssl, applicationName = 'ciruno', statementTimeoutMs = 15000, role = null }) {
  if (!url) throw new DatabaseConfigError('Keine Datenbank angegeben. Bitte DATABASE_URL setzen, z. B. postgresql://ciruno@localhost:5432/ciruno_dev (siehe README, Abschnitt „PostgreSQL“).');
  // Als Startparameter der Verbindung (nicht als nachgeschobenes SET ROLE): Gibt es die Rolle nicht oder darf die Anmeldung
  // sie nicht annehmen, kommt KEINE Verbindung zustande. Ein stilles Weiterarbeiten mit Eigentümerrechten ist so ausgeschlossen.
  if (role && !/^[a-z_][a-z0-9_]{0,62}$/.test(role)) throw new DatabaseConfigError(`CIRUNO_DB_APP_ROLE „${role}“ ist kein gültiger Rollenname (nur a–z, 0–9, _).`);
  const roleOpt = role ? ` -c role=${role}` : '';
  const pool = new pg.Pool({
    connectionString: url, max: poolMax, ssl, application_name: applicationName,
    // Anfragen warten bei voller Auslastung bis zu 30 s auf eine freie Verbindung (statt sofort mit 500 abzubrechen)
    idleTimeoutMillis: 30_000, connectionTimeoutMillis: 30_000,
    // UTC als Sitzungszeitzone: Vergleiche mit Datumstexten verhalten sich wie die bisherigen ISO-Textvergleiche
    options: `-c TimeZone=UTC -c statement_timeout=${Number(statementTimeoutMs) || 15000}${roleOpt}`,
  });
  // App-Rolle (CIRUNO_DB_APP_ROLE): jede neue Verbindung arbeitet als diese Rolle, damit RLS greift (siehe Migration 008).
  // Die Rolle gilt für die ganze Sitzung; pg schickt SET ROLE vor jeder anderen Abfrage dieser Verbindung.
  // Verbindungsabbrüche ruhender Verbindungen dürfen den Prozess nicht beenden; der Pool baut neu auf.
  // Gemeldet wird einmal je Verbindung (keepAlive unten, als JSON-Zeile); der Pool-Empfänger verhindert nur den Absturz.
  // Vorher schrieben beide eine Zeile – zwei Meldungen für denselben Abbruch, eine davon nicht maschinenlesbar.
  pool.on('error', () => {});
  // Auch eine gerade ausgeliehene Verbindung kann abreißen (Neustart, Failover, Netz). Ohne eigenen Fehler-Empfänger würde
  // pg das als unbehandelten Fehler werfen und den ganzen Prozess beenden. Die laufende Anfrage bekommt den Fehler über ihre
  // Abfrage (→ 503), die kaputte Verbindung wird beim Zurückgeben verworfen.
  const keepAlive = (c) => c.on('error', (e) => console.error(JSON.stringify({ at: new Date().toISOString(), level: 'error', kind: 'db_connection_lost', code: e.code || null, message: String(e.message).slice(0, 120) })));
  pool.on('connect', keepAlive);
  // Kleiner Neben-Pool für Arbeit, die unabhängig von der laufenden Anfrage-Transaktion festgeschrieben werden muss
  // (Anfragebegrenzung). Eigener Pool, damit Anfragen, die bereits eine Verbindung halten, nie aufeinander warten.
  const side = new pg.Pool({
    connectionString: url, max: 2, ssl, application_name: `${applicationName}-side`,
    idleTimeoutMillis: 30_000, connectionTimeoutMillis: 30_000,
    options: `-c TimeZone=UTC -c statement_timeout=${Number(statementTimeoutMs) || 15000}${roleOpt}`,
  });
  side.on('error', () => {}); // Meldung kommt über keepAlive (s. o.)
  side.on('connect', keepAlive);
  const als = new AsyncLocalStorage();
  const cache = new Map();

  async function query(sql, params = []) {
    let text = cache.get(sql);
    if (text === undefined) { text = toPg(sql); if (cache.size < 5000) cache.set(sql, text); }
    const q = { text, values: params.map((v) => (v === undefined ? null : v)) };
    return send(q);
  }
  function send(q) {
    const store = als.getStore();
    if (!store) return pool.query(q);
    // Eine Transaktion = eine Verbindung: Abfragen nacheinander schicken, auch wenn der Code sie parallel startet (Promise.all)
    const run = store.chain.then(() => store.client.query(q));
    store.chain = run.catch(() => {});
    return run;
  }
  const db = {
    pool, side, url: maskUrl(url),
    prepare(sql) {
      return {
        get: async (...p) => (await query(sql, p)).rows[0],
        all: async (...p) => (await query(sql, p)).rows,
        run: async (...p) => { const r = await query(sql, p); return { changes: r.rowCount ?? 0, rows: r.rows }; },
      };
    },
    query,
    /** Mehrere Anweisungen ohne Parameter (Migrationen, Wartung) */
    exec: (sql) => send(sql),
    inTransaction: () => !!als.getStore(),
    /**
     * Eigene Transaktion mit automatischer Wiederholung bei Serialisierungskonflikten.
     * commitOn(e): bei welchen Fehlern trotzdem COMMIT (z. B. fachliche 4xx-Fehler einer Anfrage, siehe api.js).
     */
    async tx(fn, { isolation = 'SERIALIZABLE', retries = 8, commitOn = () => false, readOnly = false } = {}) {
      if (als.getStore()) return transaction(db, fn);
      for (let attempt = 0; ; attempt++) {
        const client = await pool.connect();
        let dead = null; // Verbindung unbrauchbar → nicht in den Pool zurück
        const backoff = () => new Promise((r) => setTimeout(r, Math.min(250, 4 * 2 ** attempt) + Math.random() * 15));
        try {
          await client.query(`BEGIN ISOLATION LEVEL ${isolation}${readOnly ? ' READ ONLY' : ''}`);
          const store = { client, afterCommit: [], chain: Promise.resolve() };
          let result; let failure; let failed = false;
          try { result = await als.run(store, fn); } catch (e) { failure = e; failed = true; }
          const retry = failed && RETRYABLE.has(failure?.code);
          if (failed && (retry || !commitOn(failure))) {
            try { await client.query('ROLLBACK'); } catch (e) { dead = e; }
            if (retry && attempt < retries) { await backoff(); continue; }
            throw failure;
          }
          try { await client.query('COMMIT'); } catch (e) {
            if (RETRYABLE.has(e?.code) && attempt < retries) { await backoff(); continue; }
            throw e;
          }
          for (const cb of store.afterCommit) { try { cb(); } catch (e) { console.error('Nach dem Speichern:', e.message); } }
          if (failed) throw failure;
          return result;
        } catch (e) {
          if (!e?.code && !(e?.status)) dead ??= e; // Netzwerk-/Protokollfehler: Verbindung verwerfen
          throw e;
        } finally { client.release(dead || undefined); }
      }
    },
    // ---------- Anfrage-Kontext für Row-Level Security (Migration 008) ----------
    // Alle Werte gelten nur in der laufenden Transaktion (set_config(…, true)); außerhalb einer Transaktion wirkungslos.
    /** Angemeldete Person der laufenden Anfrage */
    async setUser(id) { if (als.getStore()) await query("SELECT set_config('ciruno.user_id', ?, true)", [id || '']); },
    /** Veranstaltung freigeben, nachdem der Code die Rolle geprüft hat (Ticketdaten dieser Veranstaltung werden sichtbar) */
    async grantEvent(activityId) {
      if (!als.getStore() || !activityId) return;
      await query("SELECT set_config('ciruno.event_grants', COALESCE(NULLIF(current_setting('ciruno.event_grants', true), ''), '') || ',' || ?, true)", [String(activityId)]);
    },
    /**
     * Gezielte Freigabe (Migration 012), z. B. grant('chat', kanalId) nach der Zugriffsprüfung oder
     * grant('tenant_invite', gemeindeId) nach einem gültigen Einladungstoken. Gilt nur in der laufenden Transaktion.
     */
    async grant(scope, id) {
      if (!als.getStore() || !id) return;
      if (!/^[a-z_]+$/.test(scope)) throw new Error(`Ungültiger Freigabebereich: ${scope}`);
      await query("SELECT set_config('ciruno.grants', COALESCE(NULLIF(current_setting('ciruno.grants', true), ''), '') || ',' || ?, true)", [`${scope}:${String(id).replace(/,/g, '')}`]);
    },
    /**
     * Systemarbeit ohne Personenbezug (Hausmeister, Zähler, Absage-Folgen): sieht alle Ticketzeilen.
     * Bewusst eng: nur um fn herum, danach wieder aus. Aufrufe sind in test/rls.test.js auf eine feste Liste geprüft.
     */
    async asSystem(fn) {
      if (!als.getStore()) return await db.tx(() => db.asSystem(fn));
      const prev = (await query("SELECT COALESCE(current_setting('ciruno.system', true), '') AS v")).rows[0].v;
      await query("SELECT set_config('ciruno.system', 'on', true)");
      try { return await fn(); } finally { await query("SELECT set_config('ciruno.system', ?, true)", [prev === 'on' ? 'on' : '']).catch(() => {}); }
    },
    /** Ob RLS für diese Verbindung wirkt (nicht Superuser, kein BYPASSRLS, nicht Eigentümerin der Tickettabellen) */
    /** Auslastung der Verbindungspools (für die Betriebsübersicht) */
    poolStats() { return { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount, max: poolMax }; },
    async rlsStatus() {
      const r = (await query(`SELECT current_user AS who, r.rolsuper AS super, r.rolbypassrls AS bypass,
        session_user AS login, s.rolsuper AS login_super, s.rolbypassrls AS login_bypass,
        (SELECT pg_get_userbyid(c.relowner) FROM pg_class c WHERE c.oid = to_regclass('public.tickets')) AS owner,
        (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = to_regclass('public.tickets')) AS rls,
        (to_regclass('public.users') IS NOT NULL AND has_column_privilege(current_user, 'public.users', 'contact', 'SELECT')) AS contact_readable
        FROM pg_roles r, pg_roles s WHERE r.rolname = current_user AND s.rolname = session_user`)).rows[0];
      const reasons = [];
      if (!r.rls) reasons.push('RLS ist auf den Tickettabellen nicht eingeschaltet (Migration 008 fehlt)');
      if (r.super) reasons.push(`Rolle ${r.who} ist Superuser`);
      if (r.bypass) reasons.push(`Rolle ${r.who} hat BYPASSRLS`);
      if (r.owner === r.who) reasons.push(`Rolle ${r.who} ist Eigentümerin der Tabellen`);
      if (r.contact_readable && !r.super && r.owner !== r.who) reasons.push(`Rolle ${r.who} darf private Kontodaten (users.contact) direkt lesen – Rechte neu vergeben (grantAppRole)`);
      // Angemeldet als privilegierte Rolle und nur per Rollenwechsel eingeschränkt: ein eingeschleustes SET ROLE hebt die
      // Einschränkung auf. Im Betrieb muss sich die App direkt als App-Rolle anmelden (LOGIN), nicht als Eigentümerin.
      const escape = [];
      if (r.login !== r.who && (r.login_super || r.login_bypass || r.owner === r.login)) escape.push(`Anmeldung als ${r.login} (${r.login_super ? 'Superuser' : r.login_bypass ? 'BYPASSRLS' : 'Eigentümerin'}); SET ROLE ${r.login} würde die Einschränkung aufheben`);
      return { enforced: reasons.length === 0, hardened: reasons.length === 0 && escape.length === 0, role: r.who, login: r.login, reasons: [...reasons, ...escape] };
    },
    /** Rückruf erst nach erfolgreichem COMMIT (sofort, wenn keine Transaktion läuft) */
    afterCommit(cb) { const s = als.getStore(); if (s) s.afterCommit.push(cb); else cb(); },
    /** Startprüfung: Verbindung, Serverversion, angewandte Migrationen */
    async check() {
      let r;
      try { r = await pool.query("SELECT current_setting('server_version_num')::int AS v, current_database() AS name"); }
      catch (e) { throw new DatabaseConfigError(`Keine Verbindung zur Datenbank ${maskUrl(url)}: ${e.message}${e.code ? ` (${e.code})` : ''}. Läuft PostgreSQL, und stimmen Host, Port, Datenbankname und Zugangsdaten?`); }
      if (r.rows[0].v < 140000) throw new DatabaseConfigError(`PostgreSQL ${r.rows[0].v} ist zu alt. Benötigt wird mindestens Version 14.`);
      return { version: r.rows[0].v, database: r.rows[0].name };
    },
    /** Eigene Verbindung für LISTEN (Echtzeit). onNotify(channel, payload). Baut nach Abbrüchen selbst neu auf. */
    listen(channels, onNotify, { onReconnect } = {}) {
      // Phase 17: genau EIN geplanter Wiederverbindungsversuch zur Zeit (vorher planten catch-Zweig und 'end'-Ereignis je einen –
      // die Versuche verdoppelten sich bei jedem Fehlschlag). Wartezeit wächst bis 30 s; Log nur beim ersten Fehlschlag und dann
      // höchstens einmal pro Minute, damit ein längerer Ausfall das Log nicht flutet.
      let client = null; let closed = false; let timer = null; let failures = 0; let lastLog = 0;
      const schedule = () => {
        if (closed || timer) return;
        const delay = Math.min(30000, 1000 * 2 ** Math.min(failures, 5));
        timer = setTimeout(() => { timer = null; connect(); }, delay); timer.unref?.();
      };
      const connect = async () => {
        if (closed) return;
        listener.attempts++;
        const c = new pg.Client({ connectionString: url, ssl, application_name: `${applicationName}-listen`, options: roleOpt.trim() || undefined });
        c.on('notification', (m) => { try { onNotify(m.channel, m.payload); } catch (e) { console.error('Echtzeit:', e.message); } });
        c.on('error', () => {});
        // Nur das Ende der AKTIVEN Verbindung löst einen neuen Versuch aus; gescheiterte Versuche plant der catch-Zweig
        c.on('end', () => { if (client === c) { client = null; schedule(); } });
        try {
          await c.connect();
          for (const ch of channels) await c.query(`LISTEN ${pg.escapeIdentifier(ch)}`);
          if (closed) { await c.end(); return; }
          const reconnect = client === null && listener.connectedOnce;
          client = c; listener.connectedOnce = true;
          if (failures) console.error(JSON.stringify({ at: new Date().toISOString(), level: 'info', kind: 'realtime_reconnected', attempts: failures }));
          failures = 0;
          if (reconnect) onReconnect?.();
        } catch (e) {
          failures++;
          if (failures === 1 || Date.now() - lastLog > 60000) { lastLog = Date.now(); console.error(JSON.stringify({ at: new Date().toISOString(), level: 'error', kind: 'realtime_unavailable', attempts: failures, code: e.code ? String(e.code).slice(0, 20) : null, message: String(e.message || '').slice(0, 120) })); }
          try { await c.end(); } catch { /* egal */ }
          schedule();
        }
      };
      const listener = {
        connectedOnce: false,
        attempts: 0, // Verbindungsversuche insgesamt (Betriebsübersicht, Tests)
        ready: null,
        async close() { closed = true; clearTimeout(timer); if (client) { const c = client; client = null; await c.end().catch(() => {}); } },
        /** Nur für Tests: Verbindung hart trennen, um die Wiederverbindung zu prüfen */
        async _drop() { if (client) await client.end().catch(() => {}); },
      };
      listener.ready = connect();
      return listener;
    },
    close: async () => { await side.end(); await pool.end(); },
  };
  return db;
}

/**
 * Transaktion: außen BEGIN … COMMIT (über db.tx, mit Wiederholung), innen SAVEPOINT.
 * Wirft fn, wird nur bis zum Savepoint zurückgerollt; der Fehler geht an den Aufrufer.
 */
export async function transaction(db, fn) {
  const store = db.inTransaction() ? null : undefined;
  if (store === undefined) return db.tx(fn);
  const sp = `sp_${Math.random().toString(36).slice(2, 10)}`;
  await db.exec(`SAVEPOINT ${sp}`);
  try { const r = await fn(); await db.exec(`RELEASE SAVEPOINT ${sp}`); return r; }
  catch (e) {
    // Nach einem Serialisierungskonflikt ist die äußere Transaktion verloren; sie wird als Ganzes wiederholt.
    if (!RETRYABLE.has(e?.code)) { await db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); await db.exec(`RELEASE SAVEPOINT ${sp}`); }
    throw e;
  }
}

// ---------- Migrationen ----------
const LOCK_KEY = 0x43495255; // „CIRU“: nur ein Prozess migriert gleichzeitig

export function migrationFiles(dir = MIGRATIONS) {
  return readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort()
    .map((f) => { const sql = readFileSync(join(dir, f), 'utf8'); return { name: f, sql, checksum: createHash('sha256').update(sql).digest('hex') }; });
}

/**
 * Reihenfolge-Regeln, damit jede Installation dieselbe Abfolge durchläuft:
 *  - keine zwei Dateien mit derselben Nummer;
 *  - keine in der Datenbank verzeichnete Migration, die als Datei fehlt (Programmstand älter als Datenbank);
 *  - keine ausstehende Migration, deren Name vor der zuletzt angewandten einsortiert ist (nachträglich eingeschoben).
 */
export function checkMigrationOrder(files, done) {
  const nums = new Map();
  for (const f of files) {
    const n = f.name.match(/^(\d+)_/)[1];
    if (nums.has(n)) throw new Error(`Migrationen ${nums.get(n)} und ${f.name} haben dieselbe Nummer ${n}. Jede Nummer darf nur einmal vorkommen.`);
    nums.set(n, f.name);
  }
  const names = new Set(files.map((f) => f.name));
  const unknown = [...done.keys()].filter((n) => !names.has(n));
  if (unknown.length) throw new Error(`Die Datenbank enthält Migrationen, die dieser Programmstand nicht kennt: ${unknown.join(', ')}. Bitte den passenden (neueren) Programmstand verwenden.`);
  const last = [...done.keys()].sort().at(-1);
  const late = files.filter((f) => !done.has(f.name) && last && f.name < last);
  if (late.length) throw new Error(`Migration ${late.map((f) => f.name).join(', ')} ist vor der bereits angewandten ${last} einsortiert. Neue Migrationen brauchen eine höhere Nummer.`);
}

/**
 * Wendet ausstehende Migrationen an (jede in einer eigenen Transaktion, unter Advisory-Lock).
 * Bereits angewandte Dateien dürfen sich nicht mehr ändern: Prüfsummen werden verglichen.
 * @param {{ upTo?: string }} opts  nur bis einschließlich dieser Datei (für das Übernahmewerkzeug)
 */
export async function migrate(db, { upTo, dir } = {}) {
  const client = await db.pool.connect();
  const applied = [];
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    if (!(await client.query("SELECT to_regclass('public.schema_migrations') AS t")).rows[0].t) await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const done = new Map((await client.query('SELECT name, checksum FROM schema_migrations')).rows.map((r) => [r.name, r.checksum]));
    const files = migrationFiles(dir);
    checkMigrationOrder(files, done);
    for (const m of files) {
      if (done.has(m.name)) {
        if (done.get(m.name) !== m.checksum) throw new Error(`Migration ${m.name} wurde nach dem Anwenden verändert (Prüfsumme weicht ab). Änderungen gehören in eine neue Migration.`);
      } else {
        try {
          await client.query('BEGIN');
          await client.query(m.sql);
          await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [m.name, m.checksum]);
          await client.query('COMMIT');
          applied.push(m.name);
        } catch (e) {
          await client.query('ROLLBACK').catch(() => {});
          throw new Error(`Migration ${m.name} fehlgeschlagen: ${e.message}`);
        }
      }
      if (upTo && m.name === upTo) break;
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    client.release();
  }
  return applied;
}

/**
 * Migrationen als Eigentümerin (CIRUNO_MIGRATION_DATABASE_URL, sonst DATABASE_URL ohne Rollenwechsel) und danach
 * Rechte für die App-Rolle. Gemeinsam genutzt vom Serverstart und von scripts/db-migrate.js (Phase 17: vorher nutzte das
 * Skript nur DATABASE_URL und scheiterte bei korrekt eingeschränkter App-Rolle mit „permission denied for schema public“).
 */
export async function migrateWithOwner(config) {
  const owner = createDatabase({ url: config.migrationDatabaseUrl || config.databaseUrl, poolMax: 2, ssl: config.dbSsl, statementTimeoutMs: config.dbStatementTimeoutMs, applicationName: 'ciruno-migrate' });
  try {
    const info = await owner.check();
    const applied = await migrate(owner);
    // Rechte bekommt die App-Rolle: entweder CIRUNO_DB_APP_ROLE (Rollenwechsel) oder – empfohlen für den Betrieb – die
    // Anmelderolle aus DATABASE_URL, wenn Migrationen über eine eigene Eigentümer-Verbindung laufen.
    const loginOf = (u) => { try { return decodeURIComponent(new URL(u).username) || null; } catch { return null; } };
    const grantee = config.dbAppRole || (config.migrationDatabaseUrl && loginOf(config.databaseUrl) !== loginOf(config.migrationDatabaseUrl) ? loginOf(config.databaseUrl) : null);
    if (grantee) await grantAppRole(owner, grantee);
    return { info, applied, grantee };
  } finally { await owner.close().catch(() => {}); }
}

/** Öffnet die Datenbank, prüft die Verbindung und bringt das Schema auf den neuesten Stand. */
export async function openDatabase(config) {
  await migrateWithOwner(config);
  const db = createDatabase({ url: config.databaseUrl, poolMax: config.dbPoolMax, ssl: config.dbSsl, statementTimeoutMs: config.dbStatementTimeoutMs, role: config.dbAppRole });
  try {
    await db.check();
    db.rls = await db.rlsStatus();
    if (!db.rls.hardened) {
      const msg = `Row-Level Security für Ticketdaten ist nicht ${db.rls.enforced ? 'abgesichert' : 'wirksam'}: ${db.rls.reasons.join('; ')}. Für den Betrieb mit der App-Rolle anmelden (DATABASE_URL mit dieser Rolle) bzw. CIRUNO_DB_APP_ROLE setzen (siehe docs/architektur/04_DATENBANK.md).`;
      if (config.production && !config.dbAllowRlsBypass) throw new DatabaseConfigError(msg);
      if (!config.quietRls) console.warn(`Hinweis: ${msg}`);
    }
  } catch (e) { await db.close().catch(() => {}); throw e; }
  return db;
}

/**
 * Rechte der App-Rolle auf den aktuellen Stand bringen (nach jeder Migration; idempotent).
 * Die Rolle selbst legt der Betrieb an (CREATE ROLE … LOGIN NOSUPERUSER NOBYPASSRLS), nicht die Anwendung.
 */
export async function grantAppRole(owner, role) {
  const r = pg.escapeIdentifier(role);
  const exists = (await owner.query('SELECT 1 FROM pg_roles WHERE rolname = ?', [role])).rowCount;
  if (!exists) throw new DatabaseConfigError(`Die App-Rolle ${role} (CIRUNO_DB_APP_ROLE) gibt es in der Datenbank nicht. Bitte anlegen: CREATE ROLE ${r} LOGIN NOSUPERUSER NOBYPASSRLS; danach erneut starten.`);
  await owner.exec(`GRANT USAGE ON SCHEMA public TO ${r};
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${r};
    REVOKE INSERT, UPDATE, DELETE ON schema_migrations FROM ${r};
    GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${r};
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO ${r};`);
  // Private Kontodaten (Phase 15): Die App-Rolle liest nur die öffentlichen Spalten. Kontaktangabe, PLZ, Zustimmungs-
  // und Altersangaben gibt es nur über ciruno_account_private() (Person selbst, Team, Systemarbeit). Schreiben bleibt erlaubt
  // (Registrierung), Zeilenrechte regelt RLS (Migration 016).
  if (await owner.query("SELECT 1 FROM pg_class WHERE oid = to_regclass('public.users')").then((x) => x.rowCount)) {
    await owner.exec(`REVOKE SELECT ON users FROM ${r};
      GRANT SELECT (${PUBLIC_COLUMNS.users.join(', ')}) ON users TO ${r};
      REVOKE SELECT ON user_profiles FROM ${r};
      GRANT SELECT (${PUBLIC_COLUMNS.user_profiles.join(', ')}) ON user_profiles TO ${r};`);
  }
}
/** Spalten, die die App-Rolle direkt lesen darf (alle übrigen sind privat, siehe grantAppRole) */
export const PUBLIC_COLUMNS = {
  users: ['id', 'first_name', 'role', 'provider_id', 'is_seed', 'created_at', 'ins_seq'],
  user_profiles: ['user_id', 'display_name', 'username', 'bio', 'visibility', 'updated_at', 'ins_seq'],
};
/** Private Spalten, die die App-Rolle NICHT direkt lesen darf (für Startprüfung und Tests) */
export const PRIVATE_COLUMNS = { users: ['contact', 'contact_type', 'plz', 'rules_accepted_at'], user_profiles: ['age_band', 'adult_confirmed_at'] };

