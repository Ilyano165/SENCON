// JSON-API von CIRUNO. Alle Prüfungen (Validierung, Rollen, Eigentum, Kapazität) passieren hier auf dem Server.
import { transaction, isUniqueViolation } from './db.js';
import { createAuth, parseCookies, sessionCookie, COOKIE, CODE_TTL_MIN } from './auth.js';
import { createDelivery } from './delivery.js';
import { contactError, normalizeContact, contactType } from '../src/data/contact.js';
import { occurrences, isOccurrence, isoDate } from '../src/data/dates.js';
import { seedDatabase } from './seed.js';
import { buildIcs, icsFilename } from './calendar.js';
import { normalizeInput, validateForSubmit, reviewChecks, TRANSITIONS, EDITABLE, STATUS_LABEL, FIELD_STEP } from './activities.js';
import { randomUUID } from 'node:crypto';
import { HttpError, bad, readJson, readRaw, RawResponse, send, str, STREAM, limiter, clientIp } from './http.js';
import { registerCommunities } from './modules/communities.js';
import { registerTickets } from './modules/tickets.js';
import { registerEvents } from './modules/events.js';
import { registerModeration } from './modules/moderation.js';
import { createNotifier, registerNotifications } from './modules/notifications.js';
import { createTenancy, registerMunicipalities } from './modules/municipalities.js';
import { createMedia } from './modules/media.js';
import { createStorage } from './storage.js';
import { createOrgAccess, registerOrganizations, ensureOrgSlugs } from './modules/organizations.js';
import { registerOffers } from './modules/offers.js';
import { registerPayments } from './modules/payments.js';
import { registerSocial } from './modules/social.js';
import { registerChat } from './modules/chat.js';
import { createPilotGate, registerPilot } from './modules/pilot.js';
import { createOps, isDbUnavailable, quantileOf } from './modules/ops.js';
import { createDeletions } from './modules/deletions.js';

const PILOT_CLOSED = 'CIRUNO läuft gerade als begleiteter Pilot. Neue Konten gibt es nur für eingeladene Testpersonen – bitte mit genau der E-Mail-Adresse, an die Ihre Einladung ging. Bei Fragen hilft das CIRUNO-Team.';

export { HttpError };

// ---------- Hilfsfunktionen ----------

/** Startzeitpunkt eines Termins in lokaler Zeit */
function startOf(date, time) {
  const [y, m, d] = date.split('-').map(Number); const [h, mi] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi);
}

// ---------- API ----------

export async function createApi({ db, config, clock = () => new Date(), secret, ops = createOps() }) {
  const auth = createAuth(db, secret, clock);
  const delivery = createDelivery(db, { ...config, secret: secret || config.secret });
  const codeIpLimit = limiter(db, 'auth.code_ip', 60, 3600 * 1000); // Begrenzung pro IP für Code-Anforderungen

  const todayIso = () => isoDate(clock());

  // --- Datenzugriff ---
  const contactsById = async () => Object.fromEntries((await db.prepare('SELECT * FROM contacts').all()).map((c) => [c.key, c]));
  const providersById = async () => Object.fromEntries((await db.prepare('SELECT * FROM providers').all()).map((p) => [p.id, p]));

  function rowToActivity(row) {
    const details = JSON.parse(row.details);
    return {
      ...details,
      id: row.id, providerId: row.provider_id, status: row.status, title: row.title,
      contact: row.contact_key, deputy: row.deputy_key,
      rule: row.rule_freq ? { freq: row.rule_freq, time: row.rule_time, first: row.rule_first } : null,
      signup: row.seats ? { limited: true, seats: row.seats } : { limited: false },
      welcomePromise: !!row.welcome_promise, confirmedAt: row.confirmed_at,
    };
  }

  /** „Neue willkommen“ zugesagt und geprüft (D-05, NEW-01): nur dann öffentlich. */
  function qualifies(row, providers, contacts) {
    if (row.kind !== 'group_offer' || row.status !== 'published' || !row.welcome_promise || !row.rule_freq) return false;
    if (!providers[row.provider_id]?.verified) return false;
    const c = contacts[row.contact_key], d = contacts[row.deputy_key];
    if (!c || !d || c.key === d.key || !c.confirmed || !d.confirmed) return false;
    if (c.provider_id !== row.provider_id || d.provider_id !== row.provider_id) return false;
    const m = JSON.parse(row.details).meeting;
    return !!(m?.label && m?.text);
  }

  async function occCounts(activityId, date) {
    // Zählfunktion statt Zeilen (Row-Level Security: fremde Buchungen sind nicht lesbar, ihre Anzahl zählt aber für die Kapazität)
    const r = await db.prepare('SELECT seats, fresh, active FROM ciruno_booking_stats(ARRAY[?]::text[], ?::date)').get(activityId, date);
    return { total: Number(r?.seats || 0), fresh: Number(r?.fresh || 0), bookings: Number(r?.active || 0) };
  }

  async function withOccurrences(act, seats) {
    const occs = await Promise.all(occurrences(act, 6, todayIso()).map(async (o) => {
      const c = await occCounts(act.id, o.date);
      return { date: o.date, time: o.time, total: c.total, fresh: c.fresh, seatsLeft: seats ? Math.max(0, seats - c.total) : null, full: !!seats && c.total >= seats };
    }));
    return { ...act, occs };
  }

  function meetingPhone(c) {
    return c?.phone && c.phone_released ? { number: c.phone, label: c.phone_kind } : null;
  }
  const publicContact = (c) => c && ({ key: c.key, name: c.name, fullName: c.full_name, role: c.role, initials: c.initials, color: c.color });
  const publicProvider = (p) => ({ id: p.id, name: p.name, short: p.short_name, type: p.kind, verified: !!p.verified, verifiedAt: p.verified_at, reference: p.reference, website: p.website });

  // Öffentliche Antwort: nur diese Felder der Erwartungskarte, nie das ganze Datenbankobjekt.
  const PUBLIC_DETAIL_KEYS = ['categories', 'photo', 'photoPos', 'durationMin', 'district', 'distanceKm', 'place', 'what', 'schedule', 'effort', 'effortNote',
    'group', 'ageMix', 'cost', 'bring', 'skills', 'access', 'weather', 'outdoor', 'description', 'recurringLabel', 'cancelledDates'];
  async function publicActivityDto(row) {
    const d = JSON.parse(row.details);
    const pick = Object.fromEntries(PUBLIC_DETAIL_KEYS.filter((k) => d[k] !== undefined).map((k) => [k, d[k]]));
    const meeting = d.meeting ? { label: d.meeting.label, text: d.meeting.text, photo: d.meeting.photo || null, sketch: d.meeting.sketch || null } : null;
    const act = {
      ...pick, meeting, id: row.id, providerId: row.provider_id, title: row.title, contact: row.contact_key, deputy: row.deputy_key,
      rule: { freq: row.rule_freq, time: row.rule_time, first: row.rule_first },
      signup: row.seats ? { limited: true, seats: row.seats } : { limited: false },
      welcomePromise: !!row.welcome_promise, confirmedAt: row.confirmed_at,
    };
    return await withOccurrences(act, row.seats);
  }

  async function publicActivities() {
    const providers = await providersById(), contacts = await contactsById();
    return await Promise.all((await db.prepare("SELECT * FROM activities WHERE status = 'published' AND kind = 'group_offer' ORDER BY id").all())
      .filter((row) => qualifies(row, providers, contacts))
      .map(publicActivityDto));
  }
  async function publicActivity(id) {
    const row = await db.prepare('SELECT * FROM activities WHERE id = ?').get(id);
    if (!row || !qualifies(row, await providersById(), await contactsById())) return null;
    return row;
  }

  function bookingDto(b) {
    return { id: b.id, actId: b.activity_id, date: b.date, time: b.rule_time, status: b.status, firstVisit: !!b.first_visit, companions: b.companions,
      callWish: b.call_wish ? { phone: b.call_phone, status: 'offen' } : null, question: b.question, createdAt: b.created_at, cancelledAt: b.cancelled_at, cancelReason: b.cancel_reason };
  }
  const userDto = (u) => u && ({ id: u.id, firstName: u.first_name, contact: u.contact, contactType: u.contact_type, plz: u.plz, role: u.role, providerId: u.provider_id });
  // Eigenes Konto mit privaten Angaben (Kontakt, PLZ): nur über ciruno_account_private() – liefert nur für die Person
  // selbst, das Team oder Systemarbeit eine Zeile (Spaltenrechte, Migration 016).
  const PUBLIC_USER_COLS = 'id, first_name, role, provider_id, is_seed, created_at';
  async function ownAccount(u) {
    if (!u) return null;
    const priv = await db.prepare('SELECT contact, contact_type, plz FROM ciruno_account_private(?)').get(u.id);
    return { ...u, ...(priv || {}) };
  }

  // --- Anfrage-Kontext ---
  async function currentUser(req) {
    const u = await auth.userForToken(parseCookies(req.headers.cookie)[COOKIE]);
    if (u) await db.setUser(u.id); // Kontext für Row-Level Security (gilt bis zum Ende der Anfrage-Transaktion)
    return u;
  }
  async function requireUser(req) {
    const u = await currentUser(req);
    if (!u) throw new HttpError(401, 'login_required', 'Bitte melden Sie sich zuerst an.');
    return u;
  }
  async function requireProvider(req) {
    const u = await requireUser(req);
    if (u.role !== 'provider' || !u.provider_id) throw new HttpError(403, 'forbidden', 'Dieser Bereich ist nur für Gruppen zugänglich.');
    return u;
  }
  async function requireTeam(req) {
    const u = await requireUser(req);
    if (u.role !== 'team') throw new HttpError(403, 'forbidden', 'Dieser Bereich ist nur für das CIRUNO-Team zugänglich.');
    return u;
  }
  async function ownActivity(user, id) {
    const row = await db.prepare('SELECT * FROM activities WHERE id = ?').get(id);
    // Fremde Aktivitäten werden wie nicht vorhandene behandelt, damit nichts über sie preisgegeben wird.
    if (!row || row.kind !== 'group_offer' || row.provider_id !== user.provider_id) throw new HttpError(404, 'not_found', 'Diese Aktivität gibt es in Ihrer Gruppe nicht.');
    return row;
  }

  const ipOf = (req) => clientIp(req, config.trustProxy || 0);
  const rateLimitIp = (req) => codeIpLimit(ipOf(req));
  // Phase 17: Code-Prüfungen je IP über alle Adressen (gegen Raten bei vielen fremden Adressen). Großzügig für gemeinsame WLANs.
  const verifyIpLimit = limiter(db, 'auth.verify_ip', 120, 3600 * 1000, 'Zu viele Anmeldeversuche von diesem Anschluss. Bitte warten Sie eine Stunde oder rufen Sie das CIRUNO-Team an.');

  // ---------- Endpunkte ----------
  const routes = [];
  let deletionLogOk = true; // Phase 20: false = Löschprotokoll-Abgleich gescheitert → Instanz nimmt keine Anfragen an
  // opts.raw: { types, max } – Body als Binärdaten statt JSON (nur für Bild-Uploads)
  // opts.tx: false – ohne Anfrage-Transaktion (dauerhaft offene Datenströme)
  // opts.isolation: 'READ COMMITTED' – für Endpunkte, die gezielt mit Zeilensperren und bedingten Zählern arbeiten
  //   (Ticketbestellung, Einlass): Bei vielen gleichzeitigen Anfragen warten sie aufeinander, statt sich gegenseitig abzubrechen.
  const on = (method, pattern, handler, opts = {}) => routes.push({ method, pattern, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler, raw: opts.raw || null, tx: opts.tx !== false,
    isolation: opts.isolation || 'SERIALIZABLE',
    literal: pattern.split('/').filter((x) => x && !x.startsWith(':')).length });

  // Pilotbetrieb (Phase 15/16): neue Konten nur für zugelassene Testpersonen – feste Liste oder Team-Einladung (modules/pilot.js)
  const pilotGate = createPilotGate({ db, config, clock });
  on('GET', '/api/meta', () => ({ now: clock().toISOString(), today: todayIso(), devDelivery: delivery.mode === 'dev', deliveryConfigured: delivery.mode !== 'none',
    channels: delivery.channels, operation: config.operation || 'pilot', deployment: config.deployment || 'local',
    // Phase 16: öffentliche Kontaktangaben des Teams (aus der Betriebskonfiguration); null = noch nicht eingetragen
    contact: config.contact || { phone: null, phoneHours: null, email: null } }));

  on('GET', '/api/activities', async () => {
    const providers = await providersById(), contacts = await contactsById();
    const acts = await publicActivities();
    const used = new Set(acts.flatMap((a) => [a.contact, a.deputy]));
    return {
      activities: acts,
      providers: Object.values(providers).filter((p) => p.verified).map(publicProvider),
      contacts: Object.fromEntries([...used].map((k) => [k, publicContact(contacts[k])])),
    };
  });

  on('GET', '/api/activities/:id', async ({ params }) => {
    const row = await publicActivity(params.id);
    if (!row) throw new HttpError(404, 'not_found', 'Diese Aktivität ist nicht (mehr) verfügbar.');
    return { activity: await publicActivityDto(row) };
  });

  // Kalenderdatei für einen Termin einer öffentlichen Aktivität (Phase 15). Nur, was die Detailseite ohnehin zeigt:
  // Titel, Treffpunkt mit Adresse (öffentlicher Ort), Dauer, Link. Keine Teilnehmenden, keine Kontaktdaten.
  const appUrl = (req) => config.publicUrl || `http://${String(req.headers.host || 'localhost').replace(/[^\w.:-]/g, '')}`;
  on('GET', '/api/activities/:id/calendar.ics', async ({ params, query, req }) => {
    const row = await publicActivity(params.id);
    if (!row) throw new HttpError(404, 'not_found', 'Diese Aktivität ist nicht (mehr) verfügbar.');
    const date = str(query.get('date') || '', 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isOccurrence(rowToActivity(row), date, todayIso())) throw bad('invalid_date', 'Für diesen Tag gibt es keinen kommenden Termin.');
    const d = JSON.parse(row.details);
    const place = d.place || {};
    const ics = buildIcs({
      uid: `${row.id}-${date}@ciruno`, title: row.title, date, start: row.rule_time || null, end: null, durationMin: d.durationMin || 90,
      location: [place.name, place.address].filter(Boolean).join(', '),
      description: [d.meeting?.label ? `Treffpunkt: ${d.meeting.label}` : '', 'Bei Fragen oder wenn Sie nicht kommen können: Ihren Termin in CIRUNO öffnen.'].filter(Boolean).join('\n'),
      url: `${appUrl(req)}/#/aktivitaet/${encodeURIComponent(row.id)}?termin=${date}`, now: clock(),
    });
    return new RawResponse('text/calendar; charset=utf-8', ics, 'no-store', `attachment; filename="${icsFilename(row.title, date)}"`);
  });

  // --- Anmeldung mit Einmal-Code ---
  on('POST', '/api/auth/request-code', async ({ body, req }) => {
    const err = contactError(body.contact);
    if (err) throw bad('invalid_contact', err, { contact: err });
    // Phase 16: Schutzfeld gegen Anmelde-Bots. Menschen sehen es nicht; wird es ausgefüllt, gibt es ehrlich einen Fehler (keinen Schein-Erfolg).
    if (str(body.website || '', 200).trim()) throw bad('bot_suspected', 'Die Anfrage sieht automatisiert aus. Bitte laden Sie die Seite neu oder rufen Sie das CIRUNO-Team an.');
    await rateLimitIp(req);
    if (delivery.mode === 'none') throw new HttpError(503, 'delivery_unavailable', 'Der Versand von Codes ist noch nicht eingerichtet. Bitte rufen Sie das CIRUNO-Team an.');
    const contact = normalizeContact(body.contact);
    const channel = contactType(contact) === 'sms' ? 'sms' : 'email';
    // Ehrlich vorab: Ist für diesen Weg überhaupt ein Versand eingerichtet? (SMS: noch kein Anbieter)
    if (!delivery.channels[channel]) throw new HttpError(503, 'channel_unavailable', 'Codes per SMS können wir noch nicht verschicken. Bitte melden Sie sich mit Ihrer E-Mail-Adresse an oder rufen Sie das CIRUNO-Team an.', { contact: 'Codes per SMS können wir noch nicht verschicken. Bitte verwenden Sie Ihre E-Mail-Adresse.' });
    // Phase 17: Code ZUERST in einer eigenen kurzen Transaktion festschreiben, DANN verschicken. Vorher lief der Versand
    // mitten in der Anfrage-Transaktion: Bei einem Serialisierungskonflikt (z. B. Doppelklick) wurde sie wiederholt – die
    // Person bekam dann eine E-Mail mit einem Code, der wegen des Rollbacks nie gespeichert war („falscher Code“).
    const issued = await db.tx(async () => { await currentUser(req); return await auth.issueCode(contact); });
    if (issued.error) throw new HttpError(429, 'too_many_codes', 'Sie haben zu oft einen Code angefordert. Bitte versuchen Sie es in einer Stunde erneut oder rufen Sie uns an.');
    const sent = await delivery.send({ channel, to: contact, purpose: 'login_code', subject: 'Ihr CIRUNO-Code',
      text: `Ihr CIRUNO-Code: ${issued.code}\n\nEr gilt ${CODE_TTL_MIN} Minuten. Geben Sie ihn niemandem weiter – auch nicht dem CIRUNO-Team.\n\nSie haben keinen Code angefordert? Dann können Sie diese Nachricht ignorieren.` });
    // Phase 15: Nur bestätigter Versand ist ein Erfolg. Vorher wurde das Ergebnis ignoriert und immer „verschickt“ gemeldet.
    if (!sent.ok) throw new HttpError(503, 'delivery_failed', 'Der Code konnte gerade nicht verschickt werden. Bitte versuchen Sie es in einigen Minuten noch einmal oder rufen Sie das CIRUNO-Team an.');
    // SAF-03: gleiche Antwort für bekannte und unbekannte Adressen
    return { sent: true, channel, expiresInMinutes: CODE_TTL_MIN, devDelivery: delivery.mode === 'dev' };
  }, { tx: false });

  on('POST', '/api/auth/verify', async ({ body, res, req }) => {
    await verifyIpLimit(ipOf(req));
    const contact = normalizeContact(body.contact);
    const code = str(body.code, 12).replace(/\s/g, '');
    if (!contact) throw bad('invalid_contact', 'Bitte fordern Sie zuerst einen Code an.');
    if (!/^\d{6}$/.test(code)) throw bad('invalid_code', 'Der Code hat 6 Ziffern.', { code: 'Der Code hat 6 Ziffern.' });
    const r = await auth.checkCode(contact, code);
    if (r.result === 'wrong') throw bad('wrong_code', `Der Code stimmt nicht. Noch ${r.left} ${r.left === 1 ? 'Versuch' : 'Versuche'}.`, { code: `Der Code stimmt nicht. Noch ${r.left} ${r.left === 1 ? 'Versuch' : 'Versuche'}.` });
    if (r.result === 'locked') throw new HttpError(429, 'code_locked', 'Zu viele falsche Versuche. Bitte fordern Sie einen neuen Code an.');
    if (r.result === 'expired' || r.result === 'none') throw bad('code_expired', 'Der Code ist abgelaufen. Bitte fordern Sie einen neuen an.', { code: 'Der Code ist abgelaufen. Bitte fordern Sie einen neuen an.' });
    const user = await auth.userByContact(contact);
    if (user) {
      res.setHeader('Set-Cookie', sessionCookie(await auth.createSession(user.id), { secure: config.secureCookies }));
      await db.setUser(user.id); // gerade per Code bestätigt: ab hier handelt die Anfrage für diese Person
      return { status: 'signed_in', user: userDto(await ownAccount(user)) };
    }
    // Pilot: Die Adresse ist durch den Code bestätigt – erst jetzt (kein Rückschluss auf die Liste durch Fremde) die ehrliche Auskunft
    if (!await pilotGate.mayRegister(contact)) throw new HttpError(403, 'pilot_closed', PILOT_CLOSED);
    return { status: 'needs_profile', signupToken: await auth.createSignupToken(contact) };
  });

  on('POST', '/api/auth/register', async ({ body, res }) => {
    const firstName = str(body.firstName, 60);
    const plz = str(body.plz, 10);
    const fields = {};
    if (firstName.length < 2) fields.firstName = 'Bitte geben Sie Ihren Vornamen ein.';
    else if (/[<>{}@\d]/.test(firstName)) fields.firstName = 'Bitte nur Ihren Vornamen, ohne Ziffern oder Sonderzeichen.';
    if (!/^\d{5}$/.test(plz)) fields.plz = 'Bitte geben Sie eine fünfstellige Postleitzahl ein.';
    if (body.rulesAccepted !== true) fields.rules = 'Bitte bestätigen Sie, dass Sie mindestens 18 sind und die Regeln einhalten.';
    if (Object.keys(fields).length) throw bad('invalid_profile', 'Bitte prüfen Sie Ihre Angaben.', fields);
    return await transaction(db, async () => {
      const contact = await auth.useSignupToken(body.signupToken);
      if (!contact) throw new HttpError(401, 'signup_expired', 'Die Bestätigung ist abgelaufen. Bitte fordern Sie einen neuen Code an.');
      if (!await pilotGate.mayRegister(contact)) throw new HttpError(403, 'pilot_closed', PILOT_CLOSED);
      if (await auth.userByContact(contact)) throw new HttpError(409, 'account_exists', 'Für diese Adresse gibt es schon ein Konto. Bitte melden Sie sich mit einem Code an.');
      const id = auth.newId(); const ts = clock().toISOString();
      await db.prepare('INSERT INTO users (id, contact, contact_type, first_name, plz, role, rules_accepted_at, created_at) VALUES (?,?,?,?,?,\'person\',?,?)')
        .run(id, contact, contactType(contact) === 'sms' ? 'sms' : 'email', firstName, plz, ts, ts);
      await db.setUser(id);
      // Pilot: Einladung in derselben Transaktion verbrauchen. Gelingt das nicht (gerade widerrufen, abgelaufen, schon benutzt)
      // und ist die Adresse nicht anderweitig zugelassen, wird alles zurückgerollt – es entsteht kein Konto.
      if (!await pilotGate.consume(id) && !pilotGate.withoutInvite(contact)) throw new HttpError(403, 'pilot_closed', PILOT_CLOSED);
      res.setHeader('Set-Cookie', sessionCookie(await auth.createSession(id), { secure: config.secureCookies }));
      return { status: 'signed_in', user: userDto(await ownAccount(await db.prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE id = ?`).get(id))) };
    });
  });

  const chatHooks = {}; // wird unten vom Chat-Modul gefüllt
  on('POST', '/api/auth/logout', async ({ req, res }) => {
    const leaving = await currentUser(req);
    await auth.endSession(parseCookies(req.headers.cookie)[COOKIE]);
    if (leaving && !await auth.userForToken(parseCookies(req.headers.cookie)[COOKIE])) await chatHooks.closeUser?.(leaving.id);
    res.setHeader('Set-Cookie', sessionCookie('', { secure: config.secureCookies, clear: true }));
    return { ok: true };
  });

  on('GET', '/api/me', async ({ req }) => ({ user: userDto(await ownAccount(await currentUser(req))) }));

  on('GET', '/api/me/bookings', async ({ req }) => {
    const u = await requireUser(req);
    // Nur Gruppenangebote; Anmeldungen zu Veranstaltungen liefert /api/me/events
    const rows = await db.prepare("SELECT b.*, a.rule_time FROM bookings b JOIN activities a ON a.id = b.activity_id WHERE b.user_id = ? AND a.kind = 'group_offer' ORDER BY b.date, a.rule_time").all(u.id);
    // Aktivitäten, die nicht mehr öffentlich sind, trotzdem mitliefern (für „Meine Termine“)
    const ids = [...new Set(rows.map((r) => r.activity_id))];
    const contacts = await contactsById();
    const providers = await providersById();
    const activeIds = new Set(rows.filter((r) => r.status === 'active').map((r) => r.activity_id));
    const activities = await Promise.all(ids.map(async (id) => {
      const row = await db.prepare('SELECT * FROM activities WHERE id = ?').get(id);
      // Treffpunkt-Telefon (NEW-06) nur für Personen mit aktiver Anmeldung
      return { ...await publicActivityDto(row), meetingPhone: activeIds.has(id) ? meetingPhone(contacts[row.contact_key]) : null, public: qualifies(row, providers, contacts),
        notice: row.status === 'suspended' ? 'suspended' : null };
    }));
    const used = new Set(activities.flatMap((a) => [a.contact, a.deputy]).filter(Boolean));
    return { bookings: rows.map(bookingDto), activities, contacts: Object.fromEntries([...used].map((k) => [k, publicContact(contacts[k])])) };
  });

  // --- Buchung ---
  on('POST', '/api/bookings', async ({ req, body }) => {
    const u = await requireUser(req);
    const activityId = str(body.activityId, 40), date = str(body.date, 10);
    const row = await publicActivity(activityId);
    if (!row) throw new HttpError(404, 'not_found', 'Diese Aktivität ist nicht (mehr) verfügbar.');
    const act = rowToActivity(row);
    if (!isOccurrence(act, date, todayIso()) || startOf(date, row.rule_time) <= clock()) throw bad('invalid_date', 'Für diesen Tag gibt es keinen Termin mehr, zu dem man sich anmelden kann.');
    if ((act.cancelledDates || []).includes(date)) throw new HttpError(409, 'cancelled', 'Dieser Termin wurde abgesagt.');

    const companions = Number.isInteger(body.companions) ? body.companions : 0;
    const fields = {};
    if (companions < 0 || companions > 2) fields.companions = 'Sie können bis zu 2 Personen mitbringen.';
    if (typeof body.firstVisit !== 'boolean') fields.first = 'Bitte sagen Sie uns, ob Sie schon einmal dabei waren.';
    const callWish = body.callWish === true;
    const callPhone = str(body.callPhone, 30);
    if (callWish) {
      const t = contactType(callPhone);
      if (!(t === 'sms' || t === 'landline')) fields.callPhone = 'Bitte geben Sie eine deutsche Telefonnummer an.';
      if (body.callConsent !== true) fields.callConsent = 'Bitte bestätigen Sie, dass wir Sie anrufen dürfen.';
    }
    const question = str(body.question, 500) || null;
    if (typeof body.question === 'string' && body.question.trim().length > 500) fields.question = 'Bitte höchstens 500 Zeichen.';
    if (Object.keys(fields).length) throw bad('invalid_booking', 'Bitte prüfen Sie Ihre Angaben.', fields);

    try {
      return await transaction(db, async () => {
        const existing = await db.prepare("SELECT id FROM bookings WHERE user_id = ? AND activity_id = ? AND date = ? AND status = 'active'").get(u.id, activityId, date);
        if (existing) throw new HttpError(409, 'already_booked', 'Sie sind für diesen Termin schon angemeldet.', { bookingId: existing.id });
        if (row.seats) {
          const { total } = await occCounts(activityId, date);
          const need = 1 + companions;
          if (total + need > row.seats) {
            const left = Math.max(0, row.seats - total);
            throw new HttpError(409, 'full', left === 0 ? 'Leider ist dieser Termin inzwischen ausgebucht.' : `Es ${left === 1 ? 'ist nur noch 1 Platz' : `sind nur noch ${left} Plätze`} frei. Bitte melden Sie weniger Begleitpersonen an.`, { seatsLeft: left });
          }
        }
        const id = auth.newId();
        await db.prepare(`INSERT INTO bookings (id, user_id, activity_id, date, status, first_visit, companions, call_wish, call_phone, question, created_at)
          VALUES (?,?,?,?, 'active', ?,?,?,?,?,?)`).run(id, u.id, activityId, date, body.firstVisit ? 1 : 0, companions, callWish ? 1 : 0, callWish ? callPhone : null, question, clock().toISOString());
        const b = await db.prepare('SELECT b.*, a.rule_time FROM bookings b JOIN activities a ON a.id = b.activity_id WHERE b.id = ?').get(id);
        return { booking: bookingDto(b), created: true };
      });
    } catch (e) {
      // Letzte Sicherung: eindeutiger Index gegen doppelte aktive Anmeldungen
      if (isUniqueViolation(e, 'bookings')) throw new HttpError(409, 'already_booked', 'Sie sind für diesen Termin schon angemeldet.');
      throw e;
    }
  });

  on('POST', '/api/bookings/:id/cancel', async ({ req, params, body }) => {
    const u = await requireUser(req);
    const b = await db.prepare('SELECT b.*, a.rule_time FROM bookings b JOIN activities a ON a.id = b.activity_id WHERE b.id = ?').get(params.id);
    if (!b || b.user_id !== u.id) throw new HttpError(404, 'not_found', 'Diese Anmeldung gibt es nicht.');
    if (b.status === 'cancelled') return { booking: bookingDto(b) };
    // REG-04: Abmelden bis Beginn
    if (startOf(b.date, b.rule_time) <= clock()) throw new HttpError(409, 'already_started', 'Der Termin hat schon begonnen. Eine Abmeldung ist nicht mehr möglich.');
    const reason = ['zeit', 'gesundheit', 'unsicher', 'anders'].includes(body.reason) ? body.reason : null;
    await db.prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancel_reason = ? WHERE id = ?").run(clock().toISOString(), reason, b.id);
    return { booking: bookingDto(await db.prepare('SELECT b.*, a.rule_time FROM bookings b JOIN activities a ON a.id = b.activity_id WHERE b.id = ?').get(b.id)) };
  });

  // Vorab-Anruf nachträglich wünschen (REG-02)
  on('POST', '/api/bookings/:id/call-wish', async ({ req, params, body }) => {
    const u = await requireUser(req);
    const b = await db.prepare('SELECT b.*, a.rule_time FROM bookings b JOIN activities a ON a.id = b.activity_id WHERE b.id = ?').get(params.id);
    if (!b || b.user_id !== u.id) throw new HttpError(404, 'not_found', 'Diese Anmeldung gibt es nicht.');
    if (b.status !== 'active' || startOf(b.date, b.rule_time) <= clock()) throw new HttpError(409, 'not_active', 'Für diesen Termin ist kein Anruf mehr möglich.');
    const phone = str(body.callPhone, 30); const t = contactType(phone); const fields = {};
    if (!(t === 'sms' || t === 'landline')) fields.callPhone = 'Bitte geben Sie eine deutsche Telefonnummer an.';
    if (body.callConsent !== true) fields.callConsent = 'Bitte bestätigen Sie, dass wir Sie anrufen dürfen.';
    if (Object.keys(fields).length) throw bad('invalid_call_wish', 'Bitte prüfen Sie Ihre Angaben.', fields);
    await db.prepare('UPDATE bookings SET call_wish = 1, call_phone = ? WHERE id = ?').run(phone, b.id);
    return { booking: bookingDto(await db.prepare('SELECT b.*, a.rule_time FROM bookings b JOIN activities a ON a.id = b.activity_id WHERE b.id = ?').get(b.id)) };
  });

  // Konto löschen (Datenschutz): Konto, Sitzungen und alle Anmeldungen werden entfernt.
  on('POST', '/api/me/delete', async ({ req, res, body }) => {
    const u = await requireUser(req);
    if (u.role !== 'person') throw new HttpError(403, 'forbidden', 'Konten von Gruppen und vom Team werden vom CIRUNO-Team gelöscht.');
    if (body.confirm !== true) throw bad('confirm_required', 'Bitte bestätigen Sie das Löschen.');
    const owned = await db.prepare("SELECT c.name FROM community_members m JOIN communities c ON c.id = m.community_id WHERE m.user_id = ? AND m.role = 'owner' AND c.status <> 'archived'").all(u.id);
    if (owned.length) throw new HttpError(409, 'owns_communities', `Sie sind Eigentümerin oder Eigentümer von ${owned.map((c) => `„${c.name}“`).join(', ')}. Bitte übertragen Sie das Eigentum oder archivieren Sie die Community zuerst.`);
    await transaction(db, async () => {
      const logged = await deletions.record(u, 'self'); // Phase 19: zuerst ins unabhängige Löschprotokoll, sonst keine Löschung (503)
      await tickets.onAccountDelete(u); // Tickets wie Anmeldungen absagen (Platz frei, alter QR-Code ungültig)
      await db.prepare('DELETE FROM users WHERE id = ?').run(u.id); // Sitzungen und Anmeldungen per ON DELETE CASCADE
      await deletions.markApplied(logged, u.id);
    });
    res.setHeader('Set-Cookie', sessionCookie('', { secure: config.secureCookies, clear: true }));
    return { ok: true };
  });

  // Persönlicher Datenexport (Art. 15 / Art. 20 DSGVO, Phase 14): alle Datensätze, die DIESEM Konto gehören, als JSON-Datei.
  // Grundsätze: (1) jede Abfrage ist ausdrücklich auf das eigene Konto gefiltert UND läuft im eigenen RLS-Kontext;
  // (2) Spalten mit Kennungen ANDERER Personen (…_by, actor_id, blocked_id, Gegenseite einer Weitergabe, Ziel einer
  // Personenmeldung) und alle Prüfwerte/Geheimnisse (…hash, token…) werden entfernt; (3) keine Inhalte anderer
  // (keine fremden Chatnachrichten, Kommentare, Teilnehmerlisten). Rechtlich offen (R): ob Benachrichtigungstexte, die
  // Namen anderer nennen, und Sperrlisten mit Personenbezug zum Auskunftsumfang gehören – derzeit: Texte ja (wurden der
  // Person bereits angezeigt), Sperrungen nur als Zeitpunkt ohne gesperrte Person.
  const exportLimit = limiter(db, 'me.export', 5, 3600 * 1000, 'Sie haben Ihre Daten gerade schon mehrfach heruntergeladen. Bitte versuchen Sie es in einer Stunde noch einmal.');
  const EXPORT_SECTIONS = [
    ['konto', 'users', 'id'], ['profil', 'user_profiles', 'user_id'], ['sitzungen', 'sessions', 'user_id'],
    ['anmeldungen', 'bookings', 'user_id'], ['ticketbestellungen', 'ticket_orders', 'buyer_user_id'], ['tickets', 'tickets', 'holder_user_id'],
    ['ticketweitergaben_gesendet', 'ticket_transfers', 'from_user_id'], ['ticketweitergaben_empfangen', 'ticket_transfers', 'to_user_id'],
    ['communities_mitgliedschaften', 'community_members', 'user_id'], ['communities_beitrittsanfragen', 'community_join_requests', 'user_id'],
    ['communities_einladungen', 'community_invites', 'invited_user_id'], ['communities_sperren', 'community_bans', 'user_id'],
    ['beitraege', 'community_posts', 'author_id'], ['kommentare', 'post_comments', 'author_id'], ['gefaellt_mir', 'post_likes', 'user_id'],
    ['gespeicherte_beitraege', 'post_saves', 'user_id'], ['beitragsaufrufe', 'post_views', 'user_id'],
    ['chatnachrichten', 'chat_messages', 'author_id'], ['chat_gelesen', 'chat_reads', 'user_id'], ['chat_sperren', 'chat_bans', 'user_id'],
    ['blockierungen', 'user_blocks', 'blocker_id'], ['benachrichtigungen', 'notifications', 'user_id'],
    ['gemeinden_gefolgt', 'tenant_followers', 'user_id'], ['gemeinden_mitarbeit', 'tenant_members', 'user_id'],
    ['organisationen_mitarbeit', 'org_members', 'user_id'], ['organisationen_antraege', 'org_applications', 'user_id'],
    ['veranstaltungen_mitarbeit', 'event_staff', 'user_id'], ['veranstaltungen_gast', 'event_guests', 'user_id'],
    ['meldungen', 'reports', 'reporter_id'], ['einsprueche', 'moderation_appeals', 'appellant_id'],
    ['credits', 'credit_ledger', 'user_id'], ['aktivitaetsereignisse', 'engagement_events', 'user_id'],
    ['zahlungsvorgaenge', 'payment_transactions', 'buyer_user_id'], ['abholbestaetigungen', 'pickups', 'user_id'],
  ];
  const OTHER_PEOPLE = /(_by|_to)$|^(actor_id|blocked_id|added_by|original_actor|assigned_to)$/;
  const SECRET = /hash|token|secret/;
  function exportRow(section, table, col, row) {
    const out = {};
    for (const [k, v] of Object.entries(row)) {
      if (SECRET.test(k)) continue;
      if (k !== col && OTHER_PEOPLE.test(k)) continue;
      if (table === 'ticket_transfers' && ['from_user_id', 'to_user_id'].includes(k) && k !== col) continue; // Gegenseite
      if (table === 'reports' && k === 'target_id' && row.target_type === 'user') continue; // gemeldete Person
      out[k] = v instanceof Date ? v.toISOString() : v;
    }
    return out;
  }
  // Kurzbeschreibung je Abschnitt (Phase 15: Export soll ohne Datenbankwissen verständlich sein)
  const SECTION_INFO = {
    konto: 'Ihr Konto: Vorname, Kontaktangabe, Postleitzahl, Zeitpunkt der Regelbestätigung', profil: 'Ihr Profil (Anzeigename, Beschreibung, Sichtbarkeit)',
    sitzungen: 'Angemeldete Geräte (nur Zeitpunkte; der Sitzungsschlüssel ist nicht enthalten)', anmeldungen: 'Anmeldungen zu Aktivitäten',
    ticketbestellungen: 'Ticketbestellungen', tickets: 'Ihre Tickets (ohne Einlass-Code)', ticketweitergaben_gesendet: 'Tickets, die Sie weitergegeben haben',
    ticketweitergaben_empfangen: 'Tickets, die Sie erhalten haben', communities_mitgliedschaften: 'Community-Mitgliedschaften',
    communities_beitrittsanfragen: 'Beitrittsanfragen', communities_einladungen: 'Einladungen in Communities', communities_sperren: 'Sperren in Communities',
    beitraege: 'Ihre Beiträge', kommentare: 'Ihre Kommentare', gefaellt_mir: '„Gefällt mir“-Angaben', gespeicherte_beitraege: 'Gespeicherte Beiträge',
    beitragsaufrufe: 'Gelesene Beiträge', chatnachrichten: 'Ihre Chatnachrichten', chat_gelesen: 'Lesestand in Chats', chat_sperren: 'Sperren in Chats',
    blockierungen: 'Personen, die Sie blockiert haben (ohne deren Kennung)', benachrichtigungen: 'Benachrichtigungen an Sie (Namen anderer Personen ersetzt)',
    gemeinden_gefolgt: 'Gemeinden, denen Sie folgen', gemeinden_mitarbeit: 'Mitarbeit in Gemeinden', organisationen_mitarbeit: 'Mitarbeit in Organisationen',
    organisationen_antraege: 'Anträge auf Organisationsprofile', veranstaltungen_mitarbeit: 'Rollen bei Veranstaltungen (z. B. Einlass)',
    veranstaltungen_gast: 'Einladungen zu privaten Veranstaltungen', meldungen: 'Ihre Meldungen', einsprueche: 'Ihre Einsprüche',
    credits: 'CIRUNO-Credits (kein Geld)', aktivitaetsereignisse: 'Ereignisse für das spätere Belohnungssystem', zahlungsvorgaenge: 'Zahlungen (derzeit keine, Zahlungen sind gesperrt)',
    abholbestaetigungen: 'Bestätigte Abholungen',
  };
  const NAME_REDACTED = '[Name entfernt]';
  // Namen anderer Personen in Benachrichtigungstexten ersetzen (Phase 15). Die Texte entstehen aus Vorlagen mit dem
  // Anzeigenamen bzw. Vornamen der handelnden Person („Gerd hat Sie eingeladen“). Gesucht wird nur nach Namen, die in den
  // Texten tatsächlich vorkommen; ersetzt wird als ganzes Wort. Lieber einmal zu viel als einmal zu wenig.
  async function redactOthers(uid, rows, fields) {
    const text = rows.map((r) => fields.map((f) => r[f] || '').join('\n')).join('\n');
    if (!text) return rows;
    const names = (await db.prepare(`SELECT DISTINCT v FROM (SELECT display_name AS v FROM user_profiles WHERE user_id <> ?
        UNION SELECT first_name FROM users WHERE id <> ?) x WHERE length(v) >= 2 AND strpos(?, v) > 0`).all(uid, uid, text)).map((r) => r.v);
    if (!names.length) return rows;
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.sort((a, b) => b.length - a.length).map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
    return rows.map((r) => { const o = { ...r }; for (const f of fields) if (typeof o[f] === 'string') o[f] = o[f].replace(re, NAME_REDACTED); return o; });
  }
  on('GET', '/api/me/export', async ({ req, res }) => {
    const u = await requireUser(req);
    await exportLimit(u.id);
    const data = {};
    for (const [section, table, col] of EXPORT_SECTIONS) {
      // Konto und Profil: private Spalten sind für die App-Rolle gesperrt; die eigenen kommen über ciruno_account_private()
      const rows = table === 'users'
        ? await db.prepare(`SELECT u.id, u.first_name, u.role, u.provider_id, u.created_at, p.contact, p.contact_type, p.plz, p.rules_accepted_at
            FROM users u CROSS JOIN ciruno_account_private(u.id) p WHERE u.id = ?`).all(u.id)
        : table === 'user_profiles'
          ? await db.prepare(`SELECT up.user_id, up.display_name, up.username, up.bio, up.visibility, up.updated_at, p.age_band, p.adult_confirmed_at
              FROM user_profiles up CROSS JOIN ciruno_account_private(up.user_id) p WHERE up.user_id = ?`).all(u.id)
          : await db.prepare(`SELECT * FROM ${table} WHERE ${col} = ?`).all(u.id);
      data[section] = rows.map((r) => exportRow(section, table, col, r));
    }
    data.benachrichtigungen = await redactOthers(u.id, data.benachrichtigungen, ['title', 'body']);
    const abschnitte = Object.fromEntries(EXPORT_SECTIONS.map(([sec]) => [sec, { anzahl: data[sec].length, inhalt: SECTION_INFO[sec] || '' }]));
    res.setHeader('Content-Disposition', `attachment; filename="ciruno-meine-daten-${isoDate(clock())}.json"`);
    res.setHeader('Cache-Control', 'no-store');
    return { format: 'CIRUNO-Datenexport', version: 2, createdAt: clock().toISOString(), account: u.id,
      hinweis: 'Alle bei CIRUNO zu Ihrem Konto gespeicherten Datensätze, maschinenlesbar (JSON, Zeitangaben in UTC nach ISO 8601). Angaben über andere Personen sind entfernt; Namen anderer Personen in Benachrichtigungen sind durch „[Name entfernt]“ ersetzt. Fotos und Bilder sind als Verweis enthalten (Bildkennung), nicht als Datei.',
      abschnitte, data };
  }, { isolation: 'REPEATABLE READ' });

  // Gruppenkonto löschen (Phase 14): „Konten von Gruppen löscht das CIRUNO-Team“ – bisher nur per Hand in der Datenbank,
  // und das scheiterte an bestätigten Abholungen (pickups.user_id). Jetzt ein geprüfter Ablauf:
  // - nur Team, nur Gruppenkonten (role = provider; Personen löschen selbst, Teamkonten nicht über die API),
  // - Community-Eigentum muss vorher übertragen werden (wie bei Personen),
  // - offene Vorgänge enden: Reservierungen/Tickets/Weitergaben wie bei Personen (tickets.onAccountDelete),
  //   offene Einladungslinks, die dieses Konto erstellt hat, werden widerrufen,
  // - Verlauf bleibt: bestätigte Abholungen behalten Termin, Ansprechperson und Zeitpunkt, der Kontoverweis wird leer
  //   (Migration 013); im Verlauf der Organisation steht ein Eintrag „Konto gelöscht“ (ohne Kontaktdaten),
  // - die Organisation selbst bleibt bestehen; hat sie danach keine Inhaber/innen mehr, entscheidet über Übernahmen das Team.
  on('POST', '/api/team/accounts/:id/delete', async ({ req, params, body }) => {
    const team = await requireTeam(req);
    if (body.confirm !== true) throw bad('confirm_required', 'Bitte bestätigen Sie das Löschen.');
    const reason = str(body.reason, 300);
    if (reason.length < 10) throw bad('reason_required', 'Bitte begründen Sie das Löschen in einem Satz (mindestens 10 Zeichen).', { reason: 'Bitte geben Sie einen Grund an.' });
    const u = await db.prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE id = ?`).get(str(params.id, 60));
    if (!u || u.role !== 'provider') throw new HttpError(404, 'not_found', 'Dieses Gruppenkonto gibt es nicht.');
    const owned = await db.prepare("SELECT c.name FROM community_members m JOIN communities c ON c.id = m.community_id WHERE m.user_id = ? AND m.role = 'owner' AND c.status <> 'archived'").all(u.id);
    if (owned.length) throw new HttpError(409, 'owns_communities', `Das Konto ist Eigentümer/in von ${owned.map((c) => `„${c.name}“`).join(', ')}. Bitte zuerst das Eigentum übertragen oder die Community archivieren.`);
    const ts = clock().toISOString();
    return await transaction(db, async () => {
      const logged = await deletions.record(u, 'team'); // Phase 19: zuerst ins unabhängige Löschprotokoll, sonst keine Löschung (503)
      // Tickets des Kontos wie bei der Selbstlöschung beenden – im Datenbank-Kontext dieses Kontos (Ticketdaten sind per
      // RLS an die Inhaberin gebunden), danach zurück in den Kontext des Teammitglieds
      await db.setUser(u.id); await tickets.onAccountDelete(u); await db.setUser(team.id);
      // Offene Einladungslinks dieses Kontos widerrufen (bereichsübergreifend, nach der Teamprüfung oben: Systemarbeit)
      const revoked = await db.asSystem(async () => ({
        org: (await db.prepare('UPDATE org_staff_invites SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL AND used_at IS NULL').run(ts, u.id)).changes,
        tenant: (await db.prepare('UPDATE tenant_staff_invites SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL AND used_at IS NULL').run(ts, u.id)).changes,
        community: (await db.prepare('UPDATE community_invites SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL').run(ts, u.id)).changes,
        eventStaff: (await db.prepare('UPDATE event_staff_invites SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL').run(ts, u.id)).changes,
      }));
      const orgs = (await db.prepare('SELECT provider_id FROM org_members WHERE user_id = ?').all(u.id)).map((r) => r.provider_id);
      if (u.provider_id && !orgs.includes(u.provider_id)) orgs.push(u.provider_id);
      const pickups = (await db.prepare('SELECT COUNT(*)::int AS n FROM pickups WHERE user_id = ?').get(u.id)).n;
      await db.prepare('DELETE FROM users WHERE id = ?').run(u.id); // Sitzungen, Mitgliedschaften per ON DELETE CASCADE; Verlauf per SET NULL
      const withoutOwner = [];
      for (const pid of orgs) {
        await db.prepare("INSERT INTO org_log (provider_id, action, actor_user_id, actor_role, detail, created_at) VALUES (?, 'account_deleted', ?, 'team', ?, ?)").run(pid, team.id, `Gruppenkonto gelöscht – ${reason}`, ts);
        if (!(await db.prepare("SELECT 1 FROM org_members WHERE provider_id = ? AND role = 'owner'").get(pid))) withoutOwner.push(pid); // Team sieht Mitglieder
      }
      await deletions.markApplied(logged, u.id);
      return { ok: true, pickupsKept: pickups, revokedInvites: revoked, organizationsWithoutOwner: withoutOwner };
    });
  });

  // --- Anbieterbereich ---
  on('GET', '/api/provider/activities', async ({ req }) => {
    const u = await requireProvider(req);
    const contacts = await contactsById(), providers = await providersById();
    const rows = await db.prepare("SELECT * FROM activities WHERE provider_id = ? AND kind = 'group_offer' ORDER BY id").all(u.provider_id);
    const activities = await Promise.all(rows.map(async (row) => await providerActivityDto(row, providers, contacts)));
    const own = Object.values(contacts).filter((c) => c.provider_id === u.provider_id);
    return { provider: publicProvider(providers[u.provider_id]), activities, contacts: Object.fromEntries(own.map((c) => [c.key, { ...publicContact(c), phone: c.phone, phoneKind: c.phone_kind }])) };
  });

  on('GET', '/api/provider/activities/:id/bookings', async ({ req, params, query }) => {
    const u = await requireProvider(req);
    const row = await ownActivity(u, params.id);
    const date = query.get('date') || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad('invalid_date', 'Bitte wählen Sie einen Termin.');
    const rows = await db.prepare(`SELECT b.id, b.first_visit, b.companions, b.call_wish, b.question, b.created_at, u.first_name
      FROM bookings b JOIN users u ON u.id = b.user_id WHERE b.activity_id = ? AND b.date = ? AND b.status = 'active' ORDER BY b.created_at, u.first_name`).all(row.id, date);
    const cancelled = Number((await db.prepare('SELECT cancelled FROM ciruno_booking_stats(ARRAY[?]::text[], ?::date)').get(row.id, date))?.cancelled || 0);
    const pickup = await db.prepare('SELECT confirmed_by, confirmed_at FROM pickups WHERE activity_id = ? AND date = ?').get(row.id, date) || null;
    // ANB-08: nur Vornamen, keine Kontaktdaten
    return {
      date, counts: await occCounts(row.id, date), cancelled, pickup: pickup && { confirmedBy: pickup.confirmed_by, confirmedAt: pickup.confirmed_at },
      bookings: rows.map((r) => ({ id: r.id, firstName: r.first_name, firstVisit: !!r.first_visit, companions: r.companions, callWish: !!r.call_wish, question: r.question })),
    };
  });

  on('POST', '/api/provider/pickups', async ({ req, body }) => {
    const u = await requireProvider(req);
    const row = await ownActivity(u, str(body.activityId, 40));
    const date = str(body.date, 10);
    if (!isOccurrence(rowToActivity(row), date, todayIso())) throw bad('invalid_date', 'Für diesen Tag gibt es keinen kommenden Termin.');
    const by = str(body.confirmedBy, 40);
    if (![row.contact_key, row.deputy_key, 'cancel'].includes(by)) throw bad('invalid_person', 'Bitte wählen Sie die Ansprechperson oder die Vertretung.');
    await db.prepare(`INSERT INTO pickups (activity_id, date, confirmed_by, confirmed_at, user_id) VALUES (?,?,?,?,?)
      ON CONFLICT(activity_id, date) DO UPDATE SET confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at, user_id = excluded.user_id`).run(row.id, date, by, clock().toISOString(), u.id);
    return { pickup: { activityId: row.id, date, confirmedBy: by } };
  });

  // --- Aktivitäten anlegen, bearbeiten, einreichen (Gruppe) ---
  async function providerActivityDto(row, providers, contacts) {
    providers ??= await providersById(); contacts ??= await contactsById();
    const act = rowToActivity(row);
    const withOcc = row.rule_freq && row.rule_time && row.rule_first ? await withOccurrences(act, row.seats) : { ...act, occs: [] };
    return { ...withOcc, status: row.status, statusLabel: STATUS_LABEL[row.status], statusReason: row.status_reason, submittedAt: row.submitted_at,
      statusChangedAt: row.status_changed_at, editable: EDITABLE.has(row.status), public: qualifies(row, providers, contacts), futureBookings: await futureBookings(row.id) };
  }
  async function futureBookings(activityId) {
    return Number((await db.prepare('SELECT active FROM ciruno_booking_stats(ARRAY[?]::text[], NULL, ?::date)').get(activityId, todayIso()))?.active || 0);
  }
  const eventDto = (e) => ({ id: e.id, action: e.action, from: e.from_status, to: e.to_status, role: e.actor_role, actor: e.actor_user_id, reason: e.reason, bookingsAffected: e.bookings_affected, at: e.created_at });
  const eventsFor = async (id) => (await db.prepare('SELECT * FROM activity_events WHERE activity_id = ? ORDER BY id').all(id)).map(eventDto);
  const ownContactsOf = async (providerId) => Object.fromEntries((await db.prepare('SELECT * FROM contacts WHERE provider_id = ?').all(providerId)).map((c) => [c.key, c]));
  async function addEvent({ activityId, action, from, to, user, reason = null, bookingsAffected = null }) {
    await db.prepare('INSERT INTO activity_events (activity_id, action, from_status, to_status, actor_user_id, actor_role, reason, bookings_affected, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(activityId, action, from, to, user.id, user.role === 'team' ? 'team' : 'provider', reason, bookingsAffected, clock().toISOString());
  }
  /** Eingabe prüfen: Ansprechperson und Vertretung müssen zur eigenen Gruppe gehören */
  async function normalizeOwn(u, body) {
    const n = normalizeInput(body);
    const own = await ownContactsOf(u.provider_id);
    if (n.columns.contact_key && !own[n.columns.contact_key]) n.fields.contact = 'Diese Person gehört nicht zu Ihrer Gruppe.';
    if (n.columns.deputy_key && !own[n.columns.deputy_key]) n.fields.deputy = 'Diese Person gehört nicht zu Ihrer Gruppe.';
    if (Object.keys(n.fields).length) throw bad('invalid_activity', 'Bitte prüfen Sie Ihre Angaben.', n.fields);
    return n;
  }

  on('GET', '/api/provider/activities/:id', async ({ req, params }) => {
    const u = await requireProvider(req);
    const row = await ownActivity(u, params.id);
    const d = JSON.parse(row.details);
    return { activity: await providerActivityDto(row), input: { ...d, title: row.title, contact: row.contact_key, deputy: row.deputy_key, seats: row.seats,
      welcomePromise: !!row.welcome_promise, rule: { freq: row.rule_freq, time: row.rule_time, firstDate: row.rule_first, weekday: d.weekday ?? null, exceptions: d.exceptionsText || '' } },
      history: await eventsFor(row.id) };
  });

  on('POST', '/api/provider/activities', async ({ req, body }) => {
    const u = await requireProvider(req);
    const { columns, details } = await normalizeOwn(u, body);
    const id = `a-${randomUUID().slice(0, 8)}`; const ts = clock().toISOString();
    await transaction(db, async () => {
      await db.prepare(`INSERT INTO activities (id, provider_id, status, title, contact_key, deputy_key, rule_freq, rule_time, rule_first, seats, welcome_promise, details, created_at, updated_at, created_by, status_changed_at)
        VALUES (?,?, 'draft', ?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, u.provider_id, columns.title, columns.contact_key, columns.deputy_key, columns.rule_freq, columns.rule_time, columns.rule_first,
        columns.seats, columns.welcome_promise, JSON.stringify(details), ts, ts, u.id, ts);
      await addEvent({ activityId: id, action: 'created', from: null, to: 'draft', user: u });
    });
    return { activity: await providerActivityDto(await db.prepare('SELECT * FROM activities WHERE id = ?').get(id)) };
  });

  on('PUT', '/api/provider/activities/:id', async ({ req, params, body }) => {
    const u = await requireProvider(req);
    await ownActivity(u, params.id); // erst Eigentum prüfen, dann Inhalt
    const { columns, details } = await normalizeOwn(u, body);
    return await transaction(db, async () => {
      const row = await ownActivity(u, params.id);
      if (!EDITABLE.has(row.status)) throw new HttpError(409, 'not_editable', `Im Status „${STATUS_LABEL[row.status]}“ kann die Aktivität nicht bearbeitet werden.`);
      await db.prepare(`UPDATE activities SET title = ?, contact_key = ?, deputy_key = ?, rule_freq = ?, rule_time = ?, rule_first = ?, seats = ?, welcome_promise = ?, details = ?, updated_at = ? WHERE id = ?`)
        .run(columns.title, columns.contact_key, columns.deputy_key, columns.rule_freq, columns.rule_time, columns.rule_first, columns.seats, columns.welcome_promise, JSON.stringify(details), clock().toISOString(), row.id);
      return { activity: await providerActivityDto(await db.prepare('SELECT * FROM activities WHERE id = ?').get(row.id)) };
    });
  });

  /** Statuswechsel mit Rollen-, Eigentums-, Übergangs- und Inhaltsprüfung, in einer Transaktion, mit Historie */
  async function transition(u, id, action, reason) {
    const t = TRANSITIONS[action];
    if (!t) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    if (t.role !== u.role) throw new HttpError(403, 'forbidden', t.role === 'team' ? 'Diese Aktion ist dem CIRUNO-Team vorbehalten.' : 'Diese Aktion ist der Gruppe vorbehalten.');
    const why = typeof reason === 'string' ? reason.trim().slice(0, 1000) : '';
    if (t.reason && why.length < 10) throw bad('reason_required', 'Bitte begründen Sie die Entscheidung in mindestens einem Satz (mindestens 10 Zeichen).', { reason: 'Bitte geben Sie eine konkrete Begründung an.' });
    return await transaction(db, async () => {
      const row = u.role === 'provider' ? await ownActivity(u, id) : await db.prepare('SELECT * FROM activities WHERE id = ?').get(id);
      // Entwürfe sind nur für die eigene Gruppe sichtbar
      if (!row || row.kind !== 'group_offer' || (u.role === 'team' && row.status === 'draft')) throw new HttpError(404, 'not_found', 'Diese Aktivität gibt es nicht.');
      if (!t.from.includes(row.status)) {
        throw new HttpError(409, 'invalid_transition', `Im Status „${STATUS_LABEL[row.status]}“ ist das nicht möglich.`, { status: row.status });
      }
      if (t.checks === 'submit') {
        const errs = validateForSubmit({ title: row.title, contact_key: row.contact_key, deputy_key: row.deputy_key, rule_freq: row.rule_freq, rule_time: row.rule_time, rule_first: row.rule_first, welcome_promise: row.welcome_promise },
          JSON.parse(row.details), { todayIso: todayIso(), ownContacts: await ownContactsOf(row.provider_id) });
        if (Object.keys(errs).length) {
          const steps = [...new Set(Object.keys(errs).map((k) => FIELD_STEP[k]).filter(Boolean))].sort();
          throw new HttpError(422, 'incomplete', `Es fehlen noch Angaben (Schritt ${steps.join(', ')}). Bitte ergänzen Sie sie vor dem Einreichen.`, { ...errs, _steps: steps });
        }
      }
      if (t.checks === 'publish') {
        const blocking = reviewChecks(row, { provider: (await providersById())[row.provider_id], contacts: await contactsById(), todayIso: todayIso() }).filter((c) => c.level === 'error');
        if (blocking.length) throw new HttpError(409, 'checks_failed', 'Die Aktivität kann so nicht veröffentlicht werden. Bitte die offenen Punkte der Prüfliste klären.', { checks: blocking.map((c) => c.text) });
      }
      const ts = clock().toISOString();
      const affected = await futureBookings(row.id);
      // Phase 22: Aussetzen/Wiederfreigeben von Gruppenangeboten wiederherstellungsfest (wie Veranstaltungen)
      if (action === 'suspend' || action === 'reinstate') await deletions.moderated(action === 'suspend' ? 'suspevent' : 'reinevent', row.id, 'team');
      await db.prepare(`UPDATE activities SET status = ?, status_changed_at = ?, status_reason = ?, updated_at = ?,
        submitted_at = CASE WHEN ? = 'submitted' THEN ? ELSE submitted_at END,
        confirmed_at = CASE WHEN ? = 'published' THEN ? ELSE confirmed_at END WHERE id = ?`)
        .run(t.to, ts, why || null, ts, t.to, ts, t.to, todayIso(), row.id);
      await addEvent({ activityId: row.id, action: t.event, from: row.status, to: t.to, user: u, reason: why || null, bookingsAffected: affected });
      return { status: t.to, statusLabel: STATUS_LABEL[t.to], bookingsAffected: affected };
    });
  }

  on('POST', '/api/provider/activities/:id/submit', async ({ req, params }) => await transition(await requireProvider(req), params.id, 'submit'));
  on('POST', '/api/provider/activities/:id/withdraw', async ({ req, params }) => await transition(await requireProvider(req), params.id, 'withdraw'));

  // --- Team: Prüfung und Freigabe ---
  const TEAM_ACTIONS = ['start_review', 'request_changes', 'approve', 'reject', 'suspend', 'reinstate'];
  async function teamListItem(row, providers) {
    const d = JSON.parse(row.details);
    const p = providers[row.provider_id];
    return { id: row.id, title: row.title, status: row.status, statusLabel: STATUS_LABEL[row.status], statusReason: row.status_reason,
      provider: p && { id: p.id, name: p.name, verified: !!p.verified }, district: d.district || '', submittedAt: row.submitted_at,
      statusChangedAt: row.status_changed_at, futureBookings: await futureBookings(row.id), recurringLabel: d.recurringLabel || '' };
  }
  // Lebenszeichen für Lastverteiler/Überwachung: 200 nur, wenn die Datenbank antwortet. Keine Daten.
  on('GET', '/api/health', async () => {
    try { await db.query('SELECT 1'); } catch (e) { if (isDbUnavailable(e)) throw new HttpError(503, 'db_unavailable', 'Datenbank nicht erreichbar.'); throw e; }
    return { ok: true };
  }, { tx: false });

  // Betriebsübersicht für das CIRUNO-Team: nur Zählwerte und Zeiten, keine Personen, Codes oder Inhalte
  on('GET', '/api/team/ops', async ({ req, query }) => {
    await requireTeam(req);
    const st = (await db.query(`SELECT numbackends, xact_commit, xact_rollback, deadlocks, conflicts, temp_files,
      round(100.0 * blks_hit / NULLIF(blks_hit + blks_read, 0), 2) AS cache_hit_pct FROM pg_stat_database WHERE datname = current_database()`)).rows[0] || null;
    const hours = Math.min(168, Math.max(1, Number(query.get('hours')) || 24));
    return ops.snapshot({ pool: db.poolStats(), database: st, rls: db.rls ? { enforced: db.rls.enforced, hardened: db.rls.hardened } : null, shared: await sharedOps(hours) });
  }, { isolation: 'READ COMMITTED' });
  /** Gemeinsame Sicht aller Instanzen (Phase 14): Summen der gespeicherten 5-Minuten-Fenster (plus Tagessummen bei langen
   *  Zeiträumen). Der eigene, noch nicht gespeicherte Zuwachs wird vorher geschrieben, damit die Sicht aktuell ist. */
  async function sharedOps(hours) {
    await flushOps().catch(() => {});
    const rows = await db.prepare(`SELECT kind, name, SUM(count)::bigint AS count, SUM(errors)::bigint AS errors, SUM(sum_ms) AS sum_ms, MAX(max_ms) AS max_ms,
        (SELECT array_agg(v ORDER BY i) FROM (SELECT i, SUM(x)::bigint AS v FROM ops_metrics m2, unnest(m2.hist) WITH ORDINALITY u(x, i)
          WHERE m2.kind = m.kind AND m2.name = m.name AND m2.bucket >= now() - make_interval(hours => ?) GROUP BY i) h) AS hist
      FROM ops_metrics m WHERE bucket >= now() - make_interval(hours => ?) GROUP BY kind, name ORDER BY SUM(count) DESC LIMIT 300`).all(hours, hours);
    const counters = {}; const routes = {};
    for (const r of rows) {
      const n = Number(r.count);
      if (r.kind === 'counter') counters[r.name] = n;
      else if (n) routes[r.name] = { count: n, errors5xx: Number(r.errors), avgMs: Math.round(r.sum_ms / n), p50Ms: quantileOf(r.hist || [], n, r.max_ms, 0.5), p95Ms: quantileOf(r.hist || [], n, r.max_ms, 0.95), maxMs: Math.round(r.max_ms) };
    }
    const req = Object.values(routes).reduce((a, r) => ({ n: a.n + r.count, e: a.e + r.errors5xx }), { n: 0, e: 0 });
    return { windowHours: hours, requests: req.n, errors5xx: req.e, errorRatePct: req.n ? Math.round((10000 * req.e) / req.n) / 100 : 0, counters, routes,
      note: 'Summe aller Serverinstanzen aus gespeicherten 5-Minuten-Fenstern; ohne Personenbezug.' };
  }
  // Zuwächse dieses Prozesses speichern (atomar addiert, mehrere Instanzen gleichzeitig). Fehler: Zuwächse bleiben im Speicher.
  let flushing = null;
  async function flushOps() {
    if (flushing) return await flushing;
    const items = ops.takePending();
    if (!items.length) return;
    // Systemarbeit: ops_metrics schreibt nur das System, lesen darf nur das Team (RLS, Migration 016)
    flushing = db.tx(() => db.asSystem(async () => {
      for (const it of items) {
        for (const [name, n] of it.counters) await db.prepare("SELECT ciruno_ops_add(?, 'counter', ?, ?, 0, 0, 0, '{}')").get(it.bucket.toISOString(), name.slice(0, 120), n);
        for (const [name, r] of it.routes) await db.prepare("SELECT ciruno_ops_add(?, 'route', ?, ?, ?, ?, ?, ?::bigint[])").get(it.bucket.toISOString(), name.slice(0, 120), r.n, r.errors, r.sum, r.max, r.buckets);
      }
    }), { isolation: 'READ COMMITTED' }).catch((e) => { ops.restorePending(items); throw e; }).finally(() => { flushing = null; });
    return await flushing;
  }

  on('GET', '/api/team/activities', async ({ req, query }) => {
    await requireTeam(req);
    const providers = await providersById();
    const status = query.get('status');
    const rows = await db.prepare(`SELECT * FROM activities WHERE kind = 'group_offer' AND status <> 'draft' ${status ? 'AND status = ?' : ''} ORDER BY COALESCE(submitted_at, updated_at)`).all(...(status ? [status] : []));
    const counts = Object.fromEntries((await db.prepare("SELECT status, COUNT(*) AS n FROM activities WHERE kind = 'group_offer' AND status <> 'draft' GROUP BY status").all()).map((r) => [r.status, r.n]));
    return { activities: await Promise.all(rows.map(async (r) => await teamListItem(r, providers))), counts };
  });
  on('GET', '/api/team/activities/:id', async ({ req, params }) => {
    await requireTeam(req);
    const row = await db.prepare('SELECT * FROM activities WHERE id = ?').get(params.id);
    if (!row || row.kind !== 'group_offer' || row.status === 'draft') throw new HttpError(404, 'not_found', 'Diese Aktivität gibt es nicht oder sie ist noch ein Entwurf der Gruppe.');
    const providers = await providersById(), contacts = await contactsById();
    const p = providers[row.provider_id];
    const person = (k) => contacts[k] && { key: k, fullName: contacts[k].full_name, role: contacts[k].role, confirmed: !!contacts[k].confirmed, phoneKind: contacts[k].phone_kind, phoneReleased: !!contacts[k].phone_released, ownGroup: contacts[k].provider_id === row.provider_id };
    return {
      activity: { ...await teamListItem(row, providers), ...await providerActivityDto(row, providers, contacts), details: JSON.parse(row.details) },
      provider: p && { id: p.id, name: p.name, type: p.kind, verified: !!p.verified, verifiedAt: p.verified_at, reference: p.reference, website: p.website, responsible: p.responsible },
      contact: await person(row.contact_key), deputy: await person(row.deputy_key),
      checks: reviewChecks(row, { provider: p, contacts, todayIso: todayIso() }),
      actions: TEAM_ACTIONS.filter((a) => TRANSITIONS[a].from.includes(row.status)),
      history: await eventsFor(row.id),
    };
  });
  on('POST', '/api/team/activities/:id/:action', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    if (!TEAM_ACTIONS.includes(params.action)) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    return await transition(u, params.id, params.action, body.reason);
  });

  // --- Nur Entwicklungsumgebung ---
  if (config.devDelivery) {
    on('GET', '/api/dev/outbox', async ({ query }) => {
      const to = normalizeContact(query.get('to') || '');
      const m = to && await delivery.latest(to);
      return { message: m || null, notice: 'Entwicklungsumgebung: Diese Nachricht wurde nicht verschickt.' };
    });
    on('POST', '/api/dev/reset', async ({ res }) => {
      // Nur in der Entwicklung: alle Daten löschen, auch die sonst unveränderbaren Verläufe.
      // TRUNCATE löst keine Zeilen-Trigger aus; die Schutz-Trigger bleiben also unverändert bestehen.
      const tables = (await db.prepare("SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> 'schema_migrations'").all()).map((r) => `"${r.tablename}"`);
      await db.exec(`TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
      // Beispieldaten sind Systemarbeit ohne angemeldete Person (Row-Level Security)
      await db.asSystem(async () => { await seedDatabase(db, clock()); await ensureOrgSlugs(db); });
      res.setHeader('Set-Cookie', sessionCookie('', { secure: config.secureCookies, clear: true }));
      return { ok: true };
    });
  }

  // ---------- Module ----------
  const notifyRaw = createNotifier(db, clock);
  // Benachrichtigungen laufen in der Transaktion der Anfrage: Fehler brechen die Anfrage ab (nichts halb gespeichert) und werden gezählt
  const notify = async (...a) => { try { return await notifyRaw(...a); } catch (e) { ops.inc('notify.failed'); throw e; } };
  const communities = registerCommunities({ on, db, clock, requireUser, currentUser, requireTeam, notify, ipOf });
  const tenancy = createTenancy(db);
  const orgAccess = createOrgAccess(db);
  await db.asSystem(() => ensureOrgSlugs(db)); // Startarbeit ohne angemeldete Person
  const events = registerEvents({ on, db, clock, requireUser, currentUser, requireTeam, communities, notify, tenancy, orgAccess, publicUrl: config.publicUrl, ipOf });
  communities.setEventSource(events.forCommunity);
  const tickets = registerTickets({ on, db, clock, secret, requireUser, currentUser, events, notify, ops });
  events.setTickets(tickets);
  registerNotifications({ on, db, clock, requireUser });
  const storage = createStorage(db, config);
  const media = createMedia({ on, db, clock, currentUser, storage });
  const deletions = createDeletions({ db, config, clock, secret, tickets, media });
  events.setDeletions(deletions); tickets.setDeletions(deletions); communities.setDeletions(deletions); // Phase 22: Aussetzen, Absagen, Stornieren, Weitergeben, Sperren
  const municipalities = registerMunicipalities({ on, db, clock, requireUser, currentUser, requireTeam, tenancy, events, notify, media, orgAccess, deletions, ipOf });
  const orgs = registerOrganizations({ on, db, clock, requireUser, currentUser, requireTeam, orgAccess, events, notify, media, municipalityLinks: municipalities.links, communities, deletions, ipOf });
  const offers = registerOffers({ on, db, clock, orgs, notify, deletions });
  registerPayments({ on, db, clock, requireUser, requireTeam, orgAccess });
  const social = registerSocial({ on, db, clock, requireUser, requireTeam, currentUser, communities, events, tenancy, orgAccess, media, notify, deletions });
  const chat = registerChat({ on, db, clock, requireUser, currentUser, communities, events, media, notify, social, deletions });
  await chat.ready; // Echtzeit-Empfang (LISTEN) steht, bevor Anfragen angenommen werden
  chatHooks.closeUser = chat.closeUser;
  social.setChat(chat);
  municipalities.setOnPublish(chat.municipalPublished);
  // Aufräumen (Löschfristen, abgelaufene Zähler): in eigener Transaktion, nie gleichzeitig in mehreren Prozessen
  // Hausmeisterarbeit ist Systemarbeit ohne Personenbezug (Row-Level Security: ciruno.system nur in dieser Transaktion)
  const housekeeping = () => db.tx(() => db.asSystem(async () => {
    const { rows } = await db.query('SELECT pg_try_advisory_xact_lock(?) AS ok', [0x43495256]);
    if (!rows[0].ok) return; // ein anderer Prozess räumt gerade auf
    await social.purge(); await chat.purge();
    await tickets.expireReservations(); // abgelaufene Ticket-Reservierungen geben ihr Kontingent frei
    await db.prepare("DELETE FROM rate_limit_hits WHERE at < now() - interval '2 days'").run();
    await db.prepare('DELETE FROM idempotency_keys WHERE expires_at < now()').run();
    // Phase 18 (Datensparsamkeit): Anmeldecodes und Registrierungstoken enthalten die vollständige Kontaktangabe – auch von
    // Personen, die nie ein Konto angelegt haben. Nach 2 Tagen löschen (Gültigkeit 10 bzw. 30 Minuten, Begrenzung zählt 1 Stunde).
    // Abgelaufene Sitzungen (nur Prüfwert) ebenfalls. Zeit aus der App-Uhr, damit Tests mit fester Zeit stimmen.
    const nowTs = clock().toISOString();
    await db.prepare("DELETE FROM auth_codes WHERE created_at < ?::timestamptz - interval '2 days'").run(nowTs);
    await db.prepare("DELETE FROM signup_tokens WHERE expires_at < ?::timestamptz - interval '2 days'").run(nowTs);
    await db.prepare('DELETE FROM sessions WHERE expires_at < ?::timestamptz').run(nowTs);
    // Betriebsmessung (Migration 014): 5-Minuten-Fenster nach zwei vollen Tagen zu Tagessummen verdichten, Tagessummen nach 400 Tagen löschen
    await db.query(`WITH src AS (DELETE FROM ops_metrics WHERE granularity = '5m' AND bucket < date_trunc('day', now() - interval '2 days') RETURNING *),
        agg AS (SELECT date_trunc('day', bucket) AS d, kind, name, SUM(count)::bigint AS c, SUM(errors)::bigint AS e, SUM(sum_ms) AS s, MAX(max_ms) AS mx FROM src GROUP BY 1, 2, 3),
        h AS (SELECT date_trunc('day', bucket) AS d, kind, name, i, SUM(v)::bigint AS v FROM src, unnest(src.hist) WITH ORDINALITY u(v, i) GROUP BY 1, 2, 3, 4),
        hh AS (SELECT d, kind, name, array_agg(v ORDER BY i) AS hist FROM h GROUP BY 1, 2, 3)
      INSERT INTO ops_metrics AS m (bucket, granularity, kind, name, count, errors, sum_ms, max_ms, hist)
        SELECT a.d, 'day', a.kind, a.name, a.c, a.e, a.s, a.mx, COALESCE(hh.hist, '{}') FROM agg a LEFT JOIN hh USING (d, kind, name)
      ON CONFLICT (bucket, granularity, kind, name) DO UPDATE SET count = m.count + EXCLUDED.count, errors = m.errors + EXCLUDED.errors,
        sum_ms = m.sum_ms + EXCLUDED.sum_ms, max_ms = GREATEST(m.max_ms, EXCLUDED.max_ms),
        hist = CASE WHEN cardinality(m.hist) = 0 THEN EXCLUDED.hist WHEN cardinality(EXCLUDED.hist) = 0 THEN m.hist
          ELSE ARRAY(SELECT COALESCE(a, 0) + COALESCE(b, 0) FROM unnest(m.hist, EXCLUDED.hist) AS u(a, b)) END`);
    await db.prepare("DELETE FROM ops_metrics WHERE granularity = 'day' AND bucket < now() - interval '400 days'").run();
  })).then(() => media.sweep()); // verwaiste Dateien abgebrochener Uploads (nur Dateisystem-Ablage)
  // Phase 22: Moderation VOR dem Abgleich anmelden – sie meldet die Regeln für ausgesetzte Communities an. Sonst scheitert der
  // Start an einem Protokoll mit solchen Einträgen („keine Löschregel“).
  registerModeration({ on, db, clock, requireUser, requireTeam, currentUser, communities, events, notify, offers, social, chat, deletions });
  // Phase 19: Abgleich mit dem unabhängigen Löschprotokoll VOR der ersten Anfrage. Ist das Protokoll nicht erreichbar,
  // beschädigt, unvollständig oder passt es nicht zu dieser Datenbank, startet die Instanz nicht (Fehler geht an createApp).
  // So wird eine eingespielte ältere Sicherung nie erreichbar, solange spätere Löschungen fehlen.
  let deletionCheck;
  try { handle.deletionStores = await deletions.checkStores(); deletionCheck = await deletions.reconcile(); }
  catch (e) { await chat.close().catch(() => {}); throw e; } // Echtzeit-Verbindung nicht offen lassen, wenn der Start scheitert
  if (deletionCheck.applied) console.log(JSON.stringify({ event: 'deletion_log_reconciled', ...deletionCheck }));
  // Unabhängiger Zeuge für den Stand des Protokolls (zentrale Logs liegen nicht im Protokollspeicher): Anzahl + Kurz-Hash.
  // restore.sh verlangt diese Zahl – ein abgeschnittenes Protokollende fällt so auf.
  const witness = (r) => { deletionLogOk = true; console.log(JSON.stringify({ event: 'deletion_log_checked', entries: r.entries, last: r.last, witnessed: r.witnessed ?? null, full: r.full ?? true })); };
  witness(deletionCheck);
  handle.deletionCheck = deletionCheck;
  handle.reconcileDeletions = (o) => deletions.reconcile(o);
  await housekeeping();
  const hourly = async () => {
    await housekeeping().catch((e) => console.error('Aufräumen fehlgeschlagen:', e.message));
  };
  // Phase 20: Scheitert der Abgleich im laufenden Betrieb (Protokoll nicht erreichbar, verkürzt, beschädigt), nimmt die
  // Instanz keine Anfragen mehr an (503, /api/health ebenfalls 503 → Lastverteiler nimmt sie heraus), bis ein Abgleich
  // wieder gelingt. Vorher wurde nur protokolliert und weiter bedient.
  async function checkDeletionLog() {
    try { witness(await deletions.reconcile({ routine: true })); }
    catch (e) {
      const wasOk = deletionLogOk; deletionLogOk = false;
      console.error(JSON.stringify({ event: 'deletion_log_check_failed', code: e.code || 'error', detail: e.message, blocking: true }));
      if (wasOk) await chat.closeStreams?.();
    }
    return deletionLogOk;
  }
  handle.checkDeletionLog = checkDeletionLog;
  handle.deletionLogOk = () => deletionLogOk;
  const purgeTimer = setInterval(() => { hourly(); }, 3600 * 1000);
  purgeTimer.unref();
  // Abgleich im laufenden Betrieb: holt Löschungen nach, deren Datenbank-Transaktion nach dem Protokolleintrag scheiterte, und
  // sperrt die Instanz bei beschädigtem/verkürztem/nicht erreichbarem Protokoll. Standard stündlich;
  // CIRUNO_DELETION_LOG_CHECK_SECONDS (mind. 30 s): kürzer = schnellere Sperre, aber mehr Lesezugriffe auf den Speicher.
  const deletionTimer = setInterval(() => { checkDeletionLog(); }, (config.deletionLog?.checkSeconds || 3600) * 1000);
  deletionTimer.unref();
  registerPilot({ on, db, clock, config, requireTeam, delivery });

  // ---------- Verteiler ----------
  handle.ops = ops;
  handle.closeStreams = () => chat.closeStreams();
  const flushTimer = setInterval(() => { flushOps().catch(() => {}); }, Number(process.env.CIRUNO_OPS_FLUSH_MS) || 60 * 1000);
  flushTimer.unref();
  handle.flushOps = flushOps;
  handle.housekeep = housekeeping;
  handle.close = async () => { clearInterval(purgeTimer); clearInterval(deletionTimer); clearInterval(flushTimer); await flushOps().catch(() => {}); await chat.close(); };
  return handle;
  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (!deletionLogOk) {
      // Gesperrt, bis der Abgleich mit dem Löschprotokoll wieder gelingt (auch /api/health: Instanz gilt als nicht bereit)
      ops.inc('deletion_log.blocked_request');
      return send(res, 503, { error: 'deletion_log_unavailable', message: 'CIRUNO ist gerade nicht verfügbar (Wartung). Bitte versuchen Sie es später erneut.' });
    }
    // Bei mehreren passenden Mustern gewinnt das genauere (mehr feste Pfadteile), sonst das zuerst registrierte
    const route = routes.filter((r) => r.method === req.method && r.re.test(url.pathname)).reduce((best, r) => (!best || r.literal > best.literal ? r : best), null);
    // Messung je Routen-MUSTER (nie konkrete URL/IDs): Dauer, Status, abgebrochene Verbindungen
    const routeKey = route ? `${route.method} ${route.pattern}` : 'unbekannt';
    const t0 = performance.now(); ops.begin();
    res.once('close', () => {
      ops.end();
      if (result === STREAM) return; // offene Echtzeit-Verbindung: keine Antwortzeit
      if (!res.writableFinished) { ops.inc('http.client_aborted'); if (/ticket-orders/.test(routeKey)) ops.inc('tickets.order_aborted'); }
      ops.observe(routeKey, performance.now() - t0, res.statusCode);
    });
    let result;
    try {
      if (!route) {
        const exists = routes.some((r) => r.re.test(url.pathname));
        throw new HttpError(exists ? 405 : 404, exists ? 'method_not_allowed' : 'not_found', exists ? 'Diese Aktion ist hier nicht möglich.' : 'Nicht gefunden.');
      }
      if (req.method !== 'GET') {
        // Schutz vor Anfragen fremder Webseiten (CSRF): nur JSON, und Origin muss passen, wenn vorhanden.
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, 'bad_origin', 'Anfrage von einer fremden Seite abgelehnt.');
      }
      const noBody = req.method === 'GET' || (req.method === 'DELETE' && !req.headers['content-type'] && !Number(req.headers['content-length']));
      const body = noBody ? {} : route.raw ? await readRaw(req, route.raw) : await readJson(req);
      const params = Object.fromEntries(Object.entries(url.pathname.match(route.re).groups || {}).map(([k, v]) => [k, decodeURIComponent(v)]));
      // Jede Anfrage ist eine Transaktion (SERIALIZABLE, bei Konflikten automatisch wiederholt). Fachliche Fehler (HttpError)
      // werden wie bisher behandelt: Was vor dem Fehler außerhalb eines transaction()-Blocks gespeichert wurde, bleibt
      // gespeichert (z. B. Fehlversuche bei Codes); unerwartete Fehler rollen die ganze Anfrage zurück.
      // Row-Level Security: die angemeldete Person steht von Anfang an im Kontext der Transaktion (auch für Abfragen,
      // die vor der eigentlichen Rechteprüfung laufen, z. B. „Nachricht laden, dann Kanal prüfen“). Wird bei jedem
      // Wiederholungsversuch neu gesetzt, weil set_config(…, true) nur bis zum Ende einer Transaktion gilt.
      const run = async () => { if (route.tx) await currentUser(req); return await route.handler({ req, res, body, params, query: url.searchParams }); };
      const isolation = typeof route.isolation === 'function' ? route.isolation(params) : route.isolation;
      result = route.tx ? await db.tx(run, { isolation, commitOn: (e) => e instanceof HttpError }) : await run();
      if (result === STREAM) return; // Handler hält die Verbindung selbst offen
      if (result instanceof RawResponse) {
        const body = Buffer.isBuffer(result.body) ? result.body : Buffer.from(result.body, 'utf8');
        res.writeHead(200, { 'Content-Type': result.type, 'Content-Length': body.length, 'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': result.cache || 'no-store', 'Content-Disposition': result.disposition || 'inline' });
        return res.end(body);
      }
      send(res, 200, result);
    } catch (e) {
      if (e instanceof HttpError) {
        if (/ticket-orders/.test(routeKey) && req.method === 'POST') ops.inc(`tickets.order_failed.${e.code}`);
        if (e.status === 429) ops.inc('http.rate_limited');
        return send(res, e.status, { error: e.code, message: e.message, fields: e.fields || undefined });
      }
      if (isDbUnavailable(e)) {
        // Datenbank weg (Neustart, Netz, Überlast): 503 mit Retry-After, damit Geräte (z. B. Einlass) gezielt wiederholen
        ops.inc('db.unavailable'); ops.logError('db_unavailable', routeKey, e);
        return send(res, 503, { error: 'db_unavailable', message: 'CIRUNO ist gerade nicht erreichbar. Bitte in ein paar Sekunden noch einmal versuchen.' }, { 'Retry-After': '5' });
      }
      ops.inc('http.server_error'); ops.logError('server_error', routeKey, e);
      send(res, 500, { error: 'server_error', message: 'Da ist etwas schiefgelaufen. Bitte versuchen Sie es noch einmal.' });
    }
  };
}
