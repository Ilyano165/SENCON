// Modul Pilot (Phase 16): ausgewählte Testpersonen freischalten.
// - Das CIRUNO-Team lädt einzelne E-Mail-Adressen ein (befristet, widerrufbar, einmalig).
// - Neue Konten entstehen im Pilot nur für eingeladene Adressen oder die feste Liste CIRUNO_PILOT_ALLOWLIST.
// - Die Adresse wird durch den Anmeldecode bestätigt; die Einladung wird beim Anlegen des Kontos in derselben
//   Transaktion verbraucht (Datenbankfunktion mit bedingtem UPDATE, Migration 018).
// Die öffentliche Registrierung bleibt zu: Ohne Einladung oder Listeneintrag entsteht kein Konto (403 pilot_closed).
import { randomUUID } from 'node:crypto';
import { isUniqueViolation } from '../db.js';
import { HttpError, bad, str, limiter } from '../http.js';
import { contactType, normalizeContact } from '../../src/data/contact.js';
import { recipientAllowed } from '../delivery.js';

export const INVITE_MAX_DAYS = 30;

export function createPilotGate({ db, config, clock }) {
  const listed = (c) => (config.pilotAllow || []).some((a) => (a.startsWith('@') ? c.endsWith(a) : c === a));
  /** Darf für diese (per Code bestätigte) Adresse ein neues Konto entstehen? */
  async function mayRegister(contact) {
    if (config.operation !== 'pilot') return true;
    const c = String(contact).toLowerCase();
    if (listed(c)) return true;
    if (contactType(c) === 'email' && (await db.prepare('SELECT ciruno_pilot_invite_open(?, ?) AS ok').get(c, clock().toISOString()))?.ok) return true;
    // Nur in der Entwicklung ohne jede Pilot-Angabe offen (Tests, Vorführung). Im Betrieb nie (config.js erzwingt die Angabe).
    return !config.production && !config.pilotInviteOnly && !(config.pilotAllow || []).length;
  }
  /** Ohne Einladung zugelassen (öffentlicher Betrieb, fester Listeneintrag oder offene Entwicklung)? */
  const withoutInvite = (contact) => config.operation !== 'pilot' || listed(String(contact).toLowerCase())
    || (!config.production && !config.pilotInviteOnly && !(config.pilotAllow || []).length);
  /** Nach dem Anlegen des Kontos (Kontext = neues Konto): offene Einladung verbrauchen. Ergebnis: Einladungs-ID oder null. */
  async function consume(userId) {
    if (config.operation !== 'pilot') return null;
    return (await db.prepare('SELECT ciruno_pilot_invite_consume(?, ?) AS id').get(userId, clock().toISOString()))?.id || null;
  }
  return { mayRegister, consume, listed, withoutInvite };
}

const statusOf = (r, nowIso) => (r.revoked_at ? 'revoked' : r.used_at ? 'used' : r.expires_at <= nowIso ? 'expired' : 'open');
export const INVITE_STATUS_LABEL = { open: 'Offen', used: 'Angenommen', revoked: 'Widerrufen', expired: 'Abgelaufen' };

export function registerPilot({ on, db, clock, config, requireTeam, delivery }) {
  const now = () => clock().toISOString();
  const createLimit = limiter(db, 'pilot.invite_create', 200, 24 * 3600 * 1000, 'Heute wurden schon sehr viele Einladungen angelegt. Bitte morgen weitermachen.');
  const iso = (v) => (v instanceof Date ? v.toISOString() : v ? new Date(v).toISOString() : null);
  const dto = (r) => {
    const row = { ...r, created_at: iso(r.created_at), expires_at: iso(r.expires_at), used_at: iso(r.used_at), revoked_at: iso(r.revoked_at) };
    const status = statusOf(row, now());
    return { id: row.id, email: row.email, note: row.note, createdAt: row.created_at, expiresAt: row.expires_at, usedAt: row.used_at,
      revokedAt: row.revoked_at, status, statusLabel: INVITE_STATUS_LABEL[status] };
  };

  on('GET', '/api/team/pilot', async ({ req }) => {
    await requireTeam(req);
    const rows = await db.prepare('SELECT * FROM pilot_invites ORDER BY created_at DESC LIMIT 500').all();
    const invites = rows.map(dto);
    const count = (s) => invites.filter((i) => i.status === s).length;
    return {
      operation: config.operation, allowlist: (config.pilotAllow || []).length, inviteOnly: !!config.pilotInviteOnly,
      openRegistration: config.operation !== 'pilot' || (!config.production && !config.pilotInviteOnly && !(config.pilotAllow || []).length),
      maxDays: INVITE_MAX_DAYS, mailConfigured: delivery.mode !== 'none', mailMode: delivery.mode,
      counts: { open: count('open'), used: count('used'), revoked: count('revoked'), expired: count('expired') }, invites,
    };
  });

  // Phase 17: ohne Anfrage-Transaktion – Einladung zuerst festschreiben, dann die E-Mail verschicken. So kann eine automatische
  // Wiederholung der Transaktion (Serialisierungskonflikt) keine zweite Mail auslösen, und es gibt keine Mail ohne Einladung.
  on('POST', '/api/team/pilot/invites', async ({ req, body }) => {
    const { id, email, expires } = await db.tx(async () => {
    const team = await requireTeam(req);
    const raw = str(body.email, 254);
    const email = normalizeContact(raw);
    if (!email || contactType(raw) !== 'email') throw bad('invalid_email', 'Bitte eine gültige E-Mail-Adresse eingeben.', { email: 'Bitte eine gültige E-Mail-Adresse eingeben.' });
    const days = Number(body.days ?? 14);
    if (!Number.isInteger(days) || days < 1 || days > INVITE_MAX_DAYS) throw bad('invalid_days', `Gültigkeit: 1 bis ${INVITE_MAX_DAYS} Tage.`, { days: `Bitte 1 bis ${INVITE_MAX_DAYS} Tage.` });
    const note = str(body.note || '', 120).trim() || null;
    // Phase 18: In Staging (Empfänger-Freigabe) nur Einladungen, deren Mail auch ankommen darf – keine echten Personen außerhalb des Teams
    if (!recipientAllowed(config, email)) throw bad('recipient_not_allowed', 'In dieser Umgebung dürfen Einladungen nur an freigegebene Team-Adressen gehen (CIRUNO_MAIL_RECIPIENT_ALLOWLIST).', { email: 'Diese Adresse ist in dieser Umgebung nicht freigegeben.' });
    await createLimit(team.id);
    // Besteht schon ein Konto mit dieser Adresse, schadet die Einladung nicht: Die Person meldet sich einfach an.
    const id = randomUUID(); const ts = now();
    const expires = new Date(clock().getTime() + days * 86400000).toISOString();
    try {
      await db.prepare('INSERT INTO pilot_invites (id, email, note, created_by, created_at, expires_at) VALUES (?,?,?,?,?,?)').run(id, email, note, team.id, ts, expires);
    } catch (e) {
      if (isUniqueViolation(e)) throw new HttpError(409, 'invite_exists', 'Für diese Adresse gibt es schon eine offene Einladung. Widerrufen Sie sie zuerst, wenn Sie sie erneuern möchten.');
      throw e;
    }
    return { id, email, expires };
    });
    // Benachrichtigung per E-Mail – nur, was der Versand bestätigt, gilt als verschickt
    let mail = { attempted: false, ok: false };
    if (body.sendMail !== false && delivery.channels?.email) {
      const link = config.publicUrl ? `${config.publicUrl}/#/login` : null;
      const until = new Date(expires).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' });
      const r = await delivery.send({ channel: 'email', to: email, purpose: 'invite', subject: 'Einladung zum CIRUNO-Pilot',
        text: `Guten Tag,\n\nSie sind zum begleiteten Pilot von CIRUNO eingeladen.\n\n${link ? `Registrieren Sie sich unter ${link}` : 'Registrieren Sie sich in CIRUNO'} mit genau dieser E-Mail-Adresse. Die Einladung gilt bis ${until} und nur einmal.\n\nSie haben mit CIRUNO nichts zu tun? Dann ignorieren Sie diese Nachricht; ohne Ihre Anmeldung passiert nichts.` });
      mail = { attempted: true, ok: !!r.ok };
    }
    const invite = await db.tx(async () => { await requireTeam(req); return dto(await db.prepare('SELECT * FROM pilot_invites WHERE id = ?').get(id)); });
    return { invite, mail };
  }, { tx: false });

  on('POST', '/api/team/pilot/invites/:id/revoke', async ({ req, params }) => {
    const team = await requireTeam(req);
    const r = await db.prepare('UPDATE pilot_invites SET revoked_at = ?, revoked_by = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL').run(now(), team.id, params.id);
    if (r.changes !== 1) {
      const row = await db.prepare('SELECT * FROM pilot_invites WHERE id = ?').get(params.id);
      if (!row) throw new HttpError(404, 'not_found', 'Diese Einladung gibt es nicht.');
      throw new HttpError(409, 'not_open', row.used_at ? 'Diese Einladung wurde schon angenommen; das Konto besteht. Sperren Sie es bei Bedarf über die Moderation.' : 'Diese Einladung ist schon widerrufen.');
    }
    return { invite: dto(await db.prepare('SELECT * FROM pilot_invites WHERE id = ?').get(params.id)) };
  });

}
