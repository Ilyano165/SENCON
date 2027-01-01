// Gemeinsamer Rahmen der Browser-Tests: eigener Server mit frischer Test-Datenbank und fester Uhrzeit,
// Chromium über Playwright, Hilfsfunktionen. Nichts wird verschickt.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { ROOT } from '../server/config.js';
import { createTestDatabase, testAppRole } from './pg.js';

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  try { return req('playwright'); } catch { /* nicht im Projekt */ }
  const globalRoot = execSync('npm root -g').toString().trim();
  return createRequire(join(globalRoot, '/'))('playwright');
}
const { chromium } = loadPlaywright();

export const PORT = 4300 + Math.floor(Math.random() * 500);
export const BASE = `http://127.0.0.1:${PORT}/`;
export const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const dir = mkdtempSync(join(tmpdir(), 'ciruno-e2e-'));
export const database = await createTestDatabase('e2e');
// Wie im Betrieb: Der Server arbeitet als eingeschränkte Datenbankrolle, damit die Zeilenregeln (RLS) auch im Browser-Test greifen
export const appRole = await testAppRole();
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(ROOT, 'server.js')], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATABASE_URL: database.url, CIRUNO_MEDIA_DIR: join(dir, 'media'), SENCON_SECRET: 'e2e-test-secret-nur-lokal', SENCON_NOW: '2026-12-07T10:00', NODE_ENV: 'development', ...(appRole ? { CIRUNO_DB_APP_ROLE: appRole } : {}), CIRUNO_DB_QUIET_RLS: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
// Serverfehler immer sichtbar machen (sonst gehen 500er-Ursachen im Browser-Test unter)
server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
await new Promise((ok, fail) => {
  const t = setTimeout(() => fail(new Error('Server startet nicht')), 20000);
  server.stdout.on('data', (d) => { if (String(d).includes('läuft')) { clearTimeout(t); ok(); } });
  server.on('exit', (c) => fail(new Error(`Server beendet (${c})`)));
});

export const results = [];
let browser;
export async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log(`  ok   ${name}`); }
  catch (e) {
    results.push(['FAIL', name, e.message]); console.log(`  FAIL ${name}\n       ${e.message.replace(/\s+/g, ' ').slice(0, 400)}`);
    // Diagnose: zuletzt geöffnete Seite festhalten (URL, sichtbare Hinweise, Bildschirmfoto)
    const page = browser?.contexts().flatMap((c) => c.pages()).at(-1);
    if (page) {
      const info = await page.evaluate(() => ({ url: location.href, notes: [...document.querySelectorAll('[role=alert], [role=status], .toast, .field-error, .notice')].map((n) => n.textContent.trim()).filter(Boolean).slice(0, 6) })).catch(() => null);
      if (info) console.log(`       Seite: ${info.url} · Hinweise: ${JSON.stringify(info.notes).slice(0, 400)}`);
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `FAIL-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)}.png`) }).catch(() => {});
    }
  }
}

browser = await chromium.launch();
export { browser };
export const VIEWPORTS = [['mobil', { width: 390, height: 844 }], ['desktop', { width: 1366, height: 900 }]];

/** Code aus der Entwicklungs-Postausgabe (nur lokal; nichts wurde verschickt) */
export async function devCode(page, contact) {
  const r = await page.request.get(`${BASE}api/dev/outbox?to=${encodeURIComponent(contact)}`);
  const body = (await r.json()).message?.body || '';
  return body.match(/\d{6}/)?.[0];
}
export async function shot(page, name) {
  if (!SHOTS) return;
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: false });
}
export async function noOverflow(page) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(w <= 1, `waagerechtes Scrollen (${w}px)`);
}
export async function newPage(vp, dpr = SHOTS ? 2 : 1) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dpr, locale: 'de-DE' });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) page.errors.push(m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith(BASE)) page.errors.push(`Externe Anfrage: ${r.url()}`); });
  return page;
}
export const h1 = (page) => page.locator('main h1').first().textContent();


/** Browser und Server beenden, Ergebnis ausgeben */
export async function finish() {
  await browser.close();
  server.kill();
  await new Promise((r) => { if (server.exitCode !== null) r(); else server.once('exit', r); });
  await database.drop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
  const failed = results.filter((r) => r[0] === 'FAIL');
  console.log(`\n${results.length - failed.length} von ${results.length} Prüfungen bestanden`);
  process.exit(failed.length ? 1 : 0);
}
