// Modul Veranstaltungen: Arten, Veranstalter-Kontext, Sichtbarkeit, Statusmodell mit typabhängiger Freigabe,
// private Einladungen, Anmeldungen, Änderungen und Absagen mit Benachrichtigung, Verlauf.
// Gruppenangebote (kind = 'group_offer') laufen weiter über server/api.js und server/activities.js.
// Regeln: docs/architektur/02_ROLLEN_RECHTE_SICHERHEIT.md §5. Alle Prüfungen passieren hier auf dem Server.
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { transaction, isUniqueViolation } from '../db.js';
import { HttpError, bad, forbidden, conflict, str, limiter, RawResponse } from '../http.js';
import { buildIcs, icsFilename } from '../calendar.js';
import { contentFlags } from '../../src/data/content.js';
import { PHOTOS } from '../../src/data/seed.js';
import { isoDate, parseDate } from '../../src/data/dates.js';
import { CATEGORIES } from './communities.js';

export const KINDS = {
  public: { label: 'Öffentliche Veranstaltung', context: 'provider', providerKinds: ['Verein', 'Institution', 'Initiative', 'Kommune', 'Unternehmen', 'Einzelhandel', 'Schule', 'Kultureinrichtung', 'Sporteinrichtung', 'Sonstige'] },
  club: { label: 'Vereinsveranstaltung', context: 'provider', providerKinds: ['Verein'] },
  school: { label: 'Schulveranstaltung', context: 'provider', providerKinds: ['Schule'] },
  municipal: { label: 'Kommunale Veranstaltung', context: 'provider', providerKinds: ['Kommune'] },
  community: { label: 'Community-Veranstaltung', context: 'community' },
  private: { label: 'Private Einladung', context: 'user' },
};
export const EVENT_STATUS_LABEL = {
  draft: 'Entwurf', submitted: 'Eingereicht', in_review: 'In Prüfung', changes_requested: 'Überarbeitung erforderlich', approved: 'Freigegeben',
  published: 'Veröffentlicht', rejected: 'Abgelehnt', suspended: 'Ausgesetzt', cancelled: 'Abgesagt', completed: 'Abgeschlossen',
};
const VIS_BY_CONTEXT = { provider: ['public'], community: ['community', 'public'], user: ['invite'] };
const EDITABLE = new Set(['draft', 'changes_requested']);
const LIVE_EDITABLE = new Set(['approved', 'published']); // nur Ablauf, Ort, Plätze, Beschreibung; mit Verlauf und Benachrichtigung
const COVERS = new Set(Object.keys(PHOTOS));
const sha256 = (t) => createHash('sha256').update(t).digest('hex');
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Braucht diese Veranstaltung die Prüfung durch das CIRUNO-Team? Nur öffentlich sichtbare. */
export const needsReview = (row) => row.visibility === 'public';

/**
 * Statusübergänge. who: organizer | team. Für Veranstaltungen ohne Prüfpflicht (Community-intern, private Einladung)
 * veröffentlicht die veranstaltende Seite direkt aus dem Entwurf.
 */
export const EVENT_TRANSITIONS = {
  submit: { who: 'organizer', from: ['draft', 'changes_requested'], to: 'submitted', review: true, checks: true },
  withdraw: { who: 'organizer', from: ['submitted'], to: 'draft', review: true },
  publish: { who: 'organizer', from: (row) => (needsReview(row) ? ['approved'] : ['draft', 'changes_requested']), to: 'published', checks: true },
  cancel: { who: 'organizer', from: ['approved', 'published'], to: 'cancelled', reason: true },
  start_review: { who: 'team', from: ['submitted'], to: 'in_review', review: true },
  request_changes: { who: 'team', from: ['submitted', 'in_review'], to: 'changes_requested', reason: true, review: true },
  approve: { who: 'team', from: ['submitted', 'in_review'], to: 'approved', checks: true, review: true },
  reject: { who: 'team', from: ['submitted', 'in_review'], to: 'rejected', reason: true, review: true },
  suspend: { who: 'team', from: ['published', 'approved'], to: 'suspended', reason: true },
  reinstate: { who: 'team', from: ['suspended'], to: 'published', checks: true },
};
const ACTION_EVENT = { submit: 'submitted', withdraw: 'withdrawn', publish: 'published', cancel: 'cancelled', start_review: 'review_started', request_changes: 'changes_requested', approve: 'approved', reject: 'rejected', suspend: 'suspended', reinstate: 'reinstated' };

// ---------- Eingaben ----------
function normalize(b) {
  const place = b.place && typeof b.place === 'object' ? b.place : {};
  const seats = b.seats === null || b.seats === undefined || b.seats === '' ? null : Number(b.seats);
  const tickets = (Array.isArray(b.tickets) ? b.tickets : []).slice(0, 5).map((t) => ({
    name: str(t?.name, 40), price: Math.round(Number(String(t?.price ?? '').replace(',', '.')) * 100) / 100, quota: t?.quota === '' || t?.quota == null ? null : Number(t.quota),
  })).filter((t) => t.name || t.price);
  return {
    title: str(b.title, 80),
    description: str(b.description, 3000),
    category: CATEGORIES.includes(b.category) ? b.category : '',
    cover: COVERS.has(b.cover) ? b.cover : null,
    date: /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : '',
    start: TIME.test(b.start || '') ? b.start : '',
    end: TIME.test(b.end || '') ? b.end : '',
    place: { name: str(place.name, 100), address: str(place.address, 160), district: str(place.district, 60) },
    publicVenue: b.publicVenue === true,
    accessibility: str(b.accessibility, 400),
    visibility: ['public', 'community', 'invite'].includes(b.visibility) ? b.visibility : '',
    seats: seats === null ? null : Number.isInteger(seats) ? seats : NaN,
    pricing: b.pricing === 'paid' ? 'paid' : 'free',
    tickets,
  };
}

/** Vollständige Prüfung (vor Einreichen, Freigeben, Veröffentlichen). Schlüssel = Feldnamen im Assistenten. */
export function validateEvent(v, { kind, todayIso, booked = 0 }) {
  const e = {};
  const flag = (k, t) => { const f = t ? contentFlags(t) : []; if (f.length && !e[k]) e[k] = `Bitte entfernen Sie ${f.join(' und ')}. Das ist auf CIRUNO nicht erlaubt.`; };
  if (v.title.length < 5) e.title = 'Bitte geben Sie einen Titel mit mindestens 5 Zeichen ein.';
  flag('title', v.title);
  if (v.description.length < 20) e.description = 'Bitte beschreiben Sie in mindestens einem Satz (20 Zeichen), was passiert.';
  flag('description', v.description);
  if (!v.category) e.category = 'Bitte wählen Sie eine Kategorie.';
  if (!v.date) e.date = 'Bitte wählen Sie das Datum.';
  else if (v.date <= todayIso) e.date = 'Das Datum muss in der Zukunft liegen.';
  if (!v.start) e.start = 'Bitte geben Sie die Uhrzeit an.';
  if (!v.end) e.end = 'Bitte geben Sie an, wann die Veranstaltung endet.';
  else if (v.start && v.end <= v.start) e.end = 'Das Ende muss nach dem Beginn liegen.';
  if (!v.place.name) e.placeName = 'Bitte nennen Sie den Ort.';
  if (!/\b\d{5}\b/.test(v.place.address)) e.address = 'Bitte geben Sie die Adresse mit Postleitzahl an.';
  flag('address', v.place.address);
  // Keine Privatwohnungen in öffentlich auffindbaren Veranstaltungen
  if (v.visibility === 'public' && !v.publicVenue) e.publicVenue = 'Öffentliche Veranstaltungen dürfen nur an öffentlich zugänglichen Orten stattfinden, nicht in einer Wohnung.';
  if (Number.isNaN(v.seats) || (v.seats !== null && !(v.seats >= 1 && v.seats <= 5000))) e.seats = 'Bitte eine Zahl zwischen 1 und 5000, oder leer lassen.';
  else if (v.seats !== null && v.seats < booked) e.seats = `Es sind schon ${booked} Plätze belegt. Weniger Plätze sind nicht möglich.`;
  if (kind === 'private' && v.pricing === 'paid') e.pricing = 'Private Einladungen sind immer kostenlos.';
  if (v.pricing === 'paid') {
    if (!v.tickets.length) e.tickets = 'Bitte legen Sie mindestens eine Ticketart an.';
    else if (v.tickets.some((t) => !t.name || !(t.price > 0 && t.price <= 1000) || (t.quota !== null && !(Number.isInteger(t.quota) && t.quota > 0)))) e.tickets = 'Jede Ticketart braucht einen Namen, einen Preis zwischen 0,01 und 1000 € und ein leeres oder positives Kontingent.';
  }
  return e;
}
export const EVENT_FIELD_STEP = { kind: 1, title: 2, description: 2, category: 2, cover: 2, date: 3, start: 3, end: 3, placeName: 3, address: 3, publicVenue: 3, accessibility: 3, visibility: 4, seats: 4, pricing: 4, tickets: 4 };

const rowValues = (row) => {
  const d = JSON.parse(row.details);
  return { title: row.title, description: d.description || '', category: d.category || '', cover: d.cover || null, date: row.rule_first || '', start: row.rule_time || '', end: d.end || '',
    place: d.place || { name: '', address: '', district: '' }, publicVenue: !!d.publicVenue, accessibility: d.accessibility || '', visibility: row.visibility, seats: row.seats, pricing: row.pricing, tickets: d.tickets || [] };
};

// ---------- Modul ----------
export function registerEvents({ on, db, clock, requireUser, currentUser, requireTeam, communities, notify, tenancy, orgAccess, publicUrl = null, ipOf = (req) => req.socket.remoteAddress || '?' }) {
  // Konten von Gemeinden (offizielles Konto eines Mandanten oder Art „Kommune“) laufen über die Gemeinderollen, nicht über Organisationsrollen
  const isOfficial = async (pid) => !!await db.prepare('SELECT 1 FROM tenants WHERE provider_id = ?').get(pid) || (await db.prepare('SELECT kind FROM providers WHERE id = ?').get(pid))?.kind === 'Kommune';
  const now = () => clock().toISOString();
  const todayIso = () => isoDate(clock());
  const createLimit = limiter(db, 'events.createLimit', 20, 24 * 3600 * 1000, 'Sie haben heute schon viele Veranstaltungen angelegt. Bitte versuchen Sie es morgen wieder.');
  const inviteTryLimit = limiter(db, 'events.inviteTryLimit', 30, 3600 * 1000);
  const name = async (uid) => (uid ? (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || 'gelöschtes Konto' : null);
  const getEvent = async (id) => await db.prepare("SELECT * FROM activities WHERE id = ? AND kind <> 'group_offer'").get(id);
  const startAt = (row) => { const [y, m, d] = row.rule_first.split('-').map(Number); const [h, mi] = row.rule_time.split(':').map(Number); return new Date(y, m - 1, d, h, mi); };
  const endAt = (row) => { const e = JSON.parse(row.details).end || row.rule_time; const [y, m, d] = row.rule_first.split('-').map(Number); const [h, mi] = e.split(':').map(Number); return new Date(y, m - 1, d, h, mi); };
  // Ticketing (Phase 11) wird nach dem Start eingehängt (Modul tickets.js braucht seinerseits dieses Modul)
  let tickets = null;
  let deletions = null;
  // Phase 22: nach einer Wiederherstellung den protokollierten Zustand erneut herstellen (ohne Benachrichtigungen).
  // Nur „vorwärts“: Es wird nur geändert, was im erwarteten Ausgangszustand ist (idempotent, Reihenfolge = Protokoll).
  const RESTORED = 'Nach einer Wiederherstellung aus dem Protokoll übernommen (Begründung nicht mehr verfügbar).';
  function setDeletions(d) {
    deletions = d;
    const apply = (to, from, extra = '') => async (id, e) => {
      const r = await db.prepare(`UPDATE activities SET status = ?, status_reason = ?, status_changed_at = ?, updated_at = ?${extra} WHERE id = ? AND status = ANY(?::text[]) RETURNING *`)
        .get(to, RESTORED, e.at, now(), id, from);
      if (r) await addHistory(r, { suspended: 'suspended', published: 'reinstated', cancelled: 'cancelled' }[to], null, to, null, 'system', { reason: RESTORED });
      return r;
    };
    d.onContent('suspevent', apply('suspended', ['published', 'approved']));
    d.onContent('reinevent', apply('published', ['suspended']));
    d.onContent('eventcancel', async (id, e) => {
      const r = await apply('cancelled', ['draft', 'submitted', 'in_review', 'changes_requested', 'approved', 'published', 'suspended', 'withdrawn'], ', cancelled_at = status_changed_at')(id, e);
      if (!r) return false;
      await db.prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancel_reason = 'event_cancelled' WHERE activity_id = ? AND status = 'active'").run(e.at, id);
      if (tickets) await tickets.voidForEvent(r, null, RESTORED);
      return true;
    });
  }
  // Belegte Plätze = Anmeldungen (mit Begleitung) + ausgegebene Tickets; eine Veranstaltung nutzt entweder Anmeldung oder Tickets
  const counts = async (id) => {
    // Zählfunktion (Row-Level Security: fremde Buchungen bleiben unlesbar, zählen aber)
    const b = await db.prepare('SELECT active, seats FROM ciruno_booking_stats(ARRAY[?]::text[])').get(id);
    const t = tickets ? await tickets.issuedSeats(id) : 0;
    return { bookings: Number(b?.active || 0), seats: Number(b?.seats || 0) + t, tickets: t };
  };
  // Wer bei Änderungen und Absagen benachrichtigt wird: Angemeldete und Ticketinhaber
  // (Empfängerliste, z. B. auch wenn das Team aussetzt: Systemlesezugriff, die Liste verlässt den Server nicht)
  const participantIds = async (id) => [...(await db.asSystem(() => db.prepare("SELECT user_id FROM bookings WHERE activity_id = ? AND status = 'active'").all(id))).map((r) => r.user_id), ...(tickets ? await tickets.holderIds(id) : [])];
  const isGuest = async (id, uid) => !!(uid && await db.prepare('SELECT 1 FROM event_guests WHERE activity_id = ? AND user_id = ? AND removed_at IS NULL').get(id, uid));
  const hasBooking = async (id, uid) => !!(uid && (await db.prepare('SELECT 1 FROM bookings WHERE activity_id = ? AND user_id = ?').get(id, uid) || await tickets?.hasTicket(id, uid, { anyStatus: true })));

  async function addHistory(row, action, from, to, user, role, { reason = null, detail = null, affected = null } = {}) {
    await db.prepare(`INSERT INTO activity_events (activity_id, action, from_status, to_status, actor_user_id, actor_role, reason, bookings_affected, created_at, detail)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(row.id, action, from, to, user?.id || 'system', role, reason, affected, now(), detail ? JSON.stringify(detail) : null);
  }

  /** Abgelaufene veröffentlichte Veranstaltungen werden „Abgeschlossen“ (System, mit Verlauf) */
  async function sweep() {
    const rows = await db.prepare("SELECT * FROM activities WHERE kind <> 'group_offer' AND status = 'published' AND rule_first <= ?").all(todayIso());
    const n = clock();
    for (const row of rows) {
      if (endAt(row) > n) continue;
      // Systemarbeit (Phase 15): Der Abschluss geschieht nebenbei beim Lesen – nicht im Namen der lesenden Person
      await transaction(db, () => db.asSystem(async () => {
        await db.prepare("UPDATE activities SET status = 'completed', status_changed_at = ?, updated_at = ? WHERE id = ? AND status = 'published'").run(now(), now(), row.id);
        await addHistory(row, 'completed', 'published', 'completed', null, 'system');
      }));
    }
  }

  /** Darf diese Person die Veranstaltung verwalten? Kontextabhängig, nie nur über die Plattformrolle. */
  /**
   * Wie weit darf diese Person die Veranstaltung verwalten? 'full' = alles (einreichen, veröffentlichen, absagen,
   * Teilnehmende sehen); 'prepare' = nur Entwürfe bearbeiten (Redaktion einer Gemeinde); null = gar nicht.
   */
  async function manageRole(u, row) {
    if (!u) return null;
    if (row.organizer_type === 'provider') {
      // Offizielles Gemeindekonto: Rollen der Gemeinde. Organisation: Rollen der Organisation (org_members).
      if (await isOfficial(row.provider_id)) {
        if (u.role === 'provider' && u.provider_id === row.provider_id) return 'full';
        const r = tenancy ? await tenancy.rankForProvider(u.id, row.provider_id) : 0;
        return r >= tenancy?.RANK.admin ? 'full' : r >= 1 ? 'prepare' : null;
      }
      return orgAccess ? await orgAccess.eventsLevel(row.provider_id, u.id) : null;
    }
    return await canManageOther(u, row) ? 'full' : null;
  }
  const canManage = async (u, row) => !!await manageRole(u, row);
  const fullManager = async (u, row) => await manageRole(u, row) === 'full';
  async function canManageOther(u, row) {
    if (row.organizer_type === 'community') {
      const c = await db.prepare('SELECT status FROM communities WHERE id = ?').get(row.community_id);
      return !!c && c.status === 'active' && await communities.rank(row.community_id, u.id) >= communities.RANK.admin;
    }
    return row.organizer_user_id === u.id;
  }

  /**
   * Zugriff für Lesende. Was nicht sichtbar ist, antwortet mit 404 (nichts über die Existenz verraten).
   * level: 'manage' (Veranstalter), 'team', 'guest' (eingeladen/Mitglied/öffentlich), 'participant' (nur wegen eigener Anmeldung).
   */
  const reported = async (id) => !!await db.prepare("SELECT 1 FROM reports WHERE target_type = 'activity' AND target_id = ?").get(id);
  async function access(req, id) {
    const row = await getEvent(id);
    const u = await currentUser(req);
    const nf = () => new HttpError(404, 'not_found', 'Diese Veranstaltung gibt es nicht oder sie ist nicht sichtbar.');
    if (!row) throw nf();
    if (await canManage(u, row)) return { row, u, level: 'manage' };
    // Team: private Einladungen nur, wenn sie gemeldet wurden (Datensparsamkeit; Adresse sieht das Team auch dann nicht)
    if (u?.role === 'team' && row.status !== 'draft' && (row.visibility !== 'invite' || await reported(row.id))) return { row, u, level: 'team' };
    const live = ['published', 'cancelled', 'completed'].includes(row.status);
    let audience = false;
    if (row.visibility === 'public') audience = true;
    else if (row.visibility === 'community') audience = !!(u && await communities.rank(row.community_id, u.id) >= communities.RANK.member);
    else audience = await isGuest(row.id, u?.id);
    if (live && audience) return { row, u, level: 'guest' };
    // Einlasskräfte und Veranstaltungsadministration (Phase 11) sehen die Veranstaltung, verwalten sie aber nicht
    if (live && u && await tickets?.staffRole(row, u.id)) return { row, u, level: 'staff' };
    // Wer angemeldet war, sieht auch eine ausgesetzte Veranstaltung (mit Hinweis) – aber nichts Weiteres
    if (await hasBooking(row.id, u?.id) && ['published', 'cancelled', 'completed', 'suspended'].includes(row.status)) return { row, u, level: 'participant' };
    throw nf();
  }

  async function organizerInfo(row) {
    if (row.organizer_type === 'provider') {
      const p = await db.prepare('SELECT name, kind, verified, slug, publication, status FROM providers WHERE id = ?').get(row.provider_id);
      const t = await db.prepare('SELECT slug FROM tenants WHERE provider_id = ? AND publication = \'published\' AND status = \'active\'').get(row.provider_id);
      return { type: 'provider', name: p?.name, providerKind: p?.kind, verified: !!p?.verified,
        // Link auf die öffentliche Profilseite (Organisation) bzw. Gemeindeseite, wenn sie sichtbar ist
        slug: p?.slug && p.publication === 'published' && p.status === 'active' && p.verified ? p.slug : null, municipalitySlug: t?.slug || null };
    }
    if (row.organizer_type === 'community') { const c = await db.prepare('SELECT slug, name FROM communities WHERE id = ?').get(row.community_id); return { type: 'community', name: c?.name, slug: c?.slug }; }
    return { type: 'user', name: await name(row.organizer_user_id) };
  }

  /** Antwort mit ausdrücklicher Feldliste. Adresse privater Einladungen nur für Gäste und Veranstalter. */
  async function dto(row, ctx) {
    const v = rowValues(row);
    const c = await counts(row.id);
    const u = ctx?.u;
    const showAddress = row.visibility !== 'invite' || ctx?.level === 'manage' || ctx?.level === 'staff' || await isGuest(row.id, u?.id) || !!await tickets?.hasTicket(row.id, u?.id);
    const ticketing = tickets && ['guest', 'manage', 'staff', 'participant', 'team'].includes(ctx?.level) ? await tickets.publicInfo(row, u) : null;
    const myBooking = u ? await db.prepare("SELECT id, status, companions, cancel_reason FROM bookings WHERE activity_id = ? AND user_id = ? ORDER BY created_at DESC, ins_seq DESC").get(row.id, u.id) : null;
    const community = row.community_id ? await db.prepare('SELECT slug, name, visibility FROM communities WHERE id = ?').get(row.community_id) : null;
    const out = {
      id: row.id, kind: row.kind, kindLabel: KINDS[row.kind]?.label, status: row.status, statusLabel: EVENT_STATUS_LABEL[row.status],
      title: v.title, description: v.description, category: v.category, cover: v.cover, date: v.date, start: v.start, end: v.end,
      place: { name: v.place.name, district: v.place.district, address: showAddress ? v.place.address : null }, addressHidden: !showAddress,
      accessibility: v.accessibility, visibility: row.visibility, seats: row.seats, seatsTaken: c.seats, seatsLeft: row.seats ? Math.max(0, row.seats - c.seats) : null,
      pricing: row.pricing, tickets: row.pricing === 'paid' ? v.tickets.map((t) => ({ name: t.name, price: t.price })) : [], paymentsEnabled: false,
      organizer: await organizerInfo(row),
      community: community && (community.visibility !== 'hidden' || ['manage', 'team'].includes(ctx?.level) || (u && await communities.rank(row.community_id, u.id) >= 1)) ? { slug: community.slug, name: community.name } : null,
      cancelReason: row.status === 'cancelled' ? row.status_reason : null,
      me: { canManage: ctx?.level === 'manage', manageRole: ctx?.level === 'manage' ? await manageRole(u, row) : null, booking: myBooking ? { id: myBooking.id, status: myBooking.status, companions: myBooking.companions, cancelledByOrganizer: myBooking.cancel_reason === 'event_cancelled' } : null,
        canRegister: !ticketing && ctx?.level === 'guest' && row.status === 'published' && row.pricing === 'free' && startAt(row) > clock() && !(myBooking?.status === 'active'),
        ticketRole: u && tickets ? await tickets.ticketRole(u, row) : null },
      ticketing,
    };
    if (['manage', 'team'].includes(ctx?.level)) {
      Object.assign(out, { needsReview: needsReview(row), statusReason: row.status_reason, createdAt: row.created_at, updatedAt: row.updated_at, publishedAt: row.published_at,
        publicVenue: v.publicVenue, ticketConfig: v.tickets, bookings: c.bookings, communityId: row.community_id, tenantId: row.tenant_id, providerId: row.organizer_type === 'provider' ? row.provider_id : null, place: showAddress ? { ...v.place } : out.place, addressVisibility: row.visibility === 'invite' ? 'guests' : 'all' });
    }
    return out;
  }
  /**
   * Karten für Listen in wenigen Sammelabfragen statt mehrerer Abfragen je Veranstaltung (Phase 12: bei 2 000 Veranstaltungen
   * dauerte die Liste sonst über 4 s). Gleiche Felder wie bisher.
   */
  async function cardsFor(rows) {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const booked = new Map((await db.prepare('SELECT activity_id, seats FROM ciruno_booking_stats(?::text[])').all(ids)).map((r) => [r.activity_id, Number(r.seats)]));
    const issued = tickets ? await tickets.issuedSeatsMany(ids) : new Map();
    const pids = [...new Set(rows.filter((r) => r.organizer_type === 'provider').map((r) => r.provider_id))];
    const cids = [...new Set(rows.filter((r) => r.organizer_type === 'community').map((r) => r.community_id))];
    const uids = [...new Set(rows.filter((r) => r.organizer_type === 'user').map((r) => r.organizer_user_id).filter(Boolean))];
    const pnames = new Map(pids.length ? (await db.prepare('SELECT id, name FROM providers WHERE id = ANY(?::text[])').all(pids)).map((r) => [r.id, r.name]) : []);
    const cnames = new Map(cids.length ? (await db.prepare('SELECT id, name FROM communities WHERE id = ANY(?::text[])').all(cids)).map((r) => [r.id, r.name]) : []);
    const unames = new Map(uids.length ? (await db.prepare('SELECT user_id, display_name FROM user_profiles WHERE user_id = ANY(?::text[])').all(uids)).map((r) => [r.user_id, r.display_name]) : []);
    return rows.map((row) => {
      const v = rowValues(row);
      const seats = (booked.get(row.id) || 0) + (issued.get(row.id) || 0);
      const organizer = row.organizer_type === 'provider' ? pnames.get(row.provider_id) : row.organizer_type === 'community' ? cnames.get(row.community_id)
        : (row.organizer_user_id ? unames.get(row.organizer_user_id) || 'gelöschtes Konto' : null);
      return { id: row.id, kind: row.kind, kindLabel: KINDS[row.kind].label, title: v.title, category: v.category, cover: v.cover, date: v.date, start: v.start, end: v.end,
        placeName: v.place.name, district: v.place.district, organizer, pricing: row.pricing, priceFrom: row.pricing === 'paid' && v.tickets.length ? Math.min(...v.tickets.map((t) => t.price)) : null,
        seatsLeft: row.seats ? Math.max(0, row.seats - seats) : null, full: !!row.seats && seats >= row.seats, status: row.status };
    });
  }
  const cardDto = async (row) => (await cardsFor([row]))[0];

  async function historyOf(row) {
    return await Promise.all((await db.prepare('SELECT * FROM activity_events WHERE activity_id = ? ORDER BY id DESC').all(row.id)).map(async (h) => ({
      action: h.action, from: h.from_status, to: h.to_status, label: ({ created: 'Angelegt', updated: 'Geändert', published: 'Veröffentlicht', cancelled: 'Abgesagt', completed: 'Abgeschlossen', submitted: 'Eingereicht', withdrawn: 'Zurückgezogen',
        review_started: 'Prüfung begonnen', changes_requested: 'Zur Überarbeitung zurückgegeben', approved: 'Freigegeben', rejected: 'Abgelehnt', suspended: 'Ausgesetzt', reinstated: 'Wieder freigegeben',
        appeal_filed: 'Einspruch eingelegt', appeal_upheld: 'Einspruch stattgegeben', appeal_rejected: 'Einspruch abgelehnt' })[h.action] || h.action,
      actor: h.actor_role === 'team' ? 'CIRUNO-Team' : h.actor_role === 'system' ? 'System' : await name(h.actor_user_id), role: h.actor_role,
      reason: h.reason, detail: h.detail ? JSON.parse(h.detail) : null, affected: h.bookings_affected, at: h.created_at,
    })));
  }

  // ---------- Öffentlich: Liste und Detail ----------
  on('GET', '/api/events', async ({ req, query }) => {
    await sweep();
    const q = (query.get('q') || '').trim().toLowerCase().slice(0, 60);
    const cat = query.get('category'); const kind = query.get('kind'); const tenant = query.get('tenant');
    const tenantId = tenant ? (await db.prepare('SELECT id FROM tenants WHERE slug = ? OR id = ?').get(tenant, tenant))?.id || '-' : null;
    // Öffentlich auffindbar: nur veröffentlicht, Sichtbarkeit „öffentlich“, in der Zukunft
    let rows = await db.prepare(`SELECT * FROM activities WHERE kind <> 'group_offer' AND status = 'published' AND visibility = 'public' AND rule_first >= ?
      ${tenantId ? 'AND tenant_id = ?' : ''} ORDER BY rule_first, rule_time`).all(todayIso(), ...(tenantId ? [tenantId] : []));
    if (cat) rows = rows.filter((r) => JSON.parse(r.details).category === cat);
    if (kind && KINDS[kind]) rows = rows.filter((r) => r.kind === kind);
    if (query.get('free') === '1') rows = rows.filter((r) => r.pricing === 'free');
    if (q) rows = rows.filter((r) => `${r.title} ${JSON.parse(r.details).description} ${JSON.parse(r.details).place?.name}`.toLowerCase().includes(q));
    const u = await currentUser(req);
    // Community-Veranstaltungen der eigenen Communities (nur für Mitglieder)
    const mine = u ? await db.prepare(`SELECT a.* FROM activities a JOIN community_members m ON m.community_id = a.community_id AND m.user_id = ?
      WHERE a.kind = 'community' AND a.visibility = 'community' AND a.status = 'published' AND a.rule_first >= ? ORDER BY a.rule_first`).all(u.id, todayIso()) : [];
    return { events: await cardsFor(rows), communityEvents: await cardsFor(mine), kinds: Object.fromEntries(Object.entries(KINDS).map(([k, x]) => [k, x.label])) };
  });

  on('GET', '/api/events/:id', async ({ req, params }) => {
    await sweep();
    const ctx = await access(req, params.id);
    const out = { event: await dto(ctx.row, ctx) };
    if (ctx.level === 'manage' || ctx.level === 'team') out.history = await historyOf(ctx.row);
    if (ctx.level === 'manage') out.checks = validateEvent(rowValues(ctx.row), { kind: ctx.row.kind, todayIso: todayIso(), booked: (await counts(ctx.row.id)).seats });
    return out;
  });

  // Kalenderdatei (Phase 15): gleiche Zugriffsprüfung wie die Detailseite; der Ort kommt aus der Antwort-Feldliste (dto),
  // also ohne Adresse privater Einladungen für alle, die sie nicht sehen dürfen. Abgesagte Termine als STATUS:CANCELLED,
  // damit ein schon eingetragener Termin im Kalender als abgesagt erscheint. Keine Gäste, Teilnehmenden oder Kontaktdaten.
  on('GET', '/api/events/:id/calendar.ics', async ({ req, params }) => {
    await sweep();
    const ctx = await access(req, params.id);
    if (!['published', 'cancelled', 'completed'].includes(ctx.row.status)) throw new HttpError(404, 'not_found', 'Diese Veranstaltung ist noch nicht veröffentlicht.');
    const e = await dto(ctx.row, ctx);
    const base = publicUrl || `http://${String(req.headers.host || 'localhost').replace(/[^\w.:-]/g, '')}`;
    const ics = buildIcs({
      uid: `${e.id}@ciruno`, title: e.title, date: e.date, start: e.start || null, end: e.end || null, durationMin: 120,
      location: [e.place.name, e.place.address].filter(Boolean).join(', '),
      description: e.addressHidden ? 'Die genaue Adresse sehen eingeladene Gäste in CIRUNO.' : '',
      url: `${base}/#/veranstaltung/${encodeURIComponent(e.id)}`, cancelled: e.status === 'cancelled', now: clock(),
    });
    return new RawResponse('text/calendar; charset=utf-8', ics, 'no-store', `attachment; filename="${icsFilename(e.title, e.date)}"`);
  });

  /** Für die Community-Seite: veröffentlichte Veranstaltungen dieser Community, die die Person sehen darf */
  async function forCommunity(cid, userId) {
    const member = userId && await communities.rank(cid, userId) >= 1;
    return await cardsFor(await db.prepare(`SELECT * FROM activities WHERE kind <> 'group_offer' AND community_id = ? AND status = 'published' AND rule_first >= ?
      AND (visibility = 'public' ${member ? "OR visibility = 'community'" : ''}) ORDER BY rule_first, rule_time`).all(cid, todayIso()));
  }

  // ---------- Was darf ich anlegen? ----------
  async function contextsFor(u) {
    const out = [{ type: 'user', id: u.id, label: 'Privat, als Person', kinds: ['private'] }];
    const kindsFor = (pk) => Object.entries(KINDS).filter(([, k]) => k.context === 'provider' && k.providerKinds.includes(pk)).map(([k]) => k);
    // Altes Gruppenkonto eines offiziellen Gemeindekontos
    if (u.role === 'provider' && u.provider_id && await isOfficial(u.provider_id)) {
      const p = await db.prepare('SELECT id, name, kind, verified FROM providers WHERE id = ?').get(u.provider_id);
      if (p) out.push({ type: 'provider', id: p.id, label: p.name, providerKind: p.kind, verified: !!p.verified, kinds: kindsFor(p.kind) });
    }
    // Organisationen, in denen die Person Veranstaltungen verwalten oder vorbereiten darf
    for (const o of orgAccess ? await orgAccess.orgsForUser(u.id) : []) {
      const level = await orgAccess.eventsLevel(o.id, u.id);
      if (!level || await isOfficial(o.id) || out.some((c) => c.type === 'provider' && c.id === o.id)) continue;
      out.push({ type: 'provider', id: o.id, slug: o.slug, label: o.name, providerKind: o.kind, verified: !!o.verified, orgRole: o.role, level, kinds: kindsFor(o.kind) });
    }
    // Gemeinden, in denen die Person mitarbeitet: Veranstaltungen über das offizielle Konto der Gemeinde
    for (const t of tenancy ? await tenancy.tenantsForUser(u.id) : []) {
      if (!t.provider_id || out.some((c) => c.type === 'provider' && c.id === t.provider_id)) continue;
      out.push({ type: 'provider', id: t.provider_id, label: `${t.name} (Gemeinde)`, providerKind: 'Kommune', verified: true, tenantRole: t.role,
        kinds: Object.entries(KINDS).filter(([, k]) => k.context === 'provider' && k.providerKinds.includes('Kommune')).map(([k]) => k) });
    }
    const cs = await db.prepare(`SELECT c.id, c.slug, c.name FROM community_members m JOIN communities c ON c.id = m.community_id
      WHERE m.user_id = ? AND m.role IN ('owner', 'admin') AND c.status = 'active' ORDER BY c.name`).all(u.id);
    for (const c of cs) out.push({ type: 'community', id: c.id, slug: c.slug, label: c.name, kinds: ['community'] });
    return out;
  }
  /** Communities, denen eine Veranstaltung eines Gruppen- oder Gemeindekontos zugeordnet werden darf:
   *  öffentlich, aktiv, in derselben Gemeinde – und die Person ist dort selbst Administration oder Eigentümer/in. */
  async function assignableCommunities(u, providerId) {
    const tenantId = (await db.prepare('SELECT tenant_id FROM providers WHERE id = ?').get(providerId))?.tenant_id;
    const own = tenantId ? await db.prepare(`SELECT c.id, c.slug, c.name FROM communities c JOIN community_members m ON m.community_id = c.id AND m.user_id = ?
      WHERE c.tenant_id = ? AND c.status = 'active' AND c.visibility = 'public' AND m.role IN ('owner', 'admin') ORDER BY c.name`).all(u.id, tenantId) : [];
    // Communities, die einer Verknüpfung mit der Organisation zugestimmt haben (Migration 006)
    const linked = await db.prepare(`SELECT c.id, c.slug, c.name FROM org_community_links l JOIN communities c ON c.id = l.community_id
      WHERE l.provider_id = ? AND l.status = 'accepted' AND c.status = 'active' AND c.visibility = 'public' ORDER BY c.name`).all(providerId);
    return [...own, ...linked.filter((c) => !own.some((o) => o.id === c.id))];
  }
  /** Gemeinden, denen eine Veranstaltung einer Organisation zugeordnet werden darf: Heimatgemeinde und angenommene Verknüpfungen */
  async function assignableTenants(providerId) {
    if (await isOfficial(providerId)) return [];
    return await db.prepare(`SELECT t.id, t.slug, t.name FROM tenants t WHERE t.status = 'active' AND t.publication = 'published' AND (t.id = (SELECT tenant_id FROM providers WHERE id = ?)
      OR t.id IN (SELECT tenant_id FROM tenant_org_links WHERE provider_id = ? AND status = 'accepted')) ORDER BY t.name`).all(providerId, providerId);
  }
  async function resolveTenant(providerId, value) {
    // Offizielle Gemeindekonten gehören fest zu ihrer Gemeinde – die Angabe wird dort nicht ausgewertet
    if (value === undefined || await isOfficial(providerId)) return undefined;
    if (value === null || value === '') return null;
    const t = (await assignableTenants(providerId)).find((x) => x.id === value);
    if (!t) throw bad('invalid_municipality', 'Diese Gemeinde können Sie nicht auswählen.', { tenantId: 'Zuordnen können Sie nur Gemeinden, mit denen Ihre Organisation verknüpft ist.' });
    return t.id;
  }
  async function resolveAssignment(u, providerId, value) {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const c = (await assignableCommunities(u, providerId)).find((x) => x.id === value);
    if (!c) throw bad('invalid_community', 'Diese Community können Sie nicht auswählen.', { communityId: 'Zuordnen können Sie nur öffentliche Communities, die Sie selbst verwalten oder die einer Verknüpfung mit Ihrer Organisation zugestimmt haben.' });
    return c.id;
  }
  on('GET', '/api/me/event-contexts', async ({ req }) => {
    const u = await requireUser(req);
    return { contexts: await Promise.all((await contextsFor(u)).map(async (c) => (c.type === 'provider' ? { ...c, communities: (await assignableCommunities(u, c.id)).map((x) => ({ id: x.id, name: x.name })),
      municipalities: (await assignableTenants(c.id)).map((x) => ({ id: x.id, name: x.name })), homeTenantId: (await db.prepare('SELECT tenant_id FROM providers WHERE id = ?').get(c.id))?.tenant_id || null } : c))), kinds: Object.fromEntries(Object.entries(KINDS).map(([k, x]) => [k, x.label])), categories: CATEGORIES };
  });

  // ---------- Anlegen und Bearbeiten ----------
  on('POST', '/api/events', async ({ req, body }) => {
    const u = await requireUser(req);
    if (u.role === 'team') throw forbidden('Das CIRUNO-Team legt keine Veranstaltungen an.');
    const kind = body.kind; const org = body.organizer && typeof body.organizer === 'object' ? body.organizer : {};
    if (!KINDS[kind]) throw bad('invalid_kind', 'Bitte wählen Sie die Art der Veranstaltung.', { kind: 'Bitte wählen Sie die Art der Veranstaltung.' });
    const ctx = (await contextsFor(u)).find((c) => c.type === org.type && (c.id === org.id || (org.type === 'user')));
    // Kontext muss zur Person gehören und die Art erlauben (z. B. Schulveranstaltung nur für eine verifizierte Schule)
    if (!ctx || !ctx.kinds.includes(kind)) throw forbidden(kind === 'school' ? 'Schulveranstaltungen können nur Konten einer Schule anlegen.' : kind === 'municipal' ? 'Kommunale Veranstaltungen können nur Konten einer Gemeinde anlegen.' : 'Diese Art von Veranstaltung können Sie in diesem Rahmen nicht anlegen.');
    await createLimit(u.id);
    const v = normalize(body);
    const visibility = VIS_BY_CONTEXT[ctx.type].includes(v.visibility) ? v.visibility : VIS_BY_CONTEXT[ctx.type][0];
    const pricing = ctx.type === 'provider' ? v.pricing : 'free';
    if (v.title.length < 3) throw bad('invalid_event', 'Bitte prüfen Sie Ihre Angaben.', { title: 'Bitte geben Sie einen Titel mit mindestens 3 Zeichen ein, damit Sie den Entwurf wiederfinden.' });
    const id = `e-${randomUUID().slice(0, 8)}`; const ts = now();
    const providerId = ctx.type === 'provider' ? ctx.id : null; const communityId = ctx.type === 'community' ? ctx.id : null;
    const chosenTenant = providerId ? await resolveTenant(providerId, body.tenantId) : undefined;
    const tenantId = chosenTenant !== undefined && chosenTenant !== null ? chosenTenant : providerId ? (await db.prepare('SELECT tenant_id FROM providers WHERE id = ?').get(providerId))?.tenant_id : communityId ? (await db.prepare('SELECT tenant_id FROM communities WHERE id = ?').get(communityId))?.tenant_id : null;
    const assigned = providerId ? await resolveAssignment(u, providerId, body.communityId) || null : communityId;
    await transaction(db, async () => {
      await db.prepare(`INSERT INTO activities (id, provider_id, status, title, rule_freq, rule_time, rule_first, seats, details, created_at, updated_at, created_by, status_changed_at,
        tenant_id, community_id, kind, visibility, organizer_type, organizer_user_id, pricing) VALUES (?,?, 'draft', ?, 'once', ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, providerId, v.title, v.start || null, v.date || null, Number.isInteger(v.seats) ? v.seats : null,
          JSON.stringify({ description: v.description, category: v.category, cover: v.cover, end: v.end, place: v.place, publicVenue: v.publicVenue, accessibility: v.accessibility, tickets: pricing === 'paid' ? v.tickets : [] }),
          ts, ts, u.id, ts, tenantId || null, assigned, kind, visibility, ctx.type, u.id, pricing);
      await addHistory({ id }, 'created', null, 'draft', u, 'organizer');
    });
    const row = await getEvent(id);
    return { event: await dto(row, { row, u, level: 'manage' }) };
  });

  on('PUT', '/api/events/:id', async ({ req, params, body }) => {
    const u = await requireUser(req);
    return await transaction(db, async () => {
      const row = await getEvent(params.id);
      if (!row || !await canManage(u, row)) throw new HttpError(404, 'not_found', 'Diese Veranstaltung gibt es nicht oder Sie dürfen sie nicht bearbeiten.');
      const old = rowValues(row); const v = normalize(body);
      const booked = (await counts(row.id)).seats;
      if (EDITABLE.has(row.status)) {
        if (v.title.length < 3) throw bad('invalid_event', 'Bitte prüfen Sie Ihre Angaben.', { title: 'Bitte geben Sie einen Titel mit mindestens 3 Zeichen ein.' });
        if (Number.isNaN(v.seats)) throw bad('invalid_event', 'Bitte prüfen Sie Ihre Angaben.', { seats: 'Bitte eine ganze Zahl.' });
        const visibility = VIS_BY_CONTEXT[row.organizer_type].includes(v.visibility) ? v.visibility : row.visibility;
        const pricing = row.organizer_type === 'provider' ? v.pricing : 'free';
        const assigned = row.organizer_type === 'provider' ? await resolveAssignment(u, row.provider_id, body.communityId) : undefined;
        if (assigned !== undefined) await db.prepare('UPDATE activities SET community_id = ? WHERE id = ?').run(assigned, row.id);
        const tenant = row.organizer_type === 'provider' ? await resolveTenant(row.provider_id, body.tenantId) : undefined;
        if (tenant) await db.prepare('UPDATE activities SET tenant_id = ? WHERE id = ?').run(tenant, row.id);
        await db.prepare('UPDATE activities SET title = ?, rule_time = ?, rule_first = ?, seats = ?, visibility = ?, pricing = ?, details = ?, updated_at = ? WHERE id = ?')
          .run(v.title, v.start || null, v.date || null, v.seats, visibility, pricing,
            JSON.stringify({ description: v.description, category: v.category, cover: v.cover, end: v.end, place: v.place, publicVenue: v.publicVenue, accessibility: v.accessibility, tickets: pricing === 'paid' ? v.tickets : [] }), now(), row.id);
        const fresh = await getEvent(row.id);
        return { event: await dto(fresh, { row: fresh, u, level: 'manage' }) };
      }
      if (!LIVE_EDITABLE.has(row.status)) throw conflict('not_editable', `Im Status „${EVENT_STATUS_LABEL[row.status]}“ kann die Veranstaltung nicht bearbeitet werden.`);
      if (!await fullManager(u, row)) throw forbidden('Veröffentlichte Veranstaltungen ändert die Verwaltung (der Gemeinde oder Organisation). Die Redaktion bereitet nur Entwürfe vor.');
      // Nach der Freigabe: Titel, Art, Kategorie, Sichtbarkeit und Preise bleiben fest (sonst würde die Prüfung umgangen).
      const next = { ...old, description: v.description || old.description, date: v.date || old.date, start: v.start || old.start, end: v.end || old.end,
        place: v.place.name ? v.place : old.place, publicVenue: v.place.name ? v.publicVenue : old.publicVenue, accessibility: v.accessibility, seats: body.seats === undefined ? old.seats : v.seats };
      const fields = validateEvent(next, { kind: row.kind, todayIso: todayIso(), booked });
      if (Object.keys(fields).length) throw bad('invalid_event', 'Bitte prüfen Sie Ihre Angaben.', fields);
      const watched = { date: 'Datum', start: 'Beginn', end: 'Ende', placeName: 'Ort', address: 'Adresse' };
      const val = (x, k) => (k === 'placeName' ? x.place.name : k === 'address' ? x.place.address : x[k]);
      const changes = {};
      for (const k of [...Object.keys(watched), 'description', 'seats', 'accessibility']) if (JSON.stringify(val(old, k)) !== JSON.stringify(val(next, k))) changes[k] = [val(old, k), val(next, k)];
      if (!Object.keys(changes).length) return { event: await dto(row, { row, u, level: 'manage' }), changed: [] };
      await db.prepare('UPDATE activities SET rule_time = ?, rule_first = ?, seats = ?, details = ?, updated_at = ? WHERE id = ?').run(next.start, next.date, next.seats,
        JSON.stringify({ ...JSON.parse(row.details), description: next.description, end: next.end, place: next.place, publicVenue: next.publicVenue, accessibility: next.accessibility }), now(), row.id);
      await addHistory(row, 'updated', row.status, row.status, u, 'organizer', { detail: changes, affected: (await counts(row.id)).bookings });
      // Wesentliche Änderungen: alle Angemeldeten erfahren es im Postfach (kein stilles Ändern)
      const important = Object.keys(changes).filter((k) => watched[k]);
      if (important.length && row.status === 'published') {
        const lines = important.map((k) => `${watched[k]}: ${k === 'date' ? `${parseDate(changes[k][0]).toLocaleDateString('de-DE')} → ${parseDate(changes[k][1]).toLocaleDateString('de-DE')}` : `${changes[k][0]} → ${changes[k][1]}`}`);
        await notify(await participantIds(row.id), 'event_changed', `Geändert: ${row.title}`, `Die veranstaltende Seite hat die Veranstaltung geändert.\n${lines.join('\n')}\nWenn es für Sie nicht mehr passt, können Sie sich abmelden.`, `#/veranstaltung/${row.id}`);
      }
      const fresh = await getEvent(row.id);
      return { event: await dto(fresh, { row: fresh, u, level: 'manage' }), changed: Object.keys(changes), notified: important.length && row.status === 'published' ? (await participantIds(row.id)).length : 0 };
    });
  });

  // ---------- Statuswechsel ----------
  async function transition(u, id, action, reason, role) {
    const t = EVENT_TRANSITIONS[action];
    if (!t || t.who !== role) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    const why = typeof reason === 'string' ? reason.trim().slice(0, 1000) : '';
    return await transaction(db, async () => {
      const row = await getEvent(id);
      if (!row) throw new HttpError(404, 'not_found', 'Diese Veranstaltung gibt es nicht.');
      if (role === 'organizer' && !await canManage(u, row)) throw new HttpError(404, 'not_found', 'Diese Veranstaltung gibt es nicht oder Sie dürfen sie nicht verwalten.');
      if (role === 'organizer' && !await fullManager(u, row)) throw forbidden('Einreichen, Veröffentlichen und Absagen sind der Verwaltung (der Gemeinde oder Organisation) vorbehalten. Die Redaktion bereitet Entwürfe vor.');
      if (role === 'team' && row.status === 'draft') throw new HttpError(404, 'not_found', 'Diese Veranstaltung gibt es nicht.');
      // Phase 14: Statuswechsel derselben Veranstaltung laufen nacheinander (Zeilensperre erst NACH der Rechteprüfung,
      // damit Unbefugte nichts sperren). Danach wird der aktuelle Stand neu gelesen.
      await db.asSystem(() => db.prepare('SELECT 1 FROM activities WHERE id = ? FOR NO KEY UPDATE').get(row.id));
      Object.assign(row, await getEvent(row.id));
      // Absage ist idempotent: Eine zweite (gleichzeitige oder wiederholte) Absage ändert nichts, benachrichtigt niemanden
      // erneut und meldet den bestehenden Zustand – statt eines Fehlers, den Veranstalter als „hat nicht geklappt“ lesen.
      if (action === 'cancel' && row.status === 'cancelled') {
        return { event: await dto(row, { row, u, level: role === 'team' ? 'team' : 'manage' }), bookingsAffected: 0, alreadyCancelled: true };
      }
      if (t.review && !needsReview(row)) throw conflict('no_review', 'Diese Veranstaltung braucht keine Prüfung durch das Team. Sie kann direkt veröffentlicht werden.');
      const from = typeof t.from === 'function' ? t.from(row) : t.from;
      if (!from.includes(row.status)) throw conflict('invalid_transition', `Im Status „${EVENT_STATUS_LABEL[row.status]}“ ist das nicht möglich.`, { status: row.status });
      if (t.reason && why.length < 10) throw bad('reason_required', 'Bitte begründen Sie die Entscheidung in mindestens einem Satz (mindestens 10 Zeichen).', { reason: 'Bitte geben Sie eine konkrete Begründung an.' });
      if (t.checks) {
        if (row.pricing === 'paid' && ['submit', 'approve', 'publish', 'reinstate'].includes(action)) {
          throw conflict('payments_disabled', 'Kostenpflichtige Veranstaltungen können noch nicht eingereicht oder veröffentlicht werden: Der Ticketverkauf ist noch nicht freigeschaltet. Sie können den Entwurf aber vorbereiten.');
        }
        const fields = validateEvent(rowValues(row), { kind: row.kind, todayIso: todayIso(), booked: (await counts(row.id)).seats });
        if (action === 'reinstate') delete fields.date;
        if (Object.keys(fields).length) throw bad('incomplete', 'Es fehlen noch Angaben oder sie passen nicht zusammen.', fields);
        if (row.organizer_type === 'provider' && !(await db.prepare('SELECT verified FROM providers WHERE id = ?').get(row.provider_id))?.verified && action !== 'submit') {
          throw conflict('provider_unverified', 'Die Gruppe ist noch nicht verifiziert. Vor der ersten Veröffentlichung muss das CIRUNO-Team sie prüfen.');
        }
      }
      if (action === 'cancel' && startAt(row) <= clock()) throw conflict('already_started', 'Die Veranstaltung hat schon begonnen und kann nicht mehr abgesagt werden.');
      const affected = (({ bookings, tickets: t }) => bookings + t)(await counts(row.id)); // Anmeldungen + ausgegebene Tickets
      // Phase 22: Aussetzen, Wiederfreigeben und Absagen zuerst ins unabhängige Protokoll (sonst 503, nichts verändert):
      // eine alte Datenbanksicherung darf eine ausgesetzte oder abgesagte Veranstaltung nicht wieder öffnen.
      const journal = { suspend: 'suspevent', reinstate: 'reinevent', cancel: 'eventcancel' }[action];
      if (journal && deletions) await deletions.moderated(journal, row.id, role === 'team' ? 'team' : 'organizer');
      const ts = now();
      await db.prepare(`UPDATE activities SET status = ?, status_changed_at = ?, status_reason = ?, updated_at = ?,
        submitted_at = CASE WHEN ? = 'submitted' THEN ? ELSE submitted_at END,
        published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END,
        cancelled_at = CASE WHEN ? = 'cancelled' THEN ? ELSE cancelled_at END WHERE id = ?`)
        .run(t.to, ts, t.reason ? why : null, ts, t.to, ts, t.to, ts, t.to, ts, row.id);
      await addHistory(row, ACTION_EVENT[action], row.status, t.to, u, role === 'team' ? 'team' : 'organizer', { reason: why || null, affected });
      // Folgen für Angemeldete und Veranstalter
      const organizerIds = await organizerUserIds(row);
      if (action === 'cancel') {
        const ids = await participantIds(row.id);
        await db.prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancel_reason = 'event_cancelled' WHERE activity_id = ? AND status = 'active'").run(ts, row.id);
        if (tickets) await tickets.voidForEvent(row, u, why); // gültige Tickets werden ungültig, Kontingent geschlossen
        await notify(ids, 'event_cancelled', `Abgesagt: ${row.title}`, `Die Veranstaltung am ${parseDate(row.rule_first).toLocaleDateString('de-DE')} wurde abgesagt.\nBegründung: ${why}`, `#/veranstaltung/${row.id}`);
      }
      if (action === 'suspend') {
        await notify(await participantIds(row.id), 'event_suspended', `Vorläufig ausgesetzt: ${row.title}`, 'Das CIRUNO-Team prüft diese Veranstaltung. Ihre Anmeldung bleibt bestehen. Sie können sich jederzeit abmelden.', `#/veranstaltung/${row.id}`);
        await notify(organizerIds, 'moderation', `Ausgesetzt: ${row.title}`, `Das CIRUNO-Team hat Ihre Veranstaltung ausgesetzt.\nBegründung: ${why}\nSie können Einspruch einlegen.`, `#/veranstaltungen/verwalten/${row.id}`);
      }
      if (['approve', 'reject', 'request_changes', 'reinstate'].includes(action)) {
        const msg = { approve: ['Freigegeben', 'Ihre Veranstaltung ist geprüft. Sie können sie jetzt veröffentlichen.'], reject: ['Abgelehnt', `Begründung: ${why}\nSie können Einspruch einlegen.`],
          request_changes: ['Bitte überarbeiten', `Hinweis des Teams: ${why}`], reinstate: ['Wieder freigegeben', 'Ihre Veranstaltung ist wieder sichtbar.'] }[action];
        await notify(organizerIds, 'moderation', `${msg[0]}: ${row.title}`, msg[1], `#/veranstaltungen/verwalten/${row.id}`);
      }
      const fresh = await getEvent(row.id);
      return { event: await dto(fresh, { row: fresh, u, level: role === 'team' ? 'team' : 'manage' }), bookingsAffected: affected };
    });
  }
  async function organizerUserIds(row) {
    if (row.organizer_type === 'provider') return [...(await db.prepare("SELECT id FROM users WHERE role = 'provider' AND provider_id = ?").all(row.provider_id)).map((r) => r.id),
      ...(tenancy ? await tenancy.managersForProvider(row.provider_id) : []), ...(orgAccess ? await orgAccess.managers(row.provider_id) : [])];
    if (row.organizer_type === 'community') return await communities.staffOf(row.community_id, 'admin');
    return [row.organizer_user_id];
  }


  // ---------- Verwaltung: eigene Veranstaltungen, Teilnehmende ----------
  on('GET', '/api/me/events', async ({ req }) => {
    await sweep();
    const u = await requireUser(req);
    const ctxs = await contextsFor(u);
    const pids = ctxs.filter((c) => c.type === 'provider').map((c) => c.id);
    const cids = ctxs.filter((c) => c.type === 'community').map((c) => c.id);
    const inList = (a) => a.map(() => '?').join(',');
    const organized = await Promise.all((await db.prepare(`SELECT * FROM activities WHERE kind <> 'group_offer' AND (organizer_user_id = ? AND organizer_type = 'user'
      ${pids.length ? `OR provider_id IN (${inList(pids)}) AND organizer_type = 'provider'` : ''}
      ${cids.length ? `OR community_id IN (${inList(cids)}) AND organizer_type = 'community'` : ''}) ORDER BY rule_first IS NULL, rule_first DESC`).all(u.id, ...pids, ...cids))
      .map(async (row) => ({ ...await cardDto(row), statusLabel: EVENT_STATUS_LABEL[row.status], needsReview: needsReview(row), visibility: row.visibility, statusReason: row.status_reason, bookings: (await counts(row.id)).bookings, seats: row.seats, seatsTaken: (await counts(row.id)).seats })));
    const regs = await Promise.all((await db.prepare(`SELECT b.id AS booking_id, b.status AS booking_status, b.companions, b.cancel_reason, a.* FROM bookings b JOIN activities a ON a.id = b.activity_id
      WHERE b.user_id = ? AND a.kind <> 'group_offer' ORDER BY a.rule_first`).all(u.id))
      .map(async (r) => ({ ...await cardDto(r), statusLabel: EVENT_STATUS_LABEL[r.status], booking: { id: r.booking_id, status: r.booking_status, companions: r.companions, cancelledByOrganizer: r.cancel_reason === 'event_cancelled' } })));
    return { organized, registrations: regs };
  });

  on('GET', '/api/events/:id/participants', async ({ req, params }) => {
    const u = await requireUser(req);
    const row = await getEvent(params.id);
    // Teilnehmerlisten sieht nur die veranstaltende Seite – nicht das Team, nicht andere Gäste, nicht die Redaktion einer Gemeinde
    if (!row || !await fullManager(u, row)) throw new HttpError(404, 'not_found', 'Diese Veranstaltung gibt es nicht oder Sie dürfen sie nicht verwalten.');
    const rows = await db.prepare(`SELECT b.status, b.companions, b.created_at, b.cancelled_at, b.cancel_reason, p.display_name FROM bookings b JOIN user_profiles p ON p.user_id = b.user_id
      WHERE b.activity_id = ? ORDER BY b.status, b.created_at`).all(row.id);
    const guests = row.visibility === 'invite' ? await db.prepare(`SELECT g.joined_at, g.removed_at, g.user_id, p.display_name FROM event_guests g JOIN user_profiles p ON p.user_id = g.user_id WHERE g.activity_id = ? ORDER BY g.joined_at, g.ins_seq`).all(row.id) : [];
    const c = await counts(row.id);
    return {
      participants: rows.map((r) => ({ name: r.display_name, status: r.status, companions: r.companions, at: r.created_at, cancelledAt: r.cancelled_at, cancelledByOrganizer: r.cancel_reason === 'event_cancelled' })),
      guests: guests.map((g) => ({ id: g.user_id, name: g.display_name, joinedAt: g.joined_at, removed: !!g.removed_at })),
      totals: { bookings: c.bookings, seatsTaken: c.seats, seats: row.seats, seatsLeft: row.seats ? Math.max(0, row.seats - c.seats) : null },
    };
  });

  // ---------- Anmelden und Abmelden (kostenlose Veranstaltungen) ----------
  on('POST', '/api/events/:id/register', async ({ req, params, body }) => {
    const u = await requireUser(req);
    const companions = Number.isInteger(body.companions) ? body.companions : 0;
    if (companions < 0 || companions > 2) throw bad('invalid_booking', 'Sie können bis zu 2 Personen mitbringen.', { companions: 'Sie können bis zu 2 Personen mitbringen.' });
    try {
      return await transaction(db, async () => {
        const ctx = await access(req, params.id);
        const row = ctx.row;
        if (ctx.level === 'participant' || row.status !== 'published') throw conflict('not_open', 'Für diese Veranstaltung kann man sich nicht (mehr) anmelden.');
        if (row.pricing === 'paid') throw conflict('payments_disabled', 'Der Ticketverkauf ist noch nicht freigeschaltet.');
        if (await tickets?.usesTickets(row.id)) throw conflict('uses_tickets', 'Für diese Veranstaltung gibt es Tickets. Bitte wählen Sie ein Ticket aus.');
        if (startAt(row) <= clock()) throw conflict('already_started', 'Die Veranstaltung hat schon begonnen.');
        if (await db.prepare("SELECT 1 FROM bookings WHERE user_id = ? AND activity_id = ? AND status = 'active'").get(u.id, row.id)) throw conflict('already_booked', 'Sie sind schon angemeldet.');
        if (row.seats) {
          const { seats } = await counts(row.id);
          if (seats + 1 + companions > row.seats) { const left = Math.max(0, row.seats - seats); throw conflict('full', left ? `Es ${left === 1 ? 'ist nur noch 1 Platz' : `sind nur noch ${left} Plätze`} frei.` : 'Leider ist die Veranstaltung ausgebucht.', { seatsLeft: left }); }
        }
        await db.prepare(`INSERT INTO bookings (id, user_id, activity_id, date, status, first_visit, companions, created_at) VALUES (?,?,?,?, 'active', 0, ?, ?)`)
          .run(`b-${randomUUID().slice(0, 12)}`, u.id, row.id, row.rule_first, companions, now());
        const fresh = await getEvent(row.id);
        return { event: await dto(fresh, { ...ctx, row: fresh }) };
      });
    } catch (e) {
      if (isUniqueViolation(e, 'bookings')) throw conflict('already_booked', 'Sie sind schon angemeldet.');
      throw e;
    }
  });
  on('POST', '/api/events/:id/unregister', async ({ req, params }) => {
    const u = await requireUser(req);
    return await transaction(db, async () => {
      const row = await getEvent(params.id);
      const b = row && await db.prepare("SELECT id FROM bookings WHERE user_id = ? AND activity_id = ? AND status = 'active'").get(u.id, row.id);
      if (!b) throw new HttpError(404, 'not_found', 'Sie sind für diese Veranstaltung nicht angemeldet.');
      if (startAt(row) <= clock()) throw conflict('already_started', 'Die Veranstaltung hat schon begonnen.');
      await db.prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancel_reason = 'self' WHERE id = ?").run(now(), b.id);
      return { ok: true };
    });
  });

  // ---------- Private Einladungen ----------
  async function manageInvite(req, id) {
    const u = await requireUser(req);
    const row = await getEvent(id);
    if (!row || !await canManage(u, row)) throw new HttpError(404, 'not_found', 'Diese Veranstaltung gibt es nicht oder Sie dürfen sie nicht verwalten.');
    if (row.visibility !== 'invite') throw conflict('not_invite', 'Einladungslinks gibt es nur für private Einladungen.');
    return { u, row };
  }
  on('GET', '/api/events/:id/invites', async ({ req, params }) => {
    const { row } = await manageInvite(req, params.id);
    const ts = now();
    return { invites: (await db.prepare('SELECT * FROM event_invites WHERE activity_id = ? ORDER BY created_at DESC, ins_seq DESC').all(row.id)).map((i) => ({
      id: i.id, label: i.label, uses: i.uses, maxUses: i.max_uses, expiresAt: i.expires_at, revoked: !!i.revoked_at,
      active: !i.revoked_at && i.expires_at > ts && (i.max_uses === null || i.uses < i.max_uses) })) };
  });
  on('POST', '/api/events/:id/invites', async ({ req, params, body }) => {
    const { u, row } = await manageInvite(req, params.id);
    if (!['draft', 'published'].includes(row.status)) throw conflict('not_active', 'Für diese Veranstaltung können keine Einladungen mehr erstellt werden.');
    const days = Number.isInteger(body.days) && body.days >= 1 && body.days <= 30 ? body.days : 7;
    const maxUses = body.maxUses === null || body.maxUses === undefined || body.maxUses === '' ? null : Number(body.maxUses);
    if (maxUses !== null && !(Number.isInteger(maxUses) && maxUses >= 1 && maxUses <= 200)) throw bad('invalid_invite', 'Bitte eine Zahl zwischen 1 und 200.', { maxUses: 'Bitte eine Zahl zwischen 1 und 200.' });
    const token = randomBytes(32).toString('base64url'); const id = `ei-${randomUUID().slice(0, 8)}`;
    const expires = new Date(clock().getTime() + days * 86400000).toISOString();
    await db.prepare('INSERT INTO event_invites (id, activity_id, token_hash, label, created_by, created_at, expires_at, max_uses) VALUES (?,?,?,?,?,?,?,?)').run(id, row.id, sha256(token), str(body.label, 60), u.id, now(), expires, maxUses);
    return { invite: { id, token, expiresAt: expires, maxUses } };
  });
  on('POST', '/api/events/:id/invites/:iid/revoke', async ({ req, params }) => {
    const { row } = await manageInvite(req, params.id);
    const r = await db.prepare('UPDATE event_invites SET revoked_at = ? WHERE id = ? AND activity_id = ? AND revoked_at IS NULL').run(now(), params.iid, row.id);
    if (!r.changes) throw new HttpError(404, 'not_found', 'Diesen Einladungslink gibt es nicht.');
    return { ok: true };
  });
  on('POST', '/api/events/:id/guests/:uid/remove', async ({ req, params }) => {
    const { row } = await manageInvite(req, params.id);
    return await transaction(db, async () => {
      const r = await db.prepare('UPDATE event_guests SET removed_at = ? WHERE activity_id = ? AND user_id = ? AND removed_at IS NULL').run(now(), row.id, params.uid);
      if (!r.changes) throw new HttpError(404, 'not_found', 'Diesen Gast gibt es nicht.');
      await db.prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancel_reason = 'guest_removed' WHERE activity_id = ? AND user_id = ? AND status = 'active'").run(now(), row.id, params.uid);
      return { ok: true };
    });
  });
  async function findInvite(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    // Suche über den Prüfwert (Besitz des Links ist die Berechtigung); danach gezielte Freigabe nur für diese Veranstaltung
    const i = await db.asSystem(() => db.prepare('SELECT * FROM event_invites WHERE token_hash = ?').get(sha256(token)));
    if (!i) return null;
    await db.grant('event', i.activity_id);
    const row = await getEvent(i.activity_id);
    const valid = !i.revoked_at && i.expires_at > now() && (i.max_uses === null || i.uses < i.max_uses) && row && ['draft', 'published'].includes(row.status);
    if (valid) await db.grant('event_invite', i.activity_id);
    return { i, row, valid };
  }
  on('GET', '/api/event-invites/:token', async ({ req, params }) => {
    await inviteTryLimit(ipOf(req));
    const r = await findInvite(params.token);
    if (!r) throw new HttpError(404, 'not_found', 'Diese Einladung gibt es nicht.');
    if (!r.valid) throw new HttpError(410, 'invite_invalid', 'Diese Einladung gilt nicht mehr.');
    const u = await currentUser(req);
    // Vorschau ohne Adresse und ohne Gästeliste
    return { event: { title: r.row.title, date: r.row.rule_first, start: r.row.rule_time, host: await name(r.row.organizer_user_id), cover: JSON.parse(r.row.details).cover, district: JSON.parse(r.row.details).place?.district || '' },
      alreadyGuest: !!(u && await isGuest(r.row.id, u.id)), eventId: r.row.id };
  });
  on('POST', '/api/event-invites/:token/accept', async ({ req, params }) => {
    const u = await requireUser(req);
    await inviteTryLimit(u.id);
    return await transaction(db, async () => {
      const r = await findInvite(params.token);
      if (!r) throw new HttpError(404, 'not_found', 'Diese Einladung gibt es nicht.');
      if (!r.valid) throw new HttpError(410, 'invite_invalid', 'Diese Einladung gilt nicht mehr.');
      const g = await db.prepare('SELECT removed_at FROM event_guests WHERE activity_id = ? AND user_id = ?').get(r.row.id, u.id);
      if (g && g.removed_at) throw forbidden('Die Gastgeberin oder der Gastgeber hat Sie von dieser Einladung entfernt.');
      if (!g) {
        await db.prepare('INSERT INTO event_guests (activity_id, user_id, invite_id, joined_at) VALUES (?,?,?,?)').run(r.row.id, u.id, r.i.id, now());
        await db.prepare('UPDATE event_invites SET uses = uses + 1 WHERE id = ?').run(r.i.id);
      }
      return { eventId: r.row.id };
    });
  });

  // ---------- CIRUNO-Team: Prüfung und Aussetzen ----------
  on('GET', '/api/team/events', async ({ req, query }) => {
    await requireTeam(req);
    await sweep();
    const status = query.get('status');
    // Private Einladungen erscheinen hier nur, wenn sie gemeldet wurden
    const rows = await db.prepare(`SELECT * FROM activities WHERE kind <> 'group_offer' AND status <> 'draft' ${status && EVENT_STATUS_LABEL[status] ? 'AND status = ?' : ''}
      AND (visibility <> 'invite' OR id IN (SELECT target_id FROM reports WHERE target_type = 'activity'))
      ORDER BY COALESCE(submitted_at, updated_at)`).all(...(status && EVENT_STATUS_LABEL[status] ? [status] : []));
    const countsBy = Object.fromEntries((await db.prepare("SELECT status, COUNT(*) AS n FROM activities WHERE kind <> 'group_offer' AND status <> 'draft' AND (visibility <> 'invite' OR id IN (SELECT target_id FROM reports WHERE target_type = 'activity')) GROUP BY status").all()).map((r) => [r.status, r.n]));
    const openReports = async (id) => (await db.prepare("SELECT COUNT(*) AS n FROM reports WHERE target_type = 'activity' AND target_id = ? AND status IN ('open', 'in_review')").get(id)).n;
    return { events: await Promise.all(rows.map(async (r) => ({ ...await cardDto(r), statusLabel: EVENT_STATUS_LABEL[r.status], visibility: r.visibility, needsReview: needsReview(r), submittedAt: r.submitted_at, openReports: await openReports(r.id),
      changedAfterApproval: !!await db.prepare("SELECT 1 FROM activity_events WHERE activity_id = ? AND action = 'updated'").get(r.id) }))), counts: countsBy };
  });
  on('POST', '/api/team/events/:id/:action', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    return await transition(u, params.id, params.action, body.reason, 'team');
  });

  // Allgemeine Statusaktionen der veranstaltenden Seite (als letzte Route, damit register/unregister Vorrang haben)
  on('POST', '/api/events/:id/:action', async ({ req, params, body }) => {
    const u = await requireUser(req);
    return await transition(u, params.id, params.action, body.reason, 'organizer');
  }, {
    // Absage: READ COMMITTED mit Zeilensperre statt SERIALIZABLE. Gleichzeitige Einlass-Scans ändern Tickets derselben
    // Veranstaltung; unter SERIALIZABLE musste die Absage dann wiederholt neu anlaufen (Phase 13: „mehrfach ausgeführt“).
    // Korrektheit: Bestellungen, Weitergaben und Statuswechsel sperren dieselbe Veranstaltungszeile; Tickets werden nur
    // bedingt (status = 'valid') ungültig bzw. eingecheckt – jedes Ticket endet in genau einem Zustand.
    isolation: (params) => (params.action === 'cancel' ? 'READ COMMITTED' : undefined),
  });

  /** Öffentlich auffindbare, kommende Veranstaltungen (für Gemeindeseiten und „Entdecken“) */
  async function publicCards({ providerIds = null, tenantId = null, q = '', category = '', limit = 50 } = {}) {
    await sweep();
    const where = ["kind <> 'group_offer'", "status = 'published'", "visibility = 'public'", 'rule_first >= ?']; const args = [todayIso()];
    if (providerIds) { if (!providerIds.length) return []; where.push(`provider_id IN (${providerIds.map(() => '?').join(',')})`, "organizer_type = 'provider'"); args.push(...providerIds); }
    if (tenantId) { where.push('tenant_id = ?'); args.push(tenantId); }
    let rows = await db.prepare(`SELECT * FROM activities WHERE ${where.join(' AND ')} ORDER BY rule_first, rule_time`).all(...args);
    if (category) rows = rows.filter((r) => JSON.parse(r.details).category === category);
    if (q) rows = rows.filter((r) => `${r.title} ${JSON.parse(r.details).description} ${JSON.parse(r.details).place?.name} ${JSON.parse(r.details).place?.district}`.toLowerCase().includes(q));
    return await cardsFor(rows.slice(0, limit));
  }
  /** Alle Veranstaltungen eines offiziellen Gemeinde-Kontos, jeder Status (nur für die Verwaltung der Gemeinde) */
  async function forProvider(providerId) {
    await sweep();
    return await Promise.all((await db.prepare("SELECT * FROM activities WHERE kind <> 'group_offer' AND organizer_type = 'provider' AND provider_id = ? ORDER BY rule_first IS NULL, rule_first DESC").all(providerId))
      .map(async (row) => ({ ...await cardDto(row), statusLabel: EVENT_STATUS_LABEL[row.status], needsReview: needsReview(row), visibility: row.visibility, bookings: (await counts(row.id)).bookings, seats: row.seats, seatsTaken: (await counts(row.id)).seats,
        community: row.community_id ? await db.prepare('SELECT slug, name FROM communities WHERE id = ?').get(row.community_id) || null : null })));
  }

  return { setTickets: (t) => { tickets = t; }, setDeletions, teamTransition: async (u, id, action, reason) => await transition(u, id, action, reason, 'team'), getEvent, canManage, manageRole, forCommunity, organizerUserIds, addHistory, dto, access, cardDto, publicCards, forProvider };
}
