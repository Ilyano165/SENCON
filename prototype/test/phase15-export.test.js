// Phase 15: Datenexport gehärtet – Namen anderer Personen in Benachrichtigungen, viele Datensätze, nach Kontolöschung,
// fremde Kennungen in der Anfrage, Verständlichkeit (Abschnitte mit Beschreibung und Anzahl).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, client, login } from './helpers.js';

const person = async (base, name) => await login(base, `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@example.org`, { firstName: name, plz: '54321', rulesAccepted: true });

test('Export: Namen anderer Personen in Benachrichtigungen ersetzt, eigene Angaben vollständig, verständlich gegliedert', async () => {
  const s = await start();
  try {
    const p = await person(s.base, 'Paula');
    const o = await person(s.base, 'Oskar');
    const pid = (await p.get('/api/me')).body.user.id;
    assert.equal((await p.post('/api/communities/c-wanderfreunde/join')).status, 200);
    assert.equal((await o.post('/api/communities/c-wanderfreunde/join')).status, 200);
    const post = await p.post('/api/communities/c-wanderfreunde/posts', { body: 'Paula fragt: Wer kommt am Samstag zum Arbeitseinsatz?' });
    assert.equal(post.status, 200, JSON.stringify(post.body));
    assert.equal((await o.post(`/api/posts/${post.body.post.id}/comments`, { body: 'Ich komme gern.' })).status, 200);
    // Zusätzlich gezielt: Benachrichtigung mit zwei fremden Namen (Anzeigename mit Leerzeichen, Vorname) und dem eigenen
    await s.db.prepare("UPDATE user_profiles SET display_name = 'Gerd M.' WHERE user_id = 'u-gerd'").run();
    await s.db.prepare("INSERT INTO notifications (id, user_id, kind, title, body, created_at) VALUES ('n-t1', ?, 'staff', 'Neue Rolle von Gerd M.', 'Gerd M. und Monika haben Paula eingeladen. Monikas Gruppe freut sich.', now())").run(pid);
    const r = await p.get('/api/me/export');
    assert.equal(r.status, 200);
    assert.equal(r.body.version, 2);
    const raw = await fetch(`${s.base}/api/me/export`, { headers: { Cookie: p.cookie } });
    assert.match(raw.headers.get('content-disposition'), /attachment; filename="ciruno-meine-daten-\d{4}-\d{2}-\d{2}\.json"/);
    assert.equal(raw.headers.get('cache-control'), 'no-store');
    assert.match(raw.headers.get('content-type'), /application\/json/);
    const n = r.body.data.benachrichtigungen;
    const t1 = n.find((x) => x.id === 'n-t1');
    assert.equal(t1.title, 'Neue Rolle von [Name entfernt]');
    assert.equal(t1.body, '[Name entfernt] und [Name entfernt] haben Paula eingeladen. Monikas Gruppe freut sich.', 'nur ganze Wörter; eigener Name bleibt');
    const text = JSON.stringify(n);
    assert.doesNotMatch(text, /Oskar|Gerd M\./, 'kein fremder Name in Benachrichtigungen');
    // Gliederung: jeder Abschnitt mit Beschreibung und Anzahl, passend zu den Daten
    for (const [sec, info] of Object.entries(r.body.abschnitte)) {
      assert.ok(info.inhalt.length > 5, `${sec}: Beschreibung fehlt`);
      assert.equal(info.anzahl, r.body.data[sec].length, `${sec}: Anzahl`);
    }
    // Eigene private Angaben sind vollständig enthalten
    const k = r.body.data.konto[0];
    assert.match(k.contact, /^paula-.*@example\.org$/); assert.equal(k.plz, '54321'); assert.ok(k.rules_accepted_at);
    assert.ok(r.body.data.profil[0].display_name);
    // Maschinenlesbar: Zeitangaben ISO 8601
    assert.match(k.created_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
  } finally { await s.stop(); }
});

test('Export: fremde Kennung in der Anfrage wirkungslos; ohne Anmeldung 401; nach Kontolöschung kein Zugang und keine Restdaten', async () => {
  const s = await start();
  try {
    const p = await person(s.base, 'Petra');
    const pid = (await p.get('/api/me')).body.user.id;
    for (const q of ['?user=u-gerd', '?account=u-gerd', '?id=u-gerd&userId=u-gerd']) {
      const r = await p.get(`/api/me/export${q}`);
      assert.equal(r.status, 200);
      assert.equal(r.body.account, pid);
      assert.doesNotMatch(JSON.stringify(r.body), /gerd@example\.org|u-gerd/);
    }
    assert.equal((await client(s.base).get('/api/me/export?user=u-gerd')).status, 401);
    assert.equal((await p.post('/api/communities/c-wanderfreunde/join')).status, 200);
    assert.equal((await p.post('/api/me/delete', { confirm: true })).status, 200);
    // Nach der Löschung: Sitzung beendet, kein Export mehr möglich (es gibt nichts mehr, das exportiert werden könnte)
    assert.equal((await p.get('/api/me/export')).status, 401);
    for (const [tbl, col] of [['users', 'id'], ['user_profiles', 'user_id'], ['sessions', 'user_id'], ['community_members', 'user_id'], ['notifications', 'user_id']]) {
      assert.equal((await s.db.prepare(`SELECT COUNT(*)::int AS n FROM ${tbl} WHERE ${col} = ?`).get(pid)).n, 0, `${tbl}: Restdaten nach Löschung`);
    }
  } finally { await s.stop(); }
});

test('Export großer Konten: 5000 Benachrichtigungen, 2000 Aufrufe – vollständig, ohne Abschneiden, in vertretbarer Zeit', async () => {
  const s = await start();
  try {
    const p = await person(s.base, 'Viola');
    const pid = (await p.get('/api/me')).body.user.id;
    await s.db.prepare(`INSERT INTO notifications (id, user_id, kind, title, body, created_at)
      SELECT 'n-big-' || g, ?, 'post', 'Neuer Kommentar ' || g, 'Gerd hat Ihren Beitrag kommentiert (' || g || ').', now() - g * interval '1 minute' FROM generate_series(1, 5000) g`).run(pid);
    // Aufrufe: eine Zeile je Beitrag und Person (erster Aufruf) – 2000 Beiträge in einer Test-Community
    await s.db.prepare(`INSERT INTO community_posts (id, community_id, author_id, kind, title, body, pinned, status, created_at, updated_at, published_at)
      SELECT 'pv-' || g, 'c-wanderfreunde', 'u-gerd', 'post', '', 'Beitrag ' || g, 0, 'published', now(), now(), now() FROM generate_series(1, 2000) g`).run();
    await s.db.prepare(`INSERT INTO post_views (post_id, user_id, first_at) SELECT 'pv-' || g, ?, now() FROM generate_series(1, 2000) g`).run(pid);
    const t0 = Date.now();
    const r = await p.get('/api/me/export');
    const ms = Date.now() - t0;
    assert.equal(r.status, 200);
    assert.equal(r.body.data.benachrichtigungen.length, 5000, 'nichts abgeschnitten');
    assert.equal(r.body.abschnitte.benachrichtigungen.anzahl, 5000);
    assert.equal(r.body.data.beitragsaufrufe.length, 2000);
    assert.ok(r.body.data.benachrichtigungen.every((x) => !/\bGerd\b/.test(x.body)), 'Namen auch bei großen Mengen ersetzt');
    const bytes = Buffer.byteLength(JSON.stringify(r.body));
    console.log(`Export groß: ${ms} ms, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
    assert.ok(ms < 15000, `Export dauerte ${ms} ms`);
  } finally { await s.stop(); }
});
