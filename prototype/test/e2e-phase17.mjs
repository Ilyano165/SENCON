// Browser-Test Phase 17 – mobil und Desktop (Chromium; KEIN Safari-Test, siehe docs/architektur/11_IPHONE_TESTPLAN.md):
// 1. Pilotbetrieb: Die Leiste oben zeigt „Pilot“ und nur die Bereiche, die die angemeldete Person wirklich hat
//    (vorher sah jede Testperson „Person · Anbieter · Team“ aus dem Klick-Prototyp).
// 2. Entwicklung: unverändert alle drei Bereiche und der Hinweis „Entwicklungsversion“.
// 3. Sicherheits-Kopfzeilen (CSP) sind aktiv, und die App läuft damit ohne Meldungen in der Konsole
//    (die Prüfung „keine Fehler im Browser“ gilt für jede Seite dieses und aller anderen Browser-Tests).
import assert from 'node:assert/strict';
import { BASE, VIEWPORTS, check as baseCheck, newPage as basePage, devCode, shot, noOverflow, finish } from './e2e-harness.mjs';

const open = [];
const newPage = async (vp) => { const p = await basePage(vp); open.push(p); return p; };
const check = (name, fn) => baseCheck(name, async () => {
  try { await fn(); for (const p of open) assert.deepEqual(p.errors, [], `Fehler im Browser: ${p.errors.join(' | ')}`); } finally { open.length = 0; }
});
const pilot = (p) => p.route('**/api/meta', async (route) => { const r = await route.fetch(); const j = await r.json(); await route.fulfill({ response: r, json: { ...j, devDelivery: false } }); });
async function login(page, email, ziel) {
  await page.goto(`${BASE}#/login?ziel=${encodeURIComponent(ziel)}`);
  await page.waitForSelector('#contact');
  await page.fill('#contact', email);
  await page.click('form[data-submit=contact] button[type=submit]');
  await page.waitForSelector('#code');
  await page.fill('#code', await devCode(page, email));
  await page.click('form[data-submit=code] button[type=submit]');
  await page.waitForFunction((z) => location.hash.startsWith(`#${z.split('?')[0]}`), ziel);
}
const bar = async (p) => ({ text: (await p.locator('.demobar').first().innerText()).replace(/\s+/g, ' ').trim(), roles: await p.locator('.demobar__roles a').allInnerTexts() });

for (const [label, vp] of VIEWPORTS) {
  console.log(`\n${label}`);

  await check(`${label}: Pilot – ohne Anmeldung nur „Pilot“, keine Bereichs-Umschaltung`, async () => {
    const p = await newPage(vp); await pilot(p);
    await p.goto(BASE); await p.waitForSelector('main h1');
    const b = await bar(p);
    assert.match(b.text, /^Pilot/i); assert.deepEqual(b.roles, []);
    assert.doesNotMatch(b.text, /Anbieter|Team|Testversion|Zurücksetzen/i);
    await noOverflow(p); await shot(p, `p17-04-pilot-leiste-gast-${label}`);
  });

  await check(`${label}: Pilot – Testperson ohne weitere Rolle sieht keine Umschaltung`, async () => {
    const p = await newPage(vp); await pilot(p);
    await login(p, 'monika@example.org', '/');
    await p.waitForSelector('main h1');
    assert.deepEqual((await bar(p)).roles, []);
  });

  await check(`${label}: Pilot – Gruppe sieht Person und Anbieter, Team sieht Person und Team`, async () => {
    const g = await newPage(vp); await pilot(g);
    await login(g, 'gerd@example.org', '/anbieter');
    await g.waitForSelector('.demobar__roles');
    assert.deepEqual(await g.locator('.demobar__roles a').allInnerTexts(), ['Person', 'Anbieter']);
    const t = await newPage(vp); await pilot(t);
    await login(t, 'team@example.org', '/team/pilot');
    await t.waitForSelector('.demobar__roles');
    assert.deepEqual(await t.locator('.demobar__roles a').allInnerTexts(), ['Person', 'Team']);
    await shot(t, `p17-05-pilot-leiste-team-${label}`);
  });

  await check(`${label}: Staging (Phase 18) – Leiste kennzeichnet die Testumgebung, sonst wie Pilot`, async () => {
    const p = await newPage(vp);
    await p.route('**/api/meta', async (route) => { const r = await route.fetch(); const j = await r.json(); await route.fulfill({ response: r, json: { ...j, devDelivery: false, deployment: 'staging' } }); });
    await p.goto(BASE); await p.waitForSelector('main h1');
    const b = await bar(p);
    assert.match(b.text, /^Staging · Pilot/i); assert.deepEqual(b.roles, []);
  });

  await check(`${label}: Entwicklung – unverändert drei Bereiche und deutlicher Entwicklungshinweis`, async () => {
    const p = await newPage(vp);
    await p.goto(BASE); await p.waitForSelector('main h1');
    const b = await bar(p);
    assert.deepEqual(b.roles, ['Person', 'Anbieter', 'Team']);
    assert.match(b.text, /Test|Entwicklungsversion/i);
  });

  await check(`${label}: Sicherheits-Kopfzeilen aktiv; Start, Entdecken, Anmeldung, Rechtstext ohne CSP-Meldung`, async () => {
    const p = await newPage(vp);
    const res = await p.goto(BASE);
    const h = res.headers();
    assert.match(h['content-security-policy'] || '', /script-src 'self'/); assert.equal(h['x-frame-options'], 'DENY');
    for (const path of ['/', '/entdecken', '/login', '/impressum', '/vor-ort']) { await p.goto(`${BASE}#${path}`); await p.waitForSelector('main h1'); }
    // p.errors (geprüft in check) enthält jede Konsolen-Fehlermeldung, also auch CSP-Verstöße
  });
}

await finish();
