// API-Tests Veranstaltungen: Arten und Kontexte, typabhängige Freigabe, private Einladungen, Community-Termine,
// Änderungen und Absagen mit Benachrichtigung, Kapazität, Kostenpflichtig (vorbereitet), Mandanten, Datenfreigabe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, client, login } from './helpers.js';

const put = (c, path, body) => c.raw('PUT', path, body);
const FULL = (over = {}) => ({
  title: 'Konzert im Stadtpark', description: 'Ein Nachmittag mit Blasmusik und Kaffee für alle, die Lust auf Musik unter freiem Himmel haben.',
  category: 'musik', cover: 'noten', date: '2026-12-20', start: '15:00', end: '17:00',
  place: { name: 'Musikpavillon Stadtpark', address: 'Parkallee 5, 54321 Musterstadt', district: 'Altstadt' }, publicVenue: true,
  accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free', ...over,
});

async function setup(opts) {
  const s = await start(opts);
  const anon = client(s.base);
  const monika = await login(s.base, 'monika@example.org');   // Person, Mitglied im Chor
  const gerd = await login(s.base, 'gerd@example.org');       // Gruppe p1 (Verein), Eigentümer Wanderfreunde
  const kultur = await login(s.base, 'kultur@example.org');   // Kulturbüro der Gemeinde (Kommune)
  const team = await login(s.base, 'team@example.org');
  const team2 = await login(s.base, 'team2@example.org');
  return { s, anon, monika, gerd, kultur, team, team2 };
}
const person = async (s, name) => await login(s.base, `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 7)}@example.org`, { firstName: name, plz: '54321', rulesAccepted: true });

test('Anlegen: Art und Veranstalter-Kontext werden auf dem Server geprüft', async () => {
  const { s, anon, monika, gerd, kultur, team } = await setup();
  try {
    assert.equal((await anon.post('/api/events', { kind: 'private', organizer: { type: 'user' }, title: 'Test' })).status, 401);
    assert.equal((await team.post('/api/events', { kind: 'private', organizer: { type: 'user' }, title: 'Test' })).status, 403);
    // Person: nur private Einladung
    assert.equal((await monika.post('/api/events', { kind: 'private', organizer: { type: 'user' }, title: 'Geburtstag' })).status, 200);
    assert.equal((await monika.post('/api/events', { kind: 'municipal', organizer: { type: 'user' }, title: 'Stadtfest' })).status, 403);
    assert.equal((await monika.post('/api/events', { kind: 'public', organizer: { type: 'provider', id: 'p1' }, title: 'Fremde Gruppe' })).status, 403);
    // Mitglied ohne Administration darf keine Community-Veranstaltung anlegen
    assert.equal((await monika.post('/api/events', { kind: 'community', organizer: { type: 'community', id: 'c-chor' }, title: 'Probe' })).status, 403);
    // Verein: öffentlich und Verein, aber nicht Schule oder Gemeinde
    assert.equal((await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, title: 'Vereinsfest' })).status, 200);
    assert.equal((await gerd.post('/api/events', { kind: 'school', organizer: { type: 'provider', id: 'p1' }, title: 'Schulfest' })).status, 403);
    assert.equal((await gerd.post('/api/events', { kind: 'municipal', organizer: { type: 'provider', id: 'p1' }, title: 'Stadtfest' })).status, 403);
    assert.equal((await gerd.post('/api/events', { kind: 'community', organizer: { type: 'community', id: 'c-wanderfreunde' }, title: 'Mitgliedertreffen' })).status, 200);
    // Gemeinde
    const m = await kultur.post('/api/events', { kind: 'municipal', organizer: { type: 'provider', id: 'p-kultur' }, title: 'Neujahrsempfang' });
    assert.equal(m.status, 200); assert.equal(m.body.event.status, 'draft'); assert.equal(m.body.event.needsReview, true);
    const ctx = (await gerd.get('/api/me/event-contexts')).body.contexts.map((c) => `${c.type}:${c.kinds.join('+')}`);
    assert.ok(ctx.includes('user:private') && ctx.some((c) => c.startsWith('provider:') && c.includes('club')) && ctx.includes('community:community'), ctx.join());
    // Private Einladung ist immer kostenlos und immer nur mit Einladung
    const p = await monika.post('/api/events', { kind: 'private', organizer: { type: 'user' }, title: 'Spieleabend', pricing: 'paid', visibility: 'public' });
    assert.equal(p.body.event.pricing, 'free'); assert.equal(p.body.event.visibility, 'invite');
    // Datenbank verhindert unzulässige Kombinationen auch bei direktem Schreiben
    await assert.rejects(async () => await s.db.prepare("UPDATE activities SET visibility = 'public' WHERE kind = 'private'").run(), /check constraint/);
  } finally { await s.stop(); }
});

test('Öffentliche Veranstaltung: Einreichen → Prüfung → Überarbeitung → Freigabe → Veröffentlichen', async () => {
  const { s, anon, monika, gerd, kultur, team } = await setup();
  try {
    const id = (await kultur.post('/api/events', { kind: 'municipal', organizer: { type: 'provider', id: 'p-kultur' }, ...FULL({ publicVenue: false, description: 'kurz' }) })).body.event.id;
    assert.equal((await anon.get(`/api/events/${id}`)).status, 404, 'Entwurf ist nicht sichtbar');
    assert.equal((await team.get(`/api/events/${id}`)).status, 404, 'Entwürfe sieht auch das Team nicht');
    const inc = await kultur.post(`/api/events/${id}/submit`);
    assert.equal(inc.status, 422); assert.ok(inc.body.fields.publicVenue && inc.body.fields.description);
    assert.equal((await put(kultur, `/api/events/${id}`, FULL())).status, 200);
    assert.equal((await kultur.post(`/api/events/${id}/publish`)).status, 409, 'ohne Freigabe nicht veröffentlichen');
    assert.equal((await kultur.post(`/api/events/${id}/submit`)).status, 200);
    assert.equal((await put(kultur, `/api/events/${id}`, FULL({ title: 'Anders' }))).status, 409, 'eingereicht = gesperrt');
    // Nur das Team prüft; die Gemeinde kann sich nicht selbst freigeben
    assert.equal((await kultur.post(`/api/events/${id}/approve`)).status, 404);
    for (const c of [kultur, gerd, monika]) assert.equal((await c.post(`/api/team/events/${id}/approve`)).status, 403);
    assert.equal((await anon.post(`/api/team/events/${id}/approve`)).status, 401);
    assert.ok((await team.get('/api/team/events?status=submitted')).body.events.some((e) => e.id === id));
    assert.equal((await team.post(`/api/team/events/${id}/request_changes`, { reason: 'kurz' })).status, 422);
    assert.equal((await team.post(`/api/team/events/${id}/request_changes`, { reason: 'Bitte nennen Sie, ob Sitzplätze vorhanden sind.' })).status, 200);
    const note = (await kultur.get('/api/me/notifications')).body.notifications[0];
    assert.match(note.title, /überarbeiten/i); assert.match(note.body, /Sitzplätze/);
    assert.equal((await put(kultur, `/api/events/${id}`, FULL({ accessibility: 'Ebenerdig, 40 Sitzplätze.' }))).status, 200);
    assert.equal((await kultur.post(`/api/events/${id}/submit`)).status, 200);
    assert.equal((await team.post(`/api/team/events/${id}/start_review`)).status, 200);
    assert.equal((await team.post(`/api/team/events/${id}/approve`)).status, 200);
    assert.ok(!(await anon.get('/api/events')).body.events.some((e) => e.id === id), 'freigegeben ist noch nicht veröffentlicht');
    assert.equal((await kultur.post(`/api/events/${id}/publish`)).status, 200);
    const list = (await anon.get('/api/events')).body.events;
    assert.ok(list.some((e) => e.id === id));
    const pub = await anon.get(`/api/events/${id}`);
    assert.equal(pub.status, 200); assert.equal(pub.body.event.place.address, 'Parkallee 5, 54321 Musterstadt');
    const hist = (await kultur.get(`/api/events/${id}`)).body.history.map((h) => h.action).reverse();
    assert.deepEqual(hist, ['created', 'submitted', 'changes_requested', 'submitted', 'review_started', 'approved', 'published']);
    await assert.rejects(async () => await s.db.prepare(`DELETE FROM activity_events WHERE activity_id = '${id}'`).run(), /nicht gelöscht/);
  } finally { await s.stop(); }
});

test('Private Einladung: nur Gäste sehen sie, Adresse nur für Gäste, Einladungen widerrufbar und befristet', async () => {
  const { s, anon, monika, gerd, team } = await setup();
  try {
    const priv = { kind: 'private', organizer: { type: 'user' }, ...FULL({ title: 'Spieleabend bei Monika', place: { name: 'Bei Monika zu Hause', address: 'Rosenweg 7, 54321 Musterstadt', district: 'Südstadt' }, publicVenue: false, visibility: 'invite' }) };
    const id = (await monika.post('/api/events', priv)).body.event.id;
    assert.equal((await monika.post(`/api/events/${id}/submit`)).status, 409, 'private Einladungen brauchen keine Prüfung');
    assert.equal((await monika.post(`/api/events/${id}/publish`)).status, 200);
    assert.ok(!(await anon.get('/api/events')).body.events.some((e) => e.id === id), 'nicht öffentlich auffindbar');
    for (const c of [anon, gerd]) assert.equal((await c.get(`/api/events/${id}`)).status, 404);
    assert.equal((await gerd.post(`/api/events/${id}/register`)).status, 404);
    assert.equal((await gerd.get(`/api/events/${id}/invites`)).status, 404);
    const inv = await monika.post(`/api/events/${id}/invites`, { label: 'Nachbarn', days: 3, maxUses: 2 });
    assert.equal(inv.status, 200);
    const token = inv.body.invite.token;
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM event_invites WHERE token_hash = ?').get(token)).n, 0, 'Link nur als Hash gespeichert');
    const preview = await anon.get(`/api/event-invites/${token}`);
    assert.equal(preview.status, 200); assert.doesNotMatch(JSON.stringify(preview.body), /Rosenweg/, 'Vorschau ohne Adresse');
    const rosa = await person(s, 'Rosa');
    assert.equal((await rosa.post(`/api/event-invites/${token}/accept`)).status, 200);
    const seen = await rosa.get(`/api/events/${id}`);
    assert.equal(seen.status, 200); assert.equal(seen.body.event.place.address, 'Rosenweg 7, 54321 Musterstadt');
    assert.equal((await rosa.post(`/api/events/${id}/register`, { companions: 1 })).status, 200);
    // Teilnehmerliste: nur Gastgeberin – nicht Gäste, nicht das Team
    for (const c of [rosa, team, gerd]) assert.equal((await c.get(`/api/events/${id}/participants`)).status, 404);
    const parts = await monika.get(`/api/events/${id}/participants`);
    assert.equal(parts.body.participants.length, 1); assert.equal(parts.body.participants[0].name, 'Rosa');
    assert.doesNotMatch(JSON.stringify(parts.body), /@example\.org/);
    // Team: private Einladung erst nach einer Meldung sichtbar, und auch dann ohne Adresse
    assert.equal((await team.get(`/api/events/${id}`)).status, 404, 'Team sieht ungemeldete private Einladungen nicht');
    assert.ok(!(await team.get('/api/team/events')).body.events.some((e) => e.id === id));
    assert.equal((await rosa.post('/api/reports', { targetType: 'activity', targetId: id, reason: 'inappropriate' })).status, 200);
    const tv = await team.get(`/api/events/${id}`);
    assert.equal(tv.status, 200); assert.equal(tv.body.event.place.address, null, 'Team sieht keine Wohnadresse');
    assert.doesNotMatch(JSON.stringify(tv.body), /Rosenweg/);
    assert.ok((await team.get('/api/team/events')).body.events.some((e) => e.id === id), 'nach Meldung in der Liste');
    // Nutzungsgrenze und Widerruf
    const tom = await person(s, 'Tom'); const ute = await person(s, 'Ute');
    assert.equal((await tom.post(`/api/event-invites/${token}/accept`)).status, 200);
    assert.equal((await ute.post(`/api/event-invites/${token}/accept`)).status, 410, 'maxUses erreicht');
    const inv2 = await monika.post(`/api/events/${id}/invites`, {});
    assert.equal((await monika.post(`/api/events/${id}/invites/${inv2.body.invite.id}/revoke`)).status, 200);
    assert.equal((await ute.post(`/api/event-invites/${inv2.body.invite.token}/accept`)).status, 410);
    // Gast entfernen: Zugang und Anmeldung weg
    const rosaId = parts.body.participants && (await monika.get(`/api/events/${id}/participants`)).body.guests.find((g) => g.name === 'Rosa').id;
    assert.equal((await monika.post(`/api/events/${id}/guests/${rosaId}/remove`)).status, 200);
    assert.equal((await rosa.get(`/api/events/${id}`)).status, 200, 'mit früherer Anmeldung sieht man noch den Hinweis');
    assert.equal((await rosa.get(`/api/events/${id}`)).body.event.place.address, null, 'aber keine Adresse mehr');
    assert.equal((await rosa.post(`/api/events/${id}/register`)).status, 409);
    assert.equal((await rosa.post(`/api/event-invites/${token}/accept`)).status, 410);
    await s.stop();
    // Ablauf: 4 Tage später gilt der 3-Tage-Link nicht mehr
    const later = await start({ dir: s.tmp, now: '2026-12-11T10:00' });
    try { assert.equal((await client(later.base).get(`/api/event-invites/${token}`)).status, 410); } finally { await later.stop(); }
  } catch (e) { await s.stop().catch(() => {}); throw e; }
});

test('Community-Veranstaltung: nur Mitglieder sehen und buchen sie, ohne Prüfung', async () => {
  const { s, anon, monika, gerd } = await setup();
  try {
    const werner = await login(s.base, 'werner@example.org');
    assert.ok((await werner.get('/api/events')).body.communityEvents.some((e) => e.id === 'e-gluehwein'));
    assert.ok(!(await monika.get('/api/events')).body.communityEvents.some((e) => e.id === 'e-gluehwein'));
    assert.ok(!(await anon.get('/api/events')).body.events.some((e) => e.id === 'e-gluehwein'));
    assert.equal((await monika.get('/api/events/e-gluehwein')).status, 404);
    assert.equal((await monika.post('/api/events/e-gluehwein/register')).status, 404);
    assert.equal((await werner.post('/api/events/e-gluehwein/register', { companions: 0 })).status, 200);
    assert.equal((await werner.post('/api/events/e-gluehwein/register', { companions: 0 })).status, 409, 'keine doppelte Anmeldung');
    const page = (await werner.get('/api/communities/wanderfreunde-musterstadt')).body.community;
    assert.ok(page.communityEvents.some((e) => e.id === 'e-gluehwein'));
    assert.ok(!(await anon.get('/api/communities/wanderfreunde-musterstadt')).body.community.communityEvents.some((e) => e.id === 'e-gluehwein'));
    // Gerd (Eigentümer) verwaltet, Werner (Mitglied) nicht
    assert.equal((await gerd.get('/api/events/e-gluehwein/participants')).status, 200);
    assert.equal((await werner.get('/api/events/e-gluehwein/participants')).status, 404);
    assert.equal((await put(werner, '/api/events/e-gluehwein', { description: 'Gekapert durch ein Mitglied ohne Rechte, sollte nicht gehen.' })).status, 404);
    // Neue Community-Veranstaltung: direkt veröffentlichen, kein Einreichen
    const id = (await gerd.post('/api/events', { kind: 'community', organizer: { type: 'community', id: 'c-wanderfreunde' }, ...FULL({ visibility: 'community' }) })).body.event.id;
    assert.equal((await gerd.post(`/api/events/${id}/submit`)).status, 409);
    assert.equal((await gerd.post(`/api/events/${id}/publish`)).status, 200);
  } finally { await s.stop(); }
});

test('Änderungen und Absage: nachvollziehbar, Angemeldete werden benachrichtigt', async () => {
  const { s, anon, kultur } = await setup();
  try {
    const rosa = await person(s, 'Rosa');
    assert.equal((await rosa.post('/api/events/e-lichter/register', { companions: 2 })).status, 200);
    const ch = await put(kultur, '/api/events/e-lichter', { title: 'Neuer Titel nach Freigabe', date: '2026-12-21', start: '18:00', place: { name: 'Rathausplatz', address: 'Rathausplatz 1, 54321 Musterstadt', district: 'Altstadt' }, publicVenue: true, description: 'Zum Jahresende schmückt die Stadt den Rathausplatz mit Laternen. Der Posaunenchor spielt.', end: '20:30' });
    assert.equal(ch.status, 200); assert.ok(ch.body.changed.includes('date') && ch.body.changed.includes('placeName'));
    assert.equal(ch.body.event.title, 'Lichterabend auf dem Marktplatz', 'Titel bleibt nach der Freigabe fest');
    const n = (await rosa.get('/api/me/notifications')).body.notifications[0];
    assert.equal(n.kind, 'event_changed'); assert.match(n.body, /Datum: 19\.12\.2026 → 21\.12\.2026/); assert.match(n.body, /Ort: Marktplatz Musterstadt → Rathausplatz/);
    const h = (await kultur.get('/api/events/e-lichter')).body.history.find((x) => x.action === 'updated');
    assert.deepEqual(h.detail.date, ['2026-12-19', '2026-12-21']); assert.equal(h.affected, 1);
    assert.equal((await put(kultur, '/api/events/e-lichter', { seats: 2 })).status, 422, 'nicht weniger Plätze als belegt (3)');
    assert.equal((await kultur.post('/api/events/e-lichter/cancel', { reason: 'kurz' })).status, 422);
    assert.equal((await kultur.post('/api/events/e-lichter/cancel', { reason: 'Sturmwarnung, der Marktplatz bleibt gesperrt.' })).status, 200);
    const n2 = (await rosa.get('/api/me/notifications')).body.notifications[0];
    assert.equal(n2.kind, 'event_cancelled'); assert.match(n2.body, /Sturmwarnung/);
    const reg = (await rosa.get('/api/me/events')).body.registrations.find((r) => r.id === 'e-lichter');
    assert.equal(reg.booking.status, 'cancelled'); assert.equal(reg.booking.cancelledByOrganizer, true);
    assert.equal((await rosa.post('/api/events/e-lichter/register')).status, 409);
    const pub = await anon.get('/api/events/e-lichter');
    assert.equal(pub.body.event.status, 'cancelled'); assert.match(pub.body.event.cancelReason, /Sturm/);
    assert.equal((await put(kultur, '/api/events/e-lichter', { description: 'Nach der Absage noch etwas ändern wollen.' })).status, 409);
    assert.equal((await rosa.post('/api/me/notifications/read', { all: true })).status, 200);
    assert.equal((await rosa.get('/api/me/notifications')).body.unread, 0);
  } finally { await s.stop(); }
});

test('Kapazität bei gleichzeitigen Anmeldungen und kostenpflichtige Veranstaltung (vorbereitet, nicht buchbar)', async () => {
  const { s, kultur, team } = await setup();
  try {
    const id = (await kultur.post('/api/events', { kind: 'municipal', organizer: { type: 'provider', id: 'p-kultur' }, ...FULL({ seats: 3 }) })).body.event.id;
    await kultur.post(`/api/events/${id}/submit`); await team.post(`/api/team/events/${id}/approve`); await kultur.post(`/api/events/${id}/publish`);
    const people = await Promise.all(Array.from({ length: 6 }, async (_, i) => await person(s, `P${'abcdef'[i]}`)));
    const rs = await Promise.all(people.map(async (p) => await p.post(`/api/events/${id}/register`, { companions: 0 })));
    assert.equal(rs.filter((r) => r.status === 200).length, 3);
    assert.ok(rs.filter((r) => r.status === 409).every((r) => r.body.error === 'full'));
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE activity_id = ? AND status = 'active'").get(id)).n, 3);

    const paid = await kultur.post('/api/events', { kind: 'municipal', organizer: { type: 'provider', id: 'p-kultur' }, ...FULL({ pricing: 'paid', tickets: [{ name: 'Normal', price: '12,50', quota: 100 }, { name: 'Ermäßigt', price: 8 }] }) });
    assert.equal(paid.body.event.pricing, 'paid'); assert.equal(paid.body.event.paymentsEnabled, false);
    assert.deepEqual(paid.body.event.ticketConfig.map((t) => t.price), [12.5, 8]);
    const sub = await kultur.post(`/api/events/${paid.body.event.id}/submit`);
    assert.equal(sub.status, 409); assert.equal(sub.body.error, 'payments_disabled');
  } finally { await s.stop(); }
});

test('Mandantentrennung: Veranstaltungen erben den Mandanten, Filter und Rechte bleiben getrennt', async () => {
  const { s, anon, kultur, team } = await setup();
  try {
    const ts = '2026-12-01T00:00:00.000Z';
    await s.db.prepare("INSERT INTO tenants (id, slug, name, created_at) VALUES ('t-beispiel', 'testheim', 'Testheim', ?)").run(ts);
    await s.db.prepare("INSERT INTO providers (id, name, short_name, kind, verified, created_at, tenant_id) VALUES ('p-bsp', 'Gemeinde Beispielhausen', 'Beispielhausen', 'Kommune', 1, ?, 't-beispiel')").run(ts);
    await s.db.prepare("INSERT INTO users (id, contact, contact_type, first_name, plz, role, provider_id, rules_accepted_at, created_at) VALUES ('u-bsp', 'bsp@example.org', 'email', 'Bea', '12345', 'provider', 'p-bsp', ?, ?)").run(ts, ts);
    const bsp = await login(s.base, 'bsp@example.org');
    const id = (await bsp.post('/api/events', { kind: 'municipal', organizer: { type: 'provider', id: 'p-bsp' }, ...FULL({ title: 'Dorffest Beispielhausen' }) })).body.event.id;
    assert.equal((await s.db.prepare('SELECT tenant_id FROM activities WHERE id = ?').get(id)).tenant_id, 't-beispiel');
    await bsp.post(`/api/events/${id}/submit`); await team.post(`/api/team/events/${id}/approve`); await bsp.post(`/api/events/${id}/publish`);
    const ms = (await anon.get('/api/events?tenant=musterstadt')).body.events.map((e) => e.id);
    const bs = (await anon.get('/api/events?tenant=testheim')).body.events.map((e) => e.id);
    assert.ok(ms.includes('e-lichter') && !ms.includes(id)); assert.deepEqual(bs, [id]);
    // Gemeinde A kann Veranstaltungen von Gemeinde B weder bearbeiten noch absagen noch Teilnehmende sehen
    assert.equal((await put(kultur, `/api/events/${id}`, { description: 'Fremde Gemeinde versucht zu ändern, das darf nicht gehen.' })).status, 404);
    assert.equal((await kultur.post(`/api/events/${id}/cancel`, { reason: 'Fremde Absage durch andere Gemeinde.' })).status, 404);
    assert.equal((await kultur.get(`/api/events/${id}/participants`)).status, 404);
    assert.ok(!(await kultur.get('/api/me/events')).body.organized.some((e) => e.id === id));
  } finally { await s.stop(); }
});

test('Datenfreigabe: öffentliche Antworten ohne interne IDs, Kontaktdaten oder Teilnehmernamen; Abschluss nach dem Ende', async () => {
  const { s, anon, kultur } = await setup();
  try {
    const rosa = await person(s, 'Rosa');
    await rosa.post('/api/events/e-lichter/register');
    for (const path of ['/api/events', '/api/events/e-lichter']) {
      const body = JSON.stringify((await anon.get(path)).body);
      assert.doesNotMatch(body, /@example\.org|u-kultur|u-team|organizer_user_id|created_by|Rosa/, path);
    }
    const mgr = JSON.stringify((await kultur.get('/api/events/e-lichter')).body);
    assert.doesNotMatch(mgr, /@example\.org/);
    await s.stop();
    const later = await start({ dir: s.tmp, now: '2026-12-20T10:00' });
    try {
      const k = await login(later.base, 'kultur@example.org');
      assert.equal((await k.get('/api/events/e-lichter')).body.event.status, 'completed');
      assert.ok(!(await client(later.base).get('/api/events')).body.events.some((e) => e.id === 'e-lichter'));
    } finally { await later.stop(); }
  } catch (e) { await s.stop().catch(() => {}); throw e; }
});
