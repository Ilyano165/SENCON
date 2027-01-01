// Veranstaltungen: entdecken, Detail mit Anmeldung, Erstellen-Assistent (5 Schritte mit Vorschau), eigene Veranstaltungen,
// Verwaltung (Status, Änderungen, Absage, Teilnehmende, Einladungen, Verlauf, Einspruch), private Einladung annehmen.
// Alle Daten, Rechte und Statuswechsel prüft der Server (server/modules/events.js). Hier wird nichts simuliert.
import { S } from '../../data/store.js';
import { shareDialog } from '../../components/share-tools.js';
import { icon, btn, esc, field, alertBox, empty, badge, photo, choice, steps, viewSwitch } from '../../components/ui.js';
import { toast, openDialog, confirmDialog } from '../../components/overlay.js';
import { statusBadge } from '../../components/status.js';
import { api } from '../../data/api.js';
import { eventChatBox } from '../chat/chat.js';
import { PHOTOS } from '../../data/seed.js';
import { longDate, shortDate, numDate } from '../../data/dates.js';
import { CATEGORY } from '../communities/communities.js';
import { ticketBox, ticketActions, ticketAdminHtml, ticketAdminActions, ensureTicketAdmin } from './tickets.js';

export const KIND_INFO = {
  public: ['Öffentliche Veranstaltung', 'Für alle sichtbar. Das CIRUNO-Team prüft sie vor der Veröffentlichung.', 'eye'],
  club: ['Vereinsveranstaltung', 'Öffentlich, im Namen Ihres Vereins. Mit Prüfung durch das CIRUNO-Team.', 'users'],
  school: ['Schulveranstaltung', 'Öffentlich, im Namen Ihrer Schule. Mit Prüfung durch das CIRUNO-Team.', 'book-open'],
  municipal: ['Kommunale Veranstaltung', 'Öffentlich, im Namen der Gemeinde. Mit Prüfung durch das CIRUNO-Team.', 'home'],
  community: ['Community-Veranstaltung', 'Für Mitglieder Ihrer Community, ohne Prüfung. Auf Wunsch auch öffentlich, dann mit Prüfung.', 'users'],
  private: ['Private Einladung', 'Nur für Personen mit Ihrem Einladungslink. Nicht auffindbar, Adresse nur für Gäste. Immer kostenlos.', 'lock'],
};
const STATUS_HELP = {
  draft: 'Nur Sie sehen den Entwurf. Sie können alles ändern.',
  submitted: 'Das CIRUNO-Team prüft die Veranstaltung. Bis dahin ist sie nicht sichtbar.',
  in_review: 'Das CIRUNO-Team prüft die Veranstaltung gerade.',
  changes_requested: 'Das CIRUNO-Team bittet um Änderungen. Überarbeiten Sie die Veranstaltung und reichen Sie sie erneut ein.',
  approved: 'Geprüft und freigegeben. Sie entscheiden, wann sie erscheint: mit „Veröffentlichen“.',
  published: 'Sichtbar. Man kann sich anmelden.',
  rejected: 'So kann die Veranstaltung nicht erscheinen. Sie können Einspruch einlegen.',
  suspended: 'Vom CIRUNO-Team vorläufig ausgesetzt. Nicht sichtbar, keine neuen Anmeldungen. Bestehende Anmeldungen bleiben. Sie können Einspruch einlegen.',
  cancelled: 'Abgesagt. Alle Angemeldeten wurden benachrichtigt.',
  completed: 'Die Veranstaltung ist vorbei.',
};
const REASONS = [['safety', 'Gefahr für Personen'], ['harassment', 'Belästigung oder Beleidigung'], ['fraud', 'Betrug oder Geldforderung'], ['spam', 'Werbung oder Spam'], ['inappropriate', 'Unangemessene Inhalte'], ['other', 'Etwas anderes']];
const COVERS = ['noten', 'wald', 'schach', 'farben', 'setzlinge', 'kaffee', 'bibliothek', 'werkzeug'];

const cache = { chat: {}, list: {}, detail: {}, mine: null, parts: {}, invites: {}, appeals: {} };
const fresh = new Set();
const loadingBox = (t) => `<p class="muted mt-4" role="status" data-loading>${t}</p>`;
const errorBox = (msg, action = 'ev-reload') => `<div class="mt-4">${alertBox('Konnte nicht geladen werden', esc(msg), 'danger')}<div class="mt-4">${btn('Noch einmal versuchen', { action, variant: 'secondary' })}</div></div>`;
const loginHref = (ziel) => `#/login?ziel=${encodeURIComponent(ziel)}`;
const euro = (n) => `${Number(n).toFixed(2).replace('.', ',')} €`;
const fmtTs = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
const catLabel = (c) => CATEGORY[c]?.[0] || 'Ohne Kategorie';
const catIcon = (c) => CATEGORY[c]?.[1] || 'calendar';
const enc = encodeURIComponent;

function refresh(key, fn, ctx) {
  if (fresh.has(key)) { fresh.delete(key); return; }
  fn().then(() => { fresh.add(key); ctx.rerender({ focus: false }); });
}
const priceLabel = (e) => (e.pricing === 'paid' ? (e.priceFrom != null ? `ab ${euro(e.priceFrom)}` : 'kostenpflichtig') : 'kostenlos');
const whenLabel = (e) => (e.date ? `${shortDate(e.date)} · ${e.start || '–'}${e.end ? `–${e.end}` : ''} Uhr` : 'Termin noch offen');

/** Veranstaltungskarte (gleiche Grundform wie Aktivitäts- und Community-Karten) */
export function eventCard(e) {
  return `<a class="card activity-card event-card" href="#/veranstaltung/${enc(e.id)}">
    <div class="activity-card__media">${photo(e.cover || 'kaffee', PHOTOS[e.cover] || '')}<span class="activity-card__cat">${badge(esc(catLabel(e.category)), '', catIcon(e.category))}</span></div>
    <div class="activity-card__body">
      <span class="activity-card__date">${icon('calendar', 'icon--sm')}<span>${whenLabel(e)}</span></span>
      <h3 class="activity-card__title">${esc(e.title)}</h3>
      <div class="activity-card__meta">
        <span>${icon('map-pin')}${esc(e.placeName || '')}${e.district ? ` · ${esc(e.district)}` : ''}</span>
        <span>${icon('euro')}${priceLabel(e)}</span>
      </div>
      <p class="event-card__org">${esc(e.organizer || '')} · ${esc(KIND_INFO[e.kind]?.[0] || e.kindLabel || '')}</p>
      ${e.full ? badge('Ausgebucht', 'warning', 'hourglass') : e.seatsLeft != null && e.seatsLeft <= 5 ? badge(`Noch ${e.seatsLeft} ${e.seatsLeft === 1 ? 'Platz' : 'Plätze'}`, 'welcome', 'users') : ''}
    </div></a>`;
}

// ================================================================ Entdecken
export const list = {
  area: 'person',
  title: 'Veranstaltungen',
  render(params, query) {
    const key = new URLSearchParams(query).toString();
    const d = cache.list[key];
    const cat = query.category || ''; const free = query.free === '1'; const kind = query.kind || '';
    const qs = (o) => { const p = new URLSearchParams({ ...query, ...o }); [...p.keys()].forEach((k) => !p.get(k) && p.delete(k)); return `#/veranstaltungen${p.toString() ? `?${p}` : ''}`; };
    const head = `<div class="page">${viewSwitch('Was möchten Sie entdecken?', [['Gruppen für Neue', '#/entdecken', false], ['Veranstaltungen', '#/veranstaltungen', true], ['Vor Ort', '#/vor-ort', false]])}<div class="page-head row row--between" style="align-items:flex-end;gap:16px;flex-wrap:wrap">
      <div><h1>Veranstaltungen</h1><p class="muted mt-2" style="max-width:62ch">Konzerte, Feste, Vorträge und Treffen von Vereinen, Schulen, der Gemeinde und Communities. Die regelmäßigen Gruppenangebote für Neue finden Sie unter <a href="#/entdecken">Aktivitäten</a>.</p></div>
      ${btn('Veranstaltung erstellen', { href: S().user ? '#/veranstaltungen/neu' : loginHref('/veranstaltungen/neu'), icon: 'plus' })}</div>
      <form class="search-row mt-6" data-submit="ev-search" role="search"><label class="sr-only" for="evq">Veranstaltungen durchsuchen</label>
        <input class="input" id="evq" name="q" type="search" value="${esc(query.q || '')}" placeholder="Titel oder Ort">${btn('Suchen', { type: 'submit', variant: 'secondary', icon: 'search' })}</form>
      <div class="chip-row chip-row--scroll mt-4" role="group" aria-label="Filter">
        <a class="chip ${free ? 'is-active' : ''}" href="${qs({ free: free ? '' : '1' })}" ${free ? 'aria-current="true"' : ''}>${icon('euro')}Nur kostenlose</a>
        ${['municipal', 'club', 'school', 'community'].map((k) => `<a class="chip ${kind === k ? 'is-active' : ''}" href="${qs({ kind: kind === k ? '' : k })}" ${kind === k ? 'aria-current="true"' : ''}>${icon(KIND_INFO[k][2])}${{ municipal: 'Gemeinde', club: 'Vereine', school: 'Schulen', community: 'Communities' }[k]}</a>`).join('')}
      </div>
      <div class="chip-scroll mt-2" role="group" aria-label="Kategorie">
        <a class="chip ${!cat ? 'is-active' : ''}" href="${qs({ category: '' })}" ${!cat ? 'aria-current="true"' : ''}>Alle Themen</a>
        ${Object.entries(CATEGORY).map(([k, [l, ic]]) => `<a class="chip ${cat === k ? 'is-active' : ''}" href="${qs({ category: k })}" ${cat === k ? 'aria-current="true"' : ''}>${icon(ic)}${esc(l)}</a>`).join('')}
      </div>`;
    if (!d) return `${head}<div class="mt-6">${loadingBox('Veranstaltungen werden geladen …')}</div></div>`;
    if (d.error) return `${head}${errorBox(d.error)}</div>`;
    const filtered = !!(query.q || cat || free || kind);
    return `${head}
      ${d.communityEvents.length && !filtered ? `<section class="mt-8"><h2 style="font-size:1.25rem">Aus Ihren Communities</h2><p class="small muted mt-2">Nur für Mitglieder sichtbar.</p>
        <div class="grid-3 mt-4">${d.communityEvents.map(eventCard).join('')}</div></section>` : ''}
      <section class="mt-8"><h2 style="font-size:1.25rem">${filtered ? 'Suchergebnis' : 'Demnächst'}</h2>
        <p class="small muted mt-2" role="status"><strong>${d.events.length}</strong> ${d.events.length === 1 ? 'Veranstaltung' : 'Veranstaltungen'}</p>
        ${d.events.length ? `<div class="grid-3 mt-4">${d.events.map(eventCard).join('')}</div>`
          : `<div class="mt-4">${empty({ ic: 'calendar', title: filtered ? 'Keine passende Veranstaltung' : 'Noch keine Veranstaltungen', text: filtered ? 'Versuchen Sie einen anderen Suchbegriff oder entfernen Sie Filter.' : 'Sobald Vereine, Schulen oder die Gemeinde etwas veröffentlichen, erscheint es hier.', action: filtered ? btn('Filter entfernen', { href: '#/veranstaltungen', variant: 'secondary' }) : '' })}</div>`}
      </section></div>`;
  },
  mount(root, params, query, ctx) {
    const key = new URLSearchParams(query).toString();
    const p = new URLSearchParams(); ['q', 'category', 'kind', 'free'].forEach((k) => query[k] && p.set(k, query[k]));
    refresh(`list:${key}`, () => api(`/api/events?${p}`).then((r) => { cache.list[key] = r; }).catch((e) => { cache.list[key] = { error: e.message }; }), ctx);
  },
  actions: { 'ev-reload': (el, e, ctx) => { cache.list = {}; ctx.rerender({ focus: false }); } },
  submit: { 'ev-search': (form, data, ctx) => { const p = new URLSearchParams({ ...ctx.query, q: data.q?.trim() || '' }); if (!p.get('q')) p.delete('q'); ctx.go(`#/veranstaltungen${p.toString() ? `?${p}` : ''}`); } },
};

// ================================================================ Detail
function factRows(e, { preview = false } = {}) {
  const addr = e.place.address ? esc(e.place.address) : e.addressHidden ? `<span class="muted">${icon('lock', 'icon--sm')} Die genaue Adresse sehen nur eingeladene Gäste.</span>` : preview ? '<span class="muted">fehlt</span>' : '';
  const rows = [
    ['calendar', 'Wann', e.date ? `<strong>${longDate(e.date)}</strong><br>${esc(e.start || '–')}${e.end ? `–${esc(e.end)}` : ''} Uhr` : '<span class="muted">noch offen</span>'],
    ['map-pin', 'Wo', `<strong>${esc(e.place.name || '–')}</strong>${e.place.district ? ` · ${esc(e.place.district)}` : ''}${addr ? `<br>${addr}` : ''}`],
    ['users', 'Veranstalter', `${e.organizer?.slug ? `<a href="#/organisation/${enc(e.organizer.slug)}">${esc(e.organizer.name || '')}</a>` : e.organizer?.municipalitySlug ? `<a href="#/gemeinde/${enc(e.organizer.municipalitySlug)}">${esc(e.organizer.name || '')}</a>` : esc(e.organizer?.name || '')}${e.organizer?.verified ? ` ${badge('verifiziert', 'verified', 'badge-check')}` : ''}${e.community && e.organizer?.type !== 'community' ? `<br><a href="#/community/${enc(e.community.slug)}">${esc(e.community.name)}</a>` : e.organizer?.type === 'community' && e.organizer.slug ? `<br><a href="#/community/${enc(e.organizer.slug)}">Zur Community</a>` : ''}`],
    ['euro', 'Kosten', e.pricing === 'paid' ? (e.tickets.length ? e.tickets.map((t) => `${esc(t.name)}: ${euro(t.price)}`).join('<br>') : 'kostenpflichtig') : 'kostenlos'],
    ['clipboard-check', 'Plätze', e.seats ? `${e.seatsLeft} von ${e.seats} frei` : 'ohne Begrenzung'],
  ];
  if (e.accessibility) rows.push(['accessibility', 'Barrierefreiheit', esc(e.accessibility)]);
  return `<dl class="event-facts">${rows.map(([ic, l, v]) => `<div class="event-fact"><dt>${icon(ic)}${l}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

function bookingBox(e, path) {
  const b = e.me?.booking; const active = b?.status === 'active';
  if (e.me?.canManage) return `<div class="stack-sm">${statusBadge(e.status)}<p class="small muted">${STATUS_HELP[e.status] || ''}</p>${btn('Veranstaltung verwalten', { href: `#/veranstaltungen/verwalten/${enc(e.id)}`, block: true, icon: 'settings' })}</div>`;
  if (e.status === 'cancelled') return alertBox('Abgesagt', `${e.cancelReason ? `Begründung: „${esc(e.cancelReason)}“. ` : ''}${b?.cancelledByOrganizer ? 'Ihre Anmeldung wurde aufgehoben.' : ''}`, 'danger', 'x');
  // Veranstaltungen mit Tickets (Phase 11): eigener Bestellablauf statt Anmeldung
  if (e.status !== 'suspended') { const tb = ticketBox(e, path); if (tb !== null) return tb; }
  if (e.status === 'suspended') return alertBox('Vorläufig ausgesetzt', `Das CIRUNO-Team prüft diese Veranstaltung.${active ? ' Ihre Anmeldung bleibt bestehen. Sie können sich trotzdem abmelden.' : ''}`, 'warning', 'lock') + (active ? `<div class="mt-4">${btn('Abmelden', { action: 'ev-unregister', variant: 'secondary', block: true })}</div>` : '');
  if (e.status === 'completed') return alertBox('Vorbei', 'Diese Veranstaltung hat schon stattgefunden.', 'info', 'check-circle-2');
  if (active) return `${alertBox('Sie sind angemeldet', b.companions ? `Mit ${b.companions} Begleitung${b.companions === 1 ? '' : 'en'}.` : 'Wir freuen uns auf Sie.', 'success')}<div class="mt-4">${btn('Abmelden', { action: 'ev-unregister', variant: 'secondary', block: true })}</div>`;
  if (e.pricing === 'paid') return `${alertBox('Ticketverkauf noch nicht freigeschaltet', 'Kostenpflichtige Tickets kann man über CIRUNO noch nicht kaufen. Bitte wenden Sie sich direkt an den Veranstalter.', 'info', 'euro')}`;
  if (e.seats && e.seatsLeft === 0) return alertBox('Ausgebucht', 'Alle Plätze sind vergeben. Eine Warteliste gibt es noch nicht.', 'warning', 'hourglass');
  if (!S().user) return `<p class="small muted">Zum Anmelden brauchen Sie ein Konto. Das Ansehen geht ohne.</p><div class="mt-4">${btn('Anmelden und teilnehmen', { href: loginHref(path), block: true, size: 'lg' })}</div>`;
  if (!e.me?.canRegister) return alertBox('Anmeldung nicht möglich', 'Für diese Veranstaltung kann man sich gerade nicht anmelden.', 'info');
  const maxComp = e.seats ? Math.min(2, Math.max(0, e.seatsLeft - 1)) : 2;
  return `<form data-submit="ev-register" class="stack-sm">
    <div class="field"><label class="field__label" for="companions">Bringen Sie jemanden mit?</label>
      <select class="select" id="companions" name="companions">${Array.from({ length: maxComp + 1 }, (_, i) => `<option value="${i}">${i === 0 ? 'Nein, ich komme allein' : `Ja, ${i} Person${i === 1 ? '' : 'en'}`}</option>`).join('')}</select></div>
    ${btn('Verbindlich anmelden', { type: 'submit', block: true, size: 'lg', icon: 'check' })}
    <p class="small muted">Sie können sich bis zum Beginn wieder abmelden.</p></form>`;
}

function eventView(e, { preview = false, path = '' } = {}) {
  return `<article class="event-detail">
    <div class="event-hero">${photo(e.cover || 'kaffee', PHOTOS[e.cover] || '')}</div>
    <div class="event-layout">
      <div class="event-main">
        <div class="row" style="gap:8px;flex-wrap:wrap">${badge(esc(KIND_INFO[e.kind]?.[0] || ''), '', KIND_INFO[e.kind]?.[2])}${badge(esc(catLabel(e.category)), '', catIcon(e.category))}${e.visibility === 'invite' ? badge('Privat', 'info', 'lock') : e.visibility === 'community' ? badge('Nur für Mitglieder', 'info', 'users') : ''}</div>
        <h1 class="event-title">${esc(e.title || 'Ohne Titel')}</h1>
        ${factRows(e, { preview })}
        ${!preview && ['published', 'cancelled', 'completed'].includes(e.status) ? `<div class="btn-row mt-4 no-print">
          ${e.place.address ? `<button class="btn btn--ghost btn--sm" type="button" data-action="route" data-name="${esc(e.place.name || '')}" data-address="${esc(e.place.address)}">${icon('route')}<span>Route</span></button>` : ''}
          ${e.status !== 'completed' ? `<button class="btn btn--ghost btn--sm" type="button" data-action="ics" data-event="${esc(e.id)}">${icon('calendar-plus')}<span>In den Kalender</span></button>` : ''}
          ${e.visibility === 'public' ? `<button class="btn btn--ghost btn--sm" type="button" data-action="ev-share">${icon('share-2')}<span>Teilen</span></button>` : ''}</div>` : ''}
        <section class="mt-8"><h2 style="font-size:1.25rem">Worum geht es?</h2><div class="event-desc mt-2">${e.description ? esc(e.description).replace(/\n/g, '<br>') : '<span class="muted">Noch keine Beschreibung.</span>'}</div></section>
        ${!preview && S().user && !e.me?.canManage ? `<p class="mt-8">${btn('Veranstaltung melden', { action: 'ev-report', variant: 'ghost', size: 'sm', icon: 'flag' })}</p>` : ''}
      </div>
      <aside class="event-aside card card--pad">${preview ? `<p class="small muted">So sieht der Anmeldebereich aus, sobald die Veranstaltung veröffentlicht ist.</p>` : bookingBox(e, path)}${!preview && cache.chat[e.id] ? `<div class="mt-4">${eventChatBox(cache.chat[e.id])}</div>` : ''}</aside>
    </div></article>`;
}

export function reportDialog(targetType, targetId, title = 'Veranstaltung melden') {
  openDialog({
    title,
    body: `<p class="muted">Das CIRUNO-Team sieht sich jede Meldung an. Bei Gefahr rufen Sie bitte 110.</p>
      <div class="stack-sm mt-4" role="radiogroup" aria-label="Grund">${REASONS.map(([v, l], i) => choice({ name: 'reason', value: v, label: l, radio: true, checked: i === 0 })).join('')}</div>
      <div class="mt-4">${field({ id: 'rdetails', label: 'Was ist passiert?', textarea: true, rows: 3, optional: true, attrs: 'maxlength="2000"' })}</div>`,
    actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Meldung senden', value: 'send' }],
    onAction: (v, dlg) => {
      if (v !== 'send') return true;
      const reason = dlg.querySelector('input[name=reason]:checked')?.value;
      api('/api/reports', { method: 'POST', body: { targetType, targetId, reason, details: dlg.querySelector('#rdetails').value } })
        .then((r) => { dlg.close(); toast(r.message); }).catch((err) => toast(err.message, 'circle-alert'));
      return false;
    },
  });
}

export const detail = {
  area: 'person',
  title: 'Veranstaltung',
  render(params, query, ctx) {
    const d = cache.detail[params.id];
    const back = `<a class="backlink" href="#/veranstaltungen">${icon('chevron-left')}Alle Veranstaltungen</a>`;
    if (!d) return `<div class="page">${back}<h1 class="sr-only">Veranstaltung</h1>${loadingBox('Veranstaltung wird geladen …')}</div>`;
    if (d.error) return `<div class="page">${back}${empty({ ic: 'calendar', h1: true, title: d.status === 404 ? 'Veranstaltung nicht gefunden' : 'Konnte nicht geladen werden', text: d.status === 404 ? 'Diese Veranstaltung gibt es nicht, oder sie ist privat und Sie sind nicht eingeladen.' : esc(d.error), action: btn('Alle Veranstaltungen', { href: '#/veranstaltungen', variant: 'secondary' }) })}</div>`;
    return `<div class="page">${back}${eventView(d.event, { path: ctx.path })}</div>`;
  },
  mount(root, params, query, ctx) {
    refresh(`detail:${params.id}`, () => api(`/api/events/${enc(params.id)}`).then(async (r) => { cache.detail[params.id] = r; if (S().user && r.event?.status === 'published' || r.event?.me?.canManage) cache.chat[params.id] = await api(`/api/events/${enc(params.id)}/chat`).catch(() => null); }).catch((e) => { cache.detail[params.id] = { error: e.message, status: e.status }; }), ctx);
  },
  actions: {
    ...ticketActions,
    'ev-reload': (el, e, ctx) => { delete cache.detail[ctx.params.id]; ctx.rerender({ focus: false }); },
    'ev-report': (el, e, ctx) => reportDialog('activity', ctx.params.id),
    'ev-share': (el, e, ctx) => shareDialog({ title: cache.detail[ctx.params.id]?.event?.title || 'Veranstaltung', path: `/veranstaltung/${encodeURIComponent(ctx.params.id)}` }),
    'ev-unregister': async (el, e, ctx) => {
      if (!(await confirmDialog({ title: 'Wirklich abmelden?', text: 'Ihr Platz wird für andere frei.', confirm: 'Abmelden', danger: true }))) return;
      try { await api(`/api/events/${enc(ctx.params.id)}/unregister`, { method: 'POST' }); toast('Sie sind abgemeldet.'); }
      catch (err) { toast(err.message, 'circle-alert'); }
      delete cache.detail[ctx.params.id]; cache.mine = null; ctx.rerender({ focus: false });
    },
  },
  submit: {
    'ev-register': async (form, data, ctx) => {
      try {
        const r = await api(`/api/events/${enc(ctx.params.id)}/register`, { method: 'POST', body: { companions: Number(data.companions || 0) } });
        cache.detail[ctx.params.id] = { ...cache.detail[ctx.params.id], event: r.event }; fresh.add(`detail:${ctx.params.id}`);
        cache.mine = null; toast('Sie sind angemeldet.');
      } catch (err) { toast(err.message, 'circle-alert'); delete cache.detail[ctx.params.id]; }
      ctx.rerender({ focus: false });
    },
  },
};

// ================================================================ Erstellen-Assistent
const STEP_NAMES = ['Art', 'Inhalt', 'Zeit und Ort', 'Teilnahme', 'Vorschau'];
const FIELD_STEP = { kind: 1, title: 2, description: 2, category: 2, cover: 2, date: 3, start: 3, end: 3, placeName: 3, address: 3, publicVenue: 3, accessibility: 3, visibility: 4, communityId: 4, tenantId: 4, seats: 4, pricing: 4, tickets: 4 };
const blank = () => ({ title: '', description: '', category: '', cover: 'noten', date: '', start: '', end: '', place: { name: '', address: '', district: '' }, publicVenue: false, accessibility: '', visibility: '', seats: '', pricing: 'free', tickets: [], communityId: '', tenantId: '' });
const wiz = { id: null, loading: false, error: null, contexts: null, choice: null, kind: null, organizer: null, d: blank(), status: 'draft', statusReason: null, errors: {}, checks: null, message: null, event: null };

function resetWiz(id) { Object.assign(wiz, { id: id || null, loading: !!id, contexts: null, error: null, choice: null, kind: null, organizer: null, d: blank(), status: 'draft', statusReason: null, errors: {}, checks: null, message: null, event: null, pre: null }); }
function fromEvent(ev) {
  return { title: ev.title || '', description: ev.description || '', category: ev.category || '', cover: ev.cover || 'noten', date: ev.date || '', start: ev.start || '', end: ev.end || '',
    place: { name: ev.place?.name || '', address: ev.place?.address || '', district: ev.place?.district || '' }, publicVenue: !!ev.publicVenue, accessibility: ev.accessibility || '',
    visibility: ev.visibility, seats: ev.seats ?? '', pricing: ev.pricing, tickets: (ev.ticketConfig || []).map((t) => ({ name: t.name, price: String(t.price).replace('.', ','), quota: t.quota ?? '' })), communityId: ev.communityId || '', tenantId: ev.tenantId || '' };
}
const wizUrl = (n) => `#/veranstaltungen/neu?${wiz.id ? `id=${enc(wiz.id)}&` : ''}schritt=${n}`;
const providerCtx = () => { const id = wiz.organizer?.type === 'provider' ? wiz.organizer.id : wiz.event?.providerId; return id && wiz.contexts?.contexts ? wiz.contexts.contexts.find((c) => c.type === 'provider' && c.id === id) : null; };
const orgType = () => wiz.organizer?.type || wiz.event?.organizer?.type;
const needsReviewNow = () => wiz.d.visibility === 'public' || (!wiz.d.visibility && orgType() === 'provider');

function readStep(step, data) {
  const d = wiz.d;
  if (step === 2) Object.assign(d, { title: (data.title || '').trim(), description: (data.description || '').trim(), category: data.category || '', cover: data.cover || d.cover });
  if (step === 3) Object.assign(d, { date: data.date || '', start: data.start || '', end: data.end || '', place: { name: (data.placeName || '').trim(), address: (data.address || '').trim(), district: (data.district || '').trim() }, publicVenue: data.publicVenue === 'yes', accessibility: (data.accessibility || '').trim() });
  if (step === 4) {
    Object.assign(d, { visibility: data.visibility || d.visibility, seats: (data.seats || '').trim(), pricing: data.pricing || d.pricing });
    if ('communityId' in data) d.communityId = data.communityId || '';
    if ('tenantId' in data) d.tenantId = data.tenantId || '';
    d.tickets = [0, 1, 2].map((i) => ({ name: (data[`tname${i}`] || '').trim(), price: (data[`tprice${i}`] || '').trim(), quota: (data[`tquota${i}`] || '').trim() })).filter((t) => t.name || t.price);
  }
}
const body = () => ({ ...wiz.d, seats: wiz.d.seats === '' ? null : Number(wiz.d.seats), tickets: wiz.d.tickets.map((t) => ({ ...t, quota: t.quota === '' ? null : Number(t.quota) })) });

async function save() {
  if (!wiz.id) {
    const r = await api('/api/events', { method: 'POST', body: { ...body(), kind: wiz.kind, organizer: wiz.organizer } });
    wiz.id = r.event.id; wiz.event = r.event; wiz.status = r.event.status;
  } else {
    const r = await api(`/api/events/${enc(wiz.id)}`, { method: 'PUT', body: body() });
    wiz.event = r.event; wiz.status = r.event.status;
  }
  wiz.d.visibility = wiz.event.visibility;
}
async function loadChecks() {
  const r = await api(`/api/events/${enc(wiz.id)}`);
  wiz.event = r.event; wiz.checks = r.checks || {};
}

function stepBody(step) {
  const d = wiz.d; const e = wiz.errors;
  if (step === 1) {
    if (wiz.id) return `<section class="card form-section"><h2>Art der Veranstaltung</h2><p>${badge(esc(KIND_INFO[wiz.event?.kind]?.[0] || ''), '', KIND_INFO[wiz.event?.kind]?.[2])}</p><p class="muted mt-2">Veranstalter: ${esc(wiz.event?.organizer?.name || '')}. Art und Veranstalter lassen sich nach dem Anlegen nicht mehr ändern.</p></section>`;
    if (!wiz.contexts) return loadingBox('Ihre Möglichkeiten werden geladen …');
    if (wiz.contexts.error) return errorBox(wiz.contexts.error, 'wiz-reload');
    const opts = wiz.contexts.contexts.flatMap((c) => c.kinds.map((k) => ({ value: `${k}|${c.type}|${c.id}`, k, c })));
    const groups = [['provider', 'Im Namen Ihrer Organisation'], ['community', 'Für eine Ihrer Communities'], ['user', 'Privat']];
    return `<section class="card form-section"><h2>Was für eine Veranstaltung?</h2>
      <p class="muted" style="margin-bottom:16px">Je nach Art gelten andere Regeln: Öffentliche Veranstaltungen prüft das CIRUNO-Team, private Einladungen und Termine nur für Community-Mitglieder nicht.</p>
      ${groups.map(([type, label]) => { const g = opts.filter((o) => o.c.type === type); return g.length ? `<h3 class="form-subhead">${label}</h3><div class="stack-sm">${g.map((o) => choice({ name: 'choice', value: o.value, radio: true, checked: wiz.choice ? wiz.choice === o.value : !!wiz.pre && o === opts.find((x) => x.c.type === 'provider' && x.c.id === wiz.pre), label: `${esc(KIND_INFO[o.k][0])}${type !== 'user' ? ` · ${esc(o.c.label)}` : ''}`, desc: esc(KIND_INFO[o.k][1]) + (type === 'provider' && !o.c.verified ? ' Ihre Organisation ist noch nicht verifiziert: Veröffentlichen geht erst nach der Prüfung.' : '') })).join('')}</div>` : ''; }).join('')}
      ${e.kind ? `<p class="field__error mt-2">${icon('circle-alert')}<span>${esc(e.kind)}</span></p>` : ''}
      ${!opts.some((o) => o.c.type === 'community') ? `<p class="small muted mt-4">Community-Veranstaltungen legen Eigentümer und Admins einer Community an. <a href="#/communities">Communities ansehen</a></p>` : ''}
      <p class="small muted mt-2">Konten für Minderjährige und kommerzielle Veranstaltungen von Minderjährigen sind noch nicht freigeschaltet.</p></section>`;
  }
  if (step === 2) {
    return `<section class="card form-section"><h2>Worum geht es?</h2>
      ${field({ id: 'title', label: 'Titel', value: d.title, error: e.title, attrs: 'maxlength="80" placeholder="z. B. Lichterfest auf dem Marktplatz"' })}
      ${field({ id: 'description', label: 'Beschreibung', textarea: true, rows: 5, value: d.description, error: e.description, hint: 'Was passiert, für wen ist es gedacht, was sollte man mitbringen?', attrs: 'maxlength="3000"' })}
      <div class="field ${e.category ? 'field--error' : ''}"><label class="field__label" for="category">Kategorie</label>
        <select class="select" id="category" name="category" ${e.category ? 'aria-invalid="true" aria-describedby="category-err"' : ''}><option value="">Bitte wählen</option>${Object.entries(CATEGORY).map(([k, [l]]) => `<option value="${k}" ${d.category === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        ${e.category ? `<p class="field__error" id="category-err">${icon('circle-alert')}<span>${esc(e.category)}</span></p>` : ''}</div></section>
    <section class="card form-section"><h2>Titelbild</h2><p class="muted" style="margin-bottom:16px">Eigene Bilder hochladen kommt später. Bis dahin wählen Sie ein Beispielbild.</p>
      <div class="choice-grid choice-grid--4">${COVERS.map((p) => `<label class="interest"><input type="radio" name="cover" value="${p}" ${d.cover === p ? 'checked' : ''}><span style="padding:0;overflow:hidden;min-height:0">${photo(p, PHOTOS[p]).replace('<img', '<img style="width:100%;aspect-ratio:4/3;object-fit:cover"')}</span></label>`).join('')}</div></section>`;
  }
  if (step === 3) {
    const priv = (wiz.kind || wiz.event?.kind) === 'private';
    return `<section class="card form-section"><h2>Wann?</h2>
      <div class="inline-fields">${field({ id: 'date', label: 'Datum', type: 'date', value: d.date, error: e.date })}${field({ id: 'start', label: 'Beginn', type: 'time', value: d.start, error: e.start })}${field({ id: 'end', label: 'Ende', type: 'time', value: d.end, error: e.end })}</div></section>
    <section class="card form-section"><h2>Wo?</h2>
      ${field({ id: 'placeName', label: 'Name des Ortes', value: d.place.name, error: e.placeName, attrs: 'maxlength="100" placeholder="z. B. Marktplatz, Gemeindesaal, Sporthalle"' })}
      ${field({ id: 'address', label: 'Adresse mit Postleitzahl', value: d.place.address, error: e.address, hint: priv ? 'Sehen nur Ihre Gäste, nicht die Öffentlichkeit und nicht das CIRUNO-Team.' : 'Wird auf der Veranstaltungsseite angezeigt.', attrs: 'maxlength="160"' })}
      ${field({ id: 'district', label: 'Stadtteil', optional: true, value: d.place.district, attrs: 'maxlength="60"', hint: priv ? 'Steht in der Vorschau des Einladungslinks.' : '' })}
      ${priv ? '' : `<div class="field ${e.publicVenue ? 'field--error' : ''}">${choice({ name: 'publicVenue', value: 'yes', checked: d.publicVenue, label: 'Der Ort ist öffentlich zugänglich (keine Privatwohnung)', desc: 'Öffentliche Veranstaltungen finden nur an öffentlich zugänglichen Orten statt.' })}
        ${e.publicVenue ? `<p class="field__error">${icon('circle-alert')}<span>${esc(e.publicVenue)}</span></p>` : ''}</div>`}
      ${field({ id: 'accessibility', label: 'Barrierefreiheit', optional: true, textarea: true, rows: 2, value: d.accessibility, hint: 'z. B. stufenlos, Toilette, Sitzplätze, Induktionsschleife', attrs: 'maxlength="400"' })}</section>`;
  }
  if (step === 4) {
    const type = orgType();
    const visOpts = type === 'community' ? [['community', 'Nur Mitglieder der Community', 'Ohne Prüfung. Erscheint auf der Community-Seite und bei Mitgliedern unter „Veranstaltungen“.'], ['public', 'Öffentlich', 'Für alle auffindbar. Das CIRUNO-Team prüft die Veranstaltung vorher.']] : null;
    const tk = [0, 1, 2].map((i) => d.tickets[i] || { name: '', price: '', quota: '' });
    return `<section class="card form-section"><h2>Wer kann sie sehen?</h2>
      ${visOpts ? `<div class="stack-sm">${visOpts.map(([v, l, ds]) => choice({ name: 'visibility', value: v, label: l, desc: ds, radio: true, checked: (d.visibility || 'community') === v })).join('')}</div>`
        : type === 'user' ? alertBox('Nur mit Einladungslink', 'Private Einladungen sind nie öffentlich auffindbar. Nach dem Veröffentlichen erstellen Sie Einladungslinks, die Sie widerrufen und befristen können.', 'info', 'lock')
          : alertBox('Öffentlich', 'Veranstaltungen von Organisationen sind öffentlich und werden vor dem Erscheinen vom CIRUNO-Team geprüft.', 'info', 'eye')}</section>
    ${type === 'provider' && providerCtx()?.communities?.length ? `<section class="card form-section"><h2>Zu einer Community gehörig?</h2>
      <div class="field ${e.communityId ? 'field--error' : ''}"><label class="field__label" for="communityId">Community <span class="field__optional">(freiwillig)</span></label>
        <span class="field__hint" id="communityId-hint">Die Veranstaltung erscheint zusätzlich auf der Seite dieser Community. Zur Auswahl stehen öffentliche Communities, die Sie selbst verwalten oder die einer Verknüpfung mit Ihrer Organisation zugestimmt haben.</span>
        <select class="select" id="communityId" name="communityId" aria-describedby="communityId-hint"><option value="">Keine Community</option>${providerCtx().communities.map((c) => `<option value="${esc(c.id)}" ${d.communityId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        ${e.communityId ? `<p class="field__error">${icon('circle-alert')}<span>${esc(e.communityId)}</span></p>` : ''}</div></section>` : ''}
    ${type === 'provider' && providerCtx()?.municipalities?.length > 1 ? `<section class="card form-section"><h2>In welcher Gemeinde?</h2>
      <div class="field ${e.tenantId ? 'field--error' : ''}"><label class="field__label" for="tenantId">Gemeinde</label>
        <span class="field__hint" id="tenantId-hint">Unter „Vor Ort entdecken“ erscheint die Veranstaltung bei dieser Gemeinde. Zur Auswahl stehen Gemeinden, mit denen Ihre Organisation verknüpft ist.</span>
        <select class="select" id="tenantId" name="tenantId" aria-describedby="tenantId-hint">${providerCtx().municipalities.map((t) => `<option value="${esc(t.id)}" ${(d.tenantId || providerCtx().homeTenantId) === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
        ${e.tenantId ? `<p class="field__error">${icon('circle-alert')}<span>${esc(e.tenantId)}</span></p>` : ''}</div></section>` : ''}
    <section class="card form-section"><h2>Wie viele Plätze?</h2>
      ${field({ id: 'seats', label: 'Höchstzahl Teilnehmende', type: 'number', optional: true, value: d.seats, error: e.seats, hint: 'Leer lassen, wenn es keine Begrenzung gibt. Begleitpersonen zählen mit.', attrs: 'min="1" max="5000" inputmode="numeric"', inputClass: 'input--short' })}</section>
    ${type === 'provider' ? `<section class="card form-section"><h2>Kosten</h2>
      <div class="stack-sm">${choice({ name: 'pricing', value: 'free', label: 'Kostenlos', desc: 'Anmeldung direkt über CIRUNO.', radio: true, checked: d.pricing !== 'paid' })}
        ${choice({ name: 'pricing', value: 'paid', label: 'Kostenpflichtig (Vorbereitung)', desc: 'Ticketarten lassen sich schon anlegen. Einreichen und Verkaufen geht erst, wenn der Ticketverkauf freigeschaltet ist.', radio: true, checked: d.pricing === 'paid' })}</div>
      ${e.pricing ? `<p class="field__error">${icon('circle-alert')}<span>${esc(e.pricing)}</span></p>` : ''}
      <div class="ticket-rows mt-4" ${d.pricing === 'paid' ? '' : 'hidden'} data-tickets>
        <p class="field__label">Ticketarten</p>
        ${tk.map((t, i) => `<div class="inline-fields">${field({ id: `tname${i}`, label: `Name ${i + 1}`, optional: i > 0, value: t.name, attrs: 'maxlength="40" placeholder="z. B. Erwachsene"' })}${field({ id: `tprice${i}`, label: 'Preis in €', optional: i > 0, value: t.price, attrs: 'inputmode="decimal" placeholder="12,00"' })}${field({ id: `tquota${i}`, label: 'Kontingent', optional: true, value: t.quota, attrs: 'inputmode="numeric"' })}</div>`).join('')}
        ${e.tickets ? `<p class="field__error">${icon('circle-alert')}<span>${esc(e.tickets)}</span></p>` : ''}
      </div></section>` : ''}`;
  }
  // Schritt 5: Vorschau
  if (!wiz.checks || !wiz.event) return loadingBox('Vorschau wird vorbereitet …');
  const missing = Object.entries(wiz.checks);
  const paid = wiz.event.pricing === 'paid';
  const review = wiz.event.needsReview;
  return `<section class="card form-section"><h2>Prüfliste</h2>
      ${missing.length ? `<ul class="checklist">${missing.map(([k, m]) => `<li class="is-error">${icon('circle-alert')}<span>${esc(m)} <a href="${wizUrl(FIELD_STEP[k] || 2)}">Ändern</a></span></li>`).join('')}</ul>`
        : `<ul class="checklist"><li class="is-ok">${icon('check-circle-2')}<span>Alle Pflichtangaben sind vollständig.</span></li></ul>`}
      <p class="small muted mt-4">${paid ? 'Kostenpflichtige Veranstaltungen bleiben vorerst Entwurf, weil der Ticketverkauf noch nicht freigeschaltet ist.' : review ? 'Nach dem Einreichen prüft das CIRUNO-Team die Veranstaltung. Nach der Freigabe veröffentlichen Sie sie selbst.' : 'Diese Veranstaltung braucht keine Prüfung. Mit „Veröffentlichen“ ist sie sofort sichtbar – für Mitglieder bzw. Ihre eingeladenen Gäste.'}</p>
    </section>
    <section class="mt-6"><h2 class="eyebrow">Vorschau</h2><div class="card event-preview mt-2">${eventView(wiz.event, { preview: true })}</div></section>`;
}

export const wizard = {
  area: 'person',
  title: 'Veranstaltung erstellen',
  render(params, query) {
    if (!S().user) return `<div class="page page--narrow">${empty({ ic: 'calendar', h1: true, title: 'Veranstaltung erstellen', text: 'Zum Erstellen brauchen Sie ein Konto.', action: btn('Anmelden', { href: loginHref('/veranstaltungen/neu') }) })}</div>`;
    if (S().user.role === 'team') return `<div class="page page--narrow">${empty({ ic: 'shield-check', h1: true, title: 'Nicht für das Team', text: 'Das CIRUNO-Team prüft Veranstaltungen, legt aber selbst keine an.' })}</div>`;
    if ((query.id || null) !== wiz.id && !(query.id == null && wiz.id && query.schritt)) resetWiz(query.id);
    const step = Math.min(5, Math.max(1, Number(query.schritt || 1)));
    wiz.pre = query.veranstalter || wiz.pre || null;
    const back = `<a class="backlink" href="${wiz.id ? `#/veranstaltungen/verwalten/${enc(wiz.id)}` : '#/veranstaltungen/meine'}">${icon('chevron-left')}${wiz.id ? 'Zur Verwaltung' : 'Meine Veranstaltungen'}</a>`;
    if (wiz.loading) return `<div class="page page--narrow">${back}<h1>Veranstaltung bearbeiten</h1>${loadingBox('Entwurf wird geladen …')}</div>`;
    if (wiz.error) return `<div class="page page--narrow">${back}${empty({ ic: 'calendar', h1: true, title: 'Nicht verfügbar', text: esc(wiz.error) })}</div>`;
    if (wiz.id && !['draft', 'changes_requested'].includes(wiz.status)) return `<div class="page page--narrow">${back}<h1>${esc(wiz.d.title)}</h1>${alertBox('Nicht mehr im Entwurf', `Im Status „${esc(wiz.event?.statusLabel || wiz.status)}“ ändern Sie die Veranstaltung in der Verwaltung.`, 'info')}<div class="mt-4">${btn('Zur Verwaltung', { href: `#/veranstaltungen/verwalten/${enc(wiz.id)}` })}</div></div>`;
    if (step > 1 && !wiz.id && !wiz.kind) return `<div class="page page--narrow">${back}<h1>Neue Veranstaltung</h1>${alertBox('Bitte zuerst die Art wählen', '', 'info')}<div class="mt-4">${btn('Zu Schritt 1', { href: wizUrl(1) })}</div></div>`;
    const errCount = Object.keys(wiz.errors).length;
    const last = step === 5;
    const paid = wiz.event?.pricing === 'paid';
    const final = last ? (paid ? null : wiz.event?.needsReview ? ['Zur Prüfung einreichen', 'submit'] : ['Veröffentlichen', 'publish']) : null;
    return `<div class="page page--narrow event-wizard">${back}
      <div class="page-head"><h1>${wiz.id ? esc(wiz.d.title || 'Entwurf') : 'Neue Veranstaltung'}</h1>
        <p class="muted mt-2">${wiz.id ? `${statusBadge(wiz.status)} ` : ''}Ihre Angaben werden bei jedem „Weiter“ als Entwurf gespeichert.</p></div>
      ${wiz.status === 'changes_requested' && wiz.statusReason ? `<div class="mb-4">${alertBox('Das CIRUNO-Team bittet um diese Änderungen', `„${esc(wiz.statusReason)}“`, 'warning', 'pencil')}</div>` : ''}
      ${errCount && wiz.message ? `<div class="mb-4" role="alert">${alertBox('Bitte prüfen', esc(wiz.message), 'danger')}</div>` : ''}
      ${steps(step, 5, `Schritt ${step} von 5: ${STEP_NAMES[step - 1]}`)}
      <form class="mt-6" data-submit="wiz-step" novalidate>${stepBody(step)}
        <div class="btn-row mt-6" style="justify-content:space-between">${step > 1 ? btn('Zurück', { href: wizUrl(step - 1), variant: 'secondary', icon: 'arrow-left' }) : '<span></span>'}
          <span class="btn-row">${step > 1 && !last ? btn('Entwurf speichern', { action: 'wiz-save', variant: 'secondary', icon: 'check' }) : ''}
          ${last ? (final ? btn(final[0], { type: 'submit', size: 'lg', iconRight: 'check' }) : btn('Zu meinen Veranstaltungen', { href: '#/veranstaltungen/meine', size: 'lg' })) : btn('Weiter', { type: 'submit', size: 'lg', iconRight: 'arrow-right' })}</span></div>
      </form></div>`;
  },
  mount(root, params, query, ctx) {
    if (!S().user || S().user.role === 'team') return;
    const step = Number(query.schritt || 1);
    if (wiz.loading && wiz.id) {
      const id = wiz.id;
      api(`/api/events/${enc(id)}`).then((r) => {
        if (wiz.id !== id) return;
        if (!r.event.me?.canManage) throw new Error('Diese Veranstaltung dürfen Sie nicht bearbeiten.');
        Object.assign(wiz, { d: fromEvent(r.event), event: r.event, status: r.event.status, statusReason: r.event.statusReason, checks: r.checks || {}, loading: false });
      }).catch((err) => { Object.assign(wiz, { error: err.status === 404 ? 'Diese Veranstaltung gibt es nicht oder Sie dürfen sie nicht bearbeiten.' : err.message, loading: false }); })
        .then(() => ctx.rerender({ focus: false }));
      return;
    }
    if ((step === 1 && !wiz.id || step === 4) && !wiz.contexts && !wiz.loading) {
      api('/api/me/event-contexts').then((r) => { wiz.contexts = r; }).catch((e) => { wiz.contexts = { error: e.message }; }).then(() => ctx.rerender({ focus: false }));
    }
    if (step === 5 && wiz.id && !wiz.checks) loadChecks().catch((e) => toast(e.message, 'circle-alert')).then(() => ctx.rerender({ focus: false }));
    // Ticketzeilen nur bei „kostenpflichtig“
    root.querySelectorAll('input[name=pricing]').forEach((r) => r.addEventListener('change', () => { const t = root.querySelector('[data-tickets]'); if (t) t.hidden = r.value !== 'paid' || !r.checked; }));
    const firstErr = root.querySelector('[aria-invalid="true"]'); if (firstErr) firstErr.focus();
  },
  actions: {
    'wiz-reload': (el, e, ctx) => { wiz.contexts = null; ctx.rerender({ focus: false }); },
    'wiz-save': async (el, e, ctx) => {
      const step = Number(ctx.query.schritt || 1);
      const form = el.closest('form'); readStep(step, Object.fromEntries(new FormData(form)));
      try { await save(); wiz.errors = {}; wiz.message = null; toast('Entwurf gespeichert.'); ctx.go(`#/veranstaltungen/verwalten/${enc(wiz.id)}`); }
      catch (err) { wiz.errors = err.fields || {}; wiz.message = err.message; ctx.rerender(); }
    },
  },
  submit: {
    'wiz-step': async (form, data, ctx) => {
      const step = Number(ctx.query.schritt || 1);
      wiz.errors = {}; wiz.message = null;
      if (step === 1) {
        if (!wiz.id) {
          if (!data.choice) { wiz.errors = { kind: 'Bitte wählen Sie, was für eine Veranstaltung es wird.' }; wiz.message = 'Bitte wählen Sie die Art der Veranstaltung.'; ctx.rerender(); return; }
          const [kind, type, id] = data.choice.split('|');
          Object.assign(wiz, { choice: data.choice, kind, organizer: { type, id } });
          wiz.d.visibility = type === 'community' ? 'community' : type === 'user' ? 'invite' : 'public';
          if (type !== 'provider') wiz.d.pricing = 'free';
          wiz.event = { organizer: { type } };
        }
        ctx.go(wizUrl(2)); return;
      }
      if (step === 5) {
        const action = wiz.event?.needsReview ? 'submit' : 'publish';
        try {
          await api(`/api/events/${enc(wiz.id)}/${action}`, { method: 'POST', body: {} });
          toast(action === 'submit' ? 'Eingereicht. Das CIRUNO-Team prüft Ihre Veranstaltung.' : 'Veröffentlicht.');
          cache.mine = null; const id = wiz.id; resetWiz(null); ctx.go(`#/veranstaltungen/verwalten/${enc(id)}`);
        } catch (err) {
          if (err.fields && Object.keys(err.fields).length) wiz.checks = err.fields;
          wiz.message = err.message; wiz.errors = err.fields || { _: 1 }; ctx.rerender();
        }
        return;
      }
      readStep(step, data);
      try {
        await save();
        wiz.checks = null;
        ctx.go(wizUrl(step + 1));
      } catch (err) {
        const f = err.fields || {};
        wiz.errors = f; wiz.message = err.message;
        const target = Math.min(...Object.keys(f).map((k) => FIELD_STEP[k] || step), step);
        if (target !== step) ctx.go(wizUrl(target)); else ctx.rerender();
      }
    },
  },
};

// ================================================================ Meine Veranstaltungen
const GROUPS = [
  ['Entwürfe und Überarbeitung', ['draft', 'changes_requested']],
  ['Beim CIRUNO-Team', ['submitted', 'in_review', 'approved']],
  ['Veröffentlicht', ['published']],
  ['Ausgesetzt oder abgelehnt', ['suspended', 'rejected']],
  ['Vergangen oder abgesagt', ['completed', 'cancelled']],
];
const regRow = (r) => `<a class="list-item" href="#/veranstaltung/${enc(r.id)}"><img class="list-item__thumb" src="assets/img/${esc(r.cover || 'kaffee')}.jpg" alt="">
  <span class="list-item__main"><span class="list-item__title">${esc(r.title)}</span><span class="list-item__sub">${whenLabel(r)} · ${esc(r.placeName || '')}</span>
  ${r.booking.status === 'cancelled' ? `<span class="list-item__sub">${r.booking.cancelledByOrganizer ? 'Vom Veranstalter abgesagt' : 'Abgemeldet'}</span>` : r.status === 'suspended' ? '<span class="list-item__sub">Vorläufig ausgesetzt</span>' : ''}</span>${icon('chevron-right')}</a>`;

export const mine = {
  area: 'person',
  title: 'Meine Veranstaltungen',
  render(params, query) {
    if (!S().user) return `<div class="page page--narrow">${empty({ ic: 'calendar', h1: true, title: 'Meine Veranstaltungen', text: 'Melden Sie sich an, um Ihre Veranstaltungen und Anmeldungen zu sehen.', action: btn('Anmelden', { href: loginHref('/veranstaltungen/meine') }) })}</div>`;
    const tab = query.tab === 'angemeldet' ? 'angemeldet' : 'organisiert';
    const d = cache.mine;
    const head = `<div class="page page--narrow">${viewSwitch('Ihre Termine', [['Gruppenangebote', '#/termine', false], ['Veranstaltungen', '#/veranstaltungen/meine', true], ['Tickets', '#/tickets', false]])}<div class="page-head row row--between" style="align-items:flex-end;gap:16px;flex-wrap:wrap"><h1>Meine Veranstaltungen</h1>${S().user.role !== 'team' ? btn('Neue Veranstaltung', { href: '#/veranstaltungen/neu', icon: 'plus' }) : ''}</div>
      <nav class="tabs" aria-label="Ansicht"><a class="tab ${tab === 'organisiert' ? 'is-active' : ''}" href="#/veranstaltungen/meine" ${tab === 'organisiert' ? 'aria-current="page"' : ''}>Organisiert${d?.organized ? ` (${d.organized.length})` : ''}</a><a class="tab ${tab === 'angemeldet' ? 'is-active' : ''}" href="#/veranstaltungen/meine?tab=angemeldet" ${tab === 'angemeldet' ? 'aria-current="page"' : ''}>Angemeldet${d?.registrations ? ` (${d.registrations.filter((r) => r.booking.status === 'active').length})` : ''}</a></nav>`;
    if (!d) return `${head}${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `${head}${errorBox(d.error)}</div>`;
    if (tab === 'angemeldet') {
      const active = d.registrations.filter((r) => r.booking.status === 'active');
      const other = d.registrations.filter((r) => r.booking.status !== 'active');
      return `${head}${active.length ? `<div class="card mt-4">${active.map(regRow).join('')}</div>` : `<div class="mt-4">${empty({ ic: 'calendar', title: 'Keine Anmeldungen', text: 'Hier erscheinen Veranstaltungen, für die Sie sich angemeldet haben. Regelmäßige Gruppenangebote finden Sie unter „Termine“.', action: btn('Veranstaltungen entdecken', { href: '#/veranstaltungen' }) })}</div>`}
        ${other.length ? `<h2 class="mt-8" style="font-size:1.25rem">Abgemeldet oder abgesagt</h2><div class="card mt-4">${other.map(regRow).join('')}</div>` : ''}</div>`;
    }
    const staffHtml = d.staff?.length ? `<h2 class="mt-8" style="font-size:1.25rem">Beim Einlass helfen</h2><div class="card mt-4">${d.staff.map((x) => `<a class="list-item" href="#/einlass/${enc(x.id)}"><span class="list-item__main"><span class="list-item__title">${esc(x.title)}</span><span class="list-item__sub">${whenLabel(x)} · ${x.role === 'admin' ? 'Veranstaltungsadministration' : 'Einlass'}</span></span>${icon('scan-line')}</a>`).join('')}</div>` : '';
    if (!d.organized.length) return `${head}${staffHtml}<div class="mt-4">${empty({ ic: 'plus', title: 'Noch nichts organisiert', text: 'Laden Sie Freunde privat ein, planen Sie einen Termin für Ihre Community oder veröffentlichen Sie eine Veranstaltung für Ihre Organisation.', action: btn('Veranstaltung erstellen', { href: '#/veranstaltungen/neu' }) })}</div></div>`;
    return `${head}${GROUPS.map(([label, sts]) => { const rows = d.organized.filter((e) => sts.includes(e.status)); return rows.length ? `<h2 class="mt-8" style="font-size:1.25rem">${label}</h2><div class="card mt-4">${rows.map((e) => `<a class="list-item" href="#/veranstaltungen/verwalten/${enc(e.id)}"><img class="list-item__thumb" src="assets/img/${esc(e.cover || 'kaffee')}.jpg" alt="">
      <span class="list-item__main"><span class="list-item__title">${esc(e.title)}</span><span class="list-item__sub">${whenLabel(e)} · ${esc(e.organizer || '')}</span>
      <span class="list-item__sub row" style="gap:6px;flex-wrap:wrap">${statusBadge(e.status)}${e.visibility === 'invite' ? badge('Privat', 'info', 'lock') : e.visibility === 'community' ? badge('Mitglieder', 'info', 'users') : ''}${['published', 'approved', 'suspended'].includes(e.status) ? `<span>${e.bookings} Anmeldung${e.bookings === 1 ? '' : 'en'}${e.seats ? ` · ${e.seatsTaken}/${e.seats} Plätze` : ''}</span>` : ''}</span></span>${icon('chevron-right')}</a>`).join('')}</div>` : ''; }).join('')}${staffHtml}</div>`;
  },
  mount(root, params, query, ctx) {
    if (!S().user) return;
    refresh('mine', () => Promise.all([api('/api/me/events'), api('/api/me/event-staff').catch(() => ({ events: [] }))]).then(([r, st]) => { cache.mine = { ...r, staff: st.events }; }).catch((e) => { cache.mine = { error: e.message }; }), ctx);
  },
  actions: { 'ev-reload': (el, e, ctx) => { cache.mine = null; ctx.rerender({ focus: false }); } },
};

// ================================================================ Verwaltung
const MTABS = [['uebersicht', 'Übersicht'], ['tickets', 'Tickets'], ['teilnehmende', 'Teilnehmende'], ['einladungen', 'Einladungen'], ['verlauf', 'Verlauf']];
const DETAIL_LABEL = { date: 'Datum', start: 'Beginn', end: 'Ende', placeName: 'Ort', address: 'Adresse', description: 'Beschreibung', seats: 'Plätze', accessibility: 'Barrierefreiheit' };

function historyHtml(h) {
  if (!h?.length) return '<p class="muted">Noch keine Einträge.</p>';
  const val = (k, v) => (v == null || v === '' ? '–' : k === 'date' ? numDate(v) : k === 'description' ? 'geändert' : esc(String(v)));
  return `<ol class="history">${h.map((x) => `<li class="history__item">
    <p class="history__title"><strong>${esc(x.label)}</strong> <span class="muted small">· ${esc(x.actor)} · ${fmtTs(x.at)}</span></p>
    ${x.reason ? `<p class="history__reason">„${esc(x.reason)}“</p>` : ''}
    ${x.detail && typeof x.detail === 'object' ? `<ul class="small history__diff">${Object.entries(x.detail).map(([k, [a, b]]) => `<li>${esc(DETAIL_LABEL[k] || k)}: ${k === 'description' ? 'neu formuliert' : `${val(k, a)} → ${val(k, b)}`}</li>`).join('')}</ul>` : ''}
    ${x.affected ? `<p class="small muted">${x.affected} aktive Anmeldung${x.affected === 1 ? '' : 'en'} zu diesem Zeitpunkt</p>` : ''}</li>`).join('')}</ol>`;
}

function manageOverview(d, id) {
  const e = d.event; const st = e.status;
  const acts = [];
  if (['draft', 'changes_requested'].includes(st)) {
    acts.push(btn('Bearbeiten', { href: `#/veranstaltungen/neu?id=${enc(id)}&schritt=2`, variant: 'secondary', icon: 'pencil' }));
    if (e.pricing !== 'paid') acts.push(btn(e.needsReview ? 'Zur Prüfung einreichen' : 'Veröffentlichen', { href: `#/veranstaltungen/neu?id=${enc(id)}&schritt=5`, icon: 'check' }));
  }
  if (st === 'submitted') acts.push(btn('Einreichung zurückziehen', { action: 'm-act', variant: 'secondary', icon: 'arrow-left', attrs: 'data-act="withdraw"' }));
  if (st === 'approved') acts.push(btn('Jetzt veröffentlichen', { action: 'm-act', icon: 'check', attrs: 'data-act="publish"' }));
  if (['approved', 'published'].includes(st)) {
    acts.push(btn('Ändern', { action: 'm-edit', variant: 'secondary', icon: 'pencil' }));
    acts.push(btn('Absagen', { action: 'm-cancel', variant: 'danger', icon: 'x' }));
  }
  const appeals = cache.appeals[id];
  const openAppeal = appeals?.appeals?.find((a) => a.status === 'open');
  if (['suspended', 'rejected'].includes(st) && appeals && !openAppeal) acts.push(btn('Einspruch einlegen', { action: 'm-appeal', variant: 'secondary', icon: 'flag' }));
  const nums = [
    ['Anmeldungen', e.bookings ?? 0],
    ['Belegte Plätze', e.seats ? `${e.seatsTaken} / ${e.seats}` : `${e.seatsTaken}`],
    ['Sichtbarkeit', e.visibility === 'public' ? 'öffentlich' : e.visibility === 'community' ? 'Mitglieder' : 'nur Gäste'],
  ];
  return `<div class="stack">
    <section class="card card--pad"><div class="row" style="gap:8px;flex-wrap:wrap">${statusBadge(st)} ${badge(esc(KIND_INFO[e.kind]?.[0] || ''), '', KIND_INFO[e.kind]?.[2])}${e.needsReview ? badge('mit Prüfung', '', 'shield-check') : badge('ohne Prüfung', '', 'check')}</div>
      <p class="mt-4">${STATUS_HELP[st] || ''}</p>
      ${e.statusReason && ['changes_requested', 'rejected', 'suspended', 'cancelled'].includes(st) ? `<div class="mt-4">${alertBox(st === 'cancelled' ? 'Ihre Begründung' : 'Begründung des CIRUNO-Teams', `„${esc(e.statusReason)}“`, st === 'changes_requested' ? 'warning' : 'danger')}</div>` : ''}
      ${e.pricing === 'paid' && ['draft', 'changes_requested'].includes(st) ? `<div class="mt-4">${alertBox('Ticketverkauf noch nicht freigeschaltet', 'Kostenpflichtige Veranstaltungen können Sie vorbereiten, aber noch nicht einreichen oder veröffentlichen.', 'info', 'euro')}</div>` : ''}
      ${openAppeal ? `<div class="mt-4">${alertBox('Einspruch liegt beim Team', `Eingelegt am ${fmtTs(openAppeal.createdAt)}. Eine andere Person im CIRUNO-Team entscheidet.`, 'info', 'hourglass')}</div>` : ''}
      ${appeals?.appeals?.filter((a) => a.status !== 'open').map((a) => `<p class="small muted mt-2">Einspruch vom ${fmtTs(a.createdAt)}: ${esc(a.statusLabel)}${a.decision ? ` – „${esc(a.decision)}“` : ''}</p>`).join('') || ''}
      ${acts.length ? `<div class="btn-row mt-6">${acts.join('')}</div>` : ''}
      ${['published', 'approved'].includes(st) ? `<p class="small muted mt-4">Bei Änderungen an Datum, Uhrzeit oder Ort und bei einer Absage bekommen alle Angemeldeten eine Nachricht in ihr CIRUNO-Postfach. E-Mail und SMS sind in dieser Version noch nicht angebunden.</p>` : ''}
    </section>
    <div class="kpi-grid">${nums.map(([l, v]) => `<div class="card kpi"><span class="kpi__label">${l}</span><span class="kpi__value">${esc(String(v))}</span></div>`).join('')}</div>
    <section class="card card--pad"><div class="row row--between"><h2 style="font-size:1.25rem">So sehen andere die Veranstaltung</h2>${['published', 'cancelled', 'completed'].includes(st) ? btn('Öffentliche Seite', { href: `#/veranstaltung/${enc(id)}`, variant: 'ghost', size: 'sm', iconRight: 'arrow-right' }) : ''}</div>
      <div class="mt-4">${factRows(e, { preview: true })}</div></section>
  </div>`;
}

function participantsHtml(p, e) {
  if (!p) return loadingBox('Teilnehmende werden geladen …');
  if (p.error) return errorBox(p.error, 'm-reload');
  const active = p.participants.filter((x) => x.status === 'active');
  const other = p.participants.filter((x) => x.status !== 'active');
  return `<p class="muted">Nur Sie sehen diese Liste – nicht die Gäste und nicht das CIRUNO-Team. Es werden nur Anzeigenamen gezeigt.</p>
    <div class="kpi-grid mt-4"><div class="card kpi"><span class="kpi__label">Anmeldungen</span><span class="kpi__value">${p.totals.bookings}</span></div><div class="card kpi"><span class="kpi__label">Plätze belegt</span><span class="kpi__value">${p.totals.seatsTaken}${p.totals.seats ? ` / ${p.totals.seats}` : ''}</span></div></div>
    ${active.length ? `<div class="table-wrap mt-4"><table class="table"><caption class="sr-only">Angemeldete Personen</caption><thead><tr><th scope="col">Name</th><th scope="col">Begleitung</th><th scope="col">Angemeldet</th></tr></thead>
      <tbody>${active.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.companions || '–'}</td><td>${fmtTs(x.at)}</td></tr>`).join('')}</tbody></table></div>` : `<div class="mt-4">${empty({ ic: 'users', title: 'Noch keine Anmeldungen', text: e.visibility === 'invite' ? 'Teilen Sie einen Einladungslink, damit Gäste sich anmelden können.' : 'Sobald sich jemand anmeldet, steht die Person hier.' })}</div>`}
    ${other.length ? `<h3 class="mt-6 form-subhead">Abgemeldet</h3><ul class="small muted">${other.map((x) => `<li>${esc(x.name)} · ${x.cancelledByOrganizer ? 'durch Absage' : 'selbst abgemeldet'} ${fmtTs(x.cancelledAt)}</li>`).join('')}</ul>` : ''}
    ${p.guests.length ? `<h3 class="mt-6 form-subhead">Gäste mit Zugang</h3><div class="card mt-2">${p.guests.map((g) => `<div class="queue-item"><div><p class="queue-item__title">${esc(g.name)} ${g.removed ? badge('entfernt', 'danger') : ''}</p><p class="queue-item__sub">Über Einladungslink seit ${fmtTs(g.joinedAt)}</p></div>
      ${g.removed ? '' : `<div class="btn-row">${btn('Entfernen', { action: 'm-guest-remove', variant: 'secondary', size: 'sm', attrs: `data-uid="${esc(g.id)}" data-name="${esc(g.name)}"` })}</div>`}</div>`).join('')}</div>` : ''}
    <p class="small muted mt-6">Eine Warteliste gibt es noch nicht.</p>`;
}

function invitesHtml(inv, e) {
  if (e.visibility !== 'invite') return `<p class="muted">Einladungslinks gibt es nur für private Einladungen.</p>`;
  if (!inv) return loadingBox('Einladungen werden geladen …');
  if (inv.error) return errorBox(inv.error, 'm-reload');
  const canCreate = ['draft', 'published'].includes(e.status);
  return `<p class="muted">Wer den Link hat, sieht Titel, Datum und Stadtteil – die Adresse erst nach dem Annehmen. Links lassen sich befristen und jederzeit widerrufen. Gespeichert wird nur ein Prüfwert, nicht der Link selbst: Er wird Ihnen nur einmal angezeigt.</p>
    ${canCreate ? `<form class="card card--pad mt-4" data-submit="m-invite"><h2 style="font-size:1.125rem">Neuer Einladungslink</h2>
      <div class="inline-fields mt-2">${field({ id: 'label', label: 'Für wen?', optional: true, attrs: 'maxlength="60" placeholder="z. B. Nachbarn"' })}
        <div class="field"><label class="field__label" for="days">Gültig</label><select class="select" id="days" name="days">${[1, 3, 7, 14, 30].map((n) => `<option value="${n}" ${n === 7 ? 'selected' : ''}>${n} ${n === 1 ? 'Tag' : 'Tage'}</option>`).join('')}</select></div>
        ${field({ id: 'maxUses', label: 'Höchstens', optional: true, type: 'number', attrs: 'min="1" max="200" inputmode="numeric" placeholder="unbegrenzt"', hint: 'Personen' })}</div>
      <div class="btn-row mt-4">${btn('Link erstellen', { type: 'submit', icon: 'plus' })}</div></form>` : ''}
    ${inv.invites.length ? `<div class="card mt-4">${inv.invites.map((i) => `<div class="queue-item"><div><p class="queue-item__title">${esc(i.label || 'Einladungslink')} ${i.active ? badge('aktiv', 'success') : i.revoked ? badge('widerrufen', 'danger') : badge('abgelaufen')}</p>
      <p class="queue-item__sub">${i.uses}${i.maxUses ? ` von ${i.maxUses}` : ''} angenommen · gültig bis ${fmtTs(i.expiresAt)}</p></div>
      ${i.active ? `<div class="btn-row">${btn('Widerrufen', { action: 'm-revoke', variant: 'secondary', size: 'sm', attrs: `data-iid="${esc(i.id)}"` })}</div>` : ''}</div>`).join('')}</div>` : `<p class="muted mt-4">Noch keine Einladungslinks.</p>`}`;
}

async function loadManage(id) {
  const r = await api(`/api/events/${enc(id)}`);
  if (!r.event.me?.canManage) { const err = new Error('nf'); err.status = 404; throw err; }
  cache.detail[`m:${id}`] = r;
  cache.chat[id] = await api(`/api/events/${enc(id)}/chat`).catch(() => null);
  if (['suspended', 'rejected'].includes(r.event.status)) cache.appeals[id] = await api(`/api/appeals?subjectType=activity&subjectId=${enc(id)}`).catch(() => ({ appeals: [] }));
  else cache.appeals[id] = { appeals: [] };
}

export const manage = {
  area: 'person',
  title: 'Veranstaltung verwalten',
  render(params, query) {
    const id = params.id;
    const d = cache.detail[`m:${id}`];
    const back = `<a class="backlink" href="#/veranstaltungen/meine">${icon('chevron-left')}Meine Veranstaltungen</a>`;
    if (!S().user) return `<div class="page">${empty({ ic: 'lock', h1: true, title: 'Bitte anmelden', text: 'Die Verwaltung ist nur für die veranstaltende Seite.', action: btn('Anmelden', { href: loginHref(`/veranstaltungen/verwalten/${id}`) }) })}</div>`;
    if (!d) return `<div class="page">${back}<h1>Veranstaltung verwalten</h1>${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `<div class="page">${back}${empty({ ic: 'lock', h1: true, title: d.status === 404 ? 'Nicht gefunden' : 'Konnte nicht geladen werden', text: d.status === 404 ? 'Diese Veranstaltung gibt es nicht, oder Sie dürfen sie nicht verwalten.' : esc(d.error) })}</div>`;
    const e = d.event;
    // Tickets und Anmeldungen schließen sich aus: mit Tickets kein Reiter „Teilnehmende“ (die Liste steht unter „Tickets“)
    const tabs = MTABS.filter(([k]) => (k !== 'einladungen' || e.visibility === 'invite') && (k !== 'tickets' || e.pricing !== 'paid') && (k !== 'teilnehmende' || !e.ticketing));
    const tab = tabs.some(([k]) => k === query.tab) ? query.tab : 'uebersicht';
    let body = '';
    if (tab === 'uebersicht') body = `${manageOverview(d, id)}${cache.chat[id] ? `<div class="mt-6">${eventChatBox(cache.chat[id], { manage: true })}</div>` : ''}`;
    if (tab === 'teilnehmende') body = participantsHtml(cache.parts[id], e);
    if (tab === 'tickets') body = ticketAdminHtml(id, e);
    if (tab === 'einladungen') body = invitesHtml(cache.invites[id], e);
    if (tab === 'verlauf') body = `<p class="muted">Alle Statuswechsel und Änderungen, mit Zeitpunkt und wer sie vorgenommen hat. Einträge lassen sich nicht ändern oder löschen.</p><div class="mt-4">${historyHtml(d.history)}</div>`;
    return `<div class="page manage-event">${back}
      <div class="page-head manage-event__head">${photo(e.cover || 'kaffee', '').replace('<img', '<img class="manage-event__thumb"')}<div><h1>${esc(e.title)}</h1><p class="muted mt-2">${whenLabel(e)} · ${esc(e.organizer?.name || '')}</p></div></div>
      <nav class="tabs" aria-label="Bereiche">${tabs.map(([k, l]) => `<a class="tab ${tab === k ? 'is-active' : ''}" href="#/veranstaltungen/verwalten/${enc(id)}${k === 'uebersicht' ? '' : `?tab=${k}`}" ${tab === k ? 'aria-current="page"' : ''}>${l}${k === 'teilnehmende' && e.bookings ? ` (${e.bookings})` : ''}</a>`).join('')}</nav>
      <div class="mt-6">${body}</div></div>`;
  },
  mount(root, params, query, ctx) {
    if (!S().user) return;
    const id = params.id;
    refresh(`m:${id}`, () => loadManage(id).catch((e) => { cache.detail[`m:${id}`] = { error: e.message, status: e.status }; }), ctx);
    if (query.tab === 'tickets') ensureTicketAdmin(id, ctx);
    if (query.tab === 'teilnehmende' && !cache.parts[id]) api(`/api/events/${enc(id)}/participants`).then((r) => { cache.parts[id] = r; }).catch((e) => { cache.parts[id] = { error: e.message }; }).then(() => ctx.rerender({ focus: false }));
    if (query.tab === 'einladungen' && !cache.invites[id]) api(`/api/events/${enc(id)}/invites`).then((r) => { cache.invites[id] = r; }).catch((e) => { cache.invites[id] = { error: e.message }; }).then(() => ctx.rerender({ focus: false }));
  },
  actions: {
    ...ticketAdminActions,
    async 'ev-chat-toggle'(el, e, ctx) {
      const id = ctx.params.id; const on = el.dataset.on === '1';
      if (!on && !(await confirmDialog({ title: 'Chat ausschalten?', text: 'Teilnehmende können den Chat dann nicht mehr öffnen. Der Verlauf bleibt erhalten und ist beim Wiedereinschalten wieder da.', confirm: 'Ausschalten' }))) return;
      try { cache.chat[id] = await api(`/api/events/${enc(id)}/chat`, { method: 'POST', body: { enabled: on } }); toast(on ? 'Der Chat ist eingeschaltet. Angemeldete wurden im Postfach informiert.' : 'Der Chat ist ausgeschaltet.'); }
      catch (err) { toast(err.message, 'triangle-alert'); }
      ctx.rerender({ focus: false });
    },
    'm-reload': (el, e, ctx) => { const id = ctx.params.id; delete cache.parts[id]; delete cache.invites[id]; delete cache.detail[`m:${id}`]; ctx.rerender({ focus: false }); },
    'm-act': async (el, e, ctx) => {
      const id = ctx.params.id; const act = el.dataset.act;
      try { const r = await api(`/api/events/${enc(id)}/${act}`, { method: 'POST', body: {} }); toast(`${r.event.statusLabel}.`); }
      catch (err) { toast(err.message, 'circle-alert'); }
      cache.mine = null; delete cache.detail[`m:${id}`]; ctx.rerender({ focus: false });
    },
    'm-cancel': (el, e, ctx) => {
      const id = ctx.params.id; const ev = cache.detail[`m:${id}`].event;
      openDialog({
        title: 'Veranstaltung absagen',
        body: `<p>${ev.bookings ? `<strong>${ev.bookings} angemeldete ${ev.bookings === 1 ? 'Person bekommt' : 'Personen bekommen'}</strong> eine Nachricht mit Ihrer Begründung. Ihre Anmeldungen werden aufgehoben.` : 'Bisher hat sich niemand angemeldet.'} Eine Absage lässt sich nicht rückgängig machen.</p>
          <div class="mt-4">${field({ id: 'creason', label: 'Begründung für die Teilnehmenden', textarea: true, rows: 3, hint: 'Mindestens ein Satz, z. B. „Wegen Sturmwarnung fällt das Fest aus.“', attrs: 'maxlength="1000"' })}</div>`,
        actions: [{ label: 'Nicht absagen', value: 'close', variant: 'secondary' }, { label: 'Verbindlich absagen', value: 'go', variant: 'danger' }],
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          const reason = dlg.querySelector('#creason').value.trim();
          api(`/api/events/${enc(id)}/cancel`, { method: 'POST', body: { reason } }).then((r) => {
            dlg.close(); toast(`Abgesagt. ${r.bookingsAffected} ${r.bookingsAffected === 1 ? 'Person wurde' : 'Personen wurden'} benachrichtigt.`);
            cache.mine = null; delete cache.parts[id]; delete cache.detail[`m:${id}`]; ctx.rerender({ focus: false });
          }).catch((err) => { const f = dlg.querySelector('[data-field=creason]'); f.classList.add('field--error'); f.querySelector('.field__error')?.remove(); f.insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>${esc(err.message)}</span></p>`); });
          return false;
        },
      });
    },
    'm-edit': (el, e, ctx) => {
      const id = ctx.params.id; const ev = cache.detail[`m:${id}`].event; const v = fromEvent(ev);
      openDialog({
        title: 'Veranstaltung ändern',
        body: `<p class="muted">Titel, Art, Kategorie, Sichtbarkeit und Preise sind nach der Freigabe fest. ${ev.bookings ? `Bei Änderungen an Datum, Zeit oder Ort benachrichtigen wir ${ev.bookings === 1 ? 'die angemeldete Person' : `alle ${ev.bookings} Angemeldeten`}.` : ''} Jede Änderung steht im Verlauf.</p>
          <form id="editform" class="stack-sm mt-4" novalidate>
            <div class="inline-fields">${field({ id: 'date', label: 'Datum', type: 'date', value: v.date })}${field({ id: 'start', label: 'Beginn', type: 'time', value: v.start })}${field({ id: 'end', label: 'Ende', type: 'time', value: v.end })}</div>
            ${field({ id: 'placeName', label: 'Ort', value: v.place.name, attrs: 'maxlength="100"' })}
            ${field({ id: 'address', label: 'Adresse mit Postleitzahl', value: v.place.address, attrs: 'maxlength="160"' })}
            ${field({ id: 'district', label: 'Stadtteil', optional: true, value: v.place.district, attrs: 'maxlength="60"' })}
            ${ev.visibility !== 'invite' ? choice({ name: 'publicVenue', value: 'yes', checked: v.publicVenue, label: 'Öffentlich zugänglicher Ort' }) : ''}
            ${field({ id: 'seats', label: 'Plätze', type: 'number', optional: true, value: v.seats, hint: `Belegt: ${ev.seatsTaken}. Leer = unbegrenzt.`, attrs: 'min="1" inputmode="numeric"' })}
            ${field({ id: 'description', label: 'Beschreibung', textarea: true, rows: 4, value: v.description, attrs: 'maxlength="3000"' })}
            ${field({ id: 'accessibility', label: 'Barrierefreiheit', optional: true, textarea: true, rows: 2, value: v.accessibility, attrs: 'maxlength="400"' })}
          </form>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Änderungen speichern', value: 'save' }],
        onAction: (val, dlg) => {
          if (val !== 'save') return true;
          const f = Object.fromEntries(new FormData(dlg.querySelector('#editform')));
          const payload = { ...v, description: f.description.trim(), date: f.date, start: f.start, end: f.end, place: { name: f.placeName.trim(), address: f.address.trim(), district: f.district.trim() },
            publicVenue: ev.visibility === 'invite' ? false : f.publicVenue === 'yes', seats: f.seats === '' ? null : Number(f.seats), accessibility: f.accessibility.trim(), tickets: [] };
          dlg.querySelectorAll('.field__error').forEach((x) => x.remove()); dlg.querySelectorAll('.field--error').forEach((x) => x.classList.remove('field--error'));
          api(`/api/events/${enc(id)}`, { method: 'PUT', body: payload }).then((r) => {
            dlg.close();
            toast(!r.changed.length ? 'Nichts geändert.' : r.notified ? `Gespeichert. ${r.notified} ${r.notified === 1 ? 'Person wurde' : 'Personen wurden'} benachrichtigt.` : 'Änderungen gespeichert.');
            delete cache.detail[`m:${id}`]; delete cache.detail[id]; ctx.rerender({ focus: false });
          }).catch((err) => {
            const map = { placeName: 'placeName', address: 'address', date: 'date', start: 'start', end: 'end', seats: 'seats', description: 'description', publicVenue: 'district' };
            const entries = Object.entries(err.fields || {});
            if (!entries.length) toast(err.message, 'circle-alert');
            for (const [k, m] of entries) { const box = dlg.querySelector(`[data-field=${map[k] || 'description'}]`); if (box) { box.classList.add('field--error'); box.insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>${esc(m)}</span></p>`); } }
          });
          return false;
        },
      });
    },
    'm-appeal': (el, e, ctx) => {
      const id = ctx.params.id;
      openDialog({
        title: 'Einspruch einlegen',
        body: `<p class="muted">Eine andere Person im CIRUNO-Team prüft Ihren Einspruch – nicht die Person, die entschieden hat. Sie bekommen die Antwort in Ihr Postfach.</p><div class="mt-4">${field({ id: 'atext', label: 'Warum ist die Entscheidung aus Ihrer Sicht falsch?', textarea: true, rows: 5, hint: 'Mindestens 20 Zeichen.', attrs: 'maxlength="3000"' })}</div>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Einspruch senden', value: 'send' }],
        onAction: (v, dlg) => {
          if (v !== 'send') return true;
          api('/api/appeals', { method: 'POST', body: { subjectType: 'activity', subjectId: id, text: dlg.querySelector('#atext').value } })
            .then((r) => { dlg.close(); toast(r.message); delete cache.detail[`m:${id}`]; ctx.rerender({ focus: false }); })
            .catch((err) => toast(err.message, 'circle-alert'));
          return false;
        },
      });
    },
    'm-revoke': async (el, e, ctx) => {
      const id = ctx.params.id;
      if (!(await confirmDialog({ title: 'Link widerrufen?', text: 'Der Link funktioniert danach nicht mehr. Wer schon angenommen hat, bleibt Gast.', confirm: 'Widerrufen', danger: true }))) return;
      try { await api(`/api/events/${enc(id)}/invites/${enc(el.dataset.iid)}/revoke`, { method: 'POST' }); toast('Link widerrufen.'); } catch (err) { toast(err.message, 'circle-alert'); }
      delete cache.invites[id]; ctx.rerender({ focus: false });
    },
    'm-guest-remove': async (el, e, ctx) => {
      const id = ctx.params.id;
      if (!(await confirmDialog({ title: `${el.dataset.name} entfernen?`, text: 'Die Person verliert den Zugang zur Veranstaltung und zur Adresse. Eine Anmeldung wird aufgehoben.', confirm: 'Entfernen', danger: true }))) return;
      try { await api(`/api/events/${enc(id)}/guests/${enc(el.dataset.uid)}/remove`, { method: 'POST' }); toast('Gast entfernt.'); } catch (err) { toast(err.message, 'circle-alert'); }
      delete cache.parts[id]; delete cache.detail[`m:${id}`]; ctx.rerender({ focus: false });
    },
  },
  submit: {
    'm-invite': async (form, data, ctx) => {
      const id = ctx.params.id;
      try {
        const r = await api(`/api/events/${enc(id)}/invites`, { method: 'POST', body: { label: data.label, days: Number(data.days), maxUses: data.maxUses === '' ? null : Number(data.maxUses) } });
        const url = `${location.origin}${location.pathname}#/veranstaltung-einladung/${r.invite.token}`;
        delete cache.invites[id]; ctx.rerender({ focus: false });
        openDialog({ title: 'Einladungslink erstellt', body: `<p>Kopieren Sie den Link jetzt. Aus Sicherheitsgründen speichert CIRUNO ihn nicht und kann ihn nicht noch einmal anzeigen.</p>
          <label class="field__label mt-4" for="invlink">Link</label><input class="input" id="invlink" readonly value="${esc(url)}">`,
          actions: [{ label: 'Kopieren', value: 'copy' }, { label: 'Fertig', value: 'close', variant: 'secondary' }],
          onAction: (v, dlg) => { if (v === 'copy') { const i = dlg.querySelector('#invlink'); i.select(); navigator.clipboard?.writeText(i.value).then(() => toast('Link kopiert.')).catch(() => toast('Bitte markieren und kopieren Sie den Link selbst.', 'info')); return false; } return true; },
          onOpen: (dlg) => dlg.querySelector('#invlink').select() });
      } catch (err) { toast(err.message, 'circle-alert'); }
    },
  },
};

// ================================================================ Private Einladung annehmen
const inviteCache = {};
export const inviteAccept = {
  area: 'person',
  title: 'Einladung',
  render(params, query, ctx) {
    const d = inviteCache[params.token];
    if (!d) return `<div class="page page--narrow"><h1>Einladung</h1>${loadingBox('Einladung wird geprüft …')}</div>`;
    if (d.error) return `<div class="page page--narrow">${empty({ ic: 'lock', h1: true, title: d.status === 410 ? 'Diese Einladung gilt nicht mehr' : 'Einladung nicht gefunden', text: d.status === 410 ? 'Der Link ist abgelaufen, wurde widerrufen oder schon so oft benutzt wie vorgesehen. Bitten Sie die Gastgeberin oder den Gastgeber um einen neuen Link.' : 'Bitte prüfen Sie, ob der Link vollständig ist.', action: btn('Zur Startseite', { href: '#/', variant: 'secondary' }) })}</div>`;
    const e = d.event;
    return `<div class="page page--narrow"><article class="card invite-card">${photo(e.cover || 'kaffee', '').replace('<img', '<img class="invite-card__img"')}
      <div class="card--pad"><p class="eyebrow">${icon('lock', 'icon--sm')} Private Einladung</p><h1 class="mt-2">${esc(e.title)}</h1>
      <p class="mt-2"><strong>${e.date ? longDate(e.date) : ''}</strong>${e.start ? `, ${esc(e.start)} Uhr` : ''}${e.district ? ` · ${esc(e.district)}` : ''}</p>
      <p class="muted">Eingeladen von ${esc(e.host)}</p>
      <p class="small muted mt-4">Die genaue Adresse sehen Sie, nachdem Sie die Einladung angenommen haben. Andere Gäste sehen Ihren Namen nicht; nur die Gastgeberin oder der Gastgeber.</p>
      <div class="btn-row mt-6">${d.alreadyGuest ? btn('Zur Veranstaltung', { href: `#/veranstaltung/${enc(d.eventId)}`, iconRight: 'arrow-right' })
        : S().user ? btn('Einladung annehmen', { action: 'inv-accept', size: 'lg', icon: 'check' }) : btn('Anmelden und annehmen', { href: loginHref(ctx.path), size: 'lg' })}</div></div></article></div>`;
  },
  mount(root, params, query, ctx) {
    refresh(`inv:${params.token}`, () => api(`/api/event-invites/${enc(params.token)}`).then((r) => { inviteCache[params.token] = r; }).catch((e) => { inviteCache[params.token] = { error: e.message, status: e.status }; }), ctx);
  },
  actions: {
    'inv-accept': async (el, e, ctx) => {
      try { const r = await api(`/api/event-invites/${enc(ctx.params.token)}/accept`, { method: 'POST' }); toast('Einladung angenommen.'); delete cache.detail[r.eventId]; ctx.go(`#/veranstaltung/${enc(r.eventId)}`); }
      catch (err) { toast(err.message, 'circle-alert'); delete inviteCache[ctx.params.token]; ctx.rerender({ focus: false }); }
    },
  },
};

// ================================================================ Erstellen (Auswahl)
export const create = {
  area: 'person',
  title: 'Erstellen',
  render() {
    const u = S().user;
    const opt = (href, ic, title, text) => `<a class="card card--pad create-option" href="${href}">${icon(ic, 'icon--lg')}<span><strong>${title}</strong><span class="muted">${text}</span></span>${icon('chevron-right')}</a>`;
    return `<div class="page page--narrow"><div class="page-head"><h1>Erstellen</h1><p class="muted mt-2">Was möchten Sie anlegen?</p></div>
      <div class="stack">
        ${opt(u ? '#/veranstaltungen/neu' : loginHref('/veranstaltungen/neu'), 'calendar', 'Veranstaltung', 'Private Einladung, Termin für Ihre Community oder öffentliche Veranstaltung Ihrer Organisation.')}
        ${opt(u ? '#/communities/neu' : loginHref('/communities/neu'), 'users', 'Community', 'Eine Gruppe mit gemeinsamen Interessen, mit Ankündigungen und Mitgliederverwaltung.')}
        ${opt('#/anbieter', 'hand-heart', 'Regelmäßiges Gruppenangebot', 'Für Vereine und Gruppen, die Neue mit Ansprechperson und Abholung willkommen heißen.')}
      </div>
      ${u?.role === 'team' ? `<p class="small muted mt-6">Hinweis: Das CIRUNO-Team legt selbst keine Veranstaltungen an.</p>` : ''}</div>`;
  },
};

/** Für andere Seiten (Community-Seite, Postfach): Zwischenspeicher leeren */
export function invalidateEvents() { cache.list = {}; cache.mine = null; Object.keys(cache.detail).forEach((k) => delete cache.detail[k]); }
