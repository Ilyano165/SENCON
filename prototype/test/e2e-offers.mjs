// Browser-Test Angebote, Einnahmen, Gebühren und Communities von Organisationen – mobil und Desktop.
// Ablauf: Angebote unter „Vor Ort“ finden und nach Art filtern → Profil zeigt Angebote → Inhaberin legt ein Angebot an
// (Fehlerfall, Entwurf, Veröffentlichen) → erscheint öffentlich → Redaktion legt Entwurf an, ohne Veröffentlichen und
// ohne Einnahmen → Einnahmen: ehrlicher Hinweis, Beispielrechnung (Desktop: Team legt Gebühr fest, Rechnung ändert sich)
// → Verein gründet eine eigene Community („Betrieben von“), Unternehmen ohne Freigabe nicht → Melden eines Angebots.
import assert from 'node:assert/strict';
import { BASE, VIEWPORTS, check as baseCheck, newPage as basePage, devCode, shot, noOverflow, h1, finish } from './e2e-harness.mjs';

const open = [];
const newPage = async (vp) => { const p = await basePage(vp); open.push(p); return p; };
const check = (name, fn) => baseCheck(name, async () => {
  try { await fn(); for (const p of open) assert.deepEqual(p.errors, [], `Fehler im Browser: ${p.errors.join(' | ')}`); } catch (e) {
    for (const p of open) { try { if (!p.isClosed()) console.log(`       @ ${p.url().replace(BASE, '/')} :: ${(await p.locator('main').innerText({ timeout: 1000 })).slice(0, 240).replace(/\s+/g, ' ')}`); } catch { /* geschlossen */ } }
    throw e;
  } finally { open.length = 0; }
});

const sessions = new Map();
async function login(page, email, ziel, profile) {
  const saved = sessions.get(email);
  if (saved) {
    await page.context().addCookies(saved);
    await page.goto(`${BASE}#${ziel}`);
    const ok = await page.waitForFunction(() => document.querySelector('main h1') && !location.hash.startsWith('#/login'), null, { timeout: 8000 }).then(() => true, () => false);
    if (ok) return;
    sessions.delete(email);
  }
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
  sessions.set(email, await page.context().cookies());
}
const loaded = (p) => p.waitForFunction(() => !document.querySelector('[data-loading]'));
const dlgButton = (p, label) => p.click(`dialog[open] .dialog__foot button:has-text("${label}")`);
async function confirm(p, label) { await dlgButton(p, label); await p.waitForSelector('dialog[open]', { state: 'detached' }); }
async function toastText(p, re) { await p.waitForFunction((s) => [...document.querySelectorAll('.toast')].some((t) => new RegExp(s).test(t.textContent)), re.source); }


const BOOKS = 'buchhandlung-am-markt';
const HIKERS = 'wanderfreunde-musterstadt-e-v';

for (const [label, vp] of VIEWPORTS) {
  console.log(`\n${label}`);

  await check(`${label}: Angebote unter „Vor Ort“ finden und nach Art filtern`, async () => {
    const p = await newPage(vp);
    await p.goto(`${BASE}#/vor-ort?typ=angebote`);
    await p.waitForSelector('.offer-card');
    assert.ok(await p.locator('.offer-card:has-text("Vorlesewochen")').count());
    assert.ok(await p.locator('.offer-card:has-text("Schwimmkurse")').count());
    assert.equal(await p.locator('.offer-card:has-text("Signierstunde")').count(), 0); // Entwurf
    await noOverflow(p);
    await shot(p, `${label}-a01-vor-ort-angebote`);
    await p.selectOption('#dart', 'job');
    await p.waitForFunction(() => location.hash.includes('art=job'));
    await p.waitForSelector('.offer-card:has-text("Aushilfe")');
    assert.equal(await p.locator('.offer-card:has-text("Vorlesewochen")').count(), 0);
    // Profil der Organisation zeigt Angebote
    await p.click('.offer-card a:has-text("Buchhandlung am Markt")');
    await p.waitForSelector('main h1:has-text("Buchhandlung am Markt")');
    await p.waitForSelector('h2:has-text("Angebote")');
    assert.ok(await p.locator('.offer-card:has-text("Aushilfe für Samstage")').count());
    assert.equal(await p.locator('text=Angebot melden').count(), 0); // nicht angemeldet: kein Melden
    await noOverflow(p);
    await shot(p, `${label}-a02-profil-angebote`);
  });

  await check(`${label}: Inhaberin legt ein Angebot an (Fehlerfall, Entwurf, Veröffentlichen)`, async () => {
    const p = await newPage(vp);
    await login(p, 'ines@example.org', `/organisation/${BOOKS}/verwaltung?tab=angebote`);
    await p.waitForSelector('main h1:has-text("Buchhandlung am Markt")');
    await loaded(p);
    await p.waitForSelector('.request-row:has-text("Signierstunde")');
    await shot(p, `${label}-a03-verwaltung-angebote`);
    await p.click('button:has-text("Neues Angebot")');
    await p.waitForSelector('form[data-submit=of-save]');
    await p.click('form[data-submit=of-save] button[type=submit]');
    await p.waitForSelector('[aria-invalid="true"]');
    assert.ok(await p.locator('.field__error').count() >= 2);
    await shot(p, `${label}-a04-angebot-fehler`);
    await p.selectOption('#type', 'aktion');
    await p.fill('#title', `Lesenacht ${label}`);
    await p.fill('#priceNote', 'Eintritt frei');
    await p.fill('#description', 'Eine Nacht lang lesen, vorlesen und über Bücher sprechen – mit Tee und Gebäck im Lesecafé.');
    await p.fill('#validUntil', '2027-01-15');
    await p.click('form[data-submit=of-save] button[type=submit]');
    await toastText(p, /Entwurf gespeichert/);
    await p.waitForSelector(`.request-row:has-text("Lesenacht ${label}")`);
    await p.click(`.request-row:has-text("Lesenacht ${label}") button:has-text("Veröffentlichen")`);
    await confirm(p, 'Veröffentlichen');
    await toastText(p, /veröffentlicht/);
    await p.waitForSelector(`.request-row:has-text("Lesenacht ${label}") .badge:has-text("Veröffentlicht")`);
    await noOverflow(p);
    // öffentlich sichtbar
    await p.goto(`${BASE}#/vor-ort?typ=angebote&q=Lesenacht`);
    await p.waitForSelector(`.offer-card:has-text("Lesenacht ${label}")`);
  });

  await check(`${label}: Redaktion legt Entwurf an, darf nicht veröffentlichen, sieht keine Einnahmen`, async () => {
    const p = await newPage(vp);
    await login(p, 'tom@example.org', `/organisation/${HIKERS}/verwaltung?tab=angebote`);
    await p.waitForSelector('main h1:has-text("Wanderfreunde")');
    await loaded(p);
    assert.equal(await p.locator('nav.tabs a:has-text("Einnahmen")').count(), 0);
    await p.click('button:has-text("Neues Angebot")');
    await p.selectOption('#type', 'dienstleistung');
    await p.fill('#title', `Geführte Runde ${label}`);
    await p.fill('#description', 'Wir führen Gruppen auf Anfrage durch den Stadtwald, etwa zwei Stunden, gemütliches Tempo.');
    await p.click('form[data-submit=of-save] button[type=submit]');
    await p.waitForSelector(`.request-row:has-text("Geführte Runde ${label}")`);
    assert.equal(await p.locator(`.request-row:has-text("Geführte Runde ${label}") button:has-text("Veröffentlichen")`).count(), 0);
    const r = await p.request.get(`${BASE}api/organizations/${HIKERS}/finance`);
    assert.equal(r.status(), 404);
  });

  await check(`${label}: Einnahmen – ehrlicher Hinweis und Beispielrechnung`, async () => {
    const p = await newPage(vp);
    await login(p, 'ines@example.org', `/organisation/${BOOKS}/verwaltung?tab=einnahmen`);
    await p.waitForSelector('text=Bezahlen über CIRUNO ist noch nicht freigeschaltet');
    await p.fill('#fin-amount', '20,00');
    await p.click('form[data-submit=fin-quote] button[type=submit]');
    await p.waitForSelector('[data-quote]:has-text("noch keine Gebühr")');
    await noOverflow(p);
    await shot(p, `${label}-a05-einnahmen`);
  });

  if (label === 'desktop') {
    await check('desktop: Team legt eine Gebühr fest, Beispielrechnung der Organisation ändert sich', async () => {
      const t = await newPage(vp);
      await login(t, 'team@example.org', '/team/gebuehren');
      await t.waitForSelector('form[data-submit=fee-save]');
      await t.click('form[data-submit=fee-save] button[type=submit]'); // ohne Werte und Begründung
      await t.waitForSelector('.field__error');
      await t.selectOption('#txType', 'ticket');
      await t.fill('#percent', '5');
      await t.selectOption('#payer', 'recipient');
      await t.fill('#note', 'Testwert für die Beispielrechnung im Browser-Test');
      await t.click('form[data-submit=fee-save] button[type=submit]');
      await toastText(t, /gilt jetzt/);
      await t.waitForSelector('.request-row:has-text("Tickets") .badge:has-text("gilt")');
      await shot(t, 'desktop-a06-team-gebuehren');
      const p = await newPage(vp);
      await login(p, 'ines@example.org', `/organisation/${BOOKS}/verwaltung?tab=einnahmen`);
      await p.fill('#fin-amount', '20,00');
      await p.click('form[data-submit=fin-quote] button[type=submit]');
      await p.waitForSelector('[data-quote]:has-text("19,00 €")');
      assert.ok(await p.locator('[data-quote]:has-text("1,00 €")').count());
      await shot(p, 'desktop-a07-einnahmen-rechnung');
    });
  }

  await check(`${label}: Verein gründet eigene Community, Unternehmen ohne Freigabe nicht`, async () => {
    const p = await newPage(vp);
    await login(p, 'gerd@example.org', `/organisation/${HIKERS}/verwaltung?tab=communities`);
    await p.waitForSelector('h2:has-text("Eigene Communities")');
    await p.click('a:has-text("Community für die Organisation gründen")');
    await p.waitForSelector('form[data-submit=c-create]');
    await p.waitForSelector('text=Betrieben von Wanderfreunde');
    await p.fill('#name', `Wanderfotos ${label}`);
    await p.fill('#description', 'Wir teilen Fotos von unseren Wanderungen und verabreden gemeinsame Fototouren.');
    await p.selectOption('#category', 'natur');
    await p.locator('input[name=visibility][value=public]').check({ force: true });
    await p.locator('input[name=joinPolicy][value=open]').check({ force: true });
    await p.click('form[data-submit=c-create] button[type=submit]');
    await p.waitForFunction(() => location.hash.includes('tab=verwaltung'));
    const slug = decodeURIComponent((await p.evaluate(() => location.hash)).match(/community\/([^?]+)/)[1]);
    await p.goto(`${BASE}#/community/${slug}`);
    await p.waitForSelector('dt:has-text("Betrieben von")');
    assert.ok(await p.locator('dd a:has-text("Wanderfreunde")').count());
    await noOverflow(p);
    await shot(p, `${label}-a08-community-betrieben`);
    // Unternehmen: Hinweis statt Knopf
    const q = await newPage(vp);
    await login(q, 'ines@example.org', `/organisation/${BOOKS}/verwaltung?tab=communities`);
    await q.waitForSelector('text=Gründen noch nicht möglich');
    assert.equal(await q.locator('a:has-text("Community für die Organisation gründen")').count(), 0);
  });

  await check(`${label}: Angemeldete Person meldet ein Angebot`, async () => {
    const p = await newPage(vp);
    await login(p, 'monika@example.org', '/vor-ort?typ=angebote&q=Schwimmkurse');
    await p.waitForSelector('.offer-card:has-text("Schwimmkurse")');
    await p.click('.offer-card:has-text("Schwimmkurse") button:has-text("Angebot melden")');
    await p.waitForSelector('dialog[open]:has-text("Angebot melden")');
    await dlgButton(p, 'Meldung senden');
    await toastText(p, /Danke|schon gemeldet/);
  });
}

await finish();
