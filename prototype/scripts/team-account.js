// Phase 16: legt ein Konto des CIRUNO-Teams an (oder macht ein bestehendes Konto zum Team-Konto).
// Wozu: Im Betrieb gibt es keine Beispieldaten – das erste Team-Konto muss bewusst angelegt werden. Danach lädt das Team
// Testpersonen über „Pilot-Zugänge“ ein. Läuft mit der Eigentümer-Verbindung (CIRUNO_MIGRATION_DATABASE_URL, sonst DATABASE_URL),
// nie über die App. Anmeldung danach ganz normal mit Einmal-Code an diese Adresse.
//
// Aufruf:  node --env-file=.env scripts/team-account.js --email person@gemeinde.example --vorname Jana
// Prüfen:  node --env-file=.env scripts/team-account.js --list
import { randomUUID } from 'node:crypto';
import { createDatabase, migrate } from '../server/db.js';
import { normalizeContact, contactType } from '../src/data/contact.js';
import { isReservedDomain, loadDatabaseConfig } from '../server/config.js';

const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
// Phase 18: Datenbankangaben wie der Migrationsjob (auch aus Docker-Secrets: …_FILE)
let dbConfig;
try { dbConfig = loadDatabaseConfig(); } catch (e) { console.error(e.message); process.exit(1); }
const url = dbConfig.migrationDatabaseUrl || dbConfig.databaseUrl;
const db = createDatabase({ url, ssl: dbConfig.dbSsl, poolMax: 2, applicationName: 'ciruno-team-account' });

try {
  await db.check();
  await migrate(db);
  if (args.includes('--list')) {
    const rows = await db.prepare("SELECT first_name, contact FROM users WHERE role = 'team' ORDER BY created_at").all();
    console.log(rows.length ? rows.map((r) => `${r.first_name} <${r.contact}>`).join('\n') : 'Noch kein Team-Konto.');
  } else {
    const raw = arg('email'); const firstName = (arg('vorname') || '').trim();
    const email = normalizeContact(raw || '');
    if (!email || contactType(raw) !== 'email') throw new Error('Bitte --email mit einer gültigen E-Mail-Adresse angeben.');
    if (firstName.length < 2 || /[<>{}@\d]/.test(firstName)) throw new Error('Bitte --vorname angeben (nur der Vorname, ohne Ziffern).');
    if (isReservedDomain(email) && process.env.NODE_ENV === 'production') throw new Error('Beispieladressen (example.org, *.example, *.test, *.invalid, localhost) sind im Betrieb nicht erlaubt.');
    const ts = new Date().toISOString();
    const existing = await db.prepare('SELECT id, role FROM users WHERE contact = ?').get(email);
    if (existing?.role === 'team') console.log(`${email} ist bereits ein Team-Konto. Nichts geändert.`);
    else if (existing) {
      if (!args.includes('--bestehendes-konto')) throw new Error(`Für ${email} gibt es schon ein Konto (Rolle ${existing.role}). Mit --bestehendes-konto wird es zum Team-Konto.`);
      await db.prepare("UPDATE users SET role = 'team', provider_id = NULL WHERE id = ?").run(existing.id);
      console.log(`${email} ist jetzt ein Team-Konto.`);
    } else {
      await db.prepare("INSERT INTO users (id, contact, contact_type, first_name, plz, role, rules_accepted_at, created_at) VALUES (?, ?, 'email', ?, '00000', 'team', ?, ?)")
        .run(randomUUID(), email, firstName, ts, ts);
      console.log(`Team-Konto für ${firstName} <${email}> angelegt. Anmeldung mit Einmal-Code an diese Adresse.`);
    }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await db.close(); }
