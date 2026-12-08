// Zustand des Prototyps: im Speicher + localStorage (nur im Browser der testenden Person).
// Keine Datenbank, kein Server, keine echten Nachrichten.
import * as seed from './seed.js';
import { occurrences, parseDate, isoDate, addDays, today, daysBetween, timeMinus } from './dates.js';

const KEY = 'sencon-prototyp-v1';
const listeners = new Set();

function clone(x) { return JSON.parse(JSON.stringify(x)); }

function initialState() {
  return {
    v: 1,
    user: null,
    search: { plz: '', when: 'all', dist: 10, interests: [], more: { daytime: [], cost: 'all', access: [], effort: [], size: [], kind: 'all' }, sort: 'match' },
    saved: [],
    regs: [],
    messages: [],
    activities: clone(seed.ACTIVITIES),
    pending: clone(seed.PENDING_ACTIVITIES),
    placeChanges: clone(seed.PLACE_CHANGES),
    providers: clone(seed.PROVIDERS),
    questions: clone(seed.QUESTIONS),
    reports: clone(seed.REPORTS),
    notPickedUp: clone(seed.NOT_PICKED_UP),
    pickups: clone(seed.PICKUP_STATUS),
    otherRegs: clone(seed.OTHER_REGISTRATIONS),
    timeEntries: clone(seed.TIME_ENTRIES),
    attendance: { 'a12_2026-12-06': {} },
    providerContacts: { p1: ['gerd', 'helga'] },
    drafts: {},
    log: [],
    seq: 1,
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = JSON.parse(raw); if (s.v === 1) return s; }
  } catch (e) { /* ignorieren */ }
  return initialState();
}

export const store = {
  state: load(),
  get() { return this.state; },
  update(fn) {
    fn(this.state);
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch (e) { /* ignorieren */ }
    listeners.forEach((l) => l());
  },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  reset() { localStorage.removeItem(KEY); this.state = initialState(); listeners.forEach((l) => l()); },
  nextId(prefix) { const id = `${prefix}${this.state.seq}`; this.state.seq += 1; return id; },
};

// ---------- Auswahlfunktionen ----------
export const S = () => store.state;
export const activity = (id) => S().activities.find((a) => a.id === id) || S().pending.find((a) => a.id === id);
export const provider = (id) => S().providers.find((p) => p.id === id);
export const contact = (key) => seed.CONTACTS[key] || (S().customContacts || {})[key];
export const category = (id) => seed.CATEGORIES.find((c) => c.id === id);
export const occList = (act, n = 6) => occurrences(act, n);
export function occById(occId) {
  const [actId, date] = occId.split('_');
  const act = activity(actId);
  return act ? { id: occId, actId, date, time: act.rule.time } : null;
}
export const reg = (id) => S().regs.find((r) => r.id === id);
export const activeRegFor = (occId) => S().regs.find((r) => r.occId === occId && r.status === 'active');

/** Teilnahmezahlen eines Termins (Beispielzahlen + eigene Anmeldung) */
export function counts(act, date) {
  const idx = occList(act, 6).findIndex((o) => o.date === date);
  const wobble = idx < 0 ? 0 : [0, -1, 1, -2, 0, -1][idx];
  let total = Math.max(1, act.regCount + wobble);
  let fresh = Math.max(0, act.newCount + (idx > 1 ? -1 : 0));
  const own = S().regs.filter((r) => r.actId === act.id && r.date === date && r.status === 'active');
  own.forEach((r) => { total += 1 + r.companions; if (r.firstVisit) fresh += 1; });
  return { total, fresh };
}
export function isFull(act, date) {
  if (!act.signup?.limited) return false;
  if ((act.fullDates || []).includes(date)) return !activeRegFor(`${act.id}_${date}`);
  return counts(act, date).total >= act.signup.seats;
}
export function seatsLeft(act, date) {
  if (!act.signup?.limited) return null;
  return Math.max(0, act.signup.seats - counts(act, date).total);
}

export function nextOcc(act) {
  return occList(act, 6).find((o) => !isFull(act, o.date)) || occList(act, 1)[0];
}

// ---------- Filter und Passung (PRD §7.3) ----------
const DAYTIME = (time) => { const h = Number(time.split(':')[0]); return h < 12 ? 'vormittags' : h < 17 ? 'nachmittags' : 'abends'; };
export { DAYTIME };

export function whenMatches(when, date) {
  const now = today();
  const d = parseDate(date);
  const diff = daysBetween(now, d);
  const wd = d.getDay();
  switch (when) {
    case 'today': return diff === 0;
    case 'tomorrow': return diff === 1;
    case 'weekend': return diff >= 0 && diff <= 6 && (wd === 0 || wd === 6);
    case 'thisweek': return diff >= 0 && diff <= 6;
    case 'nextweek': return diff >= 7 && diff <= 13;
    default: return diff >= 0 && diff <= 27;
  }
}

export function matchScore(act, occ) {
  const u = S().user;
  const interests = u?.interests?.length ? u.interests : S().search.interests;
  let score = 0;
  score += interests.length ? (act.categories.some((c) => interests.includes(c)) ? 40 : 0) : 20;
  const radius = S().search.dist || 10;
  score += Math.max(0, 30 * (1 - act.distanceKm / radius));
  const times = u?.times || [];
  if (!times.length) score += 10; else score += times.includes(DAYTIME(occ.time)) || (times.includes('wochenende') && [0, 6].includes(parseDate(occ.date).getDay())) ? 20 : 5;
  if (act.rule.freq !== 'once') score += 10;
  return score;
}

/** Liefert Termine (je Aktivität der nächste passende) nach Filtern */
export function search(opts = {}) {
  const s = { ...S().search, ...opts };
  const res = [];
  for (const act of S().activities) {
    if (!welcomeConfirmed(act)) continue; // D-05: nur Aktivitäten mit geprüfter Zusage
    if (act.distanceKm > s.dist) continue;
    if (s.interests.length && !act.categories.some((c) => s.interests.includes(c))) continue;
    const m = s.more;
    if (m.cost === 'free' && act.cost.kind === 'paid') continue;
    if (m.cost === 'upto10' && act.cost.kind === 'paid' && act.cost.amount > 10) continue;
    if (m.access.includes('stepfree') && act.access.stepfree !== 'ja') continue;
    if (m.access.includes('seating') && !act.access.seating) continue;
    if (m.access.includes('wc') && !act.access.wc) continue;
    if (m.access.includes('transit') && transitMeters(act) >= 300) continue;
    if (m.effort.length && !m.effort.includes(String(act.effort))) continue;
    if (m.size.length) {
      const [lo] = act.group; const sz = lo <= 8 && act.group[1] <= 12 ? 'klein' : act.group[1] <= 20 ? 'mittel' : 'gross';
      if (!m.size.includes(sz)) continue;
    }
    if (m.kind === 'regular' && act.rule.freq === 'once') continue;
    if (m.kind === 'once' && act.rule.freq !== 'once') continue;
    // Zugänglichkeitsvorlieben aus dem Profil als harte Filter (PRO-05)
    const ua = S().user?.access || [];
    if (ua.includes('stepfree') && act.access.stepfree !== 'ja') continue;
    if (ua.includes('seating') && !act.access.seating) continue;
    const occs = occList(act, 6).filter((o) => whenMatches(s.when, o.date) && (!m.daytime.length || m.daytime.includes(DAYTIME(o.time))));
    if (!occs.length) continue;
    const occ = occs[0];
    res.push({ act, occ, score: matchScore(act, occ) });
  }
  const sorters = {
    match: (a, b) => b.score - a.score || a.occ.date.localeCompare(b.occ.date) || a.occ.time.localeCompare(b.occ.time),
    date: (a, b) => a.occ.date.localeCompare(b.occ.date) || timeKey(a.occ.time) - timeKey(b.occ.time),
    distance: (a, b) => a.act.distanceKm - b.act.distanceKm,
  };
  res.sort(sorters[s.sort] || sorters.match);
  if (s.sort === 'match') {
    // Vielfalt: höchstens 2 Termine pro Anbieter unter den ersten 10
    const seen = {}; const head = []; const tail = [];
    res.forEach((r) => { seen[r.act.providerId] = (seen[r.act.providerId] || 0) + 1; (head.length < 10 && seen[r.act.providerId] <= 2 ? head : tail).push(r); });
    return head.concat(tail);
  }
  return res;
}
export const transitMeters = (act) => Number((act.access.transit.match(/(\d+) m$/) || [])[1] || 999);
const timeKey = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

export function similar(act, n = 3) {
  return S().activities
    .filter((a) => a.id !== act.id && welcomeConfirmed(a))
    .map((a) => ({ a, s: (a.categories.some((c) => act.categories.includes(c)) ? 50 : 0) - a.distanceKm }))
    .sort((x, y) => y.s - x.s)
    .slice(0, n)
    .map((x) => x.a);
}

// ---------- Nachrichten (simuliert) ----------
export function addMessage(m) {
  store.update((s) => {
    s.messages.unshift({ id: store.nextId('m'), at: m.at || 'gerade eben', read: false, ...m });
  });
}

export function pickupTime(act) { return timeMinus(act.rule.time, 10); }

/**
 * Treffpunkt-Telefon (NEW-06, SAF-15, SAFETY §5.1): bevorzugt ein Diensttelefon,
 * eine private Nummer nur mit dokumentierter Zustimmung. Ohne Freigabe: null → Team-Telefon.
 * Die Nummer der Vertretung ist nur dem Team bekannt und wird Personen nie angezeigt.
 */
export function meetingPhone(act) {
  const c = contact(act.contact);
  if (!c?.phone) return null;
  const released = /^(Diensttelefon|Infotheke|Service-Telefon|Vereinshandy)/.test(c.phoneKind || '') || /\(freigegeben\)/.test(c.phoneKind || '');
  return released ? { number: c.phone, label: c.phoneKind } : null;
}

/**
 * „Neue willkommen“ ist zugesagt und geprüft (D-05, NEW-01, SAF-30–33):
 * Anbieter verifiziert, Ansprechperson und eine andere Person als Vertretung benannt und bestätigt,
 * Neuen-Treffpunkt beschrieben, Aktivität nicht ausgesetzt. Im Pilot wird nur veröffentlicht, was das erfüllt.
 */
export function welcomeConfirmed(act) {
  if (!act || act.hidden || act.welcomePromise === false) return false;
  const p = provider(act.providerId);
  if (!p?.verified) return false;
  const c = contact(act.contact), d = contact(act.deputy);
  if (!c || !d || act.contact === act.deputy) return false;
  if (c.confirmed === false || d.confirmed === false) return false;
  return !!(act.meeting?.label && act.meeting?.text);
}

export function logAccess(what) {
  store.update((s) => { s.log.unshift({ at: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), what }); s.log = s.log.slice(0, 40); });
}

export { isoDate, addDays };
