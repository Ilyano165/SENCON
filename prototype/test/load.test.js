// Phase 12: Belastungstests für Ticketing und Einlass gegen einen echten Server mit PostgreSQL (App-Rolle, RLS aktiv).
// Ausführen: npm run test:load   (dauert etwa 1–2 Minuten; nicht Teil von npm test)
// Optional: CIRUNO_LOAD_PG_RESTART=1 startet zusätzlich den ganzen PostgreSQL-Dienst neu (braucht pg_ctlcluster, nur lokal).
//
// Geprüft: 500 gleichzeitige Bestellungen, mehrere Veranstaltungen gleichzeitig, wiederholte Anfragen (Idempotenz),
// abgebrochene Verbindungen, abgelaufene Reservierungen, 100 gleichzeitige Scans mit mehreren Einlasskräften,
// gleichzeitige Stornierung und Einlass, Datenbank-Abbruch während des Betriebs. Invarianten nach jedem Schritt:
// nie mehr gültige Tickets als Kontingent, nie ein Ticket zweimal eingelassen, Zähler stimmen mit den Zeilen überein, keine 500er.
// Gemessen: Antwortzeiten (p50/p95/p99/max), Fehlerquoten, Datenbank (Transaktionen, Rollbacks, Deadlocks, Verbindungen).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { exec } from 'node:child_process';
import { start, login } from './helpers.js';

const sha = (x) => createHash('sha256').update(x).digest('hex');
const COOKIE = 'sencon_session';
const pct = (arr, q) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.ceil(s.length * q) - 1)]); };
const stats = (ms) => ({ n: ms.length, p50: pct(ms, 0.5), p95: pct(ms, 0.95), p99: pct(ms, 0.99), max: Math.round(Math.max(0, ...ms)) });

/** HTTP mit Messung; abort: Millisekunden bis zum Abbruch durch den Client */
function agent(base, cookie) {
  return async function call(method, path, body, { abortAfter } = {}) {
    const ctl = abortAfter !== undefined ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), abortAfter) : null;
    const t0 = performance.now();
    try {
      const res = await fetch(base + path, { method, signal: ctl?.signal, headers: { Cookie: `${COOKIE}=${cookie}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
      let json = null; try { json = await res.json(); } catch { /* leer */ }
      return { status: res.status, body: json, ms: performance.now() - t0 };
    } catch (e) { return { status: 0, body: null, ms: performance.now() - t0, aborted: ctl?.signal.aborted, error: e.message }; }
    finally { clearTimeout(timer); }
  };
}

test('Belastung: Bestellungen, Scans, Abbrüche, Datenbank-Neustart – Invarianten halten, Zeiten gemessen', { timeout: 600_000 }, async (t) => {
  const s = await start({ env: { CIRUNO_DB_POOL_MAX: '10' } });
  const report = {};
  const db = s.db; // Eigentümer-Verbindung nur für Aufbau und Prüfungen
  try {
    // ---------- Aufbau: Personen mit Sitzung direkt in der Datenbank (wie nach der Anmeldung) ----------
    const N = 700;
    const people = [];
    await db.tx(async () => {
      for (let i = 0; i < N; i += 100) {
        const rows = []; const params = [];
        for (let k = i; k < Math.min(N, i + 100); k++) {
          const id = `u-load-${k}`; const token = randomBytes(24).toString('base64url');
          people.push({ id, token, call: agent(s.base, token) });
          rows.push(`(?, ?, 'email', ?, '54321', 'person', now(), now())`); params.push(id, `last-${k}@example.org`, `Last${k}`);
        }
        await db.query(`INSERT INTO users (id, contact, contact_type, first_name, plz, role, rules_accepted_at, created_at) VALUES ${rows.join(',')}`, params);
      }
      for (let i = 0; i < people.length; i += 200) {
        const chunk = people.slice(i, i + 200);
        await db.query(`INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ${chunk.map(() => "(?, ?, now(), now() + interval '1 day')").join(',')}`, chunk.flatMap((p) => [sha(p.token), p.id]));
      }
    });
    const gerd = await login(s.base, 'gerd@example.org');
    const team = await login(s.base, 'team@example.org');
    const FULL = (title) => ({ kind: 'club', organizer: { type: 'provider', id: 'p1' }, title, description: 'Belastungstest: Veranstaltung mit kostenlosen Tickets, viele gleichzeitige Bestellungen und Scans.',
      category: 'musik', cover: 'noten', date: '2026-12-19', start: '15:00', end: '18:00', place: { name: 'Stadthalle', address: 'Marktplatz 1, 54321 Musterstadt', district: 'Mitte' },
      publicVenue: true, accessibility: 'Ebenerdig.', visibility: 'public', seats: null, pricing: 'free' });
    async function event(title, quota) {
      const r = await gerd.post('/api/events', FULL(title)); assert.equal(r.status, 200, JSON.stringify(r.body));
      const id = r.body.event.id;
      assert.equal((await gerd.post(`/api/events/${id}/submit`)).status, 200);
      assert.equal((await team.post(`/api/team/events/${id}/approve`)).status, 200);
      assert.equal((await gerd.post(`/api/events/${id}/publish`)).status, 200);
      const ty = await gerd.post(`/api/events/${id}/ticket-types`, { name: 'Eintritt', quota, perOrderMax: 4, status: 'on_sale' });
      assert.equal(ty.status, 200, JSON.stringify(ty.body));
      return { id, typeId: ty.body.type.id, quota };
    }
    const order = async (p, ev, { key = randomUUID(), quantity = 1, abortAfter } = {}) => {
      const r = await p.call('POST', `/api/events/${ev.id}/ticket-orders`, { items: [{ typeId: ev.typeId, quantity }], idempotencyKey: key }, { abortAfter });
      if (r.status !== 200) return { reserve: r };
      const c = await p.call('POST', `/api/ticket-orders/${r.body.order.id}/confirm`, {});
      return { reserve: r, confirm: c };
    };
    /** Invarianten direkt in der Datenbank */
    async function invariants(label) {
      const mism = await db.prepare('SELECT COUNT(*) AS n FROM ciruno_ticket_counter_mismatches()').get();
      assert.equal(mism.n, 0, `${label}: Zähler weichen von den Zeilen ab`);
      const over = await db.prepare(`SELECT tt.id FROM ticket_types tt WHERE (SELECT COUNT(*) FROM tickets t WHERE t.ticket_type_id = tt.id AND t.status IN ('valid','checked_in')) > tt.quota`).all();
      assert.deepEqual(over, [], `${label}: mehr gültige Tickets als Kontingent`);
      const dbl = await db.prepare("SELECT ticket_id FROM ticket_checkins WHERE result = 'admitted' GROUP BY ticket_id HAVING COUNT(*) > 1").all();
      assert.deepEqual(dbl, [], `${label}: Ticket zweimal eingelassen`);
      const orphan = await db.prepare("SELECT t.id FROM tickets t WHERE t.status = 'checked_in' AND NOT EXISTS (SELECT 1 FROM ticket_checkins c WHERE c.ticket_id = t.id AND c.result = 'admitted')").all();
      assert.deepEqual(orphan, [], `${label}: eingecheckt ohne Einlassprotokoll`);
      const ghost = await db.prepare("SELECT c.ticket_id FROM ticket_checkins c JOIN tickets t ON t.id = c.ticket_id WHERE c.result = 'admitted' AND t.status <> 'checked_in'").all();
      assert.deepEqual(ghost, [], `${label}: Einlassprotokoll ohne eingechecktes Ticket`);
    }
    const dbStat = async () => (await db.query('SELECT xact_commit::int8 AS c, xact_rollback::int8 AS r, deadlocks::int8 AS d FROM pg_stat_database WHERE datname = current_database()')).rows[0];
    /** Höchstzahl gleichzeitiger Datenbankverbindungen der App während fn */
    async function measured(name, fn) {
      const before = await dbStat(); let maxConn = 0; let run = true;
      const sampler = (async () => { while (run) { const r = await db.query("SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name LIKE 'ciruno%' AND application_name NOT LIKE 'ciruno-migrate%'").catch(() => ({ rows: [{ n: 0 }] })); maxConn = Math.max(maxConn, r.rows[0].n); await new Promise((ok) => setTimeout(ok, 25)); } })();
      const t0 = performance.now();
      let out; try { out = await fn(); } finally { run = false; await sampler; }
      const after = await dbStat();
      report[name] = { ...(report[name] || {}), wallMs: Math.round(performance.now() - t0), db: { commits: Number(after.c - before.c), rollbacks: Number(after.r - before.r), deadlocks: Number(after.d - before.d), maxConnections: maxConn } };
      return out;
    }
    const statusCount = (rs) => rs.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {});

    // ---------- 1. 500 gleichzeitige Bestellungen bei 100 Tickets ----------
    const big = await event('Großes Konzert', 100);
    const r1 = await measured('1_500_bestellungen_100_tickets', () => Promise.all(people.slice(0, 500).map((p) => order(p, big))));
    const ok1 = r1.filter((r) => r.confirm?.status === 200);
    const reserveStatus = statusCount(r1.map((r) => r.reserve));
    report['1_500_bestellungen_100_tickets'] = { ...report['1_500_bestellungen_100_tickets'], bestätigt: ok1.length, reservieren: reserveStatus,
      reservierenMs: stats(r1.map((r) => r.reserve.ms)), bestätigenMs: stats(ok1.map((r) => r.confirm.ms)) };
    assert.equal(ok1.length, 100, 'genau das Kontingent wird ausgegeben');
    assert.ok(r1.every((r) => r.reserve.status === 200 || r.reserve.status === 409), `nur 200/409: ${JSON.stringify(reserveStatus)}`);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE ticket_type_id = ? AND status = 'valid'").get(big.typeId)).n, 100);
    await invariants('500 Bestellungen');

    // ---------- 2. Mehrere Veranstaltungen gleichzeitig ----------
    const evs = [await event('Stadtfest', 60), await event('Lesung', 40), await event('Sportfest', 200)];
    const r2 = await measured('2_drei_veranstaltungen_gleichzeitig', () => Promise.all(evs.flatMap((ev, k) => people.slice(100 * k, 100 * k + 150).map((p) => order(p, ev).then((r) => ({ ...r, ev: ev.id }))))));
    const per = evs.map((ev) => r2.filter((r) => r.ev === ev.id && r.confirm?.status === 200).length);
    report['2_drei_veranstaltungen_gleichzeitig'] = { ...report['2_drei_veranstaltungen_gleichzeitig'], anfragen: r2.length, bestätigtJeVeranstaltung: per, reservierenMs: stats(r2.map((r) => r.reserve.ms)) };
    assert.deepEqual(per, [60, 40, 150], 'Kontingente getrennt, keine Überbuchung, Sportfest bedient alle 150');
    await invariants('mehrere Veranstaltungen');

    // ---------- 3. Wiederholte Anfragen: gleiche Kennung dreifach gleichzeitig ----------
    const rep = await event('Wiederholungen', 300);
    const r3 = await measured('3_wiederholte_anfragen', () => Promise.all(people.slice(200, 300).map(async (p) => {
      const key = randomUUID();
      const tries = await Promise.all([0, 1, 2].map(() => p.call('POST', `/api/events/${rep.id}/ticket-orders`, { items: [{ typeId: rep.typeId, quantity: 2 }], idempotencyKey: key })));
      const ids = new Set(tries.filter((x) => x.status === 200).map((x) => x.body.order.id));
      const id = [...ids][0];
      const conf = id ? await Promise.all([0, 1, 2].map(() => p.call('POST', `/api/ticket-orders/${id}/confirm`, {}))) : [];
      return { tries, ids, conf };
    })));
    report['3_wiederholte_anfragen'] = { ...report['3_wiederholte_anfragen'], personen: 100, reservierenStatus: statusCount(r3.flatMap((x) => x.tries)), bestätigenStatus: statusCount(r3.flatMap((x) => x.conf)) };
    assert.ok(r3.every((x) => x.ids.size === 1), 'je Person genau eine Bestellung trotz dreifacher Anfrage');
    assert.ok(r3.every((x) => x.tries.every((y) => y.status === 200 || y.status === 409)), JSON.stringify(report['3_wiederholte_anfragen']));
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE ticket_type_id = ? AND status = 'valid'").get(rep.typeId)).n, 200, '100 Personen × 2 Tickets, nichts doppelt');
    await invariants('wiederholte Anfragen');

    // ---------- 4. Abgebrochene Verbindungen, danach abgelaufene Reservierungen ----------
    const ab = await event('Abbrüche', 80);
    const r4 = await measured('4_abgebrochene_verbindungen', () => Promise.all(people.slice(300, 450).map((p, i) => p.call('POST', `/api/events/${ab.id}/ticket-orders`, { items: [{ typeId: ab.typeId, quantity: 1 }], idempotencyKey: randomUUID() }, { abortAfter: i % 3 === 0 ? 0 : 5 + (i % 40) }))));
    await new Promise((ok) => setTimeout(ok, 1500)); // Server arbeitet abgebrochene Anfragen zu Ende
    const reserved = (await db.prepare("SELECT COUNT(*) AS n FROM ticket_orders WHERE activity_id = ? AND status = 'reserved'").get(ab.id)).n;
    report['4_abgebrochene_verbindungen'] = { ...report['4_abgebrochene_verbindungen'], anfragen: 150, vomClientAbgebrochen: r4.filter((r) => r.aborted).length, dennochReserviert: reserved };
    assert.ok(reserved <= 80, 'nie mehr reserviert als Kontingent');
    await invariants('abgebrochene Verbindungen');
    // Reservierungen laufen ab (Zeit vorgestellt): die nächste Bestellung räumt auf und gibt das Kontingent frei
    await db.prepare("UPDATE ticket_orders SET reserved_until = reserved_until - interval '11 minutes' WHERE activity_id = ? AND status = 'reserved'").run(ab.id);
    const late = await order(people[460], ab);
    assert.equal(late.confirm?.status, 200, 'Kontingent wieder frei');
    const after4 = await db.prepare("SELECT status, COUNT(*)::int AS n FROM ticket_orders WHERE activity_id = ? GROUP BY status ORDER BY status").all(ab.id);
    report['4_abgebrochene_verbindungen'].nachAblauf = Object.fromEntries(after4.map((r) => [r.status, r.n]));
    assert.equal((await db.prepare('SELECT reserved_count FROM ticket_types WHERE id = ?').get(ab.typeId)).reserved_count, 0);
    await invariants('abgelaufene Reservierungen');

    // ---------- 5. 100 gleichzeitige Scans, drei Einlasskräfte, jedes Ticket von zwei Geräten ----------
    const staff = people.slice(650, 653);
    for (const st of staff) {
      const inv = await gerd.post(`/api/events/${big.id}/staff-invites`, { role: 'checkin', days: 1 });
      assert.equal(inv.status, 200, JSON.stringify(inv.body));
      const acc = await st.call('POST', `/api/event-staff-invites/${inv.body.link.split('/').pop()}/accept`, {});
      assert.equal(acc.status, 200, JSON.stringify(acc.body));
    }
    const codes = [];
    for (let i = 0; i < 500 && codes.length < 100; i++) {
      const r = r1[i]; if (r.confirm?.status !== 200) continue;
      const tk = r.confirm.body.order.tickets[0];
      const g = await people[i].call('GET', `/api/tickets/${tk}`);
      codes.push(g.body.ticket.code);
    }
    assert.equal(codes.length, 100);
    const r5 = await measured('5_100_scans_drei_einlasskraefte', () => Promise.all(codes.flatMap((code, i) => [
      staff[i % 3].call('POST', `/api/events/${big.id}/checkin/admit`, { code, scanId: randomUUID() }),
      staff[(i + 1) % 3].call('POST', `/api/events/${big.id}/checkin/admit`, { code, scanId: randomUUID() }),
    ])));
    const res5 = r5.reduce((m, r) => { const k = r.status === 200 ? r.body.result : `http${r.status}`; m[k] = (m[k] || 0) + 1; return m; }, {});
    report['5_100_scans_drei_einlasskraefte'] = { ...report['5_100_scans_drei_einlasskraefte'], scans: r5.length, ergebnisse: res5, einlassMs: stats(r5.map((r) => r.ms)) };
    assert.deepEqual(res5, { admitted: 100, already_used: 100 }, 'jedes Ticket genau einmal eingelassen');
    await invariants('100 Scans');

    // ---------- 6. Gleichzeitig: Person storniert, Einlasskraft scannt ----------
    const cx = await event('Storno gegen Einlass', 100);
    for (const st of staff) {
      const inv = await gerd.post(`/api/events/${cx.id}/staff-invites`, { role: 'checkin', days: 1 });
      await st.call('POST', `/api/event-staff-invites/${inv.body.link.split('/').pop()}/accept`, {});
    }
    const buyers6 = people.slice(500, 560);
    const tickets6 = [];
    for (const p of buyers6) { const o = await order(p, cx); const tk = o.confirm.body.order.tickets[0]; tickets6.push({ p, tk, code: (await p.call('GET', `/api/tickets/${tk}`)).body.ticket.code }); }
    const r6 = await measured('6_storno_gegen_einlass', () => Promise.all(tickets6.map(async (x, i) => {
      const [c, a] = await Promise.all([x.p.call('POST', `/api/tickets/${x.tk}/cancel`, {}), staff[i % 3].call('POST', `/api/events/${cx.id}/checkin/admit`, { code: x.code, scanId: randomUUID() })]);
      return { c, a, tk: x.tk };
    })));
    let cancelled = 0; let admitted = 0;
    for (const x of r6) {
      const final = (await db.prepare('SELECT status FROM tickets WHERE id = ?').get(x.tk)).status;
      const cOk = x.c.status === 200; const aOk = x.a.status === 200 && x.a.body.result === 'admitted';
      assert.ok(cOk !== aOk, `genau eines gewinnt (Storno ${x.c.status}, Einlass ${x.a.body?.result})`);
      assert.equal(final, cOk ? 'cancelled' : 'checked_in');
      if (!aOk) assert.equal(x.a.body.result, 'cancelled', 'Einlass nach Storno wird abgelehnt');
      cOk ? cancelled++ : admitted++;
    }
    report['6_storno_gegen_einlass'] = { ...report['6_storno_gegen_einlass'], tickets: r6.length, storniert: cancelled, eingelassen: admitted };
    await invariants('Storno gegen Einlass');

    // ---------- 7. Datenbank-Verbindungen brechen während des Betriebs ab ----------
    const dr = await event('Datenbank-Abbruch', 300);
    const before7 = (await db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE ticket_type_id = ? AND status = 'valid'").get(dr.typeId)).n;
    const killer = (async () => {
      await new Promise((ok) => setTimeout(ok, 40));
      // Alle Verbindungen der Anwendung zu dieser Datenbank beenden (wie ein Neustart/Failover aus Sicht der App)
      const k = await db.query("SELECT COUNT(*) FILTER (WHERE pg_terminate_backend(pid))::int AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND application_name LIKE 'ciruno%'");
      return k.rows[0].n;
    })();
    const r7 = await measured('7_datenbank_abbruch', () => Promise.all(people.slice(560, 640).map((p) => order(p, dr))));
    const killed = await killer;
    const all7 = r7.flatMap((r) => [r.reserve, r.confirm].filter(Boolean));
    const st7 = statusCount(all7);
    report['7_datenbank_abbruch'] = { ...report['7_datenbank_abbruch'], beendeteVerbindungen: killed, antworten: st7 };
    assert.ok(!st7[500], `keine 500er bei Datenbank-Abbruch: ${JSON.stringify(st7)}`);
    assert.ok(Object.keys(st7).every((k) => ['200', '409', '503'].includes(k)), JSON.stringify(st7));
    // Danach läuft alles wieder: Wiederholung derselben Bestellungen mit neuen Anfragen
    const health = await people[0].call('GET', '/api/health');
    assert.equal(health.status, 200, 'Server erholt sich selbst');
    const again7 = await Promise.all(r7.filter((r) => r.confirm?.status !== 200).map((r, i) => order(people[560 + i], dr)));
    assert.ok(again7.every((r) => r.confirm?.status === 200 || r.reserve.status === 409), JSON.stringify(statusCount(again7.map((r) => r.confirm || r.reserve))));
    report['7_datenbank_abbruch'].gültigeTicketsDanach = (await db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE ticket_type_id = ? AND status = 'valid'").get(dr.typeId)).n - before7;
    await invariants('Datenbank-Abbruch');

    // ---------- 8. Optional: ganzer PostgreSQL-Dienst startet neu ----------
    if (process.env.CIRUNO_LOAD_PG_RESTART === '1') {
      // Neustart im Hintergrund; währenddessen laufend Anfragen (Lesen und Bestellen)
      const restart = new Promise((ok, fail) => exec('pg_ctlcluster 16 main restart', (e) => (e ? fail(e) : ok())));
      let restarting = true; restart.finally(() => { restarting = false; }).catch(() => {});
      const during = [];
      for (let i = 0; restarting && i < 400; i++) {
        during.push(people[640 + (i % 10)].call('GET', '/api/health'), people[640 + (i % 10)].call('GET', `/api/events/${dr.id}`));
        await new Promise((ok) => setTimeout(ok, 20));
      }
      await restart;
      const st8 = statusCount(await Promise.all(during));
      let healthy = false; const t0 = performance.now();
      for (let i = 0; i < 60 && !healthy; i++) { healthy = (await people[0].call('GET', '/api/health')).status === 200; if (!healthy) await new Promise((ok) => setTimeout(ok, 500)); }
      report['8_postgres_neustart'] = { antwortenWährendNeustart: st8, wiederErreichbarNachMs: Math.round(performance.now() - t0) };
      assert.ok(healthy, 'nach dem Neustart wieder erreichbar');
      assert.ok(!st8[500], `keine 500er während des Neustarts: ${JSON.stringify(st8)}`);
      const o8 = await order(people[641], dr); assert.equal(o8.confirm?.status, 200);
      await invariants('PostgreSQL-Neustart');
    } else report['8_postgres_neustart'] = 'übersprungen (CIRUNO_LOAD_PG_RESTART=1 setzen)';

    // ---------- 9. Einlass bei Ausfällen: Verbindungsabbruch, verlorene Antworten, PostgreSQL-Neustart ----------
    // Verhalten wie das Einlassgerät: feste Scan-ID je Versuch; bei Abbruch oder 503 erst nachfragen, dann mit derselben ID wiederholen.
    // Geprüft: jede Antwort "eingelassen" ist in der Datenbank gespeichert; je Ticket genau ein Einlass; nichts bleibt ungeklärt.
    const ev9 = await event('Einlass bei Ausfällen', 120);
    for (const st of staff) {
      const inv = await gerd.post(`/api/events/${ev9.id}/staff-invites`, { role: 'checkin', days: 1 });
      await st.call('POST', `/api/event-staff-invites/${inv.body.link.split('/').pop()}/accept`, {});
    }
    const t9 = [];
    for (const p of people.slice(655, 695)) {
      const o = await order(p, ev9, { quantity: 3 }); assert.equal(o.confirm?.status, 200, JSON.stringify(o.reserve.body));
      for (const tk of o.confirm.body.order.tickets) t9.push({ tk, code: (await p.call('GET', `/api/tickets/${tk}`)).body.ticket.code });
    }
    const seen9 = {};
    async function deviceScan(st, code, { loseFirstAnswer = false } = {}) {
      const scanId = randomUUID();
      for (let attempt = 0; attempt < 80; attempt++) {
        const r = await st.call('POST', `/api/events/${ev9.id}/checkin/admit`, { code, scanId }, loseFirstAnswer && attempt === 0 ? { abortAfter: 1 + Math.floor(Math.random() * 25) } : {});
        const k = r.status === 0 ? (r.aborted ? 'abgebrochen' : 'verbindung') : `http${r.status}`; seen9[k] = (seen9[k] || 0) + 1;
        if (r.status === 200) return { scanId, result: r.body.result, replayed: !!r.body.replayed };
        assert.ok([0, 503].includes(r.status), `nur Abbruch oder 503 erlaubt, nicht ${r.status}: ${JSON.stringify(r.body)}`);
        await new Promise((ok) => setTimeout(ok, 150));
        const q = await st.call('GET', `/api/events/${ev9.id}/checkin/scans/${scanId}`);
        if (q.status === 200 && q.body.found) return { scanId, result: q.body.result, replayed: true };
      }
      return { scanId, result: 'ungeklärt' };
    }
    async function wave(label, list, disrupt) {
      // je Ticket zwei Einlasskräfte gleichzeitig (verschiedene Scan-IDs); die erste verliert ihre erste Antwort
      const scans = Promise.all(list.flatMap((x, i) => [
        deviceScan(staff[i % 3], x.code, { loseFirstAnswer: true }).then((r) => ({ ...r, tk: x.tk })),
        (async () => { await new Promise((ok) => setTimeout(ok, i * 4)); return { ...(await deviceScan(staff[(i + 1) % 3], x.code)), tk: x.tk }; })(),
      ]));
      const d = await disrupt();
      const res = await scans;
      const byTicket = {};
      for (const r of res) {
        assert.notEqual(r.result, 'ungeklärt', `${label}: Scan ohne geklärtes Ergebnis`);
        (byTicket[r.tk] ||= []).push(r);
        if (r.result === 'admitted') {
          const row = await db.prepare("SELECT 1 FROM ticket_checkins WHERE client_scan_id = ? AND result = 'admitted' AND ticket_id = ?").get(r.scanId, r.tk);
          assert.ok(row, `${label}: "eingelassen" angezeigt, aber nicht gespeichert`);
        }
      }
      for (const [tk, rs] of Object.entries(byTicket)) {
        assert.equal(rs.filter((r) => r.result === 'admitted').length, 1, `${label}: Ticket ${tk} nicht genau einmal eingelassen: ${rs.map((r) => r.result)}`);
        assert.equal((await db.prepare('SELECT status FROM tickets WHERE id = ?').get(tk)).status, 'checked_in');
      }
      await invariants(label);
      return { tickets: list.length, scans: res.length, ergebnisse: statusCount(res.map((r) => ({ status: r.result }))), wiederholtBeantwortet: res.filter((r) => r.replayed).length, ...d };
    }
    report['9a_einlass_verbindungsabbruch'] = await wave('Einlass bei Verbindungsabbruch', t9.slice(0, 60), async () => {
      await new Promise((ok) => setTimeout(ok, 60));
      const k = await db.query("SELECT COUNT(*) FILTER (WHERE pg_terminate_backend(pid))::int AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND application_name LIKE 'ciruno%'");
      return { beendeteVerbindungen: k.rows[0].n };
    });
    if (process.env.CIRUNO_LOAD_PG_RESTART === '1') {
      report['9b_einlass_postgres_neustart'] = await wave('Einlass bei PostgreSQL-Neustart', t9.slice(60), async () => {
        await new Promise((ok) => setTimeout(ok, 60));
        await new Promise((ok, fail) => exec('pg_ctlcluster 16 main restart', (e) => (e ? fail(e) : ok())));
        return { neustart: true };
      });
    } else report['9b_einlass_postgres_neustart'] = 'übersprungen (CIRUNO_LOAD_PG_RESTART=1 setzen)';
    report['9_antworten_je_versuch'] = seen9;

    // ---------- Betriebsübersicht des Servers ----------
    const ops = (await team.get('/api/team/ops')).body;
    report.betrieb = { counters: ops.counters, pool: ops.pool, maxInFlight: ops.maxInFlight,
      routen: Object.fromEntries(Object.entries(ops.routes).filter(([k]) => /ticket-orders|checkin\/admit|tickets\/:id\/cancel/.test(k))) };
    assert.ok(ops.counters['tickets.scan.already_used'] >= 100, 'Doppel-Scans werden gezählt');
    assert.ok(ops.counters['tickets.reservation_expired'] >= 1, 'abgelaufene Reservierungen werden gezählt');
    assert.ok(ops.counters['db.unavailable'] >= 1 || st7[503] === undefined, 'Datenbank-Ausfälle werden gezählt');
    assert.doesNotMatch(JSON.stringify(ops), /example\.org|Last\d+|u-load-|CIRUNO-T1/, 'keine Personendaten in der Betriebsübersicht');
    t.diagnostic(JSON.stringify(report, null, 1));
    console.log(JSON.stringify(report, null, 1));
  } finally { await s.stop(); }
});
