// Phase 23: Community-Gründung im geschlossenen Pilot nur durch das CIRUNO-Team und ausdrücklich freigegebene
// Organisationen. Geprüft auf allen drei Ebenen: API, Oberflächen-Daten (mayFoundCommunities) und Datenbank (RLS,
// Migration 023) – jeweils mit Gegenproben. Dazu: keine automatische Freigabe neuer Organisationen, widerrufbare
// und protokollierte Freigaben, bestehende Communities unverändert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, client, login } from './helpers.js';

const C = (over = {}) => ({ name: 'Nachbarschaftskreis Süd', description: 'Wir treffen uns einmal im Monat und helfen einander bei kleinen Dingen im Viertel.',
  category: 'nachbarschaft', cover: 'kaffee', visibility: 'public', joinPolicy: 'open', place: 'Südviertel', ...over });
const BOOKS = 'buchhandlung-am-markt';
const APPLY = { name: 'Lauffreunde Testfeld', kind: 'Verein', district: 'Nordviertel', address: 'Sportplatz 1, 54321 Musterstadt', website: 'https://lauf.example',
  contactEmail: 'info@lauf.example', description: 'Ein kleiner Laufverein mit wöchentlichem Treff. Neue sind jederzeit willkommen, auch ohne Erfahrung.',
  position: 'Vorsitzende', note: 'Eingetragen im Vereinsregister, Rückruf über die Geschäftsstelle möglich.' };

/** Direkter Datenbank-Einfügeversuch unter der App-Rolle mit dem Kontext einer Person (wie eine Anfrage) */
async function rawInsert(db, userId, { operator = null, official = null } = {}) {
  const id = `c-raw-${Math.random().toString(36).slice(2, 8)}`;
  await db.tx(async () => {
    await db.setUser(userId);
    await db.prepare(`INSERT INTO communities (id, slug, name, category, visibility, join_policy, created_by, created_at, updated_at, operator_provider_id, official_tenant_id)
      VALUES (?, ?, 'Direkt eingefügt', 'nachbarschaft', 'public', 'open', ?, now(), now(), ?, ?)`).run(id, id, userId, operator, official);
  });
  return id;
}

test('Personen ohne freigegebene Organisation gründen nicht – weder über die API noch direkt in der Datenbank', async () => {
  const s = await start();
  try {
    const rls = await s.appDb.rlsStatus();
    assert.equal(rls.enforced, true, `RLS muss für den Test wirken: ${rls.reasons.join('; ')}`);
    const monika = await login(s.base, 'monika@example.org');
    const anon = client(s.base);
    const before = (await s.db.asSystem(() => s.db.prepare('SELECT id, slug, status, visibility, operator_provider_id FROM communities ORDER BY id').all()));
    assert.ok(before.length > 0, 'Seed enthält Communities');

    assert.equal((await anon.post('/api/communities', C())).status, 401);
    const r = await monika.post('/api/communities', C());
    assert.equal(r.status, 403); assert.match(r.body.message, /geschlossenen Pilot/);
    // Auch mit manipuliertem Rollenfeld oder fremder Organisation nicht
    assert.equal((await monika.post('/api/communities', C({ role: 'team', createdBy: 'u-team' }))).status, 403);
    assert.equal((await monika.post('/api/communities', C({ operator: BOOKS }))).status, 404);
    // Datenbank: auch ein Fehler im Code ließe keine Zeile durch
    await assert.rejects(() => rawInsert(s.appDb, 'u-monika'), /row-level security/);
    await assert.rejects(() => rawInsert(s.appDb, 'u-monika', { operator: 'p12' }), /row-level security/, 'fremde Organisation');
    // Oberfläche: keine Organisation mit Gründungsrecht
    const mine = (await monika.get('/api/me/organizations')).body.organizations;
    assert.ok(mine.every((o) => !o.mayFoundCommunities));
    // Bestehende Communities unverändert
    const after = (await s.db.asSystem(() => s.db.prepare('SELECT id, slug, status, visibility, operator_provider_id FROM communities ORDER BY id').all()));
    assert.deepEqual(after, before);
  } finally { await s.stop(); }
});

test('Team gründet; Organisationen nur nach ausdrücklicher, widerrufbarer und protokollierter Freigabe', async () => {
  const s = await start();
  try {
    const team = await login(s.base, 'team@example.org');
    const ines = await login(s.base, 'ines@example.org');   // Inhaberin der Buchhandlung (p12, gewerblich)
    const anon = client(s.base);
    const t = await team.post('/api/communities', C({ name: 'Pilot-Treffpunkt' }));
    assert.equal(t.status, 200); assert.equal(t.body.community.me.role, 'owner');
    const tid = await rawInsert(s.appDb, 'u-team');
    assert.ok(tid, 'Team darf auch auf Datenbankebene');

    // Ohne Freigabe: API, Oberflächen-Daten und Datenbank lehnen ab
    assert.equal((await ines.post('/api/communities', C({ operator: BOOKS }))).status, 403);
    assert.equal((await ines.get('/api/me/organizations')).body.organizations.find((o) => o.slug === BOOKS).mayFoundCommunities, false);
    await assert.rejects(() => rawInsert(s.appDb, 'u-ines', { operator: 'p12' }), /row-level security/);
    // Nur das Team gibt frei, mit Begründung
    assert.equal((await ines.post(`/api/team/organizations/${BOOKS}/allow_communities`, { reason: 'Ich gebe mich selbst frei, bitte.' })).status, 403);
    assert.equal((await team.post(`/api/team/organizations/${BOOKS}/allow_communities`, { reason: 'kurz' })).status, 422);
    assert.equal((await team.post(`/api/team/organizations/${BOOKS}/allow_communities`, { reason: 'Lesekreis passt zum Pilot, Moderation benannt.' })).status, 200);
    assert.equal((await ines.get('/api/me/organizations')).body.organizations.find((o) => o.slug === BOOKS).mayFoundCommunities, true);
    const ok = await ines.post('/api/communities', C({ name: 'Lesekreis Pilot', operator: BOOKS }));
    assert.equal(ok.status, 200);
    assert.ok(await rawInsert(s.appDb, 'u-ines', { operator: 'p12' }), 'nach Freigabe auch auf Datenbankebene');
    // Ohne Organisation bleibt die Person trotz Freigabe der Organisation ausgeschlossen
    assert.equal((await ines.post('/api/communities', C({ name: 'Privat' }))).status, 403);
    await assert.rejects(() => rawInsert(s.appDb, 'u-ines'), /row-level security/);

    // Widerruf: neue nicht mehr, bestehende bleibt
    assert.equal((await team.post(`/api/team/organizations/${BOOKS}/disallow_communities`, { reason: 'Pilotphase: Freigabe zurückgenommen.' })).status, 200);
    assert.equal((await ines.post('/api/communities', C({ name: 'Noch einer', operator: BOOKS }))).status, 403);
    await assert.rejects(() => rawInsert(s.appDb, 'u-ines', { operator: 'p12' }), /row-level security/);
    assert.equal((await anon.get(`/api/communities/${ok.body.community.slug}`)).status, 200);
    // Nachvollziehbar protokolliert (unveränderlicher Organisationsverlauf), mit Begründung
    const log = await s.db.asSystem(() => s.db.prepare("SELECT action, actor_user_id, actor_role, detail FROM org_log WHERE provider_id = 'p12' AND action LIKE 'team_%communities' ORDER BY created_at, id").all());
    assert.deepEqual(log.map((l) => l.action), ['team_allowed_communities', 'team_disallowed_communities']);
    assert.ok(log.every((l) => l.actor_user_id === 'u-team' && l.actor_role === 'team' && l.detail.length >= 10));
    await assert.rejects(() => s.db.asSystem(() => s.db.prepare("UPDATE org_log SET detail = 'x' WHERE provider_id = 'p12'").run()));
  } finally { await s.stop(); }
});

test('Keine automatische Freigabe: neu angenommene Organisationen – auch Vereine – gründen erst nach Team-Freigabe', async () => {
  const s = await start();
  try {
    const team = await login(s.base, 'team@example.org');
    const vera = await login(s.base, `vera-${Date.now()}@example.org`, { firstName: 'Vera', plz: '54321', rulesAccepted: true });
    const a = await vera.post('/api/organizations/apply', APPLY);
    assert.equal(a.status, 200, JSON.stringify(a.body));
    const r = await team.post(`/api/team/org-applications/${a.body.application.id}/approve`, { reason: 'Vereinsregister eingesehen, Rückruf erfolgt.' });
    assert.equal(r.status, 200);
    const row = await s.db.asSystem(() => s.db.prepare('SELECT id, communities_allowed FROM providers WHERE slug = ?').get(r.body.slug));
    assert.equal(Number(row.communities_allowed), 0, 'Verein wird nicht mehr automatisch freigegeben');
    const denied = await vera.post('/api/communities', C({ operator: r.body.slug }));
    assert.ok([403, 409].includes(denied.status), `abgelehnt erwartet, war ${denied.status}`);
  } finally { await s.stop(); }
});

test('Offizielle Gemeinde-Community: nur die Gemeindeverwaltung, auch auf Datenbankebene', async () => {
  const s = await start();
  try {
    const t = await s.db.asSystem(() => s.db.prepare("SELECT t.id, m.user_id FROM tenants t JOIN tenant_members m ON m.tenant_id = t.id WHERE m.role IN ('owner','admin') AND t.status = 'active' LIMIT 1").get());
    assert.ok(t, 'Seed enthält eine Gemeinde mit Verwaltung');
    // Fremde Person kann keine offizielle Community für die Gemeinde anlegen
    await assert.rejects(() => rawInsert(s.appDb, 'u-monika', { official: t.id }), /row-level security/);
    // Die Verwaltung darf (eindeutiger Index: nur eine je Gemeinde; hier prüfen wir nur die Richtlinie)
    const exists = await s.db.asSystem(() => s.db.prepare('SELECT 1 FROM communities WHERE official_tenant_id = ?').get(t.id));
    if (!exists) assert.ok(await rawInsert(s.appDb, t.user_id, { official: t.id }));
    else await assert.rejects(() => rawInsert(s.appDb, t.user_id, { official: t.id }), /uq_communities_official|duplicate/);
  } finally { await s.stop(); }
});
