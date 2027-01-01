// Phase 16: Pilot-Freischaltung über Team-Einladungen (einmalig, befristet, widerrufbar), Schutz gegen Anmelde-Bots,
// keine versehentliche öffentliche Registrierung, nichts für Suchmaschinen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, client, login } from './helpers.js';
import { loadConfig } from '../server/config.js';

const PROD = { NODE_ENV: 'production', CIRUNO_DELETION_LOG: 'dir:/var/lib/ciruno/deletion-log', CIRUNO_DELETION_LOG_KEY: 'l'.repeat(40), CIRUNO_DELETION_LOG_WITNESS: 'dir:/var/lib/ciruno/deletion-log-witness', CIRUNO_DELETION_LOG_MIN_LOCK_DAYS: '35', DATABASE_URL: 'postgresql://x@localhost/y', CIRUNO_DB_SSL: 'require', CIRUNO_MAIL_PROVIDER: 'none', CIRUNO_PUBLIC_URL: 'https://pilot.ciruno-pruefung.de', SENCON_SECRET: 'x'.repeat(40),
  CIRUNO_CONTACT_PHONE: '+49 30 0000000', CIRUNO_CONTACT_PHONE_HOURS: 'Mo–Fr 9–17 Uhr', CIRUNO_CONTACT_EMAIL: 'team@ciruno-pruefung.de' };

/** Code anfordern, bestätigen, ggf. Profil anlegen. Liefert alle Zwischenantworten. */
async function signUp(base, contact) {
  const c = client(base);
  const rq = await c.post('/api/auth/request-code', { contact });
  if (rq.status !== 200) return { c, rq };
  const code = (await c.get(`/api/dev/outbox?to=${encodeURIComponent(contact)}`)).body.message.body.match(/(\d{6})/)[1];
  const v = await c.post('/api/auth/verify', { contact, code });
  if (v.status !== 200 || v.body.status !== 'needs_profile') return { c, rq, v };
  return { c, rq, v, token: v.body.signupToken, register: () => c.post('/api/auth/register', { signupToken: v.body.signupToken, firstName: 'Testa', plz: '54321', rulesAccepted: true }) };
}
const users = async (s, contact) => (await s.db.prepare('SELECT count(*)::int AS n FROM users WHERE contact = ?').get(contact)).n;

test('Konfiguration: „nur-einladungen“ ist eine bewusste Angabe; ohne Angabe startet der Betrieb nicht; ungültige Einträge werden abgewiesen', () => {
  assert.throws(() => loadConfig(PROD), /CIRUNO_PILOT_ALLOWLIST/);
  const c = loadConfig({ ...PROD, CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' });
  assert.deepEqual([c.operation, c.pilotInviteOnly, c.pilotAllow], ['pilot', true, []]);
  assert.throws(() => loadConfig({ ...PROD, CIRUNO_PILOT_ALLOWLIST: 'alle' }), /ungültigen Eintrag/);
  assert.throws(() => loadConfig({ ...PROD, CIRUNO_PILOT_ALLOWLIST: '*' }), /ungültigen Eintrag/);
  assert.throws(() => loadConfig({ ...PROD, CIRUNO_PILOT_ALLOWLIST: '@' }), /ungültigen Eintrag/);
  assert.throws(() => loadConfig({ ...PROD, CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen', CIRUNO_OPERATION: 'public' }), /CIRUNO_PUBLIC_LAUNCH_CONFIRMED/, 'öffentlich weiterhin nur mit Doppelbestätigung');
});

test('Betrieb: Kontaktangaben sind Pflicht und werden geprüft; keine Beispieldaten im Betrieb', () => {
  const { CIRUNO_CONTACT_PHONE, ...noPhone } = PROD;
  void CIRUNO_CONTACT_PHONE;
  assert.throws(() => loadConfig({ ...noPhone, CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' }), /Kontaktangaben/);
  assert.throws(() => loadConfig({ ...PROD, CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen', CIRUNO_CONTACT_PHONE: 'bitte anrufen' }), /keine gültige Telefonnummer/);
  assert.throws(() => loadConfig({ ...PROD, CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen', CIRUNO_CONTACT_EMAIL: 'team' }), /keine gültige E-Mail/);
  assert.throws(() => loadConfig({ ...PROD, CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen', SENCON_SEED: '1' }), /Beispieldaten/);
  const c = loadConfig({ ...PROD, CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' });
  assert.equal(c.seed, false, 'im Betrieb nie Beispieldaten, auch ohne Angabe');
  assert.equal(c.contact.email, 'team@ciruno-pruefung.de');
  assert.equal(loadConfig({}).seed, true, 'Entwicklung: Beispieldaten wie bisher');
  assert.deepEqual(loadConfig({}).contact, { phone: null, phoneHours: null, email: null });
});

test('Einladung: nur die eingeladene Adresse, nur einmal; Fremde bekommen kein Konto', async () => {
  const s = await start({ env: { CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' } });
  try {
    const team = await login(s.base, 'team@example.org');
    // Ohne Einladung: Absage erst nach bestätigtem Code, kein Token
    const stranger = await signUp(s.base, 'fremd@example.org');
    assert.equal(stranger.v.status, 403); assert.equal(stranger.v.body.error, 'pilot_closed'); assert.equal(stranger.v.body.signupToken, undefined);

    const inv = await team.post('/api/team/pilot/invites', { email: ' Anna.Test@Example.org ', days: 7, note: 'Gruppe A' });
    assert.equal(inv.status, 200); assert.equal(inv.body.invite.email, 'anna.test@example.org'); assert.equal(inv.body.invite.status, 'open');
    assert.deepEqual(inv.body.mail, { attempted: true, ok: true }, 'Entwicklungsablage bestätigt die „Zustellung“');
    const mail = (await client(s.base).get('/api/dev/outbox?to=anna.test%40example.org')).body.message;
    assert.match(mail.body, /Pilot/); assert.match(mail.body, /nur einmal/);
    assert.equal((await s.db.prepare("SELECT purpose, status FROM mail_deliveries WHERE purpose = 'invite'").get()).status, 'sent');
    assert.equal((await team.post('/api/team/pilot/invites', { email: 'anna.test@example.org' })).status, 409, 'keine zweite offene Einladung je Adresse');

    // Eine andere Adresse kann die Einladung nicht nutzen
    assert.equal((await signUp(s.base, 'anna.test@example.org.evil.de')).v.status, 403);
    const anna = await signUp(s.base, 'anna.test@example.org');
    assert.equal(anna.v.status, 200); assert.ok(anna.token);
    const r = await anna.register();
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const row = await s.db.prepare("SELECT used_at, used_by FROM pilot_invites WHERE email = 'anna.test@example.org'").get();
    assert.ok(row.used_at); assert.equal(row.used_by, r.body.user.id);
    assert.equal((await team.get('/api/team/pilot')).body.counts.used, 1);
    // Später: normale Anmeldung, keine weitere Registrierung
    const again = await signUp(s.base, 'anna.test@example.org');
    assert.equal(again.v.body.status, 'signed_in');
    assert.equal(await users(s, 'anna.test@example.org'), 1);
    // Angenommene Einladung lässt sich nicht widerrufen
    assert.equal((await team.post(`/api/team/pilot/invites/${inv.body.invite.id}/revoke`)).status, 409);
  } finally { await s.stop(); }
});

test('Einladung: Widerruf und Ablauf wirken sofort – auch zwischen Code-Bestätigung und Registrierung', async () => {
  const s = await start({ env: { CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' } });
  try {
    const team = await login(s.base, 'team@example.org');
    // Widerruf vor der Anmeldung
    const a = (await team.post('/api/team/pilot/invites', { email: 'widerruf@example.org', days: 3 })).body.invite;
    assert.equal((await team.post(`/api/team/pilot/invites/${a.id}/revoke`)).status, 200);
    assert.equal((await team.post(`/api/team/pilot/invites/${a.id}/revoke`)).status, 409, 'nicht doppelt');
    assert.equal((await signUp(s.base, 'widerruf@example.org')).v.status, 403);
    // Widerruf NACH der Code-Bestätigung, VOR dem Anlegen: kein Konto (Einlösung scheitert, alles wird zurückgerollt)
    const b = (await team.post('/api/team/pilot/invites', { email: 'knapp@example.org', days: 3 })).body.invite;
    const knapp = await signUp(s.base, 'knapp@example.org');
    assert.ok(knapp.token);
    await team.post(`/api/team/pilot/invites/${b.id}/revoke`);
    const r = await knapp.register();
    assert.equal(r.status, 403); assert.equal(r.body.error, 'pilot_closed');
    assert.equal(await users(s, 'knapp@example.org'), 0, 'kein halbes Konto');
    // Neue Einladung nach Widerruf möglich
    assert.equal((await team.post('/api/team/pilot/invites', { email: 'knapp@example.org', days: 3 })).status, 200);
    // Ablauf: derselbe Datenbestand mit einer Uhr 4 Tage später
    await team.post('/api/team/pilot/invites', { email: 'spaet@example.org', days: 3 });
    const later = await start({ dir: s.tmp, now: '2026-12-11T10:00', env: { CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' } });
    try {
      assert.equal((await signUp(later.base, 'spaet@example.org')).v.status, 403, 'abgelaufen');
      const t2 = await login(later.base, 'team@example.org');
      assert.equal((await t2.get('/api/team/pilot')).body.invites.find((i) => i.email === 'spaet@example.org').status, 'expired');
    } finally { await later.stop(); }
  } finally { await s.stop(); }
});

test('Einladung: gleichzeitige Registrierungen derselben Adresse ergeben genau ein Konto', async () => {
  const s = await start({ env: { CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' } });
  try {
    const team = await login(s.base, 'team@example.org');
    await team.post('/api/team/pilot/invites', { email: 'doppelt@example.org', days: 3 });
    const tries = [];
    for (let i = 0; i < 4; i++) tries.push(await signUp(s.base, 'doppelt@example.org'));
    assert.ok(tries.every((t) => t.token), 'vier gültige Registrierungs-Token');
    const st = (await Promise.all(tries.map((t) => t.register()))).map((r) => r.status).sort();
    assert.equal(st.filter((x) => x === 200).length, 1, `genau eine Registrierung (${st})`);
    assert.ok(st.every((x) => [200, 403, 409].includes(x)), `saubere Antworten (${st})`);
    assert.equal(await users(s, 'doppelt@example.org'), 1);
  } finally { await s.stop(); }
});

test('Rechte: nur das Team verwaltet Einladungen – serverseitig und in der Datenbank', async () => {
  const s = await start({ env: { CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' } });
  try {
    const team = await login(s.base, 'team@example.org');
    const inv = (await team.post('/api/team/pilot/invites', { email: 'geheim@example.org', note: 'nur Team' })).body.invite;
    const anon = client(s.base);
    assert.equal((await anon.get('/api/team/pilot')).status, 401);
    assert.equal((await anon.post('/api/team/pilot/invites', { email: 'x@example.org' })).status, 401);
    for (const who of ['monika@example.org', 'gerd@example.org']) {
      const c = await login(s.base, who);
      assert.equal((await c.get('/api/team/pilot')).status, 403, who);
      assert.equal((await c.post('/api/team/pilot/invites', { email: 'x@example.org' })).status, 403, who);
      assert.equal((await c.post(`/api/team/pilot/invites/${inv.id}/revoke`)).status, 403, who);
    }
    // Datenbank: App-Rolle mit Personen-Kontext sieht und ändert nichts; Einlösen für fremde Konten unmöglich
    const app = s.appDb;
    const as = (uid, fn) => app.tx(async () => { await app.setUser(uid); return fn(); });
    assert.equal((await as('u-gerd', () => app.prepare('SELECT count(*)::int AS n FROM pilot_invites').get())).n, 0);
    await assert.rejects(as('u-gerd', () => app.prepare("INSERT INTO pilot_invites (id, email, created_at, expires_at) VALUES ('x','x@example.org', now(), now() + interval '1 day')").run()), /row-level security/);
    assert.equal((await as('u-gerd', () => app.prepare("UPDATE pilot_invites SET revoked_at = now()").run())).changes, 0);
    assert.equal((await as('u-team', () => app.prepare('DELETE FROM pilot_invites').run())).changes, 0, 'kein Löschen, auch nicht durch das Team');
    // Einlösefunktion: nur für das eigene, gerade angelegte Konto mit passender Adresse
    assert.equal((await as('u-gerd', () => app.prepare("SELECT ciruno_pilot_invite_consume('u-monika', now()) AS id").get())).id, null);
    assert.equal((await s.db.prepare("SELECT used_at FROM pilot_invites WHERE email = 'geheim@example.org'").get()).used_at, null);
    // Eingaben
    assert.equal((await team.post('/api/team/pilot/invites', { email: '0151 23456789' })).status, 422, 'nur E-Mail');
    assert.equal((await team.post('/api/team/pilot/invites', { email: 'a@example.org', days: 0 })).status, 422);
    assert.equal((await team.post('/api/team/pilot/invites', { email: 'a@example.org', days: 31 })).status, 422);
  } finally { await s.stop(); }
});

test('Schutz gegen Anmelde-Bots; robots.txt im Pilot; Entwicklung ohne Pilotangabe bleibt offen', async () => {
  const s = await start({ env: { CIRUNO_PILOT_ALLOWLIST: 'nur-einladungen' } });
  try {
    const c = client(s.base);
    const r = await c.post('/api/auth/request-code', { contact: 'bot@example.org', website: 'https://spam.example' });
    assert.equal(r.status, 422); assert.equal(r.body.error, 'bot_suspected');
    assert.equal((await c.get('/api/dev/outbox?to=bot%40example.org')).body.message, null, 'kein Code erzeugt');
    const robots = await fetch(`${s.base}/robots.txt`);
    assert.equal(robots.status, 200); assert.match(await robots.text(), /Disallow: \/\n/);
    // Registrieren geht nur mit einem durch Code bestätigten Token (Code-Anforderungen sind je IP und Adresse begrenzt)
    const forged = await client(s.base).post('/api/auth/register', { signupToken: 'gefaelscht', firstName: 'Bot', plz: '12345', rulesAccepted: true });
    assert.equal(forged.status, 401); assert.equal(forged.body.error, 'signup_expired');
  } finally { await s.stop(); }
  const dev = await start();
  try {
    assert.equal((await signUp(dev.base, 'neu-dev@example.org')).v.body.status, 'needs_profile', 'lokale Entwicklung ohne Liste: offen wie bisher');
  } finally { await dev.stop(); }
});
