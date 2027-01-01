// Leert die lokale Entwicklungsdatenbank (DATABASE_URL) und legt die erfundenen Beispieldaten neu an.
// Nur für Entwicklung und Nutzertests; im Produktivbetrieb verweigert.
import { loadConfig } from '../server/config.js';
import { openDatabase } from '../server/db.js';
import { seedDatabase } from '../server/seed.js';
import { ensureOrgSlugs } from '../server/modules/organizations.js';

const config = loadConfig();
if (config.production) { console.error('Im Produktivbetrieb nicht erlaubt.'); process.exit(1); }
const db = await openDatabase(config);
try {
  await db.tx(async () => {
    const tables = (await db.prepare("SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> 'schema_migrations'").all()).map((r) => `"${r.tablename}"`);
    await db.exec(`TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
    await seedDatabase(db, config.fixedNow ? new Date(config.fixedNow) : new Date());
    await ensureOrgSlugs(db);
  });
  console.log(`Datenbank neu angelegt: ${db.url}`);
} finally { await db.close(); }
