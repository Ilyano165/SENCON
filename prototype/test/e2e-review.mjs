// Browser-Test: Gruppe legt Aktivität an → reicht ein → Team gibt zur Überarbeitung zurück → Gruppe überarbeitet →
// Team gibt frei → Aktivität ist öffentlich → Person bucht → Team setzt aus. Mobil und Desktop.
//
//   npm run test:e2e:review               (braucht Playwright: global installiert oder im Projekt)
//   SHOTS=/pfad npm run test:e2e:review   (speichert zusätzlich Screenshots)
import assert from 'node:assert/strict';
import { BASE, VIEWPORTS, check, newPage, devCode, shot, noOverflow, h1, finish } from './e2e-harness.mjs';

const text = (page) => page.locator('main').textContent();
const submitBtn = 'form[data-submit=step] button[type=submit]';

async function login(page, email, hash) {
  await page.goto(`${BASE}${hash}`);
  await page.waitForSelector('#contact');
  await page.fill('#contact', email);
  await page.click('form[data-submit=contact] button[type=submit]');
  await page.waitForSelector('#code');
  await page.fill('#code', await devCode(page, email));
  await page.click('form[data-submit=code] button[type=submit]');
}
async function next(page, step) {
  await page.click(submitBtn);
  await page.waitForFunction((s) => location.hash.includes(`schritt=${s}`), step);
  await page.waitForSelector(`.stepper [aria-current=step]`);
}
async function teamDecide(page, id, decision, reason) {
  // wie eine Nutzerin: über die Prüfliste zur Aktivität (ein Sprung auf dieselbe Adresse lädt nichts neu)
  await page.goto(`${BASE}#/team/pruefung`);
  await page.waitForSelector('main h1');
  await page.goto(`${BASE}#/team/aktivitaet/${id}`);
  await page.waitForSelector(`[data-decision=${decision}]`);
  await page.click(`[data-decision=${decision}]`);
  if (reason) { await page.fill('dialog #reason', reason); await page.click('dialog [data-dlg=ok]'); }
  else await page.click('dialog [data-dlg=yes]');
  await page.waitForSelector('.toast, [role=status]');
}
const apiGet = (page, path) => page.evaluate(async (p) => { const r = await fetch(p); return { status: r.status, body: await r.json().catch(() => null) }; }, path);

for (const [label, vp] of VIEWPORTS) {
  console.log(`\n${label} (${vp.width} px)`);
  const title = `Boule im Park ${label}`;
  const group = await newPage(vp);
  const team = await newPage(vp);
  let id = '';

  await check(`${label}: 13 Team-Konsole ohne Anmeldung zeigt nur die Anmeldung, API antwortet 401`, async () => {
    await team.goto(`${BASE}#/team/pruefung`);
    await team.waitForSelector('#contact');
    assert.match(await h1(team), /Team-Konsole/);
    assert.equal((await apiGet(team, '/api/team/activities')).status, 401);
    assert.equal((await apiGet(team, '/api/provider/activities')).status, 401);
  });

  await check(`${label}: 1 Gruppe legt eine Aktivität an (Validierung, Entwurf auf dem Server)`, async () => {
    await login(group, 'gerd@example.org', '#/anbieter/neu');
    await group.waitForSelector('#title');
    await group.click(submitBtn);
    await group.waitForSelector('[aria-invalid=true]');
    assert.match(await text(group), /Titel mit mindestens 5 Zeichen/);
    assert.match(await text(group), /Stadtteil/);
    await group.fill('#title', title);
    await group.click('[data-action=cat][data-id=bewegung]');
    await group.fill('#placeName', 'Boulebahn im Stadtpark');
    await group.fill('#address', 'Parkweg 3, 54321 Musterstadt');
    await group.selectOption('#district', 'Südstadt');
    await shot(group, `${label}-r01-wizard-schritt1`);
    await next(group, 2);
    id = new URLSearchParams(group.url().split('?')[1]).get('id');
    assert.ok(id && id.startsWith('a-'), `keine Server-ID in der Adresse (${group.url()})`);
  });

  await check(`${label}: 2 Entwurf bleibt nach Neuladen gespeichert`, async () => {
    await group.fill('#what', 'Wir spielen eine Stunde Boule und trinken danach gemeinsam Tee im Parkcafé.');
    await group.click('[data-action=save-draft]');
    await group.waitForSelector('.toast');
    await group.reload();
    await group.waitForSelector('#what');
    assert.match(await group.inputValue('#what'), /Boule/);
    await group.goto(`${BASE}#/anbieter/aktivitaeten`);
    await group.waitForSelector(`#akt-${id}`);
    assert.match(await group.locator(`#akt-${id}`).textContent(), /Entwurf/);
    const pub = await apiGet(group, '/api/activities');
    assert.ok(!pub.body.activities.some((a) => a.id === id), 'Entwurf ist öffentlich');
    await shot(group, `${label}-r02-liste-entwurf`);
  });

  await check(`${label}: 3 Gruppe füllt alle Schritte aus und reicht ein`, async () => {
    await group.goto(`${BASE}#/anbieter/neu?id=${id}&schritt=2`);
    await group.waitForSelector('#what');
    await group.fill('input[name=st0]', '14:20'); await group.fill('input[name=sx0]', 'Treffen an der Boulebahn, Begrüßung der Neuen');
    await group.fill('input[name=st1]', '14:30'); await group.fill('input[name=sx1]', 'Spiel in kleinen Gruppen');
    await group.locator('input[name=effort][value="1"]').check({ force: true });
    await group.fill('#duration', '90');
    await group.fill('input[name=groupMin]', '6'); await group.fill('input[name=groupMax]', '12');
    await group.fill('#bring', 'Nichts, Kugeln sind da');
    await group.locator('input[name=stepfree][value=ja]').check({ force: true });
    await group.fill('#transit', 'Bus 3, Haltestelle Stadtpark, 100 m');
    await next(group, 3);
    await group.selectOption('#weekday', '4');
    await group.fill('#time', '14:30');
    await group.fill('#firstDate', '2026-12-17');
    await next(group, 4);
    await group.locator('input[name=contact][value=gerd]').check({ force: true });
    await group.locator('input[name=deputy][value=helga]').check({ force: true });
    await group.fill('#meetLabel', 'Eingang Boulebahn');
    await group.fill('#meetText', 'Am Holztor neben dem Parkcafé');
    await group.locator('input[name=promise]').check({ force: true });
    await shot(group, `${label}-r03-wizard-schritt4`);
    await next(group, 5);
    await shot(group, `${label}-r04-wizard-vorschau`);
    await group.click(submitBtn);
    await group.waitForFunction(() => location.hash.startsWith('#/anbieter/aktivitaeten'));
    await group.waitForSelector(`#akt-${id}`);
    assert.match(await group.locator(`#akt-${id}`).textContent(), /Eingereicht/);
    await noOverflow(group);
    await shot(group, `${label}-r05-liste-eingereicht`);
  });

  await check(`${label}: 9 eingereichte Aktivität bleibt öffentlich unsichtbar`, async () => {
    const pub = await newPage(vp);
    await pub.goto(`${BASE}#/aktivitaet/${id}`);
    await pub.waitForSelector('main h1');
    assert.doesNotMatch(await h1(pub), new RegExp(title));
    assert.equal((await apiGet(pub, `/api/activities/${id}`)).status, 404);
    await pub.context().close();
  });

  await check(`${label}: 12 Gruppe kommt nicht in die Team-Konsole (Oberfläche und Server)`, async () => {
    assert.equal((await apiGet(group, '/api/team/activities')).status, 403);
    await group.goto(`${BASE}#/team/pruefung`);
    await group.waitForSelector('main h1');
    assert.match(await text(group), /keinen Zugang zur Team-Konsole/);
  });

  await check(`${label}: 4–5 Team sieht die Einreichung und gibt sie zur Überarbeitung zurück`, async () => {
    await login(team, 'team@example.org', '#/team/pruefung');
    await team.waitForSelector('.queue-item');
    assert.match(await text(team), new RegExp(title));
    await shot(team, `${label}-r06-team-warteschlange`);
    await team.goto(`${BASE}#/team/aktivitaet/${id}`);
    await team.waitForSelector('.checklist');
    await shot(team, `${label}-r07-team-pruefung`);
    await teamDecide(team, id, 'request_changes', 'Bitte ergänzen Sie, ob es bei Regen eine Ausweichmöglichkeit gibt.');
    await team.waitForSelector('main h1');
    assert.match(await text(team), /Überarbeitung/);
    await shot(team, `${label}-r08-team-zurueckgegeben`);
  });

  await check(`${label}: 6 Gruppe sieht die Begründung, überarbeitet und reicht erneut ein`, async () => {
    await group.goto(`${BASE}#/anbieter/aktivitaeten`);
    await group.waitForSelector(`#akt-${id}`);
    // Die Liste zeigt zuerst den gespeicherten Stand und frischt im Hintergrund auf: auf die Entscheidung des Teams warten
    await group.waitForFunction((sel) => /Überarbeitung nötig/.test(document.querySelector(sel)?.textContent || ''), `#akt-${id}`, { timeout: 10000 }).catch(() => {});
    const item = await group.locator(`#akt-${id}`).textContent();
    assert.match(item, /Überarbeitung nötig/);
    assert.match(item, /Ausweichmöglichkeit/);
    await shot(group, `${label}-r09-liste-ueberarbeitung`);
    await group.locator(`#akt-${id} a`, { hasText: 'Überarbeiten' }).click();
    await group.waitForSelector('#title');
    assert.match(await text(group), /bittet um diese Änderungen/);
    await next(group, 2);
    await group.locator('input[name=outdoor]').check({ force: true });
    await group.fill('#weather', 'Bei Regen spielen wir in der Halle am Parkweg 5.');
    await next(group, 3); await next(group, 4); await next(group, 5);
    await group.click(submitBtn);
    await group.waitForSelector(`#akt-${id}`);
    assert.match(await group.locator(`#akt-${id}`).textContent(), /Eingereicht/);
  });

  await check(`${label}: 7–8 Team gibt frei, Aktivität erscheint öffentlich`, async () => {
    await teamDecide(team, id, 'approve');
    await team.waitForFunction(() => document.querySelector('.history')?.textContent.includes('Freigegeben'));
    assert.match(await text(team), /Veröffentlicht/);
    const pub = await newPage(vp);
    await pub.goto(`${BASE}#/aktivitaet/${id}`);
    await pub.waitForSelector('main h1');
    assert.match(await h1(pub), new RegExp(title));
    assert.match(await text(pub), /Halle am Parkweg 5/);
    await noOverflow(pub);
    await shot(pub, `${label}-r10-oeffentlich`);
    await pub.context().close();
  });

  await check(`${label}: Person bucht die freigegebene Aktivität`, async () => {
    const person = await newPage(vp);
    const email = `review-${label}@example.org`;
    await person.goto(`${BASE}#/anmelden/${id}/2026-12-17`);
    await person.waitForSelector('#contact');
    await person.fill('#contact', email);
    await person.click('form[data-submit=contact] button[type=submit]');
    await person.waitForSelector('#code');
    await person.fill('#code', await devCode(person, email));
    await person.click('form[data-submit=code] button[type=submit]');
    await person.waitForSelector('#firstName');
    await person.fill('#firstName', 'Rosa'); await person.fill('#plz', '54321');
    await person.locator('input[name=rules]').check({ force: true });
    await person.click('form[data-submit=about] button[type=submit]');
    await person.waitForSelector('form[data-submit=register]');
    await person.click('form[data-submit=register] button[type=submit]');
    await person.waitForFunction(() => location.hash.startsWith('#/termin/'));
    const mine = await apiGet(person, '/api/me/bookings');
    assert.ok(mine.body.bookings.some((b) => b.actId === id && b.date === '2026-12-17'), 'Buchung fehlt in der Datenbank');
    assert.deepEqual(person.errors, []);
    group.personPage = person;
  });

  await check(`${label}: 14 Team setzt aus: nicht mehr öffentlich, keine neuen Buchungen, bestehende bleiben`, async () => {
    await teamDecide(team, id, 'suspend', 'Rückmeldung einer Teilnehmerin wird geklärt.');
    const person = group.personPage;
    const mine = await apiGet(person, '/api/me/bookings');
    const b = mine.body.bookings.find((x) => x.actId === id);
    assert.equal(b?.status, 'active', 'bestehende Buchung ist verschwunden');
    assert.equal(mine.body.activities.find((a) => a.id === id)?.notice, 'suspended');
    const other = await newPage(vp);
    assert.equal((await other.request.get(`${BASE}api/activities/${id}`)).status(), 404);
    await other.context().close();
    await person.goto(`${BASE}#/termine`);
    await person.waitForSelector('main h1');
    await shot(person, `${label}-r11-person-termine-ausgesetzt`);
    await person.context().close();
  });

  await check(`${label}: Verlauf in der Team-Konsole vollständig`, async () => {
    await team.goto(`${BASE}#/team/pruefung`);
    await team.waitForSelector('main h1');
    await team.goto(`${BASE}#/team/aktivitaet/${id}`);
    await team.waitForFunction(() => document.querySelector('.history')?.textContent.includes('Ausgesetzt'));
    await team.waitForSelector('.history');
    const t = await team.locator('.history').textContent();
    for (const w of ['Angelegt', 'Eingereicht', 'Zur Überarbeitung zurückgegeben', 'Freigegeben', 'Ausgesetzt']) assert.ok(t.includes(w), `Verlauf ohne „${w}“`);
    await noOverflow(team);
    await shot(team, `${label}-r12-team-verlauf`);
  });

  await check(`${label}: keine Skriptfehler, keine externen Anfragen`, async () => {
    assert.deepEqual(group.errors, []);
    assert.deepEqual(team.errors, []);
  });
  await group.context().close();
  await team.context().close();
}

await finish();
