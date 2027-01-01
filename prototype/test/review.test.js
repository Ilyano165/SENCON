// API-Tests für Anlegen, Einreichen, Prüfen und Freigeben von Aktivitäten (Phase 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, client, login, book } from './helpers.js';

/** Vollständige, gültige Eingabe einer Gruppe (Wanderfreunde, p1) */
export const VALID = {
  title: 'Boule-Nachmittag im Stadtpark',
  categories: ['bewegung', 'spiele'],
  photo: 'wald',
  district: 'Südstadt',
  place: { name: 'Boulebahn im Stadtpark', address: 'Parkallee 3, 54325 Musterstadt' },
  what: 'Wir spielen gemütlich Boule und zeigen Neuen die Regeln. Danach gibt es Tee am Kiosk.',
  schedule: [['14:20', 'Treffen am Eingang, Begrüßung der Neuen'], ['14:30', 'Wir spielen'], ['16:00', 'Ende']],
  effort: 1, effortNote: 'Im Stehen, Pausen jederzeit möglich', durationMin: 90, group: [6, 12], ageMix: 'gemischt',
  cost: { kind: 'free', note: '' }, bring: 'Nichts, Kugeln sind da', skills: 'keine',
  access: { stepfree: 'ja', seating: true, wc: false, transit: 'Bus 3, Haltestelle Stadtpark, 100 m' },
  outdoor: true, weather: 'Bei Regen oder Glatteis fällt es aus, wir sagen bis 12 Uhr ab.',
  seats: 12,
  rule: { freq: 'weekly', weekday: 4, time: '14:30', firstDate: '2026-12-17', exceptions: '24.12. und 31.12.' },
  contact: 'gerd', deputy: 'helga',
  meeting: { label: 'Eingang Stadtpark', text: 'Am großen Tor an der Parkallee, neben der Infotafel.' },
  meetPhone: 'person', calls: 'team', welcomePromise: true,
};

async function setup() {
  const s = await start();
  const gerd = await login(s.base, 'gerd@example.org');
  const sabine = await login(s.base, 'sabine@example.org');
  const team = await login(s.base, 'team@example.org');
  const person = await login(s.base, 'person@example.org');
  return { s, gerd, sabine, team, person, anon: client(s.base) };
}

test('Gesamtablauf: anlegen → speichern → einreichen → Überarbeitung → erneut einreichen → freigeben → öffentlich → buchbar', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sencon-review-'));
  let id;
  let s = await start({ dir });
  try {
    const gerd = await login(s.base, 'gerd@example.org');
    // 1. Gruppe legt einen Entwurf an (nur Titel)
    const created = await gerd.post('/api/provider/activities', { title: 'Boule' });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    id = created.body.activity.id;
    assert.equal(created.body.activity.status, 'draft');
    // unvollständig einreichen → verständliche Feldfehler mit Schritten
    const incomplete = await gerd.post(`/api/provider/activities/${id}/submit`);
    assert.equal(incomplete.status, 422);
    assert.equal(incomplete.body.error, 'incomplete');
    assert.ok(incomplete.body.fields.what && incomplete.body.fields.promise && incomplete.body.fields.deputy);
    assert.deepEqual(incomplete.body.fields._steps, [1, 2, 3, 4]);
    // vollständige Angaben speichern
    const saved = await gerd.raw('PUT', `/api/provider/activities/${id}`, VALID);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
  } finally { await s.stop(); }

  // 2. nach Neustart des Servers noch gespeichert
  s = await start({ dir });
  try {
    const gerd = await login(s.base, 'gerd@example.org');
    const team = await login(s.base, 'team@example.org');
    const loaded = (await gerd.get(`/api/provider/activities/${id}`)).body;
    assert.equal(loaded.input.title, VALID.title);
    assert.deepEqual(loaded.input.place, VALID.place);
    assert.equal(loaded.input.rule.firstDate, '2026-12-17');
    assert.deepEqual(loaded.input.cancelledDates, ['2026-12-24', '2026-12-31']);
    assert.equal(loaded.input.recurringLabel, 'jeden Donnerstag');
    assert.equal(loaded.activity.status, 'draft');

    // 3. einreichen
    const sub = await gerd.post(`/api/provider/activities/${id}/submit`);
    assert.equal(sub.status, 200, JSON.stringify(sub.body));
    assert.equal(sub.body.status, 'submitted');
    // eingereicht = nicht mehr bearbeitbar
    assert.equal((await gerd.raw('PUT', `/api/provider/activities/${id}`, VALID)).status, 409);

    // 4. Team sieht die eingereichte Aktivität
    const queue = (await team.get('/api/team/activities?status=submitted')).body.activities;
    assert.ok(queue.some((a) => a.id === id));
    const detail = (await team.get(`/api/team/activities/${id}`)).body;
    assert.deepEqual(detail.actions, ['start_review', 'request_changes', 'approve', 'reject']);
    assert.ok(detail.checks.some((c) => c.level === 'ok'), JSON.stringify(detail.checks));

    // 5. Team fordert Überarbeitung an (Begründung Pflicht)
    assert.equal((await team.post(`/api/team/activities/${id}/start_review`)).status, 200);
    assert.equal((await team.post(`/api/team/activities/${id}/request_changes`, { reason: 'kurz' })).status, 422);
    const back = await team.post(`/api/team/activities/${id}/request_changes`, { reason: 'Bitte den Treffpunkt genauer beschreiben: Welches Tor?' });
    assert.equal(back.status, 200);
    assert.equal(back.body.status, 'changes_requested');
    assert.equal((await client(s.base).get('/api/activities')).body.activities.some((a) => a.id === id), false);

    // 6. Gruppe sieht die Begründung und bearbeitet erneut
    const mine = (await gerd.get(`/api/provider/activities/${id}`)).body;
    assert.equal(mine.activity.statusReason, 'Bitte den Treffpunkt genauer beschreiben: Welches Tor?');
    assert.equal(mine.activity.editable, true);
    const edit = await gerd.raw('PUT', `/api/provider/activities/${id}`, { ...VALID, meeting: { label: 'Haupttor Stadtpark', text: 'Am Haupttor an der Parkallee (grünes Eisentor), neben der Infotafel.' } });
    assert.equal(edit.status, 200);
    assert.equal((await gerd.post(`/api/provider/activities/${id}/submit`)).body.status, 'submitted');

    // 7. Team gibt frei
    const ok = await team.post(`/api/team/activities/${id}/approve`, {});
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.status, 'published');

    // 8. öffentlich sichtbar, mit den gespeicherten Angaben
    const pub = await client(s.base).get(`/api/activities/${id}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.activity.meeting.label, 'Haupttor Stadtpark');
    assert.equal(pub.body.activity.occs[0].date, '2026-12-17');
    // interne Felder werden nicht ausgeliefert
    for (const k of ['meetPhone', 'calls', 'exceptionsText', 'weekday', 'status', 'statusReason', 'created_by']) assert.equal(pub.body.activity[k], undefined, k);

    // … und buchbar
    const p = await login(s.base, 'neu@example.org');
    const b = await book(p, id, '2026-12-17');
    assert.equal(b.status, 200, JSON.stringify(b.body));
    // Ausnahme 24.12. ist nicht buchbar
    assert.equal((await book(p, id, '2026-12-24')).status, 409);

    // Historie vollständig und in Reihenfolge
    const hist = (await team.get(`/api/team/activities/${id}`)).body.history.map((e) => `${e.action}:${e.role}`);
    assert.deepEqual(hist, ['created:provider', 'submitted:provider', 'review_started:team', 'changes_requested:team', 'submitted:provider', 'approved:team']);
    const reasonEvent = (await team.get(`/api/team/activities/${id}`)).body.history.find((e) => e.action === 'changes_requested');
    assert.equal(reasonEvent.actor, 'u-team');
    assert.match(reasonEvent.reason, /Treffpunkt/);
  } finally { await s.stop(); }
});

test('Ungültige Übergänge werden auf dem Server abgelehnt', async () => {
  const { s, gerd, team } = await setup();
  try {
    const id = (await gerd.post('/api/provider/activities', VALID)).body.activity.id;
    // Gruppe kann nicht selbst veröffentlichen, auch nicht über Team-Pfade
    assert.equal((await gerd.post(`/api/team/activities/${id}/approve`)).status, 403);
    // Team kann keinen Entwurf freigeben
    assert.equal((await team.post(`/api/team/activities/${id}/approve`)).status, 404, 'Entwürfe sieht das Team nicht');
    await gerd.post(`/api/provider/activities/${id}/submit`);
    assert.equal((await team.post(`/api/team/activities/${id}/suspend`, { reason: 'Test einer ungültigen Aussetzung' })).body.error, 'invalid_transition');
    assert.equal((await team.post(`/api/team/activities/${id}/reject`, { reason: 'Verkaufsveranstaltung, nach §6.5 nicht zulässig.' })).body.status, 'rejected');
    // abgelehnt ist endgültig
    assert.equal((await team.post(`/api/team/activities/${id}/approve`)).status, 409);
    assert.equal((await gerd.post(`/api/provider/activities/${id}/submit`)).status, 409);
    assert.equal((await gerd.raw('PUT', `/api/provider/activities/${id}`, VALID)).status, 409);
    // unbekannte Aktion
    assert.equal((await team.post(`/api/team/activities/${id}/publish_now`)).status, 404);
    // ein Status-Feld in der Eingabe wird ignoriert
    const sneaky = await gerd.post('/api/provider/activities', { ...VALID, status: 'published' });
    assert.equal(sneaky.body.activity.status, 'draft');
  } finally { await s.stop(); }
});

test('Freigabe nur bei fehlerfreier Prüfliste (z. B. Gruppe nicht verifiziert)', async () => {
  const { s, team } = await setup();
  try {
    const d = (await team.get('/api/team/activities/a14')).body;
    assert.equal(d.activity.status, 'submitted');
    assert.ok(d.checks.some((c) => c.level === 'error' && /nicht verifiziert/.test(c.text)));
    assert.ok(d.checks.some((c) => c.level === 'error' && /Beschreibung/.test(c.text)), 'fehlende Angaben werden erkannt');
    const r = await team.post('/api/team/activities/a14/approve');
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'checks_failed');
    assert.ok(r.body.fields.checks.length >= 2);
    assert.equal((await team.get('/api/team/activities/a14')).body.activity.status, 'submitted', 'Status unverändert');
  } finally { await s.stop(); }
});

test('Gruppe kann fremde Aktivitäten weder lesen noch ändern noch einreichen', async () => {
  const { s, gerd, sabine } = await setup();
  try {
    const id = (await gerd.post('/api/provider/activities', VALID)).body.activity.id;
    assert.equal((await sabine.get(`/api/provider/activities/${id}`)).status, 404);
    assert.equal((await sabine.raw('PUT', `/api/provider/activities/${id}`, { ...VALID, title: 'Übernommen' })).status, 404);
    assert.equal((await sabine.post(`/api/provider/activities/${id}/submit`)).status, 404);
    assert.equal((await sabine.raw('PUT', '/api/provider/activities/a1', VALID)).status, 404, 'veröffentlichte fremde Aktivität');
    // fremde Ansprechperson darf nicht eingetragen werden
    const foreign = await sabine.post('/api/provider/activities', { ...VALID, contact: 'gerd', deputy: 'helga' });
    assert.equal(foreign.status, 422);
    assert.match(foreign.body.fields.contact, /nicht zu Ihrer Gruppe/);
    assert.equal((await gerd.get(`/api/provider/activities/${id}`)).body.input.title, VALID.title, 'unverändert');
  } finally { await s.stop(); }
});

test('Team-Endpunkte: nur mit Team-Sitzung', async () => {
  const { s, gerd, person, anon, team } = await setup();
  try {
    const paths = [['GET', '/api/team/activities'], ['GET', '/api/team/activities/a14'], ['POST', '/api/team/activities/a14/approve'], ['POST', '/api/team/activities/a1/suspend']];
    for (const [m, p] of paths) {
      assert.equal((await person.raw(m, p, m === 'POST' ? { reason: 'Versuch einer Person ohne Rechte' } : undefined)).status, 403, `Person ${m} ${p}`);
      assert.equal((await gerd.raw(m, p, m === 'POST' ? { reason: 'Versuch einer Gruppe ohne Rechte' } : undefined)).status, 403, `Gruppe ${m} ${p}`);
      assert.equal((await anon.raw(m, p, m === 'POST' ? {} : undefined)).status, 401, `ohne Anmeldung ${m} ${p}`);
    }
    // Personen und Team kommen nicht in Anbieter-Endpunkte
    for (const c of [person, team]) {
      assert.equal((await c.get('/api/provider/activities')).status, 403);
      assert.equal((await c.post('/api/provider/activities', VALID)).status, 403);
    }
    for (const p of ['/api/provider/activities', '/api/provider/activities/a1', '/api/me/bookings']) assert.equal((await anon.get(p)).status, 401, p);
    assert.equal((await anon.post('/api/provider/activities', VALID)).status, 401);
    // nichts wurde verändert
    assert.equal((await team.get('/api/team/activities/a14')).body.activity.status, 'submitted');
    assert.equal((await anon.get('/api/activities/a1')).status, 200);
  } finally { await s.stop(); }
});

test('Aussetzen: nicht mehr öffentlich, keine neuen Anmeldungen, bestehende bleiben sichtbar und nachvollziehbar', async () => {
  const { s, team, person } = await setup();
  try {
    assert.equal((await book(person, 'a1', '2026-12-12')).status, 200);
    const before = (await team.get('/api/team/activities/a1')).body.activity.futureBookings;
    assert.ok(before >= 1);
    assert.equal((await team.post('/api/team/activities/a1/suspend', {})).status, 422, 'Begründung Pflicht');
    const r = await team.post('/api/team/activities/a1/suspend', { reason: 'Meldung gegen die Ansprechperson, Klärung läuft.' });
    assert.equal(r.status, 200);
    assert.equal(r.body.bookingsAffected, before);
    // öffentlich weg, nicht buchbar
    assert.equal((await client(s.base).get('/api/activities/a1')).status, 404);
    const other = await login(s.base, 'zweite@example.org');
    assert.equal((await book(other, 'a1', '2026-12-19')).status, 404);
    // bestehende Anmeldung bleibt, mit Hinweis
    const mine = (await person.get('/api/me/bookings')).body;
    assert.equal(mine.bookings.find((b) => b.actId === 'a1').status, 'active');
    const act = mine.activities.find((a) => a.id === 'a1');
    assert.equal(act.public, false);
    assert.equal(act.notice, 'suspended');
    // Abmelden bleibt möglich
    assert.equal((await person.post(`/api/bookings/${mine.bookings[0].id}/cancel`, {})).status, 200);
    // Historie mit Zahl der betroffenen Anmeldungen
    const ev = (await team.get('/api/team/activities/a1')).body.history.at(-1);
    assert.equal(ev.action, 'suspended'); assert.equal(ev.bookingsAffected, before);
    // wieder freigeben
    assert.equal((await team.post('/api/team/activities/a1/reinstate', {})).body.status, 'published');
    assert.equal((await client(s.base).get('/api/activities/a1')).status, 200);
  } finally { await s.stop(); }
});

test('Historie lässt sich nicht verändern, auch nicht direkt in der Datenbank', async () => {
  const { s } = await setup();
  try {
    await assert.rejects(async () => await s.db.prepare("UPDATE activity_events SET reason = 'geändert'").run(), /Historie kann nicht geändert/);
    await assert.rejects(async () => await s.db.prepare('DELETE FROM activity_events').run(), /Historie kann nicht gelöscht/);
    // es gibt keinen Endpunkt, der die Historie schreibt
    const team = await login(s.base, 'team@example.org');
    assert.equal((await team.raw('PUT', '/api/team/activities/a14', {})).status, 405);
  } finally { await s.stop(); }
});

test('Öffentliche Antworten enthalten keine internen Kontaktdaten', async () => {
  const { s, anon, gerd, sabine } = await setup();
  try {
    const all = JSON.stringify((await anon.get('/api/activities')).body);
    for (const bad of ['phone', '0171', '0555', 'responsible', 'example.org', 'created_by', 'status_reason', 'meetPhone', '"calls"', 'u-']) assert.ok(!all.includes(bad), `öffentliche Liste enthält ${bad}`);
    const one = JSON.stringify((await anon.get('/api/activities/a2')).body);
    assert.ok(!/phone|0555|responsible/.test(one));
    // Gruppen sehen Telefonnummern nur der eigenen Ansprechpersonen
    const mine = (await gerd.get('/api/provider/activities')).body.contacts;
    assert.deepEqual(Object.keys(mine).sort(), ['gerd', 'helga']);
    const other = JSON.stringify((await sabine.get('/api/provider/activities')).body);
    assert.ok(!other.includes('0171 555 0101'), 'Nummer von Gerd bei fremder Gruppe');
    // Teilnehmerliste: nur Vornamen
    const list = JSON.stringify((await gerd.get('/api/provider/activities/a1/bookings?date=2026-12-12')).body);
    assert.ok(!/@|contact|plz|user_id/.test(list), list.slice(0, 200));
    // die Beispieldaten-Datei im Browser enthält keine Telefonnummern mehr
    const seedFile = await (await fetch(`${s.base}/src/data/seed.js`)).text();
    assert.ok(!/01[5-7]\d \d{3} \d{4}|0555 \d/.test(seedFile), 'Telefonnummern in öffentlich ausgelieferter Datei');
    assert.equal((await fetch(`${s.base}/server/seed-private.js`)).status, 404);
  } finally { await s.stop(); }
});

test('Entwurf: Eingaben werden bereinigt und geprüft', async () => {
  const { s, gerd } = await setup();
  try {
    assert.equal((await gerd.post('/api/provider/activities', { title: 'x' })).status, 422, 'Titel zu kurz');
    const r = await gerd.post('/api/provider/activities', { ...VALID, categories: ['bewegung', 'gibtsnicht', 'musik', 'spiele'], seats: 9999, district: 'Mond' });
    assert.equal(r.status, 422); assert.ok(r.body.fields.seats);
    const ok = await gerd.post('/api/provider/activities', { ...VALID, categories: ['bewegung', 'gibtsnicht'], district: 'Mond', what: 'Mehr unter www.boule.de und Überweisung vorab' });
    const id = ok.body.activity.id;
    const sub = await gerd.post(`/api/provider/activities/${id}/submit`);
    assert.equal(sub.status, 422);
    assert.match(sub.body.fields.what, /Link und eine Zahlungsaufforderung/);
    assert.ok(sub.body.fields.district);
    assert.deepEqual((await gerd.get(`/api/provider/activities/${id}`)).body.input.categories, ['bewegung']);
    // Vertretung = Ansprechperson
    const same = await gerd.post('/api/provider/activities', { ...VALID, deputy: 'gerd' });
    assert.match((await gerd.post(`/api/provider/activities/${same.body.activity.id}/submit`)).body.fields.deputy, /andere Person/);
    // erster Termin in der Vergangenheit
    const past = await gerd.post('/api/provider/activities', { ...VALID, rule: { ...VALID.rule, firstDate: '2026-12-01' } });
    assert.match((await gerd.post(`/api/provider/activities/${past.body.activity.id}/submit`)).body.fields.firstDate, /Zukunft/);
    // zurückziehen: eingereicht → Entwurf
    const w = (await gerd.post('/api/provider/activities', VALID)).body.activity.id;
    await gerd.post(`/api/provider/activities/${w}/submit`);
    assert.equal((await gerd.post(`/api/provider/activities/${w}/withdraw`)).body.status, 'draft');
  } finally { await s.stop(); }
});
