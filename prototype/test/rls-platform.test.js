// Phase 14: Row-Level Security für Gemeinden, Organisationen, Communities, Beiträge, Chats, Veranstaltungen, Angebote,
// Buchungen und Benachrichtigungen (Migration 012).
// Geprüft wird direkt auf der Datenbankebene mit der App-Rolle (so, als hätte der Code eine Prüfung vergessen) und
// über die API (fremde Kennungen). Testdaten legt die Eigentümerverbindung (s.db) an; bestehende Daten werden nicht verändert,
// jede Prüfung läuft in einer eigenen Testdatenbank.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { start, client, login } from './helpers.js';
import { createDatabase } from '../server/db.js';

const WF = 'c-wanderfreunde';
const WF_CHAT = 'ch-seed-wf';
const VORSTAND = 'c-vorstand'; // versteckt, Eigentümerin Sabine
const person = async (s, name) => await login(s.base, `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@example.org`, { firstName: name, plz: '54321', rulesAccepted: true });

async function fixtures(s) {
  const one = async (sql, ...p) => (await s.db.prepare(sql).get(...p));
  const ids = {
    sabine: (await one("SELECT user_id FROM community_members WHERE community_id = ? AND role = 'owner'", VORSTAND)).user_id,
    gerd: 'u-gerd', werner: 'u-seed-werner', helga: 'u-seed-helga', kultur: 'u-kultur', rathaus: 'u-rathaus', monika: 'u-monika', ines: 'u-ines',
  };
  ids.inesOrg = (await one("SELECT provider_id FROM org_members WHERE user_id = 'u-ines' AND role = 'owner'")).provider_id;
  ids.otherOrg = (await one('SELECT provider_id FROM org_members WHERE provider_id <> ? AND user_id <> ? ORDER BY provider_id LIMIT 1', ids.inesOrg, 'u-ines')).provider_id;
  const ts = new Date('2026-12-07T09:00:00Z').toISOString();
  // Geheimer Beitrag und Chat in der versteckten Community, Entwurfsangebot einer fremden Organisation, fremde Benachrichtigung
  await s.db.prepare(`INSERT INTO community_posts (id, community_id, author_id, kind, title, body, pinned, status, created_at, updated_at, published_at)
    VALUES ('post-geheim', ?, ?, 'post', '', 'Interner Vorstandsbeschluss', 0, 'published', ?, ?, ?)`).run(VORSTAND, ids.sabine, ts, ts, ts);
  await s.db.prepare("INSERT INTO chat_channels (id, kind, community_id, status, post_role, created_by, created_at, updated_at) VALUES ('ch-geheim', 'community', ?, 'active', 'member', ?, ?, ?)").run(VORSTAND, ids.sabine, ts, ts);
  const seq = (await s.db.prepare("INSERT INTO chat_messages (channel_id, author_id, body, important, created_at) VALUES ('ch-geheim', ?, 'Nur für den Vorstand', 0, ?) RETURNING seq").get(ids.sabine, ts)).seq;
  await s.db.prepare(`INSERT INTO org_offers (id, provider_id, type, title, description, conditions, price_note, status, created_by, created_at, updated_at)
    VALUES ('of-entwurf', ?, 'aktion', 'Geheime Aktion', 'Noch nicht veröffentlicht', '', '', 'draft', NULL, ?, ?)`).run(ids.otherOrg, ts, ts);
  await s.db.prepare("INSERT INTO notifications (id, user_id, kind, title, body, created_at) VALUES ('n-fremd', ?, 'staff', 'Nur für Sabine', 'privat', ?)").run(ids.sabine, ts);
  return { ...ids, secretSeq: seq };
}

test('RLS Datenbankebene: ohne Kontext und als fremde Person keine geschützten Zeilen; Öffentliches bleibt sichtbar', async (t) => {
  const s = await start();
  try {
    if (!s.role) { t.skip('Keine Test-App-Rolle verfügbar'); return; }
    const f = await fixtures(s);
    const app = createDatabase({ url: s.database.url, poolMax: 1, role: s.role });
    const n = async (sql, ...p) => (await app.prepare(sql).get(...p)).n;
    const as = (uid, fn) => app.tx(async () => { await app.setUser(uid); return await fn(); });
    try {
      // Ohne Kontext (vergessene Anmeldung/Prüfung)
      for (const [sql, label] of [
        ['SELECT COUNT(*)::int AS n FROM notifications', 'Benachrichtigungen'],
        ['SELECT COUNT(*)::int AS n FROM chat_messages', 'Chatnachrichten'],
        ['SELECT COUNT(*)::int AS n FROM tenant_members', 'Mitarbeitende von Gemeinden'],
        ['SELECT COUNT(*)::int AS n FROM tenant_log', 'Verlauf der Gemeinden'],
        ['SELECT COUNT(*)::int AS n FROM tenant_followers', 'Folgende'],
        ['SELECT COUNT(*)::int AS n FROM org_members', 'Mitglieder von Organisationen'],
        ['SELECT COUNT(*)::int AS n FROM org_log', 'Verlauf der Organisationen'],
        ['SELECT COUNT(*)::int AS n FROM org_applications', 'Anträge'],
        ['SELECT COUNT(*)::int AS n FROM bookings', 'Buchungen'],
        ["SELECT COUNT(*)::int AS n FROM org_offers WHERE status <> 'published'", 'Angebotsentwürfe'],
        [`SELECT COUNT(*)::int AS n FROM communities WHERE id = '${VORSTAND}'`, 'versteckte Community'],
        [`SELECT COUNT(*)::int AS n FROM community_members WHERE community_id = '${VORSTAND}'`, 'Mitglieder der versteckten Community'],
        ["SELECT COUNT(*)::int AS n FROM community_posts WHERE id = 'post-geheim'", 'Beitrag der versteckten Community'],
        ['SELECT COUNT(*)::int AS n FROM community_log', 'Community-Verlauf'],
        ['SELECT COUNT(*)::int AS n FROM community_join_requests', 'Beitrittsanfragen'],
        ["SELECT COUNT(*)::int AS n FROM activities WHERE status <> 'published' OR visibility <> 'public'", 'Entwürfe, private und Community-Veranstaltungen'],
      ]) assert.equal(await n(sql), 0, `ohne Kontext: ${label}`);
      // Öffentliches bleibt lesbar (keine kaputten Seiten)
      assert.ok(await n("SELECT COUNT(*)::int AS n FROM communities WHERE visibility = 'public'") > 0, 'öffentliche Communities');
      assert.ok(await n(`SELECT COUNT(*)::int AS n FROM community_posts WHERE community_id = '${WF}'`) > 0, 'Beiträge öffentlicher Communities');
      assert.ok(await n("SELECT COUNT(*)::int AS n FROM org_offers WHERE status = 'published'") > 0, 'veröffentlichte Angebote');
      assert.ok(await n("SELECT COUNT(*)::int AS n FROM activities WHERE status = 'published' AND visibility = 'public'") > 0, 'öffentliche Veranstaltungen');
      assert.ok(await n(`SELECT ciruno_community_member_count('${VORSTAND}')::int AS n`) > 0, 'Anzahl ohne Personen');

      // Fremde Gemeinde: Musterstadt-Mitarbeitende sehen nichts von Beispielhausen (und umgekehrt)
      assert.ok(await as(f.kultur, () => n("SELECT COUNT(*)::int AS n FROM tenant_members WHERE tenant_id = 't-musterstadt'")) > 0);
      assert.equal(await as(f.kultur, () => n("SELECT COUNT(*)::int AS n FROM tenant_members WHERE tenant_id = 't-beispielhausen'")), 0, 'fremde Gemeinde: Mitarbeitende');
      assert.equal(await as(f.kultur, () => n("SELECT COUNT(*)::int AS n FROM tenant_log WHERE tenant_id = 't-beispielhausen'")), 0, 'fremde Gemeinde: Verlauf');
      assert.equal(await as(f.rathaus, () => n("SELECT COUNT(*)::int AS n FROM tenant_members WHERE tenant_id = 't-musterstadt'")), 0, 'umgekehrt ebenso');
      // Eigene Gemeinde: Folgende nur als Zahl, nie als Personen
      assert.equal(await as(f.kultur, () => n("SELECT COUNT(*)::int AS n FROM tenant_followers WHERE tenant_id = 't-musterstadt'")), 0, 'Gemeinde sieht keine Folgenden');
      assert.equal(await as(f.kultur, () => n("SELECT ciruno_tenant_follower_count('t-musterstadt')::int AS n")), 1, '… aber ihre Anzahl');
      assert.equal(await as(f.monika, () => n("SELECT COUNT(*)::int AS n FROM tenant_followers WHERE tenant_id = 't-musterstadt'")), 1, 'die Person selbst sieht ihr Folgen');

      // Fremde Organisation
      assert.ok(await as(f.ines, () => n('SELECT COUNT(*)::int AS n FROM org_members WHERE provider_id = ?', f.inesOrg)) > 0);
      assert.equal(await as(f.ines, () => n('SELECT COUNT(*)::int AS n FROM org_members WHERE provider_id = ?', f.otherOrg)), 0, 'fremde Organisation: Mitglieder');
      assert.equal(await as(f.ines, () => n('SELECT COUNT(*)::int AS n FROM org_log WHERE provider_id = ?', f.otherOrg)), 0, 'fremde Organisation: Verlauf');
      assert.equal(await as(f.ines, () => n("SELECT COUNT(*)::int AS n FROM org_offers WHERE id = 'of-entwurf'")), 0, 'fremder Angebotsentwurf');

      // Fremde Community und fremde Nachrichten
      assert.equal(await as(f.gerd, () => n("SELECT COUNT(*)::int AS n FROM chat_messages WHERE channel_id = 'ch-geheim'")), 0, 'fremder Chat');
      assert.equal(await as(f.gerd, () => n('SELECT COUNT(*)::int AS n FROM chat_messages WHERE seq = ?', f.secretSeq)), 0, 'fremde Nachricht per ID');
      assert.equal(await as(f.gerd, () => n("SELECT COUNT(*)::int AS n FROM community_posts WHERE id = 'post-geheim'")), 0, 'fremder Beitrag per ID');
      assert.equal(await as(f.gerd, () => n(`SELECT COUNT(*)::int AS n FROM communities WHERE id = '${VORSTAND}'`)), 0, 'versteckte Community existiert nicht');
      assert.equal(await as(f.sabine, () => n('SELECT COUNT(*)::int AS n FROM chat_messages WHERE seq = ?', f.secretSeq)), 1, 'Mitglied sieht die Nachricht');
      assert.equal(await as(f.sabine, () => n("SELECT COUNT(*)::int AS n FROM community_posts WHERE id = 'post-geheim'")), 1, 'Mitglied sieht den Beitrag');
      assert.ok(await as(f.werner, () => n('SELECT COUNT(*)::int AS n FROM chat_messages WHERE channel_id = ?', WF_CHAT)) > 0, 'eigener Community-Chat');
      // Team: Chats nur, wenn gemeldet
      assert.equal(await as('u-team', () => n('SELECT COUNT(*)::int AS n FROM chat_messages WHERE seq = ?', f.secretSeq)), 0, 'Team liest Chats nicht mit');
      await s.db.prepare("INSERT INTO reports (id, target_type, target_id, reason, status, reporter_id, created_at, updated_at) VALUES ('rp-x', 'chat_message', ?, 'spam', 'open', ?, now(), now())").run(String(f.secretSeq), f.sabine).catch(() => null);
      const reported = await s.db.prepare("SELECT 1 FROM reports WHERE id = 'rp-x'").get();
      if (reported) assert.equal(await as('u-team', () => n('SELECT COUNT(*)::int AS n FROM chat_messages WHERE seq = ?', f.secretSeq)), 1, 'gemeldete Nachricht: Team sieht genau diese');

      // Benachrichtigungen: nur eigene
      assert.equal(await as(f.monika, () => n("SELECT COUNT(*)::int AS n FROM notifications WHERE id = 'n-fremd'")), 0, 'fremde Benachrichtigung');
      assert.equal(await as(f.sabine, () => n("SELECT COUNT(*)::int AS n FROM notifications WHERE id = 'n-fremd'")), 1);
      assert.equal((await as(f.monika, () => app.prepare("UPDATE notifications SET read_at = now() WHERE id = 'n-fremd'").run())).changes, 0, 'fremde Benachrichtigung nicht änderbar');
    } finally { await app.close(); }
  } finally { await s.stop(); }
});

test('RLS Rechte: keine Selbst-Erhöhung; Organisationsrolle ≠ Community-Rolle; Einladung nur mit gültigem Link; Buchungen nur für Veranstalter', async (t) => {
  const s = await start();
  try {
    if (!s.role) { t.skip('Keine Test-App-Rolle verfügbar'); return; }
    const f = await fixtures(s);
    const app = createDatabase({ url: s.database.url, poolMax: 2, role: s.role });
    const as = (uid, fn) => app.tx(async () => { await app.setUser(uid); return await fn(); });
    const rls = /row-level security/;
    try {
      // Mitglied macht sich selbst zur Administration / Eigentümerin
      assert.equal((await as(f.werner, () => app.prepare("UPDATE community_members SET role = 'owner' WHERE community_id = ? AND user_id = ?").run(WF, f.werner))).changes, 0, 'eigene Rolle nicht erhöhbar');
      await assert.rejects(as(f.werner, () => app.prepare("INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES ('c-chor', ?, 'admin', now()) ON CONFLICT DO NOTHING").run(f.helga)), rls, 'fremde Person als Admin eintragen');
      await assert.rejects(as(f.helga, () => app.prepare("INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES ('c-schach', ?, 'admin', now())").run(f.helga)), rls, 'sich selbst als Admin eintragen');
      // Gemeinde/Organisation: ohne gültigen Einladungslink keine Selbst-Aufnahme; mit Freigabe (nach Tokenprüfung im Code) ja
      await assert.rejects(as(f.werner, () => app.prepare("INSERT INTO tenant_members (tenant_id, user_id, role, created_at) VALUES ('t-musterstadt', ?, 'owner', now())").run(f.werner)), rls, 'Gemeinde: Selbst-Aufnahme ohne Link');
      await assert.rejects(as(f.werner, () => app.prepare("INSERT INTO org_members (provider_id, user_id, role, permissions, created_at) VALUES (?, ?, 'owner', '[]', now())").run(f.inesOrg, f.werner)), rls, 'Organisation: Selbst-Aufnahme ohne Link');
      await assert.rejects(as(f.werner, async () => { await app.grant('tenant_invite', 't-beispielhausen'); await app.prepare("INSERT INTO tenant_members (tenant_id, user_id, role, created_at) VALUES ('t-musterstadt', ?, 'editor', now())").run(f.werner); }), rls, 'Freigabe für eine andere Gemeinde hilft nicht');
      const ok = await app.tx(async () => { await app.setUser(f.werner); await app.grant('tenant_invite', 't-musterstadt');
        await app.prepare("INSERT INTO tenant_members (tenant_id, user_id, role, created_at) VALUES ('t-musterstadt', ?, 'editor', now())").run(f.werner);
        const r = (await app.prepare("SELECT COUNT(*)::int AS n FROM tenant_members WHERE tenant_id = 't-musterstadt'").get()).n;
        throw Object.assign(new Error('rollback'), { r });
      }).catch((e) => e.r);
      assert.ok(ok > 1, 'mit gültiger Freigabe: aufgenommen und sieht danach die eigene Verwaltung (zurückgerollt)');
      // Organisationsrolle verleiht keine Community-Rechte (auch nicht für betriebene Communities)
      assert.equal((await as(f.ines, () => app.prepare("UPDATE communities SET tagline = 'übernommen' WHERE id = ?").run(WF))).changes, 0, 'Organisation ändert keine fremde Community');
      assert.equal((await as(f.ines, () => app.prepare("UPDATE community_members SET muted_until = '2099-01-01' WHERE community_id = ?").run(WF))).changes, 0, 'keine Moderation ohne Community-Rolle');
      // Gemeinderolle verleiht keine Rechte in fremden Organisationen
      assert.equal((await as(f.kultur, () => app.prepare("UPDATE org_members SET role = 'member' WHERE provider_id = ?").run(f.inesOrg))).changes, 0);
      // Buchungen (Rückrufnummern, Fragen): Mitglied sieht keine fremden, Community-Administration als Veranstalterin schon
      // Seed: Helga ist für e-gluehwein (Community-Veranstaltung der Wanderfreunde, Eigentümer Gerd) angemeldet
      const helgaB = "SELECT COUNT(*)::int AS n FROM bookings WHERE activity_id = 'e-gluehwein' AND user_id = 'u-seed-helga'";
      assert.equal(await as(f.werner, async () => (await app.prepare(helgaB).get()).n), 0, 'Mitglied sieht keine fremde Buchung');
      assert.equal(await as(f.ines, async () => (await app.prepare(helgaB).get()).n), 0, 'Außenstehende sehen keine fremde Buchung');
      assert.equal(await as(f.gerd, async () => (await app.prepare(helgaB).get()).n), 1, 'Veranstalter (Community-Eigentümer) sieht sie');
      assert.equal(await as(f.helga, async () => (await app.prepare(helgaB).get()).n), 1, 'die Person selbst sieht sie');
      assert.equal(await as(f.werner, async () => (await app.prepare("SELECT seats::int AS n FROM ciruno_booking_stats(ARRAY['e-gluehwein']::text[])").get()).n) >= 1, true, 'Belegung als Zahl für alle');
    } finally { await app.close(); }
  } finally { await s.stop(); }
});

test('RLS und Connection-Pooling: Nutzerwechsel auf derselben Verbindung übernimmt nie den vorherigen Kontext (auch nach Fehlern, auch parallel)', async (t) => {
  const s = await start();
  try {
    if (!s.role) { t.skip('Keine Test-App-Rolle verfügbar'); return; }
    const f = await fixtures(s);
    const one = createDatabase({ url: s.database.url, poolMax: 1, role: s.role }); // genau eine Verbindung
    const many = createDatabase({ url: s.database.url, poolMax: 3, role: s.role });
    const sql = `SELECT COUNT(*)::int AS n FROM community_members WHERE community_id = '${VORSTAND}'`;
    try {
      const pid = async (db) => (await db.prepare('SELECT pg_backend_pid() AS p').get()).p;
      const p0 = await pid(one);
      const seen = [];
      for (let i = 0; i < 30; i++) {
        const who = [f.sabine, f.gerd, null][i % 3];
        const r = await one.tx(async () => { if (who) await one.setUser(who); return (await one.prepare(sql).get()).n; });
        seen.push([who, r]);
        assert.equal(await pid(one), p0, 'dieselbe Datenbankverbindung');
        assert.equal((await one.prepare(sql).get()).n, 0, `nach Transaktion ${i}: kein Kontext mehr`);
      }
      assert.ok(seen.filter(([w]) => w === f.sabine).every(([, r]) => r > 0), 'Sabine sieht ihre Community jedes Mal');
      assert.ok(seen.filter(([w]) => w !== f.sabine).every(([, r]) => r === 0), 'Gerd und „niemand“ sehen nie etwas – auch direkt nach Sabine');
      // Fehler mitten in einer Transaktion: Kontext und Freigaben enden mit dem ROLLBACK
      await one.tx(async () => { await one.setUser(f.sabine); await one.grant('chat', 'ch-geheim'); await one.asSystem(async () => { throw new Error('Absturz'); }); }).catch(() => {});
      assert.equal((await one.prepare(sql).get()).n, 0, 'nach Fehler: kein Kontext');
      assert.equal((await one.prepare("SELECT COUNT(*)::int AS n FROM chat_messages WHERE channel_id = 'ch-geheim'").get()).n, 0, 'nach Fehler: keine Freigabe');
      assert.equal((await one.prepare("SELECT COUNT(*)::int AS n FROM notifications").get()).n, 0, 'nach Fehler: kein Systemmodus');
      // Parallel, gemischte Personen auf drei Verbindungen
      const jobs = Array.from({ length: 60 }, (_, i) => {
        const who = [f.sabine, f.gerd, f.werner][i % 3];
        return many.tx(async () => { await many.setUser(who); await new Promise((r) => setTimeout(r, (i * 7) % 11)); return { who, n: (await many.prepare(sql).get()).n }; }, { isolation: 'READ COMMITTED' });
      });
      const res = await Promise.all(jobs);
      assert.ok(res.every((r) => (r.who === f.sabine ? r.n > 0 : r.n === 0)), 'kein Durchsickern zwischen gleichzeitigen Anfragen');
    } finally { await one.close(); await many.close(); }
  } finally { await s.stop(); }
});

test('API: fremde Nachrichten, versteckte Communities, fremde Gemeinde- und Organisationsdaten bleiben verborgen', async () => {
  const s = await start();
  try {
    const f = await fixtures(s);
    const anon = client(s.base);
    const gerd = await login(s.base, 'gerd@example.org');
    const rathaus = await login(s.base, 'rathaus@example.org');
    const ines = await login(s.base, 'ines@example.org');
    assert.equal((await gerd.get(`/api/chat/messages/${f.secretSeq}`)).status, 404, 'fremde Nachricht per ID');
    assert.equal((await gerd.get('/api/chat/channels/ch-geheim/messages')).status, 404, 'fremder Kanal');
    assert.equal((await gerd.post('/api/reports', { targetType: 'chat_message', targetId: String(f.secretSeq), reason: 'spam' })).status >= 400, true, 'fremde Nachricht nicht meldbar (kein Existenz-Orakel)');
    assert.equal((await gerd.get('/api/communities/c-vorstand/posts')).status, 404, 'Beiträge der versteckten Community');
    assert.equal((await gerd.get('/api/communities/vorstand-nachbarschaftshilfe')).status, 404, 'versteckte Community');
    assert.equal((await anon.get('/api/posts/post-geheim')).status, 404, 'Beitrag der versteckten Community (anonym)');
    assert.equal((await gerd.get('/api/posts/post-geheim')).status, 404, 'Beitrag der versteckten Community (angemeldet)');
    // Gegenprobe: die Eigentümerin sieht alles (Sperren treffen nicht zu viel)
    const sabine = await login(s.base, 'sabine@example.org');
    assert.equal((await sabine.get('/api/posts/post-geheim')).status, 200, 'Eigentümerin: Beitrag');
    assert.equal((await sabine.get(`/api/chat/messages/${f.secretSeq}`)).status, 200, 'Eigentümerin: Nachricht');
    assert.equal((await rathaus.get('/api/municipalities/beispielhausen/staff')).status, 200, 'eigene Gemeinde: Mitarbeitende');
    assert.doesNotMatch(JSON.stringify((await gerd.get('/api/feed')).body || {}), /Vorstandsbeschluss/, 'nicht im Feed');
    const staff = await rathaus.get('/api/municipalities/musterstadt/staff');
    assert.ok([403, 404].includes(staff.status), 'fremde Gemeinde: Mitarbeitende');
    const log = await rathaus.get('/api/municipalities/musterstadt/log');
    assert.ok([403, 404].includes(log.status), 'fremde Gemeinde: Verlauf');
    const orgSlug = (await s.db.prepare('SELECT slug FROM providers WHERE id = ?').get(f.otherOrg)).slug;
    if (orgSlug) {
      const m = await ines.get(`/api/organizations/${orgSlug}/staff`);
      assert.ok([403, 404].includes(m.status), 'fremde Organisation: Mitarbeitende');
    }
    assert.doesNotMatch(JSON.stringify((await anon.get('/api/offers')).body || {}), /Geheime Aktion/, 'Angebotsentwurf nicht öffentlich');
    const me = await login(s.base, 'monika@example.org');
    assert.doesNotMatch(JSON.stringify((await me.get('/api/me/notifications')).body), /Nur für Sabine/, 'fremde Benachrichtigung');
    assert.ok(randomUUID());
  } finally { await s.stop(); }
});
