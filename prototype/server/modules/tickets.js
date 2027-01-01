// Modul Tickets (Phase 11): Ticketarten, Bestellung kostenloser Tickets, digitale Tickets mit QR-Code, Storno, Einlass.
// Es gibt KEINE Zahlungen: Ticketarten haben in dieser Phase immer den Preis 0; kostenpflichtige Veranstaltungen
// bleiben gesperrt (P-04 offen). Grundlage sind die Tabellen aus Migration 004 und 007.
//
// Überbuchungsschutz (in dieser Reihenfolge, jede Stufe für sich ausreichend):
//  1. Bestellung und Einlass laufen in READ COMMITTED mit Zeilensperre auf der Veranstaltung (SELECT … FOR UPDATE):
//     Bestellungen derselben Veranstaltung warten aufeinander und sehen danach den aktuellen Stand.
//  2. Zähler werden nur bedingt erhöht: UPDATE … SET reserved_count = reserved_count + n WHERE reserved_count + sold_count + n <= quota.
//  3. Die Datenbank selbst verbietet reserved_count + sold_count > quota (CHECK aus Migration 004).
// Sperren: Veranstaltungszeile mit FOR NO KEY UPDATE (reiht Bestellung/Storno/Kontingentänderung je Veranstaltung hintereinander),
// NICHT FOR UPDATE – das würde die Fremdschlüssel-Prüfung beim Einlassprotokoll (FOR KEY SHARE) blockieren und zusammen mit der
// Ticketzeilen-Sperre des Einlasses Deadlocks erzeugen (im Belastungstest gefunden: Storno gleichzeitig mit Einlass).
// Doppelter Einlass: bedingtes UPDATE … WHERE status = 'valid' plus eindeutiger Teilindex auf ticket_checkins (admitted).
//
// QR-Code: enthält nur „CIRUNO-T1:<Code>“. Der Code ist eine HMAC über die zufällige Ticket-ID mit einem vom
// Serverschlüssel abgeleiteten Schlüssel; gespeichert wird nur sein SHA-256. Ohne Serverschlüssel lässt sich kein
// gültiger Code erzeugen; eine geänderte sichtbare Ticketnummer ergibt keinen gültigen Code. Gültig ist ein Ticket nur,
// wenn der Server es beim Scan als „gültig“ in der Datenbank findet.
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { splitRight } from './deletions.js';
import { transaction, isUniqueViolation } from '../db.js';
import { HttpError, bad, forbidden, conflict, notFound, str, limiter, RawResponse } from '../http.js';

const sha256 = (t) => createHash('sha256').update(t).digest('hex');
const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O, 1/I – gut vorlesbar
function base32(buf, len) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buf) { value = (value << 8) | byte; bits += 8; while (bits >= 5 && out.length < len) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  return out;
}
const QR_PREFIX = 'CIRUNO-T1:';
/** Eingabe vom Scanner oder von Hand → Code (32 Zeichen) oder null */
export function normalizeCode(raw) {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  let s = raw.trim().toUpperCase();
  if (s.startsWith(QR_PREFIX)) s = s.slice(QR_PREFIX.length);
  s = s.replace(/[\s-]/g, '');
  return new RegExp(`^[${B32}]{32}$`).test(s) ? s : null;
}
export const RESERVE_MINUTES = 10;
export const TYPE_STATUS_LABEL = { draft: 'Entwurf', on_sale: 'Aktiv', paused: 'Pausiert', closed: 'Archiviert' };
export const TICKET_STATUS_LABEL = { valid: 'Gültig', checked_in: 'Eingecheckt', cancelled: 'Storniert', void: 'Ungültig', refunded: 'Erstattet' };
const RESULT_LABEL = { valid: 'Gültig', admitted: 'Eingelassen', already_used: 'Bereits eingecheckt', cancelled: 'Storniert', void: 'Ungültig', invalid: 'Unbekannter Code', wrong_event: 'Andere Veranstaltung' };

export function registerTickets({ on, db, clock, secret, requireUser, currentUser, events, notify, ops = { inc() {} } }) {
  const key = createHmac('sha256', secret).update('ciruno-ticket-code-v1').digest(); // eigener Schlüssel nur für Ticketcodes
  // Version 0 = ursprünglicher Code; nach jeder Übertragung Version +1 → neuer Code, der alte ist ungültig
  const codeFor = (ticketId, version = 0) => base32(createHmac('sha256', key).update(version ? `${ticketId}:${version}` : ticketId).digest(), 32);
  const now = () => clock().toISOString();
  const plusMin = (m) => new Date(clock().getTime() + m * 60000).toISOString();
  const orderLimit = limiter(db, 'tickets.order', 30, 3600 * 1000, 'Sie haben in kurzer Zeit sehr viele Bestellungen begonnen. Bitte warten Sie etwas.');
  const scanLimit = limiter(db, 'tickets.scan', 600, 10 * 60 * 1000, 'Zu viele Prüfungen in kurzer Zeit. Bitte kurz warten.');
  const staffInviteTry = limiter(db, 'tickets.staffInviteTry', 30, 3600 * 1000);
  const name = async (uid) => (uid ? (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || 'gelöschtes Konto' : null);
  const startAt = (row) => { const [y, m, d] = row.rule_first.split('-').map(Number); const [h, mi] = row.rule_time.split(':').map(Number); return new Date(y, m - 1, d, h, mi); };
  const nf = () => new HttpError(404, 'not_found', 'Diese Veranstaltung gibt es nicht oder Sie dürfen sie nicht verwalten.');

  async function log(activityId, action, actor, role, { ticketId = null, orderId = null, reason = null, detail = null } = {}) {
    await db.prepare(`INSERT INTO ticket_log (activity_id, action, ticket_id, order_id, actor_user_id, actor_role, reason, detail, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(activityId, action, ticketId, orderId, actor?.id || null, role, reason, detail ? JSON.stringify(detail) : null, now());
  }

  // ---------- Rechte: nur im Kontext der Veranstaltung ----------
  async function staffRole(row, uid) {
    if (!uid) return null;
    return (await db.prepare('SELECT role FROM event_staff WHERE activity_id = ? AND user_id = ? AND revoked_at IS NULL').get(row.id, uid))?.role || null;
  }
  /**
   * 'organizer' = vollständige Verwaltung der Veranstaltung (wie bisher: Veranstalter, Community-Admins, Organisations-/Gemeinde-Verwaltung)
   * 'admin'     = Veranstaltungsadministration (Ticketarten, Teilnehmerliste, Storno, Einlass)
   * 'checkin'   = Einlasskraft (nur prüfen und einlassen)
   * Community- oder Organisationsrollen allein geben KEINE Einlassrechte; sie wirken nur, wenn sie schon heute die Veranstaltung voll verwalten.
   */
  async function ticketRole(u, row) {
    if (!u || !row) return null;
    if (await events.manageRole(u, row) === 'full') return 'organizer';
    return await staffRole(row, u.id);
  }
  async function need(req, id, allowed) {
    const u = await requireUser(req);
    const row = await events.getEvent(id);
    const role = await ticketRole(u, row);
    if (!row || !role || !allowed.includes(role)) throw nf();
    await db.grantEvent(row.id); // erst nach der Rollenprüfung: Ticketdaten dieser Veranstaltung werden für diese Anfrage sichtbar (RLS)
    return { u, row, role };
  }
  const actorRole = (role) => (role === 'organizer' ? 'organizer' : 'event_admin');

  // ---------- Kennzahlen ----------
  async function typeRows(activityId) {
    return await db.prepare('SELECT * FROM ticket_types WHERE activity_id = ? ORDER BY sort, created_at, id').all(activityId);
  }
  /** Grenze je Person: gehaltene UND selbst bestellte (auch weitergegebene) Tickets zählen – Weitergeben öffnet kein Hamstern.
   *  Nur eine Zahl; weitergegebene Tickets sind für die Person per RLS unsichtbar, daher als Systemabfrage. */
  async function heldOrBought(typeId, uid) {
    return (await db.asSystem(() => db.prepare(`SELECT COUNT(*) AS n FROM tickets t JOIN ticket_orders o ON o.id = t.order_id
      WHERE t.ticket_type_id = ? AND t.status IN ('valid', 'checked_in') AND (t.holder_user_id = ? OR o.buyer_user_id = ?)`).get(typeId, uid, uid))).n;
  }
  /** Offene Weitergabe-Angebote beenden (Ticket storniert, Veranstaltung abgesagt, Weitergabe abgeschaltet). Systemarbeit: betrifft fremde Angebote. */
  async function closeOffers({ typeId = null, ticketId = null, activityId = null }, status = 'cancelled') {
    const where = typeId ? 'ticket_id IN (SELECT id FROM tickets WHERE ticket_type_id = ?)' : ticketId ? 'ticket_id = ?' : 'activity_id = ?';
    return (await db.asSystem(() => db.prepare(`UPDATE ticket_transfers SET status = ?, decided_at = ? WHERE status = 'open' AND ${where} RETURNING id`).all(status, now(), typeId || ticketId || activityId))).length;
  }
  async function usesTickets(activityId) { return !!await db.prepare('SELECT 1 FROM ticket_types WHERE activity_id = ?').get(activityId); }
  async function issuedSeats(activityId) {
    // Nur eine Zahl, für alle sichtbar (freie Plätze): als Systemabfrage über alle Ticketzeilen
    return (await db.asSystem(() => db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE activity_id = ? AND status IN ('valid', 'checked_in')").get(activityId))).n;
  }
  /** Ausgegebene Tickets für viele Veranstaltungen auf einmal (Listen): Map activity_id → Anzahl */
  async function issuedSeatsMany(ids) {
    if (!ids.length) return new Map();
    return new Map((await db.asSystem(() => db.prepare("SELECT activity_id, COUNT(*) AS n FROM tickets WHERE activity_id = ANY(?::text[]) AND status IN ('valid', 'checked_in') GROUP BY activity_id").all(ids)))
      .map((r) => [r.activity_id, r.n]));
  }
  function saleState(t, row) {
    const n = clock();
    if (t.status !== 'on_sale') return { open: false, reason: t.status === 'paused' ? 'pausiert' : t.status === 'closed' ? 'beendet' : 'noch nicht freigegeben' };
    if (t.sales_start && new Date(t.sales_start) > n) return { open: false, reason: `ab ${new Date(t.sales_start).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })} Uhr` };
    if (t.sales_end && new Date(t.sales_end) <= n) return { open: false, reason: 'Verkaufszeitraum vorbei' };
    if (row.rule_first && row.rule_time && startAt(row) <= n) return { open: false, reason: 'Veranstaltung hat begonnen' };
    return { open: true };
  }
  const left = (t) => Math.max(0, t.quota - t.reserved_count - t.sold_count);

  /** Für die öffentliche Veranstaltungsseite (in den Event-DTO eingebaut) */
  async function publicInfo(row, u) {
    const types = (await typeRows(row.id)).filter((t) => t.status === 'on_sale' || t.status === 'paused');
    if (!types.length && !await usesTickets(row.id)) return null;
    const mine = u ? await db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE activity_id = ? AND holder_user_id = ? AND status IN ('valid', 'checked_in')").get(row.id, u.id) : { n: 0 };
    const seatsLeft = row.seats ? Math.max(0, row.seats - await issuedSeats(row.id) - (await db.prepare('SELECT COALESCE(SUM(reserved_count), 0) AS n FROM ticket_types WHERE activity_id = ?').get(row.id)).n) : null;
    return {
      enabled: true, myTickets: mine.n, seatsLeft,
      types: types.map((t) => { const s = saleState(t, row); return { id: t.id, name: t.name, description: t.description, priceCents: 0, left: seatsLeft === null ? left(t) : Math.min(left(t), seatsLeft), perOrderMax: t.per_order_max, onSale: s.open, note: s.open ? null : s.reason }; }),
    };
  }

  // ---------- Reservierungen verfallen lassen ----------
  /**
   * Veranstaltungszeile sperren (FOR NO KEY UPDATE, s. o.). Eine Zeilensperre prüft in PostgreSQL auch die
   * Schreib-Richtlinie (Migration 012); Käufer/innen und Einlasskräfte dürfen die Veranstaltung aber nicht ändern.
   * Die Sperre dient nur der Reihenfolge, der Zugriff wurde vorher im Code geprüft – daher als Systemarbeit.
   */
  const lockEvent = (id) => db.asSystem(() => db.prepare('SELECT * FROM activities WHERE id = ? FOR NO KEY UPDATE').get(id));
  async function expireReservations(activityId = null) {
    return await db.asSystem(() => expireNow(activityId));
  }
  async function expireNow(activityId) {
    const rows = await db.prepare(`SELECT id, activity_id FROM ticket_orders WHERE status = 'reserved' AND reserved_until <= ? ${activityId ? 'AND activity_id = ?' : ''} FOR UPDATE SKIP LOCKED`)
      .all(...(activityId ? [now(), activityId] : [now()]));
    for (const o of rows) await releaseOrder(o, 'expired', null, 'system');
    if (rows.length) ops.inc('tickets.reservation_expired', rows.length);
    return rows.length;
  }
  async function releaseOrder(o, to, actor, role) {
    const items = await db.prepare('SELECT ticket_type_id, quantity FROM ticket_order_items WHERE order_id = ?').all(o.id);
    for (const it of items) await db.prepare('UPDATE ticket_types SET reserved_count = reserved_count - ?, updated_at = ? WHERE id = ?').run(it.quantity, now(), it.ticket_type_id);
    await db.prepare("UPDATE ticket_orders SET status = ?, updated_at = ?, reserved_until = NULL, cancelled_at = ? WHERE id = ? AND status = 'reserved'").run(to, now(), now(), o.id);
    await log(o.activity_id, to === 'expired' ? 'order_expired' : 'order_released', actor, role, { orderId: o.id });
    if (to !== 'expired') ops.inc('tickets.order_released'); // abgebrochene Bestellung (Reservierung zurückgegeben)
  }

  // ================================================================ Verwaltung: Ticketarten
  function readType(b, { existing = null, row }) {
    const errors = {};
    const v = {
      name: str(b.name, 80), description: str(b.description, 300),
      quota: Number(b.quota), perOrderMax: b.perOrderMax === undefined || b.perOrderMax === '' ? 4 : Number(b.perOrderMax),
      salesStart: b.salesStart ? String(b.salesStart) : null, salesEnd: b.salesEnd ? String(b.salesEnd) : null,
      transferable: b.transferable === true,
    };
    if (v.name.length < 2) errors.name = 'Bitte geben Sie einen Namen ein, z. B. „Eintritt“ oder „Ermäßigt“.';
    if (!Number.isInteger(v.quota) || v.quota < 1 || v.quota > 100000) errors.quota = 'Bitte geben Sie an, wie viele Tickets es geben soll (1 bis 100 000).';
    else if (existing && v.quota < existing.reserved_count + existing.sold_count) errors.quota = `Es sind schon ${existing.reserved_count + existing.sold_count} Tickets ausgegeben oder reserviert. Weniger geht nicht.`;
    if (!Number.isInteger(v.perOrderMax) || v.perOrderMax < 1 || v.perOrderMax > 10) errors.perOrderMax = 'Pro Person sind 1 bis 10 Tickets möglich.';
    for (const k of ['salesStart', 'salesEnd']) if (v[k] && Number.isNaN(Date.parse(v[k]))) errors[k] = 'Bitte ein gültiges Datum mit Uhrzeit angeben.';
    if (!errors.salesStart && !errors.salesEnd && v.salesStart && v.salesEnd && Date.parse(v.salesStart) >= Date.parse(v.salesEnd)) errors.salesEnd = 'Das Verkaufsende muss nach dem Verkaufsbeginn liegen.';
    if (!errors.salesEnd && v.salesEnd && row.rule_first && row.rule_time && Date.parse(v.salesEnd) > startAt(row).getTime()) errors.salesEnd = 'Der Verkauf endet spätestens mit Beginn der Veranstaltung.';
    if (b.priceCents !== undefined && Number(b.priceCents) !== 0) errors.priceCents = 'Kostenpflichtige Tickets sind noch nicht freigeschaltet.';
    if (Object.keys(errors).length) throw bad('invalid_ticket_type', 'Bitte prüfen Sie die markierten Angaben.', errors);
    return { ...v, salesStart: v.salesStart ? new Date(v.salesStart).toISOString() : null, salesEnd: v.salesEnd ? new Date(v.salesEnd).toISOString() : null };
  }
  async function checkEventForTypes(row) {
    if (row.pricing === 'paid') throw conflict('payments_disabled', 'Kostenpflichtige Tickets sind noch nicht freigeschaltet. Kostenlose Tickets gibt es nur für kostenlose Veranstaltungen.');
    if (!['draft', 'changes_requested', 'submitted', 'in_review', 'approved', 'published'].includes(row.status)) throw conflict('event_closed', 'Für diese Veranstaltung lassen sich keine Tickets mehr einrichten.');
    if (Number((await db.prepare('SELECT active FROM ciruno_booking_stats(ARRAY[?]::text[])').get(row.id))?.active || 0) > 0) throw conflict('has_bookings', 'Für diese Veranstaltung gibt es schon Anmeldungen ohne Ticket. Tickets lassen sich nur einrichten, solange niemand angemeldet ist.');
  }
  async function checkSeatsCap(row, typeId, quota) {
    if (!row.seats) return;
    const others = (await db.prepare("SELECT COALESCE(SUM(quota), 0) AS n FROM ticket_types WHERE activity_id = ? AND status <> 'closed' AND id <> ?").get(row.id, typeId || '')).n;
    if (others + quota > row.seats) throw bad('invalid_ticket_type', 'Bitte prüfen Sie die markierten Angaben.', { quota: `Die Veranstaltung hat ${row.seats} Plätze. Zusammen mit den anderen Ticketarten wären es ${others + quota}. Möglich sind hier noch höchstens ${Math.max(0, row.seats - others)}.` });
  }
  const typeDto = (t) => ({ id: t.id, name: t.name, description: t.description, quota: t.quota, reserved: t.reserved_count, issued: t.sold_count, left: left(t),
    perOrderMax: t.per_order_max, salesStart: t.sales_start, salesEnd: t.sales_end, status: t.status, statusLabel: TYPE_STATUS_LABEL[t.status], priceCents: t.price_cents, transferable: !!t.transferable });

  on('POST', '/api/events/:id/ticket-types', async ({ req, params, body }) => {
    const { u, row, role } = await need(req, params.id, ['organizer', 'admin']);
    return await transaction(db, async () => {
      await lockEvent(row.id);
      await checkEventForTypes(row);
      if ((await typeRows(row.id)).length >= 10) throw conflict('too_many', 'Höchstens 10 Ticketarten je Veranstaltung.');
      const v = readType(body, { row });
      await checkSeatsCap(row, null, v.quota);
      const id = `tt-${randomUUID().slice(0, 10)}`; const ts = now();
      const sort = (await db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM ticket_types WHERE activity_id = ?').get(row.id)).n;
      await db.prepare(`INSERT INTO ticket_types (id, activity_id, name, description, price_cents, quota, per_order_max, sales_start, sales_end, status, sort, created_by, created_at, updated_at, transferable)
        VALUES (?,?,?,?,0,?,?,?,?,?,?,?,?,?,?)`).run(id, row.id, v.name, v.description, v.quota, v.perOrderMax, v.salesStart, v.salesEnd, body.status === 'on_sale' ? 'on_sale' : 'draft', sort, u.id, ts, ts, v.transferable);
      await log(row.id, 'type_created', u, actorRole(role), { detail: { typeId: id, name: v.name, quota: v.quota } });
      return { type: typeDto(await db.prepare('SELECT * FROM ticket_types WHERE id = ?').get(id)) };
    });
  }, { isolation: 'READ COMMITTED' });

  on('PUT', '/api/events/:id/ticket-types/:tid', async ({ req, params, body }) => {
    const { u, row, role } = await need(req, params.id, ['organizer', 'admin']);
    return await transaction(db, async () => {
      await lockEvent(row.id);
      const t = await db.prepare('SELECT * FROM ticket_types WHERE id = ? AND activity_id = ?').get(params.tid, row.id);
      if (!t) throw notFound('Diese Ticketart gibt es nicht.');
      if (t.status === 'closed') throw conflict('closed', 'Archivierte Ticketarten lassen sich nicht mehr ändern.');
      const v = readType(body, { existing: t, row });
      await checkSeatsCap(row, t.id, v.quota);
      await db.prepare('UPDATE ticket_types SET name = ?, description = ?, quota = ?, per_order_max = ?, sales_start = ?, sales_end = ?, transferable = ?, updated_at = ? WHERE id = ?')
        .run(v.name, v.description, v.quota, v.perOrderMax, v.salesStart, v.salesEnd, v.transferable, now(), t.id);
      // Weitergabe abgeschaltet: offene Angebote dieser Ticketart enden sofort
      if (t.transferable && !v.transferable) await closeOffers({ typeId: t.id }, 'cancelled');
      await log(row.id, 'type_updated', u, actorRole(role), { detail: { typeId: t.id, name: v.name, quota: [t.quota, v.quota], transferable: v.transferable } });
      return { type: typeDto(await db.prepare('SELECT * FROM ticket_types WHERE id = ?').get(t.id)) };
    });
  }, { isolation: 'READ COMMITTED' });

  on('POST', '/api/events/:id/ticket-types/:tid/status', async ({ req, params, body }) => {
    const { u, row, role } = await need(req, params.id, ['organizer', 'admin']);
    const to = body.status;
    if (!['on_sale', 'paused', 'closed'].includes(to)) throw bad('invalid_status', 'Unbekannter Status.');
    return await transaction(db, async () => {
      await lockEvent(row.id);
      const t = await db.prepare('SELECT * FROM ticket_types WHERE id = ? AND activity_id = ?').get(params.tid, row.id);
      if (!t) throw notFound('Diese Ticketart gibt es nicht.');
      if (t.status === 'closed') throw conflict('closed', 'Archivierte Ticketarten bleiben archiviert. Legen Sie bei Bedarf eine neue an.');
      if (to === 'on_sale') await checkEventForTypes(row);
      await db.prepare('UPDATE ticket_types SET status = ?, updated_at = ? WHERE id = ?').run(to, now(), t.id);
      await log(row.id, 'type_status', u, actorRole(role), { detail: { typeId: t.id, from: t.status, to } });
      return { type: typeDto(await db.prepare('SELECT * FROM ticket_types WHERE id = ?').get(t.id)) };
    });
  }, { isolation: 'READ COMMITTED' });

  // ---------- Übersicht für die Verwaltung ----------
  on('GET', '/api/events/:id/tickets/admin', async ({ req, params }) => {
    const { row, role } = await need(req, params.id, ['organizer', 'admin']);
    await expireReservations(row.id);
    const types = await typeRows(row.id);
    const c = await db.prepare(`SELECT COUNT(*) FILTER (WHERE status IN ('valid', 'checked_in')) AS issued, COUNT(*) FILTER (WHERE status = 'checked_in') AS checked_in,
      COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled, COUNT(*) FILTER (WHERE status = 'void') AS voided FROM tickets WHERE activity_id = ?`).get(row.id);
    const quota = types.filter((t) => t.status !== 'closed').reduce((s, t) => s + t.quota, 0);
    const reserved = types.reduce((s, t) => s + t.reserved_count, 0);
    const staff = role === 'organizer' ? await Promise.all((await db.prepare('SELECT * FROM event_staff WHERE activity_id = ? ORDER BY created_at, id').all(row.id))
      .map(async (s) => ({ userId: s.user_id, name: await name(s.user_id), role: s.role, since: s.created_at, removedAt: s.revoked_at }))) : null;
    const invites = role === 'organizer' ? (await db.prepare('SELECT * FROM event_staff_invites WHERE activity_id = ? ORDER BY created_at DESC').all(row.id))
      .map((i) => ({ id: i.id, role: i.role, label: i.label, uses: i.uses, maxUses: i.max_uses, expiresAt: i.expires_at, revoked: !!i.revoked_at, active: !i.revoked_at && i.uses < i.max_uses && new Date(i.expires_at) > clock() })) : null;
    let blocker = null;
    try { await checkEventForTypes(row); } catch (e) { blocker = e.message; }
    return {
      role, canManageStaff: role === 'organizer', canCreateTypes: !blocker, blocker, seats: row.seats,
      totals: { quota, issued: c.issued, available: Math.max(0, quota - c.issued - reserved), reserved, cancelled: c.cancelled, voided: c.voided, checkedIn: c.checked_in, notYet: c.issued - c.checked_in },
      types: types.map(typeDto), staff, invites,
    };
  });

  // Teilnehmerliste: nur Veranstaltungsverwaltung und -administration; Einlasskräfte sehen keine Liste
  on('GET', '/api/events/:id/attendees', async ({ req, params }) => {
    const { row } = await need(req, params.id, ['organizer', 'admin']);
    const rows = await db.prepare(`SELECT t.id, t.status, t.order_id, t.issued_at, t.checked_in_at, t.cancelled_at, t.cancel_reason, ty.name AS type_name, p.display_name
      FROM tickets t JOIN ticket_types ty ON ty.id = t.ticket_type_id LEFT JOIN user_profiles p ON p.user_id = t.holder_user_id
      WHERE t.activity_id = ? ORDER BY t.status = 'cancelled', t.status = 'void', p.display_name, t.issued_at, t.id`).all(row.id);
    return { attendees: rows.map((r) => ({ ticketId: r.id, number: shortNo(r.id), name: r.display_name || 'gelöschtes Konto', type: r.type_name, status: r.status, statusLabel: TICKET_STATUS_LABEL[r.status],
      orderId: r.order_id, issuedAt: r.issued_at, checkedInAt: r.checked_in_at, cancelledAt: r.cancelled_at, cancelReason: r.cancel_reason })) };
  });

  // Storno durch die Veranstaltung (mit Begründung, die die Person sieht)
  on('POST', '/api/events/:id/tickets/:tkid/cancel', async ({ req, params, body }) => {
    const { u, row, role } = await need(req, params.id, ['organizer', 'admin']);
    const reason = str(body.reason, 300);
    if (reason.length < 5) throw bad('reason_required', 'Bitte geben Sie eine Begründung an (mindestens 5 Zeichen). Die Person sieht sie.', { reason: 'Bitte geben Sie eine Begründung an (mindestens 5 Zeichen).' });
    return await transaction(db, async () => {
      const t = await cancelTicket(params.tkid, row.id, u, actorRole(role), reason);
      await notify([t.holder_user_id], 'ticket', `Ticket storniert: ${row.title}`, `Die Veranstaltung hat Ihr Ticket storniert.\nBegründung: ${reason}`, `#/tickets/${t.id}`);
      return { ok: true };
    });
  }, { isolation: 'READ COMMITTED' });

  async function cancelTicket(ticketId, activityId, actor, role, reason) {
    await lockEvent(activityId);
    const t = await db.prepare('SELECT * FROM tickets WHERE id = ? AND activity_id = ? FOR UPDATE').get(ticketId, activityId);
    if (!t) throw notFound('Dieses Ticket gibt es nicht.');
    if (t.status === 'checked_in') throw conflict('checked_in', 'Dieses Ticket wurde schon beim Einlass verwendet und kann nicht storniert werden.');
    if (t.status !== 'valid') throw conflict('not_valid', 'Dieses Ticket ist schon storniert oder ungültig.');
    // Phase 22: Stornierung wiederherstellungsfest (eine alte Sicherung darf das Ticket nicht wieder gültig machen)
    if (deletions) await deletions.moderated('ticketcancel', t.id, role);
    await db.prepare("UPDATE tickets SET status = 'cancelled', cancelled_at = ?, cancelled_by = ?, cancel_reason = ? WHERE id = ? AND status = 'valid'").run(now(), actor?.id || null, reason, t.id);
    await db.prepare('UPDATE ticket_types SET sold_count = sold_count - 1, updated_at = ? WHERE id = ?').run(now(), t.ticket_type_id);
    const open = (await db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE order_id = ? AND status IN ('valid', 'checked_in')").get(t.order_id)).n;
    if (!open) await db.prepare("UPDATE ticket_orders SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ? AND status = 'confirmed'").run(now(), now(), t.order_id);
    await closeOffers({ ticketId: t.id }, 'cancelled');
    await log(activityId, 'ticket_cancelled', actor, role, { ticketId: t.id, orderId: t.order_id, reason });
    return t;
  }

  // ================================================================ Bestellung
  const shortNo = (id) => id.slice(-6).toUpperCase();
  async function orderDto(o) {
    const items = await db.prepare('SELECT i.ticket_type_id, i.quantity, t.name FROM ticket_order_items i JOIN ticket_types t ON t.id = i.ticket_type_id WHERE i.order_id = ? ORDER BY i.id').all(o.id);
    const tickets = o.status === 'confirmed' || o.status === 'cancelled' ? (await db.prepare('SELECT id FROM tickets WHERE order_id = ? ORDER BY issued_at, id').all(o.id)).map((t) => t.id) : [];
    return { id: o.id, status: o.status, reservedUntil: o.reserved_until, totalCents: o.total_cents, items: items.map((i) => ({ typeId: i.ticket_type_id, name: i.name, quantity: i.quantity })), tickets, activityId: o.activity_id };
  }

  // Schritt 4 „Bestellung prüfen“: Tickets werden für 10 Minuten zurückgelegt (Kontingent ist reserviert)
  on('POST', '/api/events/:id/ticket-orders', async ({ req, params, body }) => {
    const u = await requireUser(req);
    const idem = str(body.idempotencyKey, 128);
    if (idem.length < 16) throw bad('idempotency_key', 'Technischer Fehler: Die Anfrage hat keine Kennung. Bitte laden Sie die Seite neu.');
    const items = Array.isArray(body.items) ? body.items.slice(0, 10).map((i) => ({ typeId: str(i?.typeId, 40), quantity: Number(i?.quantity) })).filter((i) => i.quantity !== 0) : [];
    if (!items.length || items.some((i) => !i.typeId || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 10) || new Set(items.map((i) => i.typeId)).size !== items.length) {
      throw bad('invalid_order', 'Bitte wählen Sie mindestens ein Ticket aus.', { items: 'Bitte wählen Sie mindestens ein Ticket aus.' });
    }
    const requestSha = sha256(JSON.stringify({ e: params.id, items: [...items].sort((a, b) => a.typeId.localeCompare(b.typeId)) }));
    // Gleiche Kennung (Doppelklick, erneutes Absenden, Wiederholung nach Netzfehler) → dieselbe Antwort, nichts doppelt
    const ins = await db.prepare(`INSERT INTO idempotency_keys (scope, user_id, key, request_sha256, status, created_at, expires_at) VALUES ('ticket_order.reserve', ?, ?, ?, 'in_progress', ?, ?)
      ON CONFLICT DO NOTHING`).run(u.id, idem, requestSha, now(), plusMin(24 * 60));
    if (!ins.changes) {
      const k = await db.prepare("SELECT * FROM idempotency_keys WHERE scope = 'ticket_order.reserve' AND user_id = ? AND key = ?").get(u.id, idem);
      if (k.request_sha256 !== requestSha) throw conflict('idempotency_mismatch', 'Diese Bestellung wurde schon mit anderen Angaben begonnen. Bitte laden Sie die Seite neu.');
      if (k.status === 'done') {
        if (k.response_status >= 400) throw new HttpError(k.response_status, k.response_body.code, k.response_body.message, k.response_body.fields);
        const o = await db.prepare('SELECT * FROM ticket_orders WHERE id = ?').get(k.response_body.orderId);
        return { order: await orderDto(o), repeated: true };
      }
      throw conflict('in_progress', 'Ihre Bestellung wird gerade bearbeitet.');
    }
    const finish = async (status, bodyJson) => { await db.prepare("UPDATE idempotency_keys SET status = 'done', response_status = ?, response_body = ? WHERE scope = 'ticket_order.reserve' AND user_id = ? AND key = ?").run(status, JSON.stringify(bodyJson), u.id, idem); };
    try {
      const out = await transaction(db, async () => {
        await orderLimit(u.id);
        const ctx = await events.access(req, params.id).catch(() => null);
        if (!ctx) throw new HttpError(404, 'not_found', 'Diese Veranstaltung gibt es nicht oder sie ist nicht sichtbar.');
        // Ab hier warten Bestellungen derselben Veranstaltung aufeinander
        const row = await lockEvent(ctx.row.id);
        if (!['guest', 'manage', 'staff'].includes(ctx.level) || row.status !== 'published') throw conflict('not_open', 'Für diese Veranstaltung gibt es gerade keine Tickets.');
        if (row.pricing === 'paid') throw conflict('payments_disabled', 'Kostenpflichtige Tickets sind noch nicht freigeschaltet.');
        await expireReservations(row.id);
        // Eine offene Reservierung derselben Person für diese Veranstaltung wird ersetzt (nicht doppelt Kontingent blockieren)
        for (const o of await db.prepare("SELECT id, activity_id FROM ticket_orders WHERE activity_id = ? AND buyer_user_id = ? AND status = 'reserved'").all(row.id, u.id)) await releaseOrder(o, 'cancelled', u, 'holder');
        const total = items.reduce((s, i) => s + i.quantity, 0);
        if (row.seats) {
          const held = (await db.prepare('SELECT COALESCE(SUM(reserved_count + sold_count), 0) AS n FROM ticket_types WHERE activity_id = ?').get(row.id)).n;
          if (held + total > row.seats) throw conflict('sold_out', held >= row.seats ? 'Leider sind alle Tickets vergeben.' : `Es sind nur noch ${row.seats - held} Tickets frei.`);
        }
        const orderId = `CIR-${base32(randomBytes(8), 8)}`; const ts = now();
        await db.prepare(`INSERT INTO ticket_orders (id, buyer_user_id, activity_id, idempotency_key, status, subtotal_cents, service_fee_cents, total_cents, reserved_until, created_at, updated_at)
          VALUES (?,?,?,?, 'reserved', 0, 0, 0, ?, ?, ?)`).run(orderId, u.id, row.id, `${u.id}:${idem}`, plusMin(RESERVE_MINUTES), ts, ts);
        for (const it of items) {
          const t = await db.prepare('SELECT * FROM ticket_types WHERE id = ? AND activity_id = ?').get(it.typeId, row.id);
          if (!t) throw bad('invalid_order', 'Diese Ticketart gibt es nicht.', { items: 'Diese Ticketart gibt es nicht.' });
          const s = saleState(t, row);
          if (!s.open) throw conflict('not_on_sale', `„${t.name}“: ${s.reason}.`);
          if (t.price_cents !== 0) throw conflict('payments_disabled', 'Kostenpflichtige Tickets sind noch nicht freigeschaltet.');
          // Grenze je Person über alle Bestellungen (gegen Hamstern), dann bedingt zurücklegen
          const already = await heldOrBought(t.id, u.id);
          if (already + it.quantity > t.per_order_max) throw conflict('per_person', already ? `Von „${t.name}“ haben Sie schon ${already}. Pro Person sind höchstens ${t.per_order_max} möglich.` : `Von „${t.name}“ sind pro Person höchstens ${t.per_order_max} möglich.`);
          const r = await db.prepare(`UPDATE ticket_types SET reserved_count = reserved_count + ?, updated_at = ?
            WHERE id = ? AND status = 'on_sale' AND quota IS NOT NULL AND reserved_count + sold_count + ? <= quota`).run(it.quantity, ts, t.id, it.quantity);
          if (!r.changes) { const l = left(t); throw conflict('sold_out', l ? `Von „${t.name}“ sind nur noch ${l} frei.` : `„${t.name}“ ist ausverkauft.`); }
          await db.prepare('INSERT INTO ticket_order_items (order_id, ticket_type_id, quantity, unit_price_cents, line_total_cents) VALUES (?,?,?,0,0)').run(orderId, t.id, it.quantity);
        }
        await log(row.id, 'order_reserved', u, 'holder', { orderId, detail: { items } });
        ops.inc('tickets.order_reserved');
        return { order: await orderDto(await db.prepare('SELECT * FROM ticket_orders WHERE id = ?').get(orderId)) };
      });
      await finish(200, { orderId: out.order.id });
      return out;
    } catch (e) {
      if (e instanceof HttpError) await finish(e.status, { code: e.code, message: e.message, fields: e.fields || null });
      throw e;
    }
  }, { isolation: 'READ COMMITTED' });

  async function ownOrder(req, id) {
    const u = await requireUser(req);
    const o = await db.prepare('SELECT * FROM ticket_orders WHERE id = ? AND buyer_user_id = ?').get(str(id, 40), u.id);
    if (!o) throw notFound('Diese Bestellung gibt es nicht.');
    return { u, o };
  }
  on('GET', '/api/ticket-orders/:id', async ({ req, params }) => {
    const { o } = await ownOrder(req, params.id);
    return { order: await orderDto(o) };
  });

  // Schritt 5 „Verbindlich bestellen“: aus der Reservierung werden Tickets. Wiederholbar ohne Doppelung.
  on('POST', '/api/ticket-orders/:id/confirm', async ({ req, params }) => {
    const { u, o: first } = await ownOrder(req, params.id);
    return await transaction(db, async () => {
      const row = await lockEvent(first.activity_id);
      const o = await db.prepare('SELECT * FROM ticket_orders WHERE id = ? FOR UPDATE').get(first.id);
      if (o.status === 'confirmed') return { order: await orderDto(o), repeated: true };
      if (o.status === 'reserved' && new Date(o.reserved_until) <= clock()) await releaseOrder(o, 'expired', null, 'system');
      const cur = await db.prepare('SELECT * FROM ticket_orders WHERE id = ?').get(o.id);
      if (cur.status === 'expired') throw conflict('expired', `Die Reservierung ist abgelaufen (${RESERVE_MINUTES} Minuten). Bitte wählen Sie die Tickets noch einmal.`);
      if (cur.status !== 'reserved') throw conflict('not_reserved', 'Diese Bestellung ist nicht mehr offen.');
      if (row.status !== 'published' || startAt(row) <= clock()) { await releaseOrder(cur, 'cancelled', null, 'system'); throw conflict('not_open', 'Für diese Veranstaltung gibt es keine Tickets mehr.'); }
      const ts = now(); const issued = [];
      for (const it of await db.prepare('SELECT * FROM ticket_order_items WHERE order_id = ? ORDER BY id').all(o.id)) {
        // Reservierung → ausgegeben (Summe bleibt gleich, die Obergrenze kann dadurch nicht überschritten werden)
        await db.prepare('UPDATE ticket_types SET reserved_count = reserved_count - ?, sold_count = sold_count + ?, updated_at = ? WHERE id = ?').run(it.quantity, it.quantity, ts, it.ticket_type_id);
        for (let n = 0; n < it.quantity; n++) {
          const id = `t-${randomBytes(10).toString('hex')}`;
          await db.prepare(`INSERT INTO tickets (id, order_id, order_item_id, ticket_type_id, activity_id, holder_user_id, token_hash, status, issued_at) VALUES (?,?,?,?,?,?,?, 'valid', ?)`)
            .run(id, o.id, it.id, it.ticket_type_id, o.activity_id, u.id, sha256(codeFor(id)), ts);
          issued.push(id);
        }
      }
      await db.prepare("UPDATE ticket_orders SET status = 'confirmed', confirmed_at = ?, reserved_until = NULL, updated_at = ? WHERE id = ?").run(ts, ts, o.id);
      await log(o.activity_id, 'order_confirmed', u, 'holder', { orderId: o.id, detail: { tickets: issued.length } });
      ops.inc('tickets.order_confirmed');
      await notify([u.id], 'ticket', `Ihre Tickets: ${row.title}`, `Bestellung ${o.id}: ${issued.length} kostenlose${issued.length === 1 ? 's Ticket' : ' Tickets'}. Sie finden ${issued.length === 1 ? 'es' : 'sie'} unter „Meine Tickets“.`, issued.length === 1 ? `#/tickets/${issued[0]}` : '#/tickets');
      return { order: await orderDto(await db.prepare('SELECT * FROM ticket_orders WHERE id = ?').get(o.id)) };
    });
  }, { isolation: 'READ COMMITTED' });

  on('POST', '/api/ticket-orders/:id/release', async ({ req, params }) => {
    const { u, o } = await ownOrder(req, params.id);
    return await transaction(db, async () => {
      await lockEvent(o.activity_id);
      const cur = await db.prepare('SELECT * FROM ticket_orders WHERE id = ? FOR UPDATE').get(o.id);
      if (cur.status === 'reserved') await releaseOrder(cur, 'cancelled', u, 'holder');
      return { ok: true };
    });
  }, { isolation: 'READ COMMITTED' });

  // ================================================================ Meine Tickets
  async function ticketDto(t, { withCode = false, pre = null } = {}) {
    // pre: vorab gesammelt geladene Veranstaltungen, Ticketarten und offene Angebote (Listen; vermeidet 3 Abfragen je Ticket)
    const ev = pre ? pre.events.get(t.activity_id) : await events.getEvent(t.activity_id);
    const d = ev ? JSON.parse(ev.details) : {};
    const type = pre ? pre.types.get(t.ticket_type_id) : await db.prepare('SELECT name, description, transferable FROM ticket_types WHERE id = ?').get(t.ticket_type_id);
    const showAddress = ev && (ev.visibility !== 'invite' || t.status !== 'cancelled');
    const out = {
      id: t.id, number: shortNo(t.id), orderId: t.order_id, status: t.status, statusLabel: TICKET_STATUS_LABEL[t.status], type: type?.name, typeDescription: type?.description,
      issuedAt: t.issued_at, checkedInAt: t.checked_in_at, cancelledAt: t.cancelled_at, cancelReason: t.cancel_reason, cancelledByOrganizer: !!t.cancelled_by && t.cancelled_by !== t.holder_user_id,
      event: ev ? { id: ev.id, title: ev.title, date: ev.rule_first, start: ev.rule_time, end: d.end || '', status: ev.status, cover: d.cover || null,
        place: { name: d.place?.name || '', district: d.place?.district || '', address: showAddress ? d.place?.address || '' : '' } } : null,
      past: ev ? startAt(ev) < new Date(clock().getTime() - 6 * 3600 * 1000) : true,
      canCancel: t.status === 'valid' && !!ev && ev.status === 'published' && startAt(ev) > clock(),
    };
    // Weitergabe: nur wenn die Ticketart es erlaubt; ein offenes Angebot sieht nur die abgebende Person (RLS)
    const offer = t.status !== 'valid' ? null : pre ? pre.offers.get(t.id) : await db.prepare("SELECT id, expires_at FROM ticket_transfers WHERE ticket_id = ? AND status = 'open' AND expires_at > ?").get(t.id, now());
    out.transferAllowed = !!type?.transferable;
    out.transfer = offer ? { open: true, expiresAt: offer.expires_at } : null;
    out.canTransfer = out.canCancel && !!type?.transferable && !offer;
    if (withCode && t.status === 'valid') { const c = codeFor(t.id, t.code_version); out.code = c; out.codeGroups = c.match(/.{4}/g).join(' '); }
    return out;
  }
  on('GET', '/api/me/tickets', async ({ req }) => {
    const u = await requireUser(req);
    const rows = await db.prepare(`SELECT t.* FROM tickets t JOIN activities a ON a.id = t.activity_id WHERE t.holder_user_id = ?
      ORDER BY a.rule_first, a.rule_time, t.issued_at, t.id`).all(u.id);
    // Gesammelt laden: drei Abfragen für die ganze Liste statt drei je Ticket (gemessen: 32 Tickets → 98 statt 5 Abfragen)
    const uniq = (k) => [...new Set(rows.map((t) => t[k]))];
    const pre = {
      events: new Map((rows.length ? await db.prepare("SELECT * FROM activities WHERE id = ANY(?::text[]) AND kind <> 'group_offer'").all(uniq('activity_id')) : []).map((e) => [e.id, e])),
      types: new Map((rows.length ? await db.prepare('SELECT id, name, description, transferable FROM ticket_types WHERE id = ANY(?::text[])').all(uniq('ticket_type_id')) : []).map((x) => [x.id, x])),
      offers: new Map((rows.some((t) => t.status === 'valid') ? await db.prepare("SELECT ticket_id, id, expires_at FROM ticket_transfers WHERE ticket_id = ANY(?::text[]) AND status = 'open' AND expires_at > ?").all(rows.filter((t) => t.status === 'valid').map((t) => t.id), now()) : []).map((o) => [o.ticket_id, o])),
    };
    const list = await Promise.all(rows.map((t) => ticketDto(t, { pre })));
    return { upcoming: list.filter((t) => !t.past), past: list.filter((t) => t.past).reverse() };
  });
  async function ownTicket(req, id) {
    const u = await requireUser(req);
    const t = await db.prepare('SELECT * FROM tickets WHERE id = ? AND holder_user_id = ?').get(str(id, 40), u.id);
    if (!t) throw notFound('Dieses Ticket gibt es nicht.'); // auch bei fremden Tickets: nichts über die Existenz verraten
    return { u, t };
  }
  on('GET', '/api/tickets/:id', async ({ req, params }) => {
    const { t } = await ownTicket(req, params.id);
    return { ticket: await ticketDto(t, { withCode: true }) };
  });
  on('GET', '/api/tickets/:id/qr.svg', async ({ req, params }) => {
    const { t } = await ownTicket(req, params.id);
    if (t.status !== 'valid') throw conflict('not_valid', 'Für dieses Ticket gibt es keinen gültigen Code.');
    const svg = await QRCode.toString(QR_PREFIX + codeFor(t.id, t.code_version), { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#14201c', light: '#ffffff' } });
    return new RawResponse('image/svg+xml', Buffer.from(svg), 'private, no-store');
  });
  on('POST', '/api/tickets/:id/cancel', async ({ req, params }) => {
    const { u, t } = await ownTicket(req, params.id);
    return await transaction(db, async () => {
      const ev = await events.getEvent(t.activity_id);
      if (!ev || ev.status !== 'published' || startAt(ev) <= clock()) throw conflict('too_late', 'Stornieren geht nur bis zum Beginn der Veranstaltung.');
      await cancelTicket(t.id, t.activity_id, u, 'holder', 'Von der Ticketinhaberin bzw. dem Ticketinhaber storniert');
      return { ticket: await ticketDto(await db.prepare('SELECT * FROM tickets WHERE id = ?').get(t.id)) };
    });
  }, { isolation: 'READ COMMITTED' });


  // ================================================================ Weitergabe (Phase 12)
  // Ablauf: Inhaberin erzeugt einen einmaligen Link (nur der SHA-256 wird gespeichert) → eine andere angemeldete Person nimmt an →
  // Inhaber wechselt UND der Code wird neu erzeugt (Version +1). Der alte QR-Code ist danach ungültig, auch als Bildschirmfoto.
  // Sperrreihenfolge wie bei Storno: Veranstaltung → Angebot → Ticket (keine Deadlocks mit gleichzeitigem Storno oder Einlass).
  const TRANSFER_HOURS = 48;
  const transferLimit = limiter(db, 'tickets.transfer', 20, 3600 * 1000, 'Sie haben in kurzer Zeit sehr viele Weitergaben begonnen. Bitte warten Sie etwas.');
  const acceptTry = limiter(db, 'tickets.transferAccept', 30, 3600 * 1000, 'Zu viele Versuche. Bitte warten Sie etwas.');
  const tokenOf = (raw) => { const t = typeof raw === 'string' ? raw.trim() : ''; if (!/^[A-Za-z0-9_-]{32}$/.test(t)) throw notFound('Dieser Link ist ungültig oder abgelaufen.'); return t; };

  on('POST', '/api/tickets/:id/transfer', async ({ req, params }) => {
    const { u, t: first } = await ownTicket(req, params.id);
    await transferLimit(u.id);
    return await transaction(db, async () => {
      const ev = await lockEvent(first.activity_id);
      const t = await db.prepare('SELECT * FROM tickets WHERE id = ? AND holder_user_id = ? FOR UPDATE').get(first.id, u.id);
      if (!t || t.status !== 'valid') throw conflict('not_valid', 'Nur gültige Tickets lassen sich weitergeben.');
      const type = await db.prepare('SELECT transferable FROM ticket_types WHERE id = ?').get(t.ticket_type_id);
      if (!type?.transferable) throw conflict('not_transferable', 'Diese Veranstaltung erlaubt keine Weitergabe von Tickets.');
      if (!ev || ev.status !== 'published' || startAt(ev) <= clock()) throw conflict('too_late', 'Weitergeben geht nur bis zum Beginn der Veranstaltung.');
      await db.prepare("UPDATE ticket_transfers SET status = 'expired', decided_at = ? WHERE ticket_id = ? AND status = 'open' AND expires_at <= ?").run(now(), t.id, now());
      if (await db.prepare("SELECT 1 FROM ticket_transfers WHERE ticket_id = ? AND status = 'open'").get(t.id)) throw conflict('offer_open', 'Für dieses Ticket gibt es schon einen offenen Weitergabe-Link. Ziehen Sie ihn zuerst zurück.');
      const token = randomBytes(24).toString('base64url');
      const expires = new Date(Math.min(clock().getTime() + TRANSFER_HOURS * 3600 * 1000, startAt(ev).getTime())).toISOString();
      const id = `tt-${randomUUID()}`;
      try {
        await db.prepare('INSERT INTO ticket_transfers (id, ticket_id, activity_id, from_user_id, token_hash, status, created_at, expires_at) VALUES (?,?,?,?,?,\'open\',?,?)')
          .run(id, t.id, t.activity_id, u.id, sha256(token), now(), expires);
      } catch (e) { if (isUniqueViolation(e, 'ticket_transfers')) throw conflict('offer_open', 'Für dieses Ticket gibt es schon einen offenen Weitergabe-Link.'); throw e; }
      await log(t.activity_id, 'transfer_offered', u, 'holder', { ticketId: t.id, orderId: t.order_id, detail: { transferId: id, expiresAt: expires } });
      ops.inc('tickets.transfer.offered');
      return { link: `#/ticket-uebernehmen/${token}`, expiresAt: expires, ticket: await ticketDto(t) };
    });
  }, { isolation: 'READ COMMITTED' });

  on('POST', '/api/tickets/:id/transfer/cancel', async ({ req, params }) => {
    const { u, t } = await ownTicket(req, params.id);
    return await transaction(db, async () => {
      const r = await db.prepare("UPDATE ticket_transfers SET status = 'cancelled', decided_at = ? WHERE ticket_id = ? AND from_user_id = ? AND status = 'open' RETURNING id").get(now(), t.id, u.id);
      if (!r) throw conflict('no_offer', 'Es gibt keinen offenen Weitergabe-Link für dieses Ticket.');
      await log(t.activity_id, 'transfer_cancelled', u, 'holder', { ticketId: t.id, orderId: t.order_id, detail: { transferId: r.id } });
      return { ticket: await ticketDto(await db.prepare('SELECT * FROM tickets WHERE id = ?').get(t.id)) };
    });
  }, { isolation: 'READ COMMITTED' });

  /** Angebot zum Link (Systemabfrage: die empfangende Person ist noch nicht beteiligt). Gibt nur das Nötigste heraus. */
  async function offerByToken(token, lock = false) {
    return await db.asSystem(() => db.prepare(`SELECT * FROM ticket_transfers WHERE token_hash = ?${lock ? ' FOR UPDATE' : ''}`).get(sha256(token)));
  }
  const OFFER_GONE = { accepted: 'Dieses Ticket wurde über den Link schon übernommen.', cancelled: 'Dieser Link wurde zurückgezogen.', expired: 'Dieser Link ist abgelaufen.' };
  on('GET', '/api/ticket-transfers/:token', async ({ req, params }) => {
    const token = tokenOf(params.token);
    const u = await currentUser(req); // Link mit 192 Bit Zufall: nicht erratbar, daher ohne eigene Grenze lesbar (auch vor der Anmeldung)
    const o = await offerByToken(token);
    if (!o) throw notFound('Dieser Link ist ungültig oder abgelaufen.');
    const state = o.status === 'open' && new Date(o.expires_at) <= clock() ? 'expired' : o.status;
    const ev = await events.getEvent(o.activity_id);
    const t = await db.asSystem(() => db.prepare('SELECT ticket_type_id FROM tickets WHERE id = ?').get(o.ticket_id));
    const type = t ? await db.prepare('SELECT name FROM ticket_types WHERE id = ?').get(t.ticket_type_id) : null;
    const d = ev ? JSON.parse(ev.details) : {};
    return {
      state, own: !!u && u.id === o.from_user_id, mine: !!u && u.id === o.to_user_id && o.status === 'accepted', message: state === 'open' ? null : OFFER_GONE[state],
      expiresAt: o.expires_at, from: state === 'open' ? await name(o.from_user_id) : null, type: type?.name || null,
      // Ort nur grob (ohne Anschrift): die Anschrift sieht man erst mit dem eigenen Ticket
      event: ev && state === 'open' ? { title: ev.title, date: ev.rule_first, start: ev.rule_time, place: d.place?.name || '', district: d.place?.district || '' } : null,
    };
  });

  on('POST', '/api/ticket-transfers/:token/accept', async ({ req, params }) => {
    const token = tokenOf(params.token);
    const u = await requireUser(req);
    await acceptTry(u.id);
    const peek = await offerByToken(token);
    if (!peek) throw notFound('Dieser Link ist ungültig oder abgelaufen.');
    return await transaction(db, async () => {
      const ev = await lockEvent(peek.activity_id);
      const o = await offerByToken(token, true); // gleichzeitige Annahmen warten hier aufeinander; nur die erste findet „open“
      if (o.status === 'accepted' && o.to_user_id === u.id) return { ticketId: o.ticket_id, repeated: true };
      if (o.status !== 'open') throw conflict(`offer_${o.status}`, OFFER_GONE[o.status]);
      const close = async (status) => { await db.asSystem(() => db.prepare('UPDATE ticket_transfers SET status = ?, decided_at = ? WHERE id = ?').run(status, now(), o.id)); };
      if (new Date(o.expires_at) <= clock()) { await close('expired'); return { _gone: 'expired' }; }
      if (o.from_user_id === u.id) throw conflict('own_offer', 'Das ist Ihr eigenes Ticket. Schicken Sie den Link an die Person, die es bekommen soll.');
      const t = await db.asSystem(() => db.prepare('SELECT * FROM tickets WHERE id = ? FOR UPDATE').get(o.ticket_id));
      if (!t || t.status !== 'valid' || t.holder_user_id !== o.from_user_id) { await close('cancelled'); return { _gone: 'ticket' }; }
      if (!ev || ev.status !== 'published' || startAt(ev) <= clock()) { await close('expired'); return { _gone: 'too_late' }; }
      const type = await db.prepare('SELECT * FROM ticket_types WHERE id = ?').get(t.ticket_type_id);
      if (!type.transferable) { await close('cancelled'); return { _gone: 'not_transferable' }; }
      if (await heldOrBought(type.id, u.id) + 1 > type.per_order_max) throw conflict('per_person', `Von „${type.name}“ sind pro Person höchstens ${type.per_order_max} möglich. Sie haben schon so viele.`);
      const v = t.code_version + 1;
      // Phase 22: Weitergabe wiederherstellungsfest: nach einer alten Sicherung gilt der alte QR-Code nicht wieder.
      // Im Eintrag steht die (pseudonyme) Konto-ID der neuen Inhaberin – wie bei Kontolöschungen, ohne Kontaktdaten.
      if (deletions) await deletions.moderated('tickettransfer', t.id, 'holder', u.id);
      await db.asSystem(async () => {
        const r = await db.prepare("UPDATE tickets SET holder_user_id = ?, code_version = ?, token_hash = ? WHERE id = ? AND status = 'valid' AND holder_user_id = ?")
          .run(u.id, v, sha256(codeFor(t.id, v)), t.id, o.from_user_id);
        if (r.changes !== 1) throw conflict('not_valid', 'Das Ticket hat sich gerade geändert. Bitte versuchen Sie es noch einmal.');
        await db.prepare("UPDATE ticket_transfers SET status = 'accepted', to_user_id = ?, decided_at = ? WHERE id = ? AND status = 'open'").run(u.id, now(), o.id);
        await log(t.activity_id, 'transfer_accepted', u, 'holder', { ticketId: t.id, orderId: t.order_id, detail: { transferId: o.id, codeVersion: v } });
      });
      ops.inc('tickets.transfer.accepted');
      const to = await name(u.id);
      await notify([o.from_user_id], 'ticket', `Ticket weitergegeben: ${ev.title}`, `${to} hat Ihr Ticket übernommen. Ihr bisheriger QR-Code ist damit ungültig.`, '#/tickets');
      await notify([u.id], 'ticket', `Ihr Ticket: ${ev.title}`, `Sie haben ein Ticket übernommen. Sie finden es unter „Meine Tickets“.`, `#/tickets/${t.id}`);
      return { ticketId: t.id };
    }).then((r) => {
      // Abgelaufen/hinfällig: Status ist gespeichert (Transaktion bestätigt), danach die verständliche Meldung
      if (r?._gone) throw conflict(r._gone === 'expired' ? 'offer_expired' : 'offer_cancelled', r._gone === 'expired' ? OFFER_GONE.expired : r._gone === 'too_late' ? 'Die Veranstaltung hat schon begonnen oder findet nicht statt.' : r._gone === 'not_transferable' ? 'Die Veranstaltung erlaubt keine Weitergabe mehr.' : 'Dieses Ticket ist nicht mehr gültig.');
      return r;
    });
  }, { isolation: 'READ COMMITTED' });

  // ================================================================ Einlass
  async function checkinSummary(row) {
    const c = await db.prepare("SELECT COUNT(*) FILTER (WHERE status IN ('valid', 'checked_in')) AS issued, COUNT(*) FILTER (WHERE status = 'checked_in') AS checked_in FROM tickets WHERE activity_id = ?").get(row.id);
    return { issued: c.issued, checkedIn: c.checked_in };
  }
  on('GET', '/api/events/:id/checkin', async ({ req, params }) => {
    const { row, role } = await need(req, params.id, ['organizer', 'admin', 'checkin']);
    const d = JSON.parse(row.details);
    return { role, roleLabel: { organizer: 'Veranstalter', admin: 'Veranstaltungsadministration', checkin: 'Einlasskraft' }[role], event: { id: row.id, title: row.title, date: row.rule_first, start: row.rule_time, place: d.place?.name || '', status: row.status },
      open: ['published', 'completed'].includes(row.status), ...await checkinSummary(row) };
  });

  /** Gemeinsame Prüfung für „prüfen“ und „einlassen“. Gibt die gefundene Zeile (oder null) und das Ergebnis zurück. */
  async function lookup(row, code, forUpdate) {
    if (!code) return { t: null, result: 'invalid' };
    const t = await db.prepare(`SELECT * FROM tickets WHERE token_hash = ?${forUpdate ? ' FOR UPDATE' : ''}`).get(sha256(code));
    if (!t) {
      // Ticket einer anderen Veranstaltung ist hier per RLS unsichtbar: nur feststellen, ob es den Code woanders gibt (keine Daten)
      const other = await db.asSystem(() => db.prepare('SELECT 1 FROM tickets WHERE token_hash = ?').get(sha256(code)));
      return { t: null, result: other ? 'wrong_event' : 'invalid' };
    }
    if (t.activity_id !== row.id) return { t: null, result: 'wrong_event' }; // fremdes Ticket: keine Angaben dazu herausgeben
    if (t.status === 'valid') return { t, result: 'valid' };
    return { t, result: t.status === 'checked_in' ? 'already_used' : t.status === 'cancelled' ? 'cancelled' : 'void' };
  }
  async function scanDto(row, t, result, { count = true } = {}) {
    if (count) ops.inc(`tickets.scan.${result}`); // already_used = Doppel-Scan-Versuch
    const type = t ? await db.prepare('SELECT name FROM ticket_types WHERE id = ?').get(t.ticket_type_id) : null;
    // Für die Einlasskraft nur das Nötigste: Ticketart, Anzeigename zum Abgleich, Nummer, Einlasszeit
    return { result, resultLabel: RESULT_LABEL[result], ok: result === 'valid' || result === 'admitted',
      ticket: t ? { number: shortNo(t.id), type: type?.name, holder: await name(t.holder_user_id), checkedInAt: t.checked_in_at, checkedInBy: t.checked_in_by ? await name(t.checked_in_by) : null } : null,
      summary: await checkinSummary(row) };
  }
  async function logScan(row, t, result, u, scanId = null) {
    await db.prepare('INSERT INTO ticket_checkins (ticket_id, activity_id, scanned_by, result, created_at, client_scan_id) VALUES (?,?,?,?,?,?)').run(result === 'wrong_event' ? null : t?.id || null, row.id, u.id, result, now(), scanId);
  }
  /** Scan-ID vom Gerät: optional, aber wenn angegeben, muss sie das Format haben (keine beliebigen Texte im Protokoll). */
  function scanIdOf(body) {
    if (body.scanId === undefined || body.scanId === null || body.scanId === '') return null;
    if (typeof body.scanId !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(body.scanId)) throw bad('invalid_scan_id', 'Ungültige Scan-ID.');
    return body.scanId;
  }
  /** Bereits verarbeiteten Einlassversuch dieser Person wiederfinden (gleiche Scan-ID) und sein Ergebnis noch einmal liefern. */
  async function replayScan(row, u, scanId) {
    const c = await db.prepare('SELECT * FROM ticket_checkins WHERE scanned_by = ? AND client_scan_id = ?').get(u.id, scanId);
    if (!c) return null;
    if (c.activity_id !== row.id) throw conflict('scan_id_reused', 'Diese Scan-ID gehört zu einer anderen Veranstaltung.');
    const t = c.ticket_id ? await db.prepare('SELECT * FROM tickets WHERE id = ?').get(c.ticket_id) : null;
    ops.inc('tickets.scan.replayed');
    return { ...await scanDto(row, t, c.result, { count: false }), replayed: true, scanId, at: c.created_at };
  }
  on('POST', '/api/events/:id/checkin/verify', async ({ req, params, body }) => {
    const { u, row } = await need(req, params.id, ['organizer', 'admin', 'checkin']);
    await scanLimit(u.id);
    const { t, result } = await lookup(row, normalizeCode(body.code), false);
    if (result !== 'valid') await logScan(row, t, result, u); // abgelehnte Codes werden protokolliert
    return await scanDto(row, t, result);
  });
  on('POST', '/api/events/:id/checkin/admit', async ({ req, params, body }) => {
    const { u, row } = await need(req, params.id, ['organizer', 'admin', 'checkin']);
    await scanLimit(u.id);
    if (!['published', 'completed'].includes(row.status)) throw conflict('not_open', row.status === 'cancelled' ? 'Die Veranstaltung ist abgesagt. Es gibt keinen Einlass.' : 'Für diese Veranstaltung ist kein Einlass möglich.');
    const scanId = scanIdOf(body);
    if (scanId) { const again = await replayScan(row, u, scanId); if (again) return again; }
    try { return await admitOnce(row, u, body, scanId); }
    catch (e) {
      // Zwei Wiederholungen mit derselben Scan-ID gleichzeitig: die zweite liefert das Ergebnis der ersten
      if (scanId && isUniqueViolation(e, 'ticket_checkins')) { const again = await replayScan(row, u, scanId); if (again) return again; throw conflict('scan_id_reused', 'Diese Scan-ID wurde schon verwendet. Bitte erneut scannen.'); }
      throw e;
    }
  }, { isolation: 'READ COMMITTED' });
  async function admitOnce(row, u, body, scanId) {
    return await transaction(db, async () => {
      const code = normalizeCode(body.code);
      // Bedingt: nur ein gültiges Ticket wird eingecheckt. Zwei gleichzeitige Scans: der zweite wartet auf die Zeilensperre,
      // sieht danach „eingecheckt“ und bekommt „bereits eingecheckt“.
      // Phase 23: Zeile sperren, dann den Einlass ins unabhängige Protokoll schreiben, erst danach den Status ändern. Ist das
      // Protokoll nicht erreichbar, bricht die Transaktion mit 503 ab: Das Ticket bleibt gültig, niemand gilt als eingelassen.
      const cand = code ? await db.prepare("SELECT id FROM tickets WHERE token_hash = ? AND activity_id = ? AND status = 'valid' FOR UPDATE").get(sha256(code), row.id) : null;
      if (cand && deletions) await deletions.moderated('checkin', cand.id, 'checkin');
      const r = cand ? await db.prepare(`UPDATE tickets SET status = 'checked_in', checked_in_at = ?, checked_in_by = ? WHERE id = ? AND status = 'valid' RETURNING *`)
        .get(now(), u.id, cand.id) : null;
      if (r) {
        try { await transaction(db, async () => { await logScan(row, r, 'admitted', u, scanId); }); }
        catch (e) { if (isUniqueViolation(e, 'ticket_checkins') && !scanId) throw conflict('already_used', 'Dieses Ticket wurde gerade schon eingecheckt.'); throw e; }
        return { ...await scanDto(row, r, 'admitted'), scanId };
      }
      const { t, result } = await lookup(row, code, false);
      await transaction(db, async () => { await logScan(row, t, result === 'valid' ? 'invalid' : result, u, scanId); });
      return { ...await scanDto(row, t, result === 'valid' ? 'invalid' : result), scanId };
    });
  }

  /** Nachfragen nach einem Verbindungsabbruch: Wurde dieser Einlassversuch beim Server verarbeitet? */
  on('GET', '/api/events/:id/checkin/scans/:scanId', async ({ req, params }) => {
    const { u, row } = await need(req, params.id, ['organizer', 'admin', 'checkin']);
    const scanId = scanIdOf({ scanId: params.scanId });
    const again = await replayScan(row, u, scanId);
    return again ? { found: true, ...again } : { found: false, scanId };
  });
  /** Mein letzter protokollierter Scan bei dieser Veranstaltung (nur eigene Scans, nie die anderer Einlasskräfte). */
  on('GET', '/api/events/:id/checkin/last', async ({ req, params }) => {
    const { u, row } = await need(req, params.id, ['organizer', 'admin', 'checkin']);
    const c = await db.prepare('SELECT * FROM ticket_checkins WHERE activity_id = ? AND scanned_by = ? ORDER BY created_at DESC, id DESC LIMIT 1').get(row.id, u.id);
    if (!c) return { found: false };
    const t = c.ticket_id ? await db.prepare('SELECT * FROM tickets WHERE id = ?').get(c.ticket_id) : null;
    return { found: true, ...await scanDto(row, t, c.result, { count: false }), at: c.created_at, scanId: c.client_scan_id };
  });

  // ================================================================ Einlasskräfte und Veranstaltungsadministration
  on('POST', '/api/events/:id/staff-invites', async ({ req, params, body }) => {
    const { u, row } = await need(req, params.id, ['organizer']);
    const role = body.role === 'admin' ? 'admin' : body.role === 'checkin' ? 'checkin' : null;
    if (!role) throw bad('invalid_role', 'Bitte wählen Sie eine Rolle.', { role: 'Bitte wählen Sie eine Rolle.' });
    if (['cancelled', 'completed', 'rejected'].includes(row.status)) throw conflict('event_closed', 'Für diese Veranstaltung lassen sich keine Helferinnen und Helfer mehr einladen.');
    const days = [1, 3, 7, 14].includes(Number(body.days)) ? Number(body.days) : 3;
    const token = randomBytes(24).toString('base64url'); const id = `si-${randomUUID().slice(0, 10)}`;
    await db.prepare('INSERT INTO event_staff_invites (id, activity_id, role, label, token_hash, max_uses, expires_at, created_by, created_at) VALUES (?,?,?,?,?,1,?,?,?)')
      .run(id, row.id, role, str(body.label, 60), sha256(token), new Date(clock().getTime() + days * 86400000).toISOString(), u.id, now());
    await log(row.id, 'staff_invited', u, 'organizer', { detail: { inviteId: id, role } });
    return { invite: { id, role }, link: `#/einlass-einladung/${token}` }; // Link wird nur dieses eine Mal gezeigt
  });
  on('POST', '/api/events/:id/staff-invites/:iid/revoke', async ({ req, params }) => {
    const { u, row } = await need(req, params.id, ['organizer']);
    const r = await db.prepare('UPDATE event_staff_invites SET revoked_at = ? WHERE id = ? AND activity_id = ? AND revoked_at IS NULL').run(now(), params.iid, row.id);
    if (!r.changes) throw notFound('Diesen Link gibt es nicht oder er ist schon widerrufen.');
    await log(row.id, 'staff_invite_revoked', u, 'organizer', { detail: { inviteId: params.iid } });
    return { ok: true };
  });
  on('POST', '/api/events/:id/staff/:uid/remove', async ({ req, params }) => {
    const { u, row } = await need(req, params.id, ['organizer']);
    return await transaction(db, async () => {
      if (!await staffRole(row, params.uid)) throw notFound('Diese Person hilft bei dieser Veranstaltung nicht (mehr) mit.');
      // Phase 23: Entzug wiederherstellungsfest (Veranstaltung, pseudonyme Konto-ID) – vor der Änderung, sonst 503
      if (deletions) await deletions.moderated('staffrole', `${row.id}.none`, 'organizer', params.uid);
      const r = await db.prepare('UPDATE event_staff SET revoked_at = ?, revoked_by = ? WHERE activity_id = ? AND user_id = ? AND revoked_at IS NULL').run(now(), u.id, row.id, params.uid);
      if (!r.changes) throw notFound('Diese Person hilft bei dieser Veranstaltung nicht (mehr) mit.');
      await log(row.id, 'staff_removed', u, 'organizer', { detail: { userId: params.uid } });
      await notify([params.uid], 'ticket', `Nicht mehr beim Einlass: ${row.title}`, 'Die Veranstaltung hat Ihre Rolle beim Einlass beendet.', null);
      return { ok: true };
    });
  });
  async function staffInvite(token) {
    // Suche über den Prüfwert des Tokens (Besitz des Links ist die Berechtigung); danach gezielte Freigabe für diese Veranstaltung
    const inv = typeof token === 'string' && token.length < 100 ? await db.asSystem(() => db.prepare('SELECT * FROM event_staff_invites WHERE token_hash = ?').get(sha256(token))) : null;
    if (!inv || inv.revoked_at || inv.uses >= inv.max_uses || new Date(inv.expires_at) <= clock()) throw notFound('Dieser Link ist ungültig, abgelaufen oder wurde schon benutzt.');
    await db.grant('event_staff_invite', inv.activity_id); await db.grant('event', inv.activity_id);
    return inv;
  }
  on('GET', '/api/event-staff-invites/:token', async ({ req, params }) => {
    const u = await requireUser(req);
    await staffInviteTry(u.id);
    const inv = await staffInvite(params.token);
    const row = await events.getEvent(inv.activity_id);
    return { role: inv.role, roleLabel: inv.role === 'admin' ? 'Veranstaltungsadministration' : 'Einlasskraft', event: { id: row.id, title: row.title, date: row.rule_first, start: row.rule_time } };
  });
  on('POST', '/api/event-staff-invites/:token/accept', async ({ req, params }) => {
    const u = await requireUser(req);
    await staffInviteTry(u.id);
    return await transaction(db, async () => {
      const inv = await staffInvite(params.token);
      const row = await events.getEvent(inv.activity_id);
      if (await events.manageRole(u, row) === 'full') throw conflict('already_organizer', 'Sie verwalten diese Veranstaltung schon selbst.');
      const r = await db.prepare('UPDATE event_staff_invites SET uses = uses + 1 WHERE id = ? AND uses < max_uses AND revoked_at IS NULL').run(inv.id);
      if (!r.changes) throw notFound('Dieser Link wurde gerade schon benutzt.');
      const cur = await staffRole(row, u.id);
      // Eine Einladung kann eine bestehende Rolle nicht erhöhen, nur neu vergeben (Admin bleibt Admin)
      if (!cur) await db.prepare('INSERT INTO event_staff (activity_id, user_id, role, granted_by, created_at) VALUES (?,?,?,?,?)').run(row.id, u.id, inv.role, inv.created_by, now());
      else if (cur === 'checkin' && inv.role === 'admin') await db.prepare('UPDATE event_staff SET role = ? WHERE activity_id = ? AND user_id = ? AND revoked_at IS NULL').run('admin', row.id, u.id);
      await log(row.id, 'staff_added', u, 'holder', { detail: { inviteId: inv.id, role: inv.role } });
      return { eventId: row.id, role: await staffRole(row, u.id) };
    });
  }, { isolation: 'READ COMMITTED' });
  on('GET', '/api/me/event-staff', async ({ req }) => {
    const u = await requireUser(req);
    const rows = await db.prepare(`SELECT s.role, a.id, a.title, a.rule_first, a.rule_time, a.status FROM event_staff s JOIN activities a ON a.id = s.activity_id
      WHERE s.user_id = ? AND s.revoked_at IS NULL AND a.status IN ('published', 'completed') ORDER BY a.rule_first DESC LIMIT 50`).all(u.id);
    return { events: rows.map((r) => ({ id: r.id, title: r.title, date: r.rule_first, start: r.rule_time, status: r.status, role: r.role })) };
  });

  // ================================================================ Folgen für Veranstaltungen (von events.js aufgerufen)
  /** Absage: alle gültigen Tickets werden ungültig (bereits eingecheckte bleiben eingecheckt), offene Reservierungen verfallen */
  async function voidForEvent(row, actor, reason) {
    await db.grantEvent(row.id); // Aufrufer (Veranstaltungsmodul) hat das Absagerecht bereits geprüft
    const ts = now();
    for (const o of await db.prepare("SELECT id, activity_id FROM ticket_orders WHERE activity_id = ? AND status = 'reserved'").all(row.id)) await releaseOrder(o, 'cancelled', null, 'system');
    const rows = await db.prepare("UPDATE tickets SET status = 'void', cancelled_at = ?, cancel_reason = ? WHERE activity_id = ? AND status = 'valid' RETURNING ticket_type_id").all(ts, `Veranstaltung abgesagt: ${reason}`.slice(0, 300), row.id);
    const per = {}; for (const r of rows) per[r.ticket_type_id] = (per[r.ticket_type_id] || 0) + 1;
    for (const [tid, n] of Object.entries(per)) await db.prepare('UPDATE ticket_types SET sold_count = sold_count - ?, status = CASE WHEN status = \'on_sale\' THEN \'closed\' ELSE status END, updated_at = ? WHERE id = ?').run(n, ts, tid);
    await db.prepare("UPDATE ticket_types SET status = 'closed', updated_at = ? WHERE activity_id = ? AND status IN ('on_sale', 'paused', 'draft')").run(ts, row.id);
    await closeOffers({ activityId: row.id }, 'cancelled');
    if (rows.length) await log(row.id, 'tickets_voided', actor, 'organizer', { reason, detail: { tickets: rows.length } });
    return rows.length;
  }
  async function holderIds(activityId) {
    // nur IDs für Benachrichtigungen an Teilnehmende (Absage, Änderungen); keine Ausgabe an Aufrufer der API
    return (await db.asSystem(() => db.prepare("SELECT DISTINCT holder_user_id AS id FROM tickets WHERE activity_id = ? AND status IN ('valid', 'checked_in') AND holder_user_id IS NOT NULL").all(activityId))).map((r) => r.id);
  }
  async function hasTicket(activityId, uid, { anyStatus = false } = {}) {
    return !!(uid && await db.prepare(`SELECT 1 FROM tickets WHERE activity_id = ? AND holder_user_id = ?${anyStatus ? '' : " AND status IN ('valid', 'checked_in')"}`).get(activityId, uid));
  }

  /** Konto wird gelöscht („Alle Anmeldungen werden abgesagt“): offene Reservierungen freigeben, gültige Tickets stornieren
   *  (Platz wird frei, ein gespeicherter QR-Code lässt nicht mehr ein), offene Weitergabe-Links beenden.
   *  Eingecheckte und stornierte Tickets bleiben als Nachweis – ohne Personenbezug, da der Inhaber per Fremdschlüssel entfällt. */
  async function onAccountDelete(u) {
    const ts = now(); let n = 0;
    for (const o of await db.prepare("SELECT id, activity_id FROM ticket_orders WHERE buyer_user_id = ? AND status = 'reserved' ORDER BY activity_id, id").all(u.id)) {
      await lockEvent(o.activity_id);
      await releaseOrder(o, 'cancelled', u, 'holder');
    }
    for (const t of await db.prepare("SELECT id, activity_id FROM tickets WHERE holder_user_id = ? AND status = 'valid' ORDER BY activity_id, id").all(u.id)) {
      await cancelTicket(t.id, t.activity_id, u, 'holder', 'Konto gelöscht'); n++;
    }
    await db.prepare("UPDATE ticket_transfers SET status = 'cancelled', decided_at = ? WHERE from_user_id = ? AND status = 'open'").run(ts, u.id);
    return n;
  }

  let deletions = null;
  const RESTORED = 'Nach einer Wiederherstellung aus dem Protokoll übernommen.';
  function setDeletions(d) {
    deletions = d;
    // Phase 23: Einlass nach einer Wiederherstellung erneut herstellen – das Ticket lässt nie wieder ein. Im Einlassverlauf
    // steht ein Eintrag ohne scannende Person (die steht bewusst nicht im Protokoll).
    // Phase 23: entzogene Einlass-/Veranstaltungsrolle bleibt entzogen (nur „none“ wird protokolliert)
    d.onContent('staffrole', async (id, e) => {
      const { obj: aid, role } = splitRight(id);
      if (role) return false;
      const r = await db.prepare('UPDATE event_staff SET revoked_at = ?, revoked_by = NULL WHERE activity_id = ? AND user_id = ? AND revoked_at IS NULL RETURNING id').get(now(), aid, e.account);
      if (r) await log(aid, 'staff_removed', null, 'system', { detail: { userId: e.account, note: RESTORED } });
      return !!r;
    });
    d.onContent('checkin', async (id, e) => {
      const t = await db.prepare("UPDATE tickets SET status = 'checked_in', checked_in_at = ?, checked_in_by = NULL WHERE id = ? AND status = 'valid' RETURNING id, activity_id").get(e.at, id);
      if (!t) return false;
      await db.prepare("INSERT INTO ticket_checkins (ticket_id, activity_id, scanned_by, result, created_at) VALUES (?, ?, NULL, 'admitted', ?) ON CONFLICT DO NOTHING").run(t.id, t.activity_id, e.at);
      return true;
    });
    d.onContent('ticketcancel', async (id, e) => {
      const t = await db.prepare("UPDATE tickets SET status = 'cancelled', cancelled_at = ?, cancel_reason = ? WHERE id = ? AND status = 'valid' RETURNING *").get(e.at, RESTORED, id);
      if (!t) return false;
      await db.prepare('UPDATE ticket_types SET sold_count = sold_count - 1, updated_at = ? WHERE id = ?').run(now(), t.ticket_type_id);
      const open = (await db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE order_id = ? AND status IN ('valid', 'checked_in')").get(t.order_id)).n;
      if (!open) await db.prepare("UPDATE ticket_orders SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ? AND status = 'confirmed'").run(e.at, now(), t.order_id);
      await closeOffers({ ticketId: t.id }, 'cancelled');
      await log(t.activity_id, 'ticket_cancelled', null, 'system', { ticketId: t.id, orderId: t.order_id, reason: RESTORED });
      return true;
    });
    // Weitergabe: Gibt es die neue Inhaberin in dieser Datenbank, geht das Ticket (mit neuem QR-Code) an sie. Sonst
    // (Konto nach der Sicherung angelegt oder gelöscht) wird das Ticket ungültig – der alte Code lässt nie wieder ein.
    d.onContent('tickettransfer', async (id, e) => {
      const t = await db.prepare("SELECT * FROM tickets WHERE id = ? AND status = 'valid' FOR UPDATE").get(id);
      if (!t || t.holder_user_id === e.account) return false;
      await db.prepare("UPDATE ticket_transfers SET status = 'cancelled', decided_at = ? WHERE ticket_id = ? AND status = 'open'").run(now(), t.id);
      const to = e.account && await db.prepare('SELECT 1 AS x FROM users WHERE id = ?').get(e.account);
      const v = t.code_version + 1;
      if (to) {
        await db.prepare('UPDATE tickets SET holder_user_id = ?, code_version = ?, token_hash = ? WHERE id = ?').run(e.account, v, sha256(codeFor(t.id, v)), t.id);
        await log(t.activity_id, 'transfer_accepted', null, 'system', { ticketId: t.id, orderId: t.order_id, reason: RESTORED, detail: { codeVersion: v } });
      } else {
        // ungültig: Einlass verlangt den Status „valid“, der alte Code lässt also nicht mehr ein (Code bleibt, Trigger 010)
        await db.prepare("UPDATE tickets SET status = 'void', cancelled_at = ?, cancel_reason = ? WHERE id = ?")
          .run(e.at, 'Weitergabe nach einer Wiederherstellung nicht zuordenbar.', t.id);
        await db.prepare('UPDATE ticket_types SET sold_count = sold_count - 1, updated_at = ? WHERE id = ?').run(now(), t.ticket_type_id);
        await log(t.activity_id, 'tickets_voided', null, 'system', { ticketId: t.id, orderId: t.order_id, reason: RESTORED });
      }
      return true;
    });
  }
  return { setDeletions, onAccountDelete, publicInfo, usesTickets, issuedSeats, issuedSeatsMany, voidForEvent, holderIds, hasTicket, staffRole, expireReservations, ticketRole };
}
