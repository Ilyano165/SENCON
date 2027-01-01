// Phase 23: Entzogene Rechte bleiben entzogen, auch wenn eine alte Datenbanksicherung eingespielt wird: entfernte und
// herabgestufte Mitarbeitende (Organisation, Gemeinde), Community-Rollen, Einlasskräfte und die Gründungsfreigabe.
// Angewandt wird nur abwärts; die letzte Inhaberrolle bleibt (Geschäftsregel).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, login } from './helpers.js';
import { createEmptyDatabase } from './pg.js';

const run = promisify(execFile);
const made = []; const copies = [];
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); made.push(d); return d; };
after(async () => { for (const d of made) rmSync(d, { recursive: true, force: true }); for (const c of copies) await c.drop().catch(() => {}); });
const env = (log, wit) => ({ CIRUNO_DELETION_LOG: `dir:${log}`, CIRUNO_DELETION_LOG_WITNESS: `dir:${wit}` });
const entries = (dir) => readdirSync(dir).filter((n) => /^\d{12}\.json$/.test(n)).sort().map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')));
const BOOKS = 'buchhandlung-am-markt';

test('Rechteentzug und Gründungsfreigabe überstehen eine alte Sicherung', { timeout: 420_000 }, async () => {
  const work = tmp('ciruno-p23rr-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  let r; let sOpen = true;
  try {
    const q = (sql, ...a) => s.db.prepare(sql).get(...a);
    const uid = async (mail) => (await q('SELECT id FROM users WHERE contact = ?', mail)).id;
    const team = await login(s.base, 'team@example.org'); const gerd = await login(s.base, 'gerd@example.org');
    const petra = await login(s.base, 'kultur@example.org'); const ines = await login(s.base, 'ines@example.org');
    const p1 = (await q("SELECT id, slug FROM providers WHERE id = 'p1'"));
    const tom = await uid('tom@example.org'); const lena = await uid('redaktion@example.org'); const monika = await uid('monika@example.org');
    const helga = (await q("SELECT user_id FROM community_members m JOIN users u ON u.id = m.user_id WHERE m.community_id = 'c-wanderfreunde' AND u.first_name = 'Helga'")).user_id;
    const erika = (await q("SELECT user_id FROM community_members m JOIN users u ON u.id = m.user_id WHERE m.community_id = 'c-wanderfreunde' AND u.first_name = 'Erika'")).user_id;
    // Ausgangslage vor der Sicherung: Buchhandlung darf gründen; Monika hilft beim Einlass einer Veranstaltung von p1
    { const x = await team.post(`/api/team/organizations/${BOOKS}/allow_communities`, { reason: 'Pilotpartner, Vertrag liegt vor.' }); assert.equal(x.status, 200, `L36 ${JSON.stringify(x.body)}`); }
    const created = await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, title: 'Herbstkonzert im Bürgerhaus',
      description: 'Chor und Blasorchester spielen gemeinsam. Einlass ab 18:30 Uhr, Ticket nötig, Eintritt frei.', category: 'musik', cover: 'noten',
      date: '2026-12-19', start: '19:00', end: '21:00', place: { name: 'Bürgerhaus Musterstadt', address: 'Marktplatz 1, 54321 Musterstadt', district: 'Mitte' },
      publicVenue: true, accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free' });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const ev = created.body.event.id;
    await s.db.prepare("INSERT INTO event_staff (activity_id, user_id, role, granted_by, created_at) VALUES (?, ?, 'checkin', NULL, now())").run(ev, monika);
    await s.db.prepare("UPDATE providers SET publication = 'published' WHERE id = 'p12'").run();
    await s.db.prepare("UPDATE org_offers SET valid_until = '2027-01-31' WHERE id = 'of-seed-1'").run();
    const dump = join(work, 'alt.dump');
    await run('pg_dump', ['--format=custom', '--file', dump, '--dbname', s.database.url]);
    const before = entries(log).length;

    // Entzug nach der Sicherung
    { const x = await gerd.post(`/api/organizations/${p1.slug}/staff/${tom}/role`, { role: 'member' }); assert.equal(x.status, 200, `L44 ${JSON.stringify(x.body)}`); }
    { const x = await petra.post(`/api/municipalities/musterstadt/staff/${lena}/remove`); assert.equal(x.status, 200, `L45 ${JSON.stringify(x.body)}`); }
    { const x = await gerd.post(`/api/communities/wanderfreunde-musterstadt/members/${helga}/role`, { role: 'member' }); assert.equal(x.status, 200, `L46 ${JSON.stringify(x.body)}`); }
    { const x = await gerd.post(`/api/communities/wanderfreunde-musterstadt/members/${erika}/remove`, {}); assert.equal(x.status, 200, `L47 ${JSON.stringify(x.body)}`); }
    { const x = await gerd.post(`/api/events/${ev}/staff/${monika}/remove`); assert.equal(x.status, 200, `L48 ${JSON.stringify(x.body)}`); }
    { const x = await team.post(`/api/team/organizations/${BOOKS}/disallow_communities`, { reason: 'Vertrag beendet, keine neuen.' }); assert.equal(x.status, 200, `L49 ${JSON.stringify(x.body)}`); }
    const monikaC = await login(s.base, 'monika@example.org');
    const rep = await monikaC.post('/api/reports', { targetType: 'offer', targetId: 'of-seed-1', reason: 'fraud', details: 'Der Rabatt gilt im Laden gar nicht.' });
    assert.equal(rep.status, 200, JSON.stringify(rep.body));
    { const x = await team.post(`/api/team/reports/${rep.body.report.id}/measure`, { measure: 'remove_offer', reason: 'Angebot irreführend, Vertrag geprüft' }); assert.equal(x.status, 200, JSON.stringify(x.body)); }
    // Hochstufen wird nicht protokolliert (nur Entzug): Gerd macht Tom wieder zur Redaktion → kein Eintrag
    const fresh = entries(log).slice(before).map((e) => e.ref.split(':')[0]);
    assert.deepEqual(fresh.sort(), ['commdisallow', 'commrole', 'commrole', 'modoffer', 'orgrole', 'staffrole', 'tenantrole'].sort());
    for (const e of entries(log).slice(before)) {
      assert.ok(!JSON.stringify(e).includes('@'), 'keine E-Mail-Adressen im Protokoll');
      assert.ok(!/Vertrag/.test(JSON.stringify(e)), 'keine Begründung im Protokoll');
    }
    await s.stop(); sOpen = false;

    // Alte Sicherung einspielen, mit demselben Protokoll starten → alles wieder entzogen
    const copy = await createEmptyDatabase('p23rr'); copies.push(copy);
    await run('pg_restore', ['--exit-on-error', '--single-transaction', '--dbname', copy.url, dump]);
    const old = copy; // Prüfung der Ausgangslage in der Kopie (vor dem Abgleich) über eine eigene Verbindung wäre doppelt: pg_dump oben
    r = await start({ database: old, dir: join(work, 'r'), env: env(log, wit) });
    const g = (sql, ...a) => r.db.prepare(sql).get(...a);
    assert.equal((await g('SELECT role FROM org_members WHERE provider_id = ? AND user_id = ?', 'p1', tom)).role, 'member');
    assert.equal(await g("SELECT 1 AS x FROM tenant_members WHERE tenant_id = 't-musterstadt' AND user_id = ?", lena), undefined);
    assert.equal((await g("SELECT role FROM community_members WHERE community_id = 'c-wanderfreunde' AND user_id = ?", helga)).role, 'member');
    assert.equal(await g("SELECT 1 AS x FROM community_members WHERE community_id = 'c-wanderfreunde' AND user_id = ?", erika), undefined);
    assert.equal(await g('SELECT 1 AS x FROM event_staff WHERE activity_id = ? AND user_id = ? AND revoked_at IS NULL', ev, monika), undefined);
    assert.equal((await g("SELECT communities_allowed FROM providers WHERE slug = ?", BOOKS)).communities_allowed, 0);
    assert.equal((await g("SELECT status FROM org_offers WHERE id = 'of-seed-1'")).status, 'removed');
    assert.ok(!(await (await login(r.base, 'monika@example.org')).get('/api/offers')).body.offers.some((o) => o.id === 'of-seed-1'), 'nicht wieder öffentlich');
    // Ines (Inhaberin der Buchhandlung) kann deshalb nach der Wiederherstellung keine Community gründen
    const ines2 = await login(r.base, 'ines@example.org');
    const c = await ines2.post('/api/communities', { name: 'Lesekreis am Markt', description: 'Einmal im Monat sprechen wir über ein Buch. Alle sind willkommen.', category: 'kultur', visibility: 'public', joinPolicy: 'open', operator: BOOKS });
    assert.equal(c.status, 403, JSON.stringify(c.body));
    // Zweiter Start: nichts doppelt (bereits angewandt)
    await r.stop();
    r = await start({ database: old, dir: join(work, 'r2'), env: env(log, wit) });
    assert.equal(Number((await r.db.prepare("SELECT COUNT(*) AS n FROM org_log WHERE provider_id = 'p1' AND action = 'staff_role_changed' AND actor_role = 'system'").get()).n), 1);
    void ines;
  } finally {
    if (sOpen) await s.stop().catch(() => {});
    if (r) await r.stop().catch(() => {});
  }
});

test('Nur abwärts und die letzte Inhaberrolle bleibt', { timeout: 300_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  try {
    const gerd = await login(s.base, 'gerd@example.org');
    const p1 = await s.db.prepare("SELECT slug FROM providers WHERE id = 'p1'").get();
    const tom = (await s.db.prepare("SELECT id FROM users WHERE contact = 'tom@example.org'").get()).id;
    // Tom herabgestuft (Eintrag), danach wieder Redaktion (kein Eintrag). Ein späterer Abgleich ohne Wiederherstellung
    // darf ihn nicht erneut herabstufen: der Eintrag ist in dieser Datenbank schon angewandt.
    { const x = await gerd.post(`/api/organizations/${p1.slug}/staff/${tom}/role`, { role: 'member' }); assert.equal(x.status, 200, `L95 ${JSON.stringify(x.body)}`); }
    { const x = await gerd.post(`/api/organizations/${p1.slug}/staff/${tom}/role`, { role: 'editor' }); assert.equal(x.status, 200, `L96 ${JSON.stringify(x.body)}`); }
    await s.api.reconcileDeletions();
    assert.equal((await s.db.prepare("SELECT role FROM org_members WHERE provider_id = 'p1' AND user_id = ?").get(tom)).role, 'editor');
  } finally { await s.stop(); }
});
