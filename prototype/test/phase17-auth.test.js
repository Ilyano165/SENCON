// Phase 17: Sicherheit der Pilotregistrierung unter Parallelität und Missbrauch.
// - Gleichzeitige Rateversuche bekommen zusammen höchstens CODE_MAX_ATTEMPTS Prüfungen (kein Umgehen der Sperre durch Parallelität)
// - Registrierungs-Token wirken genau einmal, auch bei gleichzeitigen Anfragen
// - Code-Anforderungen sind je Adresse auch bei Parallelität begrenzt (datenbankgestützt)
// - Adressen werden überall gleich normalisiert (Groß-/Kleinschreibung, Leerzeichen)
// - Codes und Token stehen weder in der Datenbank im Klartext noch in Antworten, Logs oder Fehlermeldungen
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, client, login } from './helpers.js';
import { CODE_MAX_ATTEMPTS, CODES_PER_HOUR } from '../server/auth.js';

const outboxCode = async (c, contact) => (await c.get(`/api/dev/outbox?to=${encodeURIComponent(contact)}`)).body.message.body.match(/(\d{6})/)[1];
const wrongOf = (code) => String((Number(code) + 1) % 1000000).padStart(6, '0');

test('Parallele Rateversuche: insgesamt höchstens fünf Prüfungen, danach gesperrt – auch für den richtigen Code', async (t) => {
  const s = await start(); t.after(() => s.stop());
  const contact = 'rate-parallel@example.org';
  const c = client(s.base);
  assert.equal((await c.post('/api/auth/request-code', { contact })).status, 200);
  const code = await outboxCode(c, contact);
  const wrong = wrongOf(code);
  const rs = await Promise.all(Array.from({ length: 40 }, () => client(s.base).post('/api/auth/verify', { contact, code: wrong })));
  const wrongAnswers = rs.filter((r) => r.status === 422 && r.body.error === 'wrong_code').length;
  const locked = rs.filter((r) => r.status === 429).length;
  assert.equal(wrongAnswers + locked, 40, `nur „falsch“ oder „gesperrt“: ${JSON.stringify([...new Set(rs.map((r) => r.status))])}`);
  assert.ok(wrongAnswers <= CODE_MAX_ATTEMPTS - 1, `höchstens ${CODE_MAX_ATTEMPTS - 1} Antworten „falsch“, dann gesperrt – war ${wrongAnswers}`);
  const row = await s.db.prepare('SELECT attempts FROM auth_codes WHERE contact = ? ORDER BY id DESC LIMIT 1').get(contact);
  assert.ok(row.attempts <= CODE_MAX_ATTEMPTS, `Zähler ${row.attempts} ≤ ${CODE_MAX_ATTEMPTS}`);
  // Der richtige Code hilft nach der Sperre nicht mehr
  const ok = await client(s.base).post('/api/auth/verify', { contact, code });
  assert.equal(ok.status, 429);
});

test('Paralleles Raten mit dem richtigen Code unter vielen falschen: höchstens fünf Prüfungen insgesamt', async (t) => {
  const s = await start(); t.after(() => s.stop());
  const contact = 'rate-mixed@example.org';
  const c = client(s.base);
  await c.post('/api/auth/request-code', { contact });
  const code = await outboxCode(c, contact);
  // 30 falsche + der richtige gleichzeitig: Entweder kommt der richtige vor der Sperre durch (dann höchstens 4 falsche geprüft), oder er wird abgewiesen
  const tries = [...Array.from({ length: 30 }, (_, i) => String((Number(code) + 1 + i) % 1000000).padStart(6, '0')), code];
  const rs = await Promise.all(tries.map((k) => client(s.base).post('/api/auth/verify', { contact, code: k })));
  const checked = rs.filter((r) => r.status === 200 || (r.status === 422 && r.body.error === 'wrong_code')).length;
  assert.ok(checked <= CODE_MAX_ATTEMPTS, `höchstens ${CODE_MAX_ATTEMPTS} tatsächliche Prüfungen, waren ${checked}`);
  assert.ok(rs.filter((r) => r.status === 200).length <= 1);
});

test('Registrierungs-Token: zehn gleichzeitige Einlösungen ergeben genau ein Konto, die übrigen 401/409', async (t) => {
  const s = await start(); t.after(() => s.stop());
  const contact = 'token-race@example.org';
  const c = client(s.base);
  await c.post('/api/auth/request-code', { contact });
  const v = await c.post('/api/auth/verify', { contact, code: await outboxCode(c, contact) });
  assert.equal(v.body.status, 'needs_profile');
  const rs = await Promise.all(Array.from({ length: 10 }, () => client(s.base).post('/api/auth/register', { signupToken: v.body.signupToken, firstName: 'Rena', plz: '54321', rulesAccepted: true })));
  assert.equal(rs.filter((r) => r.status === 200).length, 1, JSON.stringify(rs.map((r) => r.status)));
  assert.ok(rs.every((r) => [200, 401, 409].includes(r.status)), JSON.stringify(rs.map((r) => r.status)));
  assert.equal((await s.db.prepare('SELECT count(*)::int AS n FROM users WHERE contact = ?').get(contact)).n, 1);
  // Token ist danach wertlos
  assert.equal((await client(s.base).post('/api/auth/register', { signupToken: v.body.signupToken, firstName: 'Rena', plz: '54321', rulesAccepted: true })).status, 401);
});

test('Code-Anforderung je Adresse: auch 20 gleichzeitige Anfragen erzeugen höchstens fünf Codes pro Stunde', async (t) => {
  const s = await start(); t.after(() => s.stop());
  const contact = 'many-codes@example.org';
  const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => client(s.base).post('/api/auth/request-code', { contact: i % 2 ? contact.toUpperCase() : ` ${contact} ` })));
  assert.equal(rs.filter((r) => r.status === 200).length, CODES_PER_HOUR, JSON.stringify(rs.map((r) => r.status)));
  assert.ok(rs.filter((r) => r.status !== 200).every((r) => r.status === 429));
  const n = (await s.db.prepare('SELECT count(*)::int AS n FROM auth_codes WHERE contact = ?').get(contact)).n;
  assert.equal(n, CODES_PER_HOUR, 'Schreibweisen zählen als dieselbe Adresse');
});

test('Normalisierung: Groß-/Kleinschreibung und Leerzeichen führen zum selben Konto und zur selben Einladung', async (t) => {
  const s = await start({ env: { CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' } }); t.after(() => s.stop());
  const team = await login(s.base, 'team@example.org');
  const inv = await team.post('/api/team/pilot/invites', { email: '  Mixed.Case@Example.ORG ', days: 7 });
  assert.equal(inv.status, 200); assert.equal(inv.body.invite.email, 'mixed.case@example.org');
  const c = client(s.base);
  await c.post('/api/auth/request-code', { contact: 'MIXED.CASE@example.org' });
  const code = await outboxCode(c, 'mixed.case@example.org');
  const v = await c.post('/api/auth/verify', { contact: ' Mixed.Case@EXAMPLE.org', code });
  assert.equal(v.body.status, 'needs_profile');
  const r = await c.post('/api/auth/register', { signupToken: v.body.signupToken, firstName: 'Mia', plz: '54321', rulesAccepted: true });
  assert.equal(r.status, 200);
  assert.equal((await s.db.prepare('SELECT contact FROM users WHERE contact ILIKE ?').get('mixed.case@example.org')).contact, 'mixed.case@example.org');
  // Wieder anmelden mit anderer Schreibweise: dasselbe Konto, kein zweites
  const c2 = client(s.base);
  await c2.post('/api/auth/request-code', { contact: 'Mixed.Case@Example.org' });
  const v2 = await c2.post('/api/auth/verify', { contact: 'mixed.case@example.org', code: await outboxCode(c2, 'mixed.case@example.org') });
  assert.equal(v2.body.status, 'signed_in');
  assert.equal((await s.db.prepare('SELECT count(*)::int AS n FROM users WHERE lower(contact) = ?').get('mixed.case@example.org')).n, 1);
});

test('Keine Geheimnisse: Codes nur als HMAC, Token nur als Hash gespeichert; Antworten und Logs ohne Code', async (t) => {
  const s = await start(); t.after(() => s.stop());
  const logs = [];
  const orig = { log: console.log, error: console.error, warn: console.warn };
  for (const k of Object.keys(orig)) console[k] = (...a) => { logs.push(a.join(' ')); orig[k](...a); };
  t.after(() => Object.assign(console, orig));
  const contact = 'secrets@example.org';
  const c = client(s.base);
  const rq = await c.post('/api/auth/request-code', { contact });
  const code = await outboxCode(c, contact);
  assert.ok(!JSON.stringify(rq.body).includes(code), 'Code nicht in der Antwort');
  const row = await s.db.prepare('SELECT code_hash FROM auth_codes WHERE contact = ? ORDER BY id DESC LIMIT 1').get(contact);
  assert.match(row.code_hash, /^[0-9a-f]{64}$/); assert.ok(!row.code_hash.includes(code));
  const bad = await c.post('/api/auth/verify', { contact, code: wrongOf(code) });
  assert.ok(!JSON.stringify(bad.body).includes(code), 'Code nicht in der Fehlermeldung');
  const v = await c.post('/api/auth/verify', { contact, code });
  const tok = v.body.signupToken;
  const tokRows = await s.db.prepare('SELECT token_hash FROM signup_tokens').all();
  assert.ok(tokRows.length >= 1 && tokRows.every((r) => r.token_hash !== tok && /^[0-9a-f]{64}$/.test(r.token_hash)), 'Token nur als Hash');
  // Unerwartete Eingaben: keine internen Details
  const weird = await c.post('/api/auth/register', { signupToken: { $ne: null }, firstName: 'X'.repeat(10), plz: '12345', rulesAccepted: true });
  assert.equal(weird.status, 401); assert.doesNotMatch(JSON.stringify(weird.body), /stack|SELECT|postgres|at \//i);
  const huge = await c.post('/api/auth/verify', { contact: 'a'.repeat(5000) + '@example.org', code: '123456' });
  assert.ok([400, 422].includes(huge.status)); assert.doesNotMatch(JSON.stringify(huge.body), /stack|SELECT|postgres/i);
  for (const l of logs) { assert.ok(!l.includes(code), `Code im Log: ${l}`); assert.ok(!tok || !l.includes(tok), 'Token im Log'); }
  // Mail-Protokoll ohne Inhalt und ohne volle Adresse
  const md = await s.db.prepare('SELECT * FROM mail_deliveries').all();
  for (const m of md) assert.ok(!JSON.stringify(m).includes(code) && !JSON.stringify(m).includes(contact));
});

test('Begrenzung je IP für Code-Prüfungen über viele Adressen (datenbankgestützt)', async (t) => {
  const s = await start(); t.after(() => s.stop());
  // Ein Angreifer probiert für viele Adressen je einen Code – ohne eigene Codes. Nach der IP-Grenze: 429.
  const rs = [];
  for (let i = 0; i < 130; i++) rs.push((await client(s.base).post('/api/auth/verify', { contact: `opfer${i}@example.org`, code: '000000' })).status);
  assert.ok(rs.includes(429), 'IP-Grenze greift');
  assert.ok(rs.indexOf(429) >= 100, `nicht zu früh (erste 429 bei ${rs.indexOf(429)})`);
  const hits = (await s.db.prepare("SELECT count(*)::int AS n FROM rate_limit_hits WHERE bucket = 'auth.verify_ip'").get()).n;
  assert.ok(hits >= 100, 'in der Datenbank gezählt');
});

test('Hinter einem Proxy: X-Forwarded-For zählt nur mit CIRUNO_TRUST_PROXY, und dann nur der vom eigenen Proxy gesetzte Eintrag', async (t) => {
  const { clientIp } = await import('../server/http.js');
  const { loadConfig } = await import('../server/config.js');
  const req = (xff, ra = '127.0.0.1') => ({ socket: { remoteAddress: ra }, headers: xff ? { 'x-forwarded-for': xff } : {} });
  assert.equal(clientIp(req('6.6.6.6'), 0), '127.0.0.1', 'ohne Vertrauen: Kopfzeile ignoriert (sonst fälschbar)');
  assert.equal(clientIp(req('6.6.6.6, 203.0.113.7'), 1), '203.0.113.7', 'nur der äußerste eigene Proxy zählt, gefälschte Einträge links nicht');
  assert.equal(clientIp(req('1.1.1.1, 203.0.113.7, 10.0.0.2'), 2), '203.0.113.7');
  assert.equal(clientIp(req(''), 1), '127.0.0.1', 'fehlende Kopfzeile: Verbindungsadresse');
  assert.throws(() => loadConfig({ CIRUNO_TRUST_PROXY: 'ja' }), /CIRUNO_TRUST_PROXY/);
  assert.throws(() => loadConfig({ CIRUNO_TRUST_PROXY: '9' }), /CIRUNO_TRUST_PROXY/);
  assert.equal(loadConfig({}).trustProxy, 0);

  const direct = await start(); t.after(() => direct.stop());
  await client(direct.base).post('/api/auth/verify', { contact: 'x@example.org', code: '000000' }, { 'X-Forwarded-For': '6.6.6.6' });
  const k1 = (await direct.db.prepare("SELECT key FROM rate_limit_hits WHERE bucket = 'auth.verify_ip'").all()).map((r) => r.key);
  assert.ok(k1.length && !k1.includes('6.6.6.6'), `ohne Proxy-Vertrauen keine gefälschte Adresse: ${k1}`);

  const proxied = await start({ env: { CIRUNO_TRUST_PROXY: '1' } }); t.after(() => proxied.stop());
  await client(proxied.base).post('/api/auth/verify', { contact: 'x@example.org', code: '000000' }, { 'X-Forwarded-For': '6.6.6.6, 198.51.100.9' });
  const k2 = (await proxied.db.prepare("SELECT key FROM rate_limit_hits WHERE bucket = 'auth.verify_ip'").all()).map((r) => r.key);
  assert.deepEqual(k2, ['198.51.100.9'], 'Begrenzung je echter Person-Adresse, nicht je Proxy');
});

test('Betrieb: Beispieldomains statt echter Angaben verhindern den Start; Prüfung erkennt alle reservierten Endungen', async () => {
  const { loadConfig, isReservedDomain } = await import('../server/config.js');
  for (const x of ['a@example.org', 'https://ciruno.example', 'team@ciruno.example', 'x@foo.test', 'http://localhost:3000', 'b@sub.example.com', 'c@x.invalid', 'EXAMPLE.NET']) assert.equal(isReservedDomain(x), true, x);
  for (const x of ['team@gemeinde-musterstadt.de', 'https://ciruno.eu', 'a@example.org.de', 'x@testing.de', 'a@myexample.com']) assert.equal(isReservedDomain(x), false, x);
  const PROD = { NODE_ENV: 'production', CIRUNO_DELETION_LOG: 'dir:/var/lib/ciruno/deletion-log', CIRUNO_DELETION_LOG_KEY: 'l'.repeat(40), CIRUNO_DELETION_LOG_WITNESS: 'dir:/var/lib/ciruno/deletion-log-witness', CIRUNO_DELETION_LOG_MIN_LOCK_DAYS: '35', DATABASE_URL: 'postgresql://x@localhost/y', CIRUNO_DB_SSL: 'require', CIRUNO_MAIL_PROVIDER: 'none', SENCON_SECRET: 'x'.repeat(40),
    CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen', CIRUNO_PUBLIC_URL: 'https://pilot.ciruno-pruefung.de', CIRUNO_CONTACT_PHONE: '+49 30 0000000', CIRUNO_CONTACT_PHONE_HOURS: 'Mo–Fr', CIRUNO_CONTACT_EMAIL: 'team@ciruno-pruefung.de' };
  assert.equal(loadConfig(PROD).operation, 'pilot');
  assert.throws(() => loadConfig({ ...PROD, CIRUNO_PUBLIC_URL: 'https://ciruno.example' }), /Beispieldomains.*CIRUNO_PUBLIC_URL/);
  assert.throws(() => loadConfig({ ...PROD, CIRUNO_CONTACT_EMAIL: 'team@example.org' }), /CIRUNO_CONTACT_EMAIL/);
  // Außerhalb des Betriebs (Entwicklung, Tests) bleiben Beispieldomains erlaubt
  assert.equal(loadConfig({ CIRUNO_CONTACT_EMAIL: 'team@example.org' }).contact.email, 'team@example.org');
});

test('Migration als Skript (npm run db:migrate): Eigentümer-Verbindung + Rechte für eine eigene App-Anmelderolle auf leerer Datenbank', async (t) => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const { randomUUID } = await import('node:crypto');
  const pg = (await import('pg')).default;
  const { createEmptyDatabase, testAppRole } = await import('./pg.js');
  if (!(await testAppRole())) { t.skip('Keine Rollen anlegbar'); return; }
  const tdb = await createEmptyDatabase('mig17');
  const admin = new pg.Client({ connectionString: process.env.CIRUNO_TEST_DATABASE_URL }); await admin.connect();
  const LOGIN = 'ciruno_app_mig17_test'; const pw = randomUUID();
  try {
    await admin.query('SELECT pg_advisory_lock(4711017)');
    try {
      if (!(await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [LOGIN])).rowCount) await admin.query(`CREATE ROLE ${LOGIN} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`);
      await admin.query(`ALTER ROLE ${LOGIN} PASSWORD '${pw}'`);
    } finally { await admin.query('SELECT pg_advisory_unlock(4711017)'); }
    await admin.query(`GRANT CONNECT ON DATABASE ${tdb.name} TO ${LOGIN}`);
    const appUrl = new URL(tdb.url); appUrl.username = LOGIN; appUrl.password = pw; appUrl.hostname = '127.0.0.1'; appUrl.searchParams.delete('host');
    const run = (env) => promisify(execFile)(process.execPath, ['scripts/db-migrate.js'], { env: { PATH: process.env.PATH, SENCON_SECRET: 'x'.repeat(40), ...env } });
    // Nur mit der App-Rolle: Migration ist (richtigerweise) nicht möglich, Meldung verrät kein Passwort
    const fail = await run({ DATABASE_URL: appUrl.toString() }).then(() => null, (e) => e);
    assert.ok(fail, 'App-Rolle darf kein Schema anlegen'); assert.ok(!String(fail.stderr).includes(pw), 'kein Passwort in der Meldung');
    // Mit Eigentümer-Verbindung: gelingt, und die App-Rolle kann danach arbeiten
    const ok = await run({ DATABASE_URL: appUrl.toString(), CIRUNO_MIGRATION_DATABASE_URL: tdb.url });
    assert.match(ok.stdout, /angewandt: 001/); assert.match(ok.stdout, new RegExp(`Rechte für App-Rolle ${LOGIN}`)); assert.ok(!ok.stdout.includes(pw));
    const again = await run({ DATABASE_URL: appUrl.toString(), CIRUNO_MIGRATION_DATABASE_URL: tdb.url });
    assert.match(again.stdout, /bereits aktuell/);
    const app = new pg.Client({ connectionString: appUrl.toString() }); await app.connect();
    try { assert.equal(typeof (await app.query('SELECT count(*)::int AS n FROM activities')).rows[0].n, 'number', 'App-Rolle hat Leserechte'); } finally { await app.end(); }
  } finally {
    await admin.query(`REVOKE CONNECT ON DATABASE ${tdb.name} FROM ${LOGIN}`).catch(() => {});
    await admin.end(); await tdb.drop();
  }
});

test('Sicherheits-Kopfzeilen der Web-App: CSP ohne Inline-Skripte, kein Einbetten, Kamera nur für CIRUNO; HSTS nur im https-Betrieb', async (t) => {
  const s = await start(); t.after(() => s.stop());
  for (const path of ['/', '/index.html', '/src/main.js', '/robots.txt', '/gibt-es-nicht']) {
    const r = await fetch(s.base + path);
    const csp = r.headers.get('content-security-policy') || '';
    assert.match(csp, /script-src 'self'(;|$)/, `${path}: Skripte nur von CIRUNO`);
    assert.doesNotMatch(csp.match(/script-src[^;]*/)[0], /unsafe-inline|unsafe-eval|\*/, `${path}: keine Ausnahmen für Skripte`);
    assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /object-src 'none'/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.match(r.headers.get('permissions-policy') || '', /camera=\(self\)/);
    assert.equal(r.headers.get('strict-transport-security'), null, 'ohne https-Betrieb kein HSTS');
  }
  const { securityHeaders } = await import('../server.js');
  assert.match(securityHeaders({ production: true, publicUrl: 'https://pilot.ciruno-pruefung.de' })['Strict-Transport-Security'], /max-age=\d{7,}/);
  assert.equal(securityHeaders({ production: true, publicUrl: 'http://intern' })['Strict-Transport-Security'], undefined);
});

test('Echtzeit bei Datenbankausfall: Wiederverbindung ohne Verdopplung der Versuche, wachsende Wartezeit, kein Log-Sturm', async (t) => {
  const { createDatabase } = await import('../server/db.js');
  const lines = []; const orig = console.error; console.error = (...a) => lines.push(a.join(' ')); t.after(() => { console.error = orig; });
  // Port ohne Datenbank: jeder Versuch scheitert sofort
  const db = createDatabase({ url: 'postgresql://x:y@127.0.0.1:1/z', poolMax: 1 });
  const l = db.listen(['probe'], () => {});
  await new Promise((r) => setTimeout(r, 7500));
  const attempts = l.attempts; await l.close(); await db.close().catch(() => {});
  // Wartezeiten 2 s, 4 s → in 7,5 s höchstens 3 Versuche (alt: Verdopplung, nach 7,5 s weit über 10)
  assert.ok(attempts >= 2 && attempts <= 4, `Versuche: ${attempts}`);
  const logged = lines.filter((x) => x.includes('realtime_unavailable'));
  assert.equal(logged.length, 1, `nur ein Logeintrag pro Minute: ${logged.length}`);
  assert.doesNotMatch(logged[0], /x:y|postgresql:\/\//, 'keine Zugangsdaten im Log');
});

test('Code-Mail erst nach dem Speichern: bei gleichzeitigen Anforderungen gehört jede verschickte Mail zu einem gespeicherten Code', async (t) => {
  const s = await start(); t.after(() => s.stop());
  for (let round = 0; round < 6; round++) {
    const contact = `doppelklick-${round}@example.org`;
    await Promise.all(Array.from({ length: 5 }, () => client(s.base).post('/api/auth/request-code', { contact })));
    // Der Code aus der LETZTEN Mail funktioniert immer
    const c = client(s.base);
    const last = (await c.get(`/api/dev/outbox?to=${encodeURIComponent(contact)}`)).body?.message?.body?.match(/(\d{6})/)?.[1];
    assert.equal((await c.post('/api/auth/verify', { contact, code: last })).status, 200, `Runde ${round}: Code aus der letzten Mail gilt`);
  }
  // Das Zustellprotokoll wird außerhalb der Anfrage-Transaktion geschrieben: Es zeigt, was ein echter Anbieter verschickt hätte.
  // Vorher (Versand innerhalb der Transaktion) ergaben 20 Anforderungen 28 Versandvorgänge – 8 Mails mit nie gespeicherten Codes.
  const sent = (await s.db.prepare("SELECT count(*)::int AS n FROM mail_deliveries WHERE purpose = 'login_code'").get()).n;
  const codes = (await s.db.prepare("SELECT count(*)::int AS n FROM auth_codes WHERE contact LIKE 'doppelklick-%'").get()).n;
  assert.equal(sent, codes, `${sent} Code-Mails für ${codes} gespeicherte Codes`);
});

test('E-Mail-Vorbereitung: DNS-Prüfung erkennt fehlendes/doppeltes SPF, fehlenden DKIM-Schlüssel, DMARC-Richtlinie', async () => {
  const { checkMailDns } = await import('../scripts/lib/mail-check.js');
  const KEY = 'v=DKIM1; k=rsa; p=' + 'A'.repeat(300);
  const zone = (z) => ({ resolveTxt: async (n) => { if (!(n in z)) { const e = new Error('x'); e.code = 'ENOTFOUND'; throw e; } return z[n].map((r) => [r]); } });
  const byCheck = (rs) => Object.fromEntries(rs.map((r) => [r.check, r]));
  const good = byCheck(await checkMailDns({ domain: 'ciruno-pruefung.de', dkimName: 'abc._domainkey', resolver: zone({
    'ciruno-pruefung.de': ['google-site-verification=x', 'v=spf1 include:_spf.tem.scaleway.com ~all'], 'abc._domainkey.ciruno-pruefung.de': [KEY], '_dmarc.ciruno-pruefung.de': ['v=DMARC1; p=none; rua=mailto:dmarc@ciruno-pruefung.de'] }) }));
  assert.deepEqual([good.SPF.ok, good.DKIM.ok, good.DMARC.ok], [true, true, true]);
  const bad = byCheck(await checkMailDns({ domain: 'ciruno-pruefung.de', dkimName: 'abc._domainkey', resolver: zone({
    'ciruno-pruefung.de': ['v=spf1 include:a ~all', 'v=spf1 include:_spf.tem.scaleway.com ~all'], 'abc._domainkey.ciruno-pruefung.de': ['v=DKIM1; p='], '_dmarc.ciruno-pruefung.de': ['v=DMARC1; rua=mailto:x@y.de'] }) }));
  assert.equal(bad.SPF.ok, false); assert.match(bad.SPF.detail, /genau einer/);
  assert.equal(bad.DKIM.ok, false); assert.equal(bad.DMARC.ok, false);
  const none = byCheck(await checkMailDns({ domain: 'ciruno-pruefung.de', resolver: zone({ 'ciruno-pruefung.de': ['v=spf1 +all'] }) }));
  assert.equal(none.SPF.ok, false); assert.match(none.SPF.detail, /\+all/);
  assert.equal(none.DKIM.ok, null, 'ohne DKIM-Namen nicht geraten'); assert.equal(none.DMARC.ok, false);
  const ex = await checkMailDns({ domain: 'ciruno.example', resolver: zone({}) });
  assert.equal(ex[0].check, 'Domain'); assert.equal(ex[0].ok, false);
});

test('E-Mail-Vorbereitung: Testversand nur mit Freigabe, genau einer echten Adresse und echtem Anbieter', async () => {
  const { testSendRefusal } = await import('../scripts/lib/mail-check.js');
  const { loadConfig } = await import('../server/config.js');
  const real = loadConfig({ SENCON_DEV_DELIVERY: '0', CIRUNO_MAIL_PROVIDER: 'scaleway', CIRUNO_MAIL_API_KEY: 'k', CIRUNO_MAIL_FROM: 'noreply@ciruno-pruefung.de', CIRUNO_MAIL_PROJECT_ID: 'p' });
  assert.match(testSendRefusal({ config: real, to: 'a@ciruno-pruefung.de', confirmed: false }), /freigabe-erteilt/);
  assert.match(testSendRefusal({ config: real, to: 'a@x.de, b@x.de', confirmed: true }), /genau EINE/);
  assert.match(testSendRefusal({ config: real, to: 'a@example.org', confirmed: true }), /Beispieladressen/);
  assert.match(testSendRefusal({ config: loadConfig({}), to: 'a@ciruno-pruefung.de', confirmed: true }), /Entwicklungszustellung/);
  assert.match(testSendRefusal({ config: loadConfig({ SENCON_DEV_DELIVERY: '0' }), to: 'a@ciruno-pruefung.de', confirmed: true }), /Kein Versand/);
  const fake = loadConfig({ SENCON_DEV_DELIVERY: '0', CIRUNO_MAIL_PROVIDER: 'scaleway', CIRUNO_MAIL_API_KEY: 'k', CIRUNO_MAIL_FROM: 'noreply@ciruno-pruefung.de', CIRUNO_MAIL_PROJECT_ID: 'p', CIRUNO_MAIL_API_BASE: 'http://127.0.0.1:9' });
  assert.match(testSendRefusal({ config: fake, to: 'a@ciruno-pruefung.de', confirmed: true }), /Ersatzdienst/);
  assert.equal(testSendRefusal({ config: real, to: 'a@ciruno-pruefung.de', confirmed: true }), null);
  // Kommandozeile ohne Freigabe: Abbruch, nichts verschickt
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['scripts/mail-check.js', '--testversand', '--an', 'a@ciruno-pruefung.de'], { env: { PATH: process.env.PATH, SENCON_DEV_DELIVERY: '0', CIRUNO_MAIL_PROVIDER: 'scaleway', CIRUNO_MAIL_API_KEY: 'geheim-xyz', CIRUNO_MAIL_FROM: 'noreply@ciruno-pruefung.de', CIRUNO_MAIL_PROJECT_ID: 'p' }, encoding: 'utf8' });
  assert.equal(r.status, 2); assert.match(r.stderr, /Kein Versand/); assert.doesNotMatch(r.stderr + r.stdout, /geheim-xyz/);
});
