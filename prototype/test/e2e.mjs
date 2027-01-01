// Browser-Test des Buchungsablaufs (Playwright, Chromium), mobil und Desktop.
//
//   npm run test:e2e                      (braucht Playwright: global installiert oder im Projekt)
//   SHOTS=/pfad npm run test:e2e          (speichert zusätzlich Screenshots)
import assert from 'node:assert/strict';
import { BASE, VIEWPORTS, check, newPage, devCode, shot, noOverflow, h1, finish } from './e2e-harness.mjs';

for (const [label, vp] of VIEWPORTS) {
  console.log(`\n${label} (${vp.width} px)`);
  const page = await newPage(vp);
  const email = `e2e-${label}@example.org`;
  let bookingUrl = '';

  await check(`${label}: 1–2 App startet, Aktivitäten aus der Datenbank`, async () => {
    await page.goto(`${BASE}#/entdecken`);
    await page.waitForSelector('#results');
    assert.equal((await h1(page)).trim(), 'Aktivitäten entdecken');
    const n = Number(await page.locator('.results-head [role=status] strong').textContent());
    assert.equal(n, 13, 'erwartet 13 öffentliche Aktivitäten');
    const text = await page.locator('main').textContent();
    assert.ok(!text.includes('Boule im Stadtpark'), 'Aktivität in Prüfung darf nicht öffentlich erscheinen');
    await noOverflow(page);
    await shot(page, `${label}-01-entdecken`);
  });

  await check(`${label}: Filter wirkt auf die geladenen Daten`, async () => {
    await page.evaluate(async () => { const { store } = await import('/src/data/store.js'); store.update((s) => { s.search.interests = ['musik']; }); window.dispatchEvent(new HashChangeEvent('hashchange')); });
    const n = Number(await page.locator('.results-head [role=status] strong').textContent());
    assert.ok(n >= 1 && n < 13, `Filter Musik ergab ${n}`);
    assert.ok((await page.locator('main').textContent()).includes('Offenes Singen'));
    await page.evaluate(async () => { const { store } = await import('/src/data/store.js'); store.update((s) => { s.search.interests = []; }); window.dispatchEvent(new HashChangeEvent('hashchange')); });
  });

  await check(`${label}: 3 Aktivität öffnen, Erwartungskarte vollständig`, async () => {
    await page.goto(`${BASE}#/aktivitaet/a1`);
    await page.waitForSelector('main h1');
    assert.match(await h1(page), /Spaziergang mit Kaffee/);
    const t = await page.locator('main').textContent();
    for (const s of ['Kiosk am Waldparkplatz', 'Gerd', 'Helga']) assert.ok(t.includes(s), `fehlt: ${s}`);
    await noOverflow(page);
    await shot(page, `${label}-02-aktivitaet`);
  });

  await check(`${label}: nicht öffentliche Aktivität ist direkt nicht erreichbar`, async () => {
    const r = await page.request.get(`${BASE}api/activities/a14`);
    assert.equal(r.status(), 404);
  });

  await check(`${label}: 4 Registrierung mit Fehlerzuständen`, async () => {
    await page.goto(`${BASE}#/aktivitaet/a1`);
    await page.locator('main a.btn', { hasText: 'Ich komme' }).first().click();
    await page.waitForSelector('#contact');
    await page.click('form[data-submit=contact] button[type=submit]');
    assert.match(await page.locator('.field__error').first().textContent(), /Bitte geben Sie/);
    await page.fill('#contact', '0221 1234567');
    await page.click('form[data-submit=contact] button[type=submit]');
    assert.match(await page.locator('.field__error').first().textContent(), /Festnetznummer/);
    await page.fill('#contact', email);
    await shot(page, `${label}-03-kontakt`);
    await page.click('form[data-submit=contact] button[type=submit]');
    await page.waitForSelector('#code');
    await page.waitForFunction(() => /\d{6}/.test(document.querySelector('[data-dev-code]')?.textContent || ''));
    assert.match(await page.locator('.sim-panel__title').textContent(), /Entwicklungsumgebung/);
    await shot(page, `${label}-04-code-entwicklung`);
    await page.fill('#code', '000000');
    await page.click('form[data-submit=code] button[type=submit]');
    await page.waitForSelector('.field__error');
    assert.match(await page.locator('.field__error').first().textContent(), /Noch 4 Versuche/);
    const code = await devCode(page, email);
    await page.fill('#code', code);
    await page.click('form[data-submit=code] button[type=submit]');
    await page.waitForSelector('#firstName');
    await page.click('form[data-submit=about] button[type=submit]');
    assert.ok(await page.locator('[aria-invalid="true"]').count() >= 1, 'Pflichtfelder ohne Fehler');
    await page.fill('#firstName', label === 'mobil' ? 'Erika' : 'Hanne');
    await page.fill('#plz', '54321');
    await page.locator('input[name=rules]').check({ force: true });
    await page.click('form[data-submit=about] button[type=submit]');
    await page.waitForSelector('form[data-submit=register]');
  });

  await check(`${label}: 5 Buchung wird gespeichert`, async () => {
    await page.locator('form[data-submit=register] label', { hasText: '1 Person' }).click();
    await page.fill('#question', 'Gibt es unterwegs eine Bank zum Ausruhen?');
    await shot(page, `${label}-05-anmeldung`);
    await page.click('form[data-submit=register] button[type=submit]');
    await page.waitForURL(/#\/termin\/[^?]+\?neu=1/);
    bookingUrl = page.url().replace('?neu=1', '');
    await page.waitForSelector('.confirm-head');
    await noOverflow(page);
    await shot(page, `${label}-06-bestaetigung`);
  });

  await check(`${label}: 6–7 nach Neuladen ist die Buchung noch da`, async () => {
    await page.goto(bookingUrl);
    await page.reload();
    await page.waitForSelector('main h1');
    const t = await page.locator('main').textContent();
    assert.ok(t.includes('Spaziergang mit Kaffee'), 'Termin nach Reload nicht sichtbar');
    assert.ok(!/nicht gefunden/i.test(t));
  });

  await check(`${label}: 8 Buchung im persönlichen Bereich`, async () => {
    await page.goto(`${BASE}#/termine`);
    await page.waitForSelector('main h1');
    assert.ok((await page.locator('main').textContent()).includes('Spaziergang mit Kaffee'));
    await noOverflow(page);
    await shot(page, `${label}-07-meine-termine`);
  });

  await check(`${label}: 11 doppelte Buchung wird verhindert (Oberfläche und Server)`, async () => {
    await page.goto(`${BASE}#/anmelden/a1/2026-12-12`);
    await page.waitForSelector('main');
    assert.match(await page.locator('main').textContent(), /schon angemeldet/);
    const r = await page.evaluate(async () => (await fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activityId: 'a1', date: '2026-12-12', firstVisit: true, companions: 0 }) })).status);
    assert.equal(r, 409);
  });

  await check(`${label}: 10 Person ohne Gruppe kommt nicht in den Anbieterbereich`, async () => {
    const r = await page.request.get(`${BASE}api/provider/activities`);
    assert.equal(r.status(), 403);
    await page.goto(`${BASE}#/anbieter/aktivitaeten`);
    await page.waitForSelector('main h1');
    assert.match(await h1(page), /Anmelden im Bereich für Gruppen/);
    assert.match(await page.locator('main').textContent(), /gehört zu keiner Gruppe/);
  });

  await check(`${label}: 9 Buchung erscheint im Anbieterbereich (eigene Datenbankzeile)`, async () => {
    const prov = await newPage(vp);
    await prov.goto(`${BASE}#/anbieter/aktivitaet/a1?termin=2026-12-12`);
    await prov.waitForSelector('#contact');
    const r401 = await prov.request.get(`${BASE}api/provider/activities`);
    assert.equal(r401.status(), 401, 'ohne Anmeldung muss 401 kommen');
    await prov.fill('#contact', 'gerd@example.org');
    await prov.click('form[data-submit=contact] button[type=submit]');
    await prov.waitForSelector('#code');
    await prov.fill('#code', await devCode(prov, 'gerd@example.org'));
    await prov.click('form[data-submit=code] button[type=submit]');
    await prov.waitForSelector('.attendee');
    const t = await prov.locator('main').textContent();
    assert.ok(t.includes(label === 'mobil' ? 'Erika' : 'Hanne'), 'neue Anmeldung fehlt in der Teilnehmerliste');
    const api = await prov.evaluate(async () => (await (await fetch('/api/provider/activities/a1/bookings?date=2026-12-12')).json()));
    const people = api.bookings.reduce((n, b) => n + 1 + b.companions, 0);
    assert.equal(api.counts.total, people, 'Zählung weicht von den Datensätzen ab');
    assert.ok(t.includes(`${api.counts.total} Personen`), 'angezeigte Zahl stimmt nicht mit der Datenbank überein');
    await noOverflow(prov);
    await shot(prov, `${label}-08-anbieter-teilnehmerliste`);
    // Abholung bestätigen (wird gespeichert)
    const pick = prov.locator('button[data-action=pickup]').first();
    if (await pick.count()) {
      await pick.click();
      await prov.waitForSelector('.alert--success');
      const again = await prov.evaluate(async () => (await (await fetch('/api/provider/activities/a1/bookings?date=2026-12-12')).json()).pickup);
      assert.ok(again?.confirmedBy, 'Abholung nicht gespeichert');
    }
    // fremde Gruppe: Lesekreis (a4) gehört nicht zu Gerds Gruppe
    const foreign = await prov.evaluate(async () => (await fetch('/api/provider/activities/a4/bookings?date=2026-12-09')).status);
    assert.equal(foreign, 404);
    await prov.goto(`${BASE}#/anbieter/aktivitaeten`);
    await prov.waitForSelector('table');
    await shot(prov, `${label}-09-anbieter-aktivitaeten`);
    assert.deepEqual(prov.errors, []);
    await prov.context().close();
  });

  await check(`${label}: Abmelden vom Termin (Stornierung) wird gespeichert`, async () => {
    await page.goto(bookingUrl);
    await page.waitForSelector('[data-action=cancel]');
    await page.click('[data-action=cancel]');
    await page.click('dialog [data-dlg=yes]');
    await page.waitForURL(/#\/termine/);
    const st = await page.evaluate(async () => (await (await fetch('/api/me/bookings')).json()).bookings.map((b) => b.status));
    assert.deepEqual(st, ['cancelled']);
  });

  await check(`${label}: keine Skriptfehler, keine externen Anfragen`, async () => { assert.deepEqual(page.errors, []); });
  await page.context().close();
}

// 12 Kapazitätsgrenze: Lesekreis a4 am 9.12. hat 4 freie Plätze (12 Plätze, 8 belegt)
console.log('\nKapazität');
async function signupUser(page, email, name) {
  await page.goto(`${BASE}#/anmelden/a4/2026-12-09`);
  await page.waitForSelector('#contact');
  await page.fill('#contact', email);
  await page.click('form[data-submit=contact] button[type=submit]');
  await page.waitForSelector('#code');
  await page.fill('#code', await devCode(page, email));
  await page.click('form[data-submit=code] button[type=submit]');
  await page.waitForSelector('#firstName');
  await page.fill('#firstName', name); await page.fill('#plz', '54321');
  await page.locator('input[name=rules]').check({ force: true });
  await page.click('form[data-submit=about] button[type=submit]');
  await page.waitForSelector('form[data-submit=register]');
}
await check('12 Kapazität: Buchung über die Grenze wird abgelehnt und verständlich erklärt', async () => {
  const a = await newPage({ width: 390, height: 844 });
  const b = await newPage({ width: 390, height: 844 });
  await signupUser(a, 'kap-a@example.org', 'Ilse');
  await signupUser(b, 'kap-b@example.org', 'Karl');
  // A belegt 3 Plätze → 1 frei
  await a.locator('form[data-submit=register] label', { hasText: '2 Personen' }).click();
  await a.click('form[data-submit=register] button[type=submit]');
  await a.waitForURL(/\?neu=1/);
  // B möchte 3 Plätze, die Oberfläche kennt noch den alten Stand → Server lehnt ab
  await b.locator('form[data-submit=register] label', { hasText: '2 Personen' }).click();
  await b.click('form[data-submit=register] button[type=submit]');
  await b.waitForSelector('[data-form-error]');
  assert.match(await b.locator('[data-form-error]').textContent(), /nur noch 1 Platz/);
  await shot(b, 'mobil-10-kapazitaet-fehler');
  // B allein passt noch
  await b.locator('form[data-submit=register] .segmented label', { hasText: 'Nein' }).click();
  await b.click('form[data-submit=register] button[type=submit]');
  await b.waitForURL(/\?neu=1/);
  const occ = (await (await a.request.get(`${BASE}api/activities/a4`)).json()).activity.occs.find((o) => o.date === '2026-12-09');
  assert.equal(occ.total, 12); assert.equal(occ.full, true);
  // Danach ist der Termin ausgebucht
  const c = await newPage({ width: 390, height: 844 });
  await c.goto(`${BASE}#/aktivitaet/a4?termin=2026-12-09`);
  await c.waitForSelector('main h1');
  assert.match(await c.locator('main').textContent(), /ausgebucht/i);
  for (const p of [a, b, c]) { assert.deepEqual(p.errors, []); await p.context().close(); }
});

await check('Server nicht erreichbar: verständliche Meldung mit „Noch einmal versuchen“', async () => {
  const p = await newPage({ width: 390, height: 844 }, 1);
  p.errors = [];
  await p.route('**/api/**', (r) => r.abort());
  await p.goto(`${BASE}#/`);
  await p.waitForSelector('#boot-retry');
  assert.match(await p.locator('main').textContent(), /nicht erreichbar/);
  await shot(p, 'mobil-11-offline');
  await p.context().close();
});

await finish();
