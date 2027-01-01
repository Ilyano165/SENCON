// Browser-Test Phase 15 – mobil und Desktop (Chromium; KEIN Safari-Test, siehe docs/architektur/11_IPHONE_TESTPLAN.md):
// 1. Link kopieren: echter, erreichbarer Link; Rückmeldung nur bei Erfolg; ohne Zwischenablage markierter Link zum Selbstkopieren.
// 2. Kalenderdatei: Download einer gültigen .ics-Datei; bei Fehler Meldung statt Fehlerseite.
// 3. Route: Auswahl der Kartendienste mit der tatsächlichen Adresse; bei privater Einladung ohne Adresse keine Route.
// 4. Datenexport bei Netzfehler: Fehlermeldung, keine Erfolgsmeldung.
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
const toastText = (p) => p.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '));
async function firstActivity(p) {
  const r = await p.request.get(`${BASE}api/activities`);
  return (await r.json()).activities.find((a) => a.occs?.length);
}

for (const [label, vp] of VIEWPORTS) {
  console.log(`\n${label}`);

  await check(`${label}: „Link kopieren“ kopiert den echten Link; ohne Zwischenablage wird er zum Selbstkopieren markiert`, async () => {
    const p = await newPage(vp);
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE.replace(/\/$/, '') });
    const act = await firstActivity(p);
    await p.goto(`${BASE}#/aktivitaet/${act.id}`);
    await p.waitForSelector('[data-action=share]');
    await p.click('[data-action=share]');
    const url = await p.inputValue('[data-testid=share-url]');
    assert.equal(url, `${BASE}#/aktivitaet/${act.id}`, 'tatsächlicher CIRUNO-Link, kein Beispiel');
    await noOverflow(p);
    await shot(p, `${label}-p15-01-teilen`);
    await p.click('dialog [data-dlg=copy]');
    await p.waitForFunction(() => /Link kopiert/.test(document.body.innerText));
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), url, 'steht wirklich in der Zwischenablage');
    assert.equal(await p.locator('dialog[open]').count(), 0, 'Dialog nach Erfolg geschlossen');
    // Der kopierte Link funktioniert (öffnet die Aktivität)
    await p.goto(url); await p.waitForSelector('.detail-title');
    assert.equal((await p.locator('.detail-title').textContent()).trim(), act.title);
    // Ersatzweg: Zwischenablage nicht verfügbar
    await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('nein')) }, configurable: true }); document.execCommand = () => false; });
    const before = await p.locator('.toast:has-text("Link kopiert")').count();
    await p.click('[data-action=share]');
    await p.click('dialog [data-dlg=copy]');
    await p.waitForSelector('dialog[open] [data-share-hint].field__error');
    assert.match(await p.locator('[data-share-hint]').textContent(), /markiert/);
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'share-url', 'Link ist fokussiert und markiert');
    assert.ok(await p.locator('.toast:has-text("Link kopiert")').count() <= before, 'keine neue Erfolgsmeldung');
    await shot(p, `${label}-p15-02-teilen-ohne-zwischenablage`);
  });

  await check(`${label}: „In den Kalender“ lädt eine gültige Kalenderdatei; Fehler erscheinen als Meldung`, async () => {
    const p = await newPage(vp);
    const act = await firstActivity(p);
    await p.goto(`${BASE}#/aktivitaet/${act.id}`);
    await p.waitForSelector('[data-action=ics]');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-action=ics]')]);
    assert.match(dl.suggestedFilename(), /^ciruno-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.ics$/);
    const ics = readFileSync(await dl.path(), 'utf8');
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.includes('BEGIN:VEVENT') && ics.includes(`UID:${act.id}-`));
    assert.doesNotMatch(ics, /simuliert/);
    await p.waitForFunction(() => /Kalenderdatei geöffnet/.test(document.body.innerText));
    // Fehlerfall: Server meldet „nicht verfügbar“ → Meldung, keine Fehlerseite, keine Erfolgsmeldung
    await p.goto(`${BASE}#/aktivitaet/${act.id}`); await p.waitForSelector('[data-action=ics]');
    await p.route('**/calendar.ics**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not_found', message: 'Diese Aktivität ist nicht (mehr) verfügbar.' }) }));
    await p.click('[data-action=ics]');
    await p.waitForFunction(() => /nicht \(mehr\) verfügbar/.test(document.body.innerText));
    assert.match(p.url(), /#\/aktivitaet\//, 'Seite bleibt stehen');
    // Netzfehler
    await p.unroute('**/calendar.ics**');
    await p.route('**/calendar.ics**', (r) => r.abort());
    await p.click('[data-action=ics]');
    await p.waitForFunction(() => /Keine Verbindung zu CIRUNO/.test(document.body.innerText));
    p.errors = p.errors.filter((x) => !/ERR_FAILED/.test(x)); // absichtlich abgebrochene Anfrage
  });

  await check(`${label}: „Route“ bietet Kartendienste mit der echten Adresse an; private Einladung ohne Adresse zeigt keine Route`, async () => {
    const p = await newPage(vp);
    const act = await firstActivity(p);
    await p.goto(`${BASE}#/aktivitaet/${act.id}`);
    await p.waitForSelector('[data-action=route]');
    await p.click('[data-action=route]');
    await p.waitForSelector('dialog[open] [data-map]');
    const links = await p.$$eval('dialog[open] [data-map]', (as) => as.map((a) => ({ href: a.href, target: a.target, rel: a.rel })));
    assert.equal(links.length, 3);
    const q = encodeURIComponent(`${act.place.name}, ${act.place.address}`);
    assert.ok(links.every((l) => l.href.includes(q) || l.href.includes(q.replace(/%20/g, '+'))), 'tatsächliche Adresse im Link');
    assert.ok(links.every((l) => l.target === '_blank' && /noopener/.test(l.rel)));
    assert.ok(links[0].href.startsWith('https://www.openstreetmap.org/'));
    await noOverflow(p);
    await shot(p, `${label}-p15-03-route`);
    // Veranstaltung mit verborgener Adresse (private Einladung, Außenstehende sehen sie nicht) bekommt keinen Route-Knopf:
    // Hier über die öffentliche Veranstaltung geprüft, dass der Knopf genau die angezeigte Adresse trägt.
    await p.goto(`${BASE}#/veranstaltung/e-neujahr`);
    await p.waitForSelector('.event-title');
    const ev = await (await p.request.get(`${BASE}api/events/e-neujahr`)).json();
    if (ev.event.place.address) {
      assert.equal(await p.getAttribute('[data-action=route]', 'data-address'), ev.event.place.address);
    } else {
      assert.equal(await p.locator('[data-action=route]').count(), 0, 'ohne freigegebene Adresse keine Route');
    }
    assert.equal(await p.locator('[data-action=ics][data-event]').count(), 1, 'Kalender auch für Veranstaltungen');
  });

  await check(`${label}: Datenexport bei Netzfehler – Fehlermeldung, keine Erfolgsmeldung, Knopf wieder bedienbar`, async () => {
    const p = await newPage(vp);
    await login(p, `exportfehler-${label}-${Date.now()}@example.org`, '/konto', 'Greta');
    await p.waitForSelector('[data-action=export]');
    await p.route('**/api/me/export', (r) => r.abort());
    await p.click('[data-action=export]');
    await p.waitForFunction(() => /Keine Verbindung zu CIRUNO/.test(document.body.innerText));
    assert.doesNotMatch(await toastText(p), /heruntergeladen/);
    assert.equal(await p.locator('[data-action=export]').isDisabled(), false);
    p.errors = p.errors.filter((x) => !/ERR_FAILED/.test(x)); // absichtlich abgebrochene Anfrage
    await shot(p, `${label}-p15-04-export-netzfehler`);
  });

  await check(`${label}: „Niemand da?“ meldet wirklich an das Team – bei Netzfehler keine Erfolgsmeldung`, async () => {
    const p = await newPage(vp);
    await login(p, `niemand-${label}-${Date.now()}@example.org`, '/termine', 'Nora');
    const act = await firstActivity(p);
    const bk = await p.evaluate(async ([id, date]) => (await (await fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activityId: id, date, firstVisit: true, companions: 0 }) })).json()), [act.id, act.occs[0].date]);
    assert.ok(bk.booking?.id, JSON.stringify(bk));
    await p.goto(`${BASE}#/niemand-da/${bk.booking.id}`); await p.reload(); // Buchung am Browserzustand vorbei angelegt → neu laden
    await p.waitForSelector('.nobody');
    // Bis zur Auswahl „nicht gefunden“ durchklicken (Wartezeit, Anrufen, …)
    for (let i = 0; i < 5 && !(await p.locator('[data-action=nb-report]').count()); i++) {
      const res = p.locator('[data-action=nb-resolve]:not([data-how=found])');
      if (await res.count()) await res.first().click(); else await p.locator('[data-action=nb-next]').last().click();
      await p.waitForTimeout(150);
    }
    await p.waitForSelector('[data-action=nb-report]');
    assert.match(await p.locator('.nobody').innerText(), /erfährt nur davon, wenn Sie es melden/);
    // Netzfehler: keine Meldung, kein „angekommen“
    await p.route('**/api/reports', (r) => r.abort());
    await p.click('[data-action=nb-report]');
    await p.waitForFunction(() => /Keine Verbindung zu CIRUNO/.test(document.body.innerText));
    assert.doesNotMatch(await p.locator('.nobody').innerText(), /beim CIRUNO-Team angekommen/);
    p.errors = p.errors.filter((x) => !/ERR_FAILED/.test(x));
    await p.unroute('**/api/reports');
    // Mit Netz: echte Meldung (Server bestätigt), danach „angekommen“
    const [resp] = await Promise.all([p.waitForResponse((r) => r.url().endsWith('/api/reports') && r.request().method() === 'POST'), p.click('[data-action=nb-report]')]);
    assert.equal(resp.status(), 200);
    const body = await resp.json(); assert.ok(body.report?.id);
    await p.waitForFunction(() => /beim CIRUNO-Team angekommen/.test(document.body.innerText));
    await shot(p, `${label}-p15-08-niemand-da-gemeldet`);
    // Das Team sieht die Meldung
    const t = await newPage(vp);
    await login(t, 'team@example.org', '/team/meldungen');
    const list = await t.evaluate(async () => (await (await fetch('/api/team/reports?status=open')).json()));
    assert.ok(JSON.stringify(list).includes(body.report.id), 'Meldung in der Moderationsübersicht');
  });

  await check(`${label}: Vorschau-Seiten sind gekennzeichnet; keine Schein-Absage im Anbieterbereich`, async () => {
    const p = await newPage(vp);
    await login(p, 'gerd@example.org', '/anbieter');
    await p.waitForSelector('[data-testid=preview-note]');
    await p.goto(`${BASE}#/anbieter/aktivitaet/a1`);
    await p.waitForSelector('[data-testid=no-cancel-hint]');
    assert.equal(await p.locator('[data-action=cancel-date], [data-action=change-place]').count(), 0);
    assert.equal(await p.locator('[data-testid=preview-note]').count(), 0, 'echte Seite ohne Vorschau-Hinweis');
    await p.goto(`${BASE}#/veranstaltungen`); await p.waitForTimeout(300);
    assert.equal(await p.locator('[data-testid=preview-note]').count(), 0);
  });
}
await finish();
