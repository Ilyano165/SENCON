// Erzeugt die Tabelle der Datenbankrechte (docs/architektur/08_DATENBANKRECHTE.md, Abschnitt „Je Tabelle“) aus der
// laufenden Datenbank: RLS an/erzwungen, Richtlinien je Befehl, Spaltenrechte der App-Rolle.
// Aufruf: node --env-file=.env scripts/db-rights-report.js [App-Rolle]   (liest DATABASE_URL, nur lesend)
import pg from 'pg';
const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL fehlt'); process.exit(1); }
const role = process.argv[2] || process.env.CIRUNO_DB_APP_ROLE || null;
const c = new pg.Client({ connectionString: url });
await c.connect();
const tables = (await c.query(`SELECT c.relname AS t, c.relrowsecurity AS rls, c.relforcerowsecurity AS force
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1`)).rows;
const pols = (await c.query(`SELECT tablename AS t, policyname AS name, cmd FROM pg_policies WHERE schemaname = 'public' ORDER BY 1, 2`)).rows;
const cmdLabel = { SELECT: 'lesen', INSERT: 'anlegen', UPDATE: 'ändern', DELETE: 'löschen', ALL: 'alles' };
let colInfo = {};
if (role) {
  for (const t of ['users', 'user_profiles']) {
    const cols = (await c.query(`SELECT column_name, has_column_privilege($1, 'public.' || $2, column_name, 'SELECT') AS ok
      FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $2 ORDER BY ordinal_position`, [role, t])).rows;
    colInfo[t] = cols.filter((x) => !x.ok).map((x) => x.column_name);
  }
}
console.log('| Tabelle | RLS | erzwungen | Richtlinien |');
console.log('|---|---|---|---|');
for (const r of tables) {
  const p = pols.filter((x) => x.t === r.t).map((x) => `${x.name} (${cmdLabel[x.cmd] || x.cmd})`).join(', ') || '–';
  const extra = colInfo[r.t]?.length ? `; Spalten gesperrt: ${colInfo[r.t].join(', ')}` : '';
  console.log(`| ${r.t} | ${r.rls ? 'ja' : '**nein**'} | ${r.force ? 'ja' : 'nein'} | ${p}${extra} |`);
}
console.error(`${tables.length} Tabellen, ${tables.filter((x) => x.rls).length} mit RLS, ${pols.length} Richtlinien`);
await c.end();
