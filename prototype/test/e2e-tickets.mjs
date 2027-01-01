// Browser-Tests Ticketing (Phase 11), mobil und Desktop: kostenloses Ticket auf der Veranstaltungsseite wählen,
// prüfen und verbindlich bestellen → „Meine Tickets“ → Ticket mit QR-Code öffnen → Veranstaltung lädt eine
// Einlasskraft ein → Einlasskraft prüft den QR-Code (aus einem Foto des Tickets und über die Kamera) → Einlass →
// zweiter Scan „bereits eingecheckt“ → Ticket zeigt „Eingecheckt“. Zusätzlich: Ticketverwaltung, Storno,
// Rechte (Fremde sehen kein Ticket, kein Einlass ohne Rolle). Nichts wird verschickt, keine Zahlungen.
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { BASE, newPage as harnessPage, devCode, finish, check as harnessCheck, VIEWPORTS, shot, noOverflow, SHOTS } from './e2e-harness.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'ciruno-e2e-tickets-'));
const openPages = new Set();
async function newPage(vp) { const p = await harnessPage(vp); openPages.add(p); p.on('close', () => openPages.delete(p)); return p; }
async function check(name, fn) {
  return harnessCheck(name, async () => {
    try { await fn(); } finally { for (const p of openPages) await p.context().close().catch(() => {}); openPages.clear(); }
  });
}
const sessions = new Map();
async function loginWith(page, email, ziel) {
  if (sessions.has(email)) {
    await page.context().addCookies(sessions.get(email));
    await page.goto(`${BASE}#${ziel}`);
    await page.waitForFunction((z) => location.hash.startsWith(`#${z}`), ziel);
    return;
  }
  await page.goto(`${BASE}#/login?ziel=${encodeURIComponent(ziel)}`);
  await page.waitForSelector('#contact');
  await page.fill('#contact', email);
  await page.click('form[data-submit=contact] button[type=submit]');
  await page.waitForSelector('#code');
  await page.fill('#code', await devCode(page, email));
  await page.click('form[data-submit=code] button[type=submit]');
  await page.waitForFunction((z) => location.hash.startsWith(`#${z}`), ziel);
  sessions.set(email, await page.context().cookies());
}
const noErrors = (p) => assert.deepEqual(p.errors.filter((e) => !/Failed to load resource/.test(e)), [], `Fehler in der Konsole: ${p.errors.join(' | ')}`);

const EV = 'e-neujahr';
const CAST = {
  mobil: { holder: 'monika@example.org', holderName: 'Monika', staff: 'tom@example.org', other: 'hanne@example.org' },
  desktop: { holder: 'werner@example.org', holderName: 'Werner', staff: 'ines@example.org', other: 'helga@example.org' },
};
const state = {}; // je Ansicht: Ticket-IDs, Codes, Foto des QR-Codes, Einladungslink

for (const [vpName, vp] of VIEWPORTS) {
  const c = CAST[vpName]; const s = (state[vpName] = {});

  await check(`${vpName}: Ticket wählen, prüfen und kostenlos bestellen`, async () => {
    const p = await newPage(vp);
    // Ohne Konto: Tickets sichtbar, Bestellen führt zur Anmeldung
    await p.goto(`${BASE}#/veranstaltung/${EV}`);
    await p.waitForSelector('.ticket-types');
    assert.ok(await p.getByRole('link', { name: 'Anmelden und Tickets holen' }).isVisible());
    await loginWith(p, c.holder, `/veranstaltung/${EV}`);
    await p.waitForSelector('.ticket-type');
    assert.match(await p.locator('.ticket-type').first().textContent(), /Eintritt.*kostenlos/s);
    if (vpName === 'mobil') await shot(p, 'tickets-01-auswahl-mobil');
    const plus = p.locator('.ticket-type').first().getByRole('button', { name: 'Ein Ticket mehr' });
    await plus.click(); await p.waitForFunction(() => document.querySelector('.qty__n')?.textContent === '1');
    await p.locator('.ticket-type').first().getByRole('button', { name: 'Ein Ticket mehr' }).click();
    await p.waitForFunction(() => document.querySelector('.qty__n')?.textContent === '2');
    await p.getByRole('button', { name: /Weiter: 2 Tickets prüfen/ }).click();
    await p.waitForSelector('text=Bestellung prüfen');
    const review = await p.locator('.ticket-review').textContent();
    assert.match(review, /2 × Eintritt/); assert.match(review, /0,00 €/);
    assert.ok(await p.getByText(/Für Sie zurückgelegt bis/).isVisible(), 'Reservierung mit Uhrzeit');
    assert.equal(await p.getByRole('button', { name: /bezahl|Zahlung|Kasse/i }).count(), 0, 'kein Zahlungsschritt');
    assert.equal(await p.locator('input[autocomplete^=cc], input[name*=card i]').count(), 0, 'keine Kartendaten');
    await shot(p, `tickets-02-pruefen-${vpName}`);
    await p.getByRole('button', { name: 'Verbindlich bestellen' }).click();
    await p.waitForSelector('text=Ihre 2 Tickets sind da');
    assert.match(await p.locator('.ticket-done').textContent(), /Bestellung CIR-[A-Z2-9]{8}/);
    await shot(p, `tickets-03-bestellt-${vpName}`);
    await noOverflow(p); noErrors(p);
  });

  await check(`${vpName}: Meine Tickets → Ticket mit QR-Code öffnen, Druckansicht`, async () => {
    const p = await newPage(vp);
    await loginWith(p, c.holder, '/tickets');
    await p.waitForSelector('.ticket-card');
    assert.equal(await p.locator('.ticket-card').count(), 2);
    const first = await p.locator('.ticket-card').first().textContent();
    assert.match(first, /Neujahrskonzert/); assert.match(first, /Gültig/); assert.match(first, /Bestellung CIR-/);
    await shot(p, `tickets-04-meine-tickets-${vpName}`);
    s.ids = await p.locator('.ticket-card').evaluateAll((as) => as.map((a) => a.getAttribute('href').split('/').pop()));
    await p.locator('.ticket-card').first().click();
    await p.waitForSelector('.eticket__qr img');
    await p.waitForFunction(() => { const i = document.querySelector('.eticket__qr img'); return i.complete && i.naturalWidth > 0; });
    s.code = (await p.locator('.eticket__code').textContent()).replace(/\s/g, '');
    assert.match(s.code, /^[A-HJ-NP-Z2-9]{32}$/);
    assert.ok(await p.getByText('Bürgerhaus, Großer Saal').isVisible());
    await shot(p, `tickets-05-ticket-qr-${vpName}`);
    // Foto des QR-Codes für den Einlass (wie ein Handy-Foto vom Bildschirm)
    s.qrPng = join(tmp, `qr-${vpName}.png`);
    await p.locator('.eticket__qr img').screenshot({ path: s.qrPng });
    // Graustufen für die Kamera-Prüfung (Y4M-Video)
    s.gray = await p.evaluate(() => { const i = document.querySelector('.eticket__qr img'); const c2 = document.createElement('canvas'); c2.width = 320; c2.height = 320; const g = c2.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 320, 320); g.drawImage(i, 30, 30, 260, 260); const d = g.getImageData(0, 0, 320, 320).data; const out = []; for (let k = 0; k < d.length; k += 4) out.push(Math.round(0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2])); return out; });
    // Druckansicht: ohne Navigation und Schaltflächen
    await p.emulateMedia({ media: 'print' });
    assert.equal(await p.locator('.btn-row.no-print').isVisible(), false);
    assert.ok(await p.locator('.eticket__qr img').isVisible());
    if (vpName === 'desktop' && SHOTS) await p.screenshot({ path: join(SHOTS, 'tickets-06-druckansicht.png') });
    await p.emulateMedia({ media: 'screen' });
    // Fremde Person: Ticket nicht abrufbar, auch nicht das QR-Bild
    const o = await newPage(vp);
    await loginWith(o, c.other, `/tickets/${s.ids[0]}`);
    await o.waitForSelector('text=Ticket nicht gefunden');
    assert.equal((await o.request.get(`${BASE}api/tickets/${s.ids[0]}/qr.svg`)).status(), 404);
    assert.equal((await o.request.get(`${BASE}api/events/${EV}/attendees`)).status(), 404);
    await noOverflow(p); noErrors(p);
  });

  await check(`${vpName}: Veranstaltung verwaltet Tickets und lädt eine Einlasskraft ein`, async () => {
    const p = await newPage(vp);
    await loginWith(p, 'kultur@example.org', `/veranstaltungen/verwalten/${EV}?tab=tickets`);
    await p.waitForSelector('.tk-kpis');
    const kpis = await p.locator('.tk-kpis').textContent();
    // mobil: 2 ausgegeben; desktop: 2 aus der mobilen Runde, davon 1 storniert, plus 2 neue = 3
    assert.match(kpis, /106\s*Kontingent/); assert.match(kpis, new RegExp(`${vpName === 'mobil' ? 2 : 3}\\s*ausgegeben`));
    assert.ok(await p.locator('table').getByText(c.holderName).first().isVisible(), 'Teilnehmerliste mit Vornamen');
    assert.doesNotMatch(await p.locator('table').textContent(), /@example\.org/);
    if (vpName === 'desktop') {
      // Ticketart anlegen (Validierung und Speichern)
      await p.getByRole('button', { name: 'Ticketart anlegen' }).click();
      await p.fill('#tt-name', 'Ermäßigt'); await p.fill('#tt-quota', '50');
      await p.locator('dialog').getByRole('button', { name: 'Anlegen' }).click();
      await p.waitForSelector('dialog .field--error');
      assert.match(await p.locator('dialog .field--error').first().textContent(), /120 Plätze/);
      await p.fill('#tt-quota', '10');
      await p.locator('dialog').getByRole('button', { name: 'Anlegen' }).click();
      await p.waitForSelector('.queue-item:has-text("Ermäßigt")');
    }
    await shot(p, `tickets-07-verwaltung-${vpName}`);
    await p.getByRole('button', { name: 'Einlasskraft einladen' }).click();
    await p.fill('#si-label', `Eingang ${vpName}`);
    await p.locator('dialog').getByRole('button', { name: 'Link erstellen' }).click();
    await p.waitForSelector('#si-url');
    s.invite = await p.inputValue('#si-url');
    assert.match(s.invite, /#\/einlass-einladung\/[A-Za-z0-9_-]{20,}$/);
    await noOverflow(p); noErrors(p);
  });

  await check(`${vpName}: Einlasskraft prüft QR-Foto, lässt ein, zweiter Scan wird abgelehnt`, async () => {
    const p = await newPage(vp);
    const token = s.invite.split('/').pop();
    // Ohne Rolle: kein Einlass
    await loginWith(p, c.staff, `/einlass/${EV}`);
    await p.waitForSelector('text=Kein Zugang zum Einlass');
    await p.goto(`${BASE}#/einlass-einladung/${token}`);
    await p.getByRole('button', { name: 'Einladung annehmen' }).click();
    await p.getByRole('link', { name: 'Einlass öffnen' }).click();
    await p.waitForSelector('.ci-scan');
    // Seite war vorher mit „kein Zugang“ zwischengespeichert: einmal neu laden
    if (!(await p.locator('.ci-scan').count())) await p.reload();
    await p.locator('.ci-scan summary').click();
    await p.setInputFiles('#ci-file', s.qrPng);
    await p.waitForSelector('.ci-result--ok');
    assert.match(await p.locator('.ci-result').textContent(), /Gültig.*Eintritt.*/s);
    assert.match(await p.locator('.ci-result').textContent(), new RegExp(c.holderName));
    await shot(p, `tickets-08-einlass-gueltig-${vpName}`);
    await p.getByRole('button', { name: 'Einlass bestätigen' }).click();
    await p.waitForSelector('.ci-result:has-text("Eingelassen")');
    assert.match(await p.locator('#ci-counters').textContent(), new RegExp(`${vpName === 'mobil' ? 1 : 2}\\s*eingelassen`)); // Zähler gilt für die ganze Veranstaltung
    await shot(p, `tickets-09-eingelassen-${vpName}`);
    // Dasselbe Ticket noch einmal (Handeingabe in Vierergruppen)
    await p.getByRole('button', { name: 'Nächstes Ticket' }).click();
    await p.fill('#ci-code', s.code.match(/.{4}/g).join(' ').toLowerCase());
    await p.getByRole('button', { name: 'Code prüfen' }).click();
    await p.waitForSelector('.ci-result--warn:has-text("Bereits eingecheckt")');
    await shot(p, `tickets-10-bereits-eingecheckt-${vpName}`);
    // Gefälschter Code
    await p.getByRole('button', { name: 'Nächstes Ticket' }).click();
    await p.fill('#ci-code', s.code.slice(0, 31) + (s.code.endsWith('A') ? 'B' : 'A'));
    await p.getByRole('button', { name: 'Code prüfen' }).click();
    await p.waitForSelector('.ci-result--bad:has-text("Unbekannter Code")');
    // Einlasskraft sieht keine Teilnehmerliste und keine Verwaltung
    assert.equal((await p.request.get(`${BASE}api/events/${EV}/attendees`)).status(), 404);
    assert.equal((await p.request.get(`${BASE}api/events/${EV}/tickets/admin`)).status(), 404);
    await noOverflow(p); noErrors(p);
  });

  await check(`${vpName}: Ticket zeigt „Eingecheckt“, zweites Ticket stornieren`, async () => {
    const p = await newPage(vp);
    await loginWith(p, c.holder, `/tickets/${s.ids[0]}`);
    await p.waitForSelector('.eticket');
    await p.reload(); await p.waitForSelector('.eticket');
    assert.ok(await p.getByText(/Am .* eingelassen/).isVisible());
    assert.equal(await p.locator('.eticket__qr img').count(), 0, 'kein QR-Code mehr');
    await shot(p, `tickets-11-eingecheckt-${vpName}`);
    await p.goto(`${BASE}#/tickets/${s.ids[1]}`);
    await p.waitForSelector('.eticket__qr img');
    await p.getByRole('button', { name: 'Ticket stornieren' }).click();
    await p.locator('dialog').getByRole('button', { name: 'Stornieren' }).click();
    await p.waitForSelector('.eticket--off');
    assert.ok(await p.getByText('Sie haben dieses Ticket am').isVisible());
    await p.goto(`${BASE}#/tickets`);
    await p.reload(); await p.waitForSelector('.ticket-card');
    const txt = await p.locator('.ticket-list').first().textContent();
    assert.match(txt, /Eingecheckt/); assert.match(txt, /Storniert/);
    await noOverflow(p); noErrors(p);
  });
}

// iPhone (emuliert in Chromium: Safari-Kennung, Touch, Bildschirmgröße, kein BarcodeDetector wie in Safari).
// Echtes iOS-Safari/WebKit ist in dieser Umgebung nicht installiert – siehe Bericht.
const pwLib = (() => { const req = createRequire(import.meta.url); try { return req('playwright'); } catch { return createRequire(join(execSync('npm root -g').toString().trim(), '/'))('playwright'); } })();
async function iphoneContext(email, { camera = 'denied' } = {}) {
  const { browser } = await import('./e2e-harness.mjs');
  const ctx = await browser.newContext({ ...pwLib.devices['iPhone 13'], deviceScaleFactor: SHOTS ? 3 : 1, locale: 'de-DE' });
  await ctx.addInitScript((cam) => {
    delete window.BarcodeDetector; // Safari hat keinen BarcodeDetector → mitgelieferte Erkennung (jsQR) muss greifen
    if (cam === 'denied' && navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  }, camera);
  await ctx.addCookies(sessions.get(email));
  const p = await ctx.newPage(); p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  openPages.add(p);
  return p;
}
/** Neues gültiges Ticket für die Desktop-Inhaberin direkt über die API (wie ein Kauf auf der Seite) */
async function freshCode(email) {
  const { browser } = await import('./e2e-harness.mjs');
  const ctx = await browser.newContext(); await ctx.addCookies(sessions.get(email));
  try {
    const ev = await (await ctx.request.get(`${BASE}api/events/${EV}`)).json();
    const typeId = ev.event.ticketing.types[0].id;
    const o = await (await ctx.request.post(`${BASE}api/events/${EV}/ticket-orders`, { data: { items: [{ typeId, quantity: 1 }], idempotencyKey: crypto.randomUUID() } })).json();
    const c = await (await ctx.request.post(`${BASE}api/ticket-orders/${o.order.id}/confirm`, { data: {} })).json();
    const t = await (await ctx.request.get(`${BASE}api/tickets/${c.order.tickets[0]}`)).json();
    return t.ticket.code;
  } finally { await ctx.close(); }
}
async function admittedCount(email) {
  const { browser } = await import('./e2e-harness.mjs');
  const ctx = await browser.newContext(); await ctx.addCookies(sessions.get(email));
  try { return (await (await ctx.request.get(`${BASE}api/events/${EV}/checkin`)).json()).checkedIn; } finally { await ctx.close(); }
}

await check('iPhone: Verbindung bricht beim Einlass ab → kein Einlass ohne Server, automatische Wiederholung, genau ein Einlass', async () => {
  const staff = CAST.desktop.staff;
  const code = await freshCode(CAST.desktop.holder);
  const before = await admittedCount(staff);
  const p = await iphoneContext(staff);
  await p.goto(`${BASE}#/einlass/${EV}`);
  await p.waitForSelector('.ci-scan');
  await p.locator('.ci-scan summary').click();
  await p.fill('#ci-code', code);
  await p.getByRole('button', { name: 'Code prüfen' }).click();
  await p.waitForSelector('.ci-result--ok:has-text("Gültig")');
  // Netz weg, dann „Einlass bestätigen“
  await p.context().setOffline(true);
  await p.getByRole('button', { name: 'Einlass bestätigen' }).click();
  await p.waitForSelector('.ci-result--net:has-text("Einlass NICHT bestätigt")');
  assert.ok(await p.locator('.ci-net--down').isVisible(), 'Hinweis „Keine Verbindung“');
  assert.equal(await p.locator('.ci-result--ok').count(), 0, 'nie „Eingelassen“ ohne Server');
  assert.match(await p.locator('.ci-result--net').textContent(), /noch nicht einlassen/);
  await shot(p, 'tickets-13-einlass-offline-iphone');
  // Netz zurück: automatische Wiederholung mit derselben Scan-ID
  await p.context().setOffline(false);
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await p.waitForSelector('.ci-result--ok:has-text("Eingelassen")', { timeout: 20000 });
  assert.equal(await admittedCount(staff), before + 1, 'genau ein Einlass');
  await shot(p, 'tickets-14-einlass-wieder-online-iphone');
  assert.deepEqual(p.errors, []);
});

await check('iPhone: Antwort geht verloren, Server hat eingelassen → „Letzten Scan abrufen“ zeigt das Ergebnis, kein Doppel-Einlass', async () => {
  const staff = CAST.desktop.staff;
  const code = await freshCode(CAST.desktop.holder);
  const before = await admittedCount(staff);
  const p = await iphoneContext(staff);
  await p.goto(`${BASE}#/einlass/${EV}`);
  await p.waitForSelector('.ci-scan');
  await p.locator('.ci-scan summary').click();
  await p.fill('#ci-code', code);
  await p.getByRole('button', { name: 'Code prüfen' }).click();
  await p.waitForSelector('.ci-result--ok:has-text("Gültig")');
  // Anfrage erreicht den Server, die Antwort aber nicht das Gerät
  await p.route('**/checkin/admit', async (route) => { await route.fetch(); await route.abort('connectionreset'); });
  await p.getByRole('button', { name: 'Einlass bestätigen' }).click();
  await p.waitForSelector('.ci-result--net');
  assert.equal(await admittedCount(staff), before + 1, 'Server hat eingelassen');
  await p.unroute('**/checkin/admit');
  await p.getByRole('button', { name: 'Letzten Scan erneut abrufen' }).click();
  await p.waitForSelector('.ci-result--ok:has-text("Eingelassen")');
  assert.match(await p.locator('.ci-result').textContent(), /Verbindungsstörung beim Server bestätigt/);
  await shot(p, 'tickets-15-einlass-nachgefragt-iphone');
  // Kopie desselben Tickets danach: bereits eingecheckt; Zähler unverändert
  await p.getByRole('button', { name: 'Nächstes Ticket' }).click();
  await p.fill('#ci-code', code);
  await p.getByRole('button', { name: 'Code prüfen' }).click();
  await p.waitForSelector('.ci-result--warn:has-text("Bereits eingecheckt")');
  assert.equal(await admittedCount(staff), before + 1);
  assert.deepEqual(p.errors, []);
});

await check('iPhone: Server antwortet nicht (Zeitüberschreitung beim Prüfen), dann wieder erreichbar', async () => {
  const staff = CAST.desktop.staff;
  const code = await freshCode(CAST.desktop.holder);
  const p = await iphoneContext(staff);
  await p.goto(`${BASE}#/einlass/${EV}`);
  await p.waitForSelector('.ci-scan');
  let block = true;
  await p.route('**/checkin/verify', async (route) => { if (block) await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"db_unavailable","message":"Datenbank nicht erreichbar."}' }); else await route.continue(); });
  await p.locator('.ci-scan summary').click();
  await p.fill('#ci-code', code);
  await p.getByRole('button', { name: 'Code prüfen' }).click();
  await p.waitForSelector('.ci-result--net:has-text("Nicht geprüft")');
  assert.ok(await p.locator('.ci-net--down').isVisible());
  block = false;
  await p.getByRole('button', { name: 'Jetzt erneut versuchen' }).click();
  await p.waitForSelector('.ci-result--ok:has-text("Gültig")');
  await p.waitForSelector('.ci-net--ok:has-text("Verbindung wiederhergestellt")');
  assert.deepEqual(p.errors, []);
});

await check('iPhone: Kamera verweigert → verständliche Alternative; Foto vom QR-Code ohne BarcodeDetector; Querformat; Seite verlassen und wieder öffnen', async () => {
  const p = await iphoneContext(CAST.mobil.staff);
  await p.goto(`${BASE}#/einlass/${EV}`);
  await p.waitForSelector('.ci-scan');
  assert.equal(await p.evaluate(() => 'BarcodeDetector' in window), false);
  await p.getByRole('button', { name: 'Kamera starten' }).click();
  await p.waitForSelector('#ci-cam-note:has-text("Einstellungen › Safari")');
  assert.ok(await p.locator('.ci-scan details[open]').count(), 'Alternativen werden aufgeklappt');
  await shot(p, 'tickets-16-kamera-verweigert-iphone');
  // Foto vom QR-Code (mitgelieferte Erkennung): Ticket der Mobil-Runde ist schon eingelassen
  await p.setInputFiles('#ci-file', state.mobil.qrPng);
  await p.waitForSelector('.ci-result--warn:has-text("Bereits eingecheckt")');
  assert.ok(await p.evaluate(() => !!window.jsQR), 'jsQR wurde nachgeladen');
  // Drehen ins Querformat
  await p.setViewportSize({ width: 844, height: 390 });
  await noOverflow(p);
  await shot(p, 'tickets-17-einlass-quer-iphone');
  await p.setViewportSize({ width: 390, height: 844 });
  // Verlassen und wieder öffnen: Ergebnis und Zähler bleiben, keine Fehler
  await p.goto(`${BASE}#/tickets`);
  await p.waitForSelector('main h1');
  await p.goBack();
  await p.waitForSelector('.ci-scan');
  assert.ok(await p.locator('.ci-result--warn').isVisible());
  // Letzter Scan lässt sich abrufen (nur eigene Scans)
  await p.getByRole('button', { name: 'Nächstes Ticket' }).click();
  await p.getByRole('button', { name: 'Letzten Scan erneut abrufen' }).click();
  await p.waitForSelector('.ci-result:has-text("Letzter gespeicherter Scan")');
  assert.equal(await p.locator('[data-action="ci-admit"]').count(), 0, 'kein Einlass aus einem alten Ergebnis');
  // Touch-Ziele mindestens 44 px hoch
  const small = await p.evaluate(() => [...document.querySelectorAll('.checkin-page button, .checkin-page summary, .checkin-page label.btn')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim()));
  assert.deepEqual(small, []);
  await noOverflow(p);
  assert.deepEqual(p.errors, []);
});

// Kamera: Chromium mit künstlicher Kamera, die das Foto des QR-Codes zeigt (Y4M-Video)
await check('Kamera: QR-Code wird live erkannt und geprüft', async () => {
  const gray = state.desktop.gray; const W = 320; const H = 320;
  const frame = Buffer.concat([Buffer.from('FRAME\n'), Buffer.from(gray), Buffer.alloc((W / 2) * (H / 2) * 2, 128)]);
  const y4m = join(tmp, 'qr.y4m');
  writeFileSync(y4m, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`), ...Array(20).fill(frame)]));
  const req = createRequire(import.meta.url);
  let pw; try { pw = req('playwright'); } catch { pw = createRequire(join(execSync('npm root -g').toString().trim(), '/'))('playwright'); }
  const b = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`] });
  try {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'de-DE', permissions: ['camera'] });
    await ctx.addCookies(sessions.get('ines@example.org'));
    const p = await ctx.newPage();
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${BASE}#/einlass/${EV}`);
    await p.getByRole('button', { name: 'Kamera starten' }).click();
    await p.waitForSelector('#ci-video-wrap:not([hidden])');
    // Das Ticket aus der Desktop-Runde ist schon eingelassen → die Kamera muss „Bereits eingecheckt“ melden
    await p.waitForSelector('.ci-result--warn:has-text("Bereits eingecheckt")', { timeout: 15000 });
    if (SHOTS) await p.screenshot({ path: join(SHOTS, 'tickets-12-kamera-mobil.png') });
    const live = () => p.evaluate(() => document.getElementById('ci-video')?.srcObject?.getVideoTracks().some((t) => t.readyState === 'live') ?? false);
    assert.equal(await p.locator('#ci-cam-switch').isHidden(), true, 'nur eine Kamera → kein Wechsel-Knopf');
    // App in den Hintergrund: Kamera aus; zurück: Kamera läuft wieder
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    assert.equal(await live(), false, 'im Hintergrund aus');
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await p.waitForFunction(() => document.getElementById('ci-video')?.srcObject?.getVideoTracks().some((t) => t.readyState === 'live'));
    // Seite verlassen: Kamera aus
    await p.goto(`${BASE}#/tickets`); await p.waitForSelector('main h1');
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('video')].length), 0);
    await p.goBack(); await p.waitForSelector('.ci-scan');
    await p.getByRole('button', { name: /Kamera (starten|beenden)/ }).first().waitFor();
    if (await p.getByRole('button', { name: 'Kamera starten' }).count()) await p.getByRole('button', { name: 'Kamera starten' }).click();
    await p.waitForSelector('#ci-video-wrap:not([hidden])');
    await p.getByRole('button', { name: 'Kamera beenden' }).click();
    assert.equal(await p.evaluate(() => document.getElementById('ci-video').srcObject?.getVideoTracks().some((t) => t.readyState === 'live') ?? false), false, 'Kamera ist aus');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

await check('Weitergabe: Veranstaltung erlaubt sie, Link teilen, andere Person übernimmt, alter Zugang endet (mobil)', async () => {
  const vp = VIEWPORTS.find(([n]) => n === 'mobil')[1];
  // 1. Veranstaltung erlaubt die Weitergabe für „Ermäßigt“ (Checkbox im Bearbeiten-Dialog)
  const org = await newPage(vp);
  await loginWith(org, 'kultur@example.org', `/veranstaltungen/verwalten/${EV}?tab=tickets`);
  await org.waitForSelector('.queue-item:has-text("Ermäßigt")');
  await org.locator('.queue-item:has-text("Ermäßigt")').getByRole('button', { name: 'Bearbeiten' }).click();
  await org.locator('#tt-transferable').check();
  await org.locator('dialog').getByRole('button', { name: 'Speichern' }).click();
  await org.waitForSelector('.queue-item:has-text("Ermäßigt"):has-text("Weitergabe erlaubt")');
  const typeId = await org.evaluate(async (ev) => (await (await fetch(`/api/events/${ev}/tickets/admin`)).json()).types.find((t) => t.name === 'Ermäßigt').id, EV);
  // 2. Hanne holt ein Ticket und erstellt den Link
  const a = await newPage(vp);
  await loginWith(a, 'hanne@example.org', '/tickets');
  const tk = await a.evaluate(async ({ ev, typeId }) => {
    const j = (r) => r.json(); const h = { 'Content-Type': 'application/json' };
    const o = await j(await fetch(`/api/events/${ev}/ticket-orders`, { method: 'POST', headers: h, body: JSON.stringify({ items: [{ typeId, quantity: 1 }], idempotencyKey: crypto.randomUUID() }) }));
    return (await j(await fetch(`/api/ticket-orders/${o.order.id}/confirm`, { method: 'POST', headers: h, body: '{}' }))).order.tickets[0];
  }, { ev: EV, typeId });
  await a.goto(`${BASE}#/tickets/${tk}`);
  await a.getByRole('button', { name: 'Ticket weitergeben' }).click();
  await a.locator('dialog').getByRole('button', { name: 'Link erstellen' }).click();
  await a.waitForSelector('#tx-url');
  const link = await a.inputValue('#tx-url');
  assert.match(link, /#\/ticket-uebernehmen\/[A-Za-z0-9_-]{32}$/);
  await shot(a, 'tickets-18-weitergabe-link-mobil');
  await a.locator('dialog').getByRole('button', { name: 'Fertig' }).click();
  await a.waitForSelector('text=Weitergabe-Link ist offen');
  assert.ok(await a.locator('.eticket__qr img').isVisible(), 'bis zur Annahme gilt das Ticket weiter');
  const hash = link.slice(link.indexOf('#'));
  // 3. Ohne Anmeldung: Vorschau ohne Anschrift, Knopf führt zur Anmeldung
  const anon = await newPage(vp);
  await anon.goto(`${BASE}${hash}`);
  await anon.waitForSelector('text=Ticket übernehmen');
  await anon.getByRole('link', { name: 'Anmelden und übernehmen' }).waitFor();
  assert.doesNotMatch(await anon.locator('main').textContent(), /Am Rathaus 4/);
  await shot(anon, 'tickets-19-weitergabe-vorschau-mobil');
  // 4. Helga übernimmt
  const b = await newPage(vp);
  await loginWith(b, 'helga@example.org', hash.slice(1));
  await b.getByRole('button', { name: 'Ticket übernehmen' }).click();
  await b.waitForSelector('text=Das Ticket gehört jetzt Ihnen');
  await b.getByRole('link', { name: 'Ticket öffnen' }).click();
  await b.waitForSelector('.eticket__qr img');
  await shot(b, 'tickets-20-weitergabe-uebernommen-mobil');
  await noOverflow(b); noErrors(b);
  // 5. Hanne: Ticket ist weg; Link ist verbraucht
  // Phase 13: OHNE Neuladen – die offene Ticketseite der früheren Inhaberin fragt selbst nach und zeigt den alten QR-Code nicht weiter
  assert.match(await a.evaluate(() => location.hash), new RegExp(`#/tickets/${tk}$`), 'Seite blieb offen');
  await a.waitForSelector('text=Ticket nicht gefunden', { timeout: 25000 });
  assert.equal(await a.locator('.eticket__qr img').count(), 0, 'alter QR-Code verschwindet');
  await a.waitForSelector('text=gehört es jetzt der anderen Person');
  await shot(a, 'tickets-23-weitergabe-alte-seite-mobil');
  await a.reload(); await a.waitForSelector('text=Ticket nicht gefunden'); // auch nach Neuladen
  await a.goto(`${BASE}#/tickets`); await a.waitForSelector('main h1');
  assert.equal(await a.locator(`a[href="#/tickets/${tk}"]`).count(), 0, 'nicht mehr unter „Meine Tickets“');
  await anon.reload(); await anon.waitForSelector('text=Link nicht mehr gültig');
  noErrors(a); noErrors(anon); noErrors(org);
});

// ---------------------------------------------------------------- Barrierefreiheit (Phase 12)
// axe-core (WCAG 2.1 A/AA, automatisch prüfbarer Teil) auf allen Ticket- und Einlassansichten; dazu Tastatur und 200 % Zoom.
// Automatische Prüfungen finden nur einen Teil der Probleme – ein Test mit Screenreader und echten Menschen bleibt offen.
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
async function axe(p, label) {
  // Über das Entwicklerprotokoll einspielen: die Seite selbst verbietet Inline-Skripte (CSP, Phase 17) – das bleibt so
  await p.evaluate(AXE);
  const r = await p.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`));
  assert.deepEqual(r, [], `${label}: ${r.join('\n')}`);
}
await check('Barrierefreiheit: axe-core (WCAG 2.1 AA) auf Ticketauswahl, Meine Tickets, Ticket, Übernahme, Verwaltung, Einlass – mobil', async () => {
  const vp = VIEWPORTS.find(([n]) => n === 'mobil')[1];
  const p = await newPage(vp);
  await loginWith(p, 'helga@example.org', `/veranstaltung/${EV}`);
  await p.waitForSelector('.ticket-type'); await axe(p, 'Ticketauswahl');
  await p.goto(`${BASE}#/tickets`); await p.waitForSelector('.ticket-card'); await axe(p, 'Meine Tickets');
  await p.locator('a.ticket-card').first().click(); await p.waitForSelector('.eticket'); await axe(p, 'Ticket');
  const k = await newPage(vp);
  await loginWith(k, 'kultur@example.org', `/veranstaltungen/verwalten/${EV}?tab=tickets`);
  await k.waitForSelector('.tk-kpis'); await axe(k, 'Ticketverwaltung');
  const e = await newPage(vp);
  await loginWith(e, 'ines@example.org', `/einlass/${EV}`);
  await e.waitForSelector('.ci-scan'); await axe(e, 'Einlass');
  await e.locator('details:has(#ci-code) > summary').click();
  await e.fill('#ci-code', 'AAAA BBBB CCCC DDDD EEEE FFFF GGGG HHHH');
  await e.getByRole('button', { name: 'Code prüfen' }).click();
  await e.waitForSelector('.ci-result:not(.ci-result--idle)'); await axe(e, 'Einlass mit Ergebnis');
  const anon = await newPage(vp);
  await anon.goto(`${BASE}#/ticket-uebernehmen/xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`); await anon.waitForSelector('main h1'); await axe(anon, 'Übernahme (ungültiger Link)');
});
await check('Barrierefreiheit: Einlass nur mit Tastatur; Ergebnis wird angesagt (Live-Region), nicht nur über Farbe', async () => {
  const p = await newPage(VIEWPORTS.find(([n]) => n === 'desktop')[1]);
  await loginWith(p, 'ines@example.org', `/einlass/${EV}`);
  await p.waitForSelector('.ci-scan');
  // Mit Tab bis zum Code-Feld, Code tippen, Enter
  let reached = false;
  for (let i = 0; i < 60 && !reached; i++) {
    await p.keyboard.press('Tab');
    const a = await p.evaluate(() => { const el = document.activeElement; return el?.id === 'ci-code' ? 'code' : el?.tagName === 'SUMMARY' && el.parentElement.querySelector('#ci-code') && !el.parentElement.open ? 'summary' : ''; });
    if (a === 'summary') await p.keyboard.press('Enter'); // Bereich „Ohne Kamera“ per Tastatur aufklappen
    reached = a === 'code';
  }
  assert.ok(reached, 'Code-Feld per Tab erreichbar');
  await p.keyboard.type('AAAA BBBB CCCC DDDD EEEE FFFF GGGG HHHH'); await p.keyboard.press('Enter');
  const res = p.locator('.ci-result:not(.ci-result--idle)');
  await res.waitFor();
  // Die Live-Region ist der feste Container (schon beim Laden vorhanden), sonst sagen Screenreader neu eingefügte Inhalte oft nicht an
  assert.equal(await p.locator('#ci-result').getAttribute('aria-live'), 'assertive', 'Ergebnis als Live-Region');
  const txt = (await res.textContent()).trim();
  assert.match(txt, /Unbekannter Code/, 'Ergebnis steht als Text da, nicht nur als Farbe');
  assert.ok(await res.locator('svg').count() > 0, 'zusätzlich ein Symbol');
  // Sichtbarer Fokusrahmen auf Knöpfen
  await p.keyboard.press('Tab');
  const outline = await p.evaluate(() => { const s = getComputedStyle(document.activeElement); return `${s.outlineStyle} ${s.outlineWidth} ${s.boxShadow}`; });
  assert.ok(!/^none 0px none$/.test(outline), `Fokus sichtbar: ${outline}`);
});
await check('Barrierefreiheit: 200 % Zoom (Desktop 1280 px → 640 CSS-Pixel) ohne waagerechtes Scrollen; Touch-Ziele ≥ 44 px', async () => {
  const p = await newPage({ width: 640, height: 450 }); // entspricht 1280×900 bei 200 % Browser-Zoom
  await loginWith(p, 'helga@example.org', '/tickets');
  await p.waitForSelector('.ticket-card'); await noOverflow(p);
  await p.locator('a.ticket-card').first().click(); await p.waitForSelector('.eticket'); await noOverflow(p);
  await shot(p, 'tickets-21-zoom200-ticket');
  const small = await p.evaluate(() => [...document.querySelectorAll('main .btn, main button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim()));
  assert.deepEqual(small, [], 'Knöpfe mindestens 44 px hoch');
  const e = await newPage({ width: 640, height: 450 });
  await loginWith(e, 'ines@example.org', `/einlass/${EV}`);
  await e.waitForSelector('.ci-scan'); await noOverflow(e);
  await shot(e, 'tickets-22-zoom200-einlass');
});

await finish();
