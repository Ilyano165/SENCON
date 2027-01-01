// Browser-Test Gemeindebereich, mobil und Desktop. Echter Server mit frischer Test-Datenbank; nichts wird verschickt.
// Ablauf: Vor Ort entdecken → Gemeindeseite → Person folgt → Inhaberin schreibt Mitteilung (mit Fehlerfall) und veröffentlicht →
// Person sieht sie im Postfach und unter „Meine Gemeinden“ → Organisation fragt Gemeinde an → Gemeinde nimmt an → Organisation
// erscheint auf der Gemeindeseite → Team legt neue Gemeinde an → neue Inhaberin nimmt Einladung an, lädt Logo hoch, veröffentlicht →
// Gemeinde legt Veranstaltung an (Assistent mit vorausgewähltem Gemeinde-Konto) → Team gibt frei → Gemeinde veröffentlicht →
// erscheint öffentlich auf der Gemeindeseite.
// Gegenproben: Redaktion ohne Verwaltungsreiter, fremde Gemeinde ohne Zugang, Person im Team-Bereich, API ohne Anmeldung.
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { BASE, VIEWPORTS, check as baseCheck, newPage as basePage, devCode, shot, noOverflow, h1, finish } from './e2e-harness.mjs';

const open = [];
const newPage = async (vp) => { const p = await basePage(vp); open.push(p); return p; };
const check = (name, fn) => baseCheck(name, async () => {
  try { await fn(); for (const p of open) assert.deepEqual(p.errors, [], `Fehler im Browser: ${p.errors.join(' | ')}`); } catch (e) {
    for (const p of open) { try { if (!p.isClosed()) console.log(`       @ ${p.url().replace(BASE, '/')} :: ${(await p.locator('main').innerText({ timeout: 1000 })).slice(0, 240).replace(/\s+/g, ' ')}`); } catch { /* geschlossen */ } }
    console.log(`       ${e.message.split('\n').slice(0, 3).join(' / ')}`);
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
async function confirm(p, label) { await p.click(`dialog[open] .dialog__foot button:has-text("${label}")`); await p.waitForSelector('dialog[open]', { state: 'detached' }); }
async function toastText(p, re) { await p.waitForFunction((s) => [...document.querySelectorAll('.toast')].some((t) => new RegExp(s).test(t.textContent)), re.source); }

/** Kleines gültiges PNG (48×48, einfarbig) für den Upload-Test */
function png(size = 48) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: size }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, 0x30)])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const [label, vp] of VIEWPORTS) {
  const person = `einwohnerin-${label}@example.org`;
  const postTitle = `Wochenmarkt zieht um (${label})`;
  const org = label === 'mobil' ? { email: 'gerd@example.org', name: 'Wanderfreunde' } : { email: 'sabine@example.org', name: 'Stadtteilzentrum' };
  const newTown = label === 'mobil' ? 'Testdorf am See' : 'Neustadt im Tal';
  const newOwner = `buergermeisterei-${label}@example.org`;

  await check(`${label}: Vor Ort entdecken ohne Konto, Filter, Gemeindeseite`, async () => {
    const p = await newPage(vp);
    await p.goto(`${BASE}#/entdecken`);
    await p.click('.view-switch a:has-text("Vor Ort")');
    await p.waitForSelector('.muni-card'); await loaded(p);
    assert.match(await h1(p), /Vor Ort entdecken/);
    const text = await p.locator('main').innerText();
    for (const s of ['Veranstaltungen', 'Gemeinden', 'Mitteilungen der Gemeinden', 'Vereine, Unternehmen und Einrichtungen', 'Communities']) assert.ok(text.includes(s), `Bereich fehlt: ${s}`);
    assert.ok(!/Neujahrsempfang|Entwurf/.test(text), 'Entwurf öffentlich sichtbar');
    await noOverflow(p); await shot(p, `${label}-g01-vor-ort`);
    // Filter: nur Organisationen in Beispielhausen → dort ist anfangs keine Organisation verknüpft
    await p.selectOption('#dort', 'beispielhausen');
    await p.waitForFunction(() => location.hash.includes('ort=beispielhausen') && document.querySelector('#dort')?.value === 'beispielhausen' && !document.querySelector('[data-loading]'));
    await p.click('.chip:has-text("Gemeinden")');
    await p.waitForSelector('.chip.is-active:has-text("Gemeinden")'); await loaded(p); await p.waitForSelector('.muni-card');
    assert.equal(await p.locator('.muni-card').count(), 1);
    assert.match(await p.locator('.muni-card').innerText(), /Beispielhausen/);
    // Suche ohne Treffer
    await p.fill('#dq', 'xyzunbekannt'); await p.click('form[data-submit=d-search] button[type=submit]');
    await p.waitForFunction(() => location.hash.includes('q=xyzunbekannt'));
    await p.waitForSelector('.empty__title:has-text("Nichts gefunden")');
    // Gemeindeseite
    await p.goto(`${BASE}#/gemeinden`); await p.waitForSelector('.muni-card');
    await p.click('.muni-card:has-text("Musterstadt")');
    await p.waitForSelector('.muni-head'); await loaded(p);
    assert.match(await h1(p), /Musterstadt/);
    assert.equal(await p.locator('a:has-text("Anmelden und folgen")').count(), 1);
    const main = await p.locator('main').innerText();
    assert.ok(main.includes('buergerbuero@musterstadt.example'), 'offizieller Kontakt fehlt');
    assert.ok(!/kultur@example\.org|redaktion@example\.org/.test(main), 'persönliche Kontakte der Mitarbeitenden sichtbar');
    await noOverflow(p); await shot(p, `${label}-g02-gemeinde`);
    await p.click('.tab:has-text("Vor Ort")'); await p.waitForSelector('.org-row');
    assert.ok((await p.locator('main').innerText()).includes('Buchhandlung am Markt'));
    assert.ok(!(await p.locator('main').innerText()).includes('Radfreunde'), 'nur angefragte Organisation öffentlich gezeigt');
    await noOverflow(p); await shot(p, `${label}-g03-netzwerk`);
    // Entwurf einer Mitteilung ist nicht abrufbar
    await p.goto(`${BASE}#/gemeinde/musterstadt/mitteilung/po-seed-3`);
    await p.waitForSelector('.empty__title');
  });

  await check(`${label}: Person folgt Musterstadt`, async () => {
    const p = await newPage(vp);
    await login(p, person, '/gemeinde/musterstadt', 'Erika');
    await p.waitForSelector('button[data-action=m-follow]');
    await p.click('button[data-action=m-follow]');
    await toastText(p, /folgen jetzt/);
    await p.waitForSelector('button[data-action=m-unfollow]');
    await p.reload(); await p.waitForSelector('button[data-action=m-unfollow]');
    await p.goto(`${BASE}#/meine-gemeinden`); await p.waitForSelector('.list-item:has-text("Musterstadt")');
    await noOverflow(p); await shot(p, `${label}-g04-meine-gemeinden`);
  });

  await check(`${label}: Inhaberin schreibt und veröffentlicht Mitteilung; Person bekommt sie ins Postfach`, async () => {
    const p = await newPage(vp);
    await login(p, 'kultur@example.org', '/gemeinde/musterstadt/verwaltung');
    await p.waitForSelector('.kpi'); await loaded(p);
    assert.match(await h1(p), /Musterstadt/);
    const tabs = await p.locator('.tabs .tab').allTextContents();
    for (const t of ['Übersicht', 'Profil', 'Veranstaltungen', 'Mitteilungen', 'Organisationen', 'Mitarbeitende', 'Verlauf']) assert.ok(tabs.some((x) => x.startsWith(t)), `Reiter fehlt: ${t}`);
    const followers = await p.locator('.kpi:has-text("Folgen der Gemeinde") .kpi__value').textContent();
    assert.ok(Number(followers) >= 2, `Folgen: ${followers}`);
    assert.ok(!(await p.locator('main').innerText()).includes('Erika'), 'Namen der Folgenden sichtbar');
    await noOverflow(p); await shot(p, `${label}-g05-dashboard`);
    await p.click('.tab:has-text("Mitteilungen")'); await p.waitForSelector('#post-form');
    // Fehlerfall: leer absenden
    await p.click('#post-form button[type=submit]');
    await p.waitForSelector('#post-form .field__error');
    assert.ok(await p.locator('#title[aria-invalid="true"]').count());
    await p.selectOption('#category', 'information');
    await p.fill('#title', postTitle);
    await p.fill('#body', 'Ab Januar findet der Wochenmarkt auf dem Rathausplatz statt. Die Zeiten bleiben gleich.');
    await p.click('#post-form button[type=submit]');
    await toastText(p, /Entwurf gespeichert/);
    const row = p.locator('.request-row', { hasText: postTitle });
    await row.locator('button[data-action=m-post-publish]').click();
    await confirm(p, 'Veröffentlichen');
    await toastText(p, /Veröffentlicht\. [1-9]\d* Person/);
    await p.waitForSelector(`.request-row:has-text("${postTitle}") .badge:has-text("Veröffentlicht")`);
    await noOverflow(p); await shot(p, `${label}-g06-mitteilungen`);

    const q = await newPage(vp);
    await login(q, person, '/postfach');
    await q.waitForSelector(`.msg:has-text("${postTitle}")`);
    await q.click(`.msg:has-text("${postTitle}") a:has-text("Ansehen")`);
    await q.waitForSelector('.post-full');
    assert.match(await h1(q), /Wochenmarkt/);
    await noOverflow(q); await shot(q, `${label}-g07-mitteilung`);
  });

  await check(`${label}: Organisation fragt Beispielhausen an, Gemeinde nimmt an, Organisation erscheint`, async () => {
    const o = await newPage(vp);
    await login(o, org.email, '/anbieter/gemeinden');
    await o.waitForSelector('h1:has-text("Gemeinden")'); await loaded(o);
    await o.click('.request-row:has-text("Beispielhausen") button[data-action=o-request]');
    await o.fill('dialog[open] #rmsg', 'Wir bieten regelmäßige Termine an und würden gern im Netzwerk erscheinen.');
    await confirm(o, 'Anfrage senden');
    await toastText(o, /Anfrage gesendet/);
    await o.waitForSelector('.request-row:has-text("Beispielhausen") .badge:has-text("Angefragt")');
    await noOverflow(o); await shot(o, `${label}-g08-organisation`);

    const g = await newPage(vp);
    await login(g, 'rathaus@example.org', '/gemeinde/beispielhausen/verwaltung?tab=organisationen');
    await g.waitForSelector(`.request-row:has-text("${org.name}") button[data-link-action=accept]`);
    await g.click(`.request-row:has-text("${org.name}") button[data-link-action=accept]`);
    await confirm(g, 'Annehmen');
    await toastText(g, /Gespeichert/);
    await g.waitForSelector(`.request-row:has-text("${org.name}") .badge:has-text("Verknüpft")`);
    await noOverflow(g); await shot(g, `${label}-g09-organisationen`);

    const pub = await newPage(vp);
    await pub.goto(`${BASE}#/gemeinde/beispielhausen?tab=netzwerk`);
    await pub.waitForSelector(`.org-row:has-text("${org.name}")`);
    // Organisation sieht den neuen Stand
    await o.reload(); await o.waitForSelector('.request-row:has-text("Beispielhausen") .badge:has-text("Verknüpft")');
  });

  await check(`${label}: Team legt Gemeinde an; neue Inhaberin übernimmt, lädt Logo hoch und veröffentlicht`, async () => {
    const t = await newPage(vp);
    await login(t, 'team@example.org', '/team/gemeinden');
    await t.waitForSelector('form[data-submit=t-create]'); await loaded(t);
    await t.fill('form[data-submit=t-create] #name', newTown);
    await t.fill('form[data-submit=t-create] #region', 'Landkreis Beispiel');
    await t.click('form[data-submit=t-create] button[type=submit]');
    await t.waitForSelector('dialog[open] #olink');
    const link = await t.inputValue('dialog[open] #olink');
    assert.match(link, /#\/gemeinde-einladung\/[A-Za-z0-9_-]{40,}/);
    await shot(t, `${label}-g10-team-anlegen`);
    await confirm(t, 'Fertig');
    await t.waitForSelector(`tr:has-text("${newTown}") .badge:has-text("Entwurf")`);
    await noOverflow(t);

    const n = await newPage(vp);
    const hash = link.slice(link.indexOf('#') + 1);
    await n.goto(`${BASE}#${hash}`); await n.waitForSelector('a:has-text("Anmelden und annehmen")');
    assert.match(await h1(n), new RegExp(newTown));
    await login(n, newOwner, hash, 'Clara');
    await n.waitForSelector('button[data-action=m-accept]');
    await n.click('button[data-action=m-accept]');
    await n.waitForFunction(() => /\/verwaltung/.test(location.hash));
    await n.waitForSelector('.kpi');
    assert.ok((await n.locator('main').innerText()).includes('noch nicht veröffentlicht'));
    // Link ist danach verbraucht
    const again = await n.request.get(`${BASE}api/staff-invites/${hash.split('/').pop()}`);
    assert.equal(again.status(), 404);
    await n.click('.tab:has-text("Profil")'); await n.waitForSelector('form[data-submit=m-profile]');
    assert.ok(await n.locator('button[data-action=m-publish][disabled]').count(), 'Veröffentlichen trotz fehlender Angaben möglich');
    // Fehlerfall: unsichere Website
    await n.fill('#website', 'http://unsicher.example');
    await n.click('form[data-submit=m-profile] button[type=submit]');
    await n.waitForSelector('#website[aria-invalid="true"]');
    await n.fill('#website', `https://www.${label}.example`);
    await n.fill('#description', `${newTown} ist eine kleine Gemeinde mit lebendigem Vereinsleben, einem Wochenmarkt und vielen Festen im Jahr.`);
    await n.fill('#address', 'Rathaus, Hauptstraße 1, 12345 Beispielort');
    await n.fill('#contactEmail', 'rathaus@gemeinde.example');
    await n.click('form[data-submit=m-profile] button[type=submit]');
    await toastText(n, /Profil gespeichert/);
    await n.waitForSelector('button[data-action=m-publish]:not([disabled])');
    // Logo hochladen (echte Datei, vom Server geprüft)
    await n.setInputFiles('input[data-purpose=logo]', { name: 'wappen.png', mimeType: 'image/png', buffer: png() });
    await toastText(n, /Logo gespeichert/);
    await n.waitForSelector('.media-edit img.muni-logo');
    // Falscher Dateityp wird abgelehnt
    await n.setInputFiles('input[data-purpose=cover]', { name: 'text.png', mimeType: 'image/png', buffer: Buffer.from('kein Bild, nur Text') });
    await toastText(n, /PNG|JPEG|Bild/);
    await n.click('button[data-action=m-publish]');
    await confirm(n, 'Veröffentlichen');
    await toastText(n, /veröffentlicht/);
    await n.waitForSelector('button[data-action=m-unpublish]');
    await noOverflow(n); await shot(n, `${label}-g11-profil`);

    const pub = await newPage(vp);
    await pub.goto(`${BASE}#/gemeinden`); await pub.waitForSelector(`.muni-card:has-text("${newTown}")`);
    await pub.click(`.muni-card:has-text("${newTown}")`); await pub.waitForSelector('.muni-head img.muni-logo');
    const img = await pub.locator('.muni-head img.muni-logo').getAttribute('src');
    const r = await pub.request.get(`${BASE}${img.replace(/^\//, '')}`);
    assert.equal(r.status(), 200); assert.equal(r.headers()['x-content-type-options'], 'nosniff');
  });

  if (label === 'desktop') {
    await check(`${label}: Gemeinde legt Veranstaltung an → Team gibt frei → Gemeinde veröffentlicht → öffentlich sichtbar`, async () => {
      const p = await newPage(vp);
      const title = 'Bürgerfest am Rathaus';
      await login(p, 'kultur@example.org', '/gemeinde/musterstadt/verwaltung?tab=veranstaltungen');
      await p.waitForSelector('a:has-text("Veranstaltung anlegen")');
      await p.click('a:has-text("Veranstaltung anlegen")');
      await p.waitForSelector('input[name=choice]');
      assert.ok(await p.locator('input[name=choice]:checked').count(), 'Gemeinde-Konto nicht vorausgewählt');
      assert.match(await p.locator('label.choice:has(input[name=choice]:checked)').innerText(), /Musterstadt/);
      await p.click('form[data-submit=wiz-step] button[type=submit]');
      await p.waitForSelector('#title');
      await p.fill('#title', title); await p.fill('#description', 'Musik, Essen und Infostände der Vereine auf dem Rathausplatz. Für alle Generationen.');
      await p.selectOption('#category', { index: 1 });
      await p.click('form[data-submit=wiz-step] button[type=submit]');
      await p.waitForSelector('#date');
      await p.fill('#date', '2026-12-20'); await p.fill('#start', '14:00'); await p.fill('#end', '18:00');
      await p.fill('#placeName', 'Rathausplatz'); await p.fill('#address', 'Marktplatz 1, 54321 Musterstadt');
      await p.locator('input[name=publicVenue]').check({ force: true });
      await p.click('form[data-submit=wiz-step] button[type=submit]');
      await p.waitForSelector('#seats');
      await p.click('form[data-submit=wiz-step] button[type=submit]');
      await p.waitForSelector('.event-preview');
      await p.click('form[data-submit=wiz-step] button[type=submit]');
      await p.waitForFunction(() => /verwalten/.test(location.hash));
      const id = decodeURIComponent((await p.evaluate(() => location.hash)).split('/').pop().split('?')[0]);

      const t = await newPage(vp);
      await login(t, 'team@example.org', '/team');
      for (const a of ['start_review', 'approve']) { const r = await t.request.post(`${BASE}api/team/events/${id}/${a}`, { data: {} }); assert.equal(r.status(), 200, `${a}: ${await r.text()}`); }

      await p.goto(`${BASE}#/gemeinde/musterstadt/verwaltung?tab=veranstaltungen`);
      await p.waitForSelector(`.list-item:has-text("${title}")`);
      await p.click(`.list-item:has-text("${title}")`);
      await p.waitForSelector('button[data-act=publish]');
      await p.click('button[data-act=publish]');
      if (await p.waitForSelector('dialog[open]', { timeout: 1500 }).then(() => true, () => false)) await p.click('dialog[open] .dialog__foot button:not(.btn--secondary)');
      await p.waitForSelector('main .badge:has-text("Veröffentlicht")');

      const pub = await newPage(vp);
      await pub.goto(`${BASE}#/gemeinde/musterstadt?tab=veranstaltungen`);
      await pub.waitForSelector(`.event-card:has-text("${title}")`);
      await shot(pub, `${label}-g12-gemeinde-veranstaltungen`);
    });
  }

  await check(`${label}: Gegenproben – Redaktion, fremde Gemeinde, Person, ohne Anmeldung`, async () => {
    const e = await newPage(vp);
    await login(e, 'redaktion@example.org', '/gemeinde/musterstadt/verwaltung?tab=profil');
    await e.waitForSelector('.kpi');
    const tabs = await e.locator('.tabs .tab').allTextContents();
    assert.deepEqual(tabs.map((x) => x.trim()), ['Übersicht', 'Veranstaltungen', 'Mitteilungen'], tabs.join());
    assert.equal(await e.locator('form[data-submit=m-profile]').count(), 0);
    await e.click('.tab:has-text("Mitteilungen")'); await e.waitForSelector('#post-form');
    assert.equal(await e.locator('button[data-action=m-post-publish]').count(), 0, 'Redaktion kann veröffentlichen');
    const r1 = await e.request.post(`${BASE}api/municipalities/musterstadt/posts/po-seed-3/publish`, { data: {} });
    assert.equal(r1.status(), 403);
    await shot(e, `${label}-g13-redaktion`);

    const b = await newPage(vp);
    await login(b, 'rathaus@example.org', '/gemeinde/musterstadt/verwaltung');
    await b.waitForSelector('.empty__title:has-text("Kein Zugang")');
    for (const path of ['dashboard', 'posts', 'organizations', 'staff', 'log', 'profile']) {
      const r = await b.request.get(`${BASE}api/municipalities/musterstadt/${path}`);
      assert.equal(r.status(), 404, `${path}: ${r.status()}`);
    }

    const m = await newPage(vp);
    await login(m, person, '/team/gemeinden');
    assert.ok(await m.locator('#contact, form[data-submit=contact], .empty').count() || /login/.test(m.url()), 'Team-Bereich für Person erreichbar');
    const r2 = await m.request.get(`${BASE}api/team/municipalities`);
    assert.equal(r2.status(), 403);
    const r3 = await m.request.get(`${BASE}api/me/organization/municipalities`);
    assert.equal(r3.status(), 403);

    const anon = await newPage(vp);
    const r4 = await anon.request.get(`${BASE}api/municipalities/musterstadt/dashboard`);
    assert.equal(r4.status(), 401);
    await anon.goto(`${BASE}#/gemeinde/musterstadt/verwaltung`);
    await anon.waitForSelector('.empty__title:has-text("Bitte melden Sie sich an")');
  });
}

await finish();
