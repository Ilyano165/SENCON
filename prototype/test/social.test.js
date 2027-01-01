// API-Tests Community- und Social-System: Beiträge nur in Communities (Schema, API), Feeds, private Inhalte,
// Kommentare mit einer Antwortebene, Likes ohne Doppelzählung, Speichern, Teilen, Aufrufe, Rollen und
// Veröffentlichungsrechte, Vorab-Freigabe, Stummschalten, Bilder, Meldungen mit Moderation vor Ort und Team,
// offizielle Gemeinde-Communities, direkte Einladungen, Aufbewahrung – mit Gegenproben für fremde Zugriffe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, crc32 } from 'node:zlib';
import { start, client, login } from './helpers.js';

const patch = (c, path, body) => c.raw('PATCH', path, body);
const WF = 'c-wanderfreunde';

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
const upload = async (s, c, path, data = png(), type = 'image/png') => {
  const res = await fetch(s.base + path, { method: 'POST', headers: { 'Content-Type': type, ...(c?.cookie ? { Cookie: c.cookie } : {}) }, body: data });
  let body = null; try { body = await res.json(); } catch { /* leer */ }
  return { status: res.status, body };
};
const fetchStatus = async (s, c, path) => (await fetch(s.base + path, { headers: c?.cookie ? { Cookie: c.cookie } : {} })).status;

async function setup() {
  const s = await start();
  const anon = client(s.base);
  const [gerd, helga, erika, hanne, werner, monika, sabine, team] = await Promise.all([
    await login(s.base, 'gerd@example.org'),      // Eigentümer Wanderfreunde (öffentlich, offen)
    await login(s.base, 'helga@example.org'),     // Administration Wanderfreunde
    await login(s.base, 'erika@example.org'),     // Moderation Wanderfreunde, Mitglied im Chor
    await login(s.base, 'hanne@example.org'),     // Mitglied Wanderfreunde
    await login(s.base, 'werner@example.org'),    // Mitglied Wanderfreunde, Chor, Schach
    await login(s.base, 'monika@example.org'),    // nur im Chor (privat)
    await login(s.base, 'sabine@example.org'),    // Eigentümerin Chor und versteckter Vorstand
    await login(s.base, 'team@example.org'),
  ]);
  return { s, anon, gerd, helga, erika, hanne, werner, monika, sabine, team };
}
const post = async (c, cid, body) => await c.post(`/api/communities/${cid}/posts`, body);

test('Kein Beitrag ohne Community: Datenbank, Trigger und API erzwingen die Zuordnung', async () => {
  const { s, hanne } = await setup();
  try {
    const ts = '2026-12-07T10:00:00.000Z';
    await assert.rejects(async () => await s.db.prepare("INSERT INTO community_posts (id, community_id, author_id, body, created_at, updated_at) VALUES ('x1', NULL, 'u-monika', 'Hallo', ?, ?)").run(ts, ts), /not-null constraint/);
    await assert.rejects(async () => await s.db.prepare("INSERT INTO community_posts (id, community_id, author_id, body, created_at, updated_at) VALUES ('x2', 'gibt-es-nicht', 'u-monika', 'Hallo', ?, ?)").run(ts, ts), /foreign key constraint/);
    await assert.rejects(async () => await s.db.prepare("INSERT INTO community_posts (id, author_id, body, created_at, updated_at) VALUES ('x3', 'u-monika', 'Hallo', ?, ?)").run(ts, ts), /not-null constraint/);
    // Ein Beitrag kann nicht in eine andere Community verschoben werden
    await assert.rejects(async () => await s.db.prepare("UPDATE community_posts SET community_id = 'c-chor' WHERE id = 'post-seed-1'").run(), /bleibt in seiner Community/);
    // Kommentare müssen zur Community des Beitrags passen; nur eine Antwortebene
    await assert.rejects(async () => await s.db.prepare("INSERT INTO post_comments (id, post_id, community_id, author_id, body, created_at) VALUES ('k1', 'post-seed-1', 'c-chor', 'u-monika', 'x', ?)").run(ts), /passt nicht/);
    await s.db.prepare("INSERT INTO post_comments (id, post_id, community_id, parent_id, author_id, body, created_at) VALUES ('k2', 'post-seed-1', ?, 'cm-seed-1', 'u-monika', 'Antwort', ?)").run(WF, ts);
    await assert.rejects(async () => await s.db.prepare("INSERT INTO post_comments (id, post_id, community_id, parent_id, author_id, body, created_at) VALUES ('k3', 'post-seed-1', ?, 'k2', 'u-monika', 'x', ?)").run(WF, ts), /passt nicht/);
    // Leere veröffentlichte Beiträge verbietet die Datenbank
    await assert.rejects(async () => await s.db.prepare("INSERT INTO community_posts (id, community_id, author_id, body, created_at, updated_at) VALUES ('x4', ?, 'u-monika', '  ', ?, ?)").run(WF, ts, ts), /check constraint/);
    // Die API kennt keinen Weg ohne Community
    for (const path of ['/api/posts', '/api/feed', '/api/me/posts']) assert.ok([404, 405].includes((await hanne.post(path, { body: 'Ohne Community' })).status), path);
  } finally { await s.stop(); }
});

test('Beitrag veröffentlichen: Rechte, Prüfung der Eingaben, Spam-Schutz, Verweise auf Veranstaltungen und Angebote', async () => {
  const { s, anon, hanne, monika } = await setup();
  try {
    assert.equal((await post(anon, WF, { body: 'Hallo' })).status, 401);
    assert.equal((await post(monika, WF, { body: 'Ich bin kein Mitglied, möchte aber posten.' })).status, 403);
    const empty = await post(hanne, WF, { body: '   ' });
    assert.equal(empty.status, 422); assert.ok(empty.body.fields.body);
    const link = await post(hanne, WF, { body: 'Mehr dazu unter www.wanderkarte.de bitte anschauen' });
    assert.equal(link.status, 422); assert.match(link.body.fields.body, /Link/);
    assert.equal((await post(hanne, WF, { body: 'Karte', linkUrl: 'http://unsicher.example' })).status, 422);
    assert.equal((await post(hanne, WF, { body: 'Karte', linkUrl: 'javascript:alert(1)' })).status, 422);
    const ok = await post(hanne, WF, { title: 'Wanderkarte', body: 'Hier ist die Karte für Sonntag, wir treffen uns am Parkplatz.', linkUrl: 'https://karte.example/route' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.post.status, 'published'); assert.equal(ok.body.post.community.id, WF); assert.equal(ok.body.post.author.isMe, true);
    assert.equal(ok.body.post.author.id, undefined, 'keine Konto-ID in Antworten');
    const dup = await post(hanne, WF, { body: 'Hier ist die Karte für Sonntag, wir treffen uns am Parkplatz.' });
    assert.equal(dup.status, 409);

    // Veranstaltungen: öffentliche und Termine dieser Community ja, private Einladungen und fremde Community-Termine nie
    assert.equal((await post(hanne, WF, { body: 'Kommt alle mit!', eventId: 'e-lichter' })).status, 200);
    assert.equal((await post(hanne, WF, { body: 'Unser Termin mit Punsch', eventId: 'e-gluehwein' })).status, 200);
    await s.db.prepare("UPDATE activities SET visibility = 'invite', kind = 'private' WHERE id = 'e-lesung'").run();
    await s.db.prepare("UPDATE activities SET status = 'published' WHERE id = 'e-lesung'").run();
    const priv = await post(hanne, WF, { body: 'Geheime Party', eventId: 'e-lesung' });
    assert.equal(priv.status, 422); assert.ok(priv.body.fields.eventId);
    const werner = await login(s.base, 'werner@example.org');
    assert.equal((await post(werner, 'c-schach', { body: 'Termin der Wanderfreunde', eventId: 'e-gluehwein' })).status, 422, 'Community-Termin nicht in fremder Community');
  } finally { await s.stop(); }
});

test('Angebote nur durch die Organisation und nur in betriebenen oder verbundenen Communities', async () => {
  const { s, hanne } = await setup();
  try {
    const ines = await login(s.base, 'ines@example.org');
    assert.equal((await ines.post(`/api/communities/${WF}/join`)).status, 200);
    const notLinked = await post(ines, WF, { body: 'Unsere Aktion', offerId: 'of-seed-1' });
    assert.equal(notLinked.status, 422); assert.match(notLinked.body.fields.offerId, /verbunden/);
    await s.db.prepare("INSERT INTO org_community_links (id, provider_id, community_id, status, created_at, updated_at) VALUES ('ol-t', 'p12', ?, 'accepted', '2026-12-01', '2026-12-01')").run(WF);
    assert.equal((await post(hanne, WF, { body: 'Ich teile ein fremdes Angebot', offerId: 'of-seed-1' })).status, 422, 'nur die Organisation selbst');
    assert.equal((await post(ines, WF, { body: 'Entwurf teilen', offerId: 'of-seed-3' })).status, 422, 'Entwürfe nie');
    const ok = await post(ines, WF, { body: 'Vorlesewochen in der Buchhandlung', offerId: 'of-seed-1' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.post.offer.title, 'Vorlesewochen: Kinderbücher günstiger');
    assert.equal(ok.body.post.offer.createdBy, undefined);
    // Kein doppelter Datensatz: das Angebot wird nur verlinkt
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM org_offers WHERE title LIKE 'Vorlesewochen%'").get()).n, 1);
    // Wird das Angebot beendet, zeigt der Beitrag es nicht mehr an
    await s.db.prepare("UPDATE org_offers SET status = 'archived' WHERE id = 'of-seed-1'").run();
    assert.equal((await hanne.get(`/api/posts/${ok.body.post.id}`)).body.post.offer.unavailable, true);
  } finally { await s.stop(); }
});

test('Private und versteckte Communities: keine Beiträge, Bilder oder Feeds für Außenstehende', async () => {
  const { s, anon, gerd, monika, sabine } = await setup();
  try {
    const up = await upload(s, sabine, '/api/communities/c-chor/uploads');
    assert.equal(up.status, 200);
    const p = await post(sabine, 'c-chor', { body: 'Probe diese Woche im kleinen Saal.', images: [{ id: up.body.image.id, alt: 'Saal' }] });
    assert.equal(p.status, 200);
    const pid = p.body.post.id; const img = p.body.post.images[0].url;
    assert.equal((await anon.get('/api/communities/c-chor/posts')).status, 403);
    assert.equal((await gerd.get('/api/communities/c-chor/posts')).status, 403);
    assert.equal((await gerd.get(`/api/posts/${pid}`)).status, 404);
    assert.equal((await anon.get(`/api/posts/${pid}`)).status, 404);
    assert.equal(await fetchStatus(s, gerd, img), 404);
    assert.equal(await fetchStatus(s, anon, img), 404);
    assert.equal(await fetchStatus(s, monika, img), 200);
    assert.ok(!(await gerd.get('/api/feed')).body.posts.some((x) => x.id === pid));
    assert.ok((await monika.get('/api/feed')).body.posts.some((x) => x.id === pid));
    for (const verb of ['like', 'save', 'comments']) assert.equal((await gerd.post(`/api/posts/${pid}/${verb}`, { body: 'x' })).status, 404, verb);
    // Versteckt: nicht einmal die Existenz wird verraten
    const v = await post(sabine, 'c-vorstand', { body: 'Interne Abstimmung zum Budget.' });
    assert.equal((await monika.get('/api/communities/c-vorstand/posts')).status, 404);
    assert.equal((await monika.get(`/api/posts/${v.body.post.id}`)).status, 404);
    // Öffentliche Community: Lesen ohne Konto, Bild öffentlich
    const up2 = await upload(s, gerd, `/api/communities/${WF}/uploads`);
    const pub = await post(gerd, WF, { body: 'Bild vom Sonntag', images: [{ id: up2.body.image.id }] });
    assert.equal((await anon.get(`/api/posts/${pub.body.post.id}`)).status, 200);
    assert.equal(await fetchStatus(s, anon, pub.body.post.images[0].url), 200);
    assert.equal((await anon.get('/api/feed')).status, 401);
  } finally { await s.stop(); }
});

test('Likes: nur Mitglieder, keine Doppelzählung auch bei gleichzeitigen Anfragen, Ereignisse ohne Selbst-Likes', async () => {
  const { s, hanne, werner, monika, helga } = await setup();
  try {
    const pid = 'post-seed-1'; // von Helga
    assert.equal((await monika.post(`/api/posts/${pid}/like`)).status, 403, 'öffentlich lesen ja, liken nur als Mitglied');
    const before = (await hanne.get(`/api/posts/${pid}`)).body.post.counts.likes;
    const res = await Promise.all(Array.from({ length: 6 }, async () => await hanne.post(`/api/posts/${pid}/like`)));
    assert.ok(res.every((r) => r.status === 200));
    assert.equal((await hanne.get(`/api/posts/${pid}`)).body.post.counts.likes, before + 1);
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM post_likes WHERE post_id = ? AND user_id = 'u-seed-hanne'").get(pid)).n, 1);
    await werner.post(`/api/posts/${pid}/like`);
    const ev = async () => (await s.db.prepare("SELECT COUNT(*) AS n FROM engagement_events WHERE kind = 'like_received' AND ref_id = ?").get(pid)).n;
    assert.equal(await ev(), 2);
    assert.equal((await hanne.post(`/api/posts/${pid}/unlike`)).body.likes, before + 1); // Werner bleibt
    assert.equal(await ev(), 1, 'zurückgenommenes Like löscht sein Ereignis');
    await helga.post(`/api/posts/${pid}/like`);
    assert.equal(await ev(), 1, 'eigenes Like bringt kein Ereignis');
    // Keine Credits, kein Geld: es werden nur Ereignisse gesammelt
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM credit_ledger').get()).n, 0);
  } finally { await s.stop(); }
});

test('Kommentare: Antworten nur eine Ebene, Benachrichtigung ohne Flut, Schließen, Ausschalten, hilfreich', async () => {
  const { s, hanne, werner, helga, gerd } = await setup();
  try {
    const pid = 'post-seed-1';
    const c1 = await hanne.post(`/api/posts/${pid}/comments`, { body: 'Bin am Sonntag auch dabei.' });
    assert.equal(c1.status, 200);
    const c2 = await werner.post(`/api/posts/${pid}/comments`, { body: 'Ich auch, bringe Tee mit.' });
    assert.equal(c2.status, 200);
    const unread = (await s.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u-seed-helga' AND kind = 'post' AND read_at IS NULL").get()).n;
    assert.equal(unread, 1, 'mehrere Kommentare → eine ungelesene Benachrichtigung');
    const reply = await werner.post(`/api/posts/${pid}/comments`, { body: 'Super, dann bis Sonntag!', parentId: c1.body.comment.id });
    assert.equal(reply.status, 200);
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u-seed-hanne' AND read_at IS NULL").get()).n, 1);
    const deep = await hanne.post(`/api/posts/${pid}/comments`, { body: 'Antwort auf Antwort', parentId: reply.body.comment.id });
    assert.equal(deep.status, 422);
    assert.equal((await hanne.post(`/api/posts/${pid}/comments`, { body: 'Zahlt mir 20 Euro auf IBAN DE89370400440532013000' })).status, 422);
    // Bearbeiten nur eigene
    assert.equal((await patch(werner, `/api/comments/${c1.body.comment.id}`, { body: 'Fremd bearbeitet' })).status, 403);
    assert.equal((await patch(hanne, `/api/comments/${c1.body.comment.id}`, { body: 'Bin am Sonntag dabei, eventuell etwas später.' })).status, 200);
    // Hilfreich nur durch die Verfasserin des Beitrags
    assert.equal((await werner.post(`/api/comments/${c1.body.comment.id}/helpful`)).status, 403);
    assert.equal((await helga.post(`/api/comments/${c1.body.comment.id}/helpful`)).status, 200);
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM engagement_events WHERE kind = 'comment_marked_helpful' AND user_id = 'u-seed-hanne'").get()).n, 1);
    // Kommentare schließen (Moderation)
    assert.equal((await hanne.post(`/api/posts/${pid}/moderate`, { action: 'lock' })).status, 403);
    assert.equal((await gerd.post(`/api/posts/${pid}/moderate`, { action: 'lock' })).status, 200);
    assert.equal((await werner.post(`/api/posts/${pid}/comments`, { body: 'Noch ein Kommentar' })).status, 409);
    await gerd.post(`/api/posts/${pid}/moderate`, { action: 'unlock' });
    // Kommentare in der Community ausschalten
    assert.equal((await patch(gerd, `/api/communities/${WF}`, { commentPolicy: 'off' })).status, 200);
    assert.equal((await werner.post(`/api/posts/${pid}/comments`, { body: 'Geht nicht mehr' })).status, 403);
    // Gelöschter Kommentar mit Antwort bleibt als Platzhalter, ohne Text
    await patch(gerd, `/api/communities/${WF}`, { commentPolicy: 'members' });
    assert.equal((await hanne.post(`/api/comments/${c1.body.comment.id}/delete`)).status, 200);
    const list = (await werner.get(`/api/posts/${pid}`)).body.comments;
    const ph = list.find((c) => c.id === c1.body.comment.id);
    assert.equal(ph.status, 'deleted'); assert.equal(ph.body, null); assert.equal(ph.author, null);
  } finally { await s.stop(); }
});

test('Rollen: Redaktion, Veröffentlichungsrechte, Vorab-Freigabe, Stummschalten, Entfernen nur nach Rang', async () => {
  const { s, gerd, helga, erika, hanne, werner } = await setup();
  try {
    // Nur Redaktion und höher dürfen posten
    assert.equal((await patch(helga, `/api/communities/${WF}`, { postPolicy: 'editors' })).status, 200);
    assert.equal((await post(hanne, WF, { body: 'Darf ich noch posten?' })).status, 403);
    assert.equal((await erika.post(`/api/communities/${WF}/members/u-seed-hanne/role`, { role: 'editor' })).status, 403, 'Moderation vergibt keine Rollen');
    assert.equal((await helga.post(`/api/communities/${WF}/members/u-seed-hanne/role`, { role: 'editor' })).status, 200);
    assert.equal((await post(hanne, WF, { body: 'Jetzt als Redaktion.' })).status, 200);
    assert.ok(await s.db.prepare("SELECT 1 FROM notifications WHERE user_id = 'u-seed-hanne' AND kind = 'community'").get(), 'Rollenwechsel wird mitgeteilt');
    await patch(helga, `/api/communities/${WF}`, { postPolicy: 'members' });

    // Vorab-Freigabe für alle Beiträge von Mitgliedern
    await patch(helga, `/api/communities/${WF}`, { postReview: 'all' });
    const pend = await post(werner, WF, { body: 'Mein Beitrag wartet auf Freigabe.' });
    assert.equal(pend.body.post.status, 'pending');
    assert.ok(!(await gerd.get(`/api/communities/${WF}/posts`)).body.posts.some((p) => p.id === pend.body.post.id));
    assert.equal((await werner.get(`/api/communities/${WF}/posts`)).body.mine[0].id, pend.body.post.id);
    assert.equal((await hanne.get(`/api/communities/${WF}/posts/pending`)).status, 403);
    assert.equal((await erika.get(`/api/communities/${WF}/posts/pending`)).body.posts.length, 1);
    assert.equal((await erika.post(`/api/posts/${pend.body.post.id}/moderate`, { action: 'approve' })).status, 200);
    assert.ok((await gerd.get(`/api/communities/${WF}/posts`)).body.posts.some((p) => p.id === pend.body.post.id));
    await patch(helga, `/api/communities/${WF}`, { postReview: 'none' });

    // Stummschalten: nur niedrigere Rollen, mit Begründung
    assert.equal((await erika.post(`/api/communities/${WF}/members/u-seed-werner/mute`, { days: 3, reason: 'kurz' })).status, 422);
    assert.equal((await erika.post(`/api/communities/${WF}/members/u-seed-helga/mute`, { days: 3, reason: 'Wiederholt beleidigende Kommentare.' })).status, 403);
    assert.equal((await erika.post(`/api/communities/${WF}/members/u-seed-werner/mute`, { days: 3, reason: 'Wiederholt beleidigende Kommentare.' })).status, 200);
    assert.equal((await post(werner, WF, { body: 'Ich bin stumm geschaltet.' })).status, 403);
    assert.equal((await werner.post('/api/posts/post-seed-1/comments', { body: 'Kommentar trotz Einschränkung' })).status, 403);
    assert.equal((await erika.post(`/api/communities/${WF}/members/u-seed-werner/unmute`)).status, 200);
    assert.equal((await werner.post('/api/posts/post-seed-1/comments', { body: 'Wieder da, Entschuldigung.' })).status, 200);

    // Entfernen: Begründung nötig, nicht Beiträge höherer Rollen
    const wp = await post(werner, WF, { body: 'Ein Beitrag, der gegen die Regeln verstößt.' });
    assert.equal((await erika.post(`/api/posts/${wp.body.post.id}/moderate`, { action: 'remove', reason: 'kurz' })).status, 422);
    assert.equal((await erika.post('/api/posts/post-seed-1/moderate', { action: 'remove', reason: 'Beitrag der Administration entfernen' })).status, 403);
    assert.equal((await erika.post(`/api/posts/${wp.body.post.id}/moderate`, { action: 'remove', reason: 'Verstößt gegen die Regeln der Community.' })).status, 200);
    assert.equal((await hanne.get(`/api/posts/${wp.body.post.id}`)).status, 404);
    const own = (await werner.get(`/api/posts/${wp.body.post.id}`)).body.post;
    assert.equal(own.status, 'removed'); assert.match(own.removedReason, /Regeln/);
    assert.ok(await s.db.prepare("SELECT 1 FROM notifications WHERE user_id = 'u-seed-werner' AND kind = 'moderation' AND body LIKE '%Regeln%'").get());
    assert.ok((await gerd.get(`/api/communities/${WF}/log`)).body.log.some((l) => l.action === 'post_removed'));
    // Kommentare: Moderation entfernt keine Kommentare der Administration, wohl aber von Mitgliedern
    const hc = await helga.post('/api/posts/post-seed-1/comments', { body: 'Kommentar der Administration.' });
    const wc = await werner.post('/api/posts/post-seed-1/comments', { body: 'Kommentar eines Mitglieds.' });
    assert.equal((await erika.post(`/api/comments/${hc.body.comment.id}/remove`, { reason: 'Entfernen eines höheren Rangs.' })).status, 403);
    assert.equal((await erika.post(`/api/comments/${wc.body.comment.id}/remove`, { reason: 'Verstößt gegen die Regeln der Community.' })).status, 200);
    assert.equal((await gerd.post(`/api/comments/${hc.body.comment.id}/remove`, { reason: 'Eigentümer darf alles entfernen.' })).status, 200);
    assert.equal((await gerd.post('/api/posts/post-seed-1/moderate', { action: 'remove', reason: 'Eigentümer darf alles entfernen.' })).status, 200);
    // Organisationsrollen verleihen keine Community-Rechte: Tom ist Redaktion der Organisation, nicht der Community
    const tom = await login(s.base, 'tom@example.org');
    assert.equal((await tom.post(`/api/posts/${pend.body.post.id}/moderate`, { action: 'pin' })).status, 403);
  } finally { await s.stop(); }
});

test('Speichern, Teilen und Aufrufe: Sichtbarkeit wird bei jedem Abruf neu geprüft', async () => {
  const { s, monika, werner, erika, helga } = await setup();
  try {
    // Teilen aus öffentlicher Community in den privaten Chor
    const sh = await werner.post('/api/posts/post-seed-1/share', { communityId: 'c-chor', body: 'Schöner Bericht der Wanderfreunde' });
    assert.equal(sh.status, 200);
    assert.equal(sh.body.post.kind, 'share'); assert.equal(sh.body.post.shared.id, 'post-seed-1'); assert.equal(sh.body.post.community.id, 'c-chor');
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM engagement_events WHERE kind = 'post_shared' AND ref_id = 'post-seed-1'").get()).n, 1);
    // Aus einer privaten Community kann nichts nach außen geteilt werden
    const chorPost = await monika.post('/api/communities/c-chor/posts', { body: 'Interner Hinweis aus dem Chor.' });
    assert.equal((await werner.post(`/api/posts/${chorPost.body.post.id}/share`, { communityId: WF })).status, 403);
    // Nur in eigene Communities
    assert.equal((await monika.post('/api/posts/post-seed-1/share', { communityId: 'c-schach' })).status, 403);
    // Speichern; nach Austritt aus dem Chor ist der gespeicherte Beitrag weg
    assert.equal((await erika.post(`/api/posts/${chorPost.body.post.id}/save`)).status, 200);
    assert.equal((await erika.get('/api/me/saved')).body.posts.length, 1);
    assert.equal((await erika.post('/api/communities/c-chor/leave')).status, 200);
    assert.equal((await erika.get('/api/me/saved')).body.posts.length, 0);
    // Aufrufe: je Person einmal, nicht die eigenen, nur für Verfasserin und Moderation sichtbar
    await werner.get('/api/posts/post-seed-1'); await werner.get('/api/posts/post-seed-1'); await helga.get('/api/posts/post-seed-1');
    const mine = (await helga.get('/api/posts/post-seed-1')).body.post.counts;
    assert.equal(mine.views, 1);
    assert.equal((await werner.get('/api/posts/post-seed-1')).body.post.counts.views, undefined);
  } finally { await s.stop(); }
});

test('Bilder: nur eigene Uploads, Prüfung des Formats, Profil- und Titelbild nur durch die Administration, Aufräumen', async () => {
  const { s, hanne, werner, helga, monika } = await setup();
  try {
    assert.equal((await upload(s, monika, `/api/communities/${WF}/uploads`)).status, 403);
    assert.equal((await upload(s, null, `/api/communities/${WF}/uploads`)).status, 401);
    assert.equal((await upload(s, hanne, `/api/communities/${WF}/uploads`, Buffer.from('<svg onload=alert(1)>'))).status, 422);
    const up = await upload(s, hanne, `/api/communities/${WF}/uploads`);
    assert.equal(up.status, 200);
    assert.equal(await fetchStatus(s, werner, up.body.image.url), 404, 'unbenutzter Upload ist privat');
    assert.equal((await post(werner, WF, { body: 'Fremdes Bild', images: [{ id: up.body.image.id }] })).status, 422);
    const five = await Promise.all(Array.from({ length: 5 }, async () => await upload(s, hanne, `/api/communities/${WF}/uploads`)));
    assert.equal((await post(hanne, WF, { body: 'Zu viele Bilder', images: five.map((x) => ({ id: x.body.image.id })) })).status, 422);
    const ok = await post(hanne, WF, { body: 'Ein Bild', images: [{ id: up.body.image.id, alt: 'Weg am Bach' }] });
    assert.equal(ok.status, 200); assert.equal(ok.body.post.images[0].alt, 'Weg am Bach');
    assert.equal((await post(hanne, WF, { body: 'Nochmal dasselbe Bild', images: [{ id: up.body.image.id }] })).status, 422, 'ein Bild gehört zu genau einem Beitrag');
    assert.equal((await upload(s, hanne, `/api/communities/${WF}/media/cover`)).status, 403);
    const cov = await upload(s, helga, `/api/communities/${WF}/media/cover`);
    assert.equal(cov.status, 200);
    assert.equal((await hanne.get(`/api/communities/${WF}`)).body.community.coverUrl, cov.body.url);
    // Löschen des Beitrags löscht auch die Bilder sofort
    assert.equal((await hanne.post(`/api/posts/${ok.body.post.id}/delete`)).status, 200);
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM media WHERE id = ?').get(up.body.image.id)).n, 0);
    assert.equal((await werner.post(`/api/posts/${ok.body.post.id}/delete`)).status, 404);
  } finally { await s.stop(); }
});

test('Meldungen: Moderation der Community entscheidet ohne Namen der Meldenden, Team als zweite Stufe', async () => {
  const { s, monika, hanne, werner, erika, gerd, team } = await setup();
  try {
    const wp = await post(werner, WF, { body: 'Ein Beitrag, den jemand melden wird.' });
    const cm = await werner.post('/api/posts/post-seed-1/comments', { body: 'Ein Kommentar, den jemand melden wird.' });
    assert.equal((await werner.post('/api/reports', { targetType: 'post', targetId: wp.body.post.id, reason: 'spam' })).status, 422, 'eigene Inhalte nicht melden');
    const r1 = await monika.post('/api/reports', { targetType: 'post', targetId: wp.body.post.id, reason: 'spam', details: 'Werbung' });
    assert.equal(r1.status, 200);
    assert.equal((await s.db.prepare('SELECT community_id FROM reports WHERE id = ?').get(r1.body.report.id)).community_id, WF);
    const r2 = await hanne.post('/api/reports', { targetType: 'comment', targetId: cm.body.comment.id, reason: 'harassment' });
    const r3 = await hanne.post('/api/reports', { targetType: 'user', targetId: 'u-seed-werner', communityId: WF, reason: 'harassment' });
    assert.equal(r3.status, 200);
    assert.equal((await monika.post('/api/reports', { targetType: 'user', targetId: 'u-seed-werner', communityId: WF, reason: 'harassment' })).status, 404, 'Personen nur aus gemeinsamer Community melden');
    assert.ok(await s.db.prepare("SELECT 1 FROM notifications WHERE user_id = 'u-seed-erika' AND kind = 'moderation'").get(), 'Moderation wird benachrichtigt');

    assert.equal((await hanne.get(`/api/communities/${WF}/reports`)).status, 403);
    assert.equal((await monika.get(`/api/communities/${WF}/reports`)).status, 403);
    const list = (await erika.get(`/api/communities/${WF}/reports`)).body.reports;
    assert.equal(list.length, 3);
    assert.ok(list.every((r) => r.reporter === undefined), 'keine meldende Person');
    assert.ok(!JSON.stringify(list).includes('Monika') && !JSON.stringify(list).includes('Hanne'));
    // Entscheidung: entfernen und abschließen; Begründung Pflicht
    assert.equal((await erika.post(`/api/communities/${WF}/reports/${r1.body.report.id}/decide`, { decision: 'remove', note: 'zu kurz' })).status, 422);
    assert.equal((await erika.post(`/api/communities/${WF}/reports/${r1.body.report.id}/decide`, { decision: 'remove', note: 'Werbung ist laut Regeln nicht erlaubt.' })).status, 200);
    assert.equal((await s.db.prepare('SELECT status FROM community_posts WHERE id = ?').get(wp.body.post.id)).status, 'removed');
    assert.equal((await s.db.prepare('SELECT status FROM reports WHERE id = ?').get(r1.body.report.id)).status, 'resolved');
    // Falsche Community in der Adresse → nicht gefunden (keine Entscheidung über fremde Meldungen)
    assert.equal((await gerd.post(`/api/communities/c-schach/reports/${r2.body.report.id}/decide`, { decision: 'dismiss', note: 'Fremde Meldung verwerfen.' })).status, 403);
    const sabine = await login(s.base, 'sabine@example.org');
    assert.equal((await sabine.post(`/api/communities/c-chor/reports/${r2.body.report.id}/decide`, { decision: 'dismiss', note: 'Fremde Meldung verwerfen.' })).status, 404);
    // An das Team übergeben
    assert.equal((await erika.post(`/api/communities/${WF}/reports/${r2.body.report.id}/decide`, { decision: 'escalate', note: 'Belästigung – bitte das Team prüfen.' })).status, 200);
    assert.equal((await erika.post(`/api/communities/${WF}/reports/${r2.body.report.id}/decide`, { decision: 'dismiss', note: 'Nachträglich verwerfen.' })).status, 409);
    const tr = (await team.get(`/api/team/reports/${r2.body.report.id}`)).body.report;
    assert.equal(tr.escalated, true); assert.equal(tr.targetType, 'comment');
    assert.ok(tr.history.some((h) => h.action === 'escalated' && h.actor === 'Moderation der Community'));
    assert.equal((await team.post(`/api/team/reports/${r2.body.report.id}/measure`, { measure: 'remove_comment', reason: 'Beleidigender Kommentar, entfernt durch das Team.' })).status, 200);
    assert.equal((await s.db.prepare('SELECT status FROM post_comments WHERE id = ?').get(cm.body.comment.id)).status, 'removed');
    // Meldung über eine Person entscheidet nicht die Person selbst
    await s.db.prepare("UPDATE community_members SET role = 'moderator' WHERE community_id = ? AND user_id = 'u-seed-werner'").run(WF);
    assert.equal((await werner.post(`/api/communities/${WF}/reports/${r3.body.report.id}/decide`, { decision: 'dismiss', note: 'Ich verwerfe die Meldung über mich.' })).status, 403);
  } finally { await s.stop(); }
});

test('Offizielle Gemeinde-Community, Entdecken und Mandantentrennung', async () => {
  const { s, monika, gerd } = await setup();
  try {
    const kultur = await login(s.base, 'kultur@example.org');      // Inhaberin Musterstadt
    const redaktion = await login(s.base, 'redaktion@example.org'); // Redaktion Musterstadt
    const rathaus = await login(s.base, 'rathaus@example.org');     // Inhaber Beispielhausen
    assert.equal((await redaktion.post('/api/municipalities/musterstadt/official-community')).status, 403);
    assert.equal((await rathaus.post('/api/municipalities/musterstadt/official-community')).status, 404);
    assert.equal((await gerd.post('/api/municipalities/musterstadt/official-community')).status, 404);
    const r = await kultur.post('/api/municipalities/musterstadt/official-community');
    assert.equal(r.status, 200);
    assert.equal(r.body.community.type, 'official'); assert.equal(r.body.community.postPolicy, 'editors'); assert.equal(r.body.community.visibility, 'public');
    assert.equal((await kultur.post('/api/municipalities/musterstadt/official-community')).status, 409);
    const slug = r.body.community.slug;
    // Offizielle Community bleibt öffentlich
    assert.equal((await patch(kultur, `/api/communities/${slug}`, { visibility: 'private', joinPolicy: 'request' })).status, 422);
    // Einwohnerinnen können beitreten und kommentieren, aber nicht posten
    assert.equal((await monika.post(`/api/communities/${slug}/join`)).status, 200);
    assert.equal((await post(monika, slug, { body: 'Ich möchte hier posten.' })).status, 403);
    const ann = await post(kultur, slug, { title: 'Bürgerbüro geschlossen', body: 'Am Freitag bleibt das Bürgerbüro geschlossen.', announcement: true });
    assert.equal(ann.status, 200); assert.equal(ann.body.post.kind, 'announcement');
    assert.ok(await s.db.prepare("SELECT 1 FROM notifications WHERE user_id = 'u-monika' AND kind = 'announcement'").get());
    assert.equal((await monika.post(`/api/posts/${ann.body.post.id}/comments`, { body: 'Danke für den Hinweis.' })).status, 200);
    const status = await monika.get('/api/municipalities/musterstadt/official-community');
    assert.equal(status.body.community.slug, slug); assert.equal(status.body.canCreate, false);
    // Entdecken: offiziell und lokal (Monika folgt Musterstadt), keine versteckten Communities
    const d = (await monika.get('/api/communities-discover')).body;
    assert.ok(d.official.some((c) => c.slug === slug));
    assert.ok(d.local.some((c) => c.id === WF));
    const all = JSON.stringify(d);
    assert.ok(!all.includes('c-vorstand'));
    assert.equal(d.followsMunicipality, true);
  } finally { await s.stop(); }
});

test('Direkte Einladungen: nur bekannte Personen, auch für versteckte Communities, annehmen und ablehnen', async () => {
  const { s, sabine, werner, monika, gerd } = await setup();
  try {
    const cand = (await sabine.get('/api/communities/c-vorstand/invite-candidates')).body.candidates;
    assert.ok(cand.some((c) => c.userId === 'u-seed-werner'));
    assert.ok(!cand.some((c) => c.userId === 'u-gerd'), 'nur Personen aus gemeinsamen Communities');
    assert.ok(!JSON.stringify(cand).includes('@'), 'keine Kontaktdaten');
    assert.equal((await werner.get('/api/communities/c-vorstand/invite-candidates')).status, 404);
    assert.equal((await sabine.post('/api/communities/c-vorstand/invites/direct', { userId: 'u-gerd' })).status, 404);
    assert.equal((await sabine.post('/api/communities/c-vorstand/invites/direct', { userId: 'u-seed-werner' })).status, 200);
    assert.equal((await sabine.post('/api/communities/c-vorstand/invites/direct', { userId: 'u-seed-werner' })).status, 409);
    const mine = (await werner.get('/api/me/community-invites')).body.invites;
    assert.equal(mine.length, 1); assert.equal(mine[0].community.slug, 'vorstand-nachbarschaftshilfe');
    assert.equal((await gerd.get('/api/me/community-invites')).body.invites.length, 0);
    assert.equal((await monika.post(`/api/me/community-invites/${mine[0].id}/accept`)).status, 404, 'fremde Einladung');
    assert.equal((await werner.post(`/api/me/community-invites/${mine[0].id}/accept`)).status, 200);
    assert.equal((await werner.get('/api/communities/c-vorstand/posts')).status, 200);
    assert.equal((await werner.post(`/api/me/community-invites/${mine[0].id}/accept`)).status, 404, 'nur einmal');
    // Ablehnen
    await sabine.post('/api/communities/c-vorstand/invites/direct', { userId: 'u-monika' });
    const m2 = (await monika.get('/api/me/community-invites')).body.invites;
    assert.equal((await monika.post(`/api/me/community-invites/${m2[0].id}/decline`)).status, 200);
    assert.equal((await monika.get('/api/communities/c-vorstand')).status, 404);
  } finally { await s.stop(); }
});

test('Aufbewahrung: entfernte Inhalte nach 90 Tagen gelöscht, ungenutzte Uploads nach 24 Stunden', async () => {
  const s1 = await start();
  const dir = s1.tmp;
  let s2;
  try {
    const werner = await login(s1.base, 'werner@example.org');
    const erika = await login(s1.base, 'erika@example.org');
    const wp = await post(werner, WF, { body: 'Dieser Beitrag wird entfernt und später gelöscht.' });
    await erika.post(`/api/posts/${wp.body.post.id}/moderate`, { action: 'remove', reason: 'Verstößt gegen die Regeln der Community.' });
    const up = await upload(s1, werner, `/api/communities/${WF}/uploads`);
    assert.ok((await s1.db.prepare('SELECT purge_after FROM community_posts WHERE id = ?').get(wp.body.post.id)).purge_after > '2027-03-01');
    await s1.stop();
    s2 = await start({ dir, now: '2027-03-15T10:00' }); // 98 Tage später: Aufräumen beim Start
    const row = await s2.db.prepare('SELECT status, body, removed_reason FROM community_posts WHERE id = ?').get(wp.body.post.id);
    assert.equal(row.status, 'removed'); assert.equal(row.body, ''); assert.equal(row.removed_reason, null);
    assert.equal((await s2.db.prepare('SELECT COUNT(*) AS n FROM media WHERE id = ?').get(up.body.image.id)).n, 0);
  } finally { if (s2) await s2.stop(); }
});
