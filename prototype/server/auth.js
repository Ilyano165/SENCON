// Anmeldung per Einmal-Code (kein Passwort, UF-01, ACC). Sitzungen als zufälliges Token im HttpOnly-Cookie.
import { createHmac, randomBytes, randomInt, timingSafeEqual, createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { transaction } from './db.js';

export const CODE_TTL_MIN = 10;
export const CODE_MAX_ATTEMPTS = 5;
export const CODES_PER_HOUR = 5;
export const SESSION_DAYS = 30;
export const SIGNUP_TTL_MIN = 30;
export const COOKIE = 'sencon_session';

/** Serverschlüssel: aus SENCON_SECRET oder einer lokalen Datei außerhalb der Versionskontrolle. */
export function loadSecret(config) {
  const given = config.secret || (existsSync(config.secretPath) ? readFileSync(config.secretPath, 'utf8').trim() : null);
  // Phase 18: Im Betrieb mindestens 32 Zeichen (z. B. openssl rand -base64 48) – der Schlüssel schützt Sitzungen, Codes und QR-Tickets
  if (given && config.production && given.length < 32) throw new Error('SENCON_SECRET ist zu kurz: im Betrieb mindestens 32 Zeichen (z. B. openssl rand -base64 48).');
  if (given) return given;
  if (config.production) throw new Error('SENCON_SECRET fehlt.');
  mkdirSync(dirname(config.secretPath), { recursive: true });
  const s = randomBytes(32).toString('hex');
  writeFileSync(config.secretPath, s, { mode: 0o600 });
  return s;
}

const sha = (x) => createHash('sha256').update(x).digest('hex');

export class SecretMismatchError extends Error {}
/**
 * Passt der Serverschlüssel zu dieser Datenbank? (Phase 13) Gespeichert wird nur ein HMAC-Fingerabdruck.
 * Erster Start: Fingerabdruck wird angelegt. Abweichung: im Betrieb (strict) Start verweigert – sonst zeigte die App nach einer
 * Wiederherstellung mit falschem Schlüssel allen Ticketinhaberinnen ungültige Codes. Bewusster Schlüsselwechsel nur mit acceptNew
 * (CIRUNO_ACCEPT_NEW_SECRET=1); dann werden alle Sitzungen ungültig und Ticket-Codes neu erzeugt (alte Ausdrucke gelten weiter).
 */
export async function checkSecretFingerprint(db, secret, { strict = false, acceptNew = false, now = new Date() } = {}) {
  const fp = createHmac('sha256', secret).update('ciruno-secret-fingerprint-v1').digest('hex');
  return await db.tx(async () => db.asSystem(async () => {
    const row = await db.prepare("SELECT fingerprint FROM server_keys WHERE name = 'secret' FOR UPDATE").get();
    if (!row) { await db.prepare("INSERT INTO server_keys (name, fingerprint, created_at) VALUES ('secret', ?, ?) ON CONFLICT (name) DO NOTHING").run(fp, now.toISOString()); return 'created'; }
    if (row.fingerprint === fp) return 'ok';
    const msg = 'Der Serverschlüssel (SENCON_SECRET bzw. secret.key) passt nicht zu dieser Datenbank. Wurde eine Sicherung ohne den zugehörigen Schlüssel wiederhergestellt? Mit falschem Schlüssel zeigt die App allen Personen ungültige Ticket-Codes und alle Sitzungen enden. Den Schlüssel aus der Sicherung verwenden – oder den Wechsel bewusst mit CIRUNO_ACCEPT_NEW_SECRET=1 bestätigen (siehe docs/architektur/05_BETRIEB_DATENSCHUTZ_TICKETS.md).';
    if (acceptNew) { await db.prepare("UPDATE server_keys SET fingerprint = ?, replaced_at = ? WHERE name = 'secret'").run(fp, now.toISOString()); console.warn('Hinweis: Serverschlüssel gewechselt (CIRUNO_ACCEPT_NEW_SECRET=1).'); return 'replaced'; }
    if (strict) throw new SecretMismatchError(msg);
    console.warn(`Hinweis: ${msg}`);
    return 'mismatch';
  }), { isolation: 'READ COMMITTED' });
}

export function createAuth(db, secret, clock) {
  const hmac = (x) => createHmac('sha256', secret).update(x).digest('hex');
  const nowIso = () => clock().toISOString();
  const plusMin = (m) => new Date(clock().getTime() + m * 60000).toISOString();

  // Öffentliche Spalten eines Kontos. Kontaktangabe, PLZ usw. darf die App-Rolle nicht direkt lesen (Spaltenrechte, Migration 016);
  // sie kommen nur über ciruno_account_private() – für die Person selbst, das Team oder Systemarbeit.
  const PUBLIC_USER = 'u.id, u.first_name, u.role, u.provider_id, u.is_seed, u.created_at';
  const methods = {
    /** Erzeugt einen Code oder meldet, dass zu viele angefordert wurden. */
    async issueCode(contact) {
      const hourAgo = new Date(clock().getTime() - 3600000).toISOString();
      const n = (await db.prepare('SELECT COUNT(*) AS n FROM auth_codes WHERE contact = ? AND created_at > ?').get(contact, hourAgo)).n;
      if (n >= CODES_PER_HOUR) return { error: 'too_many_codes' };
      const code = String(randomInt(0, 1000000)).padStart(6, '0');
      await db.prepare('UPDATE auth_codes SET consumed_at = ? WHERE contact = ? AND consumed_at IS NULL').run(nowIso(), contact);
      await db.prepare('INSERT INTO auth_codes (contact, code_hash, expires_at, created_at) VALUES (?,?,?,?)').run(contact, hmac(`${contact}:${code}`), plusMin(CODE_TTL_MIN), nowIso());
      return { code };
    },

    /** Prüft einen Code. Ergebnis: ok | wrong (mit verbleibenden Versuchen) | expired | locked | none */
    async checkCode(contact, code) {
      return await transaction(db, async () => {
        // Phase 17: Zeile sperren (FOR UPDATE) – gleichzeitige Versuche werden nacheinander gezählt, auch unabhängig von der Isolationsstufe
        const row = await db.prepare('SELECT * FROM auth_codes WHERE contact = ? AND consumed_at IS NULL ORDER BY id DESC LIMIT 1 FOR UPDATE').get(contact);
        if (!row) return { result: 'none' };
        if (row.expires_at < nowIso()) return { result: 'expired' };
        if (row.attempts >= CODE_MAX_ATTEMPTS) return { result: 'locked' };
        const a = Buffer.from(row.code_hash, 'hex'), b = Buffer.from(hmac(`${contact}:${code}`), 'hex');
        if (a.length === b.length && timingSafeEqual(a, b)) {
          await db.prepare('UPDATE auth_codes SET consumed_at = ? WHERE id = ?').run(nowIso(), row.id);
          return { result: 'ok' };
        }
        await db.prepare('UPDATE auth_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
        const left = CODE_MAX_ATTEMPTS - row.attempts - 1;
        return { result: left > 0 ? 'wrong' : 'locked', left };
      });
    },

    async createSignupToken(contact) {
      const token = randomBytes(24).toString('base64url');
      await db.prepare('INSERT INTO signup_tokens (token_hash, contact, expires_at) VALUES (?,?,?)').run(sha(token), contact, plusMin(SIGNUP_TTL_MIN));
      return token;
    },
    /** Löst ein Registrierungs-Token genau einmal ein und liefert die bestätigte Kontaktangabe. */
    async useSignupToken(token) {
      if (typeof token !== 'string' || token.length > 100) return null;
      // Phase 17: in einem Schritt prüfen und verbrauchen – zwei gleichzeitige Einlösungen können nicht beide gelingen
      const row = await db.prepare('UPDATE signup_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at >= ? RETURNING contact').get(nowIso(), sha(token), nowIso());
      return row?.contact || null;
    },

    async createSession(userId) {
      const token = randomBytes(32).toString('base64url');
      await db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(sha(token), userId, nowIso(), new Date(clock().getTime() + SESSION_DAYS * 86400000).toISOString());
      return token;
    },
    async userForToken(token) {
      if (!token) return null;
      return await db.prepare(`SELECT ${PUBLIC_USER} FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha(token), nowIso()) || null;
    },
    async endSession(token) { if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token)); },
    /** Konto zu einer (bestätigten) Kontaktangabe – nur hier, in der Anmeldung */
    async userByContact(contact) {
      return await db.prepare(`SELECT ${PUBLIC_USER} FROM users u WHERE u.id = ciruno_user_by_contact(?)`).get(contact) || null;
    },
  };
  // Anmeldung, Codes, Registrierungs-Token und Sitzungen sind Systemarbeit: Die Tabellen sind außerhalb davon gesperrt
  // (Row-Level Security, Migration 016). Eine einzige, fest gelistete Systemstelle für das ganze Modul.
  const wrapped = Object.fromEntries(Object.entries(methods).map(([k, fn]) => [k, (...a) => db.asSystem(() => fn(...a))]));
  return { ...wrapped, newId: () => randomUUID() };
}

export function parseCookies(header) {
  const out = {};
  for (const part of (header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionCookie(token, { secure, clear = false } = {}) {
  const attrs = [`${COOKIE}=${clear ? '' : token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${clear ? 0 : SESSION_DAYS * 86400}`];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}
