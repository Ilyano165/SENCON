// Phase 22: Zustände, die eine alte Datenbanksicherung nicht zurückdrehen darf – Aussetzen/Wiederfreigeben von Communities
// und Veranstaltungen, Absage einer Veranstaltung, Stornierung und Weitergabe von Tickets. Alle stehen im unabhängigen
// Löschprotokoll und werden nach einer Wiederherstellung in Protokoll-Reihenfolge erneut hergestellt.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, login, client } from './helpers.js';
import { createEmptyDatabase } from './pg.js';
import { createDatabase } from '../server/db.js';

const run = promisify(execFile);
const made = []; const copies = [];
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); made.push(d); return d; };
after(async () => { for (const d of made) rmSync(d, { recursive: true, force: true }); for (const c of copies) await c.drop().catch(() => {}); });
const env = (log, wit) => ({ CIRUNO_DELETION_LOG: `dir:${log}`, CIRUNO_DELETION_LOG_WITNESS: `dir:${wit}` });
async function backup(s, work, name) { const f = join(work, `${name}.dump`); await run('pg_dump', ['--format=custom', '--file', f, '--dbname', s.database.url]); return f; }
async function restore(file) { const c = await createEmptyDatabase('p22r'); copies.push(c); await run('pg_restore', ['--exit-on-error', '--single-transaction', '--dbname', c.url, file]); return c; }
const entries = (dir) => readdirSync(dir).filter((n) => /^\d{12}\.json$/.test(n)).sort().map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')));
const sha = (t) => createHash('sha256').update(t).digest('hex');

const FULL = (over = {}) => ({
  title: 'Sommerfest am Vereinsheim', description: 'Ein Nachmittag mit Musik, Kuchen und Spielen für alle Generationen im Ort. Eintritt frei, Ticket nötig.',
  category: 'musik', cover: 'noten', date: '2026-12-19', start: '15:00', end: '18:00',
  place: { name: 'Vereinsheim Wanderfreunde', address: 'Am Sportplatz 2, 54321 Musterstadt', district: 'Nord' }, publicVenue: true,
  accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free', ...over,
});
const person = async (s, name) => { const email = `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@example.org`; const c = await login(s.base, email, { firstName: name, plz: '54321', rulesAccepted: true }); c.email = email; return c; };
async function publicEvent(gerd, team, over = {}) {
  const r = await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, ...FULL(over) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const id = r.body.event.id;
  assert.equal((await gerd.post(`/api/events/${id}/submit`)).status, 200);
  assert.equal((await team.post(`/api/team/events/${id}/approve`)).status, 200);
  assert.equal((await gerd.post(`/api/events/${id}/publish`)).status, 200);
  const t = await gerd.post(`/api/events/${id}/ticket-types`, { name: 'Eintritt', quota: 20, perOrderMax: 4, status: 'on_sale', transferable: true });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  return { id, typeId: t.body.type.id };
}
async function buy(s, c, ev, quantity = 1) {
  const o = await c.post(`/api/events/${ev.id}/ticket-orders`, { items: [{ typeId: ev.typeId, quantity }], idempotencyKey: randomUUID() });
  assert.equal(o.status, 200, JSON.stringify(o.body));
  const r = await c.post(`/api/ticket-orders/${o.body.order.id}/confirm`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return (await s.db.prepare('SELECT id FROM tickets WHERE order_id = ? ORDER BY id').all(o.body.order.id)).map((t) => t.id);
}
const communityStatus = async (db, id) => (await db.prepare('SELECT status FROM communities WHERE id = ?').get(id)).status;
const eventStatus = async (db, id) => (await db.prepare('SELECT status FROM activities WHERE id = ?').get(id)).status;
const ticket = async (db, id) => await db.prepare('SELECT status, holder_user_id, code_version, token_hash FROM tickets WHERE id = ?').get(id);

test('Communities: Aussetzen und Wiederfreigeben überstehen alte Sicherungen (Protokoll-Reihenfolge, ohne Begründung im Protokoll)', { timeout: 300_000 }, async () => {
  const work = tmp('ciruno-p22-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  let r; let open = true;
  try {
    const team = await login(s.base, 'team@example.org');
    const b0 = await backup(s, work, 'b0');
    assert.equal((await team.post('/api/team/communities/c-wanderfreunde/suspend', { reason: 'Mehrere Meldungen wegen Werbung in Ankündigungen.' })).status, 200);
    const b1 = await backup(s, work, 'b1');
    assert.equal((await team.post('/api/team/communities/c-chor/suspend', { reason: 'Prüfung einer Meldung wegen Geldforderung.' })).status, 200);
    assert.equal((await team.post('/api/team/communities/c-chor/reinstate', { reason: 'Meldung geprüft, kein Verstoß festgestellt.' })).status, 200);
    const st = entries(log).filter((e) => /^(susp|rein)community:/.test(e.ref || ''));
    assert.deepEqual(st.map((e) => e.ref), ['suspcommunity:c-wanderfreunde', 'suspcommunity:c-chor', 'reincommunity:c-chor']);
    for (const e of st) { assert.equal(e.account, ''); assert.ok(!/Meldung|Werbung/.test(JSON.stringify(e)), 'keine Begründung im Protokoll'); }
    await s.stop(); open = false;
    for (const [name, file] of [['b0', b0], ['b1', b1]]) {
      const copy = await restore(file);
      const raw = createDatabase({ url: copy.url, poolMax: 1 });
      const before = await communityStatus(raw, 'c-wanderfreunde'); await raw.close();
      assert.equal(before, name === 'b0' ? 'active' : 'suspended', `${name}: Stand der Sicherung`);
      r = await start({ database: copy, dir: join(work, `r-${name}`), env: env(log, wit) });
      assert.equal(await communityStatus(r.db, 'c-wanderfreunde'), 'suspended', `${name}: ausgesetzte Community bleibt ausgesetzt`);
      assert.equal(await communityStatus(r.db, 'c-chor'), 'active', `${name}: ausgesetzt und wieder freigegeben → aktiv`);
      const hanne = await login(r.base, 'hanne@example.org');
      const pub = await hanne.get('/api/communities/c-wanderfreunde');
      assert.ok(pub.status === 404 || pub.body.community?.status === 'suspended' || pub.body.notice === 'suspended', `${name}: nicht wieder normal zugänglich (${pub.status})`);
      await r.stop(); r = null;
    }
  } finally { if (open) await s.stop(); await r?.stop(); }
});

test('Veranstaltungen und Tickets: Aussetzen, Absage, Stornierung und Weitergabe überstehen eine alte Sicherung', { timeout: 300_000 }, async () => {
  const work = tmp('ciruno-p22e-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  let r; let open = true;
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const monika = await login(s.base, 'monika@example.org');
    const rosa = await person(s, 'Rosa'); const otto = await person(s, 'Otto'); // Otto gibt es schon in der Sicherung
    const e1 = await publicEvent(gerd, team); const e2 = await publicEvent(gerd, team, { title: 'Herbstwanderung mit Picknick' });
    const e3 = await publicEvent(gerd, team, { title: 'Lesung im Gemeindesaal' });
    const [t1, t2, t3] = await buy(s, monika, e1, 3);
    const [t4] = await buy(s, rosa, e3, 1);
    const b0 = await backup(s, work, 'b0');
    const old = { t2: await ticket(s.db, t2), t3: await ticket(s.db, t3), code2: (await monika.get(`/api/tickets/${t2}`)).body.ticket.code, code3: (await monika.get(`/api/tickets/${t3}`)).body.ticket.code };
    assert.ok(old.code2 && old.code3, 'Codes lesbar');
    // nach der Sicherung: Aussetzen (Team), Absage (Veranstalter), Stornierung, zwei Weitergaben
    assert.equal((await team.post(`/api/team/events/${e2.id}/suspend`, { reason: 'Meldung wegen irreführender Angaben wird geprüft.' })).status, 200);
    // Gruppenangebot (älteres Modul, gleicher Protokolleintrag)
    assert.equal((await team.post('/api/team/activities/a1/suspend', { reason: 'Meldung gegen die Ansprechperson, Klärung läuft.' })).status, 200);
    const c = await gerd.post(`/api/events/${e3.id}/cancel`, { reason: 'Die Referentin ist erkrankt, leider keine Vertretung.' });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    assert.equal((await monika.post(`/api/tickets/${t1}/cancel`)).status, 200);
    const paul = await person(s, 'Paul'); // erst nach der Sicherung registriert
    for (const [tk, to] of [[t2, paul], [t3, otto]]) {
      const off = await monika.post(`/api/tickets/${tk}/transfer`); assert.equal(off.status, 200, JSON.stringify(off.body));
      const acc = await to.post(`/api/ticket-transfers/${off.body.link.split('/').pop()}/accept`); assert.equal(acc.status, 200, JSON.stringify(acc.body));
    }
    const live = { t3: await ticket(s.db, t3) };
    const kinds = entries(log).filter((e) => e.kind === 'content').map((e) => e.ref.split(':')[0]);
    for (const k of ['suspevent', 'eventcancel', 'ticketcancel', 'tickettransfer']) assert.ok(kinds.includes(k), `${k} im Protokoll`);
    await s.stop(); open = false;

    const copy = await restore(b0);
    r = await start({ database: copy, dir: join(work, 'r'), env: env(log, wit) });
    assert.equal(await eventStatus(r.db, e2.id), 'suspended', 'ausgesetzte Veranstaltung bleibt ausgesetzt');
    assert.equal(await eventStatus(r.db, 'a1'), 'suspended', 'ausgesetztes Gruppenangebot bleibt ausgesetzt');
    assert.equal((await client(r.base).get('/api/activities/a1')).status, 404, '… und ist öffentlich nicht sichtbar');
    assert.equal(await eventStatus(r.db, e3.id), 'cancelled', 'abgesagte Veranstaltung bleibt abgesagt');
    assert.equal((await ticket(r.db, t4)).status, 'void', 'Ticket der abgesagten Veranstaltung ungültig');
    assert.equal((await ticket(r.db, t1)).status, 'cancelled', 'storniertes Ticket bleibt storniert');
    const x2 = await ticket(r.db, t2); const x3 = await ticket(r.db, t3);
    assert.equal(x2.status, 'void', 'Weitergabe an ein Konto, das die Sicherung nicht kennt → ungültig');
    assert.equal(x3.status, 'valid'); assert.equal(x3.holder_user_id, live.t3.holder_user_id, 'Weitergabe an ein bekanntes Konto wird wiederhergestellt');
    assert.notEqual(x3.token_hash, old.t3.token_hash, 'alter QR-Code der Absenderin ungültig');
    assert.equal(x3.token_hash, live.t3.token_hash, 'neuer QR-Code der Empfängerin gilt weiter');
    // Einlass mit den alten Codes der Absenderin: abgewiesen (t2 ungültig, t3 hat einen neuen Code)
    const g2 = await login(r.base, 'gerd@example.org');
    for (const [tk, code] of [[t2, old.code2], [t3, old.code3]]) {
      const sc = await g2.post(`/api/events/${e1.id}/checkin/admit`, { code, scanId: randomUUID() });
      assert.equal(sc.status, 200, JSON.stringify(sc.body)); // Einlass-Antwort (kein Rechtefehler)
      assert.ok(sc.body.result && sc.body.result !== 'admitted' && !sc.body.ok, `alter Code von ${tk} lässt nicht ein: ${JSON.stringify(sc.body)}`);
    }
    // Gegenprobe: der aktuelle Code der Empfängerin lässt ein (die Ablehnung oben liegt also am Code, nicht an der Uhrzeit)
    const o2 = await login(r.base, otto.email);
    const cur = (await o2.get(`/api/tickets/${t3}`)).body.ticket.code;
    const ok3 = await g2.post(`/api/events/${e1.id}/checkin/admit`, { code: cur, scanId: randomUUID() });
    assert.equal(ok3.body.result, 'admitted', JSON.stringify(ok3.body));
    // Buchen einer abgesagten / ausgesetzten Veranstaltung ist nicht möglich
    const m2 = await login(r.base, 'monika@example.org');
    for (const ev of [e2, e3]) {
      const o = await m2.post(`/api/events/${ev.id}/ticket-orders`, { items: [{ typeId: ev.typeId, quantity: 1 }], idempotencyKey: randomUUID() });
      assert.notEqual(o.status, 200, `keine Bestellung für ${ev.id}`);
    }
    // zweiter Start: nichts mehr zu tun
    await r.stop(); r = await start({ database: copy, dir: join(work, 'r2'), env: env(log, wit) });
    assert.equal((await ticket(r.db, t3)).token_hash, live.t3.token_hash, 'idempotent');
  } finally { if (open) await s.stop(); await r?.stop(); }
});

test('Protokoll nicht erreichbar: Aussetzen, Absage und Stornierung werden abgelehnt (503), nichts verändert', { timeout: 120_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  try {
    const team = await login(s.base, 'team@example.org');
    rmSync(log, { recursive: true }); writeFileSync(log, 'kein Verzeichnis');
    const r = await team.post('/api/team/communities/c-chor/suspend', { reason: 'Prüfung einer Meldung wegen Geldforderung.' });
    assert.equal(r.status, 503); assert.match(r.body.message, /nichts verändert/);
    assert.equal(await communityStatus(s.db, 'c-chor'), 'active');
    rmSync(log); const { mkdirSync } = await import('node:fs'); mkdirSync(log);
  } finally { await s.stop().catch(() => {}); }
});

test('Gleichzeitig und auf zwei Instanzen: genau ein Eintrag je Aussetzung, lückenloses Protokoll, Endstand nach Wiederherstellung stimmt', { timeout: 300_000 }, async () => {
  const work = tmp('ciruno-p22m-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const a = await start({ env: env(log, wit) });
  const b = await start({ database: a.database, dir: join(work, 'b'), env: env(log, wit) });
  let r; let open = true;
  try {
    const ta = await login(a.base, 'team@example.org'); const tb = await login(b.base, 'team@example.org');
    const b0 = await backup(a, work, 'b0');
    // dieselbe Community gleichzeitig auf beiden Instanzen aussetzen: genau eine gewinnt
    const res = await Promise.all([ta, tb].map((t) => t.post('/api/team/communities/c-chor/suspend', { reason: 'Prüfung einer Meldung wegen Geldforderung.' })));
    assert.deepEqual(res.map((x) => x.status).sort(), [200, 409], JSON.stringify(res.map((x) => x.body)));
    // verschiedene Communities gleichzeitig, danach abwechselnd freigeben/aussetzen über beide Instanzen
    const res2 = await Promise.all([ta.post('/api/team/communities/c-wanderfreunde/suspend', { reason: 'Mehrere Meldungen wegen Werbung.' }),
      tb.post('/api/team/communities/c-schach/suspend', { reason: 'Prüfung einer Meldung wegen Beleidigung.' })]);
    assert.deepEqual(res2.map((x) => x.status), [200, 200]);
    assert.equal((await tb.post('/api/team/communities/c-chor/reinstate', { reason: 'Meldung geprüft, kein Verstoß festgestellt.' })).status, 200);
    assert.equal((await ta.post('/api/team/communities/c-chor/suspend', { reason: 'Neue Meldung, erneute Prüfung nötig.' })).status, 200);
    const all = entries(log);
    assert.deepEqual(all.map((e) => e.seq), all.map((_, i) => i + 1), 'lückenlos, keine doppelte Nummer');
    assert.equal(all.filter((e) => e.ref === 'suspcommunity:c-chor').length, 2, 'c-chor: zweimal ausgesetzt (nicht dreimal)');
    await a.stop(); await b.stop(); open = false;
    const copy = await restore(b0);
    r = await start({ database: copy, dir: join(work, 'r'), env: env(log, wit) });
    for (const id of ['c-chor', 'c-wanderfreunde', 'c-schach']) assert.equal(await communityStatus(r.db, id), 'suspended', id);
  } finally { if (open) { await a.stop().catch(() => {}); await b.stop().catch(() => {}); } await r?.stop(); }
});

test('Einspruch stattgegeben (Veranstaltung): Wiederfreigabe steht im Protokoll und übersteht eine Sicherung aus der Zeit der Aussetzung', { timeout: 300_000 }, async () => {
  const work = tmp('ciruno-p22a-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  let r; let open = true;
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org'); const team2 = await login(s.base, 'team2@example.org');
    const ev = await publicEvent(gerd, team);
    assert.equal((await team.post(`/api/team/events/${ev.id}/suspend`, { reason: 'Meldung wegen irreführender Angaben wird geprüft.' })).status, 200);
    const b1 = await backup(s, work, 'b1'); // Sicherung während der Aussetzung
    const ap = await gerd.post('/api/appeals', { subjectType: 'activity', subjectId: ev.id, text: 'Die Angaben sind korrekt, siehe Programmheft der Gemeinde.' });
    assert.equal(ap.status, 200, JSON.stringify(ap.body));
    const decider = (await team2.get('/api/me')).body.user ? team2 : null;
    assert.ok(decider, 'zweite Team-Person für das Vier-Augen-Prinzip vorhanden');
    const d = await decider.post(`/api/team/appeals/${ap.body.appeal.id}`, { decision: 'uphold', reason: 'Angaben geprüft, Aussetzung aufgehoben.' });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal(await eventStatus(s.db, ev.id), 'published');
    assert.ok(entries(log).some((e) => e.ref === `reinevent:${ev.id}`));
    await s.stop(); open = false;
    const copy = await restore(b1);
    r = await start({ database: copy, dir: join(work, 'r'), env: env(log, wit) });
    assert.equal(await eventStatus(r.db, ev.id), 'published', 'aufgehobene Aussetzung wird nicht durch die Sicherung zurückgedreht');
  } finally { if (open) await s.stop(); await r?.stop(); }
});

test('Fehler aus der Rollback-Probe: der Abgleich nach Wiederherstellung widerruft offene Pilot-Einladungen auch mit der eingeschränkten App-Rolle', { timeout: 120_000 }, async (t) => {
  const s = await start();
  try {
    if (!s.role) { t.skip('Keine Test-App-Rolle verfügbar'); return; }
    const team = await login(s.base, 'team@example.org');
    const inv = await team.post('/api/team/pilot/invites', { email: `offen-${randomUUID().slice(0, 6)}@example.org` });
    assert.equal(inv.status, 200, JSON.stringify(inv.body));
    const r = await s.api.reconcileDeletions({ afterRestore: true });
    assert.ok(r.invalidated.pilotInvites >= 1, `Einladung widerrufen: ${JSON.stringify(r.invalidated)}`);
    assert.equal((await s.db.prepare('SELECT COUNT(*)::int AS n FROM pilot_invites WHERE used_at IS NULL AND revoked_at IS NULL').get()).n, 0);
  } finally { await s.stop(); }
});

test('Sperren in Community und Chat, Rücknahme der Prüfung einer Organisation und Pause einer Gemeinde überstehen eine alte Sicherung', { timeout: 300_000 }, async () => {
  const work = tmp('ciruno-p22b-'); const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-');
  const s = await start({ env: env(log, wit) });
  let r; let open = true;
  try {
    const erika = await login(s.base, 'erika@example.org'); const werner = await login(s.base, 'werner@example.org');
    const monika = await login(s.base, 'monika@example.org'); const team = await login(s.base, 'team@example.org');
    const org = await s.db.prepare("SELECT id, slug FROM providers WHERE verified = 1 AND publication = 'published' AND slug IS NOT NULL ORDER BY id LIMIT 1").get();
    assert.ok(org, 'veröffentlichte, geprüfte Organisation vorhanden');
    const uid = async (mail) => (await s.db.prepare('SELECT id FROM users WHERE contact = ?').get(mail)).id;
    const bert = await person(s, 'Bert');
    assert.equal((await bert.post('/api/communities/wanderfreunde-musterstadt/join')).status, 200);
    const [werId, monId] = [await uid('werner@example.org'), await uid(bert.email)];
    const msg = await werner.post('/api/chat/channels/ch-seed-wf/messages', { text: 'Nachricht vor dem Ausschluss', clientId: `t-${randomUUID().slice(0, 10)}` });
    assert.equal(msg.status, 200, JSON.stringify(msg.body));
    const b0 = await backup(s, work, 'b0');
    // nach der Sicherung: Chat-Ausschluss (Werner), Community-Sperre und Aufhebung (Monika), Organisation zurückgenommen
    const cb = await erika.post(`/api/chat/messages/${msg.body.message.seq}/ban`, { reason: 'Wiederholt beleidigende Nachrichten.' }); assert.equal(cb.status, 200, JSON.stringify(cb.body));
    const ban = await erika.post(`/api/communities/wanderfreunde-musterstadt/members/${werId}/remove`, { ban: true, reason: 'Wiederholt beleidigende Nachrichten.' });
    assert.equal(ban.status, 200, JSON.stringify(ban.body));
    const gerd = await login(s.base, 'gerd@example.org');
    const mb = await gerd.post(`/api/communities/wanderfreunde-musterstadt/members/${monId}/remove`, { ban: true, reason: 'Versehentlich gesperrt, gleich wieder frei.' }); assert.equal(mb.status, 200, JSON.stringify(mb.body));
    const lb = await gerd.post(`/api/communities/wanderfreunde-musterstadt/bans/${monId}/lift`); assert.equal(lb.status, 200, JSON.stringify(lb.body));
    const ou = await team.post(`/api/team/organizations/${org.slug}/unverify`, { reason: 'Angaben haben sich als falsch herausgestellt.' }); assert.equal(ou.status, 200, JSON.stringify(ou.body));
    const tenant = await s.db.prepare("SELECT id FROM tenants WHERE status = 'active' ORDER BY id LIMIT 1").get();
    const tp = await team.post(`/api/team/municipalities/${tenant.id}/pause`, { reason: 'Prüfung einer Beschwerde über die Gemeindeseite.' });
    assert.equal(tp.status, 200, JSON.stringify(tp.body));
    const refs = entries(log).map((e) => e.ref).filter(Boolean);
    for (const k of ['chatban:ch-seed-wf', 'commban:c-wanderfreunde', 'communban:c-wanderfreunde', `orgunverify:${org.id}`, `tenantpause:${tenant.id}`]) assert.ok(refs.includes(k), `${k} im Protokoll`);
    assert.ok(!JSON.stringify(entries(log)).includes('beleidigend'), 'keine Begründung im Protokoll');
    await s.stop(); open = false;

    r = await start({ database: await restore(b0), dir: join(work, 'r'), env: env(log, wit) });
    assert.ok(await r.db.prepare("SELECT 1 AS x FROM chat_bans WHERE channel_id = 'ch-seed-wf' AND user_id = ?").get(werId), 'Chat-Ausschluss bleibt');
    assert.ok(await r.db.prepare("SELECT 1 AS x FROM community_bans WHERE community_id = 'c-wanderfreunde' AND user_id = ?").get(werId), 'Community-Sperre bleibt');
    assert.equal(await r.db.prepare("SELECT 1 AS x FROM community_members WHERE community_id = 'c-wanderfreunde' AND user_id = ?").get(werId), undefined, 'gesperrte Person ist kein Mitglied');
    assert.equal(await r.db.prepare("SELECT 1 AS x FROM community_bans WHERE community_id = 'c-wanderfreunde' AND user_id = ?").get(monId), undefined, 'gesperrt und wieder frei → frei');
    const p = await r.db.prepare('SELECT verified, publication FROM providers WHERE id = ?').get(org.id);
    assert.equal(Number(p.verified), 0); assert.equal(p.publication, 'draft', 'zurückgenommene Organisation wird nicht wieder öffentlich');
    assert.equal((await r.db.prepare('SELECT status FROM tenants WHERE id = ?').get(tenant.id)).status, 'paused', 'pausierte Gemeinde bleibt pausiert');
    const w2 = await login(r.base, 'werner@example.org');
    assert.notEqual((await w2.post('/api/chat/channels/ch-seed-wf/messages', { text: 'Bin ich wieder drin?', clientId: `t-${randomUUID().slice(0, 10)}` })).status, 200, 'kein Schreiben im Chat');
  } finally { if (open) await s.stop(); await r?.stop(); }
});
