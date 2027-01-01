// Verbindung zur CIRUNO-API. Alle echten Daten (Aktivitäten, Konto, Anmeldungen) kommen vom Server.
import { setTeamContact } from './seed.js';
import { store } from './store.js';
import { setNow } from './dates.js';
import { setProviderContext } from '../pages/provider/nav.js';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || 'Da ist etwas schiefgelaufen. Bitte versuchen Sie es noch einmal.');
    this.status = status; this.code = body?.error || 'unknown'; this.fields = body?.fields || {};
  }
}

export async function api(path, { method = 'GET', body, timeout = 0 } = {}) {
  // Der Server nimmt schreibende Anfragen nur als JSON an (auch Schutz vor Formular-CSRF).
  if (body === undefined && method !== 'GET') body = {};
  // timeout (ms): Anfrage nach dieser Zeit abbrechen. Das Ergebnis ist dann UNBEKANNT – der Server kann sie trotzdem verarbeitet haben.
  const ctl = timeout ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeout) : 0;
  let res; let data = null;
  try {
    res = await fetch(path, { method, credentials: 'same-origin', signal: ctl?.signal, headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
    try { data = await res.json(); } catch { /* keine JSON-Antwort oder abgebrochen */ }
  } catch {
    throw new ApiError(0, ctl?.signal.aborted
      ? { error: 'timeout', message: 'Der Server hat nicht rechtzeitig geantwortet. Bitte versuchen Sie es noch einmal.' }
      : { error: 'offline', message: 'Keine Verbindung zu CIRUNO. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal.' });
  } finally { clearTimeout(timer); }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const meta = { devDelivery: false, today: null, loaded: false };

const LOCAL_REG_FIELDS = ['phase', 'feedback', 'followup21', 'nobody', 'pickupUnconfirmed'];

function toReg(b, old) {
  const local = Object.fromEntries(LOCAL_REG_FIELDS.map((k) => [k, old?.[k] ?? null]));
  return { phase: 'booked', ...local, ...b, phase: local.phase || 'booked', occId: `${b.actId}_${b.date}` };
}

/** Öffentliche Aktivitäten neu laden */
export async function loadActivities() {
  const data = await api('/api/activities');
  store.update((s) => {
    const extra = s.activities.filter((a) => a.public === false && !data.activities.some((x) => x.id === a.id));
    s.activities = [...data.activities.map((a) => ({ ...a, public: true })), ...extra];
    s.providers = data.providers;
    s.contacts = { ...(s.contacts || {}), ...data.contacts };
  });
}

/** Konto und eigene Anmeldungen neu laden */
export async function loadMe() {
  const { user } = await api('/api/me');
  setProviderContext(user);
  if (!user) {
    store.update((s) => { s.user = null; s.regs = []; });
    provider.loaded = false;
    return null;
  }
  if (user.role === 'provider') { await loadProvider(user); return user; }
  if (user.role === 'team') {
    store.update((s) => { s.user = { interests: [], times: [], access: [], digest: null, prefsDone: true, ...user }; s.regs = []; });
    return user;
  }
  const data = await api('/api/me/bookings');
  store.update((s) => {
    s.user = { interests: [], times: [], access: [], digest: null, prefsDone: false, ...(s.user && s.user.id === user.id ? s.user : {}), ...user };
    if (!s.search.plz) s.search.plz = user.plz;
    const old = Object.fromEntries(s.regs.map((r) => [r.id, r]));
    s.regs = data.bookings.map((b) => toReg(b, old[b.id])).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // Telefonnummer am Treffpunkt und Hinweise gibt der Server nur für eigene Anmeldungen heraus.
    for (const a of data.activities) {
      const i = s.activities.findIndex((x) => x.id === a.id);
      if (i < 0) s.activities.push(a);
      else s.activities[i] = { ...s.activities[i], meetingPhone: a.meetingPhone ?? null, notice: a.notice ?? null, public: a.public };
    }
    s.contacts = { ...(s.contacts || {}), ...data.contacts };
  });
  return user;
}

/** Erster Start: Zeit, Aktivitäten, Konto */
export async function bootstrap() {
  const m = await api('/api/meta');
  Object.assign(meta, m, { loaded: true });
  setTeamContact(m.contact);
  setNow(m.now);
  await loadActivities();
  await loadMe();
}

export async function refreshAll() {
  await loadActivities();
  await loadMe();
}

/** Anbieterbereich: eigene Aktivitäten (auch unveröffentlichte) und Teilnehmerlisten. Nur im Speicher, nicht im localStorage. */
export const provider = { loaded: false, data: null, error: null, lists: {} };

export async function loadProvider(user) {
  const data = await api('/api/provider/activities');
  provider.data = data; provider.loaded = true; provider.error = null; provider.lists = {};
  store.update((s) => {
    if (user) s.user = { interests: [], times: [], access: [], digest: null, prefsDone: true, ...user };
    s.regs = [];
    for (const a of data.activities) {
      const i = s.activities.findIndex((x) => x.id === a.id);
      if (i < 0) s.activities.push(a); else s.activities[i] = { ...s.activities[i], ...a, meetingPhone: s.activities[i].meetingPhone };
    }
    if (!s.providers.some((p) => p.id === data.provider.id)) s.providers.push(data.provider);
    s.contacts = { ...(s.contacts || {}), ...data.contacts };
  });
}

/** Teilnehmerliste eines Termins (aus der Datenbank) */
export async function loadBookingList(actId, date) {
  const r = await api(`/api/provider/activities/${encodeURIComponent(actId)}/bookings?date=${date}`);
  provider.lists[`${actId}_${date}`] = r;
  return r;
}
