// Browser-Test Phase 16 – mobil und Desktop (Chromium; KEIN Safari-Test, siehe docs/architektur/11_IPHONE_TESTPLAN.md):
// 1. Team: Pilot-Zugänge – Einladung anlegen, Fehler bei doppelter Adresse, Widerruf mit Bestätigung, Liste aktuell.
// 2. Rechtsseiten: alle sechs erreichbar, Platzhalter unübersehbar, Hinweis „kein gültiger Text“; Fußzeile verlinkt sie.
// 3. Kontakt: keine erfundene Telefonnummer mehr; ohne Konfiguration ehrlicher Hinweis statt Schein-Anruf.
// 4. Schutzfeld gegen Anmelde-Bots ist für Menschen unsichtbar und nicht per Tastatur erreichbar.
import assert from 'node:assert/strict';
import { BASE, VIEWPORTS, check as baseCheck, newPage as basePage, devCode, shot, noOverflow, finish } from './e2e-harness.mjs';

const open = [];
const newPage = async (vp) => { const p = await basePage(vp); open.push(p); return p; };
const check = (name, fn) => baseCheck(name, async () => {
  try { await fn(); for (const p of open) assert.deepEqual(p.errors, [], `Fehler im Browser: ${p.errors.join(' | ')}`); } finally { open.length = 0; }
});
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
const toastText = (p) => p.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '));
const LEGAL = ['impressum', 'datenschutz', 'nutzungsbedingungen', 'veranstaltungsbedingungen', 'ticket-hinweise', 'konto-loeschen'];

for (const [label, vp] of VIEWPORTS) {
  console.log(`\n${label}`);

  await check(`${label}: Team lädt eine Testperson ein und widerruft die Einladung`, async () => {
    const p = await newPage(vp);
    await login(p, 'team@example.org', '/team/pilot');
    await p.waitForSelector('form[data-submit=pilot-invite]');
    const email = `pilot-${label}-${Date.now()}@example.org`;
    await p.fill('#email', email); await p.fill('#days', '10'); await p.fill('#note', 'Gruppe Test');
    await p.click('form[data-submit=pilot-invite] button[type=submit]');
    await p.waitForSelector(`[data-testid=pilot-invites] tr:has-text("${email}")`);
    assert.match(await toastText(p), /Einladung angelegt/);
    const row = p.locator(`[data-testid=pilot-invites] tr:has-text("${email}")`);
    assert.match(await row.innerText(), /Offen/);
    await noOverflow(p);
    await shot(p, `${label}-p16-01-pilot-zugaenge`);
    // Doppelte Adresse: verständliche Meldung, keine zweite Zeile
    await p.fill('#email', email.toUpperCase());
    await p.click('form[data-submit=pilot-invite] button[type=submit]');
    await p.waitForFunction(() => /schon eine offene Einladung/.test([...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' ')));
    assert.equal(await p.locator(`[data-testid=pilot-invites] tr:has-text("${email}")`).count(), 1);
    // Ungültige Eingabe: Feldfehler
    await p.fill('#email', 'keine-adresse'); await p.click('form[data-submit=pilot-invite] button[type=submit]');
    await p.waitForSelector('.field--error #email, #email[aria-invalid=true]');
    // Widerruf mit Bestätigung
    await row.locator('[data-action=pilot-revoke]').click();
    await p.waitForSelector('.dialog');
    await p.locator('.dialog button', { hasText: 'Widerrufen' }).click();
    await p.waitForFunction((em) => [...document.querySelectorAll('[data-testid=pilot-invites] tr')].some((tr) => tr.textContent.includes(em) && !tr.querySelector('[data-action=pilot-revoke]') && tr.querySelector('.badge')?.textContent.includes('Widerrufen')), email);
    assert.equal(await p.locator(`[data-testid=pilot-invites] tr:has-text("${email}") [data-action=pilot-revoke]`).count(), 0, 'kein Widerruf-Knopf mehr');
  });

  await check(`${label}: Rechtsseiten erreichbar, Platzhalter unübersehbar, Fußzeile verlinkt sie`, async () => {
    const p = await newPage(vp);
    for (const k of LEGAL) {
      await p.goto(`${BASE}#/${k}`);
      await p.waitForSelector('.page-head h1');
      const text = await p.locator('main').innerText();
      assert.match(text, /Platzhalter – noch kein gültiger Text/, k);
      assert.ok(await p.locator('[data-testid=legal-placeholder]').count() >= 1, `${k}: sichtbare Platzhalter`);
      await noOverflow(p);
    }
    await p.goto(`${BASE}#/impressum`); await p.waitForSelector('[data-testid=legal-placeholder]');
    await shot(p, `${label}-p16-02-impressum-platzhalter`);
    const footer = await p.locator('.site-footer').innerText();
    for (const t of ['Impressum', 'Datenschutz', 'Nutzungsbedingungen', 'Konto löschen']) assert.ok(footer.includes(t), `Fußzeile: ${t}`);
    assert.doesNotMatch(footer, /0800 555/, 'keine erfundene Nummer mehr');
    assert.match(footer, /\[Telefonnummer folgt\]/);
  });

  await check(`${label}: ohne eingetragene Nummer kein Schein-Anruf, sondern ein ehrlicher Hinweis`, async () => {
    const p = await newPage(vp);
    await p.goto(`${BASE}#/`);
    await p.locator('.site-footer [data-action=call-team]').click();
    await p.waitForSelector('.dialog');
    const d = await p.locator('.dialog').innerText();
    assert.match(d, /Telefonnummer folgt/);
    assert.equal(await p.locator('.dialog a[href^="tel:"]').count(), 0, 'kein Anruf-Link ohne echte Nummer');
    await shot(p, `${label}-p16-03-telefon-folgt`);
  });

  await check(`${label}: Schutzfeld gegen Bots ist unsichtbar und nicht per Tastatur erreichbar`, async () => {
    const p = await newPage(vp);
    await p.goto(`${BASE}#/login`);
    await p.waitForSelector('#contact');
    const hp = p.locator('input[name=website]');
    assert.equal(await hp.count(), 1);
    assert.equal(await hp.getAttribute('tabindex'), '-1');
    const box = await hp.boundingBox();
    assert.ok(!box || box.x + box.width < 0, 'außerhalb des sichtbaren Bereichs');
    assert.equal(await p.locator('.hp-field').getAttribute('aria-hidden'), 'true');
    // Normale Anmeldung funktioniert weiter
    await p.fill('#contact', 'monika@example.org');
    await p.click('form[data-submit=contact] button[type=submit]');
    await p.waitForSelector('#code');
  });

  await check(`${label}: im Betrieb zeigen Vorschauseiten keine Beispieldaten und fehlen im Menü`, async () => {
    const p = await newPage(vp);
    // Betrieb simulieren: Die App erfährt aus /api/meta, dass kein lokaler Entwicklungsversand läuft
    await p.route('**/api/meta', async (route) => { const r = await route.fetch(); const j = await r.json(); await route.fulfill({ response: r, json: { ...j, devDelivery: false } }); });
    await login(p, 'team@example.org', '/team/pilot');
    for (const path of ['/team', '/team/abholung', '/team/fragen', '/team/kennzahlen', '/team/pruefung?tab=anbieter']) {
      await p.goto(`${BASE}#${path}`);
      await p.waitForSelector('[data-testid=preview-unavailable]');
      const t = await p.locator('main').innerText();
      assert.match(t, /In Vorbereitung/, path);
      assert.equal(await p.locator('[data-testid=preview-note]').count(), 0);
      for (const fake of ['Monika', 'Abholung bestätigt', 'Herbert']) assert.ok(!t.includes(fake), `${path}: keine Beispielperson „${fake}“`);
    }
    await shot(p, `${label}-p16-04-vorschau-im-betrieb`);
    const nav = await p.locator('.sidenav').innerText();
    for (const hidden of ['Tagesliste', 'Abholbestätigungen', 'Kennzahlen', 'Zeiterfassung']) assert.ok(!nav.includes(hidden), `Menü ohne ${hidden}`);
    for (const shown of ['Prüfung', 'Moderation', 'Pilot-Zugänge', 'Betrieb']) assert.ok(nav.includes(shown), `Menü mit ${shown}`);
    // Echte Seiten bleiben voll nutzbar
    await p.goto(`${BASE}#/team/pilot`); await p.waitForSelector('form[data-submit=pilot-invite]');
    await p.goto(`${BASE}#/team/pruefung`); await p.waitForSelector('main h1');
    assert.equal(await p.locator('[data-testid=preview-unavailable]').count(), 0);
    assert.doesNotMatch(await p.locator('main').innerText(), /tab=anbieter|Vorschau, nur Beispieldaten/);
  });
}
await finish();
