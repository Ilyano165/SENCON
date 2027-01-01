// API-Tests: node --test test/api.test.js
// Jeder Test startet einen eigenen Server mit frischer Datenbank in einem temporären Ordner.
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';
import { loadConfig } from '../server/config.js';

import { NOW, start, client, login, book } from './helpers.js';


// ---------- Aktivitäten ----------

test('öffentliche Liste enthält nur freigegebene, qualifizierte Aktivitäten', async () => {
  const s = await start();
  try {
    const { body } = await client(s.base).get('/api/activities');
    const ids = body.activities.map((a) => a.id);
    assert.equal(ids.length, 13);
    assert.ok(!ids.includes('a14'), 'a14 wartet auf Prüfung und darf nicht erscheinen');
    // Aussetzen: verschwindet sofort aus Liste und Detail
    await s.db.prepare("UPDATE activities SET status = 'suspended' WHERE id = 'a3'").run();
    const after = await client(s.base).get('/api/activities');
    assert.ok(!after.body.activities.some((a) => a.id === 'a3'));
    assert.equal((await client(s.base).get('/api/activities/a3')).status, 404);
    assert.equal((await client(s.base).get('/api/activities/a14')).status, 404);
    // Fehlende Zusage oder gleiche Person als Vertretung → nicht öffentlich
    await s.db.prepare("UPDATE activities SET welcome_promise = 0 WHERE id = 'a2'").run();
    await s.db.prepare("UPDATE activities SET deputy_key = contact_key WHERE id = 'a5'").run();
    const ids2 = (await client(s.base).get('/api/activities')).body.activities.map((a) => a.id);
    assert.ok(!ids2.includes('a2') && !ids2.includes('a5'));
  } finally { await s.stop(); }
});

test('Erwartungskarte vollständig, Telefonnummern nur für Angemeldete', async () => {
  const s = await start();
  try {
    const { status, body } = await client(s.base).get('/api/activities/a1');
    assert.equal(status, 200);
    const a = body.activity;
    for (const k of ['what', 'schedule', 'effort', 'cost', 'bring', 'access', 'weather', 'meeting', 'place', 'description']) assert.ok(a[k] !== undefined, `Feld ${k} fehlt`);
    assert.equal(a.meeting.label, 'Kiosk am Waldparkplatz');
    assert.equal(a.meetingPhone, undefined, 'Treffpunkt-Telefon nur für Angemeldete (NEW-06)');
    const list = (await client(s.base).get('/api/activities')).body;
    assert.ok(!/0171|0555|phone/i.test(JSON.stringify(list.activities)), 'öffentliche Liste ohne Telefonnummern');
    // Nach der Anmeldung: Nummer in „Meine Termine“
    const p = await login(s.base, 'tel@example.org');
    await book(p, 'a1', '2026-12-12');
    const mine = (await p.get('/api/me/bookings')).body.activities.find((x) => x.id === 'a1');
    assert.deepEqual(mine.meetingPhone, { number: '0171 555 0101', label: 'Telefon von Gerd (freigegeben)' });
    assert.ok(!JSON.stringify(list.contacts).includes('phone'), 'Kontaktliste darf keine Nummern enthalten');
    assert.ok(!JSON.stringify(list.providers).includes('responsible'));
  } finally { await s.stop(); }
});

test('Teilnahmezahlen entsprechen den Datensätzen', async () => {
  const s = await start();
  try {
    const a1 = (await client(s.base).get('/api/activities/a1')).body.activity.occs.find((o) => o.date === '2026-12-12');
    const db = await s.db.prepare("SELECT SUM(1 + companions) AS t, SUM(first_visit) AS f FROM bookings WHERE activity_id = 'a1' AND date = '2026-12-12' AND status = 'active'").get();
    assert.equal(a1.total, db.t); assert.equal(a1.fresh, db.f);
    assert.equal(a1.total, 6); assert.equal(a1.fresh, 2);
  } finally { await s.stop(); }
});

// ---------- Konto ----------

test('Registrierung: Code, Profil, Sitzung; gleiche Antwort für bekannte und unbekannte Adressen', async () => {
  const s = await start();
  try {
    const anon = client(s.base);
    const known = await anon.post('/api/auth/request-code', { contact: 'monika@example.org' });
    const unknown = await anon.post('/api/auth/request-code', { contact: 'neu@example.org' });
    assert.deepEqual(Object.keys(known.body).sort(), Object.keys(unknown.body).sort());
    assert.equal(known.body.channel, unknown.body.channel);

    const c = await login(s.base, 'Neu@Example.org', { firstName: 'Erika', plz: '54321', rulesAccepted: true });
    const me = await c.get('/api/me');
    assert.equal(me.body.user.firstName, 'Erika');
    assert.equal(me.body.user.contact, 'neu@example.org', 'E-Mail wird normalisiert');
    // Code im Klartext nicht in der Datenbank
    assert.ok(!(await s.db.prepare('SELECT code_hash FROM auth_codes').all()).some((r) => /^\d{6}$/.test(r.code_hash)));
    // Abmelden beendet die Sitzung serverseitig
    const old = c.cookie;
    await c.post('/api/auth/logout');
    const again = await fetch(s.base + '/api/me', { headers: { Cookie: old } }).then((r) => r.json());
    assert.equal(again.user, null);
  } finally { await s.stop(); }
});

test('Bestehendes Konto meldet sich ohne Profilschritt an', async () => {
  const s = await start();
  try {
    const c = client(s.base);
    await c.post('/api/auth/request-code', { contact: 'monika@example.org' });
    const code = (await c.get('/api/dev/outbox?to=monika@example.org')).body.message.body.match(/\d{6}/)[0];
    const v = await c.post('/api/auth/verify', { contact: 'monika@example.org', code });
    assert.equal(v.body.status, 'signed_in');
    assert.equal(v.body.user.firstName, 'Monika');
  } finally { await s.stop(); }
});

test('Falsche Codes: Hinweis auf Restversuche, Sperre nach 5 Versuchen, Code nur einmal gültig', async () => {
  const s = await start();
  try {
    const c = client(s.base);
    await c.post('/api/auth/request-code', { contact: 'x@example.org' });
    const code = (await c.get('/api/dev/outbox?to=x@example.org')).body.message.body.match(/\d{6}/)[0];
    const wrong = code === '000000' ? '111111' : '000000';
    const r1 = await c.post('/api/auth/verify', { contact: 'x@example.org', code: wrong });
    assert.equal(r1.status, 422); assert.match(r1.body.message, /Noch 4 Versuche/);
    for (let i = 0; i < 3; i++) await c.post('/api/auth/verify', { contact: 'x@example.org', code: wrong });
    const r5 = await c.post('/api/auth/verify', { contact: 'x@example.org', code: wrong });
    assert.equal(r5.status, 429);
    const late = await c.post('/api/auth/verify', { contact: 'x@example.org', code });
    assert.equal(late.status, 429, 'nach Sperre hilft auch der richtige Code nicht');
    // neuer Code, einmal gültig
    await c.post('/api/auth/request-code', { contact: 'x@example.org' });
    const code2 = (await c.get('/api/dev/outbox?to=x@example.org')).body.message.body.match(/\d{6}/)[0];
    assert.equal((await c.post('/api/auth/verify', { contact: 'x@example.org', code: code2 })).status, 200);
    assert.equal((await c.post('/api/auth/verify', { contact: 'x@example.org', code: code2 })).status, 422);
  } finally { await s.stop(); }
});

test('Eingaben werden serverseitig geprüft', async () => {
  const s = await start();
  try {
    const c = client(s.base);
    assert.equal((await c.post('/api/auth/request-code', { contact: '0555 123456' })).body.error, 'invalid_contact');
    assert.equal((await c.post('/api/auth/request-code', { contact: '+44 7700 900123' })).body.error, 'invalid_contact');
    const v = await c.post('/api/auth/register', { signupToken: 'erfunden', firstName: 'A', plz: '12', rulesAccepted: false });
    assert.equal(v.status, 422);
    assert.deepEqual(Object.keys(v.body.fields).sort(), ['firstName', 'plz', 'rules']);
    const t = await c.post('/api/auth/register', { signupToken: 'erfunden', firstName: 'Anna', plz: '12345', rulesAccepted: true });
    assert.equal(t.status, 401, 'ohne gültige Code-Bestätigung kein Konto');
    // Nur JSON, keine fremde Herkunft
    const form = await fetch(s.base + '/api/auth/request-code', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'contact=a@example.org' });
    assert.equal(form.status, 415);
    const foreign = await c.raw('POST', '/api/auth/request-code', { contact: 'a@example.org' }, { Origin: 'https://boese.example' });
    assert.equal(foreign.status, 403);
  } finally { await s.stop(); }
});

// ---------- Buchung ----------

test('Buchung: nur angemeldet, wird gespeichert und übersteht einen Neustart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sencon-persist-'));
  let s = await start({ dir });
  try {
    assert.equal((await book(client(s.base), 'a1', '2026-12-12')).status, 401);
    const c = await login(s.base, 'persist@example.org');
    const r = await book(c, 'a1', '2026-12-12', { companions: 1, question: 'Kann ich erst zuschauen?' });
    assert.equal(r.status, 200);
    const id = r.body.booking.id;
    const cookie = c.cookie;
    await s.stop();
    s = await start({ dir }); // Neustart mit derselben Datenbankdatei
    const mine = await fetch(s.base + '/api/me/bookings', { headers: { Cookie: cookie } }).then((x) => x.json());
    const b = mine.bookings.find((x) => x.id === id);
    assert.ok(b, 'Buchung nach Neustart vorhanden');
    assert.equal(b.companions, 1); assert.equal(b.question, 'Kann ich erst zuschauen?');
    const occ = (await client(s.base).get('/api/activities/a1')).body.activity.occs.find((o) => o.date === '2026-12-12');
    assert.equal(occ.total, 8); assert.equal(occ.fresh, 3);
  } finally { await s.stop(); rmSync(dir, { recursive: true, force: true }); }
});

test('Doppelte Buchung wird verhindert, auch bei gleichzeitigen Anfragen', async () => {
  const s = await start();
  try {
    const c = await login(s.base, 'doppelt@example.org');
    const results = await Promise.all(Array.from({ length: 10 }, async () => await book(c, 'a3', '2026-12-10')));
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.ok(results.filter((r) => r.status !== 200).every((r) => r.status === 409 && r.body.error === 'already_booked'));
    const n = (await s.db.prepare("SELECT COUNT(*) AS n FROM bookings b JOIN users u ON u.id = b.user_id WHERE u.contact = 'doppelt@example.org' AND status = 'active'").get()).n;
    assert.equal(n, 1);
    // Nach Abmeldung ist eine neue Anmeldung möglich
    const id = results.find((r) => r.status === 200).body.booking.id;
    assert.equal((await c.post(`/api/bookings/${id}/cancel`, { reason: 'verhindert' })).status, 200);
    assert.equal((await book(c, 'a3', '2026-12-10')).status, 200);
  } finally { await s.stop(); }
});

test('Kapazitätsgrenze wird serverseitig geprüft, auch bei gleichzeitigen Anfragen', async () => {
  const s = await start();
  try {
    // a4 Lesekreis: 12 Plätze, 8 belegt am 9.12. → 4 frei
    const before = (await client(s.base).get('/api/activities/a4')).body.activity.occs.find((o) => o.date === '2026-12-09');
    assert.equal(before.seatsLeft, 4);
    const big = await login(s.base, 'gruppe@example.org');
    const tooMany = await book(big, 'a4', '2026-12-09', { companions: 2 });
    assert.equal(tooMany.status, 200, '3 von 4 Plätzen');
    const users = await Promise.all(Array.from({ length: 6 }, async (_, i) => await login(s.base, `kap${i}@example.org`)));
    const res = await Promise.all(users.map(async (u) => await book(u, 'a4', '2026-12-09')));
    assert.equal(res.filter((r) => r.status === 200).length, 1, 'nur noch 1 Platz frei');
    const full = res.filter((r) => r.status === 409);
    assert.equal(full.length, 5);
    assert.ok(full.every((r) => r.body.error === 'full'));
    const t = (await s.db.prepare("SELECT SUM(1 + companions) AS t FROM bookings WHERE activity_id = 'a4' AND date = '2026-12-09' AND status = 'active'").get()).t;
    assert.equal(t, 12);
    const after = (await client(s.base).get('/api/activities/a4')).body.activity.occs.find((o) => o.date === '2026-12-09');
    assert.equal(after.full, true); assert.equal(after.seatsLeft, 0);
    // Begleitpersonen über die Kapazität: verständliche Meldung
    const s2 = await login(s.base, 'zwei@example.org');
    const r2 = await book(s2, 'a7', '2026-12-16', { companions: 2 });
    assert.equal(r2.status, 200);
  } finally { await s.stop(); }
});

test('Ungültige Buchungen werden abgelehnt', async () => {
  const s = await start();
  try {
    const c = await login(s.base, 'ungueltig@example.org');
    assert.equal((await book(c, 'a1', '2026-12-13')).body.error, 'invalid_date', 'kein Samstag');
    assert.equal((await book(c, 'a1', '2026-12-05')).body.error, 'invalid_date', 'Vergangenheit');
    assert.equal((await book(c, 'a14', '2026-12-12')).status, 404, 'nicht freigegeben');
    assert.equal((await book(c, 'a1', '2026-12-12', { companions: 5 })).body.fields.companions !== undefined, true);
    const call = await book(c, 'a1', '2026-12-12', { callWish: true, callPhone: 'abc' });
    assert.deepEqual(Object.keys(call.body.fields).sort(), ['callConsent', 'callPhone']);
    assert.equal((await book(c, 'a1', '2026-12-12', { firstVisit: 'ja' })).status, 422);
  } finally { await s.stop(); }
});

test('Abmelden: nur eigene Anmeldungen, nur vor Beginn', async () => {
  const s = await start({ now: '2026-12-08T09:00' });
  try {
    const a = await login(s.base, 'a@example.org');
    const b = await login(s.base, 'b@example.org');
    const ra = await book(a, 'a13', '2026-12-08');
    assert.equal(ra.status, 200);
    assert.equal((await b.post(`/api/bookings/${ra.body.booking.id}/cancel`)).status, 404, 'fremde Anmeldung');
    assert.equal((await b.get('/api/me/bookings')).body.bookings.length, 0);
  } finally { await s.stop(); }
  const later = await start({ now: '2026-12-08T09:45' });
  try {
    const a = await login(later.base, 'spaet@example.org');
    assert.equal((await book(a, 'a13', '2026-12-08')).body.error, 'invalid_date', 'Termin hat begonnen');
  } finally { await later.stop(); }
});

test('Abmelden nach Beginn wird abgelehnt, Abmeldung vorher wird gespeichert', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sencon-test-'));
  let id, other;
  const s1 = await start({ dir, now: '2026-12-08T09:00' });
  try {
    const a = await login(s1.base, 'storno@example.org');
    id = (await book(a, 'a13', '2026-12-08')).body.booking.id;
    other = (await book(a, 'a2', '2026-12-08')).body.booking.id;
    const r = await a.post(`/api/bookings/${other}/cancel`, { reason: 'zeit' });
    assert.equal(r.status, 200);
    assert.equal(r.body.booking.status, 'cancelled');
    assert.equal(r.body.booking.cancelReason, 'zeit');
    const ab = (await a.get('/api/activities/a2')).body.activity.occs.find((o) => o.date === '2026-12-08');
    assert.equal(ab.total, 11, 'abgemeldete Person zählt nicht mehr');
  } finally { await s1.stop(); }
  const s2 = await start({ dir, now: '2026-12-08T09:45' });
  try {
    const a = await login(s2.base, 'storno@example.org');
    const r = await a.post(`/api/bookings/${id}/cancel`, {});
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'already_started');
  } finally { await s2.stop(); }
});

test('Vorab-Anruf nachträglich: nur eigene Anmeldung, Nummer wird geprüft', async () => {
  const s = await start();
  try {
    const a = await login(s.base, 'anruf@example.org');
    const b = await login(s.base, 'fremd@example.org');
    const id = (await book(a, 'a1', '2026-12-12')).body.booking.id;
    assert.equal((await b.post(`/api/bookings/${id}/call-wish`, { callPhone: '0221 1234567', callConsent: true })).status, 404);
    assert.equal((await a.post(`/api/bookings/${id}/call-wish`, { callPhone: '123', callConsent: true })).status, 422);
    assert.equal((await a.post(`/api/bookings/${id}/call-wish`, { callPhone: '0221 1234567' })).status, 422);
    const ok = await a.post(`/api/bookings/${id}/call-wish`, { callPhone: '0221 1234567', callConsent: true });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.booking.callWish.phone, '0221 1234567');
  } finally { await s.stop(); }
});

test('Konto löschen entfernt Konto, Sitzung und Anmeldungen', async () => {
  const s = await start();
  try {
    const a = await login(s.base, 'loeschen@example.org');
    assert.equal((await book(a, 'a1', '2026-12-12')).status, 200);
    assert.equal((await a.post('/api/me/delete', {})).status, 422, 'ohne Bestätigung');
    assert.equal((await a.post('/api/me/delete', { confirm: true })).status, 200);
    assert.equal((await a.get('/api/me')).body.user, null);
    assert.equal((await s.db.prepare("SELECT COUNT(*) n FROM users WHERE contact = 'loeschen@example.org'").get()).n, 0);
    const occ = (await a.get('/api/activities/a1')).body.activity.occs.find((o) => o.date === '2026-12-12');
    assert.equal(occ.total, 6, 'Anmeldung ist mit gelöscht');
    const gerd = await login(s.base, 'gerd@example.org');
    assert.equal((await gerd.post('/api/me/delete', { confirm: true })).status, 403, 'Gruppenkonten nicht selbst löschbar');
  } finally { await s.stop(); }
});

// ---------- Anbieterbereich ----------

test('Anbieter sehen nur eigene Aktivitäten und Anmeldungen', async () => {
  const s = await start();
  try {
    const gerd = await login(s.base, 'gerd@example.org');
    const list = await gerd.get('/api/provider/activities');
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.activities.map((a) => a.id).sort(), ['a1', 'a12', 'a13']);
    const bookings = await gerd.get('/api/provider/activities/a1/bookings?date=2026-12-12');
    assert.equal(bookings.status, 200);
    const names = bookings.body.bookings.map((b) => b.firstName);
    assert.ok(names.includes('Brigitte') && names.includes('Wolfgang'));
    assert.equal(bookings.body.bookings.filter((b) => b.firstVisit).length, 2);
    assert.equal(bookings.body.counts.total, 6);
    assert.ok(!JSON.stringify(bookings.body).includes('@'), 'keine Kontaktdaten');

    // Neue Buchung erscheint sofort beim Anbieter
    const p = await login(s.base, 'neue@example.org', { firstName: 'Ingeborg', plz: '54321', rulesAccepted: true });
    await book(p, 'a1', '2026-12-12');
    const b2 = await gerd.get('/api/provider/activities/a1/bookings?date=2026-12-12');
    assert.ok(b2.body.bookings.some((b) => b.firstName === 'Ingeborg'));
    assert.equal(b2.body.counts.total, 7);
    assert.equal(b2.body.bookings.length, b2.body.counts.bookings);

    // Fremde Gruppe: weder lesen noch ändern
    assert.equal((await gerd.get('/api/provider/activities/a2/bookings?date=2026-12-08')).status, 404);
    assert.equal((await gerd.post('/api/provider/pickups', { activityId: 'a2', date: '2026-12-08', confirmedBy: 'sabine' })).status, 404);
    const sabine = await login(s.base, 'sabine@example.org');
    assert.equal((await sabine.get('/api/provider/activities/a1/bookings?date=2026-12-12')).status, 404);
    assert.equal((await sabine.post('/api/provider/pickups', { activityId: 'a13', date: '2026-12-08', confirmedBy: 'gerd' })).status, 404);
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM pickups').get()).n, 0);

    // Eigene Abholung bestätigen
    const ok = await gerd.post('/api/provider/pickups', { activityId: 'a13', date: '2026-12-08', confirmedBy: 'helga' });
    assert.equal(ok.status, 200);
    assert.equal((await gerd.post('/api/provider/pickups', { activityId: 'a13', date: '2026-12-08', confirmedBy: 'sabine' })).status, 422, 'nur eigene Ansprechpersonen');

    // Personen ohne Anbieterrolle und Nicht-Angemeldete
    assert.equal((await p.get('/api/provider/activities')).status, 403);
    assert.equal((await client(s.base).get('/api/provider/activities')).status, 401);
  } finally { await s.stop(); }
});

test('Nicht freigegebene Aktivität: für den Anbieter sichtbar, öffentlich nicht', async () => {
  const s = await start();
  try {
    await s.db.prepare("UPDATE users SET provider_id = 'p10' WHERE id = 'u-sabine'").run();
    const owner = await login(s.base, 'sabine@example.org');
    const own = (await owner.get('/api/provider/activities')).body.activities;
    assert.deepEqual(own.map((a) => [a.id, a.status, a.public]), [['a14', 'submitted', false]]);
    assert.ok(!(await client(s.base).get('/api/activities')).body.activities.some((a) => a.id === 'a14'));
  } finally { await s.stop(); }
});

// ---------- Betrieb ----------

test('Ohne Versanddienst und ohne Entwicklungsmodus: ehrlicher Fehler statt vorgetäuschter Zustellung', async () => {
  const s = await start({ env: { SENCON_DEV_DELIVERY: '0' } });
  try {
    const c = client(s.base);
    const r = await c.post('/api/auth/request-code', { contact: 'a@example.org' });
    assert.equal(r.status, 503);
    assert.equal((await c.get('/api/dev/outbox?to=a@example.org')).status, 404, 'kein Entwicklungs-Postfach');
    assert.equal((await c.get('/api/meta')).body.devDelivery, false);
  } finally { await s.stop(); }
  assert.throws(() => loadConfig({ NODE_ENV: 'production', SENCON_DEV_DELIVERY: '1' }), /nicht erlaubt/);
});

test('Datenbank, Schlüssel und Server-Code sind nicht abrufbar', async () => {
  const s = await start();
  try {
    for (const p of ['/data/sencon.db', '/server/api.js', '/server/migrations/001_init.sql', '/test/api.test.js', '/package.json', '/server.js']) {
      assert.equal((await fetch(s.base + p)).status, 404, p);
    }
    assert.equal((await fetch(s.base + '/')).status, 200);
    assert.equal((await fetch(s.base + '/src/main.js')).status, 200);
  } finally { await s.stop(); }
});
