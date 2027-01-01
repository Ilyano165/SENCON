// Phase 15: austauschbare Versandschnittstelle, Zustellprotokoll, Pilot-/Betriebsschalter.
// Es wird NICHTS wirklich verschickt: Ein lokaler Ersatzdienst spielt den Anbieter (Scaleway- bzw. Brevo-Schnittstelle).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { start, client } from './helpers.js';
import { loadConfig } from '../server/config.js';
import { createDelivery, maskRecipient } from '../server/delivery.js';

/** Ersatz-Anbieter: Antwortverhalten je Empfängeradresse steuerbar */
async function fakeProvider() {
  const calls = [];
  const srv = createServer((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      const to = body.to?.[0]?.email || '';
      calls.push({ path: req.url, headers: req.headers, body });
      if (to.startsWith('kaputt')) { res.writeHead(500).end('{}'); return; }
      if (to.startsWith('abgelehnt')) { res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: `bad sender, key ${req.headers['x-auth-token']}` })); return; }
      if (to.startsWith('langsam')) return; // keine Antwort → Zeitüberschreitung
      if (to.startsWith('einmal-kaputt') && calls.filter((c) => c.body.to?.[0]?.email === to).length === 1) { res.writeHead(503).end('{}'); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(req.url.includes('/v3/') ? { messageId: '<m1@brevo>' } : { emails: [{ id: 'scw-1' }] }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { calls, url: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }) };
}
const mailEnv = (url, extra = {}) => ({ SENCON_DEV_DELIVERY: '0', CIRUNO_MAIL_PROVIDER: 'scaleway', CIRUNO_MAIL_API_KEY: 'scw-geheim-123', CIRUNO_MAIL_FROM: 'noreply@ciruno.example',
  CIRUNO_MAIL_PROJECT_ID: 'proj-1', CIRUNO_MAIL_API_BASE: url, CIRUNO_MAIL_TIMEOUT_MS: '300', CIRUNO_MAIL_RETRY_DELAY_MS: '10', ...extra });

test('Konfiguration: Anbieter, Pflichtangaben, Betriebsart und Pilot-Liste', () => {
  assert.equal(loadConfig({}).mail.provider, 'dev');
  assert.equal(loadConfig({ SENCON_DEV_DELIVERY: '0' }).mail.provider, 'none');
  assert.throws(() => loadConfig({ CIRUNO_MAIL_PROVIDER: 'postfix' }), /unbekannt/);
  assert.throws(() => loadConfig({ CIRUNO_MAIL_PROVIDER: 'scaleway' }), /CIRUNO_MAIL_API_KEY, CIRUNO_MAIL_FROM, CIRUNO_MAIL_PROJECT_ID/);
  assert.throws(() => loadConfig({ CIRUNO_MAIL_PROVIDER: 'brevo', CIRUNO_MAIL_API_KEY: 'k', CIRUNO_MAIL_FROM: 'kein-absender' }), /keine gültige Absenderadresse/);
  // Fehlermeldungen nennen nie den Schlüssel selbst
  try { loadConfig({ CIRUNO_MAIL_PROVIDER: 'scaleway', CIRUNO_MAIL_API_KEY: 'scw-geheim-123' }); } catch (e) { assert.doesNotMatch(e.message, /scw-geheim/); }
  const prod = { NODE_ENV: 'production', CIRUNO_DELETION_LOG: 'dir:/var/lib/ciruno/deletion-log', CIRUNO_DELETION_LOG_KEY: 'l'.repeat(40), CIRUNO_DELETION_LOG_WITNESS: 'dir:/var/lib/ciruno/deletion-log-witness', CIRUNO_DELETION_LOG_MIN_LOCK_DAYS: '35', SENCON_SECRET: 'x'.repeat(40), DATABASE_URL: 'postgresql://a@b/c', CIRUNO_PUBLIC_URL: 'https://pilot.ciruno-pruefung.de',
    // Phase 16: Kontaktangaben sind im Betrieb Pflicht (Platzhalterwerte nur für diesen Test)
    CIRUNO_CONTACT_PHONE: '+49 30 0000000', CIRUNO_CONTACT_PHONE_HOURS: 'Mo–Fr 9–17 Uhr', CIRUNO_CONTACT_EMAIL: 'team@ciruno-pruefung.de' };
  assert.throws(() => loadConfig({ ...prod, CIRUNO_MAIL_PROVIDER: 'dev' }), /nicht erlaubt/);
  assert.throws(() => loadConfig(prod), /CIRUNO_PILOT_ALLOWLIST/, 'Pilot im Betrieb nur mit Liste zugelassener Testpersonen');
  assert.throws(() => loadConfig({ ...prod, ...mailEnv('http://127.0.0.1:1'), CIRUNO_PILOT_ALLOWLIST: '@x.de' }), /nur für Tests/);
  // Öffentlicher Betrieb: eine Angabe allein genügt nicht
  assert.throws(() => loadConfig({ ...prod, CIRUNO_OPERATION: 'public' }), /CIRUNO_PUBLIC_LAUNCH_CONFIRMED/);
  assert.throws(() => loadConfig({ ...prod, CIRUNO_OPERATION: 'public', CIRUNO_PUBLIC_LAUNCH_CONFIRMED: '1' }), /CIRUNO_PUBLIC_LAUNCH_CONFIRMED/);
  assert.throws(() => loadConfig({ CIRUNO_OPERATION: 'oeffentlich' }), /unbekannt/);
  const pub = loadConfig({ ...prod, CIRUNO_OPERATION: 'public', CIRUNO_PUBLIC_LAUNCH_CONFIRMED: 'oeffentlicher-betrieb-freigegeben' });
  assert.equal(pub.operation, 'public');
  const pilot = loadConfig({ ...prod, CIRUNO_PILOT_ALLOWLIST: ' @Gemeinde.de , paula@example.org' });
  assert.deepEqual([pilot.operation, pilot.pilotAllow], ['pilot', ['@gemeinde.de', 'paula@example.org']]);
  assert.equal(loadConfig({}).operation, 'pilot', 'Voreinstellung ist immer Pilot');
  // Öffentliche Adresse: im Betrieb Pflicht und nur https
  const { CIRUNO_PUBLIC_URL: _u, ...noUrl } = prod;
  assert.throws(() => loadConfig({ ...noUrl, CIRUNO_PILOT_ALLOWLIST: '@x.de' }), /CIRUNO_PUBLIC_URL/);
  assert.throws(() => loadConfig({ ...prod, CIRUNO_PUBLIC_URL: 'http://ciruno.example', CIRUNO_PILOT_ALLOWLIST: '@x.de' }), /https/);
});

test('Adapter ohne Datenbank: Scaleway- und Brevo-Format, Wiederholung, Ablehnung, Zeitüberschreitung, keine Geheimnisse im Log', async () => {
  const fake = await fakeProvider();
  const logs = []; const log = { warn: (m) => logs.push(m) };
  try {
    const scw = createDelivery(null, { mail: loadConfig(mailEnv(fake.url)).mail }, { log });
    const ok = await scw.send({ channel: 'email', to: 'paula@example.org', subject: 'S', text: 'T', purpose: 'test' });
    assert.deepEqual(ok, { ok: true, provider: 'scaleway', messageId: 'scw-1' });
    const c = fake.calls.at(-1);
    assert.equal(c.path, '/transactional-email/v1alpha1/regions/fr-par/emails');
    assert.equal(c.headers['x-auth-token'], 'scw-geheim-123');
    assert.deepEqual(c.body, { from: { email: 'noreply@ciruno.example', name: 'CIRUNO' }, to: [{ email: 'paula@example.org' }], subject: 'S', text: 'T', project_id: 'proj-1' });

    const n0 = fake.calls.length;
    assert.deepEqual(await scw.send({ channel: 'email', to: 'kaputt@example.org', text: 'x' }), { ok: false, error: 'http_500' });
    assert.equal(fake.calls.length - n0, 2, 'Serverfehler: genau eine Wiederholung');
    const n1 = fake.calls.length;
    assert.deepEqual(await scw.send({ channel: 'email', to: 'abgelehnt@example.org', text: 'x' }), { ok: false, error: 'http_400' });
    assert.equal(fake.calls.length - n1, 1, 'dauerhafte Ablehnung wird nicht wiederholt');
    assert.equal((await scw.send({ channel: 'email', to: 'einmal-kaputt@example.org', text: 'x' })).ok, true, 'kurzer Ausfall: zweiter Versuch klappt');
    assert.deepEqual(await scw.send({ channel: 'email', to: 'langsam@example.org', text: 'x' }), { ok: false, error: 'timeout' });
    assert.deepEqual(await scw.send({ channel: 'sms', to: '+491761234567', text: 'x' }), { ok: false, error: 'channel_unavailable' });
    const down = createDelivery(null, { mail: loadConfig(mailEnv('http://127.0.0.1:9')).mail }, { log });
    assert.deepEqual(await down.send({ channel: 'email', to: 'paula@example.org', text: 'x' }), { ok: false, error: 'network' });

    const brevo = createDelivery(null, { mail: loadConfig({ CIRUNO_MAIL_PROVIDER: 'brevo', CIRUNO_MAIL_API_KEY: 'xkeysib-geheim', CIRUNO_MAIL_FROM: 'noreply@ciruno.example', CIRUNO_MAIL_API_BASE: fake.url }).mail }, { log });
    assert.deepEqual(await brevo.send({ channel: 'email', to: 'paula@example.org', subject: 'S', text: 'T' }), { ok: true, provider: 'brevo', messageId: '<m1@brevo>' });
    const b = fake.calls.at(-1);
    assert.equal(b.path, '/v3/smtp/email'); assert.equal(b.headers['api-key'], 'xkeysib-geheim');
    assert.deepEqual(b.body, { sender: { email: 'noreply@ciruno.example', name: 'CIRUNO' }, to: [{ email: 'paula@example.org' }], subject: 'S', textContent: 'T' });

    const all = logs.join('\n');
    assert.ok(logs.length >= 4, 'Fehlschläge werden gemeldet');
    assert.doesNotMatch(all, /geheim|xkeysib|kaputt@|abgelehnt@|langsam@/, 'weder Schlüssel noch vollständige Adresse im Log');
    assert.match(all, /k\*\*\*@example\.org/);
    assert.equal(maskRecipient('+4917612345678'), '+49…78');
  } finally { await fake.close(); }
});

test('Anmeldecode über einen Anbieter: Erfolg nur bei angenommener Nachricht, Protokoll ohne Inhalt und Adresse', async () => {
  const fake = await fakeProvider();
  const s = await start({ env: mailEnv(fake.url) });
  try {
    const c = client(s.base);
    const meta = await c.get('/api/meta');
    assert.deepEqual([meta.body.devDelivery, meta.body.channels, meta.body.operation], [false, { email: true, sms: false }, 'pilot']);
    const r = await c.post('/api/auth/request-code', { contact: 'neu@example.org' });
    assert.equal(r.status, 200); assert.equal(r.body.devDelivery, false);
    const sentMail = fake.calls.at(-1).body;
    assert.equal(sentMail.subject, 'Ihr CIRUNO-Code');
    const code = sentMail.text.match(/Ihr CIRUNO-Code: (\d{6})/)[1];
    // Der Code aus der „E-Mail“ funktioniert tatsächlich
    const v = await c.post('/api/auth/verify', { contact: 'neu@example.org', code });
    assert.equal(v.status, 200);
    // Entwicklungs-Postfach ist in diesem Modus gesperrt bzw. leer
    assert.equal((await c.get('/api/dev/outbox?to=neu@example.org')).status, 404);
    assert.equal((await s.db.prepare('SELECT count(*)::int AS n FROM dev_outbox').get()).n, 0);

    // Anbieter fällt aus → ehrliche Fehlermeldung statt „verschickt“
    const f = await c.post('/api/auth/request-code', { contact: 'kaputt@example.org' });
    assert.equal(f.status, 503); assert.equal(f.body.error, 'delivery_failed');
    assert.match(f.body.message, /nicht verschickt/);
    const rej = await c.post('/api/auth/request-code', { contact: 'abgelehnt@example.org' });
    assert.equal(rej.status, 503);
    // SMS: noch kein Anbieter → klare Meldung, KEIN Code wird erzeugt
    const codesBefore = (await s.db.prepare('SELECT count(*)::int AS n FROM auth_codes').get()).n;
    const sms = await c.post('/api/auth/request-code', { contact: '0176 1234567' });
    assert.equal(sms.status, 503); assert.equal(sms.body.error, 'channel_unavailable');
    assert.equal((await s.db.prepare('SELECT count(*)::int AS n FROM auth_codes').get()).n, codesBefore);

    // Zustellprotokoll: nachvollziehbar, aber ohne Code, ohne Text, ohne vollständige Adresse
    const rows = await s.db.prepare('SELECT * FROM mail_deliveries ORDER BY id').all();
    assert.deepEqual(rows.map((x) => [x.recipient_hint, x.status, x.attempts, x.error_code, x.purpose, x.provider]), [
      ['n***@example.org', 'sent', 1, null, 'login_code', 'scaleway'],
      ['k***@example.org', 'failed', 2, 'http_500', 'login_code', 'scaleway'],
      ['a***@example.org', 'rejected', 1, 'http_400', 'login_code', 'scaleway'],
    ]);
    const dump = JSON.stringify(rows);
    assert.doesNotMatch(dump, new RegExp(code)); assert.doesNotMatch(dump, /neu@|kaputt@|scw-geheim/);
    assert.equal(rows[0].provider_message_id, 'scw-1');
    // Gleiche Adresse → gleicher Prüfwert (Support kann zuordnen), verschiedene → verschieden
    await c.post('/api/auth/request-code', { contact: 'NEU@example.org' });
    const h = await s.db.prepare("SELECT recipient_hash FROM mail_deliveries WHERE recipient_hint = 'n***@example.org' ORDER BY id").all();
    assert.equal(h.length, 2); assert.equal(h[0].recipient_hash, h[1].recipient_hash);
    assert.notEqual(rows[1].recipient_hash, rows[0].recipient_hash);
  } finally { await s.stop(); await fake.close(); }
});

test('Zustellprotokoll: nur Team und Systemarbeit lesen, niemand schreibt direkt (RLS)', async () => {
  const s = await start();
  try {
    await client(s.base).post('/api/auth/request-code', { contact: 'gerd@example.org' }); // Entwicklungsmodus: Zeile mit provider 'dev'
    assert.equal((await s.db.prepare("SELECT provider FROM mail_deliveries").get()).provider, 'dev');
    const app = s.appDb;
    const as = (uid, fn) => app.tx(async () => { await app.setUser(uid); return fn(); });
    assert.equal((await as('u-gerd', () => app.prepare('SELECT count(*)::int AS n FROM mail_deliveries').get())).n, 0, 'Person sieht nichts – auch nicht eigene Zeilen');
    assert.equal((await as('u-team', () => app.prepare('SELECT count(*)::int AS n FROM mail_deliveries').get())).n, 1, 'Team sieht das Protokoll (Support)');
    await assert.rejects(as('u-team', () => app.prepare("INSERT INTO mail_deliveries (channel, purpose, provider, recipient_hint, recipient_hash, status) VALUES ('email','test','x','x','x','sent')").run()), /row-level security/);
    // Kein Ändern oder Löschen über die App-Rolle (keine Policy): 0 Zeilen
    assert.equal((await as('u-team', () => app.prepare("UPDATE mail_deliveries SET status = 'failed'").run())).changes, 0);
    assert.equal((await as('u-team', () => app.prepare('DELETE FROM mail_deliveries').run())).changes, 0);
  } finally { await s.stop(); }
});

test('Pilotbetrieb: neue Konten nur für zugelassene Testpersonen; bestehende Konten melden sich weiter an', async () => {
  const s = await start({ env: { CIRUNO_PILOT_ALLOWLIST: '@gemeinde-test.de,paula@example.org' } });
  try {
    const reg = async (contact) => {
      const c = client(s.base);
      await c.post('/api/auth/request-code', { contact });
      const code = (await c.get(`/api/dev/outbox?to=${encodeURIComponent(contact)}`)).body.message.body.match(/(\d{6})/)[1];
      const v = await c.post('/api/auth/verify', { contact, code });
      if (v.body.user || v.status !== 200) return { c, v, r: v };
      return { c, v, r: await c.post('/api/auth/register', { signupToken: v.body.signupToken, firstName: 'Test', plz: '54321', rulesAccepted: true, adultConfirmed: true }) };
    };
    const no = await reg('fremd@example.org');
    assert.equal(no.v.status, 403, 'schon nach der Code-Bestätigung'); assert.equal(no.v.body.error, 'pilot_closed');
    assert.equal(no.v.body.signupToken, undefined);
    assert.equal((await s.db.prepare("SELECT count(*)::int AS n FROM users WHERE contact = 'fremd@example.org'").get()).n, 0);
    assert.equal((await reg('kim@gemeinde-test.de')).r.status, 200, 'Domain auf der Liste');
    assert.equal((await reg('Paula@Example.org')).r.status, 200, 'Adresse auf der Liste, Groß-/Kleinschreibung egal');
    assert.equal((await reg('evil@gemeinde-test.de.example.org')).r.status, 403, 'keine Umgehung über ähnliche Domain');
    // Pilot: Seiten nicht in Suchmaschinen
    const page = await fetch(`${s.base}/`);
    assert.equal(page.headers.get('x-robots-tag'), 'noindex, nofollow');
    const old = await reg('gerd@example.org');
    assert.equal(old.v.status, 200); assert.ok(old.v.body.user, 'bestehendes Konto meldet sich ohne Registrierung an');
  } finally { await s.stop(); }
});

test('Einladungslinks: nur einmal, nur innerhalb der Gültigkeit – auch bei gleichzeitiger Annahme', async () => {
  const s = await start();
  try {
    const { login } = await import('./helpers.js');
    const person = async (n) => await login(s.base, `${n}-${Math.random().toString(36).slice(2, 7)}@example.org`, { firstName: n, plz: '54321', rulesAccepted: true });
    const petra = await login(s.base, 'kultur@example.org'); // Inhaberin Musterstadt
    const gerd = await login(s.base, 'gerd@example.org');
    const orgSlug = (await s.db.prepare("SELECT slug FROM providers WHERE id = 'p1'").get()).slug;
    const people = await Promise.all(['Ada', 'Ben', 'Cem', 'Dua', 'Eli', 'Fin'].map(person));
    const race = async (path) => {
      const st = (await Promise.all(people.map((p) => p.post(path)))).map((r) => r.status).sort();
      assert.ok(st.every((x) => [200, 404, 409, 410].includes(x)), `saubere Antworten statt Serverfehler: ${st}`);
      return st;
    };

    const t = (await petra.post('/api/municipalities/musterstadt/staff/invites', { role: 'editor' })).body.invite.token;
    const tr = await race(`/api/staff-invites/${t}/accept`);
    assert.deepEqual(tr.filter((x) => x === 200).length, 1, `Gemeinde: genau eine Annahme (${tr})`);
    assert.equal((await s.db.prepare("SELECT count(*)::int AS n FROM tenant_members WHERE role = 'editor' AND user_id IN (SELECT id FROM users WHERE first_name IN ('Ada','Ben','Cem','Dua','Eli','Fin'))").get()).n, 1);

    const o = (await gerd.post(`/api/organizations/${orgSlug}/staff/invites`, { role: 'editor' })).body.invite.token;
    const or = await race(`/api/org-invites/${o}/accept`);
    assert.equal(or.filter((x) => x === 200).length, 1, `Organisation: genau eine Annahme (${or})`);

    const c = (await gerd.post('/api/communities/wanderfreunde-musterstadt/invites', { maxUses: 1, days: 1 })).body.invite.token;
    const cr = await race(`/api/invites/${c}/accept`);
    assert.equal(cr.filter((x) => x === 200).length, 1, `Community: genau eine Annahme (${cr})`);

    // Ablauf: Einladungen gelten 14 Tage (Gemeinde/Organisation) bzw. die gewählte Dauer (Community)
    const t2 = (await petra.post('/api/municipalities/musterstadt/staff/invites', { role: 'editor' })).body.invite.token;
    const o2 = (await gerd.post(`/api/organizations/${orgSlug}/staff/invites`, { role: 'editor' })).body.invite.token;
    const c2 = (await gerd.post('/api/communities/wanderfreunde-musterstadt/invites', { maxUses: 5, days: 1 })).body.invite.token;
    const exp = await s.db.prepare("SELECT max(expires_at)::text AS t FROM (SELECT expires_at::timestamptz FROM tenant_staff_invites UNION ALL SELECT expires_at::timestamptz FROM org_staff_invites) x").get();
    const after = new Date(new Date(exp.t).getTime() + 60000).toISOString();
    const later = await start({ dir: s.tmp, now: after });
    try {
      const late = await login(later.base, 'spaet@example.org', { firstName: 'Spät', plz: '54321', rulesAccepted: true });
      const rt = await late.post(`/api/staff-invites/${t2}/accept`);
      assert.equal(rt.status, 404); assert.match(rt.body.message, /abgelaufen/);
      const ro = await late.post(`/api/org-invites/${o2}/accept`);
      assert.equal(ro.status, 404); assert.match(ro.body.message, /abgelaufen/);
      assert.equal((await late.post(`/api/invites/${c2}/accept`)).status, 410);
    } finally { await later.stop(); }
  } finally { await s.stop(); }
});
