// API-Tests Gemeindebereich: Anlegen durch das Team, Inhaber-Einladung, Profil und Veröffentlichung, Rollen je Gemeinde,
// Mandantentrennung und manipulierte IDs, Organisationen (Anfrage/Einladung), Mitteilungen mit Benachrichtigung,
// Folgen ohne Personendaten, Veranstaltungen über das bestehende Modul, Bild-Uploads, Entdecken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, crc32 } from 'node:zlib';
import { start, client, login } from './helpers.js';

const put = (c, path, body) => c.raw('PUT', path, body);
const patch = (c, path, body) => c.raw('PATCH', path, body);
const person = async (s, name) => await login(s.base, `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 7)}@example.org`, { firstName: name, plz: '54321', rulesAccepted: true });
const EVENT = (over = {}) => ({
  kind: 'municipal', title: 'Neujahrsempfang im Rathaus', description: 'Die Stadt lädt alle Einwohnerinnen und Einwohner zum Neujahrsempfang mit Musik ein.',
  category: 'kultur', cover: 'noten', date: '2026-12-29', start: '11:00', end: '13:00', place: { name: 'Rathaus, Festsaal', address: 'Marktplatz 1, 54321 Musterstadt', district: 'Altstadt' },
  publicVenue: true, accessibility: 'Aufzug vorhanden.', visibility: 'public', seats: null, pricing: 'free', ...over,
});
const POST = (over = {}) => ({ category: 'information', title: 'Neue Öffnungszeiten', body: 'Das Bürgerbüro hat ab Januar auch donnerstags bis 18 Uhr geöffnet.', ...over });

async function setup() {
  const s = await start();
  const anon = client(s.base);
  const petra = await login(s.base, 'kultur@example.org');      // Inhaberin Musterstadt (zugleich Konto des Kulturbüros)
  const lena = await login(s.base, 'redaktion@example.org');    // Redaktion Musterstadt
  const bernd = await login(s.base, 'rathaus@example.org');     // Inhaber Beispielhausen
  const monika = await login(s.base, 'monika@example.org');     // Einwohnerin, folgt Musterstadt
  const gerd = await login(s.base, 'gerd@example.org');         // Organisation p1 (verknüpft mit Musterstadt)
  const sabine = await login(s.base, 'sabine@example.org');     // Organisation p2 (nicht verknüpft)
  const team = await login(s.base, 'team@example.org');
  return { s, anon, petra, lena, bernd, monika, gerd, sabine, team };
}

// ---------- Bilder für Upload-Tests ----------
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}
function png(w = 32, h = 32, extra = []) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 0x7f); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), ...extra, chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function jpegWithExif() {
  const seg = (m, data) => { const l = Buffer.alloc(2); l.writeUInt16BE(data.length + 2); return Buffer.concat([Buffer.from([0xff, m]), l, data]); };
  const sof = Buffer.from([8, 0, 40, 0, 50, 1, 1, 0x11, 0]); // 8 Bit, Höhe 40, Breite 50, 1 Komponente
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')), seg(0xe1, Buffer.from('Exif\0\0GPS 50.1N 8.6E', 'latin1')),
    seg(0xfe, Buffer.from('Kommentar mit Namen', 'latin1')), seg(0xc0, sof), seg(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), Buffer.from([0x12, 0x34, 0xff, 0xd9])]);
}
const upload = async (s, c, path, type, data) => {
  const res = await fetch(s.base + path, { method: 'POST', headers: { 'Content-Type': type, Cookie: c.cookie }, body: data });
  let body = null; try { body = await res.json(); } catch { /* leer */ }
  return { status: res.status, body };
};

test('Öffentlich: veröffentlichte Gemeinden mit Profil, Organisationen, Mitteilungen, Veranstaltungen – ohne interne Daten', async () => {
  const { s, anon } = await setup();
  try {
    const list = await anon.get('/api/municipalities');
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.municipalities.map((m) => m.slug).sort(), ['beispielhausen', 'musterstadt']);
    const m = await anon.get('/api/municipalities/musterstadt');
    assert.equal(m.status, 200);
    assert.equal(m.body.municipality.name, 'Musterstadt');
    assert.ok(m.body.municipality.contactEmail.endsWith('.example'));
    assert.ok(m.body.organizations.some((o) => o.id === 'p1'), 'verknüpfte Organisation erscheint');
    assert.ok(!m.body.organizations.some((o) => o.id === 'p9'), 'nur angefragte Organisation erscheint nicht');
    assert.ok(m.body.events.some((e) => e.id === 'e-lichter'));
    assert.ok(!m.body.events.some((e) => e.id === 'e-lesung'), 'eingereichte Veranstaltung ist nicht öffentlich');
    assert.ok(m.body.posts.every((p) => p.status === 'published'));
    const raw = JSON.stringify(m.body);
    for (const secret of ['po-seed-3', 'redaktion@', 'kultur@', 'u-kultur', 'u-redaktion', 'responsible', 'Leitung Kulturbüro', 'Inhaberin']) assert.ok(!raw.includes(secret), `kein ${secret}`);
    // Folgende sieht niemand namentlich – nur die Anzahl
    assert.equal(typeof m.body.municipality.followerCount, 'number');
    assert.ok(!raw.includes('Monika'));
    // Interne Endpunkte ohne Anmeldung
    for (const p of ['/api/municipalities/musterstadt/dashboard', '/api/municipalities/musterstadt/posts', '/api/municipalities/musterstadt/organizations', '/api/municipalities/musterstadt/staff', '/api/municipalities/musterstadt/log']) {
      assert.equal((await anon.get(p)).status, 401, p);
    }
  } finally { await s.stop(); }
});

test('Ablauf: Team legt Gemeinde an, Inhaber übernimmt per Link, vervollständigt und veröffentlicht das Profil', async () => {
  const { s, anon, team, monika, gerd } = await setup();
  try {
    assert.equal((await monika.post('/api/team/municipalities', { name: 'Neustadt' })).status, 403);
    assert.equal((await gerd.get('/api/team/municipalities')).status, 403);
    const bad = await team.post('/api/team/municipalities', { name: 'X' });
    assert.equal(bad.status, 422);
    assert.equal((await team.post('/api/team/municipalities', { name: 'Musterstadt', slug: 'musterstadt' })).body.fields.slug, 'Diese Kennung ist schon vergeben.');
    const created = await team.post('/api/team/municipalities', { name: 'Neustadt am See', region: 'Landkreis Beispiel' });
    assert.equal(created.status, 200);
    const { slug } = created.body.municipality; const token = created.body.ownerInvite.token;
    assert.equal(slug, 'neustadt-am-see');
    // Entwurf ist nicht öffentlich
    assert.equal((await anon.get(`/api/municipalities/${slug}`)).status, 404);
    assert.ok(!(await anon.get('/api/municipalities')).body.municipalities.some((m) => m.slug === slug));
    // Team kann den Link nicht selbst einlösen; nur der Hash ist gespeichert
    assert.equal((await team.post(`/api/staff-invites/${token}/accept`)).status, 403);
    assert.ok(!JSON.stringify(await s.db.prepare('SELECT * FROM tenant_staff_invites').all()).includes(token));
    const owner = await person(s, 'Ines');
    assert.equal((await anon.get(`/api/staff-invites/${token}`)).body.invite.roleLabel, 'Inhaber/in');
    const acc = await owner.post(`/api/staff-invites/${token}/accept`);
    assert.equal(acc.status, 200); assert.equal(acc.body.role, 'owner');
    assert.equal((await (await person(s, 'Zweit')).post(`/api/staff-invites/${token}/accept`)).status, 404, 'Link nur einmal verwendbar');
    // Veröffentlichen erst mit vollständigem Profil
    const early = await owner.post(`/api/municipalities/${slug}/publish`);
    assert.equal(early.status, 422); assert.ok(early.body.fields.description && early.body.fields.address && early.body.fields.contactEmail);
    const badProfile = await patch(owner, `/api/municipalities/${slug}`, { website: 'http://neustadt.example', contactEmail: 'kein', description: 'Mehr unter www.neustadt.example' });
    assert.equal(badProfile.status, 422);
    assert.ok(badProfile.body.fields.website && badProfile.body.fields.contactEmail && badProfile.body.fields.description);
    const ok = await patch(owner, `/api/municipalities/${slug}`, { description: 'Neustadt am See ist eine erfundene Gemeinde mit Strandbad, Kulturhaus und vielen Vereinen.', address: 'Seeweg 2, 54400 Neustadt am See', contactEmail: 'info@neustadt.example', website: 'https://www.neustadt.example' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal((await owner.post(`/api/municipalities/${slug}/publish`)).status, 200);
    const pub = await anon.get(`/api/municipalities/${slug}`);
    assert.equal(pub.status, 200); assert.equal(pub.body.municipality.website, 'https://www.neustadt.example');
    // Veröffentlichtes Profil darf nicht durch Bearbeiten unvollständig werden
    assert.equal((await patch(owner, `/api/municipalities/${slug}`, { description: 'kurz' })).status, 422);
    // Verlauf ist vollständig und unveränderlich
    const log = await owner.get(`/api/municipalities/${slug}/log`);
    assert.deepEqual(log.body.log.map((l) => l.action).reverse(), ['created', 'owner_invite_created', 'staff_joined', 'profile_changed', 'published']);
    await assert.rejects(async () => await s.db.prepare("UPDATE tenant_log SET detail = 'x'").run(), /nicht geändert/);
    await assert.rejects(async () => await s.db.prepare('DELETE FROM tenant_log').run(), /nicht gelöscht/);
    // Team kann pausieren: Seite verschwindet, Inhaber wird benachrichtigt
    const tid = created.body.municipality.id;
    assert.equal((await team.post(`/api/team/municipalities/${tid}/pause`, { reason: 'kurz' })).status, 422);
    assert.equal((await team.post(`/api/team/municipalities/${tid}/pause`, { reason: 'Prüfung einer Beschwerde über das Profil.' })).status, 200);
    assert.equal((await anon.get(`/api/municipalities/${slug}`)).status, 404);
    assert.equal((await owner.get(`/api/municipalities/${slug}/dashboard`)).status, 404, 'pausierte Gemeinde: keine Verwaltung');
    assert.ok((await owner.get('/api/me/notifications')).body.notifications.some((n) => n.title.includes('pausiert')));
    assert.equal((await team.post(`/api/team/municipalities/${tid}/resume`)).status, 200);
    assert.equal((await anon.get(`/api/municipalities/${slug}`)).status, 200);
  } finally { await s.stop(); }
});

test('Mandantentrennung: fremde Gemeinde, manipulierte IDs und fremde Rollen ergeben nie Daten', async () => {
  const { s, petra, bernd, lena, monika, gerd } = await setup();
  try {
    // Bernd (Beispielhausen) an Musterstadt
    for (const p of ['dashboard', 'posts', 'organizations', 'staff', 'log', 'events', 'profile']) assert.equal((await bernd.get(`/api/municipalities/musterstadt/${p}`)).status, 404, p);
    assert.equal((await patch(bernd, '/api/municipalities/musterstadt', { name: 'Übernommen' })).status, 404);
    assert.equal((await bernd.post('/api/municipalities/musterstadt/publish')).status, 404);
    assert.equal((await bernd.post('/api/municipalities/musterstadt/posts', POST())).status, 404);
    // Manipulierte IDs: Musterstadt-Mitteilung über den eigenen Pfad
    assert.equal((await put(bernd, '/api/municipalities/beispielhausen/posts/po-seed-1', POST())).status, 404);
    assert.equal((await bernd.post('/api/municipalities/beispielhausen/posts/po-seed-3/publish')).status, 404);
    assert.equal((await bernd.post('/api/municipalities/beispielhausen/posts/po-seed-1/archive')).status, 404);
    assert.equal((await bernd.post('/api/municipalities/beispielhausen/organizations/l-seed-6/accept')).status, 404);
    assert.equal((await bernd.post('/api/municipalities/beispielhausen/staff/u-redaktion/remove')).status, 404);
    assert.equal((await bernd.post('/api/municipalities/beispielhausen/staff/u-kultur/role', { role: 'editor' })).status, 404);
    // Fremder Entwurf auch über den öffentlichen Pfad nicht lesbar
    assert.equal((await bernd.get('/api/municipalities/musterstadt/posts/po-seed-3')).status, 404);
    assert.equal((await petra.get('/api/municipalities/beispielhausen/posts/po-seed-b2')).status, 404);
    assert.equal((await petra.get('/api/municipalities/musterstadt/posts/po-seed-b2')).status, 404);
    // Veranstaltungen der anderen Gemeinde
    assert.equal((await put(bernd, '/api/events/e-lichter', EVENT())).status, 404);
    assert.equal((await bernd.post('/api/events/e-lichter/cancel', { reason: 'Fremde Absage versucht.' })).status, 404);
    assert.equal((await bernd.get('/api/events/e-lichter/participants')).status, 404);
    assert.equal((await petra.post('/api/events/e-dorffest/cancel', { reason: 'Fremde Absage versucht.' })).status, 404);
    assert.equal((await bernd.post('/api/events', EVENT({ organizer: { type: 'provider', id: 'p-kultur' } }))).status, 403);
    // Personen und Organisationen ohne Rolle
    for (const c of [monika, gerd]) {
      assert.equal((await c.get('/api/municipalities/musterstadt/dashboard')).status, 404);
      assert.equal((await c.post('/api/municipalities/musterstadt/organizations/invite', { providerId: 'p2' })).status, 404);
    }
    // Rollen gelten nur in der eigenen Gemeinde – Lena ist Redaktion in Musterstadt, nicht in Beispielhausen
    assert.equal((await lena.get('/api/municipalities/beispielhausen/dashboard')).status, 404);
    assert.equal((await lena.get('/api/municipalities/musterstadt/dashboard')).status, 200);
    // Bernd erhält seine eigenen Daten
    const own = await bernd.get('/api/municipalities/beispielhausen/posts');
    assert.deepEqual(own.body.posts.map((p) => p.id).sort(), ['po-seed-b1', 'po-seed-b2']);
  } finally { await s.stop(); }
});

test('Rollen: Redaktion bereitet vor, Verwaltung veröffentlicht, nur Inhaber/in verwaltet Profil und Mitarbeitende', async () => {
  const { s, petra, lena, anon } = await setup();
  try {
    // Redaktion: Mitteilungsentwurf ja, veröffentlichen nein, Profil nein, Organisationen nein, Mitarbeitende nein
    const draft = await lena.post('/api/municipalities/musterstadt/posts', POST());
    assert.equal(draft.status, 200);
    assert.equal((await lena.post(`/api/municipalities/musterstadt/posts/${draft.body.post.id}/publish`)).status, 403);
    assert.equal((await put(lena, '/api/municipalities/musterstadt/posts/po-seed-1', POST())).status, 403, 'veröffentlichte Mitteilung ändert nur die Verwaltung');
    assert.equal((await patch(lena, '/api/municipalities/musterstadt', { name: 'X-Stadt' })).status, 403);
    assert.equal((await lena.get('/api/municipalities/musterstadt/organizations')).status, 403);
    assert.equal((await lena.get('/api/municipalities/musterstadt/staff')).status, 403);
    assert.equal((await lena.post('/api/municipalities/musterstadt/staff/invites', { role: 'owner' })).status, 403);
    // Redaktion: Veranstaltung vorbereiten ja; einreichen, Teilnehmende, Absagen nein
    const ctxs = (await lena.get('/api/me/event-contexts')).body.contexts;
    const ctx = ctxs.find((c) => c.id === 'p-kultur');
    assert.ok(ctx && ctx.kinds.includes('municipal'), 'Redaktion bekommt den Kontext der Gemeinde');
    const ev = await lena.post('/api/events', EVENT({ organizer: { type: 'provider', id: 'p-kultur' } }));
    assert.equal(ev.status, 200);
    assert.equal(ev.body.event.me.manageRole, 'prepare');
    assert.equal((await put(lena, `/api/events/${ev.body.event.id}`, EVENT({ title: 'Neujahrsempfang (überarbeitet)' }))).status, 200);
    assert.equal((await lena.post(`/api/events/${ev.body.event.id}/submit`)).status, 403);
    assert.equal((await lena.get('/api/events/e-lichter/participants')).status, 404);
    assert.equal((await lena.post('/api/events/e-lichter/cancel', { reason: 'Redaktion versucht abzusagen.' })).status, 403);
    // Inhaberin reicht ein → Team gibt frei → Inhaberin veröffentlicht (bestehender Prüfablauf)
    assert.equal((await petra.post(`/api/events/${ev.body.event.id}/submit`)).status, 200);
    const team = await login(s.base, 'team@example.org');
    assert.equal((await team.post(`/api/team/events/${ev.body.event.id}/approve`)).status, 200);
    assert.equal((await petra.post(`/api/events/${ev.body.event.id}/publish`)).status, 200);
    assert.ok((await anon.get('/api/municipalities/musterstadt')).body.events.some((e) => e.id === ev.body.event.id), 'erscheint auf der Gemeindeseite');
    // Mitarbeitende: Einladung als Redaktion, Rolle ändern, letzte Inhaberin bleibt
    const inv = await petra.post('/api/municipalities/musterstadt/staff/invites', { role: 'editor', label: 'Praktikum' });
    const tom = await person(s, 'Tom');
    assert.equal((await tom.post(`/api/staff-invites/${inv.body.invite.token}/accept`)).status, 200);
    const staff = (await petra.get('/api/municipalities/musterstadt/staff')).body;
    const tomId = staff.staff.find((x) => x.name === 'Tom').id;
    assert.ok(!JSON.stringify(staff).includes('@'), 'keine Kontaktdaten der Mitarbeitenden');
    assert.equal((await petra.post(`/api/municipalities/musterstadt/staff/${tomId}/role`, { role: 'admin' })).status, 200);
    assert.equal((await tom.get('/api/municipalities/musterstadt/organizations')).status, 200, 'Verwaltung darf Organisationen');
    assert.equal((await tom.post(`/api/municipalities/musterstadt/staff/${tomId}/role`, { role: 'owner' })).status, 403, 'keine Selbstbeförderung');
    const petraId = staff.staff.find((x) => x.me).id;
    assert.equal((await petra.post(`/api/municipalities/musterstadt/staff/${petraId}/role`, { role: 'editor' })).status, 409, 'letzte Inhaberin');
    assert.equal((await petra.post(`/api/municipalities/musterstadt/staff/${petraId}/remove`)).status, 409);
    assert.equal((await tom.post(`/api/municipalities/musterstadt/staff/${tomId}/remove`)).status, 200, 'selbst austreten');
    assert.equal((await tom.get('/api/municipalities/musterstadt/dashboard')).status, 404);
    // Widerrufener Link
    const inv2 = await petra.post('/api/municipalities/musterstadt/staff/invites', { role: 'admin' });
    assert.equal((await petra.post(`/api/municipalities/musterstadt/staff/invites/${inv2.body.invite.id}/revoke`)).status, 200);
    assert.equal((await tom.post(`/api/staff-invites/${inv2.body.invite.token}/accept`)).status, 404);
  } finally { await s.stop(); }
});

test('Organisationen: Anfrage, Annahme, Ablehnung, Einladung, Beenden – ohne Verwaltungsrechte', async () => {
  const { s, petra, gerd, sabine, anon, bernd } = await setup();
  try {
    // Sabine (Stadtteilzentrum p2) fragt Musterstadt an
    const st = await sabine.get('/api/me/organization/municipalities');
    assert.equal(st.status, 200);
    assert.ok(st.body.municipalities.some((m) => m.slug === 'musterstadt' && !m.linked));
    assert.equal((await sabine.post('/api/me/organization/municipalities/t-musterstadt/request', { message: 'Mehr unter www.stz.example' })).status, 422);
    assert.equal((await sabine.post('/api/me/organization/municipalities/t-musterstadt/request', { message: 'Wir möchten im Netzwerk der Stadt erscheinen.' })).status, 200);
    assert.equal((await sabine.post('/api/me/organization/municipalities/t-musterstadt/request', {})).status, 409, 'keine doppelte Anfrage');
    // Gemeinde wird benachrichtigt und nimmt an
    assert.ok((await petra.get('/api/me/notifications')).body.notifications.some((n) => n.kind === 'org_link' && n.title.includes('Stadtteilzentrum')));
    const links = (await petra.get('/api/municipalities/musterstadt/organizations')).body.links;
    const req = links.find((l) => l.organization.id === 'p2' && l.status === 'requested');
    assert.ok(!JSON.stringify(links).includes('responsible') && !JSON.stringify(links).includes('Sabine'), 'keine internen Daten der Organisation');
    assert.equal((await sabine.post(`/api/me/organization/links/${req.id}/accept`)).status, 409, 'Organisation kann eigene Anfrage nicht selbst annehmen');
    assert.equal((await petra.post(`/api/municipalities/musterstadt/organizations/${req.id}/accept`)).status, 200);
    assert.ok((await anon.get('/api/municipalities/musterstadt')).body.organizations.some((o) => o.id === 'p2'), 'erscheint auf der Gemeindeseite');
    assert.ok((await sabine.get('/api/me/notifications')).body.notifications.some((n) => n.title.includes('angenommen')));
    // Verknüpfung gibt keine Rechte: Gemeinde kann keine Veranstaltung der Organisation verwalten und umgekehrt
    const gerdEv = await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, title: 'Vereinsfest' });
    assert.equal((await put(petra, `/api/events/${gerdEv.body.event.id}`, { title: 'Übernommen' })).status, 404);
    assert.equal((await gerd.get('/api/municipalities/musterstadt/dashboard')).status, 404);
    // Ablehnen einer Anfrage (Radfreunde p9)
    assert.equal((await petra.post('/api/municipalities/musterstadt/organizations/l-seed-6/decline', { reason: 'Bitte zuerst das Profil vervollständigen.' })).status, 200);
    assert.ok(!(await anon.get('/api/municipalities/musterstadt')).body.organizations.some((o) => o.id === 'p9'));
    // Einladung: Gemeinde lädt ein, Organisation nimmt an oder lehnt ab
    const search = await petra.get('/api/municipalities/musterstadt/organization-search?q=garten');
    assert.ok(search.body.organizations.some((o) => o.id === 'p4' && !o.linked));
    assert.ok(!search.body.organizations.some((o) => o.kind === 'Kommune'));
    assert.equal((await petra.post('/api/municipalities/musterstadt/organizations/invite', { providerId: 'p10' })).status, 404, 'ungeprüfte Organisation');
    assert.equal((await petra.post('/api/municipalities/musterstadt/organizations/invite', { providerId: 'p-beispielhausen' })).status, 404, 'Gemeinde-Konto');
    assert.equal((await petra.post('/api/municipalities/musterstadt/organizations/invite', { providerId: 'p1' })).status, 409, 'schon verknüpft');
    // Gerd (p1) beendet die bestehende Verknüpfung selbst
    const gerdLinks = (await gerd.get('/api/me/organization/municipalities')).body.links;
    const l1 = gerdLinks.find((l) => l.municipality.slug === 'musterstadt' && l.status === 'accepted');
    assert.equal((await gerd.post(`/api/me/organization/links/${l1.id}/end`, { reason: 'Vorstand hat entschieden.' })).status, 200);
    assert.ok(!(await anon.get('/api/municipalities/musterstadt')).body.organizations.some((o) => o.id === 'p1'));
    // Danach kann neu eingeladen werden; Gerd lehnt ab
    const inv = await petra.post('/api/municipalities/musterstadt/organizations/invite', { providerId: 'p1', message: 'Kommen Sie gern zurück.' });
    assert.equal(inv.status, 200);
    assert.equal((await gerd.post(`/api/me/organization/links/${inv.body.link.id}/decline`)).status, 200);
    // Fremde Organisation kann Links anderer nicht ändern; Gemeinde-Konto nutzt den Organisationsbereich nicht
    assert.equal((await sabine.post(`/api/me/organization/links/${l1.id}/end`)).status, 404);
    assert.equal((await petra.get('/api/me/organization/municipalities')).status, 403);
    assert.equal((await bernd.get('/api/me/organization/municipalities')).status, 403);
  } finally { await s.stop(); }
});

test('Folgen und Mitteilungen: Benachrichtigung über das Postfach, Gemeinde sieht nur die Anzahl', async () => {
  const { s, petra, monika, anon, bernd } = await setup();
  try {
    const ida = await person(s, 'Ida');
    assert.equal((await anon.post('/api/municipalities/musterstadt/follow')).status, 401);
    const f = await ida.post('/api/municipalities/musterstadt/follow');
    assert.equal(f.status, 200); assert.equal(f.body.followerCount, 2);
    assert.equal((await ida.post('/api/municipalities/musterstadt/follow')).body.followerCount, 2, 'doppelt folgen zählt nicht doppelt');
    // Dashboard: Anzahl ja, Namen nein
    const dash = await petra.get('/api/municipalities/musterstadt/dashboard');
    assert.equal(dash.body.stats.followers, 2);
    assert.ok(!JSON.stringify(dash.body).includes('Ida') && !JSON.stringify(dash.body).includes('Monika'));
    // Mitteilung anlegen, mit Veranstaltung verknüpfen, veröffentlichen
    assert.equal((await petra.post('/api/municipalities/musterstadt/posts', POST({ eventId: 'e-dorffest' }))).status, 422, 'Veranstaltung einer anderen Gemeinde');
    assert.equal((await petra.post('/api/municipalities/musterstadt/posts', POST({ body: 'Überweisen Sie vorab per PayPal.' }))).status, 422);
    const p = await petra.post('/api/municipalities/musterstadt/posts', POST({ eventId: 'e-lichter' }));
    assert.equal(p.status, 200);
    assert.ok(!(await anon.get('/api/municipalities/musterstadt')).body.posts.some((x) => x.id === p.body.post.id), 'Entwurf nicht öffentlich');
    const pub = await petra.post(`/api/municipalities/musterstadt/posts/${p.body.post.id}/publish`);
    assert.equal(pub.status, 200); assert.equal(pub.body.notified, 2);
    assert.equal((await petra.post(`/api/municipalities/musterstadt/posts/${p.body.post.id}/publish`)).status, 409);
    for (const c of [ida, monika]) {
      const n = (await c.get('/api/me/notifications')).body.notifications.find((x) => x.kind === 'municipal_post');
      assert.ok(n && n.title === 'Musterstadt: Neue Öffnungszeiten' && n.link.includes(p.body.post.id));
    }
    assert.ok(!(await bernd.get('/api/me/notifications')).body.notifications.some((x) => x.kind === 'municipal_post'), 'Nicht-Folgende bekommen nichts');
    // Persönlicher Bereich
    const mine = await ida.get('/api/me/municipalities');
    assert.ok(mine.body.following.some((m) => m.slug === 'musterstadt'));
    assert.ok(mine.body.posts.some((x) => x.id === p.body.post.id && x.event?.id === 'e-lichter'));
    // Öffentlich lesbar; nach dem Archivieren nicht mehr
    assert.equal((await anon.get(`/api/municipalities/musterstadt/posts/${p.body.post.id}`)).status, 200);
    assert.equal((await petra.post(`/api/municipalities/musterstadt/posts/${p.body.post.id}/archive`)).status, 200);
    assert.equal((await anon.get(`/api/municipalities/musterstadt/posts/${p.body.post.id}`)).status, 404);
    // Entfolgen
    assert.equal((await ida.post('/api/municipalities/musterstadt/unfollow')).body.followerCount, 1);
    // Nicht veröffentlichte Gemeinde: kein Folgen, keine Mitteilungen
    const team = await login(s.base, 'team@example.org');
    const neu = await team.post('/api/team/municipalities', { name: 'Entwurfshausen' });
    assert.equal((await ida.post(`/api/municipalities/${neu.body.municipality.slug}/follow`)).status, 404);
  } finally { await s.stop(); }
});

test('Veranstaltungen: Zuordnung zu einer Community nur mit Zustimmung (eigene Administration, gleiche Gemeinde)', async () => {
  const { s, petra, gerd } = await setup();
  try {
    // Petra verwaltet keine Community → Zuordnung abgelehnt
    const ev = await petra.post('/api/events', EVENT({ organizer: { type: 'provider', id: 'p-kultur' }, communityId: 'c-wanderfreunde' }));
    assert.equal(ev.status, 422); assert.ok(ev.body.fields.communityId);
    // Gerd ist Eigentümer der Wanderfreunde und Verantwortlicher von p1 (gleiche Gemeinde) → erlaubt
    const ctx = (await gerd.get('/api/me/event-contexts')).body.contexts.find((c) => c.id === 'p1');
    assert.ok(ctx.communities.some((c) => c.id === 'c-wanderfreunde'));
    assert.ok(!ctx.communities.some((c) => c.id === 'c-chor'), 'private Community nicht zuordenbar');
    const ok = await gerd.post('/api/events', { ...EVENT({ kind: 'club', organizer: { type: 'provider', id: 'p1' } }), communityId: 'c-wanderfreunde' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.event.community.slug, 'wanderfreunde-musterstadt');
    assert.equal((await put(gerd, `/api/events/${ok.body.event.id}`, { ...EVENT(), communityId: '' })).body.event.community, null, 'Zuordnung lösen');
  } finally { await s.stop(); }
});

test('Bilder: nur echtes PNG/JPEG, Größe begrenzt, Metadaten entfernt, Sichtbarkeit wie die Gemeinde', async () => {
  const { s, petra, lena, bernd, anon } = await setup();
  try {
    const base = '/api/municipalities/musterstadt/media';
    const meta = chunk('tEXt', Buffer.from('GPS\x0050.1N 8.6E Wohnung', 'latin1'));
    const ok = await upload(s, petra, `${base}/logo`, 'image/png', png(64, 64, [meta]));
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const img = await fetch(s.base + ok.body.url);
    assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png');
    assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
    assert.match(img.headers.get('content-security-policy'), /default-src 'none'/);
    const bytes = Buffer.from(await img.arrayBuffer());
    assert.ok(!bytes.includes(Buffer.from('Wohnung')), 'Textblock mit Ortsangabe entfernt');
    assert.ok((await anon.get('/api/municipalities/musterstadt')).body.municipality.logo === ok.body.url);
    // JPEG: EXIF und Kommentar werden entfernt
    const jpg = await upload(s, petra, `${base}/cover`, 'image/jpeg', jpegWithExif());
    assert.equal(jpg.status, 200, JSON.stringify(jpg.body));
    const jb = Buffer.from(await (await fetch(s.base + jpg.body.url)).arrayBuffer());
    assert.ok(!jb.includes(Buffer.from('Exif')) && !jb.includes(Buffer.from('GPS')) && !jb.includes(Buffer.from('Kommentar')));
    assert.ok(jb.includes(Buffer.from('JFIF')));
    // Abgelehnt: falscher Typ, Inhalt passt nicht, SVG, zu groß, kaputt, Redaktion, fremde Gemeinde
    assert.equal((await upload(s, petra, `${base}/logo`, 'image/svg+xml', Buffer.from('<svg onload="alert(1)"/>'))).status, 415);
    assert.equal((await upload(s, petra, `${base}/logo`, 'image/jpeg', png())).status, 422);
    assert.equal((await upload(s, petra, `${base}/logo`, 'image/png', Buffer.from('<html><script>alert(1)</script></html>'))).status, 422);
    assert.equal((await upload(s, petra, `${base}/logo`, 'image/png', Buffer.concat([png(), Buffer.alloc(2 * 1024 * 1024)]))).status, 413);
    assert.equal((await upload(s, petra, `${base}/logo`, 'image/png', png(8, 8))).status, 422, 'zu klein');
    const big = png(32, 32); big.writeUInt32BE(9000, 16);
    assert.equal((await upload(s, petra, `${base}/logo`, 'image/png', big)).status, 422, 'Maße zu groß');
    assert.equal((await upload(s, lena, `${base}/logo`, 'image/png', png())).status, 403);
    assert.equal((await upload(s, bernd, `${base}/logo`, 'image/png', png())).status, 404);
    assert.equal((await upload(s, petra, `${base}/banner`, 'image/png', png())).status, 404);
    // Ersetztes Bild ist weg; Bild einer unveröffentlichten Gemeinde ist nicht öffentlich
    const ok2 = await upload(s, petra, `${base}/logo`, 'image/png', png(48, 48));
    assert.equal((await fetch(s.base + ok.body.url)).status, 404);
    assert.equal((await petra.post('/api/municipalities/musterstadt/unpublish')).status, 200);
    assert.equal((await fetch(s.base + ok2.body.url)).status, 404);
    assert.equal((await fetch(s.base + ok2.body.url, { headers: { Cookie: petra.cookie } })).status, 200);
    assert.equal((await fetch(s.base + ok2.body.url, { headers: { Cookie: bernd.cookie } })).status, 404);
  } finally { await s.stop(); }
});

test('Entdecken: Gemeinden, Organisationen, Communities, Veranstaltungen und Mitteilungen – gefiltert nach Ort und Kategorie', async () => {
  const { s, anon } = await setup();
  try {
    const all = (await anon.get('/api/discover')).body;
    assert.ok(all.municipalities.length === 2 && all.organizations.length && all.communities.length && all.events.length && all.posts.length);
    assert.ok(!all.organizations.some((o) => o.kind === 'Kommune' || !o.verified));
    assert.ok(!all.communities.some((c) => c.slug === 'vorstand-nachbarschaftshilfe' || c.slug === 'offener-chor-suedstadt'), 'keine privaten oder versteckten Communities');
    assert.ok(!all.posts.some((p) => p.status !== 'published'));
    assert.ok(!JSON.stringify(all).includes('Interner Entwurf'));
    const bh = (await anon.get('/api/discover?ort=beispielhausen')).body;
    assert.deepEqual(bh.municipalities.map((m) => m.slug), ['beispielhausen']);
    assert.deepEqual(bh.events.map((e) => e.id), ['e-dorffest']);
    assert.ok(bh.posts.every((p) => p.tenant.slug === 'beispielhausen'));
    assert.equal(bh.organizations.length, 0);
    const ms = (await anon.get('/api/discover?ort=musterstadt&typ=organisationen')).body;
    assert.ok(ms.organizations.some((o) => o.kind === 'Unternehmen') && ms.organizations.some((o) => o.kind === 'Kultureinrichtung'));
    assert.equal(ms.events, undefined);
    const cat = (await anon.get('/api/discover?kategorie=natur')).body;
    assert.ok(cat.communities.every((c) => c.category === 'natur'));
    assert.equal(cat.organizations, undefined, 'Organisationen haben keine Themenkategorie');
    assert.ok((await anon.get('/api/discover?q=winterfeuer')).body.events.some((e) => e.id === 'e-dorffest'));
  } finally { await s.stop(); }
});
