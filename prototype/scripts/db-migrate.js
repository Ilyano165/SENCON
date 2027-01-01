// Wendet ausstehende PostgreSQL-Migrationen an (macht der Server beim Start auch selbst).
// Verbindung wie beim Serverstart: CIRUNO_MIGRATION_DATABASE_URL (Eigentümerin), sonst DATABASE_URL;
// danach bekommt die App-Rolle ihre Rechte. Gibt nie Passwörter aus.
import { loadDatabaseConfig } from '../server/config.js';
import { migrateWithOwner } from '../server/db.js';

try {
  // Phase 18: nur Datenbankangaben (der Migrationsjob braucht weder öffentliche Adresse noch Kontaktangaben)
  const config = loadDatabaseConfig();
  const { info, applied, grantee } = await migrateWithOwner(config);
  console.log(`Datenbank ${info.database} (PostgreSQL ${Math.floor(info.version / 10000)}): ${applied.length ? `angewandt: ${applied.join(', ')}` : 'bereits aktuell'}${grantee ? `; Rechte für App-Rolle ${grantee} aktualisiert` : ''}`);
} catch (e) { console.error(`Migration fehlgeschlagen: ${e.message}`); process.exitCode = 1; }
