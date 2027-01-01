// API-Tests Chats: Community-Chats, Ankündigungskanäle, Veranstaltungs-Chats. Zugang nur über Mitgliedschaft bzw.
// bestätigte Anmeldung, keine Inhalte in öffentlichen Antworten oder im Echtzeit-Datenstrom, manipulierte IDs,
// Bearbeiten/Löschen, Moderation mit Rangfolge, Melden (Community und Team), Blockieren, Ausschließen,
// Rate-Limits, idempotentes Senden, Benachrichtigungen ohne Flut, Gemeinde-Mitteilungen im Ankündigungskanal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, crc32 } from 'node:zlib';
import { start, client, login } from './helpers.js';

const patch = (c, path, body) => c.raw('PATCH', path, body);
const del = (c, path) => c.raw('DELETE', path);
const put = (c, path, body) => c.raw('PUT', path, body);
const WF = 'c-wanderfreunde';
const WF_CHAT = 'ch-seed-wf';
const WF_ANN = 'ch-seed-wf-ann';
const EV_CHAT = 'ch-seed-gluehwein';
let n = 0;
const cid = () => `test-${Date.now().toString(36)}-${(n++).toString(36).padStart(4, '0')}`;
const send = async (c, ch, text, extra = {}) => await c.post(`/api/chat/channels/${ch}/messages`, { text, clientId: cid(), ...extra });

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

async function setup() {
  const s = await start();
  const anon = client(s.base);
  const [gerd, helga, erika, hanne, werner, monika, sabine, team] = await Promise.all([
    await login(s.base, 'gerd@example.org'),      // Eigentümer Wanderfreunde, verwaltet die Winterwanderung
    await login(s.base, 'helga@example.org'),     // Administration Wanderfreunde, angemeldet zur Winterwanderung
    await login(s.base, 'erika@example.org'),     // Moderation Wanderfreunde
    await login(s.base, 'hanne@example.org'),     // Mitglied Wanderfreunde
    await login(s.base, 'werner@example.org'),    // Mitglied Wanderfreunde
    await login(s.base, 'monika@example.org'),    // nicht in den Wanderfreunden, Mitglied im (privaten) Chor
    await login(s.base, 'sabine@example.org'),    // Eigentümerin Chor
    await login(s.base, 'team@example.org'),
  ]);
  return { s, anon, gerd, helga, erika, hanne, werner, monika, sabine, team };
}

/** Liest Server-Sent Events, bis `count` Ereignisse da sind oder die Zeit abläuft */
async function readStream(s, c, { count = 1, ms = 3000, after } = {}) {
  const ctrl = new AbortController();
  const res = await fetch(`${s.base}/api/chat/stream`, { headers: { Cookie: c.cookie, Accept: 'text/event-stream' }, signal: ctrl.signal });
  const out = { status: res.status, type: res.headers.get('content-type'), events: [], raw: '' };
  if (res.status !== 200) { ctrl.abort(); return out; }
  const reader = res.body.getReader(); const dec = new TextDecoder();
  const timer = setTimeout(() => ctrl.abort(), ms);
  let started = false;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      out.raw += dec.decode(value, { stream: true });
      const evs = [...out.raw.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].map((m) => ({ event: m[1], data: JSON.parse(m[2]) }));
      out.events = evs.filter((e) => e.event === 'chat');
      if (!started && evs.some((e) => e.event === 'ready')) { started = true; if (after) after(); }
      if (out.events.length >= count) break;
    }
  } catch { /* Zeit abgelaufen oder Verbindung geschlossen */ }
  clearTimeout(timer); ctrl.abort();
  return out;
}

test('Datenbank erzwingt den Kontext: kein Kanal ohne Community oder Veranstaltung, kein Verschieben', async () => {
  const { s } = await setup();
  try {
    const ts = '2026-12-07T10:00:00.000Z';
    const ins = async (id, kind, c, e, role = 'member') => await s.db.prepare('INSERT INTO chat_channels (id, kind, community_id, event_id, post_role, created_at, updated_at) VALUES (?,?,?,?,?,?,?)').run(id, kind, c, e, role, ts, ts);
    await assert.rejects(async () => await ins('x1', 'community', null, null), /check constraint/);
    await assert.rejects(async () => await ins('x2', 'event', WF, null), /check constraint/);
    await assert.rejects(async () => await ins('x3', 'community', WF, 'e-gluehwein'), /check constraint/);
    await assert.rejects(async () => await ins('x4', 'direct', WF, null), /check constraint/, 'keine Direktnachrichten');
    await assert.rejects(async () => await ins('x5', 'announcements', 'c-chor', null, 'member'), /check constraint/, 'Ankündigungen nie für alle');
    await assert.rejects(async () => await ins('x6', 'community', WF, null), /unique constraint/, 'ein Chat pro Community');
    await assert.rejects(async () => await s.db.prepare("UPDATE chat_channels SET community_id = 'c-chor' WHERE id = ?").run(WF_CHAT), /anderen Kontext/);
    await assert.rejects(async () => await s.db.prepare("INSERT INTO chat_messages (channel_id, author_id, body, created_at) VALUES ('gibt-es-nicht', 'u-gerd', 'x', ?)").run(ts), /foreign key constraint/);
    const other = (await s.db.prepare("SELECT seq FROM chat_messages WHERE channel_id = ?").get(EV_CHAT)).seq;
    await assert.rejects(async () => await s.db.prepare('INSERT INTO chat_messages (channel_id, author_id, body, reply_to, created_at) VALUES (?,?,?,?,?)').run(WF_CHAT, 'u-gerd', 'x', other, ts), /selben Kanal/);
    const own = (await s.db.prepare("SELECT seq FROM chat_messages WHERE channel_id = ?").get(WF_CHAT)).seq;
    await assert.rejects(async () => await s.db.prepare("UPDATE chat_messages SET channel_id = ? WHERE seq = ?").run(EV_CHAT, own), /fest/);
    await assert.rejects(async () => await s.db.prepare("INSERT INTO user_blocks (blocker_id, blocked_id, created_at) VALUES ('u-gerd', 'u-gerd', ?)").run(ts), /check constraint/);
    await s.db.prepare("INSERT INTO chat_log (channel_id, action, actor_role, created_at) VALUES (?, 'enabled', 'system', ?)").run(WF_CHAT, ts);
    await assert.rejects(async () => await s.db.prepare('DELETE FROM chat_log').run(), /nicht gelöscht/);
    await assert.rejects(async () => await s.db.prepare("UPDATE chat_log SET detail = 'x'").run(), /nicht geändert/);
  } finally { await s.stop(); }
});

test('Zugang: nur Mitglieder bzw. Angemeldete; Fremde, Team und Nicht-Angemeldete bekommen 404/401', async () => {
  const { s, anon, gerd, helga, hanne, monika, sabine, team } = await setup();
  try {
    for (const p of [`/api/chat/channels/${WF_CHAT}`, `/api/chat/channels/${WF_CHAT}/messages`, '/api/chats', '/api/chat/stream']) assert.equal((await anon.get(p)).status, 401, p);
    for (const c of [monika, team, sabine]) {
      assert.equal((await c.get(`/api/chat/channels/${WF_CHAT}`)).status, 404, 'Nicht-Mitglied / Team liest nicht mit');
      assert.equal((await c.get(`/api/chat/channels/${WF_CHAT}/messages`)).status, 404);
      assert.equal((await send(c, WF_CHAT, 'Hallo von außen')).status, 404);
      assert.ok(!(await c.get('/api/chats')).body.chats.some((x) => x.id === WF_CHAT));
    }
    // Manipulierte IDs: Nachricht eines fremden Kanals über die Einzel-Route
    const seq = (await s.db.prepare('SELECT seq FROM chat_messages WHERE channel_id = ?').get(WF_CHAT)).seq;
    for (const c of [monika, team]) {
      assert.equal((await c.get(`/api/chat/messages/${seq}`)).status, 404);
      assert.equal((await patch(c, `/api/chat/messages/${seq}`, { text: 'überschrieben' })).status, 404);
      assert.equal((await del(c, `/api/chat/messages/${seq}`)).status, 404);
      assert.equal((await c.post(`/api/chat/messages/${seq}/remove`, { reason: 'Ich darf das eigentlich nicht.' })).status, 404);
      assert.equal((await c.post('/api/me/blocks', { messageSeq: seq })).status, 404, 'Blockieren nur über sichtbare Nachrichten');
    }
    for (const bad of ['../x', '0', '-1', '1e99', 'abc']) assert.equal((await hanne.get(`/api/chat/messages/${encodeURIComponent(bad)}`)).status, 404, bad);
    // Mitglied sieht Chat und Ankündigungen; Inhalte nur über die geschützte API
    const list = (await hanne.get('/api/chats')).body;
    assert.deepEqual(list.chats.map((c) => c.id).sort(), [WF_CHAT, WF_ANN].sort(), 'kein Veranstaltungs-Chat ohne Anmeldung');
    assert.equal(list.directMessages, false);
    const msgs = (await hanne.get(`/api/chat/channels/${WF_CHAT}/messages`)).body.messages;
    assert.equal(msgs.length, 3);
    assert.doesNotMatch(JSON.stringify(msgs), /@example\.org|u-gerd|u-seed|phone|contact/, 'keine Kontaktdaten oder internen Konto-IDs');
    // Veranstaltungs-Chat: Helga (angemeldet) und Gerd (Veranstaltung) – Hanne (Mitglied, nicht angemeldet) nicht
    assert.equal((await helga.get(`/api/chat/channels/${EV_CHAT}/messages`)).status, 200);
    assert.equal((await gerd.get(`/api/chat/channels/${EV_CHAT}`)).body.me.canModerate, true);
    assert.equal((await hanne.get(`/api/chat/channels/${EV_CHAT}`)).status, 404);
    // Öffentliche Community-Seite verrät keine Chat-Kennung an Nicht-Mitglieder
    const pub = await monika.get(`/api/communities/${WF}/chat`);
    assert.equal(pub.status, 200); assert.equal(pub.body.member, false); assert.equal(pub.body.chat.id, undefined);
    assert.equal((await monika.get('/api/communities/c-vorstand/chat')).status, 404, 'versteckte Community bleibt unsichtbar');
    // Öffentliche Antworten enthalten keine Chat-Inhalte
    for (const p of [`/api/communities/${WF}`, `/api/communities/${WF}/posts`, '/api/communities', '/api/events/e-gluehwein']) {
      const r = await anon.get(p); assert.doesNotMatch(JSON.stringify(r.body || {}), /Bahnhof|matschig|halbe Stunde später/, p);
    }
  } finally { await s.stop(); }
});

test('Senden, Antworten, Bearbeiten, Löschen; idempotent und mit Inhaltsregeln', async () => {
  const { s, hanne, werner, gerd } = await setup();
  try {
    const clientId = cid();
    const a = await hanne.post(`/api/chat/channels/${WF_CHAT}/messages`, { text: 'Zeile eins\nZeile zwei', clientId });
    assert.equal(a.status, 200); assert.equal(a.body.message.text, 'Zeile eins\nZeile zwei'); assert.equal(a.body.message.mine, true);
    const again = await hanne.post(`/api/chat/channels/${WF_CHAT}/messages`, { text: 'Zeile eins\nZeile zwei', clientId });
    assert.equal(again.status, 200); assert.equal(again.body.duplicate, true); assert.equal(again.body.message.seq, a.body.message.seq, 'Wiederholung erzeugt keine zweite Nachricht');
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM chat_messages WHERE client_id = ?').get(clientId)).n, 1);
    assert.equal((await send(hanne, WF_CHAT, 'Zeile eins\nZeile zwei')).status, 409, 'gleicher Text direkt noch einmal');
    assert.equal((await send(hanne, WF_CHAT, '   ')).status, 422);
    assert.equal((await send(hanne, WF_CHAT, 'x'.repeat(2001))).status, 422);
    assert.equal((await hanne.post(`/api/chat/channels/${WF_CHAT}/messages`, { text: 'Hallo', clientId: 'kurz' })).status, 422);
    assert.equal((await send(hanne, WF_CHAT, 'Bitte überweisen Sie 20 Euro vorab per PayPal')).status, 422, 'Zahlungsaufforderung');
    assert.equal((await send(hanne, WF_CHAT, 'a https://a.de b https://b.de c https://c.de d https://d.de')).status, 422, 'zu viele Links');
    assert.equal((await send(hanne, WF_CHAT, 'Wichtig!', { important: true })).status, 422, '„wichtig“ nur in Ankündigungen');
    // Antwort
    const r = await send(werner, WF_CHAT, 'Ich komme auch', { replyTo: a.body.message.seq });
    assert.equal(r.status, 200); assert.equal(r.body.message.replyTo.text, 'Zeile eins\nZeile zwei');
    const foreign = (await s.db.prepare('SELECT seq FROM chat_messages WHERE channel_id = ?').get(EV_CHAT)).seq;
    assert.equal((await send(werner, WF_CHAT, 'Antwort quer', { replyTo: foreign })).status, 422, 'Antwort nur im selben Kanal');
    // Bearbeiten: nur eigene; frühere Fassung bleibt für die Moderation
    assert.equal((await patch(werner, `/api/chat/messages/${a.body.message.seq}`, { text: 'fremd geändert' })).status, 404);
    const e = await patch(hanne, `/api/chat/messages/${a.body.message.seq}`, { text: 'Zeile eins (korrigiert)' });
    assert.equal(e.status, 200); assert.ok(e.body.message.editedAt);
    assert.equal((await s.db.prepare('SELECT body FROM chat_message_edits WHERE message_seq = ?').get(a.body.message.seq)).body, 'Zeile eins\nZeile zwei');
    // Löschen: Inhalt sofort weg (ohne offene Meldung), Antwortbezug zeigt „gelöscht“
    assert.equal((await del(werner, `/api/chat/messages/${a.body.message.seq}`)).status, 404);
    assert.equal((await del(hanne, `/api/chat/messages/${a.body.message.seq}`)).status, 200);
    const row = await s.db.prepare('SELECT status, body FROM chat_messages WHERE seq = ?').get(a.body.message.seq);
    assert.equal(row.status, 'deleted'); assert.equal(row.body, '');
    assert.equal((await s.db.prepare('SELECT COUNT(*) AS n FROM chat_message_edits WHERE message_seq = ?').get(a.body.message.seq)).n, 0);
    const list = (await gerd.get(`/api/chat/channels/${WF_CHAT}/messages`)).body.messages;
    const d = list.find((m) => m.seq === a.body.message.seq);
    assert.equal(d.deleted, true); assert.equal(d.text, null);
    assert.equal(list.find((m) => m.seq === r.body.message.seq).replyTo.text, 'Nachricht gelöscht');
    // Nachladen: before/after, ohne Lücken
    const after = (await gerd.get(`/api/chat/channels/${WF_CHAT}/messages?after=${a.body.message.seq}`)).body.messages;
    assert.deepEqual(after.map((m) => m.seq), [r.body.message.seq]);
    const older = (await gerd.get(`/api/chat/channels/${WF_CHAT}/messages?before=${a.body.message.seq}&limit=2`)).body;
    assert.equal(older.messages.length, 2); assert.equal(older.hasMore, true);
  } finally { await s.stop(); }
});

test('Neue Mitglieder: Links erst nach 24 Stunden; Stummgeschaltete und Ausgeschlossene schreiben nicht', async () => {
  const { s, monika, gerd, erika, werner } = await setup();
  try {
    assert.equal((await monika.post(`/api/communities/${WF}/join`)).status, 200);
    assert.equal((await send(monika, WF_CHAT, 'Hallo, ich bin neu!')).status, 200);
    const l = await send(monika, WF_CHAT, 'Schaut mal: https://beispiel.de');
    assert.equal(l.status, 422); assert.equal(l.body.error, 'new_member_links');
    // Stummgeschaltet (bestehende Community-Funktion) → auch im Chat
    await s.db.prepare("UPDATE community_members SET muted_until = '2026-12-30T00:00:00.000Z' WHERE community_id = ? AND user_id = 'u-monika'").run(WF);
    const muted = await send(monika, WF_CHAT, 'Darf ich noch schreiben?');
    assert.equal(muted.status, 403);
    assert.equal((await monika.get(`/api/chat/channels/${WF_CHAT}`)).body.me.canPost, false);
    await s.db.prepare("UPDATE community_members SET muted_until = NULL WHERE community_id = ? AND user_id = 'u-monika'").run(WF);
    // Ausschließen aus dem Chat: Moderation (Erika) darf Mitglieder ausschließen, nicht aber Gerd (Eigentümer)
    const wm = await send(werner, WF_CHAT, 'Das ist eine Testnachricht von Werner');
    const gm = await send(gerd, WF_CHAT, 'Und eine von Gerd');
    assert.equal((await erika.post(`/api/chat/messages/${gm.body.message.seq}/ban`, { reason: 'Das sollte nicht gehen.' })).status, 403, 'nicht gegen höhere Rolle');
    assert.equal((await erika.post(`/api/chat/messages/${wm.body.message.seq}/ban`, { reason: 'kurz' })).status, 422, 'Begründung nötig');
    assert.equal((await werner.post(`/api/chat/messages/${gm.body.message.seq}/ban`, { reason: 'Mitglieder dürfen das nicht.' })).status, 403);
    assert.equal((await erika.post(`/api/chat/messages/${wm.body.message.seq}/ban`, { reason: 'Wiederholt beleidigende Nachrichten.' })).status, 200);
    assert.equal((await send(werner, WF_CHAT, 'Bin ich noch drin?')).status, 403);
    assert.ok(!(await werner.get('/api/chats')).body.chats.some((c) => c.id === WF_CHAT), 'ausgeschlossen: nicht mehr in der Übersicht');
    const bans = (await erika.get(`/api/chat/channels/${WF_CHAT}/bans`)).body.bans;
    assert.equal(bans.length, 1); assert.equal(bans[0].name, 'Werner'); assert.doesNotMatch(JSON.stringify(bans), /u-seed|u-werner/);
    assert.equal((await werner.get(`/api/chat/channels/${WF_CHAT}/bans`)).status, 403);
    assert.equal((await del(erika, `/api/chat/channels/${WF_CHAT}/bans/${bans[0].key}`)).status, 200);
    assert.equal((await send(werner, WF_CHAT, 'Wieder da, danke.')).status, 200);
    const log = (await erika.get(`/api/chat/channels/${WF_CHAT}/log`)).body.log.map((x) => x.action);
    assert.deepEqual(log.slice(0, 2), ['unbanned', 'banned']);
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = (SELECT id FROM users WHERE contact = 'werner@example.org') AND kind = 'moderation'").get()).n, 1, 'Werner erfährt vom Ausschluss');
  } finally { await s.stop(); }
});

test('Ankündigungskanal: Mitglieder lesen, nur berechtigte Rollen schreiben; „wichtig“ benachrichtigt', async () => {
  const { s, gerd, helga, erika, hanne } = await setup();
  try {
    assert.equal((await hanne.get(`/api/chat/channels/${WF_ANN}/messages`)).status, 200);
    assert.equal((await send(hanne, WF_ANN, 'Ich will auch was ankündigen')).status, 403);
    assert.equal((await send(erika, WF_ANN, 'Moderation kündigt an')).status, 403, 'Moderation erst nach Freigabe');
    const first = await send(gerd, WF_ANN, 'Nächste Woche fällt der Spaziergang aus.', { important: true });
    assert.equal(first.status, 200);
    assert.equal((await send(gerd, WF_ANN, 'Antwort', { replyTo: first.body.message.seq })).status, 422, 'keine Antworten auf Ankündigungen');
    const note = await s.db.prepare("SELECT title FROM notifications WHERE user_id = (SELECT id FROM users WHERE contact = 'hanne@example.org') AND kind = 'chat' ORDER BY created_at DESC").get();
    assert.match(note.title, /^Wichtig:/);
    // Freigabe für Moderation: nur Administration
    assert.equal((await hanne.post(`/api/communities/${WF}/chat`, { announcementsRole: 'moderator' })).status, 403);
    assert.equal((await erika.post(`/api/communities/${WF}/chat`, { announcementsRole: 'moderator' })).status, 403);
    assert.equal((await helga.post(`/api/communities/${WF}/chat`, { announcementsRole: 'moderator' })).status, 200);
    assert.equal((await send(erika, WF_ANN, 'Jetzt darf die Moderation ankündigen.')).status, 200);
    assert.equal((await gerd.post(`/api/communities/${WF}/chat`, { announcementsRole: 'irgendwer' })).status, 422);
    // Ausschalten: Mitglieder sehen den Kanal nicht mehr, Administration schon (nur lesen); Verlauf bleibt
    assert.equal((await gerd.post(`/api/communities/${WF}/chat`, { announcements: false })).status, 200);
    assert.equal((await hanne.get(`/api/chat/channels/${WF_ANN}`)).status, 404);
    const admin = await gerd.get(`/api/chat/channels/${WF_ANN}`);
    assert.equal(admin.status, 200); assert.ok(admin.body.me.readOnly); assert.equal(admin.body.me.canPost, false);
    assert.equal((await gerd.post(`/api/communities/${WF}/chat`, { announcements: true })).status, 200);
    assert.equal((await hanne.get(`/api/chat/channels/${WF_ANN}/messages`)).body.messages.length, 3, 'Verlauf bleibt erhalten');
    // Neuer Community-Chat (z. B. im Chor) nur durch Administration
    assert.equal((await hanne.post('/api/communities/c-chor/chat', { chat: true })).status, 403, 'fremde Community: keine Verwaltung');
  } finally { await s.stop(); }
});

test('Private Community: Chat nur für Mitglieder; Einschalten durch Eigentümerin', async () => {
  const { s, sabine, monika, werner, gerd, team } = await setup();
  try {
    assert.equal((await monika.post('/api/communities/c-chor/chat', { chat: true })).status, 403);
    const on = await sabine.post('/api/communities/c-chor/chat', { chat: true });
    assert.equal(on.status, 200); const id = on.body.chat.id; assert.ok(id);
    assert.equal((await send(monika, id, 'Probe am Donnerstag?')).status, 200);
    assert.equal((await werner.get(`/api/chat/channels/${id}/messages`)).status, 200);
    for (const c of [gerd, team]) {
      assert.equal((await c.get(`/api/chat/channels/${id}`)).status, 404);
      assert.equal((await c.get(`/api/chat/channels/${id}/messages?after=0`)).status, 404);
    }
    // Wer die Community verlässt, verliert sofort den Zugang
    assert.equal((await werner.post('/api/communities/c-chor/leave')).status, 200);
    assert.equal((await werner.get(`/api/chat/channels/${id}/messages`)).status, 404);
  } finally { await s.stop(); }
});

test('Veranstaltungs-Chat: an die Anmeldung gebunden; private Einladungen geschützt; nach Absage nur lesen', async () => {
  const { s, gerd, helga, hanne, monika, team } = await setup();
  try {
    // Abmelden → kein Zugang mehr
    assert.equal((await send(helga, EV_CHAT, 'Ich bringe Thermoskannen mit.')).status, 200);
    assert.equal((await helga.post('/api/events/e-gluehwein/unregister')).status, 200);
    assert.equal((await helga.get(`/api/chat/channels/${EV_CHAT}/messages`)).status, 200, 'Helga ist Administration der veranstaltenden Community');
    assert.equal((await hanne.post('/api/events/e-gluehwein/register', { companions: 0 })).status, 200);
    assert.equal((await send(hanne, EV_CHAT, 'Gibt es Parkplätze?')).status, 200);
    assert.equal((await hanne.post('/api/events/e-gluehwein/unregister')).status, 200);
    assert.equal((await hanne.get(`/api/chat/channels/${EV_CHAT}/messages`)).status, 404, 'nach Abmeldung kein Zugang');
    // Private Einladung: Monika veranstaltet, Gäste mit Anmeldung lesen mit; Fremde und Team nicht
    const ev = await monika.post('/api/events', { kind: 'private', organizer: { type: 'user' }, title: 'Spieleabend bei Monika', description: 'Wir spielen Brettspiele und trinken Tee. Bringt gern ein Lieblingsspiel mit.',
      category: 'spiele', cover: 'noten', date: '2026-12-20', start: '18:00', end: '21:00', place: { name: 'Bei Monika', address: 'Rosenweg 7, 54321 Musterstadt', district: 'Südstadt' },
      publicVenue: false, accessibility: '', visibility: 'invite', seats: 6, pricing: 'free' });
    assert.equal(ev.status, 200, JSON.stringify(ev.body));
    const eid = ev.body.event.id;
    assert.equal((await monika.post(`/api/events/${eid}/publish`)).status, 200);
    assert.equal((await gerd.post(`/api/events/${eid}/chat`, { enabled: true })).status, 404, 'Fremde sehen die Einladung nicht');
    const chatOn = await monika.post(`/api/events/${eid}/chat`, { enabled: true });
    assert.equal(chatOn.status, 200); const chId = chatOn.body.id;
    const token = (await monika.post(`/api/events/${eid}/invites`, { days: 3, maxUses: 3 })).body.invite.token;
    assert.equal((await hanne.post(`/api/event-invites/${token}/accept`)).status, 200);
    assert.equal((await hanne.get(`/api/chat/channels/${chId}`)).status, 404, 'eingeladen, aber noch nicht angemeldet');
    assert.equal((await hanne.post(`/api/events/${eid}/register`, { companions: 0 })).status, 200);
    const ok = await hanne.get(`/api/chat/channels/${chId}`);
    assert.equal(ok.status, 200);
    assert.doesNotMatch(JSON.stringify(ok.body), /Rosenweg/, 'keine Adresse im Chat');
    assert.equal(ok.body.members, null, 'keine Teilnehmerliste/-zahl im Veranstaltungs-Chat');
    for (const c of [gerd, team, helga]) {
      assert.equal((await c.get(`/api/chat/channels/${chId}`)).status, 404);
      assert.equal((await c.get(`/api/chat/channels/${chId}/messages`)).status, 404);
      assert.equal((await c.get(`/api/events/${eid}/chat`)).status, 404);
    }
    // Absage: nur noch lesen
    const m = await send(hanne, chId, 'Ich freue mich!');
    assert.equal(m.status, 200);
    assert.equal((await monika.post(`/api/events/${eid}/cancel`, { reason: 'Ich bin leider krank geworden.' })).status, 200);
    assert.equal((await send(hanne, chId, 'Gute Besserung!')).status, 403);
    assert.ok((await hanne.get(`/api/chat/channels/${chId}`)).body.me.readOnly);
    assert.equal((await patch(hanne, `/api/chat/messages/${m.body.message.seq}`, { text: 'geändert' })).status, 409);
  } finally { await s.stop(); }
});

test('Moderation im Chat: Rangfolge, Begründung, Benachrichtigung; Veranstalter moderieren ihren Chat', async () => {
  const { s, gerd, erika, hanne, helga } = await setup();
  try {
    const hm = await send(hanne, WF_CHAT, 'Ein unfreundlicher Satz');
    const gm = await send(gerd, WF_CHAT, 'Nachricht des Eigentümers');
    const em = await send(erika, WF_CHAT, 'Nachricht der Moderation');
    assert.equal((await hanne.post(`/api/chat/messages/${gm.body.message.seq}/remove`, { reason: 'Mitglieder dürfen nicht moderieren' })).status, 403);
    assert.equal((await erika.post(`/api/chat/messages/${gm.body.message.seq}/remove`, { reason: 'Nicht gegen den Eigentümer' })).status, 403);
    assert.equal((await erika.post(`/api/chat/messages/${em.body.message.seq}/remove`, { reason: 'Eigene Nachricht entfernen geht nicht' })).status, 403);
    assert.equal((await erika.post(`/api/chat/messages/${hm.body.message.seq}/remove`, { reason: 'zu kurz' })).status, 422);
    const ok = await erika.post(`/api/chat/messages/${hm.body.message.seq}/remove`, { reason: 'Bitte freundlich bleiben, siehe Regeln.' });
    assert.equal(ok.status, 200);
    assert.equal((await erika.post(`/api/chat/messages/${hm.body.message.seq}/remove`, { reason: 'Noch einmal entfernen.' })).status, 409);
    const forHanne = (await hanne.get(`/api/chat/messages/${hm.body.message.seq}`)).body.message;
    assert.equal(forHanne.removed, true); assert.equal(forHanne.removedReason, 'Bitte freundlich bleiben, siehe Regeln.');
    const forOthers = (await helga.get(`/api/chat/messages/${hm.body.message.seq}`)).body.message;
    assert.equal(forOthers.text, null); assert.equal(forOthers.removedReason, null);
    assert.equal((await gerd.post(`/api/chat/messages/${em.body.message.seq}/remove`, { reason: 'Eigentümer darf alles entfernen.' })).status, 200);
    const row = await s.db.prepare('SELECT purge_after FROM chat_messages WHERE seq = ?').get(hm.body.message.seq);
    assert.ok(row.purge_after > '2027-03-01', 'Aufbewahrung 90 Tage');
    // Veranstaltung: Gerd (Verwaltung) moderiert, Helga als Administration der Community ebenfalls
    assert.equal((await hanne.post('/api/events/e-gluehwein/register', { companions: 0 })).status, 200);
    const evm = await send(hanne, EV_CHAT, 'Frage zur Anreise');
    assert.equal((await gerd.post(`/api/chat/messages/${evm.body.message.seq}/remove`, { reason: 'Test der Veranstalter-Moderation.' })).status, 200);
    const gev = (await gerd.get(`/api/chat/channels/${EV_CHAT}/messages`)).body.messages.find((m) => m.mine);
    assert.equal((await helga.post(`/api/chat/messages/${gev.seq}/remove`, { reason: 'Veranstalter entfernen sich nicht gegenseitig.' })).status, 403);
    // Purge nach Frist: Inhalt weg
    const later = await start({ dir: s.tmp, now: '2027-04-01T10:00' });
    try { assert.equal((await later.db.prepare('SELECT body FROM chat_messages WHERE seq = ?').get(hm.body.message.seq)).body, ''); } finally { await later.stop(); }
  } finally { await s.stop(); }
});

test('Melden: Community-Chat zuerst vor Ort, Veranstaltungs-Chat beim Team; Team sieht nur Gemeldetes', async () => {
  const { s, gerd, erika, hanne, werner, helga, monika, team } = await setup();
  try {
    const wm = await send(werner, WF_CHAT, 'Kauft meine Wundertabletten, nur heute günstig!');
    const seq = String(wm.body.message.seq);
    assert.equal((await werner.post('/api/reports', { targetType: 'chat_message', targetId: seq, reason: 'spam' })).status, 422, 'eigene Nachricht nicht melden');
    assert.equal((await monika.post('/api/reports', { targetType: 'chat_message', targetId: seq, reason: 'spam' })).status, 404, 'nur wer mitlesen darf, meldet');
    const r = await hanne.post('/api/reports', { targetType: 'chat_message', targetId: seq, reason: 'spam', details: 'Werbung' });
    assert.equal(r.status, 200);
    assert.equal((await s.db.prepare('SELECT community_id FROM reports WHERE id = ?').get(r.body.report.id)).community_id, WF);
    // Gemeldet: Verfasser kann nicht mehr still bearbeiten
    assert.equal((await patch(werner, `/api/chat/messages/${seq}`, { text: 'Harmloser Text' })).status, 409);
    // Moderation vor Ort sieht die Meldung (ohne meldende Person) und entfernt
    const list = (await erika.get(`/api/communities/${WF}/reports`)).body.reports;
    const item = list.find((x) => x.targetType === 'chat_message');
    assert.ok(item); assert.match(item.target.body, /Wundertabletten/); assert.equal(item.reporter, undefined);
    assert.doesNotMatch(JSON.stringify(item), /Hanne/);
    assert.equal((await erika.post(`/api/communities/${WF}/reports/${item.id}/decide`, { decision: 'remove', note: 'Werbung ist hier nicht erlaubt.' })).status, 200);
    assert.equal((await s.db.prepare('SELECT status FROM chat_messages WHERE seq = ?').get(Number(seq))).status, 'removed');
    // Löschen einer gemeldeten Nachricht: im Chat weg, Inhalt bleibt für die Meldung
    const hm = await send(helga, WF_CHAT, 'Noch eine fragwürdige Nachricht');
    assert.equal((await hanne.post('/api/reports', { targetType: 'chat_message', targetId: String(hm.body.message.seq), reason: 'inappropriate' })).status, 200);
    const nm = await send(hanne, WF_CHAT, 'Ganz normale Nachricht');
    assert.equal((await del(helga, `/api/chat/messages/${hm.body.message.seq}`)).status, 200);
    const kept = await s.db.prepare('SELECT status, body FROM chat_messages WHERE seq = ?').get(hm.body.message.seq);
    assert.equal(kept.status, 'deleted'); assert.equal(kept.body, 'Noch eine fragwürdige Nachricht');
    // Team: sieht gemeldete Nachricht, nicht aber den Chat
    assert.equal((await team.get(`/api/chat/channels/${WF_CHAT}/messages`)).status, 404);
    assert.equal((await team.get(`/api/chat/messages/${nm.body.message.seq}`)).status, 404);
    // Veranstaltungs-Chat → direkt beim Team
    const em = await send(helga, EV_CHAT, 'Belästigende Nachricht im Veranstaltungs-Chat');
    assert.equal((await gerd.post('/api/reports', { targetType: 'chat_message', targetId: String(em.body.message.seq), reason: 'harassment' })).status, 200);
    const q = (await team.get('/api/team/reports?type=chat_message')).body;
    const ev = (q.reports || q.items || []).find((x) => x.targetId === String(em.body.message.seq));
    assert.ok(ev, 'Meldung im Team-Dashboard');
    assert.equal(ev.target.chat.kind, 'event');
    const m = await team.post(`/api/team/reports/${ev.id}/measure`, { measure: 'remove_chat_message', reason: 'Belästigung, entfernt durch das Team.' });
    assert.equal(m.status, 200, JSON.stringify(m.body));
    assert.equal((await s.db.prepare('SELECT status FROM chat_messages WHERE seq = ?').get(em.body.message.seq)).status, 'removed');
    assert.equal((await team.post(`/api/team/reports/${ev.id}/measure`, { measure: 'remove_post', reason: 'Falsche Maßnahme zum Typ.' })).status, 422);
  } finally { await s.stop(); }
});

test('Blockieren: gilt für die Person, blendet Nachrichten aus, keine Benachrichtigungen; aufhebbar', async () => {
  const { s, hanne, werner } = await setup();
  try {
    const wm = await send(werner, WF_CHAT, 'Hallo Hanne, wie geht es?');
    const b = await hanne.post('/api/me/blocks', { messageSeq: wm.body.message.seq });
    assert.equal(b.status, 200); assert.equal(b.body.name, 'Werner');
    assert.equal((await werner.post('/api/me/blocks', { messageSeq: wm.body.message.seq })).status, 422, 'sich selbst nicht');
    const msgs = (await hanne.get(`/api/chat/channels/${WF_CHAT}/messages`)).body.messages;
    const hidden = msgs.find((m) => m.seq === wm.body.message.seq);
    assert.equal(hidden.blocked, true); assert.equal(hidden.text, null);
    // Auch neue Nachrichten und Antworten: ausgeblendet, keine Benachrichtigung, nicht ungelesen
    const hm = await send(hanne, WF_CHAT, 'Meine eigene Nachricht');
    await s.db.prepare("UPDATE notifications SET read_at = '2026-12-07T10:00:00Z' WHERE user_id = (SELECT id FROM users WHERE contact = 'hanne@example.org')").run();
    await send(werner, WF_CHAT, 'Antwort an dich', { replyTo: hm.body.message.seq });
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = (SELECT id FROM users WHERE contact = 'hanne@example.org') AND read_at IS NULL").get()).n, 0);
    const ov = (await hanne.get('/api/chats')).body.chats.find((c) => c.id === WF_CHAT);
    assert.equal(ov.unread, 0); assert.notEqual(ov.last.author, 'Werner');
    const list = (await hanne.get('/api/me/blocks')).body.blocks;
    assert.equal(list.length, 1); assert.doesNotMatch(JSON.stringify(list), /u-seed|werner@/);
    assert.equal((await del(werner, `/api/me/blocks/${list[0].key}`)).status, 404, 'fremde Blockierung nicht aufhebbar');
    assert.equal((await del(hanne, `/api/me/blocks/${list[0].key}`)).status, 200);
    assert.equal((await hanne.get(`/api/chat/messages/${wm.body.message.seq}`)).body.message.text, 'Hallo Hanne, wie geht es?');
  } finally { await s.stop(); }
});

test('Ungelesen, Lesestand, Benachrichtigungen ohne Flut und Stummschalten', async () => {
  const { s, gerd, hanne, werner } = await setup();
  try {
    const uid = (await s.db.prepare("SELECT id FROM users WHERE contact = 'werner@example.org'").get()).id;
    const count = async () => (await s.db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND kind = 'chat' AND read_at IS NULL").get(uid)).n;
    // Voreinstellung Community-Chat: nur Antworten
    await send(hanne, WF_CHAT, 'Erste Nachricht an alle');
    assert.equal(await count(), 0);
    const ov = (await werner.get('/api/chats')).body;
    assert.equal(ov.chats.find((c) => c.id === WF_CHAT).unread, 3, '2 fremde Beispielnachrichten + 1 neue (die eigene zählt nicht)');
    // „Alle Nachrichten“: höchstens eine ungelesene Benachrichtigung pro Chat
    assert.equal((await put(werner, `/api/chat/channels/${WF_CHAT}/settings`, { notify: 'all' })).status, 200);
    for (let i = 0; i < 5; i++) await send(hanne, WF_CHAT, `Nachricht Nummer ${i}`);
    assert.equal(await count(), 1, 'keine Flut');
    // Gelesen → Benachrichtigung erledigt, ungelesen 0
    assert.equal((await werner.post(`/api/chat/channels/${WF_CHAT}/read`, {})).status, 200);
    assert.equal(await count(), 0);
    assert.equal((await werner.get('/api/chats')).body.chats.find((c) => c.id === WF_CHAT).unread, 0);
    assert.equal((await werner.post(`/api/chat/channels/${WF_CHAT}/read`, { seq: 999999 })).status, 200, 'Lesestand wird begrenzt');
    // Stummschalten: nichts, auch keine Antworten
    assert.equal((await put(werner, `/api/chat/channels/${WF_CHAT}/settings`, { muteDays: 7 })).status, 200);
    const w = await send(werner, WF_CHAT, 'Werner fragt etwas');
    await send(gerd, WF_CHAT, 'Gerd antwortet', { replyTo: w.body.message.seq });
    assert.equal(await count(), 0);
    assert.equal((await put(werner, `/api/chat/channels/${WF_CHAT}/settings`, { muteDays: 3 })).status, 422);
    assert.equal((await put(werner, `/api/chat/channels/${WF_CHAT}/settings`, { notify: 'laut' })).status, 422);
    assert.equal((await put(werner, `/api/chat/channels/${WF_CHAT}/settings`, { muteDays: 0, notify: 'replies' })).status, 200);
    await send(gerd, WF_CHAT, 'Gerd antwortet noch einmal', { replyTo: w.body.message.seq });
    assert.equal(await count(), 1);
    assert.match((await s.db.prepare("SELECT title FROM notifications WHERE user_id = ? AND kind = 'chat' AND read_at IS NULL").get(uid)).title, /geantwortet/);
    // Lesestand anderer ist nicht abrufbar (keine Lesebestätigungen)
    const view = (await gerd.get(`/api/chat/channels/${WF_CHAT}/messages`)).body;
    assert.doesNotMatch(JSON.stringify(view), /readBy|seenBy|last_seq/);
  } finally { await s.stop(); }
});

test('Rate-Limit gegen Spam', async () => {
  const { s, hanne } = await setup();
  try {
    let last;
    for (let i = 0; i < 13; i++) last = await send(hanne, WF_CHAT, `Spam ${i}`);
    assert.equal(last.status, 429);
  } finally { await s.stop(); }
});

test('Bilder: nur PNG/JPEG, nur im eigenen Chat, nur für Berechtigte abrufbar', async () => {
  const { s, hanne, werner, monika, team } = await setup();
  try {
    assert.equal((await upload(s, monika, `/api/chat/channels/${WF_CHAT}/uploads`)).status, 404);
    assert.equal((await upload(s, hanne, `/api/chat/channels/${WF_CHAT}/uploads`, Buffer.from('MZ\x90\x00 fake exe'), 'application/octet-stream')).status, 415);
    assert.equal((await upload(s, hanne, `/api/chat/channels/${WF_CHAT}/uploads`, Buffer.from('<svg/>'), 'image/png')).status, 422);
    const up = await upload(s, hanne, `/api/chat/channels/${WF_CHAT}/uploads`);
    assert.equal(up.status, 200);
    // Bild aus einem anderen Chat einsetzen geht nicht
    await hanne.post('/api/events/e-gluehwein/register', { companions: 0 });
    assert.equal((await send(hanne, EV_CHAT, 'Bild?', { images: [up.body.upload.id] })).status, 422);
    const m = await send(hanne, WF_CHAT, 'Foto vom Weg', { images: [{ id: up.body.upload.id, alt: 'Waldweg im Nebel' }] });
    assert.equal(m.status, 200); assert.equal(m.body.message.images.length, 1); assert.equal(m.body.message.images[0].alt, 'Waldweg im Nebel');
    const url = m.body.message.images[0].url;
    const get = async (c) => (await fetch(s.base + url, { headers: c?.cookie ? { Cookie: c.cookie } : {} })).status;
    assert.equal(await get(werner), 200);
    for (const c of [monika, team, null]) assert.equal(await get(c), 404);
    assert.equal((await send(hanne, WF_CHAT, 'Noch einmal', { images: [up.body.upload.id] })).status, 422, 'Bild nur einmal verwendbar');
  } finally { await s.stop(); }
});

test('Echtzeit: Datenstrom nur mit Anmeldung, nur Signale ohne Inhalte, nur an Berechtigte', async () => {
  const { s, hanne, werner, monika } = await setup();
  try {
    const anonStream = await fetch(`${s.base}/api/chat/stream`);
    assert.equal(anonStream.status, 401);
    const text = 'Geheimer Inhalt nur für Mitglieder';
    const [w, m] = await Promise.all([
      await readStream(s, werner, { count: 1, ms: 3000, after: () => setTimeout(() => send(hanne, WF_CHAT, text), 100) }),
      await readStream(s, monika, { count: 1, ms: 1500 }),
    ]);
    assert.equal(w.status, 200); assert.match(w.type, /text\/event-stream/);
    assert.equal(w.events.length, 1); assert.equal(w.events[0].data.channelId, WF_CHAT); assert.equal(w.events[0].data.type, 'message');
    assert.doesNotMatch(w.raw, /Geheimer Inhalt/, 'keine Inhalte im Datenstrom');
    assert.equal(m.events.length, 0, 'Nicht-Mitglied bekommt kein Signal');
    // Nach Signal: Nachholen ab dem bekannten Stand (z. B. nach Verbindungsabbruch)
    const got = (await werner.get(`/api/chat/channels/${WF_CHAT}/messages?after=${w.events[0].data.seq - 1}`)).body.messages;
    assert.equal(got[0].text, text);
    // Abmelden schließt den Datenstrom
    const ctrl = new AbortController();
    const res = await fetch(`${s.base}/api/chat/stream`, { headers: { Cookie: werner.cookie }, signal: ctrl.signal });
    const reader = res.body.getReader();
    await reader.read();
    await werner.post('/api/auth/logout');
    let closed = false;
    const t = setTimeout(() => ctrl.abort(), 2000);
    try { for (;;) { const { done } = await reader.read(); if (done) { closed = true; break; } } } catch { /* abgebrochen */ }
    clearTimeout(t);
    assert.equal(closed, true, 'Datenstrom endet beim Abmelden');
  } finally { await s.stop(); }
});

test('Gemeinde-Mitteilung erscheint als Verweis im Ankündigungskanal der offiziellen Community', async () => {
  const { s, monika } = await setup();
  try {
    const kultur = await login(s.base, 'kultur@example.org');
    const anna = await login(s.base, 'anna-chat@example.org', { firstName: 'Anna', plz: '54321', rulesAccepted: true });
    const oc = await kultur.post('/api/municipalities/musterstadt/official-community');
    assert.equal(oc.status, 200);
    const slug = oc.body.community.slug;
    assert.equal((await anna.post(`/api/communities/${slug}/join`)).status, 200);
    // Monika folgt der Gemeinde (Beispieldaten) und tritt ebenfalls bei → keine doppelte Benachrichtigung
    assert.equal((await monika.post(`/api/communities/${slug}/join`)).status, 200);
    const p = await kultur.post('/api/municipalities/musterstadt/posts', { category: 'information', title: 'Wasserleitung: Sperrung am Montag', body: 'Am Montag ist die Hauptstraße wegen Arbeiten an der Wasserleitung von 8 bis 16 Uhr gesperrt.' });
    assert.equal(p.status, 200, JSON.stringify(p.body));
    assert.equal((await kultur.post(`/api/municipalities/musterstadt/posts/${p.body.post.id}/publish`, {})).status, 200);
    const chats = (await anna.get('/api/chats')).body.chats;
    const ann = chats.find((c) => c.kind === 'announcements');
    assert.ok(ann, 'Ankündigungskanal wurde angelegt');
    const msgs = (await anna.get(`/api/chat/channels/${ann.id}/messages`)).body.messages;
    const last = msgs.at(-1);
    assert.equal(last.ref.type, 'municipal_post'); assert.equal(last.ref.title, 'Wasserleitung: Sperrung am Montag');
    assert.equal(last.author.badge, 'Offiziell'); assert.equal(last.canBlock, false);
    assert.equal((await send(anna, ann.id, 'Ich will auch ankündigen')).status, 403);
    const notes = async (who) => (await s.db.prepare("SELECT kind FROM notifications WHERE user_id = (SELECT id FROM users WHERE contact = ?) AND created_at >= '2026-12-07'").all(who)).map((r) => r.kind);
    assert.ok((await notes('anna-chat@example.org')).includes('chat'));
    const mk = await notes('monika@example.org');
    assert.equal(mk.filter((k) => k === 'municipal_post').length, 1); assert.equal(mk.filter((k) => k === 'chat').length, 0, 'Folgende nicht doppelt');
    assert.equal((await s.db.prepare("SELECT COUNT(*) AS n FROM tenant_posts WHERE id = ?").get(p.body.post.id)).n, 1, 'Mitteilung bleibt eine Quelle');
  } finally { await s.stop(); }
});
