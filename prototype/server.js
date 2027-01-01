// CIRUNO-Server: node server.js
// Liefert die Web-App aus und stellt unter /api die JSON-API mit PostgreSQL-Datenbank bereit (Verbindung über DATABASE_URL).
process.env.TZ ??= 'Europe/Berlin'; // Termine gelten in deutscher Ortszeit

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { loadConfig, ROOT } from './server/config.js';
import { openDatabase } from './server/db.js';
import { createApi } from './server/api.js';
import { loadSecret, checkSecretFingerprint } from './server/auth.js';
import { isEmpty, seedDatabase } from './server/seed.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.md': 'text/plain; charset=utf-8',
};
/**
 * Phase 17: Sicherheits-Kopfzeilen für die Web-App (bisher nur nosniff).
 * - CSP: Skripte, Verbindungen, Schriften nur von CIRUNO selbst; keine Einbettung in fremde Seiten (Clickjacking);
 *   Bilder auch als data:/blob: (Vorschau beim Hochladen, Formular-Pfeile). style-src erlaubt Inline-Stilattribute,
 *   weil die Oberfläche sie nutzt – Inline-Skripte bleiben verboten.
 * - Permissions-Policy: Kamera nur für CIRUNO selbst (Einlass-Scanner), alles andere aus.
 * - HSTS nur im Betrieb mit https-Adresse; ohne includeSubDomains, um andere Dienste der Domain nicht zu berühren.
 */
export function securityHeaders(config) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    ...(config.production && String(config.publicUrl || '').startsWith('https://') ? { 'Strict-Transport-Security': 'max-age=15552000' } : {}),
  };
}

// Nur diese Teile des Projekts werden als Dateien ausgeliefert. Datenbank, Schlüssel, Server-Code und Tests nie.
const PUBLIC = [/^\/$/, /^\/index\.html$/, /^\/src\//, /^\/assets\//];

export async function createApp(config = loadConfig(), { clock } = {}) {
  const db = await openDatabase(config); // prüft die Verbindung und wendet ausstehende Migrationen an
  const now = clock || (config.fixedNow ? () => new Date(config.fixedNow) : () => new Date());
  // Beispieldaten nur in eine leere Datenbank, und nur ein Prozess gleichzeitig
  // Beispieldaten sind Systemarbeit ohne angemeldete Person (Row-Level Security: ciruno.system)
  if (config.seed) await db.tx(() => db.asSystem(async () => { await db.query('SELECT pg_advisory_xact_lock(?)', [0x43495257]); if (await isEmpty(db)) await seedDatabase(db, now()); }));
  const secret = loadSecret(config);
  try { db.secretCheck = await checkSecretFingerprint(db, secret, { strict: config.production || config.requireSecretMatch, acceptNew: config.acceptNewSecret, now: now() }); }
  catch (e) { await db.close().catch(() => {}); throw e; }
  // Scheitert der Start (z. B. Löschprotokoll nicht erreichbar oder beschädigt), Verbindungen schließen statt sie offen zu halten
  let api;
  try { api = await createApi({ db, config, clock: now, secret }); }
  catch (e) { await db.close().catch(() => {}); throw e; }

  const server = createServer(async (req, res) => {
    if (req.url.startsWith('/api/')) return api(req, res);
    // Phase 16: Im Pilot sollen Suchmaschinen nichts aufnehmen – zusätzlich zum X-Robots-Tag eine robots.txt, die alles ausschließt
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache', ...securityHeaders(config) });
      return res.end(config.operation === 'public' ? 'User-agent: *\nDisallow: /api/\n' : 'User-agent: *\nDisallow: /\n');
    }
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (!PUBLIC.some((re) => re.test(urlPath))) throw new Error('nicht öffentlich');
      let file = normalize(join(ROOT, urlPath));
      if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
      if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...securityHeaders(config),
        // Pilotbetrieb: nicht in Suchmaschinen (Phase 15). Erst der bewusst freigegebene öffentliche Betrieb lässt Indexierung zu.
        ...(config.operation === 'public' ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }) });
      res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...securityHeaders(config) }).end('Nicht gefunden');
    }
  });
  // Offene Datenströme (Chat-Echtzeit) beim Herunterfahren schließen, sonst wartet server.close() unbegrenzt
  const close = server.close.bind(server);
  server.close = (cb) => { api.closeStreams?.(); return close(async (err) => { await api.close?.().catch(() => {}); cb?.(err); }); };
  return { server, db, config, api };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  let config; let app;
  try { config = loadConfig(); app = await createApp(config); }
  catch (e) { console.error(`CIRUNO kann nicht starten: ${e.message}`); process.exit(1); }
  const { server, db } = app;
  const stop = () => server.close(() => db.close().finally(() => process.exit(0)));
  process.once('SIGTERM', stop); process.once('SIGINT', stop);
  server.listen(config.port, config.host, () => {
    console.log(`CIRUNO läuft: http://${config.host === '127.0.0.1' ? 'localhost' : config.host}:${config.port}`);
    console.log(`Datenbank: ${db.url}`);
    if (config.fixedNow) console.log(`Feste Uhrzeit (SENCON_NOW): ${config.fixedNow}`);
    if (config.devDelivery) console.log('ENTWICKLUNGSMODUS: Codes werden nicht verschickt, sondern lokal abgelegt (kein Produktivbetrieb).');
  });
}
