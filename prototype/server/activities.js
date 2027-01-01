// Fachlogik für Aktivitäten: Eingaben normalisieren und prüfen, Statusübergänge, Prüfliste für das Team.
// Alles hier läuft auf dem Server; die Oberfläche zeigt nur die Ergebnisse an.
import { CATEGORIES } from '../src/data/seed.js';
import { contentFlags } from '../src/data/content.js';
import { DISTRICTS, districtKm } from '../src/data/districts.js';
import { parseDate, isoDate, addDays, occurrences } from '../src/data/dates.js';

const CATEGORY_IDS = new Set(CATEGORIES.map((c) => c.id));
const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const PHOTOS = new Set(['wald', 'kaffee', 'setzlinge', 'werkzeug', 'farben', 'schach']);

// ---------- Statusmodell ----------

export const STATUS_LABEL = {
  draft: 'Entwurf', submitted: 'Eingereicht', in_review: 'In Prüfung', changes_requested: 'Überarbeitung erforderlich',
  published: 'Veröffentlicht', rejected: 'Abgelehnt', suspended: 'Ausgesetzt',
};
/** Status, in denen die Gruppe Inhalte ändern darf */
export const EDITABLE = new Set(['draft', 'changes_requested']);

/**
 * Erlaubte Übergänge. Jede Aktion ist genau einer Rolle zugeordnet; alles andere lehnt der Server ab.
 * reason: Begründung Pflicht · checks: vor dem Übergang muss die Prüfliste fehlerfrei sein
 */
export const TRANSITIONS = {
  submit:          { role: 'provider', from: ['draft', 'changes_requested'], to: 'submitted', event: 'submitted', checks: 'submit' },
  withdraw:        { role: 'provider', from: ['submitted'], to: 'draft', event: 'withdrawn' },
  start_review:    { role: 'team', from: ['submitted'], to: 'in_review', event: 'review_started' },
  request_changes: { role: 'team', from: ['submitted', 'in_review'], to: 'changes_requested', event: 'changes_requested', reason: true },
  approve:         { role: 'team', from: ['submitted', 'in_review'], to: 'published', event: 'approved', checks: 'publish' },
  reject:          { role: 'team', from: ['submitted', 'in_review'], to: 'rejected', event: 'rejected', reason: true },
  suspend:         { role: 'team', from: ['published'], to: 'suspended', event: 'suspended', reason: true },
  reinstate:       { role: 'team', from: ['suspended'], to: 'published', event: 'reinstated', checks: 'publish' },
};

// ---------- Eingaben ----------

const s = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v) => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN; return Number.isInteger(n) ? n : null; };
const bool = (v) => v === true || v === 'yes' || v === 'ja';

/** Wiederholung in Worten, wie in den Beispieldaten */
export function recurringLabel(freq, first) {
  if (!freq || !first) return '';
  const d = parseDate(first); const wd = WD[d.getDay()];
  if (freq === 'weekly') return `jeden ${wd}`;
  if (freq === 'biweekly') return `alle 2 Wochen ${wd.toLowerCase()}s`;
  if (freq === 'monthly') return `jeden ${Math.ceil(d.getDate() / 7)}. ${wd} im Monat`;
  return `einmalig am ${d.getDate()}. ${MONTHS[d.getMonth()]}`;
}

/** Erster Termin: das gewählte Datum oder der nächste passende Wochentag danach */
function alignFirst(firstDate, weekday, freq) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDate || '')) return null;
  let d = parseDate(firstDate);
  if (Number.isNaN(d.getTime())) return null;
  if (freq !== 'once' && weekday !== null) { let guard = 0; while (d.getDay() !== weekday && guard++ < 7) d = addDays(d, 1); }
  return isoDate(d);
}

/** Ausnahmen wie „24.12. und 31.12.“ in Datumsangaben ab dem ersten Termin umwandeln */
function parseExceptions(text, first) {
  if (!text || !first) return [];
  const start = parseDate(first);
  const out = [];
  for (const m of text.matchAll(/(\d{1,2})\.(\d{1,2})\.(\d{4})?/g)) {
    const [, dd, mm, yyyy] = m;
    let y = yyyy ? Number(yyyy) : start.getFullYear();
    let d = new Date(y, Number(mm) - 1, Number(dd));
    if (!yyyy && d < start) d = new Date(y + 1, Number(mm) - 1, Number(dd));
    if (d.getMonth() === Number(mm) - 1) out.push(isoDate(d));
  }
  return [...new Set(out)].sort();
}

/**
 * Wandelt die Eingabe der Gruppe in Spalten und Details um. Unbekannte Felder werden verworfen.
 * Gibt außerdem leichte Formfehler zurück (für Entwürfe), die vollständige Prüfung macht validateForSubmit.
 */
export function normalizeInput(body) {
  const b = body && typeof body === 'object' ? body : {};
  const rule = b.rule && typeof b.rule === 'object' ? b.rule : {};
  const freq = ['once', 'weekly', 'biweekly', 'monthly'].includes(rule.freq) ? rule.freq : 'weekly';
  const weekday = int(rule.weekday); const wdOk = weekday !== null && weekday >= 0 && weekday <= 6 ? weekday : null;
  const time = /^([01]?\d|2[0-3]):[0-5]\d$/.test(s(rule.time, 5)) ? s(rule.time, 5).padStart(5, '0') : '';
  const first = alignFirst(s(rule.firstDate, 10), wdOk, freq);
  const exceptionsText = s(rule.exceptions, 200);
  const cost = b.cost && typeof b.cost === 'object' ? b.cost : {};
  const costKind = ['free', 'donation', 'paid'].includes(cost.kind) ? cost.kind : 'free';
  const amount = typeof cost.amount === 'number' || typeof cost.amount === 'string' ? Number(String(cost.amount).replace(',', '.')) : NaN;
  const access = b.access && typeof b.access === 'object' ? b.access : {};
  const place = b.place && typeof b.place === 'object' ? b.place : {};
  const meeting = b.meeting && typeof b.meeting === 'object' ? b.meeting : {};
  const group = Array.isArray(b.group) ? [int(b.group[0]), int(b.group[1])] : [null, null];
  const seats = b.seats === null || b.seats === undefined || b.seats === '' ? null : int(b.seats);
  const district = DISTRICTS.some(([n]) => n === b.district) ? b.district : '';
  const schedule = (Array.isArray(b.schedule) ? b.schedule : []).slice(0, 5)
    .map((r) => (Array.isArray(r) ? [s(r[0], 5), s(r[1], 120)] : ['', ''])).filter(([t, x]) => t || x);

  const columns = {
    title: s(b.title, 70),
    contact_key: s(b.contact, 40) || null,
    deputy_key: s(b.deputy, 40) || null,
    rule_freq: freq,
    rule_time: time || null,
    rule_first: first,
    seats: seats !== null && seats > 0 ? seats : null,
    welcome_promise: b.welcomePromise === true ? 1 : 0,
  };
  const details = {
    categories: (Array.isArray(b.categories) ? b.categories : []).filter((c) => CATEGORY_IDS.has(c)).slice(0, 2),
    photo: PHOTOS.has(b.photo) ? b.photo : null,
    district,
    distanceKm: districtKm(district),
    place: { name: s(place.name, 100), address: s(place.address, 140) },
    what: s(b.what, 400),
    schedule,
    effort: [1, 2, 3].includes(int(b.effort)) ? int(b.effort) : null,
    effortNote: s(b.effortNote, 160),
    durationMin: int(b.durationMin),
    group: group[0] !== null || group[1] !== null ? group : null,
    ageMix: s(b.ageMix, 60),
    cost: { kind: costKind, ...(costKind === 'paid' && Number.isFinite(amount) ? { amount: Math.round(amount * 100) / 100 } : {}), note: s(cost.note, 120) },
    bring: s(b.bring, 160),
    skills: ['keine', 'Grundkenntnisse', 'erfahren'].includes(b.skills) ? b.skills : 'keine',
    access: { stepfree: ['ja', 'teilweise', 'nein'].includes(access.stepfree) ? access.stepfree : null, seating: bool(access.seating), wc: bool(access.wc), transit: s(access.transit, 120) },
    outdoor: bool(b.outdoor),
    weather: s(b.weather, 200),
    meeting: { label: s(meeting.label, 80), text: s(meeting.text, 300), photo: null },
    meetPhone: b.meetPhone === 'service' ? 'service' : 'person',
    calls: b.calls === 'self' ? 'self' : 'team',
    signupLimited: seats !== null,
    weekday: wdOk,
    exceptionsText,
    cancelledDates: parseExceptions(exceptionsText, first),
    recurringLabel: recurringLabel(freq, first),
  };
  const fields = {};
  if (columns.title.length < 3) fields.title = 'Bitte geben Sie einen Titel mit mindestens 3 Zeichen ein, damit Sie den Entwurf wiederfinden.';
  if (seats !== null && !(seats >= 1 && seats <= 200)) fields.seats = 'Bitte eine Zahl zwischen 1 und 200.';
  return { columns, details, fields };
}

/** Vollständige Prüfung vor dem Einreichen. Schlüssel entsprechen den Feldern im Assistenten. */
export function validateForSubmit(columns, details, { todayIso, ownContacts }) {
  const e = {};
  const flag = (k, v) => { const f = contentFlags(v); if (f.length && !e[k]) e[k] = `Bitte entfernen Sie ${f.join(' und ')}. Das ist auf CIRUNO nicht erlaubt.`; };
  if (columns.title.length < 5) e.title = 'Bitte geben Sie einen Titel mit mindestens 5 Zeichen ein.';
  flag('title', columns.title);
  if (!details.categories.length) e.categories = 'Bitte wählen Sie mindestens eine Kategorie.';
  if (!details.district) e.district = 'Bitte wählen Sie den Stadtteil.';
  if (!details.place.name) e.placeName = 'Bitte nennen Sie den Ort.';
  if (!/\b\d{5}\b/.test(details.place.address)) e.address = 'Bitte geben Sie die Adresse mit Postleitzahl an.';
  flag('address', details.place.address);
  if (details.what.length < 20) e.what = 'Bitte beschreiben Sie in 1 bis 3 Sätzen, was passiert.';
  flag('what', details.what);
  if (!details.schedule.some(([t, x]) => t && x)) e.schedule = 'Bitte geben Sie mindestens eine Zeile mit Uhrzeit und Beschreibung an.';
  if (!details.effort) e.effort = 'Bitte wählen Sie, wie anstrengend es ist.';
  if (!(details.durationMin >= 15 && details.durationMin <= 600)) e.duration = 'Bitte geben Sie die Dauer in Minuten an (15 bis 600).';
  const [gMin, gMax] = details.group || [];
  if (!(gMin >= 1 && gMax >= gMin && gMax <= 500)) e.group = 'Bitte geben Sie eine Spanne an, z. B. 8 bis 15.';
  if (details.cost.kind === 'paid' && !(details.cost.amount > 0)) e.costAmount = 'Bitte geben Sie den Betrag an.';
  flag('costNote', details.cost.note);
  if (!details.bring) e.bring = 'Bitte ausfüllen, notfalls mit „Nichts“.';
  if (!details.access.stepfree) e.stepfree = 'Bitte wählen Sie eine Antwort.';
  if (!details.access.transit) e.transit = 'Bitte nennen Sie die nächste Haltestelle.';
  if (details.outdoor && !details.weather) e.weather = 'Bitte sagen Sie, was bei schlechtem Wetter passiert.';
  if (!columns.rule_time) e.time = 'Bitte geben Sie die Uhrzeit an.';
  if (columns.rule_freq !== 'once' && details.weekday === null) e.weekday = 'Bitte wählen Sie den Wochentag.';
  if (!columns.rule_first) e.firstDate = 'Bitte wählen Sie den ersten Termin.';
  else if (columns.rule_first <= todayIso) e.firstDate = 'Der erste Termin muss in der Zukunft liegen.';
  else if (columns.rule_freq === 'monthly' && parseDate(columns.rule_first).getDate() > 28) e.firstDate = 'Bei monatlichen Terminen bitte einen der ersten vier Wochentage im Monat wählen.';
  const c = ownContacts[columns.contact_key], d = ownContacts[columns.deputy_key];
  if (!c) e.contact = 'Bitte wählen Sie die Ansprechperson.';
  else if (!c.confirmed) e.contact = 'Diese Person ist noch nicht von der verantwortlichen Person bestätigt.';
  if (!d) e.deputy = 'Bitte wählen Sie eine Vertretung.';
  else if (c && c.key === d.key) e.deputy = 'Die Vertretung muss eine andere Person sein als die Ansprechperson.';
  else if (!d.confirmed) e.deputy = 'Diese Person ist noch nicht von der verantwortlichen Person bestätigt.';
  if (!details.meeting.label) e.meetLabel = 'Bitte nennen Sie den Treffpunkt.';
  if (!details.meeting.text) e.meetText = 'Bitte beschreiben Sie kurz, wie man den Treffpunkt findet.';
  flag('meetText', details.meeting.text);
  if (!columns.welcome_promise) e.promise = 'Ohne diese Zusage kann die Aktivität nicht auf CIRUNO erscheinen.';
  return e;
}

/** In welchem Schritt des Assistenten ein Feld steht (für die Fehleranzeige) */
export const FIELD_STEP = {
  title: 1, categories: 1, district: 1, placeName: 1, address: 1,
  what: 2, schedule: 2, effort: 2, duration: 2, group: 2, costAmount: 2, costNote: 2, bring: 2, stepfree: 2, transit: 2, weather: 2, seats: 2,
  time: 3, weekday: 3, firstDate: 3, exceptions: 3,
  contact: 4, deputy: 4, meetLabel: 4, meetText: 4, promise: 4,
};

/**
 * Prüfliste für das Team: fehlende, widersprüchliche oder unzulässige Angaben.
 * level 'error' blockiert die Freigabe, 'warning' muss das Team bewusst abwägen.
 */
export function reviewChecks(row, { provider, contacts, todayIso }) {
  const details = JSON.parse(row.details);
  const out = [];
  const add = (level, text) => out.push({ level, text });
  const own = Object.fromEntries(Object.values(contacts).filter((c) => c.provider_id === row.provider_id).map((c) => [c.key, c]));
  const columns = { title: row.title, contact_key: row.contact_key, deputy_key: row.deputy_key, rule_freq: row.rule_freq, rule_time: row.rule_time, rule_first: row.rule_first, welcome_promise: row.welcome_promise };
  const fieldErrors = validateForSubmit(columns, normalizedDetails(details), { todayIso, ownContacts: own });
  if (row.status === 'published' || row.status === 'suspended') delete fieldErrors.firstDate; // laufende Reihe: der erste Termin darf in der Vergangenheit liegen
  for (const [k, msg] of Object.entries(fieldErrors)) add('error', `${FIELD_LABEL[k] || k}: ${msg}`);
  if (!provider?.verified) add('error', 'Die Gruppe ist noch nicht verifiziert (ANB-02). Vor der ersten Veröffentlichung muss die Gruppe geprüft sein.');
  if (row.rule_freq && row.rule_first && !occurrences({ id: row.id, rule: { freq: row.rule_freq, time: row.rule_time, first: row.rule_first } }, 1, todayIso).length) add('error', 'Es gibt keinen kommenden Termin.');
  const [, gMax] = details.group || [];
  if (row.seats && gMax && row.seats < gMax) add('warning', `Weniger Plätze (${row.seats}) als die übliche Gruppengröße (bis ${gMax}).`);
  if (details.place?.address && !/\b543\d\d\b/.test(details.place.address)) add('warning', 'Die Postleitzahl liegt nicht in der Pilotstadt (543xx).');
  if (details.cost?.kind === 'paid' && details.cost.amount > 10) add('warning', `Der Betrag (${details.cost.amount} €) ist höher als 10 €. Bitte Angemessenheit prüfen.`);
  const c = contacts[row.contact_key];
  if (details.meetPhone === 'person' && c && !c.phone_released) add('warning', 'Die Ansprechperson hat ihr Telefon nicht freigegeben. Bei „Niemand da?“ wird das Team-Telefon genannt.');
  if (!out.some((x) => x.level === 'error')) add('ok', 'Alle Pflichtangaben sind vollständig und stimmig.');
  return out;
}

/** Ältere Datensätze (Beispieldaten) haben nicht alle Felder des Assistenten */
function normalizedDetails(d) {
  return {
    categories: d.categories || [], district: d.district || '', place: d.place || { name: d.placeName || '', address: '' },
    what: d.what || '', schedule: d.schedule || [], effort: d.effort || null, durationMin: d.durationMin ?? null, group: d.group || null,
    cost: d.cost || { kind: 'free' }, bring: d.bring || '', access: d.access || {}, outdoor: !!d.outdoor, weather: d.weather || '',
    weekday: d.weekday ?? 0, meeting: d.meeting || {},
  };
}

export const FIELD_LABEL = {
  title: 'Titel', categories: 'Kategorie', district: 'Stadtteil', placeName: 'Ort', address: 'Adresse', what: 'Beschreibung', schedule: 'Ablauf',
  effort: 'Anstrengung', duration: 'Dauer', group: 'Gruppengröße', costAmount: 'Kosten', costNote: 'Kosten', bring: 'Mitbringen', stepfree: 'Stufenlos',
  transit: 'Haltestelle', weather: 'Wetter', seats: 'Plätze', time: 'Uhrzeit', weekday: 'Wochentag', firstDate: 'Erster Termin', exceptions: 'Ausnahmen',
  contact: 'Ansprechperson', deputy: 'Vertretung', meetLabel: 'Treffpunkt', meetText: 'Treffpunkt', promise: 'Zusage „Neue willkommen“',
};
