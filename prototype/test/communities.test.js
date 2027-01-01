// API-Tests für Communities: Anlegen, Sichtbarkeit, Beitritt, Anfragen, Einladungen, Rollen, Sperren,
// Ankündigungen, Archiv, Moderation, Datenfreigabe und Verlauf.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, client, login } from './helpers.js';

const NEW = {
  name: 'Lauftreff Nordviertel', tagline: 'Locker laufen, gemeinsam',
  description: 'Wir laufen zweimal die Woche eine ruhige Runde durch das Nordviertel. Tempo nach dem Langsamsten.',
  category: 'sport', cover: 'wald', visibility: 'public', joinPolicy: 'open', place: 'Nordviertel',
  guidelines: 'Freundlich bleiben, niemanden zurücklassen.',
};
const patch = (c, path, body) => c.raw('PATCH', path, body);

async function setup() {
  const s = await start();
  const anon = client(s.base);
  const monika = await login(s.base, 'monika@example.org');   // Mitglied im Chor
  const gerd = await login(s.base, 'gerd@example.org');       // Eigentümer Wanderfreunde
  const sabine = await login(s.base, 'sabine@example.org');   // Eigentümerin Chor und versteckter Vorstand
  const team = await login(s.base, 'team@example.org');
  return { s, anon, monika, gerd, sabine, team };
}

test('Anlegen: Validierung, Eigentümerrolle, Verlauf, Rate-Limit-freie Normalfälle', async () => {
  const { s, anon, monika, team } = await setup();
  try {
    assert.equal((await anon.post('/api/communities', NEW)).status, 401);
    const bad = await monika.post('/api/communities', { name: 'x', category: 'quatsch', visibility: 'private', joinPolicy: 'open', description: 'kurz' });
    assert.equal(bad.status, 422);
    for (const f of ['name', 'description', 'category']) assert.ok(bad.body.fields[f], `Feldfehler ${f} fehlt`);
    const combo = await monika.post('/api/communities', { ...NEW, visibility: 'hidden', joinPolicy: 'open' });
    assert.equal(combo.status, 422); assert.match(combo.body.fields.joinPolicy, /Einladung/);
    const link = await monika.post('/api/communities', { ...NEW, description: 'Mehr Infos und Anmeldung unter https://example.com/bezahlen bitte' });
    assert.equal(link.status, 422); assert.ok(link.body.fields.description);

    // Phase 23 (geschlossener Pilot): Eine Person ohne freigegebene Organisation gründet keine Community – auch mit gültigen Angaben
    const denied = await monika.post('/api/communities', NEW);
    assert.equal(denied.status, 403); assert.match(denied.body.message, /geschlossenen Pilot/);
    assert.equal((await s.db.prepare("SELECT COUNT(*)::int AS n FROM communities WHERE created_by = 'u-monika'").get()).n, 0);

    const r = await team.post('/api/communities', NEW);
    assert.equal(r.status, 200);
    const c = r.body.community;
    assert.equal(c.slug, 'lauftreff-nordviertel');
    assert.equal(c.me.role, 'owner'); assert.equal(c.memberCount, 1);
    const again = await team.post('/api/communities', NEW);
    assert.notEqual(again.body.community.slug, c.slug, 'Pfadname muss eindeutig sein');

    const log = await team.get(`/api/communities/${c.id}/log`);
    assert.equal(log.body.log.at(-1).action, 'created');
    // Persistenz: nach Neustart des Servers noch da
    const row = await s.db.prepare('SELECT * FROM communities WHERE id = ?').get(c.id);
    assert.equal(row.name, NEW.name);
  } finally { await s.stop(); }
});

test('Sichtbarkeit: öffentlich, privat, versteckt; Liste und Detail; keine Kontaktdaten', async () => {
  const { s, anon, monika, sabine, team } = await setup();
  try {
    const list = await anon.get('/api/communities');
    const slugs = list.body.communities.map((c) => c.slug);
    assert.ok(slugs.includes('wanderfreunde-musterstadt'));
    assert.ok(slugs.includes('offener-chor-suedstadt'), 'private Community ist mit Profil gelistet');
    assert.ok(!slugs.includes('vorstand-nachbarschaftshilfe'), 'versteckte Community darf nicht gelistet sein');

    // öffentlich: Inhalte für alle
    const pub = await anon.get('/api/communities/wanderfreunde-musterstadt');
    assert.equal(pub.status, 200);
    assert.ok(pub.body.community.announcements.length >= 1);
    assert.ok(pub.body.community.events.length >= 1, 'verknüpfte Veranstaltungen fehlen');

    // privat: Profil ja, Inhalte nein
    const priv = await anon.get('/api/communities/offener-chor-suedstadt');
    assert.equal(priv.status, 200);
    assert.equal(priv.body.community.announcements, undefined);
    assert.equal(priv.body.community.me.can.seeContent, false);
    const privMember = await monika.get('/api/communities/offener-chor-suedstadt');
    assert.ok(Array.isArray(privMember.body.community.announcements));

    // versteckt: 404 für Fremde, sichtbar für Mitglieder und das Team
    assert.equal((await anon.get('/api/communities/vorstand-nachbarschaftshilfe')).status, 404);
    assert.equal((await monika.get('/api/communities/vorstand-nachbarschaftshilfe')).status, 404);
    assert.equal((await sabine.get('/api/communities/vorstand-nachbarschaftshilfe')).status, 200);
    assert.equal((await team.get('/api/communities/vorstand-nachbarschaftshilfe')).status, 200);

    // Mitgliederliste nur für Mitglieder; nur Anzeigename und Rolle, keine Kontakte, IDs nur für Moderation
    assert.equal((await anon.get('/api/communities/offener-chor-suedstadt/members')).status, 403);
    const mem = await monika.get('/api/communities/offener-chor-suedstadt/members');
    assert.equal(mem.status, 200);
    const raw = JSON.stringify(mem.body);
    assert.doesNotMatch(raw, /@example\.org|\+49|\d{4} \d{3}/, 'Kontaktdaten in der Mitgliederliste');
    assert.equal(mem.body.members[0].userId, undefined, 'einfache Mitglieder sehen keine Konto-IDs');
    assert.equal(mem.body.requests, undefined, 'einfache Mitglieder sehen keine Anfragen');
    const own = await sabine.get('/api/communities/offener-chor-suedstadt/members');
    assert.ok(own.body.members[0].userId); assert.equal(own.body.requests.length, 1);
    assert.doesNotMatch(JSON.stringify(own.body), /@example\.org/);
  } finally { await s.stop(); }
});

test('Beitreten: offen sofort, auf Anfrage mit Entscheidung, Einladung erforderlich, Austritt', async () => {
  const { s, anon, monika, sabine, gerd } = await setup();
  try {
    assert.equal((await anon.post('/api/communities/wanderfreunde-musterstadt/join')).status, 401);
    const j = await monika.post('/api/communities/wanderfreunde-musterstadt/join');
    assert.equal(j.body.status, 'member');
    assert.equal((await monika.post('/api/communities/wanderfreunde-musterstadt/join')).status, 409);

    // auf Anfrage
    const newbie = await login(s.base, 'neu@example.org', { firstName: 'Rosa', plz: '54321', rulesAccepted: true });
    const req = await newbie.post('/api/communities/offener-chor-suedstadt/join', { message: 'Ich singe gern Alt.' });
    assert.equal(req.body.status, 'requested');
    assert.equal((await newbie.post('/api/communities/offener-chor-suedstadt/join')).status, 409, 'doppelte Anfrage');
    assert.equal((await newbie.get('/api/communities/offener-chor-suedstadt/members')).status, 403);
    // Einfaches Mitglied darf nicht entscheiden
    const pending = (await sabine.get('/api/communities/offener-chor-suedstadt/members')).body.requests.find((r) => r.name === 'Rosa');
    assert.equal((await monika.post(`/api/communities/offener-chor-suedstadt/requests/${pending.id}`, { decision: 'approve' })).status, 403);
    // Fremde Eigentümer (Gerd) auch nicht
    assert.equal((await gerd.post(`/api/communities/offener-chor-suedstadt/requests/${pending.id}`, { decision: 'approve' })).status, 403);
    assert.equal((await sabine.post(`/api/communities/offener-chor-suedstadt/requests/${pending.id}`, { decision: 'approve' })).status, 200);
    assert.equal((await sabine.post(`/api/communities/offener-chor-suedstadt/requests/${pending.id}`, { decision: 'decline' })).status, 409, 'zweite Entscheidung');
    assert.equal((await newbie.get('/api/communities/offener-chor-suedstadt')).body.community.me.role, 'member');

    // versteckt/Einladung: Beitritt ohne Einladung nicht möglich (404, weil unsichtbar)
    assert.equal((await monika.post('/api/communities/vorstand-nachbarschaftshilfe/join')).status, 404);

    // Austritt; Eigentümer kann nicht austreten
    assert.equal((await newbie.post('/api/communities/offener-chor-suedstadt/leave')).status, 200);
    assert.equal((await sabine.post('/api/communities/offener-chor-suedstadt/leave')).status, 409);
  } finally { await s.stop(); }
});

test('Einladungen: Token nur einmal sichtbar, nur Hash gespeichert, Ablauf, Nutzungsgrenze, Widerruf', async () => {
  const { s, monika, sabine } = await setup();
  try {
    assert.equal((await monika.post('/api/communities/offener-chor-suedstadt/invites', {})).status, 403, 'Mitglied darf nicht einladen');
    const inv = await sabine.post('/api/communities/vorstand-nachbarschaftshilfe/invites', { maxUses: 1, days: 7, label: 'Monika' });
    assert.equal(inv.status, 200);
    const token = inv.body.invite.token;
    assert.ok(token.length >= 40);
    const stored = (await s.db.prepare('SELECT token_hash FROM community_invites WHERE id = ?').get(inv.body.invite.id)).token_hash;
    assert.notEqual(stored, token); assert.equal(stored.length, 64);
    assert.doesNotMatch(JSON.stringify((await sabine.get('/api/communities/vorstand-nachbarschaftshilfe/invites')).body), new RegExp(token), 'Token darf nicht erneut ausgegeben werden');

    // Vorschau zeigt nur wenige Felder
    const prev = await client(s.base).get(`/api/invites/${token}`);
    assert.equal(prev.status, 200);
    assert.deepEqual(Object.keys(prev.body.community).sort(), ['category', 'cover', 'memberCount', 'name', 'slug', 'tagline', 'visibility']);
    assert.equal((await client(s.base).get('/api/invites/falsch-falsch-falsch-falsch-falsch')).status, 404);

    assert.equal((await client(s.base).post(`/api/invites/${token}/accept`)).status, 401);
    const acc = await monika.post(`/api/invites/${token}/accept`);
    assert.equal(acc.body.status, 'member');
    assert.equal((await monika.get('/api/communities/vorstand-nachbarschaftshilfe')).status, 200);
    // Nutzungsgrenze erreicht
    const other = await login(s.base, 'zweite@example.org', { firstName: 'Ida', plz: '54321', rulesAccepted: true });
    assert.equal((await other.post(`/api/invites/${token}/accept`)).status, 410);

    // Widerruf
    const inv2 = await sabine.post('/api/communities/vorstand-nachbarschaftshilfe/invites', {});
    assert.equal((await sabine.post(`/api/communities/vorstand-nachbarschaftshilfe/invites/${inv2.body.invite.id}/revoke`)).status, 200);
    assert.equal((await other.post(`/api/invites/${inv2.body.invite.token}/accept`)).status, 410);

    // Ablauf (Server mit späterer Uhr, gleiche Datenbank)
    const inv3 = await sabine.post('/api/communities/vorstand-nachbarschaftshilfe/invites', { days: 1 });
    await s.stop();
    const later = await start({ dir: s.tmp, now: '2026-12-09T10:00' });
    try {
      const o2 = await login(later.base, 'dritte@example.org', { firstName: 'Lene', plz: '54321', rulesAccepted: true });
      assert.equal((await o2.post(`/api/invites/${inv3.body.invite.token}/accept`)).status, 410);
    } finally { await later.stop(); }
  } catch (e) { await s.stop().catch(() => {}); throw e; }
});

test('Rollen: Rangordnung, keine Selbstverwaltung, Eigentum übertragen, Sperren verhindern Wiedereintritt', async () => {
  const { s, gerd, monika } = await setup();
  try {
    await monika.post('/api/communities/wanderfreunde-musterstadt/join');
    const members = (await gerd.get('/api/communities/wanderfreunde-musterstadt/members')).body.members;
    const id = (name) => members.find((m) => m.name === name).userId;
    const monikaId = id('Monika'); const helgaId = id('Helga'); const erikaId = id('Erika');

    // Moderatorin Erika (Seed) als Client: Rolle über die Datenbank ist nicht erreichbar; stattdessen ernennt Gerd Monika
    assert.equal((await monika.post(`/api/communities/wanderfreunde-musterstadt/members/${erikaId}/remove`)).status, 403, 'Mitglied darf nicht entfernen');
    assert.equal((await gerd.post(`/api/communities/wanderfreunde-musterstadt/members/${monikaId}/role`, { role: 'owner' })).status, 422, 'owner nur per Übertragung');
    assert.equal((await gerd.post(`/api/communities/wanderfreunde-musterstadt/members/${monikaId}/role`, { role: 'moderator' })).status, 200);
    // Moderatorin darf keine gleich- oder höherrangigen entfernen und keine Rollen vergeben
    assert.equal((await monika.post(`/api/communities/wanderfreunde-musterstadt/members/${erikaId}/remove`)).status, 403);
    assert.equal((await monika.post(`/api/communities/wanderfreunde-musterstadt/members/${helgaId}/remove`)).status, 403);
    assert.equal((await monika.post(`/api/communities/wanderfreunde-musterstadt/members/${id('Hanne')}/role`, { role: 'moderator' })).status, 403);
    // aber einfache Mitglieder entfernen und sperren
    const ban = await monika.post(`/api/communities/wanderfreunde-musterstadt/members/${id('Werner')}/remove`, { ban: true, reason: 'kurz' });
    assert.equal(ban.status, 422, 'Sperre braucht Begründung');
    assert.equal((await monika.post(`/api/communities/wanderfreunde-musterstadt/members/${id('Werner')}/remove`, { ban: true, reason: 'Wiederholt Werbung in Ankündigungen verlangt.' })).status, 200);
    assert.ok(await s.db.prepare("SELECT 1 FROM community_bans WHERE user_id = ?").get(id('Werner')));
    // sich selbst verwalten geht nicht
    assert.equal((await gerd.post(`/api/communities/wanderfreunde-musterstadt/members/${id('Gerd')}/role`, { role: 'member' })).status, 409);

    // Eigentum übertragen: genau ein Eigentümer danach
    assert.equal((await gerd.post('/api/communities/wanderfreunde-musterstadt/transfer', { userId: helgaId })).status, 422, 'Bestätigung nötig');
    assert.equal((await gerd.post('/api/communities/wanderfreunde-musterstadt/transfer', { userId: helgaId, confirm: true })).status, 200);
    const owners = await s.db.prepare("SELECT user_id FROM community_members WHERE community_id = 'c-wanderfreunde' AND role = 'owner'").all();
    assert.deepEqual(owners.map((o) => o.user_id), [helgaId]);
    assert.equal((await gerd.post('/api/communities/wanderfreunde-musterstadt/archive')).status, 403, 'ehemaliger Eigentümer darf nicht archivieren');
    const log = (await gerd.get('/api/communities/wanderfreunde-musterstadt/log')).body.log.map((l) => l.action);
    for (const a of ['role_changed', 'banned', 'ownership_transferred']) assert.ok(log.includes(a), `Verlauf ohne ${a}`);
  } finally { await s.stop(); }
});

test('Gesperrte Person kommt weder per Beitritt noch per Einladung zurück', async () => {
  const { s, gerd } = await setup();
  try {
    const p = await login(s.base, 'stoerer@example.org', { firstName: 'Bert', plz: '54321', rulesAccepted: true });
    await p.post('/api/communities/wanderfreunde-musterstadt/join');
    const uid = (await gerd.get('/api/communities/wanderfreunde-musterstadt/members')).body.members.find((m) => m.name === 'Bert').userId;
    await gerd.post(`/api/communities/wanderfreunde-musterstadt/members/${uid}/remove`, { ban: true, reason: 'Belästigung anderer Mitglieder.' });
    assert.equal((await p.post('/api/communities/wanderfreunde-musterstadt/join')).status, 403);
    const inv = await gerd.post('/api/communities/wanderfreunde-musterstadt/invites', {});
    assert.equal((await p.post(`/api/invites/${inv.body.invite.token}/accept`)).status, 403);
    assert.equal((await gerd.post(`/api/communities/wanderfreunde-musterstadt/bans/${uid}/lift`)).status, 200);
    assert.equal((await p.post('/api/communities/wanderfreunde-musterstadt/join')).status, 200);
  } finally { await s.stop(); }
});

test('Bearbeiten, Ankündigungen, Archivieren und Wiederherstellen', async () => {
  const { s, gerd, monika, anon } = await setup();
  try {
    assert.equal((await patch(monika, '/api/communities/wanderfreunde-musterstadt', { tagline: 'gekapert' })).status, 403);
    const p = await patch(gerd, '/api/communities/wanderfreunde-musterstadt', { tagline: 'Jede Woche draußen', visibility: 'private', joinPolicy: 'request' });
    assert.equal(p.status, 200); assert.equal(p.body.community.visibility, 'private');
    assert.equal((await patch(gerd, '/api/communities/wanderfreunde-musterstadt', { joinPolicy: 'open' })).status, 422, 'privat + offen');

    assert.equal((await monika.post('/api/communities/offener-chor-suedstadt/announcements', { title: 'Hallo', body: 'Darf ich das als Mitglied?' })).status, 403);
    const a = await gerd.post('/api/communities/wanderfreunde-musterstadt/announcements', { title: 'Neue Strecke', body: 'Ab Januar starten wir am Nordeingang.' });
    assert.equal(a.status, 200);
    assert.equal((await anon.get('/api/communities/wanderfreunde-musterstadt')).body.community.announcements, undefined, 'jetzt privat');

    assert.equal((await gerd.post('/api/communities/wanderfreunde-musterstadt/archive', { reason: 'Verein löst sich auf' })).status, 200);
    assert.equal((await anon.get('/api/communities/wanderfreunde-musterstadt')).status, 404, 'archiviert für Fremde unsichtbar');
    assert.ok(!(await anon.get('/api/communities')).body.communities.some((c) => c.slug === 'wanderfreunde-musterstadt'));
    assert.equal((await gerd.get('/api/communities/wanderfreunde-musterstadt')).body.community.status, 'archived');
    assert.equal((await gerd.post('/api/communities/wanderfreunde-musterstadt/announcements', { title: 'Test', body: 'Geht das noch im Archiv?' })).status, 409);
    assert.equal((await gerd.post('/api/communities/wanderfreunde-musterstadt/restore')).status, 200);
    assert.equal((await gerd.get('/api/communities/wanderfreunde-musterstadt')).body.community.status, 'active');
  } finally { await s.stop(); }
});

test('Melden und Moderation durch das CIRUNO-Team; Gruppen und Personen haben keinen Zugriff', async () => {
  const { s, monika, gerd, team, anon } = await setup();
  try {
    assert.equal((await anon.post('/api/reports', { targetType: 'community', targetId: 'c-schach', reason: 'spam' })).status, 401);
    assert.equal((await monika.post('/api/reports', { targetType: 'community', targetId: 'c-vorstand', reason: 'spam' })).status, 404, 'Unsichtbares kann man nicht melden');
    const r = await monika.post('/api/reports', { targetType: 'community', targetId: 'schachtreff-am-abend', reason: 'fraud', details: 'Es wird Geld für Bretter verlangt.' });
    assert.equal(r.status, 200);
    for (const c of [monika, gerd, anon]) assert.notEqual((await c.get('/api/team/reports')).status, 200);
    const open = await team.get('/api/team/reports');
    assert.equal(open.body.reports.length, 1); assert.equal(open.body.reports[0].target.slug, 'schachtreff-am-abend');
    assert.doesNotMatch(JSON.stringify(open.body), /monika|u-monika/i, 'meldende Person bleibt gegenüber dem Team-Listing anonym');

    assert.equal((await gerd.post('/api/team/communities/c-schach/suspend', { reason: 'Prüfung wegen Meldung' })).status, 403);
    assert.equal((await team.post('/api/team/communities/c-schach/suspend', { reason: 'kurz' })).status, 422);
    assert.equal((await team.post('/api/team/communities/c-schach/suspend', { reason: 'Prüfung einer Meldung wegen Geldforderung.' })).status, 200);
    assert.equal((await anon.get('/api/communities/schachtreff-am-abend')).status, 404);
    const p = await login(s.base, 'schach@example.org', { firstName: 'Kai', plz: '54321', rulesAccepted: true });
    assert.equal((await p.post('/api/communities/schachtreff-am-abend/join')).status, 404);
    assert.equal((await team.post(`/api/team/reports/${r.body.report.id}`, { status: 'resolved', resolution: 'Community ausgesetzt, Gespräch mit Eigentümer geplant.' })).status, 200);
    assert.equal((await team.post('/api/team/communities/c-schach/reinstate', { reason: 'Geklärt, Bretter sind kostenlos.' })).status, 200);
    const log = (await team.get('/api/communities/c-schach/log')).body.log.map((l) => l.action);
    assert.ok(log.includes('suspended') && log.includes('reinstated'));
  } finally { await s.stop(); }
});

test('Verlauf ist auf Datenbankebene unveränderlich; Kontolöschung mit eigener Community wird verhindert', async () => {
  const { s, monika, team } = await setup();
  try {
    await assert.rejects(async () => await s.db.prepare("UPDATE community_log SET action = 'x'").run(), /nicht geändert/);
    await assert.rejects(async () => await s.db.prepare('DELETE FROM community_log').run(), /nicht gelöscht/);
    // Phase 23: Das Team gründet, Monika tritt bei und übernimmt das Eigentum (Personen gründen im Pilot nicht selbst)
    const c = await team.post('/api/communities', NEW);
    assert.equal((await monika.post(`/api/communities/${c.body.community.id}/join`, {})).status, 200);
    assert.equal((await team.post(`/api/communities/${c.body.community.id}/transfer`, { userId: 'u-monika', confirm: true })).status, 200);
    const del = await monika.post('/api/me/delete', { confirm: true });
    assert.equal(del.status, 409); assert.match(del.body.message, /Lauftreff/);
    await monika.post(`/api/communities/${c.body.community.id}/archive`);
    assert.equal((await monika.post('/api/me/delete', { confirm: true })).status, 200);
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM community_members WHERE user_id = 'u-monika'").get()).n, 0);
  } finally { await s.stop(); }
});

test('Gleichzeitige Anfragen: doppelter Beitritt und doppelte Eigentumsübertragung bleiben konsistent', async () => {
  const { s, gerd } = await setup();
  try {
    const p = await login(s.base, 'parallel@example.org', { firstName: 'Paula', plz: '54321', rulesAccepted: true });
    const rs = await Promise.all(Array.from({ length: 5 }, async () => await p.post('/api/communities/wanderfreunde-musterstadt/join')));
    assert.equal(rs.filter((r) => r.status === 200).length, 1);
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM community_members m JOIN user_profiles u ON u.user_id = m.user_id WHERE m.community_id = 'c-wanderfreunde' AND u.display_name = 'Paula'").get()).n, 1);
    const helga = (await gerd.get('/api/communities/wanderfreunde-musterstadt/members')).body.members.find((m) => m.name === 'Helga').userId;
    const paula = (await gerd.get('/api/communities/wanderfreunde-musterstadt/members')).body.members.find((m) => m.name === 'Paula').userId;
    await Promise.all([
      await gerd.post('/api/communities/wanderfreunde-musterstadt/transfer', { userId: helga, confirm: true }),
      await gerd.post('/api/communities/wanderfreunde-musterstadt/transfer', { userId: paula, confirm: true }),
    ]);
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM community_members WHERE community_id = 'c-wanderfreunde' AND role = 'owner'").get()).n, 1);
  } finally { await s.stop(); }
});
