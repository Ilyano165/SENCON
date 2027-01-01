// Phase 15: Kalenderdateien (iCalendar) für Aktivitäten und Veranstaltungen – gültiges Format, Zeitzonen (Sommer-/Winterzeit,
// ganztägig), keine privaten Daten, private Adressen nur für Berechtigte, Absage als STATUS:CANCELLED.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, client, login } from './helpers.js';
import { buildIcs, berlinToUtc, icsFilename } from '../server/calendar.js';

const FULL = (over = {}) => ({
  title: 'Konzert im Stadtpark', description: 'Ein Nachmittag mit Blasmusik und Kaffee für alle, die Lust auf Musik unter freiem Himmel haben.',
  category: 'musik', cover: 'noten', date: '2026-12-20', start: '15:00', end: '17:00',
  place: { name: 'Musikpavillon Stadtpark', address: 'Parkallee 5, 54321 Musterstadt', district: 'Altstadt' }, publicVenue: true,
  accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free', ...over,
});

/** Prüft die Grundform nach RFC 5545: CRLF, Zeilen höchstens 75 Oktette, Pflichtfelder, ein VEVENT */
function assertValidIcs(ics) {
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'), 'beginnt mit VCALENDAR');
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'nur CRLF als Zeilenende');
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, `Zeile zu lang: ${line}`);
  const unfolded = ics.replace(/\r\n /g, '');
  for (const k of ['VERSION:2.0', 'PRODID:', 'BEGIN:VEVENT', 'UID:', 'DTSTAMP:', 'DTSTART', 'DTEND', 'SUMMARY:', 'END:VEVENT']) assert.ok(unfolded.includes(k), `fehlt: ${k}`);
  assert.equal((unfolded.match(/BEGIN:VEVENT/g) || []).length, 1);
  return unfolded;
}

test('Zeitzonen: Ortszeit Berlin → UTC über Sommer-/Winterzeit; ganztägig; Ende nach Mitternacht; Maskierung und Faltung', () => {
  assert.equal(berlinToUtc('2026-12-20', '15:00').toISOString(), '2026-12-20T14:00:00.000Z', 'Winterzeit UTC+1');
  assert.equal(berlinToUtc('2026-07-01', '15:00').toISOString(), '2026-07-01T13:00:00.000Z', 'Sommerzeit UTC+2');
  assert.equal(berlinToUtc('2026-03-29', '01:30').toISOString(), '2026-03-29T00:30:00.000Z', 'vor der Umstellung');
  assert.equal(berlinToUtc('2026-03-29', '03:30').toISOString(), '2026-03-29T01:30:00.000Z', 'nach der Umstellung');
  assert.equal(berlinToUtc('2026-10-25', '12:00').toISOString(), '2026-10-25T11:00:00.000Z', 'Tag der Rückstellung');
  const now = new Date('2026-12-07T10:00:00Z');
  const allDay = assertValidIcs(buildIcs({ uid: 'x@ciruno', title: 'Flohmarkt', date: '2026-12-31', start: null, now }));
  assert.match(allDay, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/, 'ganztägig, Ende exklusiv am Folgetag');
  const late = assertValidIcs(buildIcs({ uid: 'y@ciruno', title: 'Silvester', date: '2026-12-31', start: '22:00', end: '01:00', now }));
  assert.match(late, /DTSTART:20261231T210000Z\r\nDTEND:20270101T000000Z/, 'Ende nach Mitternacht am Folgetag');
  const tricky = assertValidIcs(buildIcs({ uid: 'z@ciruno', title: 'Kaffee, Kuchen; Musik – Größe\\Ü', date: '2026-12-20', start: '15:00', durationMin: 90,
    location: 'Café „Zur Linde“, Hauptstraße 1, 54321 Musterstadt', description: `Zeile 1\nZeile 2 ${'ä'.repeat(80)}`, now }));
  assert.match(tricky, /SUMMARY:Kaffee\\, Kuchen\\; Musik – Größe\\\\Ü/);
  assert.match(tricky, /DESCRIPTION:Zeile 1\\nZeile 2 ä+/);
  assert.match(tricky, /DTEND:20261220T153000Z/, 'Dauer 90 Minuten');
  assert.match(buildIcs({ uid: 'c@ciruno', title: 'X', date: '2026-12-20', start: '10:00', cancelled: true, now }), /STATUS:CANCELLED/);
  assert.equal(icsFilename('Spaziergang am Fluss & Café', '2026-12-20'), 'ciruno-spaziergang-am-fluss-cafe-2026-12-20.ics');
});

test('Aktivität: gültige Kalenderdatei für einen echten Termin; falscher Tag 422; unbekannt 404; keine Kontakt- oder Teilnehmerdaten', async () => {
  const s = await start();
  try {
    const anon = client(s.base);
    const acts = (await anon.get('/api/activities')).body.activities;
    const act = acts.find((a) => a.occs?.length);
    const date = act.occs[0].date;
    const res = await fetch(`${s.base}/api/activities/${act.id}/calendar.ics?date=${date}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/calendar; charset=utf-8/);
    assert.match(res.headers.get('content-disposition'), /^attachment; filename="ciruno-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.ics"$/);
    const ics = assertValidIcs(await res.text());
    assert.ok(ics.includes(`UID:${act.id}-${date}@ciruno`), 'stabile UID je Termin');
    const [hh, mm] = act.rule.time.split(':');
    assert.ok(ics.includes(`DTSTART:${berlinToUtc(date, `${hh}:${mm}`).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`), 'Beginn in UTC');
    assert.ok(ics.includes(act.place.address.replace(/,/g, '\\,').slice(0, 20)) || ics.replace(/\\,/g, ',').includes(act.place.address), 'Adresse des öffentlichen Treffpunkts');
    assert.match(ics, new RegExp(`URL:http://[^\\r]+/#/aktivitaet/${act.id}\\?termin=${date}`));
    // Keine Kontaktdaten: weder Telefonnummern noch E-Mail-Adressen
    assert.doesNotMatch(ics, /@example\.org|\+49|\b0\d{3,}[ /-]?\d{3,}/);
    assert.equal((await anon.get(`/api/activities/${act.id}/calendar.ics?date=1999-01-01`)).status, 422);
    assert.equal((await anon.get(`/api/activities/${act.id}/calendar.ics?date=kaputt`)).status, 422);
    assert.equal((await anon.get('/api/activities/gibt-es-nicht/calendar.ics?date=2026-12-20')).status, 404);
    // Nicht veröffentlichte Aktivität: nicht abrufbar
    await s.db.prepare("UPDATE activities SET status = 'suspended' WHERE id = ?").run(act.id);
    assert.equal((await anon.get(`/api/activities/${act.id}/calendar.ics?date=${date}`)).status, 404);
  } finally { await s.stop(); }
});

test('Veranstaltung: öffentlich abrufbar; private Einladung nur für Gäste (mit Adresse), sonst 404; Absage als STATUS:CANCELLED; Entwurf 404', async () => {
  const s = await start();
  try {
    const anon = client(s.base);
    const monika = await login(s.base, 'monika@example.org');
    const gerd = await login(s.base, 'gerd@example.org');
    const team = await login(s.base, 'team@example.org');
    // Öffentliche Veranstaltung (Verein, mit Prüfung)
    const r = await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, ...FULL() });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const id = r.body.event.id;
    assert.equal((await anon.get(`/api/events/${id}/calendar.ics`)).status, 404, 'Entwurf nicht abrufbar');
    assert.equal((await gerd.get(`/api/events/${id}/calendar.ics`)).status, 404, 'auch für den Veranstalter erst nach Veröffentlichung');
    assert.equal((await gerd.post(`/api/events/${id}/submit`)).status, 200);
    assert.equal((await team.post(`/api/team/events/${id}/approve`)).status, 200);
    assert.equal((await gerd.post(`/api/events/${id}/publish`)).status, 200);
    const pub = await fetch(`${s.base}/api/events/${id}/calendar.ics`);
    assert.equal(pub.status, 200);
    const ics = assertValidIcs(await pub.text());
    assert.match(ics, /DTSTART:20261220T140000Z\r\nDTEND:20261220T160000Z/, '15–17 Uhr Ortszeit = 14–16 Uhr UTC (Winterzeit)');
    assert.match(ics, /LOCATION:Musikpavillon Stadtpark\\, Parkallee 5\\, 54321 Musterstadt/);
    assert.match(ics, /STATUS:CONFIRMED/);
    // Absage
    const c = await gerd.post(`/api/events/${id}/cancel`, { reason: 'Der Pavillon ist wegen Sturmschäden gesperrt.' });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    const cancelled = await (await fetch(`${s.base}/api/events/${id}/calendar.ics`)).text();
    assert.match(cancelled, /STATUS:CANCELLED/); assert.match(cancelled, /SUMMARY:Abgesagt: Konzert im Stadtpark/);

    // Private Einladung
    const priv = await monika.post('/api/events', { kind: 'private', organizer: { type: 'user' }, ...FULL({ title: 'Spieleabend bei Monika', place: { name: 'Bei Monika zu Hause', address: 'Rosenweg 7, 54321 Musterstadt', district: 'Südstadt' }, publicVenue: false, visibility: 'invite' }) });
    const pid = priv.body.event.id;
    assert.equal((await monika.post(`/api/events/${pid}/publish`)).status, 200);
    for (const who of [anon, gerd]) assert.equal((await who.get(`/api/events/${pid}/calendar.ics`)).status, 404, 'Außenstehende: nicht vorhanden');
    const token = (await monika.post(`/api/events/${pid}/invites`, { label: 'Nachbarn', days: 3, maxUses: 2 })).body.invite.token;
    const rosa = await login(s.base, `rosa-${Date.now()}@example.org`, { firstName: 'Rosa', plz: '54321', rulesAccepted: true });
    assert.equal((await rosa.post(`/api/event-invites/${token}/accept`)).status, 200);
    const guest = await fetch(`${s.base}/api/events/${pid}/calendar.ics`, { headers: { Cookie: rosa.cookie } });
    assert.equal(guest.status, 200);
    const gics = assertValidIcs(await guest.text());
    assert.match(gics, /Rosenweg 7/, 'Gast sieht die Adresse');
    assert.doesNotMatch(gics, /Rosa|monika@|rosa-/, 'keine Namen oder Kontaktdaten von Gästen');
  } finally { await s.stop(); }
});
