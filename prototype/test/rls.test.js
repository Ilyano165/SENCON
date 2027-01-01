// Phase 12: Row-Level Security und Mandantentrennung für Ticketdaten.
// 1. Datenbankebene: die App-Rolle sieht ohne Kontext keine Ticketzeilen; Kontext gilt nur in der Transaktion (Pooling).
// 2. API-Matrix: geschützte Ticket-Endpunkte gegen fremde Personen, fremde Gemeinden/Organisationen, Einlasskräfte
//    anderer Veranstaltungen und Rollen ohne Veranstaltungsrecht – immer 401/404, nie Personendaten im Fehler.
// 3. Systemarbeit (asSystem) nur an einer festen, geprüften Liste von Stellen im Code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { start, client, login } from './helpers.js';
import { createDatabase, openDatabase } from '../server/db.js';
import { createTestDatabase, TEST_APP_ROLE, testAppRole } from './pg.js';
import pg from 'pg';

const key = () => randomUUID();
const person = async (s, name) => await login(s.base, `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@example.org`, { firstName: name, plz: '54321', rulesAccepted: true });
const FULL = (over = {}) => ({
  title: 'Herbstwanderung mit Einkehr', description: 'Gemeinsame Wanderung durch den Stadtwald mit Einkehr im Waldcafé. Kostenloses Ticket nötig, Plätze begrenzt.',
  category: 'natur', cover: 'wald', date: '2026-12-19', start: '10:00', end: '13:00',
  place: { name: 'Treffpunkt Waldparkplatz', address: 'Waldweg 1, 54321 Musterstadt', district: 'Nord' }, publicVenue: true,
  accessibility: 'Feste Wege.', visibility: 'public', seats: null, pricing: 'free', ...over,
});
async function buy(c, id, typeId, quantity = 1) {
  const o = await c.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId, quantity }], idempotencyKey: key() });
  assert.equal(o.status, 200, JSON.stringify(o.body));
  const r = await c.post(`/api/ticket-orders/${o.body.order.id}/confirm`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.order;
}

test('Datenbank: App-Rolle sieht ohne Kontext keine Ticketdaten; Kontext gilt nur in der Transaktion; Schreiben fremder Zeilen abgelehnt', async (t) => {
  const s = await start();
  try {
    if (!s.role) { t.skip('Keine Test-App-Rolle verfügbar (Verbindung darf keine Rollen anlegen) – RLS nicht prüfbar'); return; }
    assert.equal(s.appDb.rls.enforced, true, `RLS muss wirken: ${s.appDb.rls.reasons.join('; ')}`);
    const monika = await login(s.base, 'monika@example.org');
    const werner = await person(s, 'Werner');
    const types = (await monika.get('/api/events/e-neujahr')).body.event.ticketing.types;
    const om = await buy(monika, 'e-neujahr', types[0].id, 2);
    const ow = await buy(werner, 'e-neujahr', types[0].id, 1);
    const mId = (await s.db.prepare('SELECT id FROM users WHERE contact = ?').get('monika@example.org')).id;
    assert.equal((await s.db.prepare("SELECT COUNT(*)::int AS n FROM tickets WHERE activity_id = 'e-neujahr'").get()).n, 3, 'Eigentümerin sieht alle (Prüfverbindung)');

    // Eigene Verbindung als App-Rolle, ein einziger Pool-Platz: zeigt, dass Kontext nicht in die nächste Transaktion übergeht
    const app = createDatabase({ url: s.database.url, poolMax: 1, role: s.role });
    try {
      const count = async () => (await app.prepare("SELECT COUNT(*)::int AS n FROM tickets WHERE activity_id = 'e-neujahr'").get()).n;
      assert.equal(await count(), 0, 'ohne Kontext: nichts');
      assert.equal((await app.prepare('SELECT COUNT(*)::int AS n FROM ticket_orders').get()).n, 0);
      assert.equal((await app.prepare('SELECT COUNT(*)::int AS n FROM ticket_checkins').get()).n, 0);
      assert.equal(await app.tx(async () => { await app.setUser(mId); return await count(); }), 2, 'Inhaberin: nur eigene Tickets');
      assert.equal(await count(), 0, 'nach der Transaktion ist der Kontext weg (gleiche Verbindung)');
      assert.equal(await app.tx(async () => { await app.setUser(mId); return (await app.prepare('SELECT * FROM tickets WHERE order_id = ?').get(ow.id)); }), undefined,
        'fremdes Ticket per ID: unsichtbar, auch wenn der Code die Prüfung vergäße');
      assert.equal(await app.tx(async () => { await app.grantEvent('e-neujahr'); return await count(); }), 3, 'Freigabe der Veranstaltung: alle Tickets dieser Veranstaltung');
      assert.equal(await app.tx(async () => { await app.grantEvent('e-lichter'); return await count(); }), 0, 'Freigabe einer anderen Veranstaltung hilft nicht');
      assert.equal(await app.tx(async () => await app.asSystem(count)), 3, 'Systemarbeit sieht alles');
      assert.equal(await app.tx(async () => { await app.asSystem(count); return await count(); }), 0, 'nach asSystem wieder eingeschränkt');
      // Schreiben: Ticket einer anderen Person ändern oder Einlass ohne Freigabe protokollieren
      const upd = await app.tx(async () => { await app.setUser(mId); return await app.prepare("UPDATE tickets SET status = 'void', cancelled_at = now() WHERE order_id = ?").run(ow.id); });
      assert.equal(upd.changes, 0, 'fremde Zeile wird nicht getroffen');
      await assert.rejects(app.tx(async () => { await app.setUser(mId); await app.prepare("INSERT INTO ticket_checkins (ticket_id, activity_id, scanned_by, result, created_at) VALUES (NULL, 'e-neujahr', ?, 'invalid', now())").run(mId); }),
        /row-level security/, 'Einlassprotokoll ohne Freigabe: abgelehnt');
      await assert.rejects(app.prepare("UPDATE schema_migrations SET checksum = 'x'").run(), /permission denied/, 'App-Rolle darf Migrationen nicht ändern');
      assert.equal((await app.prepare('SELECT COUNT(*)::int AS n FROM ciruno_ticket_counter_mismatches()').get()).n, 0, 'Zähler stimmen (Prüffunktion ohne Personendaten)');
    } finally { await app.close(); }
    assert.ok(om.id);
  } finally { await s.stop(); }
});

test('Mandantentrennung über die API: fremde Gemeinden, Organisationen, Veranstaltungen und Rollen ohne Veranstaltungsrecht', async () => {
  const s = await start();
  try {
    const anon = client(s.base);
    const kultur = await login(s.base, 'kultur@example.org');     // Gemeinde Musterstadt, Veranstalterin von e-neujahr
    const rathaus = await login(s.base, 'rathaus@example.org');   // Inhaber der Gemeinde Beispielhausen
    const redaktion = await login(s.base, 'redaktion@example.org'); // Redaktion Musterstadt
    const ines = await login(s.base, 'ines@example.org');         // Inhaberin einer anderen Organisation (Buchhandlung)
    const tom = await login(s.base, 'tom@example.org');           // Redaktion Wanderfreunde
    const gerd = await login(s.base, 'gerd@example.org');         // Verein Wanderfreunde
    const team = await login(s.base, 'team@example.org');
    const monika = await login(s.base, 'monika@example.org');
    const helfer = await person(s, 'Helfer');

    // Zweite Veranstaltung: Verein (anderer Veranstalter)
    const e2 = (await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, ...FULL() })).body.event.id;
    assert.equal((await gerd.post(`/api/events/${e2}/submit`)).status, 200);
    assert.equal((await team.post(`/api/team/events/${e2}/approve`)).status, 200);
    assert.equal((await gerd.post(`/api/events/${e2}/publish`)).status, 200);
    const t2 = (await gerd.post(`/api/events/${e2}/ticket-types`, { name: 'Eintritt', quota: 10, perOrderMax: 2, status: 'on_sale' })).body.type;
    const types1 = (await monika.get('/api/events/e-neujahr')).body.event.ticketing.types;
    const o1 = await buy(monika, 'e-neujahr', types1[0].id, 1);
    const o2 = await buy(monika, e2, t2.id, 1);
    const tk1 = o1.tickets[0]; const tk2 = o2.tickets[0];
    const code1 = (await monika.get(`/api/tickets/${tk1}`)).body.ticket.code;
    const code2 = (await monika.get(`/api/tickets/${tk2}`)).body.ticket.code;

    // Einlasskraft nur für e-neujahr
    const inv = await kultur.post('/api/events/e-neujahr/staff-invites', { role: 'checkin', days: 1 });
    assert.equal((await helfer.post(`/api/event-staff-invites/${inv.body.link.split('/').pop()}/accept`)).status, 200);
    // Veranstaltungsadministration nur für e2
    const inv2 = await gerd.post(`/api/events/${e2}/staff-invites`, { role: 'admin', days: 1 });
    const adm = await person(s, 'Admina');
    assert.equal((await adm.post(`/api/event-staff-invites/${inv2.body.link.split('/').pop()}/accept`)).status, 200);

    const protectedFor = (ev, tk) => [
      ['GET', `/api/events/${ev}/tickets/admin`], ['GET', `/api/events/${ev}/attendees`], ['GET', `/api/events/${ev}/checkin`],
      ['POST', `/api/events/${ev}/checkin/verify`, { code: ev === 'e-neujahr' ? code1 : code2 }],
      ['POST', `/api/events/${ev}/checkin/admit`, { code: ev === 'e-neujahr' ? code1 : code2 }],
      ['POST', `/api/events/${ev}/staff-invites`, { role: 'checkin' }],
      ['POST', `/api/events/${ev}/tickets/${tk}/cancel`, { reason: 'Test der Rechte' }],
      ['POST', `/api/events/${ev}/ticket-types`, { name: 'Gekapert', quota: 1 }],
    ];
    const holderData = /Monika|monika@|token_hash/;
    async function deny(who, label, list) {
      for (const [m, p, b] of list) {
        const r = await who.raw(m, p, b);
        assert.ok([401, 404].includes(r.status), `${label}: ${m} ${p} muss gesperrt sein, war ${r.status}`);
        assert.doesNotMatch(JSON.stringify(r.body || {}), holderData, `${label}: keine Personendaten im Fehler (${p})`);
      }
    }
    await deny(anon, 'ohne Anmeldung', [...protectedFor('e-neujahr', tk1), ...protectedFor(e2, tk2)]);
    await deny(rathaus, 'fremde Gemeinde', [...protectedFor('e-neujahr', tk1), ...protectedFor(e2, tk2)]);
    await deny(ines, 'fremde Organisation', [...protectedFor('e-neujahr', tk1), ...protectedFor(e2, tk2)]);
    await deny(kultur, 'Gemeinde bei Vereinsveranstaltung', protectedFor(e2, tk2));
    await deny(gerd, 'Verein bei Gemeindeveranstaltung', protectedFor('e-neujahr', tk1));
    await deny(redaktion, 'Gemeinde-Redaktion (keine Ticketrechte)', protectedFor('e-neujahr', tk1));
    await deny(tom, 'Organisations-Redaktion (keine Einlassrechte)', protectedFor(e2, tk2));
    await deny(team, 'CIRUNO-Team (Moderation, kein Einlass)', [...protectedFor('e-neujahr', tk1), ...protectedFor(e2, tk2)]);
    await deny(monika, 'Ticketinhaberin', [...protectedFor('e-neujahr', tk1), ...protectedFor(e2, tk2)]);
    // Einlasskraft: eigene Veranstaltung nur Einlass, keine Liste; fremde Veranstaltung gar nichts
    await deny(helfer, 'Einlasskraft fremde Veranstaltung', protectedFor(e2, tk2));
    await deny(helfer, 'Einlasskraft ohne Listen/Verwaltung', protectedFor('e-neujahr', tk1).filter(([, p]) => !/checkin/.test(p)));
    const wrong = await helfer.post('/api/events/e-neujahr/checkin/verify', { code: code2 });
    assert.equal(wrong.status, 200); assert.equal(wrong.body.result, 'wrong_event'); assert.equal(wrong.body.ticket, null, 'fremdes Ticket: keine Angaben');
    // Administration e2: nur e2
    await deny(adm, 'Veranstaltungsadministration fremde Veranstaltung', protectedFor('e-neujahr', tk1));
    assert.equal((await adm.get(`/api/events/${e2}/attendees`)).status, 200);
    // Tickets und Bestellungen anderer Personen
    for (const who of [rathaus, ines, helfer, adm, kultur, gerd, team]) {
      for (const p of [`/api/tickets/${tk1}`, `/api/tickets/${tk2}/qr.svg`, `/api/ticket-orders/${o1.id}`]) assert.equal((await who.get(p)).status, 404, p);
      assert.equal((await who.post(`/api/tickets/${tk1}/cancel`)).status, 404);
      assert.equal((await who.post(`/api/ticket-orders/${o2.id}/confirm`)).status, 404);
    }
    const mine = (await rathaus.get('/api/me/tickets')).body;
    assert.equal(mine.upcoming.length + mine.past.length, 0, '„Meine Tickets“ zeigt nur eigene');
    // Gültig geblieben: nichts von alledem hat ein Ticket verändert
    assert.equal((await monika.get(`/api/tickets/${tk1}`)).body.ticket.status, 'valid');
    assert.equal((await monika.get(`/api/tickets/${tk2}`)).body.ticket.status, 'valid');
  } finally { await s.stop(); }
});

test('Systemarbeit (asSystem) nur an festgelegten Stellen; Veranstaltungsfreigabe nur nach Rollenprüfung', () => {
  const dir = new URL('../server/', import.meta.url).pathname;
  const files = [...readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => join(dir, f)), ...readdirSync(join(dir, 'modules')).map((f) => join(dir, 'modules', f))];
  const found = {};
  for (const f of files) {
    const n = (readFileSync(f, 'utf8').match(/db\.asSystem\(/g) || []).length;
    if (n) found[f.slice(dir.length)] = n;
  }
  // Jede neue Stelle muss hier bewusst eingetragen und begründet werden (Hausmeister, Zähler, Benachrichtigungs-Empfänger, Code-Existenz).
  // tickets.js 14 = 5 bisherige + Grenze je Person über weitergegebene Tickets (heldOrBought) + Angebote schließen (closeOffers)
  //   + Weitergabe-Link: Angebot nachschlagen, Ticketart zum Link, Angebot als hinfällig markieren, Ticket sperren, Inhaberwechsel mit neuem Code
  //   + Phase 14: Veranstaltungszeile sperren (lockEvent; Sperre prüft sonst die Schreib-Richtlinie) + Einladungslink für Einlass/Administration.
  // Phase 14 (Migration 012, RLS für die übrigen Bereiche):
  //   api.js 4     = Hausmeister (ganze Transaktion), Kennungen beim Start, Beispieldaten beim Zurücksetzen (nur Entwicklung),
  //                  Einladungslinks eines vom Team gelöschten Gruppenkontos widerrufen (nach requireTeam)
  //   chat.js 4    = Empfänger Veranstaltungs-Chat (2, wie bisher) + Zustand der Empfänger beim Benachrichtigen + offizieller Verweis der Gemeinde
  //   communities.js 2 = Empfänger (staffOf) + Einladungslink (Suche über den Prüfwert)
  //   events.js 3  = Empfänger (Teilnehmende) + Einladungslink privater Veranstaltungen + Zeilensperre beim Statuswechsel (nach Rechteprüfung)
  //   municipalities.js 4 = Empfänger (Verwaltung, Folgende) zweimal + Einladungslink Mitarbeit
  //   organizations.js 5  = Empfänger + Zahl der Inhaber/innen + Folge einer beendeten Community-Verknüpfung + Einladungslink + Empfänger (managers)
  //   social.js 1  = offene Benachrichtigung der Empfängerin (keine Flut)
  // Phase 15 (Migration 016, RLS für Konten, Anmeldung, Bilder, Meldungen, Messwerte …):
  //   api.js 5     = + Betriebsmesswerte schreiben (flushOps; ops_metrics schreibt nur das System)
  //   auth.js 2    = Anmeldemodul als Ganzes (Codes, Registrierungs-Token, Sitzungen; eine Hülle um alle Methoden)
  //                  + Prüfung des Serverschlüssel-Fingerabdrucks beim Start
  //   delivery.js 2 = lokale Entwicklungsablage schreiben/lesen (nur Entwicklungsmodus)
  //   events.js 4  = + automatischer Abschluss vergangener Veranstaltungen (nicht im Namen der lesenden Person)
  //   organizations.js 6 = + Gruppenkonto zurückstufen, wenn die Inhaberin die Mitarbeit beendet (nach Rangprüfung)
  // Phase 19 (Migration 019, Löschprotokoll):
  //   deletions.js 3 = Kontolöschung als angewandt vermerken (nach der Rechteprüfung der Lösch-Endpunkte)
  //                    + eigene Inhaltslöschung als angewandt vermerken (nach der Verfasserprüfung im Modul)
  //                    + Abgleich mit dem externen Löschprotokoll (Start, stündlich, nach Wiederherstellung; ohne Personenbezug einer Anfrage)
  assert.deepEqual(found, { 'api.js': 5, 'auth.js': 2, 'db.js': 1, 'delivery.js': 2, 'modules/chat.js': 4, 'modules/communities.js': 2, 'modules/deletions.js': 3, 'modules/events.js': 4,
    'modules/municipalities.js': 4, 'modules/organizations.js': 6, 'modules/social.js': 1, 'modules/tickets.js': 14 });
  // Gezielte Freigaben (db.grant) nur nach bestandener Prüfung: Chat-Zugriffskontext, gültige Einladungslinks
  const grants2 = {};
  for (const f of files) { const n = (readFileSync(f, 'utf8').match(/db\.grant\(/g) || []).length; if (n) grants2[f.slice(dir.length)] = n; }
  assert.deepEqual(grants2, { 'modules/chat.js': 1, 'modules/communities.js': 2, 'modules/events.js': 2, 'modules/municipalities.js': 1, 'modules/organizations.js': 1, 'modules/tickets.js': 2 });
  const chatSrc = readFileSync(join(dir, 'modules/chat.js'), 'utf8');
  assert.match(chatSrc, /const ctx = await channelCtx\(ch, user\);\n[^\n]*\n\s+if \(ctx\) await db\.grant\('chat', ch\.id\);/, 'Chat-Freigabe nur nach bestandener Zugriffsprüfung');
  for (const f of ['municipalities.js', 'organizations.js']) {
    assert.match(readFileSync(join(dir, 'modules', f), 'utf8'), /if \(inviteState\(i\) === 'ok'\) await db\.grant\(/, `${f}: Freigabe nur bei gültigem Einladungslink`);
  }
  const src = readFileSync(join(dir, 'modules/tickets.js'), 'utf8');
  const grants = src.match(/db\.grantEvent\(/g).length;
  assert.equal(grants, 2, 'grantEvent nur in need() (nach Rollenprüfung) und voidForEvent (nach Absagerecht)');
  assert.match(src, /if \(!row \|\| !role \|\| !allowed\.includes\(role\)\) throw nf\(\);\n\s+await db\.grantEvent\(row\.id\)/, 'Freigabe steht direkt nach der Rollenprüfung');
});

test('Betrieb: Anmeldung direkt als App-Rolle ist abgesichert; Rollenwechsel aus einer Superuser-Anmeldung wird im Betrieb abgelehnt; unbekannte Rolle verbindet nicht', async (t) => {
  if (!(await testAppRole())) { t.skip('Keine Rollen anlegbar'); return; }
  const tdb = await createTestDatabase('rlsprod');
  const admin = new pg.Client({ connectionString: process.env.CIRUNO_TEST_DATABASE_URL }); await admin.connect();
  const LOGIN = 'ciruno_app_login_test'; const pw = randomUUID();
  try {
    await admin.query('SELECT pg_advisory_lock(4711002)');
    try {
      if (!(await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [LOGIN])).rowCount) await admin.query(`CREATE ROLE ${LOGIN} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`);
      await admin.query(`ALTER ROLE ${LOGIN} PASSWORD '${pw}'`);
    } finally { await admin.query('SELECT pg_advisory_unlock(4711002)'); }
    await admin.query(`GRANT CONNECT ON DATABASE ${tdb.name} TO ${LOGIN}`);
    const appUrl = new URL(tdb.url); appUrl.username = LOGIN; appUrl.password = pw; appUrl.hostname = '127.0.0.1'; appUrl.searchParams.delete('host');
    const base = { dbPoolMax: 2, dbStatementTimeoutMs: 15000, production: true, quietRls: true };
    // 1. Empfohlener Betrieb: Migration als Eigentümerin, Anwendung meldet sich direkt als App-Rolle an
    const db = await openDatabase({ ...base, databaseUrl: appUrl.toString(), migrationDatabaseUrl: tdb.url });
    try {
      assert.equal(db.rls.hardened, true, db.rls.reasons.join('; ')); assert.equal(db.rls.login, LOGIN);
      assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM tickets').get()).n, 0, 'ohne Kontext keine Ticketzeilen');
      await assert.rejects(() => db.tx(async () => { await db.exec('SET ROLE root'); }), /permission denied|must be member|darf/i, 'kein Wechsel zu einer privilegierten Rolle');
      await db.tx(async () => { await db.exec('RESET ROLE'); assert.equal((await db.prepare('SELECT current_user AS u').get()).u, LOGIN, 'RESET ROLE bleibt die App-Rolle'); });
      await assert.rejects(() => db.exec('DROP TABLE tickets'), /must be owner|Eigentümer/i);
      await assert.rejects(() => db.exec('ALTER TABLE tickets DISABLE ROW LEVEL SECURITY'), /must be owner|Eigentümer/i);
    } finally { await db.close(); }
    // 2. Superuser-Anmeldung mit Rollenwechsel: RLS wirkt, ist aber per RESET ROLE umgehbar → im Betrieb abgelehnt
    await assert.rejects(() => openDatabase({ ...base, databaseUrl: tdb.url, dbAppRole: TEST_APP_ROLE }), /SET ROLE/);
    const dev = await openDatabase({ ...base, production: false, databaseUrl: tdb.url, dbAppRole: TEST_APP_ROLE });
    try {
      assert.equal(dev.rls.enforced, true); assert.equal(dev.rls.hardened, false, 'nur für Entwicklung und Tests');
      await dev.tx(async () => {
        await dev.exec('RESET ROLE'); assert.equal((await dev.prepare('SELECT current_user AS u').get()).u, TEST_APP_ROLE, 'RESET ROLE führt zur Startrolle zurück');
        await dev.exec(`SET ROLE ${pg.escapeIdentifier(dev.rls.login)}`);
        assert.notEqual((await dev.prepare('SELECT current_user AS u').get()).u, TEST_APP_ROLE, 'Gegenprobe: SET ROLE auf die Superuser-Anmeldung hebt die Einschränkung auf');
      });
    } finally { await dev.close(); }
    // 3. Unbekannte oder ungültige Rolle: keine Verbindung, kein stilles Weiterarbeiten als Eigentümerin
    const ghost = createDatabase({ url: tdb.url, role: 'gibt_es_nicht', poolMax: 1 });
    try { await assert.rejects(() => ghost.check(), /gibt_es_nicht|does not exist/); } finally { await ghost.close(); }
    assert.throws(() => createDatabase({ url: tdb.url, role: 'x; DROP TABLE tickets' }), /kein gültiger Rollenname/);
  } finally {
    await admin.query(`REVOKE CONNECT ON DATABASE ${tdb.name} FROM ${LOGIN}`).catch(() => {});
    await admin.end(); await tdb.drop();
  }
});
