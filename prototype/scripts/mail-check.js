// Phase 17: E-Mail-Versand vorbereiten (siehe docs/architektur/17_BETRIEBSANLEITUNG.md, Abschnitt E-Mail).
//   DNS prüfen (nur lesen):   node scripts/mail-check.js --dns ciruno.de --dkim-name <Name aus der Konsole>
//   EIN Testversand:          node --env-file=.env scripts/mail-check.js --testversand --an person@domain.de --freigabe-erteilt
// Der Testversand schickt genau eine Nachricht ohne Code und ohne personenbezogene Inhalte und steht im Zustellprotokoll.
import { promises as dns } from 'node:dns';
import { loadConfig } from '../server/config.js';
import { createDelivery } from '../server/delivery.js';
import { createDatabase } from '../server/db.js';
import { checkMailDns, testSendRefusal } from './lib/mail-check.js';

const args = process.argv.slice(2);
const arg = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
try {
  if (args.includes('--dns')) {
    const res = await checkMailDns({ domain: arg('dns'), provider: arg('anbieter') || 'scaleway', dkimName: arg('dkim-name'), resolver: dns });
    for (const r of res) console.log(`${r.ok === true ? 'OK      ' : r.ok === false ? 'FEHLT   ' : 'OFFEN   '} ${r.check}: ${r.detail}`);
    if (res.some((r) => r.ok === false)) process.exitCode = 1;
  } else if (args.includes('--testversand')) {
    const config = loadConfig();
    const to = arg('an');
    const refusal = testSendRefusal({ config, to, confirmed: args.includes('--freigabe-erteilt') });
    if (refusal) { console.error(`Kein Versand: ${refusal}`); process.exitCode = 2; }
    else {
      const db = config.databaseUrl ? createDatabase({ url: config.migrationDatabaseUrl || config.databaseUrl, ssl: config.dbSsl, poolMax: 1 }) : null;
      try {
        const d = createDelivery(db, config);
        const r = await d.send({ channel: 'email', to, purpose: 'test', subject: 'CIRUNO – Testnachricht',
          text: 'Dies ist eine einmalige Testnachricht des CIRUNO-Teams zur Prüfung des E-Mail-Versands.\n\nSie enthält keinen Code und erfordert keine Reaktion.' });
        console.log(r.ok ? `Vom Anbieter angenommen (Nachrichten-ID ${r.messageId || 'ohne'}). Ob sie ankommt, zeigt nur das Postfach der Empfängerin.` : `Nicht angenommen: ${r.error}`);
        if (!r.ok) process.exitCode = 1;
      } finally { await db?.close(); }
    }
  } else console.log('Aufruf: --dns <domain> [--dkim-name <name>] | --testversand --an <adresse> --freigabe-erteilt');
} catch (e) { console.error(`Fehler: ${e.message}`); process.exitCode = 1; }
