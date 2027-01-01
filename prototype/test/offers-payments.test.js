// API-Tests Erweiterung Phase 6: Angebote von Organisationen, Einzelhandel als Art, Communities, die eine
// Organisation betreibt, Plattformgebühren (zentral, versioniert, serverseitig berechnet), Einnahmenübersicht
// ohne echte Zahlungen, getrennte Credits – jeweils mit Gegenproben für falsche Rollen und fremde Organisationen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, client, login } from './helpers.js';
import { calculateFee } from '../server/modules/payments.js';

const patch = (c, path, body) => c.raw('PATCH', path, body);
const BOOKS = 'buchhandlung-am-markt'; // Unternehmen, Inhaberin Ines
const HIKERS = 'wanderfreunde-musterstadt-e-v'; // Verein, Inhaber Gerd, Tom = Redaktion
const OFFER = (over = {}) => ({ type: 'rabatt', title: 'Winterrabatt auf Kalender', description: 'Alle Wandkalender für das neue Jahr sind bis Ende Januar günstiger.', conditions: 'Solange der Vorrat reicht.',
  priceNote: '15 % auf Kalender', place: 'Buchhandlung am Markt', validUntil: '2027-01-31', ...over });
const COMMUNITY = (over = {}) => ({ name: 'Lesekreis am Markt', tagline: 'Wir lesen gemeinsam', description: 'Einmal im Monat sprechen wir über ein Buch. Alle sind willkommen, auch ohne Vorwissen.',
  category: 'kultur', visibility: 'public', joinPolicy: 'open', place: 'Altstadt', ...over });

async function setup() {
  const s = await start();
  return { s, anon: client(s.base), ines: await login(s.base, 'ines@example.org'), gerd: await login(s.base, 'gerd@example.org'), tom: await login(s.base, 'tom@example.org'),
    sabine: await login(s.base, 'sabine@example.org'), monika: await login(s.base, 'monika@example.org'), team: await login(s.base, 'team@example.org') };
}

test('Gebührenberechnung: Cent-genau, Rundung, Mindest-/Höchstbetrag, Träger, 0 € ohne Gebühr', () => {
  const r = (o) => ({ percent_bp: 0, fixed_cents: 0, min_cents: 0, max_cents: null, payer: 'recipient', ...o });
  // Beispiel aus der Vision: 500 Tickets à 20 €, 5 % trägt der Veranstalter
  const q = calculateFee(2000, r({ percent_bp: 500 }));
  assert.deepEqual(q, { amountCents: 2000, platformFeeCents: 100, buyerTotalCents: 2000, recipientCents: 1900, payer: 'recipient' });
  assert.equal(q.platformFeeCents * 500, 50000); // 500 € für CIRUNO
  // Käufer/in zahlt Servicegebühr zusätzlich: 2,5 % + 0,30 €
  assert.deepEqual(calculateFee(2000, r({ percent_bp: 250, fixed_cents: 30, payer: 'buyer' })), { amountCents: 2000, platformFeeCents: 80, buyerTotalCents: 2080, recipientCents: 2000, payer: 'buyer' });
  // kaufmännische Rundung auf ganze Cent: 2,5 % von 1,01 € = 2,525 Cent → 3 Cent
  assert.equal(calculateFee(101, r({ percent_bp: 250 })).platformFeeCents, 3);
  assert.equal(calculateFee(99, r({ percent_bp: 250 })).platformFeeCents, 2);
  // Mindest- und Höchstbetrag
  assert.equal(calculateFee(500, r({ percent_bp: 100, min_cents: 50 })).platformFeeCents, 50);
  assert.equal(calculateFee(100000, r({ percent_bp: 1000, max_cents: 500 })).platformFeeCents, 500);
  // Trägt die Empfängerin, kann die Gebühr nie mehr als der Betrag sein
  assert.deepEqual(calculateFee(40, r({ fixed_cents: 99 })), { amountCents: 40, platformFeeCents: 40, buyerTotalCents: 40, recipientCents: 0, payer: 'recipient' });
  // Kostenlos bleibt kostenlos, ohne Regel keine Gebühr
  assert.equal(calculateFee(0, r({ fixed_cents: 50, min_cents: 50 })).platformFeeCents, 0);
  assert.equal(calculateFee(2000, null).platformFeeCents, 0);
  // Summen gehen immer auf
  for (const amount of [1, 7, 333, 1999, 2000, 123456]) {
    for (const rule of [r({ percent_bp: 333, fixed_cents: 7 }), r({ percent_bp: 333, fixed_cents: 7, payer: 'buyer' })]) {
      const x = calculateFee(amount, rule);
      assert.equal(x.buyerTotalCents, x.recipientCents + x.platformFeeCents);
      assert.ok(Number.isInteger(x.platformFeeCents) && x.recipientCents >= 0);
    }
  }
  assert.throws(() => calculateFee(12.5, r({})), RangeError);
  assert.throws(() => calculateFee(-1, r({})), RangeError);
});

test('Gebührenregeln: nur das Team, versioniert, öffentlich transparent, nicht manipulierbar', async () => {
  const { s, anon, ines, monika, team } = await setup();
  try {
    // Ausgangslage: keine Gebühr festgelegt, Zahlungen aus
    const pub = await anon.get('/api/fees');
    assert.equal(pub.body.paymentsEnabled, false);
    assert.ok(pub.body.rules.every((r) => !r.active));
    assert.equal((await anon.get('/api/fees/quote?type=ticket&amount=2000')).body.quote.platformFeeCents, 0);
    // Gegenproben: keine Teamrechte
    const rule = { txType: 'ticket', percentBp: 500, fixedCents: 0, payer: 'recipient', note: 'Pilotwert für Tests der Ticketgebühr' };
    assert.equal((await anon.post('/api/team/fees', rule)).status, 401);
    assert.equal((await monika.post('/api/team/fees', rule)).status, 403);
    assert.equal((await ines.post('/api/team/fees', rule)).status, 403);
    assert.equal((await ines.get('/api/team/fees')).status, 403);
    // Ungültige Werte
    const badRule = await team.post('/api/team/fees', { txType: 'ticket', percentBp: 99999, fixedCents: -5, payer: 'irgendwer', note: 'kurz' });
    assert.equal(badRule.status, 422);
    for (const f of ['percentBp', 'fixedCents', 'payer', 'note']) assert.ok(badRule.body.fields[f], f);
    assert.equal((await team.post('/api/team/fees', { ...rule, percentBp: 0 })).status, 422); // 0 € anlegen geht nicht
    assert.equal((await team.post('/api/team/fees', { ...rule, minCents: 500, maxCents: 100 })).status, 422);
    // Anlegen und ersetzen: alte Regel bleibt im Verlauf
    assert.equal((await team.post('/api/team/fees', rule)).status, 200);
    let q = (await anon.get('/api/fees/quote?type=ticket&amount=2000')).body;
    assert.deepEqual([q.quote.platformFeeCents, q.quote.recipientCents, q.rule.description], [100, 1900, '5 %']);
    assert.equal((await team.post('/api/team/fees', { ...rule, percentBp: 250, fixedCents: 30, payer: 'buyer', note: 'Käufer tragen eine Servicegebühr (Test)' })).status, 200);
    q = (await anon.get('/api/fees/quote?type=ticket&amount=2000')).body.quote;
    assert.deepEqual([q.platformFeeCents, q.buyerTotalCents, q.recipientCents], [80, 2080, 2000]);
    const hist = (await team.get('/api/team/fees')).body.history.filter((h) => h.txType === 'ticket');
    assert.equal(hist.length, 2);
    assert.ok(hist.some((h) => h.validUntil && h.endedBy && h.endNote.startsWith('Ersetzt')));
    // Datenbank verhindert stilles Ändern oder Löschen
    await assert.rejects(async () => await s.db.prepare("UPDATE fee_rules SET percent_bp = 1 WHERE tx_type = 'ticket' AND valid_until IS NULL").run(), /nur beendet/);
    await assert.rejects(async () => await s.db.prepare('DELETE FROM fee_rules').run(), /nicht gelöscht/);
    // Der Browser kann keinen Betrag oder keine Gebühr vorgeben – nur Art und Betrag gehen hinein
    assert.equal((await anon.get('/api/fees/quote?type=ticket&amount=20.5')).status, 422);
    assert.equal((await anon.get('/api/fees/quote?type=ticket&amount=-100')).status, 422);
    assert.equal((await anon.get('/api/fees/quote?type=gold&amount=100')).status, 422);
    // Beenden
    assert.equal((await team.post('/api/team/fees/ticket/end', { reason: 'kurz' })).status, 422);
    assert.equal((await team.post('/api/team/fees/ticket/end', { reason: 'Test beendet, Gebühr bleibt offen' })).status, 200);
    assert.equal((await team.post('/api/team/fees/ticket/end', { reason: 'Test beendet, Gebühr bleibt offen' })).status, 409);
    assert.equal((await anon.get('/api/fees/quote?type=ticket&amount=2000')).body.quote.platformFeeCents, 0);
  } finally { await s.stop(); }
});

test('Einnahmenübersicht: nur Verwaltung der eigenen Organisation, ehrlich ohne Zahlungen', async () => {
  const { s, anon, ines, gerd, tom, sabine } = await setup();
  try {
    const f = await ines.get(`/api/organizations/${BOOKS}/finance`);
    assert.equal(f.status, 200);
    assert.equal(f.body.paymentsEnabled, false);
    assert.equal(f.body.account, null);
    assert.deepEqual(f.body.totals, { grossCents: 0, feesCents: 0, netCents: 0, refundedCents: 0, count: 0 });
    assert.equal((await anon.get(`/api/organizations/${BOOKS}/finance`)).status, 401);
    assert.equal((await sabine.get(`/api/organizations/${BOOKS}/finance`)).status, 404); // fremde Organisation
    assert.equal((await gerd.get(`/api/organizations/${BOOKS}/finance`)).status, 404);
    assert.equal((await tom.get(`/api/organizations/${HIKERS}/finance`)).status, 404);   // Redaktion: kein Zugriff
    assert.equal((await gerd.get(`/api/organizations/${HIKERS}/finance`)).status, 200);
    // Vorbereitete Zahlungstabellen: Summen müssen aufgehen, Beträge sind Ganzzahlen
    await s.db.prepare("INSERT INTO payment_accounts (id, owner_type, owner_id, psp, psp_account_id, status, created_at, updated_at) VALUES ('pa1','provider','p12','stripe','acct_test','active','2026-12-07T10:00:00.000Z','2026-12-07T10:00:00.000Z')").run();
    await assert.rejects(async () => await s.db.prepare(`INSERT INTO payment_transactions (id, idempotency_key, tx_type, ref_type, ref_id, recipient_account_id, amount_cents, buyer_total_cents, platform_fee_cents, recipient_cents, status, created_at, updated_at)
      VALUES ('t1','k1','ticket','activity','e1','pa1',2000,2000,100,1950,'created','2026-12-07T10:00:00.000Z','2026-12-07T10:00:00.000Z')`).run(), /check constraint/); // 1950 + 100 ≠ 2000
    const ins = s.db.prepare(`INSERT INTO payment_transactions (id, idempotency_key, tx_type, ref_type, ref_id, recipient_account_id, amount_cents, buyer_total_cents, platform_fee_cents, recipient_cents, status, created_at, updated_at)
      VALUES (?, ?, 'ticket','activity','e1','pa1',2000,2000,100,1900,'succeeded','2026-12-07T10:00:00.000Z','2026-12-07T10:00:00.000Z')`);
    await ins.run('t1', 'k1');
    await assert.rejects(async () => await ins.run('t2', 'k1'), /unique constraint/); // gleicher Idempotenzschlüssel: keine Doppelbuchung
    const after = (await ines.get(`/api/organizations/${BOOKS}/finance`)).body;
    assert.deepEqual([after.totals.grossCents, after.totals.feesCents, after.totals.netCents], [2000, 100, 1900]);
    // Credits sind getrennt: eigene Tabelle, unveränderlich, je Handlung einmal
    const u = (await s.db.prepare("SELECT id FROM users WHERE contact = 'monika@example.org'").get()).id;
    const cr = s.db.prepare("INSERT INTO credit_ledger (user_id, delta, reason, ref_type, ref_id, granted_by, created_at) VALUES (?, 5, 'post_helpful', 'post', 'x1', 'system', '2026-12-07T10:00:00.000Z')");
    await cr.run(u);
    await assert.rejects(async () => await cr.run(u), /unique constraint/);
    await assert.rejects(async () => await s.db.prepare('UPDATE credit_ledger SET delta = 500').run(), /unveränderlich/);
    const fk = (await s.db.prepare("SELECT confrelid::regclass::text AS table FROM pg_constraint WHERE conrelid = 'credit_ledger'::regclass AND contype = 'f'").all()).map((r) => r.table);
    assert.deepEqual(fk, ['users']);
  } finally { await s.stop(); }
});

test('Angebote: Rollen, Entwurf → veröffentlicht → beendet, öffentliche Sicht, Gegenproben', async () => {
  const { s, anon, ines, gerd, tom, sabine, monika } = await setup();
  try {
    // Öffentlich: Beispielangebote sichtbar, Entwurf nicht
    let pub = (await anon.get(`/api/organizations/${BOOKS}`)).body.offers.map((o) => o.id);
    assert.ok(pub.includes('of-seed-1') && pub.includes('of-seed-2') && !pub.includes('of-seed-3'));
    const one = (await anon.get(`/api/organizations/${BOOKS}`)).body.offers[0];
    for (const k of ['createdBy', 'status_reason', 'created_by', 'statusReason']) assert.equal(one[k], undefined, k);
    // Validierung
    const inv = await ines.post(`/api/organizations/${BOOKS}/offers`, { type: 'rabatt', title: 'x', description: 'kurz', validFrom: '2027-02-01', validUntil: '2027-01-01' });
    assert.equal(inv.status, 422);
    for (const f of ['title', 'description', 'validUntil']) assert.ok(inv.body.fields[f], f);
    assert.ok((await ines.post(`/api/organizations/${BOOKS}/offers`, OFFER({ description: 'Mehr dazu unter www.kalender-beispiel.de oder im Laden.' }))).body.fields.description);
    assert.ok((await ines.post(`/api/organizations/${BOOKS}/offers`, OFFER({ type: 'job', jobKind: '' }))).body.fields.jobKind);
    assert.ok((await ines.post(`/api/organizations/${BOOKS}/offers`, OFFER({ validUntil: '' }))).body.fields.validUntil); // Rabatt ohne Ende
    // Anlegen als Inhaberin
    const created = await ines.post(`/api/organizations/${BOOKS}/offers`, OFFER());
    assert.equal(created.status, 200);
    const id = created.body.offer.id;
    assert.equal(created.body.offer.status, 'draft');
    assert.ok(!(await anon.get('/api/offers')).body.offers.some((o) => o.id === id));
    // Gegenproben: fremde Organisation, Einwohnerin, ohne Anmeldung, manipulierte ID über fremden Pfad
    assert.equal((await sabine.post(`/api/organizations/${BOOKS}/offers`, OFFER())).status, 404);
    assert.equal((await monika.get(`/api/organizations/${BOOKS}/offers`)).status, 404);
    assert.equal((await anon.post(`/api/organizations/${BOOKS}/offers`, OFFER())).status, 401);
    assert.equal((await gerd.post(`/api/organizations/${HIKERS}/offers/${id}/publish`)).status, 404); // Angebot gehört nicht zu den Wanderfreunden
    assert.equal((await patch(gerd, `/api/organizations/${HIKERS}/offers/${id}`, { title: 'Übernommen von fremder Organisation' })).status, 404);
    // Veröffentlichen, öffentlich auffindbar, Filter nach Art und Ort
    assert.equal((await ines.post(`/api/organizations/${BOOKS}/offers/${id}/publish`)).status, 200);
    pub = (await anon.get('/api/offers?typ=rabatt&ort=musterstadt')).body.offers.map((o) => o.id);
    assert.ok(pub.includes(id));
    assert.ok(!(await anon.get('/api/offers?typ=job')).body.offers.some((o) => o.id === id));
    assert.ok(!(await anon.get('/api/offers?ort=beispielhausen')).body.offers.some((o) => o.id === id));
    assert.ok((await anon.get('/api/offers?q=kalender')).body.offers.some((o) => o.id === id));
    // Ändern, dann beenden
    assert.equal((await patch(ines, `/api/organizations/${BOOKS}/offers/${id}`, { title: 'Winterrabatt auf Wandkalender' })).status, 200);
    assert.equal((await ines.post(`/api/organizations/${BOOKS}/offers/${id}/publish`)).status, 409);
    assert.equal((await ines.post(`/api/organizations/${BOOKS}/offers/${id}/archive`)).status, 200);
    assert.ok(!(await anon.get('/api/offers')).body.offers.some((o) => o.id === id));
    // Verlauf
    const log = (await ines.get(`/api/organizations/${BOOKS}/log`)).body.log;
    assert.ok(JSON.stringify(log).includes('Winterrabatt'));

    // Redaktion (Tom bei den Wanderfreunden): Entwurf ja, veröffentlichen nein, veröffentlichte nicht ändern
    const draft = await tom.post(`/api/organizations/${HIKERS}/offers`, OFFER({ type: 'dienstleistung', title: 'Geführte Stadtwaldrunde für Gruppen', validUntil: '', place: 'Stadtwald' }));
    assert.equal(draft.status, 200);
    assert.equal((await tom.post(`/api/organizations/${HIKERS}/offers/${draft.body.offer.id}/publish`)).status, 403);
    assert.ok((await gerd.get('/api/me/notifications')).body.notifications.some((n) => n.title.includes('wartet auf Freigabe')));
    assert.equal((await gerd.post(`/api/organizations/${HIKERS}/offers/${draft.body.offer.id}/publish`)).status, 200);
    assert.equal((await patch(tom, `/api/organizations/${HIKERS}/offers/${draft.body.offer.id}`, { title: 'Von der Redaktion geändert' })).status, 403);
    // Mitarbeit ohne Aufgabe „Angebote“: kein Zugriff; mit Aufgabe: Entwurf
    const staff = (await s.db.prepare("SELECT id FROM users WHERE contact = 'monika@example.org'").get()).id;
    await s.db.prepare("INSERT INTO org_members (provider_id, user_id, role, permissions, created_at) VALUES ('p12', ?, 'member', '[]', '2026-12-07T10:00:00.000Z')").run(staff);
    assert.equal((await monika.get(`/api/organizations/${BOOKS}/offers`)).status, 403);
    await s.db.prepare(`UPDATE org_members SET permissions = '["offers"]' WHERE provider_id = 'p12' AND user_id = ?`).run(staff);
    assert.equal((await monika.post(`/api/organizations/${BOOKS}/offers`, OFFER())).status, 200);
  } finally { await s.stop(); }
});

test('Angebote: nur öffentliche Organisationen, abgelaufene verschwinden, Moderation entfernt endgültig', async () => {
  const { s, anon, ines, monika, team } = await setup();
  try {
    // Unveröffentlichte Organisation kann nicht veröffentlichen
    const id = (await ines.post(`/api/organizations/${BOOKS}/offers`, OFFER())).body.offer.id;
    await s.db.prepare("UPDATE providers SET publication = 'draft' WHERE id = 'p12'").run();
    assert.equal((await ines.post(`/api/organizations/${BOOKS}/offers/${id}/publish`)).status, 409);
    assert.ok(!(await anon.get('/api/offers')).body.offers.some((o) => o.id === 'of-seed-1')); // auch bestehende verschwinden
    await s.db.prepare("UPDATE providers SET publication = 'published' WHERE id = 'p12'").run();
    // Abgelaufen: nicht mehr öffentlich
    await s.db.prepare("UPDATE org_offers SET valid_until = '2026-12-01' WHERE id = 'of-seed-1'").run();
    assert.ok(!(await anon.get('/api/offers')).body.offers.some((o) => o.id === 'of-seed-1'));
    await s.db.prepare("UPDATE org_offers SET valid_until = '2027-01-31' WHERE id = 'of-seed-1'").run();
    // Melden: nur sichtbare Angebote
    assert.equal((await monika.post('/api/reports', { targetType: 'offer', targetId: 'of-seed-3', reason: 'spam' })).status, 404); // Entwurf
    assert.equal((await monika.post('/api/reports', { targetType: 'offer', targetId: 'of-gibtsnicht', reason: 'spam' })).status, 404);
    const rep = await monika.post('/api/reports', { targetType: 'offer', targetId: 'of-seed-1', reason: 'fraud', details: 'Der Rabatt gilt im Laden gar nicht.' });
    assert.equal(rep.status, 200);
    const detail = (await team.get(`/api/team/reports/${rep.body.report.id}`)).body;
    assert.equal((detail.report || detail).target.label, 'Vorlesewochen: Kinderbücher günstiger');
    assert.equal((await team.post(`/api/team/reports/${rep.body.report.id}/measure`, { measure: 'suspend_event', reason: 'Falsche Maßnahme für ein Angebot' })).status, 422);
    assert.equal((await team.post(`/api/team/reports/${rep.body.report.id}/measure`, { measure: 'remove_offer', reason: 'Angebot irreführend, nach Rückfrage entfernt' })).status, 200);
    assert.ok(!(await anon.get('/api/offers')).body.offers.some((o) => o.id === 'of-seed-1'));
    const mine = (await ines.get(`/api/organizations/${BOOKS}/offers`)).body.offers.find((o) => o.id === 'of-seed-1');
    assert.equal(mine.status, 'removed');
    assert.ok(mine.statusReason.includes('irreführend'));
    assert.equal((await ines.post(`/api/organizations/${BOOKS}/offers/of-seed-1/publish`)).status, 409);
    assert.equal((await patch(ines, `/api/organizations/${BOOKS}/offers/of-seed-1`, { title: 'Wieder da, ganz sicher' })).status, 409);
    assert.ok((await ines.get('/api/me/notifications')).body.notifications.some((n) => n.title.includes('Angebot entfernt')));
  } finally { await s.stop(); }
});

test('Communities einer Organisation: Freigabe je Art, nur Verwaltung, keine automatischen Rechte', async () => {
  const { s, anon, ines, gerd, tom, sabine, team } = await setup();
  try {
    // Einzelhandel ist eine wählbare Art und taucht in der Suche auf
    assert.ok((await anon.get('/api/organizations')).body.kinds.Einzelhandel);
    // Verein: Gerd (Inhaber) darf; Tom (Redaktion) nicht; fremde Organisation nicht
    assert.equal((await tom.post('/api/communities', COMMUNITY({ operator: HIKERS }))).status, 403);
    assert.equal((await sabine.post('/api/communities', COMMUNITY({ operator: HIKERS }))).status, 404);
    const made = await gerd.post('/api/communities', COMMUNITY({ name: 'Wanderfreunde Fotogruppe', operator: HIKERS }));
    assert.equal(made.status, 200);
    assert.deepEqual(made.body.community.operator, { slug: HIKERS, name: 'Wanderfreunde Musterstadt e. V.' });
    assert.equal(made.body.community.me.role, 'owner'); // Gerd selbst, als Person
    // Öffentliches Profil zeigt die betriebene Community
    assert.ok((await anon.get(`/api/organizations/${HIKERS}`)).body.communities.some((c) => c.name === 'Wanderfreunde Fotogruppe' && c.operated));
    // Die übrige Verwaltung bekommt dadurch keine Rechte in der Community
    const slug = made.body.community.slug;
    const asTom = (await tom.get(`/api/communities/${slug}`)).body.community;
    assert.equal(asTom.me.role, null);
    assert.equal(asTom.me.can.manage, false);
    assert.ok((await tom.get('/api/me/notifications')).status === 200);
    // Unternehmen: erst nach Freigabe durch das Team
    const denied = await ines.post('/api/communities', COMMUNITY({ operator: BOOKS }));
    assert.equal(denied.status, 403);
    assert.ok(denied.body.message.includes('Freigabe'));
    assert.equal((await ines.post('/api/team/organizations/p12/allow_communities', { reason: 'Lokales Geschäft, Lesekreis passt zur Gemeinde' })).status, 403);
    assert.equal((await team.post('/api/team/organizations/p12/allow_communities', { reason: 'kurz' })).status, 422);
    assert.equal((await team.post('/api/team/organizations/p12/allow_communities', { reason: 'Lokales Geschäft, Lesekreis passt zur Gemeinde' })).status, 200);
    const ok = await ines.post('/api/communities', COMMUNITY({ operator: BOOKS }));
    assert.equal(ok.status, 200);
    const orgCom = (await ines.get(`/api/organizations/${BOOKS}/communities`)).body;
    assert.ok(orgCom.operated.some((c) => c.name === 'Lesekreis am Markt' && c.myRole === 'owner'));
    assert.equal(orgCom.operation.allowed, true);
    // Wieder entziehen: bestehende bleibt, neue nicht
    assert.equal((await team.post('/api/team/organizations/p12/disallow_communities', { reason: 'Test: Freigabe zurückgenommen' })).status, 200);
    assert.equal((await ines.post('/api/communities', COMMUNITY({ name: 'Noch ein Kreis', operator: BOOKS }))).status, 403);
    assert.equal((await anon.get(`/api/communities/${ok.body.community.slug}`)).status, 200);
    // Phase 23 (geschlossener Pilot): ohne freigegebene Organisation gründet eine Person keine Community (früher erlaubt)
    const personal = await ines.post('/api/communities', COMMUNITY({ name: 'Privater Lesekreis' }));
    assert.equal(personal.status, 403); assert.match(personal.body.message, /geschlossenen Pilot/);
    // Verlauf der Organisation
    const log = JSON.stringify((await gerd.get(`/api/organizations/${HIKERS}/log`)).body);
    assert.ok(log.includes('Wanderfreunde Fotogruppe'));
  } finally { await s.stop(); }
});
