// Phase 18: getrennte Staging-Umgebung und Betriebs-Startprüfungen.
// - CIRUNO_DEPLOYMENT=staging: Härtung wie im Betrieb, aber Pilotpflicht, eigene Datenbank („staging“ im Namen),
//   echte Mails nur an freigegebene Empfänger (CIRUNO_MAIL_RECIPIENT_ALLOWLIST)
// - Der Betrieb darf keine Staging-Datenbank verwenden
// - Serverschlüssel im Betrieb mindestens 32 Zeichen
// Es wird NICHTS wirklich verschickt: Ein lokaler Ersatzdienst spielt den Mailanbieter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { start, client } from './helpers.js';
import { loadConfig, loadDatabaseConfig } from '../server/config.js';
import { recipientAllowed } from '../server/delivery.js';
import { loadSecret } from '../server/auth.js';

const base = { NODE_ENV: 'production', CIRUNO_DELETION_LOG: 'dir:/var/lib/ciruno/deletion-log', CIRUNO_DELETION_LOG_KEY: 'l'.repeat(40), CIRUNO_DELETION_LOG_WITNESS: 'dir:/var/lib/ciruno/deletion-log-witness', CIRUNO_DELETION_LOG_MIN_LOCK_DAYS: '35', SENCON_SECRET: 'x'.repeat(40), CIRUNO_PUBLIC_URL: 'https://staging.ciruno-pruefung.de',
  CIRUNO_CONTACT_PHONE: '+49 30 0000000', CIRUNO_CONTACT_PHONE_HOURS: 'Mo–Fr 9–17 Uhr', CIRUNO_CONTACT_EMAIL: 'team@ciruno-pruefung.de',
  CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' };
const staging = { ...base, CIRUNO_DEPLOYMENT: 'staging', DATABASE_URL: 'postgresql://app@db.intern/ciruno_staging' };
const realMail = { CIRUNO_MAIL_PROVIDER: 'scaleway', CIRUNO_MAIL_API_KEY: 'scw-geheim-123', CIRUNO_MAIL_FROM: 'noreply@ciruno-pruefung.de', CIRUNO_MAIL_PROJECT_ID: 'proj-1' };

test('Konfiguration: Einsatzort staging/production/local und ihre Sperren', () => {
  assert.equal(loadConfig({}).deployment, 'local');
  assert.equal(loadConfig({ ...base, DATABASE_URL: 'postgresql://a@b/ciruno' }).deployment, 'production', 'NODE_ENV=production ohne Angabe = Betrieb');
  const st = loadConfig(staging);
  assert.deepEqual([st.deployment, st.operation, st.production], ['staging', 'pilot', true], 'Staging hat die volle Betriebshärtung');
  assert.throws(() => loadConfig({ CIRUNO_DEPLOYMENT: 'staging' }), /verlangt NODE_ENV=production/);
  assert.throws(() => loadConfig({ ...staging, CIRUNO_DEPLOYMENT: 'local' }), /passt nicht zu NODE_ENV=production/);
  assert.throws(() => loadConfig({ ...staging, CIRUNO_DEPLOYMENT: 'test' }), /unbekannt/);
  // Staging bleibt Pilot – auch mit beiden Bestätigungen für den öffentlichen Betrieb
  assert.throws(() => loadConfig({ ...staging, CIRUNO_OPERATION: 'public', CIRUNO_PUBLIC_LAUNCH_CONFIRMED: 'oeffentlicher-betrieb-freigegeben' }), /Staging bleibt im Pilotbetrieb/);
  // Eigene Datenbank: Staging nie gegen die Betriebsdatenbank, der Betrieb nie gegen Staging
  assert.throws(() => loadConfig({ ...staging, DATABASE_URL: 'postgresql://app@db.intern/ciruno' }), /„staging“ im Namen/);
  assert.throws(() => loadConfig({ ...base, DATABASE_URL: 'postgresql://app@db.intern/ciruno_staging' }), /keine Staging-Datenbank/);
  // Echter Versand in Staging nur mit Empfänger-Freigabe
  assert.throws(() => loadConfig({ ...staging, ...realMail }), /CIRUNO_MAIL_RECIPIENT_ALLOWLIST/);
  const withMail = loadConfig({ ...staging, ...realMail, CIRUNO_MAIL_RECIPIENT_ALLOWLIST: ' @Ciruno-Pruefung.de , test.person@partner-gemeinde.de ' });
  assert.deepEqual(withMail.mailRecipientAllow, ['@ciruno-pruefung.de', 'test.person@partner-gemeinde.de']);
  assert.throws(() => loadConfig({ ...staging, CIRUNO_MAIL_RECIPIENT_ALLOWLIST: 'kein eintrag' }), /ungültigen Eintrag/);
  // Ohne Mailanbieter (none) geht ohnehin nichts hinaus – dann ist keine Liste nötig
  assert.equal(loadConfig(staging).mail.provider, 'none');
  // Fehlermeldungen nennen nie Schlüssel oder Passwörter
  try { loadConfig({ ...staging, ...realMail, DATABASE_URL: 'postgresql://app:sehr-geheim@db/ciruno' }); } catch (e) { assert.doesNotMatch(e.message, /sehr-geheim|scw-geheim/); }
});

test('Geheimnisse aus Dateien (*_FILE) – für Docker-Secrets', async () => {
  const { writeFileSync, mkdtempSync } = await import('node:fs');
  const { join } = await import('node:path'); const { tmpdir } = await import('node:os');
  const d = mkdtempSync(join(tmpdir(), 'p18s-'));
  writeFileSync(join(d, 'db'), 'postgresql://app:pw-aus-datei@db/ciruno_staging\n'); writeFileSync(join(d, 'mig'), 'postgresql://owner:pw2@db/ciruno_staging');
  writeFileSync(join(d, 'mail'), 'scw-schluessel-aus-datei\n');
  const cfg = loadConfig({ DATABASE_URL_FILE: join(d, 'db'), CIRUNO_MIGRATION_DATABASE_URL_FILE: join(d, 'mig'), ...realMail, CIRUNO_MAIL_API_KEY: undefined, CIRUNO_MAIL_API_KEY_FILE: join(d, 'mail') });
  assert.equal(cfg.databaseUrl, 'postgresql://app:pw-aus-datei@db/ciruno_staging', 'Zeilenende entfernt');
  assert.equal(cfg.migrationDatabaseUrl, 'postgresql://owner:pw2@db/ciruno_staging');
  assert.equal(cfg.mail.apiKey, 'scw-schluessel-aus-datei');
  assert.throws(() => loadConfig({ DATABASE_URL: 'postgresql://a@b/c', DATABASE_URL_FILE: join(d, 'db') }), /beide gesetzt/);
  try { loadConfig({ DATABASE_URL_FILE: join(d, 'fehlt') }); assert.fail('erwartet Fehler'); }
  catch (e) { assert.match(e.message, /nicht lesbar/); assert.doesNotMatch(e.message, /pw-aus-datei/); }
});

test('Migrationsjob: nur Datenbankangaben nötig, TLS-Regel wie im Betrieb', () => {
  // Kein CIRUNO_PUBLIC_URL, keine Kontaktangaben, kein Serverschlüssel – trotzdem gültig
  const c = loadDatabaseConfig({ NODE_ENV: 'production', CIRUNO_MIGRATION_DATABASE_URL: 'postgresql://o@db/ciruno_staging', DATABASE_URL: 'postgresql://a@db/ciruno_staging' });
  assert.deepEqual([c.migrationDatabaseUrl, c.databaseUrl, c.dbSsl.rejectUnauthorized], ['postgresql://o@db/ciruno_staging', 'postgresql://a@db/ciruno_staging', true]);
  assert.throws(() => loadDatabaseConfig({ NODE_ENV: 'production' }), /DATABASE_URL/);
  assert.throws(() => loadDatabaseConfig({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://a@b/c', CIRUNO_DB_SSL: 'off' }), /unverschlüsselte/);
  assert.equal(loadDatabaseConfig({ DATABASE_URL: 'postgresql://a@b/c' }).dbSsl, false, 'lokal ohne TLS wie bisher');
});

test('Empfänger-Freigabe: Adressen und @domain, Groß-/Kleinschreibung egal', () => {
  const cfg = { mailRecipientAllow: ['@team.de', 'person@partner.de'] };
  assert.equal(recipientAllowed(cfg, 'Anna@Team.de'), true);
  assert.equal(recipientAllowed(cfg, 'person@partner.de'), true);
  assert.equal(recipientAllowed(cfg, 'andere@partner.de'), false);
  assert.equal(recipientAllowed(cfg, 'jemand@evil-team.de'), false, '@team.de passt nicht auf evil-team.de');
  assert.equal(recipientAllowed(cfg, 'x@team.de.evil.com'), false);
  assert.equal(recipientAllowed({ mailRecipientAllow: [] }, 'egal@irgendwo.de'), true, 'ohne Liste keine Einschränkung');
});

test('Serverschlüssel: im Betrieb mindestens 32 Zeichen, auch aus Datei', async () => {
  assert.throws(() => loadSecret({ production: true, secret: 'zu-kurz', secretPath: '/nicht/vorhanden' }), /zu kurz/);
  assert.equal(loadSecret({ production: true, secret: 'y'.repeat(32), secretPath: '/nicht/vorhanden' }), 'y'.repeat(32));
  const { writeFileSync, mkdtempSync } = await import('node:fs');
  const { join } = await import('node:path'); const { tmpdir } = await import('node:os');
  const f = join(mkdtempSync(join(tmpdir(), 'p18-')), 'secret'); writeFileSync(f, 'kurz\n');
  assert.throws(() => loadSecret({ production: true, secret: null, secretPath: f }), /zu kurz/);
  assert.equal(loadSecret({ production: false, secret: 'kurz', secretPath: f }), 'kurz', 'lokal unverändert');
  assert.throws(() => loadSecret({ production: true, secret: null, secretPath: '/nicht/vorhanden' }), /SENCON_SECRET fehlt/);
});

/** Ersatz-Mailanbieter (Scaleway-Format), zählt jede Anfrage */
async function fakeProvider() {
  const calls = [];
  const srv = createServer((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; });
    req.on('end', () => { calls.push(JSON.parse(raw || '{}')); res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ emails: [{ id: 'scw-1' }] })); });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { calls, url: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }) };
}

test('Empfänger-Freigabe wirkt: keine Mail an Fremde, Einladung an Fremde abgelehnt, Team-Adressen funktionieren', async () => {
  const fake = await fakeProvider();
  const s = await start({ env: { SENCON_DEV_DELIVERY: '0', ...realMail, CIRUNO_MAIL_API_BASE: fake.url, CIRUNO_MAIL_RETRY_DELAY_MS: '10',
    CIRUNO_MAIL_RECIPIENT_ALLOWLIST: '@example.org' } });
  try {
    const c = client(s.base);
    // Code-Anforderung für eine nicht freigegebene Adresse: der Anbieter wird NICHT angefragt, ehrliche Meldung
    const r = await c.post('/api/auth/request-code', { contact: 'echte.person@andere-domain.de' });
    assert.equal(r.status, 503); assert.equal(r.body.error, 'delivery_failed');
    assert.equal(fake.calls.length, 0, 'keine Anfrage an den Mailanbieter');
    const row = await s.db.prepare("SELECT status, error_code, recipient_hint FROM mail_deliveries ORDER BY id DESC LIMIT 1").get();
    assert.deepEqual([row.status, row.error_code], ['rejected', 'recipient_not_allowed']);
    assert.doesNotMatch(row.recipient_hint, /echte\.person/, 'Protokoll nur mit gekürzter Adresse');
    // Freigegebene Domain: Code kommt an und funktioniert (Team-Anmeldung)
    assert.equal((await c.post('/api/auth/request-code', { contact: 'team@example.org' })).status, 200);
    const code = fake.calls.at(-1).text.match(/Ihr CIRUNO-Code: (\d{6})/)[1];
    assert.equal((await c.post('/api/auth/verify', { contact: 'team@example.org', code })).status, 200);
    // Einladung an eine Adresse außerhalb der Freigabe: abgelehnt, keine Einladung gespeichert, keine Mail
    const before = fake.calls.length;
    const bad = await c.post('/api/team/pilot/invites', { email: 'buerger@gemeinde-echt.de', days: 7 });
    assert.equal(bad.status, 422); assert.equal(bad.body.error, 'recipient_not_allowed');
    assert.equal((await s.db.prepare("SELECT count(*)::int AS n FROM pilot_invites WHERE email = 'buerger@gemeinde-echt.de'").get()).n, 0);
    assert.equal(fake.calls.length, before);
    // Einladung an eine freigegebene Test-Adresse: gespeichert und verschickt
    const ok = await c.post('/api/team/pilot/invites', { email: 'testperson1@example.org', days: 7 });
    assert.equal(ok.status, 200); assert.equal(ok.body.mail.ok, true);
    assert.equal(fake.calls.at(-1).to[0].email, 'testperson1@example.org');
    // Die App zeigt den Einsatzort (für die Kennzeichnung „Staging“ in der Oberfläche)
    assert.equal((await c.get('/api/meta')).body.deployment, 'local');
  } finally { await s.stop(); await fake.close(); }
});

test('Datensparsamkeit: alte Anmeldecodes, Registrierungstoken und abgelaufene Sitzungen werden gelöscht', async () => {
  const s = await start();
  try {
    const now = new Date((await client(s.base).get('/api/meta')).body.now);
    const ago = (h) => new Date(now.getTime() - h * 3600e3).toISOString();
    const ahead = (h) => new Date(now.getTime() + h * 3600e3).toISOString();
    const uid = (await s.db.prepare("SELECT id FROM users ORDER BY created_at LIMIT 1").get()).id;
    // alt (muss weg) und frisch (muss bleiben); Kontaktangaben sind erfundene Prüfwerte
    await s.db.prepare('INSERT INTO auth_codes (contact, code_hash, expires_at, created_at) VALUES (?,?,?,?), (?,?,?,?)')
      .run('alt-code@pruefung.invalid', 'h1', ago(71.8), ago(72), 'frisch-code@pruefung.invalid', 'h2', ahead(0.1), ago(1));
    await s.db.prepare('INSERT INTO signup_tokens (token_hash, contact, expires_at) VALUES (?,?,?), (?,?,?)')
      .run('p18-alt', 'alt-token@pruefung.invalid', ago(60), 'p18-frisch', 'frisch-token@pruefung.invalid', ago(1));
    await s.db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?), (?,?,?,?)')
      .run('p18-sess-alt', uid, ago(800), ago(1), 'p18-sess-frisch', uid, ago(2), ahead(100));
    await s.api.housekeep();
    const left = async (sql) => (await s.db.prepare(sql).all()).map((r) => r.v).sort();
    assert.deepEqual(await left("SELECT contact AS v FROM auth_codes WHERE contact LIKE '%@pruefung.invalid'"), ['frisch-code@pruefung.invalid'], 'Code älter als 2 Tage gelöscht, 1 Stunde alter Code bleibt (Begrenzung zählt ihn)');
    assert.deepEqual(await left("SELECT contact AS v FROM signup_tokens WHERE token_hash LIKE 'p18-%'"), ['frisch-token@pruefung.invalid'], 'abgelaufenes Token nach 2 Tagen gelöscht, eben abgelaufenes bleibt noch');
    assert.deepEqual(await left("SELECT token_hash AS v FROM sessions WHERE token_hash LIKE 'p18-sess-%'"), ['p18-sess-frisch'], 'abgelaufene Sitzung gelöscht, gültige bleibt');
  } finally { await s.stop(); }
});
