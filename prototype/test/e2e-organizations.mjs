// Browser-Test Organisationen, mobil und Desktop. Echter Server mit frischer Test-Datenbank; nichts wird verschickt.
// Ablauf: Organisation über „Vor Ort“ finden (Filter nach Art) → öffentliches Profil ohne interne Daten →
// neue Person stellt Antrag (mit Fehlerfall) → Team prüft und nimmt an → Inhaberin lädt Logo und Titelbild hoch,
// ergänzt Angaben und veröffentlicht → Profil öffentlich mit Bild → Einladungslink für die Redaktion → Redaktion nimmt an,
// sieht nur ihre Bereiche und schlägt eine Profiländerung vor → Inhaberin übernimmt → Gemeinde anfragen → Gemeinde nimmt an →
// Gemeinde erscheint im Profil (Desktop: Veranstaltung anlegen → Team gibt frei → veröffentlichen → erscheint im Profil) →
// Übernahme-Anfrage auf einem bestehenden Profil → Inhaberin stimmt mit Rolle zu.
// Gegenproben: Redaktion an Verwaltungs-Endpunkten, fremde Inhaberin, Person am Team-Endpunkt, ohne Anmeldung, unveröffentlichtes Profil.
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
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

function png(size = 64, shade = 0x30) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: size }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, shade)])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const [label, vp] of VIEWPORTS) {
  const owner = `vorstand-${label}@example.org`;
  const editor = `schriftfuehrung-${label}@example.org`;
  const orgName = label === 'mobil' ? 'Chor Nordklang' : 'Tischtennisclub Südstadt';
  const orgKind = label === 'mobil' ? 'Verein' : 'Sporteinrichtung';
  let slug = '';

  await check(`${label}: Organisation über „Vor Ort“ finden, öffentliches Profil ohne interne Daten`, async () => {
    const p = await newPage(vp);
    await p.goto(`${BASE}#/vor-ort?typ=organisationen`);
    await p.waitForSelector('#dart'); await loaded(p);
    await p.selectOption('#dart', 'Unternehmen');
    await p.waitForFunction(() => /art=Unternehmen/.test(location.hash)); await loaded(p);
    await p.waitForSelector('.org-row:has-text("Buchhandlung am Markt")');
    assert.equal(await p.locator('.org-row:has-text("Wanderfreunde")').count(), 0, 'Filter nach Art wirkt nicht');
    await noOverflow(p); await shot(p, `${label}-o01-vor-ort-organisationen`);
    await p.click('.org-row a:has-text("Buchhandlung am Markt")');
    await p.waitForSelector('main h1:has-text("Buchhandlung am Markt")'); await loaded(p);
    const text = await p.locator('main').innerText();
    assert.ok(/vom Team geprüft/.test(text), 'Prüfstatus fehlt');
    assert.ok(/von Hand geprüft/.test(text), 'Prüfweg wird nicht erklärt');
    for (const s of ['ines@example.org', 'Ines', 'Inhaber/in', 'Prüfnotiz']) assert.ok(!text.includes(s), `Interne Angabe öffentlich: ${s}`);
    const api = await (await p.request.get(`${BASE}api/organizations/buchhandlung-am-markt`)).text();
    for (const s of ['ines@', 'u-ines', 'reference', 'profile_draft', 'responsible']) assert.ok(!api.includes(s), `API liefert ${s}`);
    await noOverflow(p); await shot(p, `${label}-o02-profil-oeffentlich`);
  });

  await check(`${label}: Antrag auf ein neues Profil (Fehlerfall, Erfolg) und Prüfung durch das Team`, async () => {
    const p = await newPage(vp);
    await login(p, owner, '/organisation/neu', 'Hanna');
    await p.waitForSelector('form[data-submit=o-apply]');
    await p.click('form[data-submit=o-apply] button[type=submit]');
    await p.waitForSelector('#name[aria-invalid="true"]');
    assert.ok(await p.locator('#kind[aria-invalid="true"]').count(), 'Art ohne Fehlermeldung');
    await p.fill('#name', orgName); await p.selectOption('#kind', orgKind);
    await p.fill('#description', 'Wir treffen uns jede Woche und freuen uns über neue Leute. Vorkenntnisse braucht niemand, Ausprobieren ist jederzeit möglich.');
    await p.fill('#district', 'Nordviertel'); await p.fill('#website', 'https://www.beispiel-verein.example');
    await p.fill('#position', 'Vorsitzende'); await p.fill('#note', 'Ich stehe im Impressum unserer Website, Rückruf über die Vereinsnummer möglich.');
    await shot(p, `${label}-o03-antrag`);
    await p.click('form[data-submit=o-apply] button[type=submit]');
    await p.waitForSelector('.alert:has-text("Antrag eingegangen")');
    await noOverflow(p);

    const t = await newPage(vp);
    await login(t, 'team@example.org', '/team/organisationen');
    await t.waitForSelector(`article:has-text("${orgName}")`);
    assert.ok(/Impressum unserer Website/.test(await t.locator(`article:has-text("${orgName}")`).innerText()), 'Prüfhinweis fehlt für das Team');
    await shot(t, `${label}-o04-team-antraege`);
    await t.click(`article:has-text("${orgName}") button:has-text("Geprüft, annehmen")`);
    await t.waitForSelector('dialog[open] #dreason');
    await dlgButton(t, 'Annehmen');
    await t.waitForSelector('dialog[open] [data-dlg-error]:has-text("10 Zeichen")');
    await t.fill('dialog[open] #dreason', 'Impressum geprüft, Rückruf über die Vereinsnummer am 07.12.');
    await confirm(t, 'Annehmen');
    await toastText(t, /angelegt/);
    await t.waitForFunction((n) => ![...document.querySelectorAll('article')].some((a) => a.textContent.includes(n)), orgName);

    await p.goto(`${BASE}#/meine-organisationen`); await loaded(p);
    await p.waitForSelector(`.list-item:has-text("${orgName}")`);
    await shot(p, `${label}-o05-meine-organisationen`);
    await p.click(`.list-item:has-text("${orgName}")`);
    await p.waitForFunction(() => /\/verwaltung/.test(location.hash));
    slug = decodeURIComponent((await p.evaluate(() => location.hash)).split('/')[2]);
    await p.waitForSelector('.kpi'); await loaded(p);
    assert.ok(/noch nicht veröffentlicht/i.test(await p.locator('main').innerText()));
    assert.ok(/Werden nicht gemessen/.test(await p.locator('main').innerText()), 'Profilaufrufe werden vorgetäuscht');
    await noOverflow(p); await shot(p, `${label}-o06-verwaltung-uebersicht`);

    // vor der Veröffentlichung: öffentlich nicht auffindbar
    const anon = await newPage(vp);
    assert.equal((await anon.request.get(`${BASE}api/organizations/${slug}`)).status(), 404);
    const list = await (await anon.request.get(`${BASE}api/organizations?q=${encodeURIComponent(orgName)}`)).json();
    assert.equal(list.organizations.length, 0, 'Unveröffentlichte Organisation in der Suche');
  });

  await check(`${label}: Logo und Titelbild hochladen, Angaben ergänzen, veröffentlichen`, async () => {
    const p = await newPage(vp);
    await login(p, owner, `/organisation/${slug}/verwaltung?tab=profil`);
    await p.waitForSelector('form[data-submit=o-profile]'); await loaded(p);
    await p.setInputFiles('input[data-purpose=logo]', { name: 'logo.png', mimeType: 'image/png', buffer: png(64, 0x20) });
    await toastText(p, /Logo gespeichert/);
    await p.waitForSelector('.media-edit img.muni-logo');
    await p.setInputFiles('input[data-purpose=cover]', { name: 'titel.png', mimeType: 'image/png', buffer: png(96, 0x80) });
    await toastText(p, /Titelbild gespeichert/);
    await p.waitForSelector('form[data-submit=o-profile]');
    const extraId = orgKind === 'Verein' ? '#extra-founded' : '#extra-sports';
    await p.fill(extraId, orgKind === 'Verein' ? '19x5' : 'Tischtennis für Einsteiger und Fortgeschrittene');
    await p.fill('#contactPhone', 'abc');
    await p.click('form[data-submit=o-profile] button[type=submit]');
    await p.waitForSelector('#contactPhone[aria-invalid="true"]');
    if (orgKind === 'Verein') { assert.ok(await p.locator('#extra-founded[aria-invalid="true"]').count(), 'Jahr ohne Fehlermeldung'); await p.fill('#extra-founded', '1985'); }
    await p.fill('#contactPhone', '');
    await p.click('form[data-submit=o-profile] button[type=submit]');
    await toastText(p, /Profil gespeichert/);
    await p.waitForSelector('button[data-action=o-publish]:not([disabled])');
    await shot(p, `${label}-o07-profil-bearbeiten`);
    await p.click('button[data-action=o-publish]');
    await confirm(p, 'Veröffentlichen');
    await p.waitForSelector('button[data-action=o-unpublish]');

    const anon = await newPage(vp);
    await anon.goto(`${BASE}#/organisation/${slug}`);
    await anon.waitForSelector('.muni-head img.muni-logo'); await loaded(anon);
    assert.match(await h1(anon), new RegExp(orgName));
    const txt = await anon.locator('main').innerText();
    assert.ok(orgKind === 'Verein' ? /1985/.test(txt) : /Tischtennis für Einsteiger/.test(txt), 'Zusatzangabe fehlt');
    assert.ok(!/Hanna|Vorsitzende|Impressum unserer Website/.test(txt), 'Interne Angaben öffentlich');
    const src = await anon.locator('.muni-head img.muni-logo').getAttribute('src');
    const r = await anon.request.get(`${BASE}${src.replace(/^\//, '')}`);
    assert.equal(r.status(), 200);
    await noOverflow(anon); await shot(anon, `${label}-o08-neues-profil-oeffentlich`);
  });

  await check(`${label}: Redaktion per Einladungslink, eingeschränkte Bereiche, Vorschlag wird übernommen`, async () => {
    const p = await newPage(vp);
    await login(p, owner, `/organisation/${slug}/verwaltung?tab=mitarbeitende`);
    await p.waitForSelector('form[data-submit=o-staff-invite]'); await loaded(p);
    await p.selectOption('#irole', 'editor'); await p.fill('#label', 'Schriftführung');
    await p.click('form[data-submit=o-staff-invite] button[type=submit]');
    await p.waitForSelector('dialog[open] #ilink');
    const link = await p.inputValue('dialog[open] #ilink');
    assert.match(link, /#\/organisation-einladung\/[\w-]{30,}/);
    await shot(p, `${label}-o09-einladungslink`);
    await confirm(p, 'Fertig');

    const e = await newPage(vp);
    await login(e, editor, '/konto', 'Jonas');
    await e.goto(link);
    await e.waitForSelector('button[data-action=o-accept]');
    assert.ok(/Redaktion/.test(await e.locator('main').innerText()));
    await e.click('button[data-action=o-accept]');
    await e.waitForFunction(() => /\/verwaltung/.test(location.hash));
    await e.waitForSelector('.tabs .tab'); await loaded(e);
    const tabs = (await e.locator('.tabs .tab').allTextContents()).map((x) => x.trim());
    assert.deepEqual(tabs, ['Übersicht', 'Profil', 'Veranstaltungen', 'Angebote'], tabs.join());
    // derselbe Link funktioniert kein zweites Mal
    const again = await e.request.get(`${BASE}api/org-invites/${link.split('/').pop()}`);
    assert.notEqual(again.status(), 200, 'Einladungslink mehrfach nutzbar');
    await e.click('.tab:has-text("Profil")');
    await e.waitForSelector('form[data-submit=o-profile]'); await loaded(e);
    assert.equal(await e.locator('button[data-action=o-publish], input[data-purpose=logo]').count(), 0, 'Redaktion kann veröffentlichen oder Bilder ändern');
    await e.fill('#description', 'Wir treffen uns jeden Dienstag um 19 Uhr. Neue Leute sind jederzeit willkommen, auch ohne Vorkenntnisse. Schnuppern ist kostenlos.');
    await e.click('form[data-submit=o-profile] button:has-text("Vorschlag speichern")');
    await toastText(e, /Vorschlag gespeichert/);
    await shot(e, `${label}-o10-redaktion-vorschlag`);
    for (const path of ['staff', 'log', 'municipalities', 'communities']) assert.equal((await e.request.get(`${BASE}api/organizations/${slug}/${path}`)).status(), 403, `Redaktion an ${path}`);
    assert.equal((await e.request.post(`${BASE}api/organizations/${slug}/publish`, { data: {} })).status(), 403);
    // öffentlich noch die alte Beschreibung
    const pub = await (await e.request.get(`${BASE}api/organizations/${slug}`)).json();
    assert.ok(!/Dienstag/.test(pub.organization.description), 'Vorschlag ohne Freigabe veröffentlicht');

    await p.goto(`${BASE}#/organisation/${slug}/verwaltung?tab=profil`);
    await p.waitForSelector('button[data-action=o-draft][data-draft=apply]'); await loaded(p);
    await p.click('button[data-action=o-draft][data-draft=apply]');
    await toastText(p, /übernommen/);
    const pub2 = await (await p.request.get(`${BASE}api/organizations/${slug}`)).json();
    assert.ok(/Dienstag/.test(pub2.organization.description), 'Vorschlag nicht übernommen');
    await p.goto(`${BASE}#/organisation/${slug}/verwaltung?tab=verlauf`);
    await p.waitForSelector('.history__item'); await loaded(p);
    const hist = await p.locator('.history').innerText();
    for (const s of ['Vorschlag', 'Einladung', 'veröffentlicht']) assert.ok(new RegExp(s, 'i').test(hist), `Verlauf ohne „${s}“`);
    await shot(p, `${label}-o11-verlauf`);
  });

  await check(`${label}: Gemeinde anfragen, Gemeinde nimmt an, Gemeinde erscheint im Profil`, async () => {
    const p = await newPage(vp);
    await login(p, owner, `/organisation/${slug}/verwaltung?tab=gemeinden`);
    await p.waitForSelector('button[data-action=o-mrequest][data-name=Musterstadt]'); await loaded(p);
    await p.click('button[data-action=o-mrequest][data-name=Musterstadt]');
    await p.fill('dialog[open] #rmsg', 'Wir möchten uns im lokalen Netzwerk zeigen.');
    await confirm(p, 'Anfrage senden');
    await p.waitForSelector('.request-row:has-text("Angefragt")');
    await shot(p, `${label}-o12-gemeinde-angefragt`);

    const g = await newPage(vp);
    await login(g, 'kultur@example.org', '/gemeinde/musterstadt/verwaltung?tab=organisationen');
    await g.waitForSelector(`.request-row:has-text("${orgName}") button:has-text("Annehmen")`); await loaded(g);
    await g.click(`.request-row:has-text("${orgName}") button:has-text("Annehmen")`);
    await confirm(g, 'Annehmen');
    await toastText(g, /Gespeichert/);

    const anon = await newPage(vp);
    await anon.goto(`${BASE}#/organisation/${slug}`);
    await anon.waitForSelector('a[href="#/gemeinde/musterstadt"]'); await loaded(anon);
    await anon.goto(`${BASE}#/vor-ort?typ=organisationen&ort=musterstadt`);
    await anon.waitForSelector(`.org-row:has-text("${orgName}")`);
    await anon.goto(`${BASE}#/gemeinde/musterstadt?tab=netzwerk`);
    await anon.waitForSelector(`.org-row a:has-text("${orgName}")`);
  });

  if (label === 'desktop') {
    await check(`${label}: Organisation legt Veranstaltung an → Team gibt frei → veröffentlicht → erscheint im Profil`, async () => {
      const p = await newPage(vp);
      const title = 'Schnuppertraining für alle';
      await login(p, owner, `/organisation/${slug}/verwaltung?tab=veranstaltungen`);
      await p.waitForSelector('a:has-text("Veranstaltung anlegen")');
      await p.click('a:has-text("Veranstaltung anlegen")');
      await p.waitForSelector('input[name=choice]');
      assert.match(await p.locator('label.choice:has(input[name=choice]:checked)').innerText(), new RegExp(orgName));
      await p.click('form[data-submit=wiz-step] button[type=submit]');
      await p.waitForSelector('#title');
      await p.fill('#title', title); await p.fill('#description', 'Einfach vorbeikommen und mitspielen. Schläger können ausgeliehen werden. Für alle ab 18.');
      await p.selectOption('#category', { index: 1 });
      await p.click('form[data-submit=wiz-step] button[type=submit]');
      await p.waitForSelector('#date');
      await p.fill('#date', '2026-12-19'); await p.fill('#start', '10:00'); await p.fill('#end', '12:00');
      await p.fill('#placeName', 'Sporthalle Südstadt'); await p.fill('#address', 'Hallenweg 3, 54321 Musterstadt');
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

      await p.goto(`${BASE}#/organisation/${slug}/verwaltung?tab=veranstaltungen`);
      await p.waitForSelector(`.list-item:has-text("${title}")`);
      await p.click(`.list-item:has-text("${title}")`);
      await p.waitForSelector('button[data-act=publish]');
      await p.click('button[data-act=publish]');
      if (await p.waitForSelector('dialog[open]', { timeout: 1500 }).then(() => true, () => false)) await p.click('dialog[open] .dialog__foot button:not(.btn--secondary)');
      await p.waitForSelector('main .badge:has-text("Veröffentlicht")');

      const pub = await newPage(vp);
      await pub.goto(`${BASE}#/organisation/${slug}`);
      await pub.waitForSelector(`.event-card:has-text("${title}")`);
      await shot(pub, `${label}-o13-profil-mit-veranstaltung`);
      await pub.click(`.event-card:has-text("${title}")`);
      await pub.waitForSelector(`a[href="#/organisation/${slug}"]`);
    });
  }

  if (label === 'mobil') {
    await check(`${label}: Übernahme-Anfrage auf bestehendem Profil, Inhaberin stimmt mit Rolle zu`, async () => {
      const m = await newPage(vp);
      await login(m, 'monika@example.org', '/organisation/buchhandlung-am-markt');
      await m.waitForSelector('button[data-action=o-claim]'); await loaded(m);
      await m.click('button[data-action=o-claim]');
      await dlgButton(m, 'Anfrage senden');
      await m.waitForSelector('dialog[open] [data-dlg-error]:not(:empty)');
      await m.fill('dialog[open] #cposition', 'Aushilfe im Laden');
      await m.fill('dialog[open] #cnote', 'Ich betreue die Lesungen, Ines kann das bestätigen.');
      await confirm(m, 'Anfrage senden');
      await m.waitForSelector('main .badge:has-text("In Prüfung")');
      assert.equal((await m.request.get(`${BASE}api/organizations/buchhandlung-am-markt/dashboard`)).status(), 404, 'Zugang vor der Zustimmung');

      const i = await newPage(vp);
      await login(i, 'ines@example.org', '/organisation/buchhandlung-am-markt/verwaltung?tab=mitarbeitende');
      await i.waitForSelector('button[data-action=o-claim-approve]'); await loaded(i);
      await shot(i, `${label}-o14-anfrage-zur-mitarbeit`);
      await i.click('button[data-action=o-claim-approve]');
      await i.selectOption('dialog[open] #crole', 'member');
      await i.locator('dialog[open] input[data-perm-of=claim][value=events]').check();
      await confirm(i, 'Zustimmen');
      await i.waitForSelector('.member-row:has-text("Monika")');
      assert.ok(/Veranstaltungen als Entwurf/.test(await i.locator('.member-row:has-text("Monika")').innerText()));

      await m.goto(`${BASE}#/organisation/buchhandlung-am-markt/verwaltung`);
      await m.waitForSelector('.tabs .tab'); await loaded(m);
      const tabs = (await m.locator('.tabs .tab').allTextContents()).map((x) => x.trim());
      assert.deepEqual(tabs, ['Übersicht', 'Veranstaltungen'], tabs.join());
      assert.equal((await m.request.get(`${BASE}api/organizations/buchhandlung-am-markt/profile`)).status(), 403);
    });
  }

  await check(`${label}: Gegenproben – fremde Inhaberin, Person am Team-Endpunkt, ohne Anmeldung, manipulierte IDs`, async () => {
    const i = await newPage(vp);
    await login(i, 'ines@example.org', `/organisation/${slug}/verwaltung`);
    await i.waitForSelector('.empty__title:has-text("Kein Zugang")');
    for (const path of ['dashboard', 'profile', 'staff', 'log', 'events', 'municipalities']) assert.equal((await i.request.get(`${BASE}api/organizations/${slug}/${path}`)).status(), 404, `fremde Inhaberin an ${path}`);
    assert.equal((await i.request.patch(`${BASE}api/organizations/${slug}`, { data: { name: 'Übernommen' } })).status(), 404);
    assert.equal((await i.request.post(`${BASE}api/organizations/${slug}/staff/invites`, { data: { role: 'owner' } })).status(), 404);
    assert.equal((await i.request.get(`${BASE}api/team/organizations`)).status(), 403);
    assert.equal((await i.request.post(`${BASE}api/team/organizations/${slug}/unverify`, { data: { reason: 'Versuch einer Gruppe' } })).status(), 403);
    await shot(i, `${label}-o15-kein-zugang`);

    const anon = await newPage(vp);
    assert.equal((await anon.request.get(`${BASE}api/organizations/${slug}/dashboard`)).status(), 401);
    assert.equal((await anon.request.post(`${BASE}api/organizations/apply`, { data: { name: 'X' } })).status(), 401);
    assert.equal((await anon.request.get(`${BASE}api/me/organizations`)).status(), 401);
    await anon.goto(`${BASE}#/organisation/${slug}/verwaltung`);
    await anon.waitForSelector('.empty__title:has-text("Bitte melden Sie sich an")');
    await anon.goto(`${BASE}#/organisation/gibt-es-nicht`);
    await anon.waitForSelector('.empty__title:has-text("gibt es nicht")');
  });
}

await finish();
