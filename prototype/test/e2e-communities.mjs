// Browser-Test Communities, mobil und Desktop: entdecken, Konto anlegen, gründen, Einladungslink,
// Beitritt per Einladung, Beitrittsanfrage annehmen, Sichtbarkeit privater und versteckter Communities,
// Austreten, Melden. Echter Server mit frischer Test-Datenbank; nichts wird verschickt.
import assert from 'node:assert/strict';
import { BASE, VIEWPORTS, check, newPage, devCode, shot, noOverflow, h1, finish } from './e2e-harness.mjs';

async function loginWith(page, email, ziel, profile) {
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
  await page.waitForFunction((z) => location.hash.startsWith(`#${z}`), ziel);
}
const apiGet = async (page, path) => { const r = await page.request.get(`${BASE}${path.slice(1)}`); return { status: r.status(), body: await r.json() }; };

for (const [label, vp] of VIEWPORTS) {
  const owner = `gruenderin-${label}@example.org`;
  // Phase 23 (geschlossener Pilot): Personen ohne freigegebene Organisation gründen nicht; hier gründet das CIRUNO-Team
  const founder = 'team@example.org';
  const guest = `gast-${label}@example.org`;
  const asker = `anfrage-${label}@example.org`;
  let slug; let link;

  await check(`${label}: Communities ohne Anmeldung entdecken, versteckte bleibt verborgen`, async () => {
    const p = await newPage(vp);
    await p.goto(`${BASE}#/communities`);
    await p.waitForSelector('.community-card');
    const names = await p.locator('.community-card .activity-card__title').allTextContents();
    assert.ok(names.includes('Wanderfreunde Musterstadt') && names.includes('Offener Chor Südstadt'), names.join());
    assert.ok(!names.some((n) => n.includes('Vorstand')), 'versteckte Community gelistet');
    await noOverflow(p); await shot(p, `${label}-c01-liste`);
    await p.goto(`${BASE}#/community/vorstand-nachbarschaftshilfe`);
    await p.waitForSelector('.empty__title');
    assert.match(await h1(p), /nicht sichtbar/);
    // private Community: Profil ja, Inhalte nein
    await p.goto(`${BASE}#/community/offener-chor-suedstadt`);
    await p.waitForSelector('.community-head h1');
    assert.equal(await p.locator('.tab', { hasText: 'Beiträge' }).count(), 0, 'privater Inhalt sichtbar');
    await p.goto(`${BASE}#/communities?kategorie=natur`);
    await p.waitForFunction(() => document.querySelectorAll('.community-card').length === 1);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Neues Konto sieht beim Gründen die Pilot-Begrenzung statt eines Formulars`, async () => {
    const p = await newPage(vp);
    await loginWith(p, owner, '/communities/neu', 'Lena');
    await p.waitForSelector('text=Im Pilot gründen nur freigegebene Organisationen');
    await p.waitForSelector('text=Für keine Ihrer Organisationen ist das Gründen freigegeben');
    assert.equal(await p.locator('form[data-submit=c-create]').count(), 0, 'Formular trotz fehlender Berechtigung');
    assert.equal(await p.locator('a.btn', { hasText: 'Communities entdecken' }).count(), 1);
    // Auch der Server lehnt ab (kein Umgehen über die Oberfläche)
    const r = await p.request.post(`${BASE}api/communities`, { data: { name: 'Umgehung', description: 'Versuch, ohne Freigabe eine Community zu gründen, direkt über die API.', category: 'sport', visibility: 'public', joinPolicy: 'open' } });
    assert.equal(r.status(), 403);
    await noOverflow(p); await shot(p, `${label}-c02a-pilot-begrenzung`);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: CIRUNO-Team gründet eine Community (Voreinstellung privat, auf Anfrage)`, async () => {
    const p = await newPage(vp);
    await loginWith(p, founder, '/communities/neu');
    await p.waitForSelector('form[data-submit=c-create]');
    assert.equal(await p.locator('input[name=visibility][value=private]').isChecked(), true);
    assert.equal(await p.locator('input[name=joinPolicy][value=request]').isChecked(), true);
    // Fehlerfall: leeres Formular
    await p.click('form[data-submit=c-create] button[type=submit]');
    await p.waitForSelector('[aria-invalid="true"]');
    await shot(p, `${label}-c02-fehler`);
    await p.fill('#name', `Lauftreff ${label}`);
    await p.fill('#description', 'Wir laufen locker zusammen, jede Woche Samstag früh im Stadtpark. Alle Tempi willkommen.');
    await p.selectOption('#category', 'sport');
    await p.fill('#place', 'Stadtpark');
    await p.click('form[data-submit=c-create] button[type=submit]');
    await p.waitForFunction(() => location.hash.includes('tab=verwaltung'));
    slug = decodeURIComponent((await p.evaluate(() => location.hash)).match(/community\/([^?]+)/)[1]);
    await p.waitForSelector('text=Beitrittsanfragen');
    await noOverflow(p); await shot(p, `${label}-c03-verwaltung`);
    // nach Neuladen weiter da und Eigentümerin
    await p.reload(); await p.waitForSelector('.community-head h1');
    assert.match(await p.locator('.community-head h1').textContent(), /Lauftreff/);
    const d = await apiGet(p, `/api/communities/${slug}`);
    assert.equal(d.body.community.me.role, 'owner');
    assert.equal(d.body.community.visibility, 'private');

    // Einladungslink erstellen
    await p.click('[data-action=c-invite]');
    await p.click('dialog [data-dlg=ok]');
    await p.waitForSelector('#ilink');
    link = await p.inputValue('#ilink');
    assert.match(link, /#\/einladung\/[A-Za-z0-9_-]{40,}/);
    await shot(p, `${label}-c04-einladungslink`);
    await p.click('dialog [data-dlg=close]');
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Einladung annehmen mit neuem Konto`, async () => {
    const p = await newPage(vp);
    const hash = link.slice(link.indexOf('#'));
    await p.goto(`${BASE}${hash}`);
    await p.waitForSelector('text=Anmelden und annehmen');
    await shot(p, `${label}-c05-einladung`);
    await loginWith(p, guest, hash.slice(1), 'Tarek');
    await p.click('[data-action=inv-accept]');
    await p.waitForFunction((s) => location.hash === `#/community/${s}`, slug);
    await p.waitForSelector('.community-head .badge--success');
    // Mitglied sieht Mitgliederliste, aber keine Konto-IDs
    const m = await apiGet(p, `/api/communities/${slug}/members`);
    assert.equal(m.body.members.length, 2);
    assert.ok(m.body.members.every((x) => !('userId' in x)), 'Konto-IDs an einfaches Mitglied');
    assert.ok(!JSON.stringify(m.body).includes('@example.org'), 'E-Mail ausgeliefert');
    await p.goto(`${BASE}#/community/${slug}?tab=mitglieder`);
    await p.waitForSelector('.member-row');
    await noOverflow(p); await shot(p, `${label}-c06-mitglieder`);
    // Verwaltung ist für einfache Mitglieder nicht erreichbar (Server)
    assert.equal((await apiGet(p, `/api/communities/${slug}/invites`)).status, 403);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Beitritt anfragen, Gründerin nimmt an`, async () => {
    const a = await newPage(vp);
    await loginWith(a, asker, `/community/${slug}`, 'Ines');
    await a.waitForSelector('[data-action=c-request]');
    await a.click('[data-action=c-request]');
    await a.fill('#jmsg', 'Ich laufe gern morgens.');
    await a.click('dialog [data-dlg=ok]');
    await a.waitForSelector('text=Anfrage gesendet');
    const o = await newPage(vp);
    await loginWith(o, founder, `/community/${slug}?tab=verwaltung`);
    await o.waitForSelector('text=Ich laufe gern morgens.');
    await shot(o, `${label}-c07-anfrage`);
    await o.click('[data-action=c-decide][data-decision=approve]');
    await o.waitForSelector('text=Keine offenen Anfragen.');
    // Ankündigung veröffentlichen (Beitrag mit Ankündigungs-Häkchen)
    await o.goto(`${BASE}#/community/${slug}?tab=beitraege`);
    await o.click('[data-action=p-compose-open]');
    // Text je Ansicht eindeutig: dasselbe Team-Konto veröffentlicht in beiden Durchläufen (Doppel-Sperre, social.js)
    await o.fill('#pbody', `Treffpunkt ist der Haupteingang Stadtpark, 8 Uhr (${label}).`);
    await o.click('.composer__more > summary');
    await o.fill('#ptitle', 'Erster Lauf am Samstag');
    await o.locator('input[name=announcement]').check({ force: true });
    await o.click('form[data-submit=p-compose] button[type=submit]');
    await o.waitForSelector('.post--announcement .post__title');
    await a.goto(`${BASE}#/community/${slug}`); await a.reload();
    await a.waitForSelector('text=Erster Lauf am Samstag');
    await noOverflow(a); await shot(a, `${label}-c08-uebersicht-mitglied`);
    // Austreten
    a.once('dialog', () => {});
    await a.click('[data-action=c-leave]');
    await a.click('dialog [data-dlg=yes]');
    await a.waitForSelector('[data-action=c-request]');
    assert.deepEqual(a.errors, []); assert.deepEqual(o.errors, []);
    await a.context().close(); await o.context().close();
  });

  await check(`${label}: Offene Community beitreten und melden`, async () => {
    const p = await newPage(vp);
    await loginWith(p, guest, '/community/wanderfreunde-musterstadt');
    await p.waitForSelector('[data-action=c-join]');
    await p.click('[data-action=c-join]');
    await p.waitForSelector('.community-head .badge--success');
    await p.goto(`${BASE}#/community/wanderfreunde-musterstadt?tab=veranstaltungen`);
    await p.waitForSelector('.list-item');
    await shot(p, `${label}-c09-veranstaltungen`);
    await p.goto(`${BASE}#/community/wanderfreunde-musterstadt`);
    await p.click('[data-action=c-report]');
    await p.click('dialog [data-dlg=ok]');
    await p.waitForSelector('dialog [data-field=reason] .field__error');
    await p.locator('dialog input[name=reason][value=spam]').check({ force: true });
    await p.click('dialog [data-dlg=ok]');
    await p.waitForSelector('.toast');
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });
}

await finish();
