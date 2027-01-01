// Kalenderdateien (iCalendar, RFC 5545) für einen Termin – Phase 15.
// - Zeiten werden aus Ortszeit (Europe/Berlin) nach UTC umgerechnet und mit „Z“ geschrieben: Das verstehen alle gängigen
//   Kalender (Apple, Google, Outlook, Thunderbird) ohne eigene Zeitzonen-Definition, auch über die Zeitumstellung hinweg.
// - Ganztägige Termine (ohne Uhrzeit) als DATE-Werte; DTEND ist der Folgetag (exklusiv, wie RFC 5545 es verlangt).
// - Inhalt: Titel, Ort (nur, was die Person ohnehin sehen darf), kurzer Hinweis, Link zur Seite. Keine Teilnehmenden,
//   keine Kontaktdaten, keine Ansprechpersonen-Telefonnummern.

const TZ = 'Europe/Berlin';

/** Ortszeit (Europe/Berlin) → Date in UTC. Berücksichtigt Sommer-/Winterzeit. */
export function berlinToUtc(date, time = '00:00') {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  // Versatz der Zeitzone zu diesem Zeitpunkt bestimmen (zweimal, damit auch Zeiten nahe der Umstellung stimmen)
  const offset = (t) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(t)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t);
}

const utcStamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const dateValue = (iso) => iso.replace(/-/g, '');
const nextDay = (iso) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
/** Text nach RFC 5545 maskieren */
const text = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
/** Zeilen auf 75 Oktette falten (UTF-8-sicher: nie mitten in einem Zeichen) */
function fold(line) {
  const out = []; let cur = ''; let bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/**
 * @param {object} e
 * @param {string} e.uid        eindeutig und stabil (gleicher Termin → gleiche UID, damit Kalender aktualisieren statt doppeln)
 * @param {string} e.title
 * @param {string} e.date       YYYY-MM-DD (Ortszeit)
 * @param {string|null} e.start HH:MM oder null (ganztägig)
 * @param {string|null} e.end   HH:MM oder null
 * @param {number} [e.durationMin] falls kein Ende angegeben
 * @param {string} [e.location]
 * @param {string} [e.description]
 * @param {string} [e.url]
 * @param {boolean} [e.cancelled]
 * @param {Date} [e.now]
 */
export function buildIcs(e) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CIRUNO//Termine//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${e.uid}`, `DTSTAMP:${utcStamp(e.now || new Date())}`];
  if (!e.start) {
    lines.push(`DTSTART;VALUE=DATE:${dateValue(e.date)}`, `DTEND;VALUE=DATE:${dateValue(nextDay(e.date))}`);
  } else {
    const start = berlinToUtc(e.date, e.start);
    let end = e.end ? berlinToUtc(e.date, e.end) : new Date(start.getTime() + (e.durationMin || 60) * 60000);
    if (end <= start) end = new Date(end.getTime() + 24 * 3600000); // Ende nach Mitternacht
    lines.push(`DTSTART:${utcStamp(start)}`, `DTEND:${utcStamp(end)}`);
  }
  lines.push(`SUMMARY:${text(e.cancelled ? `Abgesagt: ${e.title}` : e.title)}`);
  if (e.location) lines.push(`LOCATION:${text(e.location)}`);
  if (e.description || e.url) lines.push(`DESCRIPTION:${text([e.description, e.url].filter(Boolean).join('\n\n'))}`);
  if (e.url) lines.push(`URL:${e.url}`);
  lines.push(`STATUS:${e.cancelled ? 'CANCELLED' : 'CONFIRMED'}`, 'TRANSP:OPAQUE', 'END:VEVENT', 'END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/** Dateiname ohne Sonderzeichen (für Content-Disposition) */
export const icsFilename = (title, date) => `ciruno-${String(title).toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'termin'}-${date}.ics`;
