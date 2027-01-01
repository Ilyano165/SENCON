// Browser-Tests Community- und Social-System, mobil und Desktop: Communities entdecken (auch ohne Anmeldung),
// beitreten, Beitrag mit Bild veröffentlichen, kommentieren, antworten, liken, speichern, Feed aus eigenen
// Communities, melden, Moderation in der Community entscheidet, private Inhalte bleiben verborgen,
// Regeln für Beiträge. Nichts wird verschickt.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { BASE, newPage, devCode, finish, check, VIEWPORTS, shot, noOverflow } from './e2e-harness.mjs';
import { ROOT } from '../server/config.js';

const WF = 'wanderfreunde-musterstadt';
async function loginWith(page, email, ziel) {
  await page.goto(`${BASE}#/login?ziel=${encodeURIComponent(ziel)}`);
  await page.waitForSelector('#contact');
  await page.fill('#contact', email);
  await page.click('form[data-submit=contact] button[type=submit]');
  await page.waitForSelector('#code');
  await page.fill('#code', await devCode(page, email));
  await page.click('form[data-submit=code] button[type=submit]');
  await page.waitForFunction((z) => location.hash.startsWith(`#${z}`), ziel);
}
const openMenu = async (p, post) => { await p.locator(`${post} .post__menu > summary`).click(); };

// Je Ansicht andere Personen, damit beide Durchläufe dieselbe Test-Datenbank nutzen können
const CAST = {
  mobil: { author: 'werner@example.org', reporter: 'hanne@example.org', joiner: 'tom@example.org', text: 'Wer hat Lust, am Samstag den Rundweg am Mühlbach zu gehen? Ich bringe Tee mit.', photo: 'waldbruecke.jpg' },
  desktop: { author: 'hanne@example.org', reporter: 'werner@example.org', joiner: 'ines@example.org', text: 'Die Brücke am Stadtwald ist wieder offen. Foto von heute Morgen.', photo: 'wald.jpg' },
};

for (const [label, vp] of VIEWPORTS) {
  const cast = CAST[label];

  await check(`${label}: Entdecken ohne Anmeldung, öffentliche Beiträge lesbar, Liken erst als Mitglied`, async () => {
    const p = await newPage(vp);
    await p.goto(`${BASE}#/communities?ansicht=entdecken`);
    await p.waitForSelector('.community-card');
    await p.waitForSelector('h2:has-text("Neu auf CIRUNO")');
    await noOverflow(p); await shot(p, `${label}-s01-entdecken`);
    await p.goto(`${BASE}#/community/${WF}?tab=beitraege`);
    await p.waitForSelector('.post');
    assert.ok(await p.locator('.post__act[data-action=p-like]').first().isDisabled(), 'Liken ohne Anmeldung möglich');
    assert.equal(await p.locator('.composer-start').count(), 0, 'Schreiben ohne Mitgliedschaft angeboten');
    // Private Community: kein Beitrags-Reiter, API verweigert
    await p.goto(`${BASE}#/community/offener-chor-suedstadt`);
    await p.waitForSelector('.community-head h1');
    assert.equal(await p.locator('.tab', { hasText: 'Beiträge' }).count(), 0);
    const r = await p.request.get(`${BASE}api/communities/c-chor/posts`);
    assert.equal(r.status(), 403);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Beitreten, danach erscheint die Community im Feed`, async () => {
    const p = await newPage(vp);
    await loginWith(p, cast.joiner, `/community/${WF}`);
    await p.waitForSelector('[data-action=c-join]');
    await p.click('[data-action=c-join]');
    await p.waitForSelector('.community-head .badge--success');
    await p.goto(`${BASE}#/communities`);
    await p.waitForSelector('.feed-col .post');
    assert.match(await p.locator('.feed-col .post').first().textContent(), /Wanderfreunde Musterstadt/);
    await noOverflow(p);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Beitrag mit Bild veröffentlichen`, async () => {
    const p = await newPage(vp);
    await loginWith(p, cast.author, `/community/${WF}?tab=beitraege`);
    await p.click('[data-action=p-compose-open]');
    await p.waitForLoadState('networkidle');
    await p.fill('#pbody', cast.text);
    await p.setInputFiles('input[data-change=p-upload]', join(ROOT, 'assets/img', cast.photo));
    await p.waitForSelector('.upload-item img');
    assert.equal(await p.inputValue('#pbody'), cast.text, 'Entwurf nach dem Hochladen verloren');
    await p.fill('#alt-0', 'Holzbrücke im Wald');
    await p.locator('form[data-submit=p-compose]').scrollIntoViewIfNeeded();
    await shot(p, `${label}-s02-verfassen`);
    await p.click('form[data-submit=p-compose] button[type=submit]');
    await p.waitForSelector(`.post:has-text("${cast.text.slice(0, 30)}") .post__img img`);
    const alt = await p.locator(`.post:has-text("${cast.text.slice(0, 30)}") .post__img img`).getAttribute('alt');
    assert.equal(alt, 'Holzbrücke im Wald');
    // Bild wird ausgeliefert
    const src = await p.locator(`.post:has-text("${cast.text.slice(0, 30)}") .post__img img`).getAttribute('src');
    const img = await p.request.get(new URL(src, BASE).href);
    assert.equal(img.status(), 200); assert.match(img.headers()['content-type'], /image\/jpeg/);
    await p.locator(`.post:has-text("${cast.text.slice(0, 30)}")`).scrollIntoViewIfNeeded();
    await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
    await noOverflow(p); await shot(p, `${label}-s03-beitrag`);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Kommentieren, antworten, liken, speichern`, async () => {
    const p = await newPage(vp);
    await loginWith(p, cast.reporter, `/community/${WF}?tab=beitraege`);
    const post = `.post:has-text("${cast.text.slice(0, 30)}")`;
    await p.waitForSelector(post);
    await p.click(`${post} [data-action=p-like]`);
    await p.waitForSelector(`${post} [data-action=p-like].is-on`);
    assert.equal((await p.locator(`${post} [data-action=p-like]`).textContent()).match(/\d+/)[0], '1');
    // Doppelklick zählt nicht doppelt
    await p.click(`${post} [data-action=p-like]`); await p.waitForSelector(`${post} [data-action=p-like]:not(.is-on)`);
    await p.click(`${post} [data-action=p-like]`); await p.waitForSelector(`${post} [data-action=p-like].is-on`);
    assert.equal((await p.locator(`${post} [data-action=p-like]`).textContent()).match(/\d+/)[0], '1');
    await p.click(`${post} [data-action=p-comments]`);
    await p.waitForLoadState('networkidle');
    await p.waitForSelector(`${post} form[data-submit=cm-add] textarea`);
    await p.fill(`${post} form[data-submit=cm-add] textarea`, 'Ich bin dabei, um 10 Uhr am Parkplatz?');
    await p.click(`${post} form[data-submit=cm-add] button[type=submit]`);
    await p.waitForSelector(`${post} .comment:has-text("um 10 Uhr am Parkplatz")`);
    await p.click(`${post} .comment [data-action=cm-reply]`);
    await p.waitForLoadState('networkidle');
    await p.fill(`${post} form[data-parent]:not([data-parent=""]) textarea`, 'Oder lieber 10:30?');
    await p.click(`${post} form[data-parent]:not([data-parent=""]) button[type=submit]`);
    await p.waitForSelector(`${post} .comment--reply:has-text("Oder lieber 10:30?")`);
    await p.click(`${post} [data-action=p-save]`);
    await p.waitForSelector(`${post} [data-action=p-save].is-on`);
    await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
    await shot(p, `${label}-s04-kommentare`);
    await p.goto(`${BASE}#/communities?ansicht=gespeichert`);
    await p.waitForSelector(post);
    await noOverflow(p);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Melden, Moderation der Community entfernt den Beitrag`, async () => {
    const r = await newPage(vp);
    await loginWith(r, cast.reporter, `/community/${WF}?tab=beitraege`);
    const post = `.post:has-text("${cast.text.slice(0, 30)}")`;
    await r.waitForSelector(post);
    await openMenu(r, post);
    await r.click(`${post} .post__menu-list [data-action=p-report]`);
    await r.locator('dialog input[name=reason][value=spam]').check({ force: true });
    await r.fill('dialog #rdetails', 'Test: bitte prüfen.');
    await r.click('dialog [data-dlg=ok]');
    await r.waitForSelector('.toast');
    await r.context().close();

    const m = await newPage(vp);
    await loginWith(m, 'gerd@example.org', `/community/${WF}?tab=verwaltung`);
    await m.waitForSelector(`.report-row:has-text("${cast.text.slice(0, 30)}")`);
    const reporterName = cast.reporter.split('@')[0].replace(/^./, (x) => x.toUpperCase());
    assert.doesNotMatch(await m.locator(`.report-row:has-text("${cast.text.slice(0, 30)}")`).textContent(), new RegExp(reporterName), 'Meldende Person sichtbar');
    await shot(m, `${label}-s05-meldungen`);
    await m.click(`.report-row:has-text("${cast.text.slice(0, 30)}") [data-action=c-report-decide][data-decision=remove]`);
    await m.click('dialog [data-dlg=ok]');
    await m.waitForSelector('dialog [data-field=rn] .field__error');
    await m.fill('dialog #rnote', 'Werbung ist in dieser Community nicht erlaubt.');
    await m.click('dialog [data-dlg=ok]');
    await m.waitForSelector('text=Entfernt und abgeschlossen.');
    await m.goto(`${BASE}#/community/${WF}?tab=beitraege`);
    await m.waitForSelector('.post');
    assert.equal(await m.locator(post).count(), 0, 'entfernter Beitrag noch sichtbar');
    assert.deepEqual(m.errors, []);
    await m.context().close();

    // Die Person sieht ihren entfernten Beitrag mit Begründung, andere nicht
    const a = await newPage(vp);
    await loginWith(a, cast.author, `/community/${WF}?tab=beitraege`);
    await a.waitForSelector(`${post}:has-text("Von der Moderation entfernt")`);
    assert.match(await a.locator(post).textContent(), /nicht erlaubt/);
    await a.context().close();
  });

  await check(`${label}: Regeln – nur Administration schreibt, Mitglied sieht den Grund`, async () => {
    const m = await newPage(vp);
    await loginWith(m, 'gerd@example.org', `/community/${WF}?tab=verwaltung`);
    await m.locator('input[name=postPolicy][value=admins]').check({ force: true });
    await m.click('form[data-submit=c-policy] button[type=submit]');
    await m.waitForSelector('text=Regeln gespeichert.');
    await shot(m, `${label}-s06-regeln`);
    const w = await newPage(vp);
    await loginWith(w, cast.author, `/community/${WF}?tab=beitraege`);
    await w.waitForSelector('.post');
    assert.equal(await w.locator('.composer-start').count(), 0, 'Schreiben trotz Regel angeboten');
    const res = await w.request.post(`${BASE}api/communities/c-wanderfreunde/posts`, { data: { body: 'Versuch trotz Regel' } });
    assert.equal(res.status(), 403); assert.notEqual((await res.json()).error, 'bad_origin');
    // Zurückstellen
    await m.locator('input[name=postPolicy][value=members]').check({ force: true });
    await m.click('form[data-submit=c-policy] button[type=submit]');
    await m.waitForSelector('text=Regeln gespeichert.');
    assert.deepEqual(w.errors, []); assert.deepEqual(m.errors, []);
    await w.context().close(); await m.context().close();
  });
}

// Einmalig (nicht je Ansicht): Gemeinde legt offizielle Community an, Einwohnerin tritt bei und sieht sie
await check('desktop: Gemeinde richtet offizielle Community ein, sie erscheint auf der Gemeindeseite und unter Entdecken', async () => {
  const vp = VIEWPORTS[1][1];
  const k = await newPage(vp);
  await loginWith(k, 'kultur@example.org', '/gemeinde/musterstadt/verwaltung?tab=mitteilungen');
  await k.waitForSelector('[data-action=m-official-create]');
  await shot(k, 'desktop-s07-gemeinde-offiziell');
  await k.click('[data-action=m-official-create]');
  await k.waitForFunction(() => location.hash.startsWith('#/community/'));
  await k.waitForSelector('.community-head h1');
  assert.match(await k.locator('.community-head').textContent(), /Offiziell/);
  await k.click('[data-action=p-compose-open]');
  await k.waitForLoadState('networkidle');
  await k.fill('#pbody', 'Der Weihnachtsmarkt beginnt am Freitag um 16 Uhr auf dem Marktplatz.');
  await k.click('form[data-submit=p-compose] button[type=submit]');
  await k.waitForSelector('.post:has-text("Weihnachtsmarkt beginnt")');
  assert.deepEqual(k.errors, []);
  await k.context().close();
  const m = await newPage(VIEWPORTS[0][1]);
  await loginWith(m, 'monika@example.org', '/gemeinde/musterstadt');
  await m.waitForSelector('h2:has-text("Offizielle Community")');
  await m.click('.list-item:has-text("Musterstadt")');
  await m.waitForSelector('[data-action=c-join]');
  await m.click('[data-action=c-join]');
  await m.waitForSelector('.post:has-text("Weihnachtsmarkt beginnt")');
  assert.equal(await m.locator('.composer-start').count(), 0, 'Einwohnerin kann in der offiziellen Community Beiträge schreiben');
  await noOverflow(m); await shot(m, 'mobil-s08-offizielle-community');
  await m.goto(`${BASE}#/communities?ansicht=entdecken`);
  await m.waitForSelector('h2:has-text("Offizielle Gemeinde-Communities")');
  assert.deepEqual(m.errors, []);
  await m.context().close();
});

await finish();
