// API-Tests Organisationssystem: Antrag und Prüfung durch das Team, öffentliches Profil ohne interne Daten,
// mehrere Verantwortliche mit Rollen, Einladungslinks, Vorschläge der Redaktion, Übernahme-Anfragen,
// Übertragung, Deaktivieren, Gemeinden und Communities verknüpfen, Veranstaltungen über das bestehende Modul,
// Bilder, Verlauf – und Gegenproben mit fremden Organisationen, manipulierten IDs und falschen Rollen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, crc32 } from 'node:zlib';
import { start, client, login } from './helpers.js';

const put = (c, path, body) => c.raw('PUT', path, body);
const patch = (c, path, body) => c.raw('PATCH', path, body);
const person = async (s, name) => await login(s.base, `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 7)}@example.org`, { firstName: name, plz: '54321', rulesAccepted: true });
const APPLY = (over = {}) => ({
  name: 'Sportfreunde Testfeld', kind: 'Verein', district: 'Nordviertel', address: 'Sportplatz am Feld, 54321 Musterstadt', website: 'https://sportfreunde.example', contactEmail: 'info@sportfreunde.example',
  description: 'Wir sind ein kleiner Sportverein mit Lauftreff, Gymnastik und einer Kindergruppe. Neue sind jederzeit willkommen.',
  position: 'Vorsitzende', note: 'Eingetragen im Vereinsregister, Rückruf über die Nummer der Geschäftsstelle möglich.', ...over,
});
const EVENT = (over = {}) => ({
  kind: 'public', title: 'Lauftreff für Einsteiger', description: 'Wir laufen gemeinsam eine ruhige Runde von fünf Kilometern. Niemand wird zurückgelassen, Tempo nach Absprache.',
  category: 'sport', cover: 'park', date: '2026-12-20', start: '10:00', end: '11:30', place: { name: 'Sportplatz am Feld', address: 'Sportplatz am Feld, 54321 Musterstadt', district: 'Nordviertel' },
  publicVenue: true, accessibility: 'Ebener Weg, Toilette im Vereinsheim.', visibility: 'public', seats: 20, pricing: 'free', ...over,
});

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}
function png(w = 32, h = 32) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 0x40); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const upload = async (s, c, path, type, data) => {
  const res = await fetch(s.base + path, { method: 'POST', headers: { 'Content-Type': type, ...(c?.cookie ? { Cookie: c.cookie } : {}) }, body: data });
  let body = null; try { body = await res.json(); } catch { /* leer */ }
  return { status: res.status, body };
};

async function setup() {
  const s = await start();
  const anon = client(s.base);
  const gerd = await login(s.base, 'gerd@example.org');     // Inhaber Wanderfreunde (p1), altes Gruppenkonto
  const tom = await login(s.base, 'tom@example.org');       // Redaktion Wanderfreunde
  const ines = await login(s.base, 'ines@example.org');     // Inhaberin Buchhandlung (p12), Personenkonto
  const sabine = await login(s.base, 'sabine@example.org'); // Inhaberin Stadtteilzentrum (p2) – fremde Organisation
  const monika = await login(s.base, 'monika@example.org'); // Einwohnerin ohne Organisation
  const petra = await login(s.base, 'kultur@example.org');  // Inhaberin Musterstadt
  const team = await login(s.base, 'team@example.org');
  return { s, anon, gerd, tom, ines, sabine, monika, petra, team };
}
/** Antrag stellen und vom Team annehmen lassen; gibt Kennung und Konto zurück */
async function newOrg(s, team, over = {}) {
  const owner = await person(s, 'Vera');
  const a = await owner.post('/api/organizations/apply', APPLY(over));
  assert.equal(a.status, 200, JSON.stringify(a.body));
  const r = await team.post(`/api/team/org-applications/${a.body.application.id}/approve`, { reason: 'Vereinsregister eingesehen, Rückruf erfolgt.' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { owner, slug: r.body.slug };
}

test('Öffentliches Profil: nur veröffentlichte, geprüfte Organisationen; keine internen Angaben', async () => {
  const { s, anon, monika } = await setup();
  try {
    const list = await anon.get('/api/organizations');
    assert.equal(list.status, 200);
    const slugs = list.body.organizations.map((o) => o.slug);
    assert.ok(slugs.includes('wanderfreunde-musterstadt-e-v') && slugs.includes('buchhandlung-am-markt'));
    assert.ok(!list.body.organizations.some((o) => o.kind === 'Kommune'), 'offizielle Gemeindekonten erscheinen nicht');
    const p10 = (await s.db.prepare("SELECT slug FROM providers WHERE id = 'p10'").get()).slug; // nicht geprüft
    assert.ok(!slugs.includes(p10));
    assert.equal((await anon.get(`/api/organizations/${p10}`)).status, 404);
    assert.equal((await anon.get('/api/organizations/p-kultur')).status, 404, 'Gemeindekonto ist kein Organisationsprofil');

    const prof = await anon.get('/api/organizations/wanderfreunde-musterstadt-e-v');
    assert.equal(prof.status, 200);
    const o = prof.body.organization;
    assert.equal(o.name, 'Wanderfreunde Musterstadt e. V.');
    assert.equal(o.verification.verified, true);
    assert.match(o.verification.text, /von Hand geprüft/);
    assert.ok(o.extra.some((x) => x.key === 'founded'));
    const text = JSON.stringify(prof.body);
    for (const secret of ['Vereinsregister eingesehen', 'gerd@example.org', 'u-gerd', 'u-tom', 'responsible', 'reference', 'Rückruf beim Vorstand', 'Gerd Albers']) assert.ok(!text.includes(secret), `öffentlich sichtbar: ${secret}`);
    assert.equal(prof.body.me.role, null);
    assert.ok(prof.body.municipalities.some((m) => m.slug === 'musterstadt'));
    // Angemeldete Person ohne Rolle darf anfragen
    assert.equal((await monika.get('/api/organizations/wanderfreunde-musterstadt-e-v')).body.me.canClaim, true);
    // Filter nach Art und Ort
    const vereine = (await anon.get('/api/organizations?art=Verein')).body.organizations;
    assert.ok(vereine.length && vereine.every((x) => x.kind === 'Verein'));
    const disc = (await anon.get('/api/discover?typ=organisationen&art=Unternehmen')).body.organizations;
    assert.ok(disc.length && disc.every((x) => x.kind === 'Unternehmen') && disc.some((x) => x.slug === 'buchhandlung-am-markt'));
  } finally { await s.stop(); }
});

test('Antrag → Prüfung durch das Team → Inhaber/in → Profil ergänzen → veröffentlichen', async () => {
  const { s, anon, team, monika } = await setup();
  try {
    const applicant = await person(s, 'Vera');
    // Unvollständig
    const badApp = await applicant.post('/api/organizations/apply', APPLY({ description: 'kurz', note: '', kind: 'Kommune' }));
    assert.equal(badApp.status, 422);
    for (const k of ['description', 'note', 'kind']) assert.ok(badApp.body.fields[k], k);
    // Gibt es schon öffentlich → Hinweis auf Übernahme
    const twin = await applicant.post('/api/organizations/apply', APPLY({ name: 'Buchhandlung am Markt', kind: 'Unternehmen' }));
    assert.equal(twin.status, 409); assert.equal(twin.body.fields.slug, 'buchhandlung-am-markt');
    const a = await applicant.post('/api/organizations/apply', APPLY());
    assert.equal(a.status, 200);
    const id = a.body.application.id;
    // Antragstellerin sieht den Stand, andere nicht
    assert.equal((await applicant.get('/api/me/organizations')).body.applications[0].statusLabel, 'In Prüfung');
    assert.ok(!(await monika.get('/api/me/organizations')).body.applications.some((x) => x.id === id));
    // Nur das Team entscheidet
    assert.equal((await monika.post(`/api/team/org-applications/${id}/approve`, { reason: 'Ich gebe mich selbst frei.' })).status, 403);
    assert.equal((await anon.post(`/api/team/org-applications/${id}/approve`, { reason: 'Anonym freigeben.' })).status, 401);
    const teamList = (await team.get('/api/team/organizations')).body;
    assert.ok(teamList.applications.some((x) => x.id === id && x.data.note.includes('Vereinsregister')));
    assert.equal((await team.post(`/api/team/org-applications/${id}/approve`, { reason: 'kurz' })).status, 422, 'Notiz zur Prüfung ist Pflicht');
    const ok = await team.post(`/api/team/org-applications/${id}/approve`, { reason: 'Vereinsregister eingesehen, Rückruf erfolgt.' });
    assert.equal(ok.status, 200);
    const slug = ok.body.slug;
    assert.equal(slug, 'sportfreunde-testfeld');
    assert.equal((await team.post(`/api/team/org-applications/${id}/approve`, { reason: 'Noch einmal freigeben.' })).status, 404, 'nicht doppelt');
    // Neue Organisation ist geprüft, aber noch nicht öffentlich
    assert.equal((await anon.get(`/api/organizations/${slug}`)).status, 404);
    const dash = await applicant.get(`/api/organizations/${slug}/dashboard`);
    assert.equal(dash.status, 200); assert.equal(dash.body.role, 'owner'); assert.equal(dash.body.organization.publication, 'draft');
    assert.equal(dash.body.stats.profileViews, null, 'Profilaufrufe werden nicht gemessen');
    const notes = (await applicant.get('/api/me/notifications')).body.notifications;
    assert.ok(notes.some((n) => /Antrag angenommen/.test(n.title)));
    // Profil ergänzen (mit Zusatzangaben der Art) und veröffentlichen
    const pr = await patch(applicant, `/api/organizations/${slug}`, { contactPhone: '01234 99 88', extra: { founded: '1995', joining: 'Probetraining jederzeit.' } });
    assert.equal(pr.status, 200); assert.equal(pr.body.applied, true);
    assert.equal((await patch(applicant, `/api/organizations/${slug}`, { extra: { founded: 'neunzehnhundert' } })).status, 422);
    assert.equal((await patch(applicant, `/api/organizations/${slug}`, { website: 'http://unsicher.example' })).status, 422);
    assert.equal((await patch(applicant, `/api/organizations/${slug}`, { description: 'Überweisen Sie bitte vorab auf IBAN DE12 3456 7890 1234 5678 90' })).status, 422);
    assert.equal((await applicant.post(`/api/organizations/${slug}/publish`)).status, 200);
    const pub = await anon.get(`/api/organizations/${slug}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.organization.contactPhone, '01234 99 88');
    assert.ok(!JSON.stringify(pub.body).includes('Rückruf erfolgt'), 'Prüfnotiz des Teams bleibt intern');
    assert.ok((await anon.get('/api/organizations?q=sportfreunde')).body.organizations.some((o) => o.slug === slug));
    // Eine veröffentlichte Organisation darf nicht unvollständig werden
    assert.equal((await patch(applicant, `/api/organizations/${slug}`, { description: '' })).status, 422);
    // Team nimmt die Prüfung zurück → nicht mehr öffentlich, Veröffentlichen gesperrt
    assert.equal((await team.post(`/api/team/organizations/${slug}/unverify`, { reason: 'Angaben haben sich als falsch herausgestellt.' })).status, 200);
    assert.equal((await anon.get(`/api/organizations/${slug}`)).status, 404);
    const re = await applicant.post(`/api/organizations/${slug}/publish`);
    assert.equal(re.status, 422); assert.ok(re.body.fields.verified);
    // Abgelehnter Antrag mit Begründung
    const b = await applicant.post('/api/organizations/apply', APPLY({ name: 'Zweiter Testverein' }));
    assert.equal((await team.post(`/api/team/org-applications/${b.body.application.id}/reject`, { reason: 'Angaben ließen sich nicht prüfen.' })).status, 200);
    const mine = (await applicant.get('/api/me/organizations')).body.applications.find((x) => x.id === b.body.application.id);
    assert.equal(mine.status, 'rejected'); assert.match(mine.reason, /nicht prüfen/);
  } finally { await s.stop(); }
});

test('Mitarbeitende: Einladungslinks, Rollen, Vorschläge der Redaktion, freigegebene Aufgaben, letzte Inhaberin', async () => {
  const { s, gerd, tom, monika, sabine } = await setup();
  try {
    const slug = 'wanderfreunde-musterstadt-e-v';
    // Redaktion: Profil nur als Vorschlag, keine Verwaltung
    const d = await patch(tom, `/api/organizations/${slug}`, { description: 'Wir wandern jede Woche gemeinsam rund um den Stadtwald und machen einmal im Monat eine längere Tour.' });
    assert.equal(d.status, 200); assert.equal(d.body.applied, false);
    assert.doesNotMatch((await client(s.base).get(`/api/organizations/${slug}`)).body.organization.description, /längere Tour/, 'noch nicht übernommen');
    for (const [m, p] of [['post', 'publish'], ['post', 'unpublish'], ['get', 'staff'], ['get', 'log'], ['get', 'municipalities'], ['post', 'staff/invites'], ['post', 'draft/apply']]) {
      assert.equal((await tom[m](`/api/organizations/${slug}/${p}`, m === 'post' ? { role: 'editor' } : undefined)).status, 403, `Redaktion: ${p}`);
    }
    assert.equal((await upload(s, tom, `/api/organizations/${slug}/media/logo`, 'image/png', png())).status, 403);
    // Verwaltung übernimmt den Vorschlag
    const prof = await gerd.get(`/api/organizations/${slug}/profile`);
    assert.match(prof.body.profile.draft.values.description, /längere Tour/); assert.equal(prof.body.profile.draft.by, 'Tom');
    assert.equal((await gerd.post(`/api/organizations/${slug}/draft/apply`)).status, 200);
    assert.match((await client(s.base).get(`/api/organizations/${slug}`)).body.organization.description, /längere Tour/);
    assert.ok((await tom.get('/api/me/notifications')).body.notifications.some((n) => /übernommen/.test(n.title)));

    // Einladung als Mitarbeit mit freigegebener Aufgabe „Veranstaltungen vorbereiten“
    const inv = await gerd.post(`/api/organizations/${slug}/staff/invites`, { role: 'member', permissions: ['events', 'unbekannt'], label: 'Kassenwart' });
    assert.equal(inv.status, 200);
    const token = inv.body.invite.token;
    const peek = await client(s.base).get(`/api/org-invites/${token}`);
    assert.equal(peek.body.invite.roleLabel, 'Mitarbeit'); assert.deepEqual(peek.body.invite.permissions, ['Veranstaltungen als Entwurf vorbereiten']);
    assert.ok(!JSON.stringify(peek.body).includes('gerd'), 'Einladung verrät keine Personen');
    const kai = await person(s, 'Kai');
    assert.equal((await client(s.base).post(`/api/org-invites/${token}/accept`)).status, 401);
    assert.equal((await kai.post(`/api/org-invites/${token}/accept`)).status, 200);
    assert.equal((await monika.post(`/api/org-invites/${token}/accept`)).status, 404, 'Link nur einmal verwendbar');
    // Mitarbeit mit Aufgabe: darf Veranstaltungen vorbereiten (Kontext „prepare“), aber kein Profil
    const ctx = (await kai.get('/api/me/event-contexts')).body.contexts.find((c) => c.id === 'p1');
    assert.equal(ctx?.level, 'prepare');
    assert.equal((await patch(kai, `/api/organizations/${slug}`, { description: 'Mitarbeit ändert das Profil ohne Freigabe.' })).status, 403);
    // Ohne Aufgabe: kein Kontext
    const staff = (await gerd.get(`/api/organizations/${slug}/staff`)).body;
    const kaiId = staff.staff.find((m) => m.name === 'Kai').id;
    assert.deepEqual(staff.staff.find((m) => m.name === 'Kai').permissions, ['events']);
    assert.ok(!JSON.stringify(staff).includes('@example.org'), 'keine Kontaktdaten der Mitarbeitenden');
    assert.equal((await gerd.post(`/api/organizations/${slug}/staff/${kaiId}/role`, { role: 'member', permissions: [] })).status, 200);
    assert.ok(!(await kai.get('/api/me/event-contexts')).body.contexts.some((c) => c.id === 'p1'));

    // Verwaltung lädt nur ein, wenn freigegeben – und nie Verwaltung oder Inhaber/in
    assert.equal((await gerd.post(`/api/organizations/${slug}/staff/${kaiId}/role`, { role: 'admin' })).status, 200);
    assert.equal((await kai.post(`/api/organizations/${slug}/staff/invites`, { role: 'editor' })).status, 403);
    assert.equal((await kai.post(`/api/organizations/${slug}/settings`, { adminsCanInvite: true })).status, 403, 'Einstellung nur Inhaber/in');
    assert.equal((await gerd.post(`/api/organizations/${slug}/settings`, { adminsCanInvite: true })).status, 200);
    assert.equal((await kai.post(`/api/organizations/${slug}/staff/invites`, { role: 'editor' })).status, 200);
    assert.equal((await kai.post(`/api/organizations/${slug}/staff/invites`, { role: 'admin' })).status, 403);
    assert.equal((await kai.post(`/api/organizations/${slug}/staff/invites`, { role: 'owner' })).status, 403);
    // Rollen ändern nur Inhaber/in
    assert.equal((await kai.post(`/api/organizations/${slug}/staff/${kaiId}/role`, { role: 'owner' })).status, 403);
    // Widerrufen; widerrufener Link gilt nicht
    const inv2 = await gerd.post(`/api/organizations/${slug}/staff/invites`, { role: 'editor' });
    assert.equal((await gerd.post(`/api/organizations/${slug}/staff/invites/${inv2.body.invite.id}/revoke`)).status, 200);
    assert.equal((await monika.post(`/api/org-invites/${inv2.body.invite.token}/accept`)).status, 404);
    // Letzte Inhaberin / letzter Inhaber
    const gerdId = (await s.db.prepare("SELECT id FROM users WHERE contact = 'gerd@example.org'").get()).id;
    assert.equal((await gerd.post(`/api/organizations/${slug}/staff/${gerdId}/role`, { role: 'admin' })).status, 409);
    assert.equal((await gerd.post(`/api/organizations/${slug}/staff/${gerdId}/remove`)).status, 409);
    // Fremde Organisation: alles 404 (keine Auskunft)
    for (const p of ['dashboard', 'profile', 'staff', 'log', 'events', 'municipalities', 'communities']) assert.equal((await sabine.get(`/api/organizations/${slug}/${p}`)).status, 404, p);
    assert.equal((await patch(sabine, `/api/organizations/${slug}`, { description: 'Fremde Organisation ändert das Profil der Wanderfreunde.' })).status, 404);
    assert.equal((await sabine.post(`/api/organizations/${slug}/staff/invites/${inv.body.invite.id}/revoke`)).status, 404);
    assert.equal((await sabine.post(`/api/organizations/${slug}/staff/${kaiId}/remove`)).status, 404);
    // Manipulierte ID: Einladung von p1 über die eigene Organisation widerrufen
    const p2slug = (await s.db.prepare("SELECT slug FROM providers WHERE id = 'p2'").get()).slug;
    const inv3 = await gerd.post(`/api/organizations/${slug}/staff/invites`, { role: 'editor' });
    assert.equal((await sabine.post(`/api/organizations/${p2slug}/staff/invites/${inv3.body.invite.id}/revoke`)).status, 404);
  } finally { await s.stop(); }
});

test('Übertragung, Austritt und altes Gruppenkonto: Zugang endet überall', async () => {
  const { s, gerd, tom } = await setup();
  try {
    const slug = 'wanderfreunde-musterstadt-e-v';
    const ids = Object.fromEntries((await s.db.prepare("SELECT id, first_name FROM users WHERE contact IN ('gerd@example.org', 'tom@example.org')").all()).map((r) => [r.first_name, r.id]));
    assert.equal((await gerd.post(`/api/organizations/${slug}/transfer`, { userId: ids.Tom, confirm: 'falsch' })).status, 422);
    assert.equal((await tom.post(`/api/organizations/${slug}/transfer`, { userId: ids.Tom, confirm: 'x' })).status, 403);
    const name = (await s.db.prepare("SELECT name FROM providers WHERE id = 'p1'").get()).name;
    assert.equal((await gerd.post(`/api/organizations/${slug}/transfer`, { userId: ids.Tom, confirm: name })).status, 200);
    assert.equal((await tom.get(`/api/organizations/${slug}/dashboard`)).body.role, 'owner');
    assert.equal((await gerd.get(`/api/organizations/${slug}/dashboard`)).body.role, 'admin');
    // Neue Inhaberin entfernt den früheren Inhaber; das alte Gruppenkonto verliert auch den Anbieterbereich
    assert.equal((await gerd.get('/api/provider/activities')).status, 200);
    assert.equal((await tom.post(`/api/organizations/${slug}/staff/${ids.Gerd}/remove`)).status, 200);
    assert.equal((await gerd.get(`/api/organizations/${slug}/dashboard`)).status, 404);
    assert.equal((await gerd.get('/api/provider/activities')).status, 403);
    assert.equal((await s.db.prepare('SELECT role FROM users WHERE id = ?').get(ids.Gerd)).role, 'person');
    const log = (await tom.get(`/api/organizations/${slug}/log`)).body.log;
    assert.ok(['ownership_transferred', 'staff_removed'].every((a) => log.some((l) => l.action === a)));
    // Verlauf ist nicht änderbar
    await assert.rejects(async () => await s.db.prepare('DELETE FROM org_log').run(), /nicht gelöscht/);
    await assert.rejects(async () => await s.db.prepare("UPDATE org_log SET detail = 'x'").run(), /nicht geändert/);
  } finally { await s.stop(); }
});

test('Übernahme-Anfragen: Inhaber/in entscheidet; ohne Verantwortliche entscheidet das Team', async () => {
  const { s, ines, monika, team, sabine, anon } = await setup();
  try {
    assert.equal((await monika.post('/api/organizations/buchhandlung-am-markt/claim', { position: 'x', note: 'kurz' })).status, 422);
    const c = await monika.post('/api/organizations/buchhandlung-am-markt/claim', { position: 'Mitarbeiterin im Laden', note: 'Ich organisiere die Lesungen und würde sie gern hier eintragen.' });
    assert.equal(c.status, 200); assert.equal(c.body.application.decidedBy, 'owner');
    assert.equal((await monika.post('/api/organizations/buchhandlung-am-markt/claim', { position: 'Mitarbeiterin', note: 'Noch einmal angefragt, ohne Entscheidung.' })).status, 409);
    assert.equal((await anon.post('/api/organizations/buchhandlung-am-markt/claim', {})).status, 401);
    // Das Team entscheidet hier nicht (Inhaberin vorhanden)
    assert.ok(!(await team.get('/api/team/organizations')).body.applications.some((a) => a.id === c.body.application.id));
    assert.equal((await team.post(`/api/team/org-applications/${c.body.application.id}/approve`, { reason: 'Team will hier entscheiden.' })).status, 404);
    // Fremde Organisation kann nicht entscheiden
    assert.equal((await sabine.post(`/api/organizations/buchhandlung-am-markt/claims/${c.body.application.id}/approve`, { role: 'owner' })).status, 404);
    const staff = (await ines.get('/api/organizations/buchhandlung-am-markt/staff')).body;
    assert.equal(staff.claims.length, 1); assert.equal(staff.claims[0].position, 'Mitarbeiterin im Laden');
    assert.equal((await ines.post(`/api/organizations/buchhandlung-am-markt/claims/${c.body.application.id}/approve`, { role: 'editor' })).status, 200);
    assert.equal((await monika.get('/api/organizations/buchhandlung-am-markt/dashboard')).body.role, 'editor');
    // Profil ohne Verantwortliche (p3): das Team entscheidet
    const p3 = (await s.db.prepare("SELECT slug FROM providers WHERE id = 'p3'").get()).slug;
    const vera = await person(s, 'Vera');
    const c2 = await vera.post(`/api/organizations/${p3}/claim`, { position: 'Leitung der Bibliothek', note: 'Ich leite die Bibliothek seit 2019, Rückruf über die Zentrale möglich.' });
    assert.equal(c2.body.application.decidedBy, 'team');
    assert.ok((await team.get('/api/team/organizations')).body.applications.some((a) => a.id === c2.body.application.id));
    assert.equal((await team.post(`/api/team/org-applications/${c2.body.application.id}/approve`, { reason: 'Rückruf über die Zentrale der Bibliothek.' })).status, 200);
    assert.equal((await vera.get(`/api/organizations/${p3}/dashboard`)).body.role, 'owner');
  } finally { await s.stop(); }
});

test('Gemeinden und Communities verknüpfen; Veranstaltungen zuordnen und auf dem Profil zeigen', async () => {
  const { s, anon, team, petra, gerd, tom } = await setup();
  try {
    const { owner, slug } = await newOrg(s, team);
    await owner.post(`/api/organizations/${slug}/publish`);
    const pid = (await s.db.prepare('SELECT id FROM providers WHERE slug = ?').get(slug)).id;
    // Gemeinde anfragen → Gemeinde nimmt an
    const req = await owner.post(`/api/organizations/${slug}/municipalities/musterstadt/request`, { message: 'Wir würden gern im Netzwerk erscheinen.' });
    assert.equal(req.status, 200);
    assert.equal((await owner.post(`/api/organizations/${slug}/municipalities/musterstadt/request`, {})).status, 409);
    const lid = (await petra.get('/api/municipalities/musterstadt/organizations')).body.links.find((l) => l.organization?.id === pid || l.provider?.id === pid || JSON.stringify(l).includes(pid))?.id;
    assert.ok(lid, 'Anfrage bei der Gemeinde sichtbar');
    assert.equal((await petra.post(`/api/municipalities/musterstadt/organizations/${lid}/accept`)).status, 200);
    assert.ok((await owner.get('/api/me/notifications')).body.notifications.some((n) => /angenommen/.test(n.title)));
    // Gegenprobe: ein Gemeinde-Konto darf beim Bearbeiten die eigene Gemeinde mitschicken (Assistent sendet tenantId immer mit)
    const ke = await petra.post('/api/events', { organizer: { type: 'provider', id: 'p-kultur' }, ...EVENT({ kind: 'municipal' }) });
    assert.equal(ke.status, 200, JSON.stringify(ke.body));
    assert.equal((await put(petra, `/api/events/${ke.body.event.id}`, { ...EVENT({ kind: 'municipal', tenantId: 't-musterstadt' }) })).status, 200, 'Gemeinde kann ihre Veranstaltung nicht bearbeiten');
    const muni = await anon.get('/api/municipalities/musterstadt');
    assert.ok(JSON.stringify(muni.body).includes(slug), 'Organisation erscheint mit Profil-Link auf der Gemeindeseite');
    // Die Verknüpfung gibt der Gemeinde keine Rechte an der Organisation
    assert.equal((await petra.get(`/api/organizations/${slug}/dashboard`)).status, 404);
    assert.equal((await petra.get(`/api/organizations/${slug}/staff`)).status, 404);

    // Community: ohne Zustimmung keine Zuordnung
    const ctx = (await owner.get('/api/me/event-contexts')).body.contexts.find((c) => c.id === pid);
    assert.equal(ctx.level, 'full');
    assert.ok(ctx.municipalities.some((m) => m.id === 't-musterstadt'));
    assert.ok(!ctx.communities.some((c) => c.id === 'c-wanderfreunde'));
    const ev = await owner.post('/api/events', { organizer: { type: 'provider', id: pid }, ...EVENT({ communityId: 'c-wanderfreunde' }) });
    assert.equal(ev.status, 422); assert.ok(ev.body.fields.communityId);
    assert.equal((await owner.post('/api/events', { organizer: { type: 'provider', id: pid }, ...EVENT({ tenantId: 't-beispielhausen' }) })).status, 422, 'nicht verknüpfte Gemeinde');
    const cl = await owner.post(`/api/organizations/${slug}/communities/wanderfreunde-musterstadt/request`, { message: 'Unser Lauftreff passt gut zu euren Wanderungen.' });
    assert.equal(cl.status, 200);
    // Nur Administration der Community entscheidet
    assert.equal((await tom.post(`/api/communities/wanderfreunde-musterstadt/org-links/${cl.body.link.id}/accept`)).status, 404);
    assert.equal((await owner.post(`/api/communities/wanderfreunde-musterstadt/org-links/${cl.body.link.id}/accept`)).status, 404);
    const links = (await gerd.get('/api/communities/wanderfreunde-musterstadt/org-links')).body.links;
    assert.ok(links.some((l) => l.id === cl.body.link.id && l.status === 'requested'));
    assert.equal((await gerd.post(`/api/communities/wanderfreunde-musterstadt/org-links/${cl.body.link.id}/accept`)).status, 200);
    // Jetzt zuordenbar
    const ok = await owner.post('/api/events', { organizer: { type: 'provider', id: pid }, ...EVENT({ communityId: 'c-wanderfreunde', tenantId: 't-musterstadt' }) });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const eid = ok.body.event.id;
    assert.equal((await s.db.prepare('SELECT community_id, tenant_id FROM activities WHERE id = ?').get(eid)).community_id, 'c-wanderfreunde');
    // Einreichen → Team gibt frei → veröffentlichen → erscheint auf dem Profil und bei der Gemeinde
    assert.equal((await owner.post(`/api/events/${eid}/submit`)).status, 200);
    assert.equal((await team.post(`/api/team/events/${eid}/approve`)).status, 200);
    assert.equal((await owner.post(`/api/events/${eid}/publish`)).status, 200);
    const prof = (await anon.get(`/api/organizations/${slug}`)).body;
    assert.ok(prof.events.some((e) => e.id === eid));
    assert.ok(prof.communities.some((c) => c.slug === 'wanderfreunde-musterstadt'));
    assert.ok(prof.municipalities.some((m) => m.slug === 'musterstadt'));
    assert.ok((await anon.get('/api/events?tenant=musterstadt')).body.events.some((e) => e.id === eid));
    const detail = (await anon.get(`/api/events/${eid}`)).body.event;
    assert.equal(detail.organizer.slug, slug, 'Veranstaltung verlinkt das Profil');
    // Verlauf der Organisation enthält Veranstaltungsänderungen
    const log = (await owner.get(`/api/organizations/${slug}/log`)).body.log;
    assert.ok(log.some((l) => l.area === 'veranstaltung' && /veröffentlicht/.test(l.label)));
    assert.ok(log.some((l) => l.action === 'community_accept'));
    // Deaktivieren gesperrt, solange kommende Veranstaltungen laufen
    const name = (await s.db.prepare('SELECT name FROM providers WHERE id = ?').get(pid)).name;
    assert.equal((await owner.post(`/api/organizations/${slug}/deactivate`, { confirm: name })).status, 409);
    assert.equal((await owner.post(`/api/events/${eid}/cancel`, { reason: 'Platz ist wegen Frost gesperrt.' })).status, 200);
    assert.equal((await owner.post(`/api/organizations/${slug}/deactivate`, { confirm: name })).status, 200);
    assert.equal((await anon.get(`/api/organizations/${slug}`)).status, 404);
    assert.ok(!(await owner.get('/api/me/event-contexts')).body.contexts.some((c) => c.id === pid), 'deaktiviert: keine neuen Veranstaltungen');
    assert.equal((await patch(owner, `/api/organizations/${slug}`, { district: 'Altstadt' })).status, 409);
    assert.equal((await owner.post(`/api/organizations/${slug}/reactivate`)).status, 200);
    assert.equal((await anon.get(`/api/organizations/${slug}`)).status, 200);
    // Community beendet die Verknüpfung → Zuordnung entfällt
    assert.equal((await gerd.post(`/api/communities/wanderfreunde-musterstadt/org-links/${cl.body.link.id}/end`)).status, 200);
    assert.equal((await s.db.prepare('SELECT community_id FROM activities WHERE id = ?').get(eid)).community_id, null);
  } finally { await s.stop(); }
});

test('Redaktion: Veranstaltungen nur als Entwurf; Bilder nur Verwaltung; Rechte nur serverseitig', async () => {
  const { s, gerd, tom, sabine, anon, monika } = await setup();
  try {
    const slug = 'wanderfreunde-musterstadt-e-v';
    const draft = await tom.post('/api/events', { organizer: { type: 'provider', id: 'p1' }, ...EVENT({ kind: 'club' }) });
    assert.equal(draft.status, 200);
    const eid = draft.body.event.id;
    assert.equal((await tom.post(`/api/events/${eid}/submit`)).status, 403, 'Redaktion reicht nicht ein');
    assert.equal((await gerd.post(`/api/events/${eid}/submit`)).status, 200);
    assert.equal((await sabine.get(`/api/events/${eid}`)).status, 404, 'fremde Organisation sieht den Entwurf nicht');
    assert.equal((await put(sabine, `/api/events/${eid}`, EVENT({ title: 'Übernommen' }))).status, 404);
    assert.equal((await sabine.post('/api/events', { organizer: { type: 'provider', id: 'p1' }, ...EVENT() })).status, 403, 'Kontext gehört nicht zur Person');
    // Bilder
    const up = await upload(s, gerd, `/api/organizations/${slug}/media/logo`, 'image/png', png(48, 48));
    assert.equal(up.status, 200);
    assert.equal((await fetch(s.base + up.body.url)).status, 200, 'Logo einer öffentlichen Organisation ist öffentlich');
    assert.equal((await upload(s, gerd, `/api/organizations/${slug}/media/logo`, 'image/png', Buffer.from('<svg onload=alert(1)>'))).status, 422);
    assert.equal((await upload(s, sabine, `/api/organizations/${slug}/media/cover`, 'image/png', png())).status, 404);
    assert.equal((await upload(s, null, `/api/organizations/${slug}/media/cover`, 'image/png', png())).status, 401);
    assert.equal((await gerd.post(`/api/organizations/${slug}/unpublish`)).status, 200);
    assert.equal((await fetch(s.base + up.body.url)).status, 404, 'nach Zurücknehmen nicht mehr öffentlich');
    // Personen und Gruppen erreichen keine Team-Endpunkte; Anonyme nichts Geschütztes
    for (const c of [monika, gerd, tom]) {
      assert.equal((await c.get('/api/team/organizations')).status, 403);
      assert.equal((await c.post('/api/team/organizations/p1/verify', { reason: 'Ich prüfe mich selbst.' })).status, 403);
    }
    for (const p of [`/api/organizations/${slug}/dashboard`, '/api/me/organizations', '/api/team/organizations']) assert.equal((await anon.get(p)).status, 401, p);
    assert.equal((await anon.post('/api/organizations/apply', APPLY())).status, 401);
  } finally { await s.stop(); }
});
