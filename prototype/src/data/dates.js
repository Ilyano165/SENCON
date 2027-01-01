// Datums- und Terminlogik (deutsche Formate, Europe/Berlin vereinfacht als lokale Zeit)
import { DEMO_NOW } from './seed.js';

const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const WD_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function isoDate(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}
export function addDays(date, n) { const d = new Date(date); d.setDate(d.getDate() + n); return d; }
export function daysBetween(a, b) { return Math.round((parseDate(isoDate(b)) - parseDate(isoDate(a))) / 86400000); }
// Aktuelle Zeit der Anwendung. Der Server gibt sie vor (echte Zeit oder SENCON_NOW für Tests und Demos).
let NOW_OVERRIDE = null;
export function setNow(iso) { NOW_OVERRIDE = iso ? new Date(iso) : null; }
export const today = () => (NOW_OVERRIDE ? new Date(NOW_OVERRIDE) : new Date(DEMO_NOW));

export function weekday(iso) { return WD[parseDate(iso).getDay()]; }
export function weekdayShort(iso) { return WD_SHORT[parseDate(iso).getDay()]; }
/** "Samstag, 12. Dezember" */
export function longDate(iso) { const d = parseDate(iso); return `${WD[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`; }
/** "Sa, 12.12." */
export function shortDate(iso) { const d = parseDate(iso); return `${WD_SHORT[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}.`; }
/** "12.12.2026" */
export function numDate(iso) { const d = parseDate(iso); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`; }

/** Relative Bezeichnung: Heute, Morgen, Übermorgen oder Wochentag */
export function relativeDay(iso) {
  const diff = daysBetween(today(), parseDate(iso));
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Morgen';
  if (diff === -1) return 'Gestern';
  return weekday(iso);
}
/** "Morgen, 9:30 Uhr" oder "Samstag, 12. Dezember, 10:00 Uhr" */
export function whenLabel(iso, time) {
  const rel = relativeDay(iso);
  if (rel === 'Heute' || rel === 'Morgen') return `${rel}, ${longDate(iso).split(', ')[1]} · ${time} Uhr`;
  return `${longDate(iso)} · ${time} Uhr`;
}
/** Uhrzeit minus Minuten, z. B. ("10:00", 10) → "9:50" */
export function timeMinus(time, min) {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m - min;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
export function timePlus(time, min) { return timeMinus(time, -min); }
export function durationLabel(min) {
  if (min < 60) return `${min} Minuten`;
  const h = Math.floor(min / 60), r = min % 60;
  const hs = h === 1 ? '1 Stunde' : `${h} Stunden`;
  if (!r) return hs;
  if (r === 30) return `${h === 1 ? '1½' : h + '½'} Stunden`;
  return `${hs} ${r} Min.`;
}

function nextAfter(d, rule) {
  const step = rule.freq === 'weekly' ? 7 : rule.freq === 'biweekly' ? 14 : null;
  if (step) return addDays(d, step);
  // monatlich: gleicher n-ter Wochentag im Folgemonat
  const nth = Math.ceil(d.getDate() / 7), wd = d.getDay();
  const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  let count = 0;
  while (true) { if (next.getDay() === wd) { count++; if (count === nth) break; } next.setDate(next.getDate() + 1); }
  return next;
}

/**
 * Die nächsten n Termine einer Aktivität ab dem Tag `fromIso` (Standard: heute).
 * Vergangene Termine werden übersprungen. Wird auf Server und im Browser gleich berechnet.
 */
export function occurrences(activity, n = 6, fromIso = isoDate(today())) {
  const { rule } = activity;
  const out = [];
  let d = parseDate(rule.first);
  let guard = 0;
  while (isoDate(d) < fromIso && rule.freq !== 'once' && guard++ < 520) d = nextAfter(d, rule);
  if (rule.freq === 'once' && isoDate(d) < fromIso) return out;
  for (let i = 0; i < n; i++) {
    out.push({ id: `${activity.id}_${isoDate(d)}`, actId: activity.id, date: isoDate(d), time: rule.time });
    if (rule.freq === 'once') break;
    d = nextAfter(d, rule);
  }
  return out;
}

/** Ist `dateIso` ein regulärer Termin dieser Aktivität (ab `fromIso`)? */
export function isOccurrence(activity, dateIso, fromIso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso || '') || dateIso < fromIso) return false;
  return occurrences(activity, 60, fromIso).some((o) => o.date === dateIso);
}
