// Browser-Test Veranstaltungen und Moderation, mobil und Desktop. Echter Server mit frischer Test-Datenbank; nichts wird verschickt.
// Ablauf: Gemeinde erstellt Veranstaltung (Assistent mit Fehlerfällen) → reicht ein → Team gibt zur Überarbeitung zurück →
// Gemeinde überarbeitet → Team gibt frei → Gemeinde veröffentlicht → Person meldet sich an (bleibt nach Neuladen) →
// Gemeinde ändert die Uhrzeit (Person bekommt Nachricht) → Gemeinde sagt ab. Private Einladung mit Link.
// Moderation: Meldung → Übernehmen → Notiz → Aussetzen → Einspruch → Vier-Augen-Prinzip → Stattgeben.
// Gegenproben: fremde Verwaltung, Team-Bereich als Person, private Veranstaltung ohne Einladung.
import assert from 'node:assert/strict';
import { BASE, VIEWPORTS, check as baseCheck, newPage as basePage, devCode, shot, noOverflow, h1, finish } from './e2e-harness.mjs';

// Bei einem Fehler: Adresse und Seitentext aller offenen Seiten ausgeben, damit die Ursache sichtbar ist
const open = [];
const newPage = async (vp) => { const p = await basePage(vp); open.push(p); return p; };
const check = (name, fn) => baseCheck(name, async () => {
  try { await fn(); } catch (e) {
    for (const p of open) { try { if (!p.isClosed()) console.log(`       @ ${p.url().replace(BASE, '/')} :: ${(await p.locator('main').innerText({ timeout: 1000 })).slice(0, 240).replace(/\s+/g, ' ')}`); } catch { /* geschlossen */ } }
    console.log(`       ${e.message.split('\n').slice(0, 3).join(' / ')}`);
    throw e;
  } finally { open.length = 0; }
});

// Wie ein echter Browser: Wer schon angemeldet war, behält seine Sitzung. So bleiben die echten
// Code-Grenzen (5 je Adresse und Stunde, 60 je IP) unverändert, obwohl die Testuhr steht.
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
const submitWiz = (p) => p.click('form[data-submit=wiz-step] button[type=submit]');
async function waitHash(p, re) { await p.waitForFunction((s) => new RegExp(s).test(location.hash), re.source); }
async function dialogReason(p, text, button) {
  await p.waitForSelector('dialog[open] textarea');
  await p.fill('dialog[open] textarea', text);
  await p.click(`dialog[open] .dialog__foot button:has-text("${button}")`);
  await p.waitForSelector('dialog[open]', { state: 'detached' });
}

for (const [label, vp] of VIEWPORTS) {
  const title = `Neujahrskonzert ${label}`;
  const person = `besucherin-${label}@example.org`;
  let eventId;

  await check(`${label}: Veranstaltungen ohne Konto entdecken; private nicht auffindbar`, async () => {
    const p = await newPage(vp);
    await p.goto(`${BASE}#/entdecken`);
    await p.waitForSelector('.view-switch');
    await p.click('.view-switch a:has-text("Veranstaltungen")');
    await p.waitForSelector('.event-card');
    const titles = await p.locator('.event-card .activity-card__title').allTextContents();
    assert.ok(titles.includes('Lichterabend auf dem Marktplatz'), titles.join());
    assert.ok(!titles.some((t) => /Glühwein/.test(t)), 'Community-interner Termin öffentlich gelistet');
    await noOverflow(p); await shot(p, `${label}-e01-veranstaltungen`);
    await p.click('.event-card:has-text("Lichterabend")');
    await p.waitForSelector('.event-detail');
    assert.match(await h1(p), /Lichterabend/);
    assert.equal(await p.locator('.event-aside a:has-text("Anmelden und teilnehmen")').count(), 1);
    await noOverflow(p); await shot(p, `${label}-e02-detail`);
    // Gegenprobe: Community-Termin ohne Mitgliedschaft
    await p.goto(`${BASE}#/veranstaltung/e-gluehwein`);
    await p.waitForSelector('.empty__title');
    assert.match(await h1(p), /nicht gefunden/);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Gemeinde erstellt Veranstaltung im Assistenten (mit Fehlerfällen) und reicht ein`, async () => {
    const p = await newPage(vp);
    await login(p, 'kultur@example.org', '/erstellen');
    await p.waitForSelector('.create-option');
    await shot(p, `${label}-e03-erstellen`);
    await p.click('.create-option:has-text("Veranstaltung")');
    await p.waitForSelector('input[name=choice]');
    await submitWiz(p); // ohne Auswahl
    await p.waitForSelector('.field__error');
    await p.locator('input[name=choice][value^="municipal|"]').check({ force: true });
    await shot(p, `${label}-e04-assistent-art`);
    await submitWiz(p);
    await p.waitForSelector('#title');
    await p.fill('#title', 'Ko'); await submitWiz(p); // zu kurz
    await p.waitForSelector('#title[aria-invalid="true"]');
    await p.fill('#title', title);
    await p.fill('#description', 'Das Kammerorchester spielt Walzer und Polkas zum neuen Jahr. Eintritt frei, Plätze begrenzt.');
    await p.selectOption('#category', 'musik');
    await submitWiz(p);
    await p.waitForSelector('#date');
    await waitHash(p, /id=e-/);
    eventId = new URLSearchParams(await p.evaluate(() => location.hash.split('?')[1])).get('id');
    await p.fill('#date', '2026-12-30'); await p.fill('#start', '18:00'); await p.fill('#end', '17:00'); // Ende vor Beginn
    await p.fill('#placeName', 'Stadthalle'); await p.fill('#address', 'Hallenweg 2, 54321 Musterstadt');
    await submitWiz(p);
    await p.waitForSelector('#seats');
    await p.fill('#seats', '3');
    await submitWiz(p);
    await p.waitForSelector('.checklist');
    const missing = await p.locator('.checklist .is-error').allTextContents();
    assert.ok(missing.some((t) => /Ende/.test(t)) && missing.some((t) => /öffentlich zugänglich/.test(t)), missing.join(' | '));
    await shot(p, `${label}-e05-vorschau-fehler`);
    await p.click('.checklist .is-error a >> nth=0');
    await p.waitForSelector('#end');
    await p.fill('#end', '20:00');
    await p.locator('input[name=publicVenue]').check({ force: true });
    await submitWiz(p); await p.waitForSelector('#seats'); await submitWiz(p);
    await p.waitForSelector('.checklist .is-ok');
    await noOverflow(p); await shot(p, `${label}-e06-vorschau`);
    await p.click('form[data-submit=wiz-step] button:has-text("Zur Prüfung einreichen")');
    await waitHash(p, new RegExp(`verwalten/${eventId}`));
    await p.waitForSelector('.manage-event .badge:has-text("Eingereicht")');
    await p.reload(); await p.waitForSelector('.manage-event .badge:has-text("Eingereicht")');
    await shot(p, `${label}-e07-verwaltung-eingereicht`);
    // Noch nicht öffentlich
    const pub = await (await p.request.get(`${BASE}api/events`)).json();
    assert.ok(!pub.events.some((e) => e.id === eventId));
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Team gibt zur Überarbeitung zurück, Gemeinde überarbeitet, Team gibt frei, Gemeinde veröffentlicht`, async () => {
    const t = await newPage(vp);
    await login(t, 'team@example.org', '/team/moderation?tab=veranstaltungen');
    await t.waitForSelector(`a[href="#/team/veranstaltung/${eventId}"]`);
    await shot(t, `${label}-e08-team-pruefliste`);
    await t.click(`a[href="#/team/veranstaltung/${eventId}"]`);
    await t.waitForSelector('button[data-a=request_changes]');
    await t.click('button[data-a=request_changes]');
    await dialogReason(t, 'Bitte die Barrierefreiheit der Stadthalle beschreiben.', 'Zur Überarbeitung zurückgeben');
    await t.waitForSelector('.workspace__head .badge:has-text("Überarbeitung")');
    const k = await newPage(vp);
    await login(k, 'kultur@example.org', `/veranstaltungen/verwalten/${eventId}`);
    await k.waitForSelector('.alert:has-text("Barrierefreiheit der Stadthalle")');
    await k.click('a:has-text("Bearbeiten")');
    await k.waitForSelector('#title'); await submitWiz(k);
    await k.waitForSelector('#accessibility');
    await k.fill('#accessibility', 'Stufenloser Eingang, Rollstuhlplätze in Reihe 1.');
    await submitWiz(k); await k.waitForSelector('#seats'); await submitWiz(k);
    await k.waitForSelector('.checklist .is-ok');
    await k.click('form[data-submit=wiz-step] button:has-text("Zur Prüfung einreichen")');
    await k.waitForSelector('.manage-event .badge:has-text("Eingereicht")');
    await t.goto(`${BASE}#/team/veranstaltung/${eventId}`); await t.reload();
    await t.waitForSelector('button[data-a=approve]');
    await t.click('button[data-a=approve]');
    await t.waitForSelector('.workspace__head .badge:has-text("Freigegeben")');
    await shot(t, `${label}-e09-team-freigegeben`);
    await k.reload(); await k.waitForSelector('button[data-act=publish]');
    await k.click('button[data-act=publish]');
    await k.waitForSelector('.manage-event .badge:has-text("Veröffentlicht")');
    await k.click('.tab:has-text("Verlauf")');
    await k.waitForSelector('.history__item');
    const hist = await k.locator('.history__title strong').allTextContents();
    for (const x of ['Veröffentlicht', 'Freigegeben', 'Zur Überarbeitung zurückgegeben', 'Eingereicht', 'Angelegt']) assert.ok(hist.includes(x), `${x} fehlt: ${hist}`);
    await shot(k, `${label}-e10-verlauf`);
    const pub = await (await k.request.get(`${BASE}api/events`)).json();
    assert.ok(pub.events.some((e) => e.id === eventId), 'nicht öffentlich nach Veröffentlichung');
    assert.deepEqual([...t.errors, ...k.errors], []);
    await t.context().close(); await k.context().close();
  });

  await check(`${label}: Person meldet sich an, Anmeldung bleibt; Kapazität; Änderung und Absage erreichen sie`, async () => {
    const p = await newPage(vp);
    await login(p, person, `/veranstaltung/${eventId}`, 'Ida');
    await p.waitForSelector('form[data-submit=ev-register]');
    await p.selectOption('#companions', '1');
    await p.click('form[data-submit=ev-register] button[type=submit]');
    await p.waitForSelector('.alert:has-text("Sie sind angemeldet")');
    await p.reload(); await p.waitForSelector('.alert:has-text("Sie sind angemeldet")');
    await shot(p, `${label}-e11-angemeldet`);
    await p.goto(`${BASE}#/veranstaltungen/meine?tab=angemeldet`);
    await p.waitForSelector(`a[href="#/veranstaltung/${eventId}"]`);
    // Gegenprobe: fremde Verwaltung
    await p.goto(`${BASE}#/veranstaltungen/verwalten/${eventId}`);
    await p.waitForSelector('.empty__title'); assert.match(await h1(p), /Nicht gefunden/);
    // Gegenprobe: Team-Bereich
    await p.goto(`${BASE}#/team/moderation`);
    await p.waitForSelector('#contact');
    // Kapazität: 3 Plätze, 2 belegt → zweite Person darf keine Begleitung mehr mitbringen, dritte Person findet „ausgebucht“
    const q = await newPage(vp);
    await login(q, `zweite-${label}@example.org`, `/veranstaltung/${eventId}`, 'Ole');
    await q.waitForSelector('#companions');
    assert.equal(await q.locator('#companions option').count(), 1, 'Begleitung trotz nur 1 freien Platzes');
    await q.click('form[data-submit=ev-register] button[type=submit]');
    await q.waitForSelector('.alert:has-text("Sie sind angemeldet")');
    const r = await newPage(vp);
    await login(r, `dritte-${label}@example.org`, `/veranstaltung/${eventId}`, 'Pia');
    await r.waitForSelector('.alert:has-text("Ausgebucht")');
    // Gemeinde: Teilnehmende, Uhrzeit ändern, absagen
    const k = await newPage(vp);
    await login(k, 'kultur@example.org', `/veranstaltungen/verwalten/${eventId}?tab=teilnehmende`);
    await k.waitForSelector('table.table');
    const names = await k.locator('table.table tbody td:first-child').allTextContents();
    assert.deepEqual(names.sort(), ['Ida', 'Ole']);
    await shot(k, `${label}-e12-teilnehmende`);
    await k.click('.tab:has-text("Übersicht")');
    await k.click('button[data-action=m-edit]');
    await k.waitForSelector('dialog[open] #start');
    await k.fill('dialog[open] #start', '18:30');
    await k.click('dialog[open] button:has-text("Änderungen speichern")');
    await k.waitForSelector('.toast:has-text("benachrichtigt")');
    await p.goto(`${BASE}#/postfach`); await p.reload();
    await p.waitForSelector('.msg__subject:has-text("Geändert")');
    assert.match(await p.locator('.msg:has-text("Geändert")').first().textContent(), /18:00 → 18:30/);
    await shot(p, `${label}-e13-postfach-aenderung`);
    await k.click('button[data-action=m-cancel]');
    await k.waitForSelector('dialog[open] #creason');
    await k.click('dialog[open] button:has-text("Verbindlich absagen")'); // ohne Begründung
    await k.waitForSelector('dialog[open] .field__error');
    await dialogReason(k, 'Die Stadthalle ist wegen eines Wasserschadens gesperrt.', 'Verbindlich absagen');
    await k.waitForSelector('.manage-event .badge:has-text("Abgesagt")');
    await p.goto(`${BASE}#/veranstaltung/${eventId}`); await p.reload();
    await p.waitForSelector('.alert:has-text("Abgesagt")');
    assert.match(await p.locator('.alert:has-text("Abgesagt")').textContent(), /Wasserschaden/);
    await noOverflow(p); await shot(p, `${label}-e14-abgesagt`);
    assert.deepEqual([...p.errors, ...q.errors, ...r.errors, ...k.errors], []);
    for (const x of [p, q, r, k]) await x.context().close();
  });

  await check(`${label}: Private Einladung – Link nur einmal sichtbar, Adresse nur für Gäste, widerrufbar`, async () => {
    const host = await newPage(vp);
    await login(host, `gastgeber-${label}@example.org`, '/veranstaltungen/neu', 'Rosa');
    await host.waitForSelector('input[name=choice]');
    assert.equal(await host.locator('input[name=choice]').count(), 1, 'Person darf nur private Einladungen anlegen');
    await host.locator('input[name=choice][value^="private|"]').check({ force: true });
    await submitWiz(host); await host.waitForSelector('#title');
    await host.fill('#title', `Spieleabend ${label}`); await host.fill('#description', 'Wir spielen Brettspiele, für Getränke ist gesorgt. Bringt gern ein Spiel mit.'); await host.selectOption('#category', 'spiele');
    await submitWiz(host); await host.waitForSelector('#date');
    assert.equal(await host.locator('input[name=publicVenue]').count(), 0);
    await host.fill('#date', '2026-12-28'); await host.fill('#start', '19:00'); await host.fill('#end', '22:00');
    await host.fill('#placeName', 'Bei Rosa'); await host.fill('#address', 'Lindenweg 4, 54321 Musterstadt'); await host.fill('#district', 'Nordviertel');
    await submitWiz(host); await host.waitForSelector('.alert:has-text("Nur mit Einladungslink")'); await submitWiz(host);
    await host.waitForSelector('.checklist .is-ok');
    await host.click('form[data-submit=wiz-step] button:has-text("Veröffentlichen")');
    await host.waitForSelector('.manage-event .badge:has-text("Veröffentlicht")');
    const id = (await host.evaluate(() => location.hash)).split('/').pop();
    await host.click('.tab:has-text("Einladungen")');
    await host.waitForSelector('form[data-submit=m-invite]');
    await host.fill('#label', 'Nachbarn'); await host.selectOption('#days', '3');
    await host.click('form[data-submit=m-invite] button[type=submit]');
    await host.waitForSelector('dialog[open] #invlink');
    const link = await host.inputValue('dialog[open] #invlink');
    assert.match(link, /#\/veranstaltung-einladung\/[\w-]{40,}/);
    await shot(host, `${label}-e15-einladungslink`);
    await host.click('dialog[open] button:has-text("Fertig")');
    await host.waitForSelector('.queue-item:has-text("Nachbarn")');
    // Ohne Einladung: unsichtbar
    const anon = await newPage(vp);
    await anon.goto(`${BASE}#/veranstaltung/${id}`); await anon.waitForSelector('.empty__title');
    // Vorschau ohne Adresse, dann annehmen
    await anon.goto(link); await anon.waitForSelector('.invite-card');
    assert.doesNotMatch(await anon.locator('main').textContent(), /Lindenweg/);
    await shot(anon, `${label}-e16-einladung-vorschau`);
    await anon.click('a:has-text("Anmelden und annehmen")');
    await anon.waitForSelector('#contact');
    await anon.fill('#contact', `gast-priv-${label}@example.org`);
    await anon.click('form[data-submit=contact] button[type=submit]');
    await anon.waitForSelector('#code'); await anon.fill('#code', await devCode(anon, `gast-priv-${label}@example.org`));
    await anon.click('form[data-submit=code] button[type=submit]');
    await anon.waitForSelector('form[data-submit=profile]');
    await anon.fill('#firstName', 'Tim'); await anon.fill('#plz', '54321'); await anon.locator('input[name=rules]').check({ force: true });
    await anon.click('form[data-submit=profile] button[type=submit]');
    await anon.waitForSelector('button[data-action=inv-accept]');
    await anon.click('button[data-action=inv-accept]');
    await anon.waitForSelector('.event-detail');
    assert.match(await anon.locator('.event-facts').textContent(), /Lindenweg 4/);
    await anon.click('form[data-submit=ev-register] button[type=submit]');
    await anon.waitForSelector('.alert:has-text("Sie sind angemeldet")');
    // Widerrufen: Link gilt nicht mehr
    await host.click('button[data-action=m-revoke]');
    await host.click('dialog[open] button:has-text("Widerrufen")');
    await host.waitForSelector('.queue-item .badge:has-text("widerrufen")');
    const late = await newPage(vp);
    await late.goto(link); await late.waitForSelector('.empty__title');
    assert.match(await h1(late), /gilt nicht mehr/);
    assert.deepEqual([...host.errors, ...anon.errors, ...late.errors], []);
    for (const x of [host, anon, late]) await x.context().close();
  });

  await check(`${label}: Moderation – Meldung, Maßnahme, Einspruch mit Vier-Augen-Prinzip`, async () => {
    const p = await newPage(vp);
    await login(p, `melderin-${label}@example.org`, '/veranstaltung/e-lichter', 'Mara');
    await p.waitForSelector('button[data-action=ev-report]');
    await p.click('button[data-action=ev-report]');
    await p.waitForSelector('dialog[open]');
    await p.locator('dialog[open] input[name=reason][value=fraud]').check({ force: true });
    await p.fill('dialog[open] #rdetails', 'Am Stand wurde Geld für eine angebliche Anmeldung verlangt.');
    await p.click('dialog[open] button:has-text("Meldung senden")');
    await p.waitForSelector('.toast:has-text("24 Stunden")');
    const t = await newPage(vp);
    await login(t, 'team@example.org', '/team/moderation');
    await t.waitForSelector('.mod-row:has-text("Lichterabend")');
    assert.equal(await t.locator('.mod-row:has-text("Lichterabend") .badge:has-text("dringend")').count(), 1);
    await noOverflow(t); await shot(t, `${label}-e17-moderation`);
    await t.click('.mod-row:has-text("Lichterabend")');
    await t.waitForSelector('button[data-action=rep-claim]');
    await t.click('button[data-action=rep-claim]');
    await t.waitForSelector('.history__title:has-text("Übernommen")');
    await t.fill('#note', 'Veranstalter telefonisch erreicht, prüft den Stand.');
    await t.click('form[data-submit=rep-note] button[type=submit]');
    await t.waitForSelector('.history__title:has-text("Notiz")');
    await t.click('button[data-m=suspend_event]');
    await dialogReason(t, 'Geldforderung am Stand wird geprüft, bis dahin ausgesetzt.', 'Veranstaltung aussetzen');
    await t.waitForSelector('.history__title:has-text("Maßnahme")');
    await t.click('button[data-s=resolved]');
    await dialogReason(t, 'Veranstaltung ausgesetzt, Veranstalter informiert.', 'Abschließen');
    await t.waitForSelector('button[data-action=rep-reopen]');
    await shot(t, `${label}-e18-meldung-erledigt`);
    // Veranstalter legt Einspruch ein
    const k = await newPage(vp);
    await login(k, 'kultur@example.org', '/veranstaltungen/verwalten/e-lichter');
    await k.waitForSelector('.manage-event .badge:has-text("Ausgesetzt")');
    await k.click('button[data-action=m-appeal]');
    await dialogReason(k, 'Der Stand gehörte nicht zu unserer Veranstaltung; wir haben ihn entfernen lassen.', 'Einspruch senden');
    await k.waitForSelector('.alert:has-text("Einspruch liegt beim Team")');
    await shot(k, `${label}-e19-einspruch`);
    // Jana hat ausgesetzt und darf nicht entscheiden
    await t.goto(`${BASE}#/team/moderation?tab=einsprueche`);
    await t.waitForSelector('.alert:has-text("Nicht Ihre Entscheidung")');
    assert.equal(await t.locator('button[data-action=mod-appeal]').count(), 0);
    const t2 = await newPage(vp);
    await login(t2, 'team2@example.org', '/team/moderation?tab=einsprueche');
    await t2.waitForSelector('button[data-d=uphold]');
    await shot(t2, `${label}-e20-einspruch-team`);
    await t2.click('button[data-d=uphold]');
    await dialogReason(t2, 'Nachvollziehbar, der Stand war fremd. Veranstaltung wieder sichtbar.', 'Stattgeben');
    await t2.waitForSelector('.empty__title:has-text("Keine offenen Einsprüche")');
    await k.goto(`${BASE}#/postfach`); await k.reload();
    await k.waitForSelector('.msg__subject:has-text("Einspruch stattgegeben")');
    const pub = await (await k.request.get(`${BASE}api/events`)).json();
    assert.ok(pub.events.some((e) => e.id === 'e-lichter'), 'nach Stattgeben wieder öffentlich');
    assert.deepEqual([...p.errors, ...t.errors, ...k.errors, ...t2.errors], []);
    for (const x of [p, t, k, t2]) await x.context().close();
  });

  await check(`${label}: Community aussetzen, Einspruch der Eigentümerin, Freigabe durch zweite Person`, async () => {
    const t = await newPage(vp);
    await login(t, 'team@example.org', '/team/moderation?tab=communities');
    await t.waitForSelector('.queue-item:has-text("Wanderfreunde")');
    await t.click('.queue-item:has-text("Wanderfreunde") button[data-act=suspend]');
    await dialogReason(t, 'Mehrere Meldungen zu Werbung in Ankündigungen, Prüfung läuft.', 'Aussetzen');
    await t.waitForSelector('.queue-item:has-text("Wanderfreunde") .badge:has-text("ausgesetzt")');
    await shot(t, `${label}-e21-communities`);
    const g = await newPage(vp);
    await login(g, 'gerd@example.org', '/community/wanderfreunde-musterstadt?tab=verwaltung');
    await g.waitForSelector('button[data-action=c-appeal]');
    await g.click('button[data-action=c-appeal]');
    await dialogReason(g, 'Die Werbung kam von einem Mitglied, das wir bereits entfernt haben.', 'Einspruch senden');
    await g.reload(); await g.waitForSelector('.alert:has-text("Einspruch liegt beim Team")');
    const t2 = await newPage(vp);
    await login(t2, 'team2@example.org', '/team/moderation?tab=einsprueche');
    await t2.waitForSelector('article:has-text("Wanderfreunde") button[data-d=uphold]');
    await t2.click('article:has-text("Wanderfreunde") button[data-d=uphold]');
    await dialogReason(t2, 'Ursache beseitigt, Community wieder freigegeben.', 'Stattgeben');
    await t2.goto(`${BASE}#/team/moderation?tab=communities&status=active`);
    await t2.waitForSelector('.queue-item:has-text("Wanderfreunde") .badge:has-text("aktiv")');
    assert.deepEqual([...t.errors, ...g.errors, ...t2.errors], []);
    for (const x of [t, g, t2]) await x.context().close();
  });
}

await finish();
