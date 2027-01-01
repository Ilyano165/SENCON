// Phase 15: Row-Level Security für die bisher offenen Tabellen (Migration 016) und Spaltenrechte für private Kontodaten.
// Geprüft wird direkt mit der App-Rolle (so, als hätte der Code eine Prüfung vergessen) und über die API.
// Testdaten legt die Eigentümerverbindung (s.db) an; jede Prüfung läuft in einer eigenen Testdatenbank.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, client, login } from './helpers.js';
import { createDatabase, PRIVATE_COLUMNS } from '../server/db.js';

const VORSTAND = 'c-vorstand'; // versteckte Community, Eigentümerin Sabine
const TS = new Date('2026-12-07T09:00:00Z').toISOString();

// Tabellen, die bewusst KEINE Row-Level Security haben (begründet in docs/architektur/08_DATENBANKRECHTE.md).
// Eine neue Tabelle ohne RLS lässt diesen Test scheitern, bis sie hier bewusst eingetragen und begründet ist.
const NO_RLS = ['chat_channels', 'fee_rules', 'org_kinds', 'providers', 'schema_migrations', 'tenants', 'ticket_types'];

test('Vollständigkeit: jede Tabelle hat RLS – außer der festen, begründeten Liste; keine erzwingt sie für die Eigentümerin', async () => {
  const s = await start();
  try {
    const rows = (await s.db.query(`SELECT c.relname, c.relrowsecurity AS rls, c.relforcerowsecurity AS force,
        (SELECT count(*) FROM pg_policies p WHERE p.tablename = c.relname AND p.schemaname = 'public')::int AS policies
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1`)).rows;
    assert.ok(rows.length >= 70, `erwartet viele Tabellen, gefunden ${rows.length}`);
    assert.deepEqual(rows.filter((r) => !r.rls).map((r) => r.relname), NO_RLS);
    for (const r of rows.filter((x) => x.rls)) assert.ok(r.policies > 0, `${r.relname}: RLS ohne Richtlinie (sperrt alles – Absicht?)`);
    // FORCE würde auch die Eigentümerin (Migrationen) einschränken; die App läuft als eigene Rolle, die nicht Eigentümerin ist
    assert.deepEqual(rows.filter((r) => r.force).map((r) => r.relname), []);
  } finally { await s.stop(); }
});

test('Private Kontodaten: App-Rolle liest Kontakt/PLZ nicht direkt; nur eigene über ciruno_account_private(); Anmelde-Suche nur als System', async (t) => {
  const s = await start();
  try {
    if (!s.role) { t.skip('Keine Test-App-Rolle verfügbar'); return; }
    const app = createDatabase({ url: s.database.url, poolMax: 1, role: s.role });
    try {
      for (const [table, cols] of Object.entries(PRIVATE_COLUMNS)) {
        for (const col of cols) {
          await assert.rejects(app.prepare(`SELECT ${col} FROM ${table} LIMIT 1`).all(), /permission denied/, `${table}.${col} direkt lesbar`);
        }
        await assert.rejects(app.prepare(`SELECT * FROM ${table} LIMIT 1`).all(), /permission denied/, `${table}: SELECT * liefe an der Spaltensperre vorbei`);
      }
      // Öffentliche Spalten bleiben lesbar (Vornamen erscheinen als Verfasser/in)
      assert.ok((await app.prepare("SELECT first_name FROM users WHERE id = 'u-gerd'").get()).first_name);
      assert.ok((await app.prepare("SELECT display_name FROM user_profiles WHERE user_id = 'u-gerd'").get()).display_name);
      const priv = (uid, as) => app.tx(async () => { if (as) await app.setUser(as); return await app.prepare('SELECT contact, plz FROM ciruno_account_private(?)').all(uid); });
      assert.deepEqual(await priv('u-gerd', null), [], 'ohne Kontext nichts');
      assert.deepEqual(await priv('u-gerd', 'u-monika'), [], 'fremde Person nichts');
      assert.equal((await priv('u-gerd', 'u-gerd'))[0].contact, 'gerd@example.org', 'eigene Daten');
      assert.equal((await priv('u-gerd', 'u-team'))[0].contact, 'gerd@example.org', 'Team (Kontosupport)');
      // Anmelde-Suche ist kein Orakel für fremde Adressen
      assert.equal((await app.tx(async () => { await app.setUser('u-monika'); return await app.prepare("SELECT ciruno_user_by_contact('gerd@example.org') AS id").get(); })).id, null);
      assert.equal((await app.tx(() => app.asSystem(() => app.prepare("SELECT ciruno_user_by_contact('gerd@example.org') AS id").get()))).id, 'u-gerd');
      // Rolle/Gruppe/Kontakt ändert die Person nicht selbst – auch nicht mit direktem SQL
      await assert.rejects(app.tx(async () => { await app.setUser('u-monika'); await app.prepare("UPDATE users SET role = 'team' WHERE id = 'u-monika'").run(); }), /ändert nur das CIRUNO-Team/);
      await assert.rejects(app.tx(async () => { await app.setUser('u-monika'); await app.prepare("UPDATE users SET contact = 'x@example.org' WHERE id = 'u-monika'").run(); }), /ändert nur das CIRUNO-Team/);
      // Fremdes Konto: weder ändern noch löschen (die Zeile ist für Schreibzugriffe unsichtbar)
      assert.equal((await app.tx(async () => { await app.setUser('u-monika'); return await app.prepare("UPDATE users SET first_name = 'Gehackt' WHERE id = 'u-gerd'").run(); })).changes, 0);
      assert.equal((await app.tx(async () => { await app.setUser('u-monika'); return await app.prepare("DELETE FROM users WHERE id = 'u-gerd'").run(); })).changes, 0);
      assert.equal((await s.db.prepare("SELECT first_name FROM users WHERE id = 'u-gerd'").get()).first_name, 'Gerd');
      // Selbstregistrierung nur als Person, nicht als Team/Gruppe
      await assert.rejects(app.tx(() => app.prepare("INSERT INTO users (id, contact, contact_type, first_name, plz, role, created_at) VALUES ('u-x', 'x@example.org', 'email', 'X', '54321', 'team', now())").run()), /row-level security/);
      // Startprüfung erkennt eine App-Rolle, die private Spalten lesen dürfte (Gegenprobe mit absichtlich falschem Recht)
      assert.equal((await app.rlsStatus()).enforced, true);
      await s.db.exec(`GRANT SELECT (contact) ON users TO ${s.role}`);
      try {
        const st = await app.rlsStatus();
        assert.equal(st.enforced, false);
        assert.ok(st.reasons.some((x) => /private Kontodaten/.test(x)));
      } finally { await s.db.exec(`REVOKE SELECT (contact) ON users FROM ${s.role}`); }
      assert.equal((await app.rlsStatus()).enforced, true);
    } finally { await app.close(); }
  } finally { await s.stop(); }
});

test('Anmeldung und Sitzungen: Codes, Token, Ablage, Schlüssel nur als System; fremde Sitzungen unsichtbar', async (t) => {
  const s = await start();
  try {
    if (!s.role) { t.skip('Keine Test-App-Rolle verfügbar'); return; }
    const gerd = await login(s.base, 'gerd@example.org');
    const monika = await login(s.base, 'monika@example.org');
    assert.equal((await gerd.get('/api/me')).body.user.contact, 'gerd@example.org', 'eigene Daten in /api/me');
    assert.equal((await monika.get('/api/me')).body.user.contact, 'monika@example.org');
    const app = createDatabase({ url: s.database.url, poolMax: 1, role: s.role });
    try {
      const n = (sql, uid) => app.tx(async () => { if (uid) await app.setUser(uid); return (await app.prepare(sql).get()).n; });
      for (const tbl of ['auth_codes', 'signup_tokens', 'dev_outbox', 'server_keys', 'rate_limit_hits']) {
        assert.equal(await n(`SELECT COUNT(*)::int AS n FROM ${tbl}`, 'u-gerd'), 0, `${tbl} sichtbar`);
        assert.equal(await n(`SELECT COUNT(*)::int AS n FROM ${tbl}`, 'u-team'), 0, `${tbl} sichtbar fürs Team`);
      }
      assert.ok((await s.db.prepare('SELECT COUNT(*)::int AS n FROM dev_outbox').get()).n > 0, 'Gegenprobe: Ablage ist gefüllt');
      assert.ok((await s.db.prepare('SELECT COUNT(*)::int AS n FROM server_keys').get()).n > 0, 'Gegenprobe: Schlüssel-Fingerabdruck existiert');
      assert.equal(await n("SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = 'u-monika'", 'u-gerd'), 0, 'fremde Sitzungen');
      assert.ok(await n("SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = 'u-gerd'", 'u-gerd') >= 1, 'eigene Sitzungen');
      assert.equal(await n('SELECT COUNT(*)::int AS n FROM sessions', null), 0, 'ohne Kontext keine Sitzungen');
      // Sitzung selbst anlegen (z. B. für ein fremdes Konto) geht nicht
      await assert.rejects(app.tx(async () => { await app.setUser('u-gerd'); await app.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ('x', 'u-monika', now(), now() + interval '1 day')").run(); }), /row-level security/);
    } finally { await app.close(); }
  } finally { await s.stop(); }
});

test('Bilder, Meldungen, Einsprüche, Zahlungen, Messwerte, Abholungen: nur Berechtigte', async (t) => {
  const s = await start();
  try {
    if (!s.role) { t.skip('Keine Test-App-Rolle verfügbar'); return; }
    const sabine = (await s.db.prepare("SELECT user_id FROM community_members WHERE community_id = ? AND role = 'owner'").get(VORSTAND)).user_id;
    // Bild in der versteckten Community, Meldung dort, Einspruch, Zahlungskonto, Messwert, Abholung
    await s.db.prepare("INSERT INTO media (id, owner_type, owner_id, purpose, mime, width, height, size, sha256, created_by, created_at, storage, storage_key) VALUES ('m-geheim', 'community', ?, 'cover', 'image/png', 10, 10, 10, 'x', ?, ?, 'database', 'm-geheim')").run(VORSTAND, sabine, TS);
    await s.db.prepare("INSERT INTO reports (id, target_type, target_id, community_id, reporter_id, reason, details, status, created_at) VALUES ('r-1', 'community', ?, ?, 'u-gerd', 'spam', 'Werbung', 'open', ?)").run(VORSTAND, VORSTAND, TS);
    await s.db.prepare("INSERT INTO moderation_appeals (id, subject_type, subject_id, appellant_id, original_action, text, status, created_at) VALUES ('ap-1', 'community', ?, 'u-gerd', 'suspend', 'Bitte prüfen', 'open', ?)").run(VORSTAND, TS);
    await s.db.prepare("INSERT INTO ops_metrics (bucket, granularity, kind, name, count, errors, sum_ms, max_ms, hist) VALUES (?, '5m', 'counter', 'test', 1, 0, 0, 0, '{}')").run(TS);
    const app = createDatabase({ url: s.database.url, poolMax: 1, role: s.role });
    try {
      const n = (sql, uid) => app.tx(async () => { if (uid) await app.setUser(uid); return (await app.prepare(sql).get()).n; });
      // Bild der versteckten Community: Außenstehende nein, Eigentümerin ja
      assert.equal(await n("SELECT COUNT(*)::int AS n FROM media WHERE id = 'm-geheim'", 'u-monika'), 0);
      assert.equal(await n("SELECT COUNT(*)::int AS n FROM media WHERE id = 'm-geheim'", null), 0);
      assert.equal(await n("SELECT COUNT(*)::int AS n FROM media WHERE id = 'm-geheim'", sabine), 1);
      assert.equal((await app.tx(async () => { await app.setUser('u-monika'); return await app.prepare("DELETE FROM media WHERE id = 'm-geheim'").run(); })).changes, 0, 'fremdes Bild löschen');
      // Meldung: Meldender ja, Moderation der Community ja, Unbeteiligte nein
      assert.equal(await n("SELECT COUNT(*)::int AS n FROM reports WHERE id = 'r-1'", 'u-gerd'), 1);
      assert.equal(await n("SELECT COUNT(*)::int AS n FROM reports WHERE id = 'r-1'", sabine), 1);
      assert.equal(await n("SELECT COUNT(*)::int AS n FROM reports WHERE id = 'r-1'", 'u-monika'), 0);
      assert.equal(await n("SELECT COUNT(*)::int AS n FROM reports WHERE id = 'r-1'", 'u-team'), 1);
      // … aber die Ja/Nein-Auskunft (Bearbeitungssperre) gibt es ohne Inhalte
      assert.equal((await app.tx(async () => { await app.setUser('u-monika'); return await app.prepare("SELECT ciruno_report_exists('community', ?, true) AS v").get(VORSTAND); })).v, true);
      // Meldung im fremden Namen anlegen geht nicht
      await assert.rejects(app.tx(async () => { await app.setUser('u-monika'); await app.prepare("INSERT INTO reports (id, target_type, target_id, reporter_id, reason, details, status, created_at) VALUES ('r-x', 'user', 'u-gerd', 'u-gerd', 'spam', '', 'open', now())").run(); }), /row-level security/);
      // Einspruch
      assert.equal(await n("SELECT COUNT(*)::int AS n FROM moderation_appeals", 'u-monika'), 0);
      assert.equal(await n("SELECT COUNT(*)::int AS n FROM moderation_appeals WHERE id = 'ap-1'", 'u-gerd'), 1);
      // Messwerte nur Team
      assert.equal(await n('SELECT COUNT(*)::int AS n FROM ops_metrics', 'u-gerd'), 0);
      assert.ok(await n('SELECT COUNT(*)::int AS n FROM ops_metrics', 'u-team') >= 1);
      await assert.rejects(app.tx(async () => { await app.setUser('u-team'); await app.prepare("INSERT INTO ops_metrics (bucket, granularity, kind, name, count, errors, sum_ms, max_ms, hist) VALUES (now(), '5m', 'counter', 'x', 1, 0, 0, 0, '{}')").run(); }), /row-level security/, 'Messwerte schreibt nur das System');
      // Zahlungen: auch das Team schreibt nicht direkt
      await assert.rejects(app.tx(async () => { await app.setUser('u-team'); await app.prepare("INSERT INTO payment_webhook_events (psp_event_id, type, received_at, provider, status, attempts, payload) VALUES ('e1', 't', now(), 'stripe', 'received', 0, '{}')").run(); }), /row-level security/);
      // Credits: fremde unsichtbar, selbst gutschreiben unmöglich
      await assert.rejects(app.tx(async () => { await app.setUser('u-gerd'); await app.prepare("INSERT INTO credit_ledger (id, user_id, delta, reason, granted_by, created_at) VALUES (987654, 'u-gerd', 1000, 'selbst', 'u-gerd', now())").run(); }), /row-level security/);
    } finally { await app.close(); }
  } finally { await s.stop(); }
});

test('API: Bild einer versteckten Community für Außenstehende 404; Konto-Daten fremder Personen nirgends in Antworten', async (t) => {
  const s = await start();
  try {
    if (!s.role) { t.skip('Keine Test-App-Rolle verfügbar'); return; }
    const sabine = (await s.db.prepare("SELECT user_id FROM community_members WHERE community_id = ? AND role = 'owner'").get(VORSTAND)).user_id;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
    await s.db.prepare("INSERT INTO media (id, owner_type, owner_id, purpose, mime, width, height, size, sha256, created_by, created_at, storage, storage_key) VALUES ('m-geheim2', 'community', ?, 'cover', 'image/png', 1, 1, ?, 'x', ?, ?, 'database', 'm-geheim2')").run(VORSTAND, png.length, sabine, TS);
    await s.db.prepare('INSERT INTO media_blobs (media_id, data) VALUES (?, ?)').run('m-geheim2', png);
    const monika = await login(s.base, 'monika@example.org');
    const anon = client(s.base);
    assert.equal((await monika.get('/api/media/m-geheim2')).status, 404);
    assert.equal((await anon.get('/api/media/m-geheim2')).status, 404);
    // Öffentliche Seiten und Listen enthalten keine Kontaktangaben anderer Personen
    const gerdContact = 'gerd@example.org';
    for (const path of ['/api/activities', '/api/communities', '/api/organizations', '/api/municipalities']) {
      const r = await monika.get(path);
      assert.ok(r.status < 500, `${path}: ${r.status}`);
      assert.ok(!JSON.stringify(r.body).includes(gerdContact), `${path} enthält eine fremde Kontaktangabe`);
    }
  } finally { await s.stop(); }
});
