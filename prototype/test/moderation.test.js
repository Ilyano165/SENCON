// API-Tests Moderation: Meldungen zu Veranstaltungen und Communities, Bearbeitung, Maßnahmen, Abschluss, Wiederöffnen,
// Einsprüche mit Vier-Augen-Prinzip, Rechte (nur Team), unveränderlicher Verlauf, Überblick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, client, login } from './helpers.js';

async function setup() {
  const s = await start();
  const anon = client(s.base);
  const monika = await login(s.base, 'monika@example.org');
  const gerd = await login(s.base, 'gerd@example.org');
  const kultur = await login(s.base, 'kultur@example.org');
  const team = await login(s.base, 'team@example.org');     // Jana
  const team2 = await login(s.base, 'team2@example.org');   // Kai
  return { s, anon, monika, gerd, kultur, team, team2 };
}

test('Nur das Team erreicht die Moderations-Endpunkte', async () => {
  const { s, anon, monika, gerd, kultur } = await setup();
  try {
    const paths = [['GET', '/api/team/reports'], ['GET', '/api/team/reports/m-x'], ['POST', '/api/team/reports/m-x/claim'], ['POST', '/api/team/reports/m-x/note'],
      ['POST', '/api/team/reports/m-x/measure'], ['POST', '/api/team/reports/m-x'], ['GET', '/api/team/communities'], ['POST', '/api/team/communities/c-chor/suspend'],
      ['GET', '/api/team/appeals'], ['POST', '/api/team/appeals/ap-x'], ['GET', '/api/team/moderation/summary'], ['GET', '/api/team/events'], ['POST', '/api/team/events/e-lesung/approve']];
    for (const [m, p] of paths) {
      assert.equal((await anon.raw(m, p, m === 'POST' ? {} : undefined)).status, 401, `${m} ${p} ohne Anmeldung`);
      for (const c of [monika, gerd, kultur]) assert.equal((await c.raw(m, p, m === 'POST' ? { reason: 'Versuch ohne Berechtigung' } : undefined)).status, 403, `${m} ${p}`);
    }
  } finally { await s.stop(); }
});

test('Meldung zu einer Veranstaltung: übernehmen, Notiz, Maßnahme, abschließen, wieder öffnen – alles im Verlauf', async () => {
  const { s, monika, kultur, team } = await setup();
  try {
    const rosa = await login(s.base, 'rosa-mod@example.org', { firstName: 'Rosa', plz: '54321', rulesAccepted: true });
    await rosa.post('/api/events/e-lichter/register');
    assert.equal((await monika.post('/api/reports', { targetType: 'activity', targetId: 'e-gluehwein', reason: 'spam' })).status, 404, 'Unsichtbares kann man nicht melden');
    const r = await monika.post('/api/reports', { targetType: 'activity', targetId: 'e-lichter', reason: 'fraud', details: 'Am Stand wird Geld für den Eintritt verlangt.' });
    assert.equal(r.status, 200);
    const dup = await monika.post('/api/reports', { targetType: 'activity', targetId: 'e-lichter', reason: 'fraud' });
    assert.equal(dup.body.report.id, r.body.report.id, 'keine Doppelmeldung');
    const id = r.body.report.id;
    const list = (await team.get('/api/team/reports?type=activity')).body;
    assert.equal(list.reports.length, 1); assert.equal(list.reports[0].high, true); assert.equal(list.reports[0].target.label, 'Lichterabend auf dem Marktplatz');
    assert.equal((await team.get('/api/team/reports?type=community')).body.reports.length, 0);
    const detail = (await team.get(`/api/team/reports/${id}`)).body.report;
    assert.equal(detail.reporter, 'Monika'); assert.doesNotMatch(JSON.stringify(detail), /@example\.org/);
    assert.equal((await team.post(`/api/team/reports/${id}/claim`)).status, 200);
    assert.equal((await team.post(`/api/team/reports/${id}/note`, { text: 'Kulturbüro angerufen, Eintritt war nicht geplant.' })).status, 200);
    assert.equal((await team.post(`/api/team/reports/${id}/measure`, { measure: 'suspend_community', reason: 'Passt nicht zur Meldung über eine Veranstaltung.' })).status, 422);
    assert.equal((await team.post(`/api/team/reports/${id}/measure`, { measure: 'suspend_event', reason: 'kurz' })).status, 422);
    assert.equal((await team.post(`/api/team/reports/${id}/measure`, { measure: 'suspend_event', reason: 'Bis zur Klärung der Eintrittsgelder ausgesetzt.' })).status, 200);
    assert.equal((await s.db.prepare("SELECT status FROM activities WHERE id = 'e-lichter'").get()).status, 'suspended');
    assert.equal((await rosa.get('/api/me/notifications')).body.notifications[0].kind, 'event_suspended');
    assert.match((await kultur.get('/api/me/notifications')).body.notifications[0].body, /Einspruch/);
    assert.equal((await client(s.base).get('/api/events/e-lichter')).status, 404, 'ausgesetzt = nicht öffentlich');
    assert.equal((await team.post(`/api/team/reports/${id}`, { status: 'resolved', resolution: 'kurz' })).status, 422);
    assert.equal((await team.post(`/api/team/reports/${id}`, { status: 'resolved', resolution: 'Ausgesetzt, Kulturbüro informiert.' })).status, 200);
    assert.equal((await team.post(`/api/team/reports/${id}/note`, { text: 'Nach Abschluss noch notieren' })).status, 409);
    assert.equal((await team.post(`/api/team/reports/${id}/reopen`, { reason: 'Neue Hinweise der meldenden Person.' })).status, 200);
    const h = (await team.get(`/api/team/reports/${id}`)).body.report.history.map((x) => x.action);
    assert.deepEqual(h, ['created', 'claimed', 'note', 'measure', 'resolved', 'reopened']);
    await assert.rejects(async () => await s.db.prepare('DELETE FROM report_events').run(), /nicht gelöscht/);
    await assert.rejects(async () => await s.db.prepare("UPDATE report_events SET detail = 'x'").run(), /nicht geändert/);
    const sum = (await team.get('/api/team/moderation/summary')).body;
    assert.equal(sum.reportsInReview, 1); assert.equal(sum.reportsHigh, 1); assert.equal(sum.eventsToReview, 1);
  } finally { await s.stop(); }
});

test('Meldung zu einer Ankündigung: Team entfernt sie, der Community-Verlauf zeigt es', async () => {
  const { s, monika, team } = await setup();
  try {
    const r = await monika.post('/api/reports', { targetType: 'announcement', targetId: 'n-seed-1', reason: 'inappropriate' });
    assert.equal(r.status, 200);
    assert.equal((await team.post(`/api/team/reports/${r.body.report.id}/measure`, { measure: 'remove_announcement', reason: 'Enthält einen privaten Hinweis, der nicht öffentlich sein sollte.' })).status, 200);
    assert.ok((await s.db.prepare("SELECT removed_at FROM community_announcements WHERE id = 'n-seed-1'").get()).removed_at);
    const log = (await team.get('/api/communities/c-wanderfreunde/log')).body.log;
    assert.ok(log.some((l) => l.action === 'announcement_removed' && l.actor === 'CIRUNO-Team'));
  } finally { await s.stop(); }
});

test('Einspruch gegen das Aussetzen einer Community: Vier-Augen-Prinzip, Benachrichtigung, Verlauf', async () => {
  const { s, monika, gerd, team, team2 } = await setup();
  try {
    assert.equal((await gerd.post('/api/appeals', { subjectType: 'community', subjectId: 'c-wanderfreunde', text: 'Es gibt doch gar keine Maßnahme gegen uns, oder?' })).status, 409);
    assert.equal((await team.post('/api/team/communities/c-wanderfreunde/suspend', { reason: 'Mehrere Meldungen wegen Werbung in Ankündigungen.' })).status, 200);
    assert.match((await gerd.get('/api/me/notifications')).body.notifications[0].body, /Mehrere Meldungen/);
    assert.equal((await monika.post('/api/appeals', { subjectType: 'community', subjectId: 'c-wanderfreunde', text: 'Ich bin kein Mitglied, möchte aber trotzdem Einspruch einlegen.' })).status, 404);
    assert.equal((await gerd.post('/api/appeals', { subjectType: 'community', subjectId: 'c-wanderfreunde', text: 'kurz' })).status, 422);
    const ap = await gerd.post('/api/appeals', { subjectType: 'community', subjectId: 'wanderfreunde-musterstadt', text: 'Die Ankündigung war ein Hinweis auf unseren Vereinsflohmarkt, keine Werbung.' });
    assert.equal(ap.status, 200);
    assert.equal((await gerd.post('/api/appeals', { subjectType: 'community', subjectId: 'c-wanderfreunde', text: 'Noch ein zweiter Einspruch zur gleichen Sache.' })).status, 409);
    const open = (await team.get('/api/team/appeals')).body.appeals;
    assert.equal(open.length, 1); assert.equal(open[0].mayDecide, false, 'Jana hat ausgesetzt');
    assert.equal((await team.post(`/api/team/appeals/${ap.body.appeal.id}`, { decision: 'uphold', reason: 'Selbst entscheiden ist nicht erlaubt.' })).status, 403);
    assert.equal((await team2.get('/api/team/appeals')).body.appeals[0].mayDecide, true);
    assert.equal((await team2.post(`/api/team/appeals/${ap.body.appeal.id}`, { decision: 'uphold', reason: 'Flohmarkt des eigenen Vereins ist keine Werbung.' })).status, 200);
    assert.equal((await s.db.prepare("SELECT status FROM communities WHERE id = 'c-wanderfreunde'").get()).status, 'active');
    assert.equal((await gerd.get('/api/me/notifications')).body.notifications[0].title, 'Einspruch stattgegeben');
    assert.equal((await team2.post(`/api/team/appeals/${ap.body.appeal.id}`, { decision: 'reject', reason: 'Doppelt entscheiden geht nicht.' })).status, 409);
    const mine = (await gerd.get('/api/appeals?subjectType=community&subjectId=c-wanderfreunde')).body.appeals;
    assert.equal(mine[0].status, 'upheld'); assert.equal(mine[0].originalActor, undefined, 'Namen im Team nur für das Team');
  } finally { await s.stop(); }
});

test('Einspruch gegen eine abgelehnte Veranstaltung: Stattgabe führt zur Überarbeitung', async () => {
  const { s, kultur, gerd, team, team2 } = await setup();
  try {
    assert.equal((await team.post('/api/team/events/e-lesung/reject', { reason: 'Ort ist keine öffentliche Einrichtung.' })).status, 200);
    assert.equal((await gerd.post('/api/appeals', { subjectType: 'activity', subjectId: 'e-lesung', text: 'Ich bin nicht die Veranstalterin, versuche es aber.' })).status, 404);
    const ap = await kultur.post('/api/appeals', { subjectType: 'activity', subjectId: 'e-lesung', text: 'Die Stadtbibliothek ist eine öffentliche Einrichtung der Stadt.' });
    assert.equal(ap.status, 200);
    assert.equal((await team2.post(`/api/team/appeals/${ap.body.appeal.id}`, { decision: 'uphold', reason: 'Stimmt, Bibliothek ist öffentlich.' })).status, 200);
    const ev = (await kultur.get('/api/events/e-lesung')).body;
    assert.equal(ev.event.status, 'changes_requested');
    assert.ok(['appeal_filed', 'appeal_upheld'].every((a) => ev.history.some((h) => h.action === a)));
  } finally { await s.stop(); }
});
