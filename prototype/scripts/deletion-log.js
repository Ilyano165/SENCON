// Phase 19: Löschprotokoll prüfen und nach einer Wiederherstellung anwenden.
//
//   node --env-file=.env scripts/deletion-log.js verify          Protokoll vollständig prüfen (Lücken, Kette, Signaturen). Keine Datenbank.
//   node --env-file=.env scripts/deletion-log.js status          Protokoll + Datenbank vergleichen (nur lesen): wie viele Löschungen fehlen?
//   node --env-file=.env scripts/deletion-log.js apply --after-restore
//        Nach dem Einspielen einer Sicherung, BEVOR jemand die Anwendung erreicht: alle fehlenden Löschungen anwenden,
//        danach alle Sitzungen, Anmeldecodes, Registrierungstoken und offenen Einladungslinks ungültig machen und
//        abschließend prüfen, dass kein gelöschtes Konto mehr vorhanden ist.
//
// Exit-Code 0 = alles in Ordnung; 2 = Protokoll fehlt/beschädigt/unvollständig/passt nicht; 1 = sonstiger Fehler.
// Ausgabe ohne personenbezogene Daten (nur Anzahlen und Nummern).
import { loadConfig } from '../server/config.js';
import { createDeletionLog, DeletionLogError } from '../server/deletion-log.js';
import { createDatabase } from '../server/db.js';
import { stateViolations } from '../server/modules/deletions.js';

const [cmd, ...rest] = process.argv.slice(2);
const out = (o) => console.log(JSON.stringify(o));
const fail = (e) => { out({ ok: false, code: e.code || 'error', error: e.message }); process.exit(e instanceof DeletionLogError ? 2 : 1); };

let config;
try { config = loadConfig(); } catch (e) { fail(e); }

async function keyFromSecret() {
  // Ohne eigenen Schlüssel (nur Entwicklung) leitet die Anwendung ihn aus dem Serverschlüssel ab – hier genauso.
  if (config.deletionLog.key) return config.deletionLog.key;
  const { loadSecret } = await import('../server/auth.js');
  const { createHmac } = await import('node:crypto');
  return createHmac('sha256', String(loadSecret(config))).update('ciruno-deletion-log').digest('hex');
}

try {
  if (cmd === 'verify') {
    const log = createDeletionLog({ ...config.deletionLog, create: false, key: await keyFromSecret() });
    const entries = await log.load();
    // load() hat das Protokoll bereits gegen den Zeugen geprüft (nicht kürzer als der neueste Kontrollpunkt)
    const w = await log.readWitness();
    out({ ok: true, log: log.describe(), entries: entries.length, last: entries.length ? { seq: entries.at(-1).seq, hash: entries.at(-1).hash } : null,
      witness: log.hasWitness ? { checkpoint: w ? w.seq : null } : null });
  } else if (cmd === 'status') {
    const log = createDeletionLog({ ...config.deletionLog, create: false, key: await keyFromSecret() });
    const entries = await log.load();
    const db = createDatabase({ url: config.databaseUrl, ssl: config.dbSsl, poolMax: 1, applicationName: 'ciruno-deletion-log', role: config.dbAppRole }); // wie die Anwendung (App-Rolle, RLS)
    try {
      // account_deletions ist per RLS nur für das System lesbar – ohne diesen Kontext sähe die App-Rolle 0 Zeilen
      const r = await db.tx(() => db.asSystem(async () => {
        const applied = await db.prepare('SELECT seq, entry_hash FROM account_deletions ORDER BY seq').all();
        const mismatch = applied.find((a) => entries[Number(a.seq) - 1]?.hash !== a.entry_hash);
        const ids = [...new Set(entries.filter((e) => e.kind === 'account').map((e) => e.account))];
        const present = ids.length ? (await db.query('SELECT count(*)::int AS n FROM users WHERE id = ANY(?)', [ids])).rows[0].n : 0;
        // Phase 23: gelten alle protokollierten Zustände (Einlass, Stornierung, Aussetzen, Entfernen …) wirklich?
        const violations = await stateViolations(db.query, entries);
        return { applied, mismatch, present, violations };
      }), { readOnly: true });
      const ok = !r.mismatch && r.present === 0 && r.applied.length === entries.length && r.violations.length === 0;
      out({ ok, entries: entries.length, appliedInDatabase: r.applied.length, missing: entries.length - r.applied.length,
        deletedAccountsStillPresent: r.present, mismatchAtSeq: r.mismatch ? Number(r.mismatch.seq) : null,
        stateViolations: r.violations.length, firstViolations: r.violations.slice(0, 10) });
      if (!ok) process.exitCode = 2; // restore.sh bricht dann ab, der Zugang bleibt gesperrt
    } finally { await db.close(); }
  } else if (cmd === 'apply' && rest.includes('--after-restore')) {
    // Gleiche Abläufe wie die Anwendung (Löschregeln, Tickets, Uploads, RLS als Systemarbeit) – ohne HTTP-Server.
    // Der Start selbst gleicht schon ab und bricht bei einem Protokollfehler ab; danach die Wiederherstellungs-Schritte.
    const { createApp } = await import('../server.js');
    const app = await createApp({ ...config, seed: false });
    try {
      const r = await app.api.reconcileDeletions({ afterRestore: true });
      out({ ok: true, afterRestore: true, appliedAtStart: app.api.deletionCheck.applied, ...r });
    } finally { await app.api.close?.().catch(() => {}); await app.db.close(); }
  } else {
    console.error('Aufruf: deletion-log.js verify | status | apply --after-restore');
    process.exit(1);
  }
} catch (e) { fail(e); }
