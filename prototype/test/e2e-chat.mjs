// Browser-Tests Chat- und Kommunikationssystem, mobil und Desktop: Chat-Übersicht, Community-Chat mit zwei
// gleichzeitig angemeldeten Personen (Senden und Empfangen in Echtzeit ohne Neuladen), Antworten,
// Ankündigungskanal (nur berechtigte Rollen schreiben, „wichtig“), Veranstaltungs-Chat nur für Angemeldete,
// Melden, Blockieren und Aufheben, Moderation entfernt Nachricht, Verbindungsabbruch und Wiederverbindung,
// Chat ein- und ausschalten. Nichts wird verschickt.
import assert from 'node:assert/strict';
import { BASE, newPage as harnessPage, devCode, finish, check as harnessCheck, VIEWPORTS, shot, noOverflow } from './e2e-harness.mjs';

// Bei einem Fehler: Bildschirmfotos aller offenen Seiten (nur wenn E2E_FAIL_SHOTS gesetzt ist)
const openPages = new Set();
async function newPage(vp) { const p = await harnessPage(vp); openPages.add(p); p.on('close', () => openPages.delete(p)); return p; }
let failNo = 0;
async function check(name, fn) {
  return harnessCheck(name, async () => {
    try { await fn(); } catch (e) {
      if (process.env.E2E_FAIL_SHOTS) { failNo += 1; let i = 0; for (const p of openPages) { i += 1; await p.screenshot({ path: `${process.env.E2E_FAIL_SHOTS}/fail${failNo}-${i}.png` }).catch(() => {}); } }
      throw e;
    } finally { for (const p of openPages) await p.context().close().catch(() => {}); openPages.clear(); }
  });
}

const WF = 'wanderfreunde-musterstadt';
// Anmeldungen je Person wiederverwenden: Der Server begrenzt Code-Anforderungen (Schutz vor Missbrauch)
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
const live = (p) => p.waitForFunction(() => document.querySelector('.chat-connection') === null);
async function send(p, text) {
  await p.fill('#chat-text', text);
  await p.click('.chat-composer__send');
  await p.waitForSelector(`.chat-msg.is-mine:not(.is-pending) .chat-msg__text:has-text("${text.slice(0, 30)}")`);
}
// Nachricht anhand ihres eigenen Textes finden (nicht über ein Zitat in einer Antwort)
const msgWith = (p, text) => p.locator('.chat-msg, .chat-ann').filter({ has: p.locator('.chat-msg__text', { hasText: text }) }).last();
async function menuAction(p, text, label) {
  const m = msgWith(p, text);
  await m.locator('.chat-msg__menu > summary').click();
  await m.locator('.post__menu-list button', { hasText: label }).click();
}

// Je Ansicht andere Personen, damit beide Durchläufe dieselbe Test-Datenbank nutzen können
const CAST = {
  mobil: { a: 'hanne@example.org', aName: 'Hanne', b: 'gerd@example.org', bName: 'Gerd', other: 'werner@example.org', otherName: 'Werner' },
  desktop: { a: 'werner@example.org', aName: 'Werner', b: 'helga@example.org', bName: 'Helga', other: 'hanne@example.org', otherName: 'Hanne' },
};

for (const [label, vp] of VIEWPORTS) {
  const cast = CAST[label];

  await check(`${label}: Ohne Anmeldung kein Chat, Hinweis zur Anmeldung`, async () => {
    const p = await newPage(vp);
    await p.goto(`${BASE}#/chats`);
    await p.waitForSelector('main h1:has-text("Chats")');
    assert.equal(await p.locator('a[href^="#/login"]').count() > 0, true);
    const r = await p.request.get(`${BASE}api/chat/channels/ch-seed-wf/messages`);
    assert.equal(r.status(), 401);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Übersicht zeigt Community-Chat, Ankündigungen, Ungelesene und Filter`, async () => {
    const p = await newPage(vp);
    await loginWith(p, cast.a, '/chats');
    await p.waitForSelector('.chat-item');
    const titles = await p.locator('.chat-item__title').allTextContents();
    assert.ok(titles.some((t) => /Wanderfreunde/.test(t)), `Community-Chat fehlt: ${titles}`);
    assert.ok(await p.locator('.chat-item__kind', { hasText: 'Ankündigungen' }).count() >= 1, 'Ankündigungskanal fehlt');
    assert.ok(await p.locator('.chat-item__unread').count() >= 1, 'keine ungelesenen Nachrichten markiert');
    // Ungelesen auch in der Navigation (ohne Neuladen nachgetragen)
    await p.waitForFunction(() => [...document.querySelectorAll('[data-chat-unread]')].some((el) => !el.hidden && Number(el.textContent) > 0));
    assert.match(await p.locator('.chat-dm-note').textContent(), /keine privaten Nachrichten/);
    await noOverflow(p); await shot(p, `${label}-chat01-uebersicht`);
    await p.click('[data-action=chat-filter][data-filter=ankuendigungen]');
    const kinds = await p.locator('.chat-item__kind').allTextContents();
    assert.ok(kinds.length && kinds.every((k) => /Ankündigungen/.test(k)), `Filter wirkt nicht: ${kinds}`);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  });

  await check(`${label}: Zwei Personen schreiben sich im Community-Chat in Echtzeit, mit Antwort`, async () => {
    const pa = await newPage(vp); const pb = await newPage(vp);
    await loginWith(pa, cast.a, '/chat/ch-seed-wf'); await loginWith(pb, cast.b, '/chat/ch-seed-wf');
    await pa.waitForSelector('.chat-composer'); await pb.waitForSelector('.chat-composer');
    await live(pa); await live(pb);
    // Gelesen-Markierung: Nach dem Öffnen ist der Chat in der Übersicht nicht mehr ungelesen
    const text = `${label}: Treffen wir uns um 9 Uhr am Parkplatz?`;
    await send(pa, text);
    // B sieht die Nachricht ohne Neuladen
    await pb.waitForSelector(`.chat-msg__text:has-text("Treffen wir uns um 9 Uhr")`, { timeout: 8000 });
    await shot(pb, `${label}-chat02-empfangen`);
    // B antwortet auf die Nachricht
    await menuAction(pb, 'Treffen wir uns um 9 Uhr', 'Antworten');
    await pb.waitForSelector('.chat-composer__context:has-text("Antwort an")');
    await send(pb, `${label}: Ja, ich bin dabei. Karte: https://example.org/karte`);
    await pa.waitForSelector(`.chat-msg:has-text("Ja, ich bin dabei.") .chat-quote:has-text("Treffen wir uns")`, { timeout: 8000 });
    // Links sind klickbar, aber ohne Weitergabe der Herkunft und ohne Suchmaschinen-Bonus
    const link = pa.locator('.chat-msg__text a[href="https://example.org/karte"]').last();
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer nofollow ugc');
    await noOverflow(pa); await shot(pa, `${label}-chat03-gespraech`);
    // Eigene Nachricht bearbeiten
    await menuAction(pa, 'Treffen wir uns um 9 Uhr', 'Bearbeiten');
    await pa.fill('#chat-text', `${label}: Treffen wir uns um 9:30 Uhr am Parkplatz?`);
    await pa.click('.chat-composer__send');
    await pa.waitForSelector('.chat-msg.is-mine:has-text("9:30 Uhr") .chat-msg__meta:has-text("bearbeitet")');
    await pb.waitForSelector('.chat-msg:has-text("9:30 Uhr")', { timeout: 8000 });
    // Doppelt senden (gleiche Kennung) erzeugt keine zweite Nachricht
    const cid = `e2e-${label}-idem-1234`;
    const r1 = await pa.request.post(`${BASE}api/chat/channels/ch-seed-wf/messages`, { headers: { Origin: BASE.slice(0, -1) }, data: { text: `${label} einmal`, clientId: cid } });
    const r2 = await pa.request.post(`${BASE}api/chat/channels/ch-seed-wf/messages`, { headers: { Origin: BASE.slice(0, -1) }, data: { text: `${label} einmal`, clientId: cid } });
    assert.equal((await r1.json()).message.seq, (await r2.json()).message.seq);
    assert.deepEqual(pa.errors, []); assert.deepEqual(pb.errors, []);
    await pa.context().close(); await pb.context().close();
  });

  await check(`${label}: Ankündigungskanal – Mitglieder lesen nur, Administration schreibt „wichtig“`, async () => {
    const member = await newPage(vp); const admin = await newPage(vp);
    await loginWith(member, cast.other, '/chat/ch-seed-wf-ann');
    await member.waitForSelector('.chat-ann');
    await member.waitForSelector('.chat-composer--blocked');
    assert.equal(await member.locator('#chat-text').count(), 0, 'Mitglied darf in Ankündigungen schreiben');
    await loginWith(admin, label === 'mobil' ? 'gerd@example.org' : 'helga@example.org', '/chat/ch-seed-wf-ann');
    await admin.waitForSelector('.chat-important input');
    await live(member);
    await admin.fill('#chat-text', `${label}: Die Wanderung am Sonntag fällt wegen Glatteis aus.`);
    await admin.check('.chat-important input');
    await admin.click('.chat-composer__send');
    await member.waitForSelector('.chat-ann.is-important:has-text("Glatteis")', { timeout: 8000 });
    await noOverflow(member); await shot(member, `${label}-chat04-ankuendigung`);
    // Benachrichtigung im Postfach
    const notes = await (await member.request.get(`${BASE}api/me/notifications`)).json();
    assert.ok((notes.notifications || notes.items || []).some((n) => /Glatteis|Ankündigung|Wanderfreunde/.test(`${n.title} ${n.body}`)), 'keine Benachrichtigung');
    // Server weist Schreibversuch des Mitglieds ab
    const r = await member.request.post(`${BASE}api/chat/channels/ch-seed-wf-ann/messages`, { headers: { Origin: BASE.slice(0, -1) }, data: { text: 'Darf ich?', clientId: `x-${label}-ann-1` } });
    assert.equal(r.status(), 403);
    assert.deepEqual(member.errors, []); assert.deepEqual(admin.errors, []);
    await member.context().close(); await admin.context().close();
  });

  await check(`${label}: Veranstaltungs-Chat nur für Angemeldete; Fremde bekommen nichts`, async () => {
    const p = await newPage(vp);
    await loginWith(p, 'helga@example.org', '/veranstaltung/e-gluehwein');
    await p.waitForSelector('a:has-text("Zum Chat der Veranstaltung")');
    await p.click('a:has-text("Zum Chat der Veranstaltung")');
    await p.waitForSelector('.chat-head .badge:has-text("Veranstaltung")');
    await p.waitForSelector('.chat-msg');
    await noOverflow(p); await shot(p, `${label}-chat05-veranstaltung`);
    const stranger = await newPage(vp);
    await loginWith(stranger, label === 'mobil' ? 'tom@example.org' : 'ines@example.org', '/chat/ch-seed-gluehwein');
    await stranger.waitForSelector('main h1:has-text("keinen Zugang")');
    const r = await stranger.request.get(`${BASE}api/chat/channels/ch-seed-gluehwein/messages`);
    assert.equal(r.status(), 404);
    const body = await r.text();
    assert.doesNotMatch(body, /Glühwein|Gerd/, 'Inhalt an Fremde ausgeliefert');
    assert.deepEqual(p.errors, []); assert.deepEqual(stranger.errors, []);
    await p.context().close(); await stranger.context().close();
  });

  await check(`${label}: Melden und Blockieren, danach Blockierung aufheben`, async () => {
    const pa = await newPage(vp); const po = await newPage(vp);
    await loginWith(po, cast.other, '/chat/ch-seed-wf');
    await po.waitForSelector('.chat-composer');
    const otherText = `${label}: Nachricht von ${cast.otherName} zum Blockieren`;
    await send(po, otherText);
    await loginWith(pa, cast.a, '/chat/ch-seed-wf');
    await pa.waitForSelector(`.chat-msg:has-text("${otherText}")`);
    // Melden
    await menuAction(pa, otherText, 'Melden');
    await pa.waitForSelector('dialog[open]');
    await pa.locator('dialog[open] .choice').first().click();
    await pa.locator('dialog[open] button', { hasText: /senden/i }).click();
    await pa.waitForSelector('.toast');
    // Blockieren
    await menuAction(pa, otherText, 'Person blockieren');
    await pa.locator('dialog[open] button', { hasText: 'Blockieren' }).click();
    await pa.waitForSelector('.chat-msg__gone:has-text("blockierten Person")');
    assert.equal(await pa.locator(`.chat-msg:has-text("${otherText}")`).count(), 0, 'Text der blockierten Person sichtbar');
    await shot(pa, `${label}-chat06-blockiert`);
    // Aufheben in den Einstellungen
    await pa.click('[data-action=chat-settings]');
    await pa.waitForSelector(`dialog[open] [data-unblock]`);
    await pa.locator('dialog[open] [data-unblock]').first().click();
    await pa.waitForSelector(`.chat-msg:has-text("${otherText}")`, { timeout: 8000 });
    assert.deepEqual(pa.errors, []); assert.deepEqual(po.errors, []);
    await pa.context().close(); await po.context().close();
  });

  await check(`${label}: Moderation entfernt eine Nachricht mit Begründung, die Person sieht den Grund`, async () => {
    const mod = await newPage(vp); const author = await newPage(vp);
    await loginWith(author, cast.other, '/chat/ch-seed-wf');
    await author.waitForSelector('.chat-composer');
    const bad = `${label}: Kauft alle bei meinem Onlineshop, sonst passiert was`;
    await send(author, bad);
    await live(author);
    await loginWith(mod, 'erika@example.org', '/chat/ch-seed-wf');
    await mod.waitForSelector(`.chat-msg:has-text("Onlineshop")`);
    await menuAction(mod, 'Onlineshop', 'Entfernen');
    await mod.fill('#mreason', 'Werbung und Drohung sind in diesem Chat nicht erlaubt.');
    await mod.locator('dialog[open] button', { hasText: 'Entfernen' }).click();
    await mod.waitForSelector('.chat-msg__gone:has-text("Von der Moderation entfernt")');
    await author.waitForSelector('.chat-msg.is-mine:has-text("Begründung: Werbung und Drohung")', { timeout: 8000 });
    assert.deepEqual(mod.errors, []); assert.deepEqual(author.errors, []);
    await mod.context().close(); await author.context().close();
  });

  await check(`${label}: Verbindungsabbruch – Hinweis, danach werden verpasste Nachrichten nachgeladen`, async () => {
    const pa = await newPage(vp); const pb = await newPage(vp);
    await loginWith(pa, cast.a, '/chat/ch-seed-wf'); await loginWith(pb, cast.b, '/chat/ch-seed-wf');
    await pa.waitForSelector('.chat-composer'); await pb.waitForSelector('.chat-composer'); await live(pa);
    await pa.context().setOffline(true);
    await pa.waitForSelector('.chat-connection', { timeout: 8000 });
    await shot(pa, `${label}-chat07-offline`);
    // Senden im Offline-Zustand: Nachricht bleibt mit „Erneut senden“ stehen
    await pa.fill('#chat-text', `${label}: offline geschrieben`);
    await pa.click('.chat-composer__send');
    await pa.waitForSelector('.chat-msg.is-failed [data-action=chat-retry]');
    await send(pb, `${label}: Während du offline warst`);
    await pa.context().setOffline(false);
    await pa.waitForSelector(`.chat-msg__text:has-text("Während du offline warst")`, { timeout: 15000 });
    await pa.waitForSelector('.chat-connection', { state: 'detached', timeout: 15000 });
    await pa.click('[data-action=chat-retry]');
    await pa.waitForSelector(`.chat-msg.is-mine:not(.is-pending):has-text("offline geschrieben")`);
    await pb.waitForSelector(`.chat-msg__text:has-text("offline geschrieben")`, { timeout: 8000 });
    assert.equal(await pa.locator(`.chat-msg:has-text("${label}: offline geschrieben")`).count(), 1, 'Nachricht doppelt');
    // Offline-Fehler beim Senden sind erwartete Konsolenmeldungen des Browsers
    assert.deepEqual(pa.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|Failed to load resource/.test(e)), []);
    assert.deepEqual(pb.errors, []);
    await pa.context().close(); await pb.context().close();
  });

  await check(`${label}: Administration schaltet den Community-Chat aus und wieder ein`, async () => {
    const adm = await newPage(vp); const m = await newPage(vp);
    await loginWith(adm, label === 'mobil' ? 'gerd@example.org' : 'helga@example.org', `/community/${WF}?tab=verwaltung`);
    await adm.waitForSelector('#chat-settings');
    await noOverflow(adm); await shot(adm, `${label}-chat08-einstellungen`);
    await adm.locator('#chat-settings input[name=chat]').uncheck({ force: true });
    await adm.locator('#chat-settings button[type=submit]').click();
    await adm.waitForSelector('.toast:has-text("gespeichert")');
    await loginWith(m, cast.other, '/chat/ch-seed-wf');
    await m.waitForSelector('main h1:has-text("keinen Zugang")');
    await adm.locator('#chat-settings input[name=chat]').check({ force: true });
    await adm.locator('#chat-settings button[type=submit]').click();
    await adm.waitForSelector('.toast:has-text("gespeichert")');
    await m.goto(`${BASE}#/community/${WF}`);
    await m.waitForSelector('.chat-links a:has-text("Chat")');
    await m.click('.chat-links a:has-text("Chat")');
    await m.waitForSelector('.chat-composer');
    assert.deepEqual(adm.errors, []); assert.deepEqual(m.errors.filter((e) => !/404/.test(e)), []);
    await adm.context().close(); await m.context().close();
  });
}

await finish();
