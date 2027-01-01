// Browser-Test Phase 14 – mobil und Desktop:
// 1. Person lädt ihre Daten herunter (echte Datei statt früherer Simulation): Datei kommt an, enthält eigene Daten,
//    keine Prüfwerte, keine Daten anderer.
// 2. Team öffnet „Betrieb“: gemeinsame Messung aller Instanzen, Zeitraum umschalten, ohne Personenbezug.
// 3. Personen und Veranstalter kommen nicht an die Betriebsübersicht.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BASE, VIEWPORTS, check as baseCheck, newPage as basePage, devCode, shot, noOverflow, finish } from './e2e-harness.mjs';

const open = [];
const newPage = async (vp) => { const p = await basePage(vp); open.push(p); return p; };
const check = (name, fn) => baseCheck(name, async () => {
  try { await fn(); for (const p of open) assert.deepEqual(p.errors, [], `Fehler im Browser: ${p.errors.join(' | ')}`); } finally { open.length = 0; }
});
async function login(page, email, ziel, profile) {
  await page.goto(`${BASE}#/login?ziel=${encodeURIComponent(ziel)}`);
  await page.waitForSelector('#contact');
  await page.fill('#contact', email);
  await page.click('form[data-submit=contact] button[type=submit]');
  await page.waitForSelector('#code');
  await page.fill('#code', await devCode(page, email));
  await page.click('form[data-submit=code] button[type=submit]');
  if (profile) {
    await page.waitForSelector('form[data-submit=profile]');
    await page.fill('#firstName', profile); await page.fill('#plz', '54321');
    await page.locator('input[name=rules]').check({ force: true });
    await page.click('form[data-submit=profile] button[type=submit]');
  }
  await page.waitForFunction((z) => location.hash.startsWith(`#${z.split('?')[0]}`), ziel);
}

for (const [label, vp] of VIEWPORTS) {
  console.log(`\n${label}`);

  await check(`${label}: „Meine Daten herunterladen“ liefert eine echte Datei mit den eigenen Daten`, async () => {
    const p = await newPage(vp);
    const email = `export-${label}-${Date.now()}@example.org`;
    await login(p, email, '/konto', 'Frieda');
    await p.waitForSelector('[data-action=export]');
    // Phase 16: Nach der Registrierung lädt die Kontoseite ihre Daten nach und zeichnet neu – erst danach scrollen (vorher selten: „not attached“)
    await p.waitForLoadState('networkidle');
    await p.locator('[data-action=export]').scrollIntoViewIfNeeded();
    await noOverflow(p);
    await shot(p, `${label}-p14-01-konto-daten`);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-action=export]')]);
    assert.match(dl.suggestedFilename(), /^ciruno-meine-daten-\d{4}-\d{2}-\d{2}\.json$/);
    const data = JSON.parse(readFileSync(await dl.path(), 'utf8'));
    assert.equal(data.format, 'CIRUNO-Datenexport');
    assert.equal(data.data.konto[0].contact, email);
    assert.equal(data.data.profil[0].display_name, 'Frieda');
    const text = JSON.stringify(data);
    assert.doesNotMatch(text, /token_hash|monika@|gerd@|kultur@/, 'keine Prüfwerte, keine fremden Kontaktdaten');
    await p.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => /heruntergeladen/.test(t.textContent)));
    assert.equal(await p.locator('.toast:has-text("simuliert")').count(), 0, 'keine Simulation mehr');
    await shot(p, `${label}-p14-02-export-fertig`);
  });

  await check(`${label}: Team sieht „Betrieb“ – gemeinsame Messung, Zeitraum umschaltbar`, async () => {
    const p = await newPage(vp);
    // etwas Verkehr erzeugen
    for (let i = 0; i < 3; i++) await p.request.get(`${BASE}api/events/e-neujahr`);
    await login(p, 'team@example.org', '/team/betrieb');
    await p.waitForSelector('.kpi-grid');
    assert.match(await p.locator('main h1').textContent(), /Betrieb/);
    assert.ok(await p.locator('.kpi:has-text("Anfragen")').count());
    assert.ok(await p.locator('text=Datenbankschutz (RLS)').count());
    assert.ok(await p.locator('text=Doppelte Scanversuche').count());
    assert.ok(await p.locator('table code:has-text("/api/")').count(), 'Funktionen als Routen-Muster');
    const main = await p.locator('main').innerText();
    assert.doesNotMatch(main, /e-neujahr|@example\.org/, 'keine Kennungen oder Kontakte');
    await noOverflow(p);
    await shot(p, `${label}-p14-03-team-betrieb`);
    await p.click('[data-action=ops-window][data-hours="168"]');
    await p.waitForSelector('[data-action=ops-window][data-hours="168"][aria-pressed="true"]');
    await p.waitForSelector('.kpi-grid');
    // Navigation enthält den Eintrag
    if (label === 'desktop') assert.ok(await p.locator('nav a[href="#/team/betrieb"]').count(), 'Eintrag in der Team-Navigation');
  });

  await check(`${label}: Personen und Veranstalter sehen die Betriebsübersicht nicht`, async () => {
    const p = await newPage(vp);
    await login(p, 'gerd@example.org', '/anbieter');
    const r = await p.request.get(`${BASE}api/team/ops`);
    assert.equal(r.status(), 403);
    await p.goto(`${BASE}#/team/betrieb`);
    await p.waitForFunction(() => /Konnte nicht geladen werden|Team|Anmelden/.test(document.querySelector('main')?.innerText || ''));
    assert.equal(await p.locator('.kpi-grid').count(), 0, 'keine Kennzahlen sichtbar');
  });
}
await finish();
