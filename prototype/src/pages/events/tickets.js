// Tickets (Phase 11): Ticketauswahl auf der Veranstaltungsseite, „Meine Tickets“, digitales Ticket mit QR-Code,
// Ticketverwaltung für die Veranstaltung, Einlasskontrolle mit Kamera und Einladung für Einlasskräfte.
// Nur kostenlose Tickets – es gibt keinen Zahlungsschritt. Alles Wesentliche prüft der Server (server/modules/tickets.js):
// Kontingent, Verkaufszeitraum, Rechte, Gültigkeit beim Einlass. Hier wird nichts simuliert.
import { S } from '../../data/store.js';
import { icon, btn, esc, field, alertBox, empty, badge, photo, viewSwitch } from '../../components/ui.js';
import { toast, openDialog, confirmDialog } from '../../components/overlay.js';
import { api } from '../../data/api.js';
import { PHOTOS } from '../../data/seed.js';
import { longDate, shortDate } from '../../data/dates.js';

const enc = encodeURIComponent;
const loginHref = (ziel) => `#/login?ziel=${enc(ziel)}`;
const fmtTs = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '');
const loadingBox = (t) => `<p class="muted mt-4" role="status" data-loading>${t}</p>`;
const errorBox = (msg, action) => `<div class="mt-4">${alertBox('Konnte nicht geladen werden', esc(msg), 'danger')}${action ? `<div class="mt-4">${btn('Noch einmal versuchen', { action, variant: 'secondary' })}</div>` : ''}</div>`;
const whenLabel = (e) => (e?.date ? `${shortDate(e.date)} · ${e.start || '–'}${e.end ? `–${e.end}` : ''} Uhr` : 'Termin noch offen');
const STATUS_VARIANT = { valid: 'success', checked_in: 'info', cancelled: 'warning', void: 'warning', refunded: 'warning' };
const STATUS_ICON = { valid: 'check-circle-2', checked_in: 'door-open', cancelled: 'x', void: 'ban', refunded: 'x' };
const ticketBadge = (t) => badge(esc(t.statusLabel), STATUS_VARIANT[t.status] || '', STATUS_ICON[t.status]);
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);

// ================================================================ Ticketauswahl auf der Veranstaltungsseite
// Zustand je Veranstaltung: gewählte Mengen → Prüfschritt (Reservierung, 10 Minuten) → bestätigt
const order = {}; // eventId → { qty: {typeId: n}, key, reserved: order|null, done: order|null, error }
const st = (id) => (order[id] ||= { qty: {}, key: newKey(), reserved: null, done: null, error: null, busy: false });

/** Kasten in der Seitenleiste der Veranstaltung. Gibt null zurück, wenn die Veranstaltung keine Tickets nutzt. */
export function ticketBox(e, path) {
  const tk = e.ticketing;
  if (!tk) return null;
  const s = st(e.id);
  const mine = tk.myTickets ? `<div class="ticket-mine">${icon('ticket')}<div><strong>Sie haben ${tk.myTickets === 1 ? 'ein Ticket' : `${tk.myTickets} Tickets`}</strong><span class="small muted">Zeigen Sie den QR-Code am Eingang.</span></div>${btn('Meine Tickets', { href: '#/tickets', variant: 'secondary', size: 'sm' })}</div>` : '';
  if (e.status === 'cancelled') return `${alertBox('Abgesagt', `${e.cancelReason ? `Begründung: „${esc(e.cancelReason)}“. ` : ''}${tk.myTickets ? '' : 'Ihre Tickets sind ungültig.'}`, 'danger', 'x')}${btn('Meine Tickets', { href: '#/tickets', variant: 'secondary', block: true })}`;
  if (e.status === 'completed') return alertBox('Vorbei', 'Diese Veranstaltung hat schon stattgefunden.', 'info', 'check-circle-2');
  if (s.done) {
    const n = s.done.tickets.length;
    return `<div class="stack-sm ticket-done" tabindex="-1" data-focus-here>${alertBox(n === 1 ? 'Ihr Ticket ist da' : `Ihre ${n} Tickets sind da`, `Bestellung <strong>${esc(s.done.id)}</strong>. Am Eingang zeigen Sie den QR-Code – auf dem Handy oder ausgedruckt.`, 'success', 'ticket')}
      ${btn(n === 1 ? 'Ticket öffnen' : 'Tickets ansehen', { href: n === 1 ? `#/tickets/${enc(s.done.tickets[0])}` : '#/tickets', block: true, size: 'lg', icon: 'qr-code' })}
      ${btn('Weitere Tickets wählen', { action: 'tk-again', variant: 'ghost', block: true })}</div>`;
  }
  if (s.reserved) {
    const o = s.reserved;
    const total = o.items.reduce((a, i) => a + i.quantity, 0);
    return `<div class="stack-sm" tabindex="-1" data-focus-here>
      <h2 class="ticket-box__title">Bestellung prüfen</h2>
      <ul class="ticket-review">${o.items.map((i) => `<li><span>${i.quantity} × ${esc(i.name)}</span><strong>kostenlos</strong></li>`).join('')}
        <li class="ticket-review__sum"><span>${total} ${total === 1 ? 'Ticket' : 'Tickets'} gesamt</span><strong>0,00 €</strong></li></ul>
      <p class="small muted">${icon('clock', 'icon--sm')} Für Sie zurückgelegt bis ${fmtTime(o.reservedUntil)} Uhr. Es fallen keine Kosten an, es gibt keinen Zahlungsschritt.</p>
      ${btn('Verbindlich bestellen', { action: 'tk-confirm', block: true, size: 'lg', icon: 'check', disabled: s.busy })}
      ${btn('Zurück zur Auswahl', { action: 'tk-back', variant: 'ghost', block: true, disabled: s.busy })}
      <p class="small muted">Sie können Tickets bis zum Beginn wieder stornieren.</p></div>`;
  }
  const types = tk.types;
  if (!types.length) return `${mine}${alertBox('Noch keine Tickets', 'Die Veranstaltung hat noch keine Tickets freigegeben.', 'info', 'ticket')}`;
  const anyOpen = types.some((t) => t.onSale && t.left > 0);
  const rows = types.map((t) => {
    const max = Math.max(0, Math.min(t.left, t.perOrderMax));
    const q = Math.min(s.qty[t.id] || 0, max);
    const state = !t.onSale ? esc(t.note || 'nicht im Verkauf') : t.left === 0 ? 'ausverkauft' : t.left <= 10 ? `noch ${t.left} frei` : 'verfügbar';
    return `<li class="ticket-type ${!t.onSale || !t.left ? 'is-off' : ''}">
      <div class="ticket-type__text"><strong>${esc(t.name)}</strong>${t.description ? `<span class="small muted">${esc(t.description)}</span>` : ''}<span class="small ${t.left && t.onSale ? 'muted' : 'ticket-type__off'}">kostenlos · ${state}</span></div>
      ${t.onSale && t.left ? `<div class="qty" role="group" aria-label="Anzahl ${esc(t.name)}">
        <button type="button" class="qty__btn" data-action="tk-qty" data-type="${esc(t.id)}" data-d="-1" ${q <= 0 ? 'disabled' : ''} aria-label="Ein Ticket weniger">−</button>
        <output class="qty__n" aria-live="polite">${q}</output>
        <button type="button" class="qty__btn" data-action="tk-qty" data-type="${esc(t.id)}" data-d="1" ${q >= max ? 'disabled' : ''} aria-label="Ein Ticket mehr">+</button></div>` : ''}</li>`;
  }).join('');
  const sum = Object.values(s.qty).reduce((a, b) => a + b, 0);
  let action;
  if (!S().user) action = `<p class="small muted">Zum Bestellen brauchen Sie ein Konto. Das Ansehen geht ohne.</p>${btn('Anmelden und Tickets holen', { href: loginHref(path), block: true, size: 'lg' })}`;
  else if (!anyOpen) action = alertBox(types.every((t) => t.onSale && !t.left) ? 'Ausverkauft' : 'Gerade keine Tickets', types.every((t) => t.onSale && !t.left) ? 'Alle Tickets sind vergeben. Eine Warteliste gibt es noch nicht.' : 'Im Moment werden keine Tickets ausgegeben.', 'warning', 'hourglass');
  else action = `${btn(sum ? `Weiter: ${sum} ${sum === 1 ? 'Ticket' : 'Tickets'} prüfen` : 'Bitte Anzahl wählen', { action: 'tk-reserve', block: true, size: 'lg', iconRight: 'arrow-right', disabled: !sum || s.busy })}`;
  return `${mine}<div class="stack-sm ${mine ? 'mt-4' : ''}"><h2 class="ticket-box__title">${icon('ticket')}Tickets</h2>
    <ul class="ticket-types">${rows}</ul>
    ${s.error ? alertBox('', esc(s.error), 'danger') : ''}
    ${action}</div>`;
}

/** Aktionen für die Veranstaltungsseite (in events.detail eingebunden) */
export const ticketActions = {
  'tk-qty': (el, ev, ctx) => {
    const s = st(ctx.params.id); const t = el.dataset.type; const d = Number(el.dataset.d);
    s.qty[t] = Math.max(0, (s.qty[t] || 0) + d); s.error = null;
    ctx.rerender({ focus: false });
    requestAnimationFrame(() => document.querySelector(`[data-action="tk-qty"][data-type="${CSS.escape(t)}"][data-d="${d}"]:not([disabled])`)?.focus());
  },
  'tk-reserve': async (el, ev, ctx) => {
    const id = ctx.params.id; const s = st(id);
    const items = Object.entries(s.qty).filter(([, n]) => n > 0).map(([typeId, quantity]) => ({ typeId, quantity }));
    if (!items.length || s.busy) return;
    s.busy = true; s.error = null; ctx.rerender({ focus: false });
    try {
      const r = await api(`/api/events/${enc(id)}/ticket-orders`, { method: 'POST', body: { items, idempotencyKey: s.key } });
      s.reserved = r.order;
    } catch (err) {
      s.error = err.message; s.key = newKey(); // neue Kennung für einen neuen Versuch
    }
    s.busy = false; ctx.rerender({ focus: false });
    requestAnimationFrame(() => document.querySelector('[data-focus-here]')?.focus());
  },
  'tk-back': async (el, ev, ctx) => {
    const id = ctx.params.id; const s = st(id);
    if (s.reserved) await api(`/api/ticket-orders/${enc(s.reserved.id)}/release`, { method: 'POST' }).catch(() => {});
    s.reserved = null; s.key = newKey(); ctx.rerender({ focus: false });
  },
  'tk-confirm': async (el, ev, ctx) => {
    const id = ctx.params.id; const s = st(id);
    if (!s.reserved || s.busy) return;
    s.busy = true; ctx.rerender({ focus: false });
    try {
      const r = await api(`/api/ticket-orders/${enc(s.reserved.id)}/confirm`, { method: 'POST' });
      s.done = r.order; s.reserved = null; s.qty = {}; s.key = newKey();
      mineCache.data = null; toast('Bestellt. Ihre Tickets finden Sie unter „Meine Tickets“.');
    } catch (err) {
      toast(err.message, 'circle-alert');
      if (err.code === 'expired' || err.code === 'not_reserved' || err.code === 'not_open') { s.reserved = null; s.error = err.message; s.key = newKey(); }
    }
    s.busy = false; ctx.rerender({ focus: false });
    requestAnimationFrame(() => document.querySelector('[data-focus-here]')?.focus());
  },
  'tk-again': (el, ev, ctx) => { st(ctx.params.id).done = null; ctx.rerender({ focus: false }); },
};

// ================================================================ Meine Tickets
const mineCache = { data: null, error: null, loading: false, at: 0 };
const one = {}; // ticketId → { ticket } | { error, status }
const ticketRefresh = { timer: null, again: null };
// Zurück im Tab: sofort nachfragen (Ticket könnte inzwischen weitergegeben oder storniert sein)
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) ticketRefresh.again?.(); });

function ticketCard(t) {
  return `<a class="card ticket-card ticket-card--${t.status}" href="#/tickets/${enc(t.id)}">
    <div class="ticket-card__media">${photo(t.event?.cover || 'kaffee', PHOTOS[t.event?.cover] || '')}</div>
    <div class="ticket-card__body">
      <div class="row row--between" style="gap:8px;align-items:flex-start"><h3 class="ticket-card__title">${esc(t.event?.title || 'Veranstaltung')}</h3>${ticketBadge(t)}</div>
      <p class="small">${icon('calendar', 'icon--sm')} ${whenLabel(t.event)}</p>
      <p class="small muted">${icon('map-pin', 'icon--sm')} ${esc(t.event?.place?.name || '')}${t.event?.place?.district ? ` · ${esc(t.event.place.district)}` : ''}</p>
      <p class="small muted">${icon('ticket', 'icon--sm')} ${esc(t.type || '')} · Nr. ${esc(t.number)} · Bestellung ${esc(t.orderId)}</p>
    </div>
    <span class="ticket-card__go" aria-hidden="true">${icon(t.status === 'valid' ? 'qr-code' : 'chevron-right')}</span></a>`;
}

export const mine = {
  area: 'person',
  title: 'Meine Tickets',
  render() {
    const sw = viewSwitch('Ihre Termine', [['Gruppenangebote', '#/termine', false], ['Veranstaltungen', '#/veranstaltungen/meine', false], ['Tickets', '#/tickets', true]]);
    if (!S().user) return `<div class="page page--narrow">${empty({ ic: 'ticket', h1: true, title: 'Meine Tickets', text: 'Melden Sie sich an, um Ihre Tickets zu sehen.', action: btn('Anmelden', { href: loginHref('/tickets') }) })}</div>`;
    const d = mineCache.data;
    let body;
    if (mineCache.error) body = errorBox(mineCache.error, 'tk-mine-reload');
    else if (!d) body = loadingBox('Tickets werden geladen …');
    else if (!d.upcoming.length && !d.past.length) body = empty({ ic: 'ticket', title: 'Noch keine Tickets', text: 'Wenn Sie für eine Veranstaltung ein Ticket holen, finden Sie es hier – mit QR-Code für den Eingang.', action: btn('Veranstaltungen entdecken', { href: '#/veranstaltungen', variant: 'secondary' }) });
    else {
      body = `<section><h2 class="section-title">Kommende Veranstaltungen</h2>${d.upcoming.length ? `<div class="ticket-list mt-4">${d.upcoming.map(ticketCard).join('')}</div>` : '<p class="muted mt-2">Keine kommenden Tickets.</p>'}</section>
        ${d.past.length ? `<section class="mt-8"><h2 class="section-title">Vergangene Veranstaltungen</h2><div class="ticket-list mt-4">${d.past.map(ticketCard).join('')}</div></section>` : ''}`;
    }
    return `<div class="page page--narrow">${sw}<div class="page-head"><h1>Meine Tickets</h1><p class="muted mt-2">Ihre kostenlosen Tickets. Am Eingang zeigen Sie den QR-Code – auf dem Handy oder ausgedruckt.</p></div>${body}</div>`;
  },
  mount(root, p, q, ctx) {
    // Beim erneuten Öffnen frisch laden (z. B. nach dem Einlass), aber nicht bei jedem Neuzeichnen
    if (!S().user || mineCache.loading || mineCache.error || (mineCache.data && Date.now() - mineCache.at < 5000)) return;
    mineCache.loading = true;
    api('/api/me/tickets').then((r) => { mineCache.data = r; mineCache.at = Date.now(); }).catch((e) => { mineCache.error = e.message; }).then(() => { mineCache.loading = false; ctx.rerender({ focus: false }); });
  },
  actions: { 'tk-mine-reload': (el, e, ctx) => { mineCache.data = null; mineCache.error = null; ctx.rerender({ focus: false }); } },
};

export const ticket = {
  area: 'person',
  title: 'Ticket',
  render(params) {
    const back = `<a class="backlink no-print" href="#/tickets">${icon('chevron-left')}Meine Tickets</a>`;
    if (!S().user) return `<div class="page page--narrow">${empty({ ic: 'ticket', h1: true, title: 'Ticket', text: 'Melden Sie sich an, um Ihr Ticket zu sehen.', action: btn('Anmelden', { href: loginHref(`/tickets/${params.id}`) }) })}</div>`;
    const d = one[params.id];
    if (!d) return `<div class="page page--narrow">${back}<h1 class="sr-only">Ticket</h1>${loadingBox('Ticket wird geladen …')}</div>`;
    if (d.error) return `<div class="page page--narrow">${back}${empty({ ic: 'ticket', h1: true, title: d.status === 404 ? 'Ticket nicht gefunden' : 'Konnte nicht geladen werden', text: d.status === 404 ? 'Dieses Ticket gibt es nicht oder es gehört nicht (mehr) zu Ihrem Konto. Wenn Sie es weitergegeben haben, gehört es jetzt der anderen Person – Ihr bisheriger QR-Code gilt nicht mehr.' : esc(d.error) })}</div>`;
    const t = d.ticket; const ev = t.event || {};
    const valid = t.status === 'valid';
    const stateBox = t.status === 'checked_in' ? alertBox('Eingecheckt', `Am ${fmtTs(t.checkedInAt)} Uhr eingelassen. Viel Freude!`, 'info', 'door-open')
      : t.status === 'cancelled' ? alertBox('Storniert', t.cancelledByOrganizer ? `Die Veranstaltung hat dieses Ticket storniert. Begründung: „${esc(t.cancelReason || '')}“` : `Sie haben dieses Ticket am ${fmtTs(t.cancelledAt)} Uhr storniert.`, 'warning', 'x')
        : t.status === 'void' ? alertBox('Ungültig', esc(t.cancelReason || 'Dieses Ticket ist nicht mehr gültig.'), 'warning', 'ban') : '';
    return `<div class="page page--narrow ticket-page">${back}
      <article class="eticket ${valid ? '' : 'eticket--off'}" aria-labelledby="et-title">
        <header class="eticket__head">
          <p class="eticket__brand">CIRUNO · Ticket</p>
          <h1 id="et-title" class="eticket__title">${esc(ev.title || '')}</h1>
          <p class="eticket__when">${ev.date ? esc(longDate(ev.date)) : ''}${ev.start ? `, ${esc(ev.start)}${ev.end ? `–${esc(ev.end)}` : ''} Uhr` : ''}</p>
        </header>
        <div class="eticket__qr">${valid ? `<img src="/api/tickets/${enc(t.id)}/qr.svg" width="260" height="260" alt="QR-Code für den Einlass">` : `<div class="eticket__qr-off">${icon(STATUS_ICON[t.status] || 'ban')}<span>${esc(t.statusLabel)}</span></div>`}</div>
        ${valid ? `<p class="eticket__code" aria-label="Ticketcode zum Vorlesen">${esc(t.codeGroups)}</p><p class="eticket__hint small muted">Falls der QR-Code nicht lesbar ist, kann der Einlass diesen Code eintippen.</p>` : ''}
        <div class="eticket__cut" aria-hidden="true"></div>
        <dl class="eticket__facts">
          <div><dt>Status</dt><dd>${ticketBadge(t)}</dd></div>
          <div><dt>Ticket</dt><dd>${esc(t.type || '')}</dd></div>
          <div><dt>Ort</dt><dd>${esc(ev.place?.name || '')}${ev.place?.address ? `<br><span class="small">${esc(ev.place.address)}</span>` : ''}</dd></div>
          <div><dt>Ticketnummer</dt><dd>${esc(t.number)}</dd></div>
          <div><dt>Bestellung</dt><dd>${esc(t.orderId)}</dd></div>
          <div><dt>Preis</dt><dd>kostenlos</dd></div>
        </dl>
      </article>
      ${stateBox ? `<div class="mt-4">${stateBox}</div>` : ''}
      <div class="btn-row mt-6 no-print">
        ${valid ? btn('Drucken oder als PDF speichern', { action: 'tk-print', variant: 'secondary', icon: 'printer' }) : ''}
        ${ev.id ? btn('Zur Veranstaltung', { href: `#/veranstaltung/${enc(ev.id)}`, variant: 'ghost' }) : ''}
        ${t.canTransfer ? btn('Ticket weitergeben', { action: 'tk-xfer', variant: 'ghost', icon: 'share-2' }) : ''}
        ${t.canCancel ? btn('Ticket stornieren', { action: 'tk-cancel', variant: 'ghost', icon: 'x' }) : ''}
      </div>
      ${valid && t.transfer?.open ? `<div class="mt-4 no-print">${alertBox('Weitergabe-Link ist offen', `Wer den Link zuerst annimmt, bekommt das Ticket – bis ${esc(fmtTs(t.transfer.expiresAt))} Uhr. Danach ist Ihr QR-Code ungültig. Solange niemand annimmt, gilt Ihr Ticket weiter.`, 'info', 'share-2')}<div class="btn-row mt-2">${btn('Weitergabe zurückziehen', { action: 'tk-xfer-cancel', variant: 'secondary', icon: 'x' })}</div></div>` : ''}
      <p class="small muted mt-4 no-print icon-line">${icon('lock', 'icon--sm')} Der QR-Code enthält keine Angaben zu Ihrer Person. Er ist nur gültig, wenn der Einlass ihn bei CIRUNO prüft. Zeigen Sie ihn nicht herum – wer ihn zuerst vorzeigt, kommt hinein.${t.transferAllowed ? ' Wenn jemand anderes gehen soll: „Ticket weitergeben“ – dann bekommt die Person einen eigenen, neuen Code.' : ''}</p>
    </div>`;
  },
  mount(root, params, q, ctx) {
    // Phase 13: Solange ein gültiges Ticket offen und sichtbar ist, alle 15 s nachfragen. Sonst zeigte die Seite nach einer
    // Weitergabe (oder Storno durch die Veranstaltung) weiter den alten QR-Code, der am Eingang abgewiesen wird.
    clearTimeout(ticketRefresh.timer);
    const here = `#/tickets/${params.id}`;
    const again = () => { if (location.hash === here && !document.hidden) ctx.rerender({ focus: false }); };
    ticketRefresh.again = again;
    const d = one[params.id];
    if (d?.ticket?.status === 'valid') ticketRefresh.timer = setTimeout(again, 15000);
    if (!S().user || d?.loading || (d && Date.now() - (d.at || 0) < 5000)) return;
    if (d) d.loading = true;
    api(`/api/tickets/${enc(params.id)}`).then((r) => { one[params.id] = { ...r, at: Date.now() }; })
      .catch((e) => { one[params.id] = e.status ? { error: e.message, status: e.status, at: Date.now() } : { ...(d?.ticket ? { ticket: d.ticket } : { error: e.message, status: e.status }), at: Date.now() }; })
      .then(() => {
        if (location.hash !== here) return;
        // Zustand gewechselt (gültig → weitergegeben/storniert/eingelassen): an den Anfang, damit die Meldung sichtbar ist
        const n = one[params.id]; const changed = d?.ticket && (n?.error || n?.ticket?.status !== d.ticket.status);
        ctx.rerender(changed ? { focus: false, keepScroll: false } : { focus: false });
        if (changed) window.scrollTo(0, 0);
      });
  },
  actions: {
    'tk-print': () => window.print(),
    'tk-xfer': async (el, e, ctx) => {
      const id = ctx.params.id;
      if (!(await confirmDialog({ title: 'Ticket weitergeben?', text: 'Sie bekommen einen Link, den Sie einer Person schicken. Sobald sie ihn annimmt, gehört das Ticket ihr: Sie bekommt einen neuen QR-Code, Ihr bisheriger Code wird ungültig. Bis dahin gilt Ihr Ticket weiter, und Sie können den Link zurückziehen.', confirm: 'Link erstellen' }))) return;
      try {
        const r = await api(`/api/tickets/${enc(id)}/transfer`, { method: 'POST' });
        one[id] = { ticket: r.ticket, at: 0 };
        const url = `${location.origin}${location.pathname}${r.link}`;
        openDialog({ title: 'Link zum Weitergeben', body: `<p>Schicken Sie diesen Link der Person, die das Ticket bekommen soll, z. B. per Messenger. <strong>Er wird nur jetzt angezeigt</strong> und gilt bis ${esc(fmtTs(r.expiresAt))} Uhr.</p><div class="field mt-4"><label class="field__label" for="tx-url">Link</label><input class="input" id="tx-url" readonly value="${esc(url)}"></div>`,
          actions: [{ label: 'Kopieren', value: 'copy' }, { label: 'Fertig', value: 'close', variant: 'secondary' }],
          onOpen: (d2) => d2.querySelector('#tx-url').select(),
          onAction: (val, d2) => { if (val === 'copy') { navigator.clipboard?.writeText(url).then(() => toast('Link kopiert.')).catch(() => { d2.querySelector('#tx-url').select(); toast('Bitte markierten Link kopieren.'); }); return false; } return true; } });
      } catch (err) { toast(err.message, 'circle-alert'); delete one[id]; }
      ctx.rerender({ focus: false });
    },
    'tk-xfer-cancel': async (el, e, ctx) => {
      const id = ctx.params.id;
      try { const r = await api(`/api/tickets/${enc(id)}/transfer/cancel`, { method: 'POST' }); one[id] = { ...r, at: Date.now() }; toast('Link zurückgezogen. Er funktioniert nicht mehr.'); }
      catch (err) { toast(err.message, 'circle-alert'); delete one[id]; }
      ctx.rerender({ focus: false });
    },
    'tk-cancel': async (el, e, ctx) => {
      const id = ctx.params.id;
      if (!(await confirmDialog({ title: 'Ticket stornieren?', text: 'Das Ticket wird sofort ungültig und der Platz für andere frei. Das lässt sich nicht rückgängig machen.', confirm: 'Stornieren', danger: true }))) return;
      try { const r = await api(`/api/tickets/${enc(id)}/cancel`, { method: 'POST' }); one[id] = { ...r, at: Date.now() }; mineCache.data = null; toast('Das Ticket ist storniert.'); }
      catch (err) { toast(err.message, 'circle-alert'); delete one[id]; }
      ctx.rerender({ focus: false });
    },
  },
};

// ================================================================ Verwaltung: Reiter „Tickets“
const adm = {}; // eventId → { data, attendees, error }
export function resetTicketAdmin(id) { delete adm[id]; }
const admLoading = new Set();
/** Lädt die Ticketverwaltung einmal (nicht bei jedem Neuzeichnen). Aktionen löschen adm[id], dann wird neu geladen. */
export function ensureTicketAdmin(id, ctx) {
  if (adm[id] || admLoading.has(id)) return;
  admLoading.add(id);
  loadTicketAdmin(id).then(() => { admLoading.delete(id); ctx.rerender({ focus: false }); });
}
export async function loadTicketAdmin(id) {
  try {
    const [data, att] = await Promise.all([api(`/api/events/${enc(id)}/tickets/admin`), api(`/api/events/${enc(id)}/attendees`)]);
    adm[id] = { data, attendees: att.attendees };
  } catch (err) { adm[id] = { error: err.message }; }
}
const TYPE_VARIANT = { draft: '', on_sale: 'success', paused: 'warning', closed: '' };

export function ticketAdminHtml(id, e) {
  const a = adm[id];
  if (!a) return loadingBox('Tickets werden geladen …');
  if (a.error) return errorBox(a.error, 'tk-adm-reload');
  const { data, attendees } = a; const tt = data.totals;
  const kpi = (n, l, ic) => `<div class="tk-kpi">${icon(ic)}<strong>${n}</strong><span>${l}</span></div>`;
  const types = data.types.map((t) => `<li class="queue-item">
      <div class="queue-item__main"><p class="queue-item__title">${esc(t.name)} ${badge(esc(t.statusLabel), TYPE_VARIANT[t.status])}</p>
        <p class="queue-item__sub">${t.issued} von ${t.quota} ausgegeben${t.reserved ? ` · ${t.reserved} gerade reserviert` : ''} · ${t.left} frei · bis ${t.perOrderMax} pro Person${t.transferable ? ' · Weitergabe erlaubt' : ''}${t.salesStart || t.salesEnd ? ` · Verkauf ${t.salesStart ? `ab ${fmtTs(t.salesStart)}` : ''}${t.salesEnd ? ` bis ${fmtTs(t.salesEnd)}` : ''}` : ''}</p>
        ${t.description ? `<p class="small muted">${esc(t.description)}</p>` : ''}</div>
      ${t.status !== 'closed' ? `<div class="btn-row">
        ${t.status !== 'on_sale' ? btn(t.status === 'draft' ? 'Freigeben' : 'Fortsetzen', { action: 'tk-type-status', size: 'sm', attrs: `data-tid="${esc(t.id)}" data-to="on_sale"` }) : btn('Pausieren', { action: 'tk-type-status', size: 'sm', variant: 'secondary', attrs: `data-tid="${esc(t.id)}" data-to="paused"` })}
        ${btn('Bearbeiten', { action: 'tk-type-edit', size: 'sm', variant: 'secondary', attrs: `data-tid="${esc(t.id)}"` })}
        ${btn('Archivieren', { action: 'tk-type-status', size: 'sm', variant: 'ghost', attrs: `data-tid="${esc(t.id)}" data-to="closed"` })}</div>` : ''}</li>`).join('');
  const att = attendees.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Name</th><th>Ticket</th><th>Nr.</th><th>Status</th><th><span class="sr-only">Aktion</span></th></tr></thead>
      <tbody>${attendees.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.type)}</td><td>${esc(p.number)}</td>
        <td>${ticketBadge(p)}${p.checkedInAt ? `<span class="small muted"> ${fmtTime(p.checkedInAt)} Uhr</span>` : ''}${p.cancelReason ? `<br><span class="small muted">${esc(p.cancelReason)}</span>` : ''}</td>
        <td>${p.status === 'valid' ? btn('Stornieren', { action: 'tk-att-cancel', size: 'sm', variant: 'ghost', attrs: `data-tkid="${esc(p.ticketId)}" data-name="${esc(p.name)}"` }) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted mt-2">Noch keine Tickets ausgegeben.</p>';
  const staff = data.canManageStaff ? `<section class="mt-8"><h2 class="section-title">Einlass und Helfer</h2>
      <p class="muted mt-2">Einlasskräfte dürfen nur Tickets prüfen und einlassen. Die Veranstaltungsadministration darf zusätzlich Ticketarten und die Teilnehmerliste verwalten. Beide Rollen gelten nur für diese Veranstaltung.</p>
      <div class="btn-row mt-4">${btn('Einlasskraft einladen', { action: 'tk-staff-invite', attrs: 'data-role="checkin"', icon: 'scan-line', variant: 'secondary' })}${btn('Administration einladen', { action: 'tk-staff-invite', attrs: 'data-role="admin"', icon: 'users', variant: 'ghost' })}</div>
      ${data.staff.filter((x) => !x.removedAt).length ? `<ul class="queue mt-4">${data.staff.filter((x) => !x.removedAt).map((x) => `<li class="queue-item"><div class="queue-item__main"><p class="queue-item__title">${esc(x.name)}</p><p class="queue-item__sub">${x.role === 'admin' ? 'Veranstaltungsadministration' : 'Einlass'} · seit ${fmtTs(x.since)}</p></div><div class="btn-row">${btn('Entfernen', { action: 'tk-staff-remove', size: 'sm', variant: 'ghost', attrs: `data-uid="${esc(x.userId)}" data-name="${esc(x.name)}"` })}</div></li>`).join('')}</ul>` : ''}
      ${data.invites.filter((i) => i.active).length ? `<h3 class="mt-6" style="font-size:1rem">Offene Einladungslinks</h3><ul class="queue mt-2">${data.invites.filter((i) => i.active).map((i) => `<li class="queue-item"><div class="queue-item__main"><p class="queue-item__title">${i.role === 'admin' ? 'Administration' : 'Einlass'}${i.label ? ` · ${esc(i.label)}` : ''}</p><p class="queue-item__sub">gültig bis ${fmtTs(i.expiresAt)} · einmal nutzbar</p></div><div class="btn-row">${btn('Widerrufen', { action: 'tk-staff-revoke', size: 'sm', variant: 'secondary', attrs: `data-iid="${esc(i.id)}"` })}</div></li>`).join('')}</ul>` : ''}</section>` : '';
  const live = ['published', 'completed'].includes(e.status);
  return `<div class="row row--between" style="gap:12px;flex-wrap:wrap;align-items:center"><p class="muted" style="margin:0">Kostenlose Tickets mit QR-Code. Kostenpflichtige Tickets sind noch nicht freigeschaltet.</p>
      ${live ? btn('Einlass öffnen', { href: `#/einlass/${enc(id)}`, icon: 'scan-line' }) : ''}</div>
    <div class="tk-kpis mt-4">${kpi(tt.quota, 'Kontingent', 'ticket')}${kpi(tt.issued, 'ausgegeben', 'check-circle-2')}${kpi(tt.available, 'verfügbar', 'hourglass')}${kpi(tt.checkedIn, 'eingecheckt', 'door-open')}${kpi(tt.notYet, 'noch nicht da', 'users')}${kpi(tt.cancelled + tt.voided, 'storniert', 'x')}</div>
    <section class="mt-8"><div class="row row--between" style="gap:12px;flex-wrap:wrap;align-items:center"><h2 class="section-title" style="margin:0">Ticketarten</h2>${data.canCreateTypes ? btn('Ticketart anlegen', { action: 'tk-type-new', icon: 'plus', size: 'sm' }) : ''}</div>
      ${data.blocker ? `<div class="mt-4">${alertBox('Ticketarten nicht möglich', esc(data.blocker), 'info')}</div>` : ''}
      ${data.types.length ? `<ul class="queue mt-4">${types}</ul>` : `<p class="muted mt-2">Noch keine Ticketart. Legen Sie z. B. „Eintritt“ mit der Anzahl der Plätze an.${e.seats ? ` Die Veranstaltung hat ${e.seats} Plätze.` : ''}</p>`}</section>
    <section class="mt-8"><h2 class="section-title">Teilnehmende mit Ticket</h2><p class="muted mt-2">Nur für Sie und die Veranstaltungsadministration sichtbar. Ohne Kontaktdaten.</p>${att}</section>
    ${staff}`;
}

function typeDialog(id, t, ctx) {
  const v = t || { name: '', description: '', quota: '', perOrderMax: 4, salesStart: '', salesEnd: '' };
  const local = (iso) => { if (!iso) return ''; const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  openDialog({
    title: t ? 'Ticketart bearbeiten' : 'Ticketart anlegen',
    body: `<form id="ttform" class="stack-sm" novalidate>
      ${field({ id: 'tt-name', label: 'Name', value: v.name, hint: 'z. B. „Eintritt“, „Ermäßigt“, „Gruppenkarte“', attrs: 'maxlength="80"' })}
      ${field({ id: 'tt-description', label: 'Beschreibung', optional: true, value: v.description, attrs: 'maxlength="300"' })}
      <div class="inline-fields">${field({ id: 'tt-quota', label: 'Anzahl Tickets', type: 'number', value: v.quota, attrs: 'min="1" inputmode="numeric"' })}${field({ id: 'tt-perOrderMax', label: 'Höchstens pro Person', type: 'number', value: v.perOrderMax, attrs: 'min="1" max="10" inputmode="numeric"' })}</div>
      <div class="inline-fields">${field({ id: 'tt-salesStart', label: 'Ausgabe ab', type: 'datetime-local', optional: true, value: local(v.salesStart) })}${field({ id: 'tt-salesEnd', label: 'Ausgabe bis', type: 'datetime-local', optional: true, value: local(v.salesEnd), hint: 'Leer = bis Beginn' })}</div>
      <p class="small muted">Preis: kostenlos. Kostenpflichtige Tickets sind noch nicht freigeschaltet.</p>
      <label class="choice"><input type="checkbox" id="tt-transferable"${v.transferable ? ' checked' : ''}><span class="choice__text"><span class="choice__label">Weitergabe erlauben</span><span class="choice__desc">Ticketinhaber dürfen ihr Ticket über einen einmaligen Link an eine andere Person geben. Die Person bekommt einen neuen Code, der alte wird ungültig.</span></span></label>
      ${!t ? `<label class="choice"><input type="checkbox" id="tt-onsale" checked><span class="choice__text"><span class="choice__label">Sofort ausgeben</span><span class="choice__desc">Sonst bleibt die Ticketart ein Entwurf, bis Sie sie freigeben.</span></span></label>` : ''}
    </form>`,
    actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: t ? 'Speichern' : 'Anlegen', value: 'save' }],
    onAction: (val, dlg) => {
      if (val !== 'save') return true;
      const g = (k) => dlg.querySelector(`#tt-${k}`)?.value ?? '';
      const body = { name: g('name').trim(), description: g('description').trim(), quota: g('quota') === '' ? '' : Number(g('quota')), perOrderMax: g('perOrderMax') === '' ? '' : Number(g('perOrderMax')),
        salesStart: g('salesStart') ? new Date(g('salesStart')).toISOString() : null, salesEnd: g('salesEnd') ? new Date(g('salesEnd')).toISOString() : null, transferable: !!dlg.querySelector('#tt-transferable')?.checked };
      if (!t) body.status = dlg.querySelector('#tt-onsale')?.checked ? 'on_sale' : 'draft';
      dlg.querySelectorAll('.field__error').forEach((x) => x.remove()); dlg.querySelectorAll('.field--error').forEach((x) => x.classList.remove('field--error'));
      api(t ? `/api/events/${enc(id)}/ticket-types/${enc(t.id)}` : `/api/events/${enc(id)}/ticket-types`, { method: t ? 'PUT' : 'POST', body }).then(() => {
        dlg.close(); toast(t ? 'Ticketart gespeichert.' : 'Ticketart angelegt.'); delete adm[id]; ctx.rerender({ focus: false });
      }).catch((err) => {
        const entries = Object.entries(err.fields || {});
        if (!entries.length) toast(err.message, 'circle-alert');
        for (const [k, m] of entries) { const box = dlg.querySelector(`[data-field="tt-${k}"]`) || dlg.querySelector('[data-field="tt-name"]'); box.classList.add('field--error'); box.insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>${esc(m)}</span></p>`); }
        dlg.querySelector('.field--error input')?.focus();
      });
      return false;
    },
  });
}

/** Aktionen für den Reiter „Tickets“ (in events.manage eingebunden) */
export const ticketAdminActions = {
  'tk-adm-reload': (el, e, ctx) => { delete adm[ctx.params.id]; ctx.rerender({ focus: false }); },
  'tk-type-new': (el, e, ctx) => typeDialog(ctx.params.id, null, ctx),
  'tk-type-edit': (el, e, ctx) => typeDialog(ctx.params.id, adm[ctx.params.id].data.types.find((t) => t.id === el.dataset.tid), ctx),
  'tk-type-status': async (el, e, ctx) => {
    const id = ctx.params.id; const to = el.dataset.to;
    if (to === 'closed' && !(await confirmDialog({ title: 'Ticketart archivieren?', text: 'Es werden keine weiteren Tickets dieser Art ausgegeben. Bereits ausgegebene Tickets bleiben gültig. Archivieren lässt sich nicht rückgängig machen.', confirm: 'Archivieren' }))) return;
    try { await api(`/api/events/${enc(id)}/ticket-types/${enc(el.dataset.tid)}/status`, { method: 'POST', body: { status: to } }); toast({ on_sale: 'Tickets werden ausgegeben.', paused: 'Pausiert. Es werden keine neuen Tickets ausgegeben.', closed: 'Archiviert.' }[to]); }
    catch (err) { toast(err.message, 'circle-alert'); }
    delete adm[id]; ctx.rerender({ focus: false });
  },
  'tk-att-cancel': (el, e, ctx) => {
    const id = ctx.params.id;
    openDialog({
      title: 'Ticket stornieren',
      body: `<p>Das Ticket von <strong>${esc(el.dataset.name)}</strong> wird sofort ungültig. Die Person bekommt eine Nachricht mit Ihrer Begründung.</p><div class="mt-4">${field({ id: 'tk-reason', label: 'Begründung', textarea: true, rows: 3, hint: 'Mindestens 5 Zeichen. Die Person sieht sie.', attrs: 'maxlength="300"' })}</div>`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Stornieren', value: 'go', variant: 'danger' }],
      onAction: (v, dlg) => {
        if (v !== 'go') return true;
        api(`/api/events/${enc(id)}/tickets/${enc(el.dataset.tkid)}/cancel`, { method: 'POST', body: { reason: dlg.querySelector('#tk-reason').value } }).then(() => {
          dlg.close(); toast('Ticket storniert. Die Person wurde benachrichtigt.'); delete adm[id]; ctx.rerender({ focus: false });
        }).catch((err) => { const f = dlg.querySelector('[data-field="tk-reason"]'); f.classList.add('field--error'); f.querySelector('.field__error')?.remove(); f.insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>${esc(err.message)}</span></p>`); });
        return false;
      },
    });
  },
  'tk-staff-invite': (el, e, ctx) => {
    const id = ctx.params.id; const role = el.dataset.role;
    openDialog({
      title: role === 'admin' ? 'Administration einladen' : 'Einlasskraft einladen',
      body: `<p class="muted">${role === 'admin' ? 'Die Person darf Ticketarten und die Teilnehmerliste verwalten und Tickets einlassen – nur bei dieser Veranstaltung.' : 'Die Person darf am Eingang Tickets prüfen und einlassen – nur bei dieser Veranstaltung. Eine Teilnehmerliste sieht sie nicht.'} Der Link ist einmal nutzbar.</p>
        <form id="siform" class="stack-sm mt-4">${field({ id: 'si-label', label: 'Notiz für Sie', optional: true, hint: 'z. B. „Kasse 1“ oder ein Vorname', attrs: 'maxlength="60"' })}
        <div class="field"><label class="field__label" for="si-days">Gültig für</label><select class="select" id="si-days"><option value="1">1 Tag</option><option value="3" selected>3 Tage</option><option value="7">7 Tage</option><option value="14">14 Tage</option></select></div></form>`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Link erstellen', value: 'go' }],
      onAction: (v, dlg) => {
        if (v !== 'go') return true;
        api(`/api/events/${enc(id)}/staff-invites`, { method: 'POST', body: { role, label: dlg.querySelector('#si-label').value, days: Number(dlg.querySelector('#si-days').value) } }).then((r) => {
          dlg.close(); delete adm[id]; ctx.rerender({ focus: false });
          const url = `${location.origin}${location.pathname}${r.link}`;
          openDialog({ title: 'Einladungslink', body: `<p>Schicken Sie diesen Link der Person, z. B. per Messenger. <strong>Er wird nur jetzt angezeigt.</strong></p><div class="field mt-4"><label class="field__label" for="si-url">Link</label><input class="input" id="si-url" readonly value="${esc(url)}"></div>`,
            actions: [{ label: 'Kopieren', value: 'copy' }, { label: 'Fertig', value: 'close', variant: 'secondary' }],
            onOpen: (d2) => d2.querySelector('#si-url').select(),
            onAction: (val, d2) => { if (val === 'copy') { navigator.clipboard?.writeText(url).then(() => toast('Link kopiert.')).catch(() => { d2.querySelector('#si-url').select(); toast('Bitte markierten Link kopieren.'); }); return false; } return true; } });
        }).catch((err) => toast(err.message, 'circle-alert'));
        return false;
      },
    });
  },
  'tk-staff-revoke': async (el, e, ctx) => {
    const id = ctx.params.id;
    try { await api(`/api/events/${enc(id)}/staff-invites/${enc(el.dataset.iid)}/revoke`, { method: 'POST' }); toast('Link widerrufen.'); } catch (err) { toast(err.message, 'circle-alert'); }
    delete adm[id]; ctx.rerender({ focus: false });
  },
  'tk-staff-remove': async (el, e, ctx) => {
    const id = ctx.params.id;
    if (!(await confirmDialog({ title: `${el.dataset.name} entfernen?`, text: 'Die Person kann sofort keine Tickets mehr prüfen. Sie bekommt eine Nachricht.', confirm: 'Entfernen', danger: true }))) return;
    try { await api(`/api/events/${enc(id)}/staff/${enc(el.dataset.uid)}/remove`, { method: 'POST' }); toast('Entfernt.'); } catch (err) { toast(err.message, 'circle-alert'); }
    delete adm[id]; ctx.rerender({ focus: false });
  },
};

// ================================================================ Einlass
// Die Kamera läuft in einem Bereich, der beim Prüfen NICHT neu gezeichnet wird: Ergebnisse werden direkt in #ci-result geschrieben.
const ci = {}; // eventId → { info, error, last }
let cam = null; // { stream, raf, video, eventId, detector }
function stopCam() {
  if (!cam) return;
  cancelAnimationFrame(cam.raf); clearTimeout(cam.timer);
  cam.stream?.getTracks().forEach((t) => t.stop());
  cam = null;
}
let jsqrLoading = null;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  jsqrLoading ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = '/src/vendor/jsQR.js'; s.onload = () => res(window.jsQR); s.onerror = () => rej(new Error('QR-Erkennung konnte nicht geladen werden.')); document.head.appendChild(s); });
  return jsqrLoading;
}
async function decodeImage(source, w, h) {
  if ('BarcodeDetector' in window) {
    try { const det = new window.BarcodeDetector({ formats: ['qr_code'] }); const r = await det.detect(source); if (r[0]?.rawValue) return r[0].rawValue; } catch { /* Fallback */ }
  }
  const jsQR = await loadJsQR();
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 0, 0, w, h);
  return jsQR(g.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data || null;
}

const RESULT_STYLE = { valid: ['ok', 'check-circle-2'], admitted: ['ok', 'door-open'], already_used: ['warn', 'triangle-alert'], cancelled: ['bad', 'x'], void: ['bad', 'ban'], invalid: ['bad', 'circle-alert'], wrong_event: ['bad', 'circle-alert'] };
const RESULT_TEXT = {
  valid: 'Gültiges Ticket. Bitte Einlass bestätigen.', admitted: 'Eingelassen. Viel Spaß!',
  already_used: 'Dieses Ticket wurde schon verwendet. Kein Einlass.', cancelled: 'Dieses Ticket ist storniert. Kein Einlass.',
  void: 'Dieses Ticket ist ungültig. Kein Einlass.', invalid: 'Unbekannter Code. Kein Einlass.', wrong_event: 'Ticket einer anderen Veranstaltung. Kein Einlass.',
};
const TIMEOUT = 8000; // ms je Anfrage; danach gilt das Ergebnis als unbekannt
const RETRY = [2, 4, 8, 15, 30]; // Sekunden zwischen automatischen Versuchen
const newScanId = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join(''));
const netFail = (err) => err?.status === 0 || err?.status >= 500 || err?.status === 429;

/** Ergebnisfeld. Ein Netzproblem wird als eigener Zustand gezeigt – nie als Einlass. */
function resultHtml(r, code) {
  if (!r) return `<div class="ci-result ci-result--idle"><p class="muted">${icon('scan-line')} Noch kein Ticket geprüft.</p></div>`;
  if (r.result === 'net') {
    const admit = r.mode === 'admit';
    return `<div class="ci-result ci-result--net">
      <div class="ci-result__head">${icon('wifi-off')}<div><strong class="ci-result__label">${admit ? 'Einlass NICHT bestätigt' : 'Nicht geprüft'}</strong>
      <span>${admit ? 'Die Verbindung zum Server ist unterbrochen. Ob der Einlass gespeichert wurde, ist unklar. Bitte die Person noch nicht einlassen.' : 'Der Server ist nicht erreichbar. Das Ticket wurde nicht geprüft.'}</span></div></div>
      <p class="small mt-2" data-ci-retry-note>${r.waiting ? 'Wird gerade erneut versucht …' : r.nextIn ? `Nächster automatischer Versuch in ${r.nextIn} Sekunden.` : ''}</p>
      <div class="stack-sm mt-4">${btn('Jetzt erneut versuchen', { action: 'ci-retry', block: true, size: 'lg', icon: 'refresh-cw' })}
      ${btn('Abbrechen', { action: 'ci-next', block: true, variant: 'ghost' })}</div></div>`;
  }
  const [kind, ic] = RESULT_STYLE[r.result] || ['bad', 'circle-alert'];
  const t = r.ticket;
  return `<div class="ci-result ci-result--${kind}">
    <div class="ci-result__head">${icon(ic)}<div><strong class="ci-result__label">${esc(r.resultLabel)}</strong><span>${RESULT_TEXT[r.result] || ''}</span></div></div>
    ${r.recalled ? `<p class="small mt-2 icon-line">${icon('history', 'icon--sm')} Letzter gespeicherter Scan${r.at ? ` von ${fmtTime(r.at)} Uhr` : ''}.</p>` : ''}
    ${r.replayed && !r.recalled ? `<p class="small mt-2 icon-line">${icon('check', 'icon--sm')} Nach der Verbindungsstörung beim Server bestätigt.</p>` : ''}
    ${t ? `<dl class="ci-result__facts"><div><dt>Ticket</dt><dd>${esc(t.type || '')}</dd></div><div><dt>Name</dt><dd>${esc(t.holder || '')}</dd></div><div><dt>Nr.</dt><dd>${esc(t.number)}</dd></div>${t.checkedInAt ? `<div><dt>Eingelassen</dt><dd>${fmtTime(t.checkedInAt)} Uhr${t.checkedInBy ? ` · ${esc(t.checkedInBy)}` : ''}</dd></div>` : ''}</dl>` : ''}
    ${r.result === 'valid' && !r.recalled ? `<div class="mt-4">${btn('Einlass bestätigen', { action: 'ci-admit', block: true, size: 'lg', icon: 'door-open', attrs: `data-code="${esc(code)}"` })}</div>` : ''}
    <div class="mt-2">${btn('Nächstes Ticket', { action: 'ci-next', block: true, variant: r.result === 'valid' ? 'ghost' : 'secondary' })}</div></div>`;
}
function counters(sum) { return sum ? `<span><strong data-ci-in>${sum.checkedIn}</strong> eingelassen</span><span><strong>${sum.issued - sum.checkedIn}</strong> noch erwartet</span><span><strong>${sum.issued}</strong> Tickets</span>` : ''; }
function netHtml(st) {
  if (st.net === 'down') return `<div class="ci-net ci-net--down" role="status">${icon('wifi-off', 'icon--sm')}<span><strong>Keine Verbindung zum Server.</strong> Es wird niemand ohne Bestätigung eingelassen. Wird automatisch erneut versucht.</span></div>`;
  if (st.net === 'back') return `<div class="ci-net ci-net--ok" role="status">${icon('wifi', 'icon--sm')}<span>Verbindung wiederhergestellt.</span></div>`;
  return '';
}
function paintNet(id) { const el = document.getElementById('ci-net'); if (el && ci[id]) el.innerHTML = netHtml(ci[id]); }
function setNet(id, state) {
  const st2 = ci[id]; if (!st2 || st2.net === state || (state === 'back' && !st2.net)) return;
  st2.net = state; paintNet(id);
  clearTimeout(st2.netTimer);
  if (state === 'back') st2.netTimer = setTimeout(() => { if (ci[id]?.net === 'back') { ci[id].net = null; paintNet(id); } }, 4000);
}
function showResult(id, r, code) {
  const box = document.getElementById('ci-result'); const st2 = ci[id];
  st2.last = r; st2.code = code;
  if (r?.summary) { st2.info.issued = r.summary.issued; st2.info.checkedIn = r.summary.checkedIn; }
  if (box) box.innerHTML = resultHtml(r, code);
  const c = document.getElementById('ci-counters'); if (c) c.innerHTML = counters(st2.info);
  if (r && r.result !== 'net' && !r.recalled && navigator.vibrate) navigator.vibrate(r.ok ? 60 : [80, 60, 80]);
  box?.querySelector('[data-action="ci-admit"], [data-action="ci-retry"]')?.focus();
}
const onCheckinPage = (id) => location.hash.startsWith(`#/einlass/${encodeURIComponent(id)}`) || location.hash.startsWith(`#/einlass/${id}`);

let checking = false;
/** Prüfen ("verify") oder einlassen ("admit"). Ein Einlass gilt nur, wenn der Server ihn bestätigt hat. */
async function check(id, raw, mode = 'verify', scanId = null) {
  if (checking) return; checking = true;
  const st2 = ci[id];
  clearTimeout(st2.retryTimer);
  if (mode === 'admit') st2.pending = { mode, code: raw, scanId: scanId || st2.pending?.scanId || newScanId(), tries: st2.pending?.tries || 0 };
  else st2.pending = { mode, code: raw, tries: st2.pending?.mode === 'verify' && st2.pending.code === raw ? st2.pending.tries : 0 };
  const p = st2.pending;
  if (st2.last?.result === 'net') showResult(id, { ...st2.last, waiting: true, nextIn: 0 }, raw);
  try {
    let r = null;
    if (p.mode === 'admit' && p.tries > 0) {
      // Erst nachfragen: Wurde der frühere Versuch schon verarbeitet? Dann dessen Ergebnis zeigen, nicht erneut senden.
      const q = await api(`/api/events/${enc(id)}/checkin/scans/${enc(p.scanId)}`, { timeout: TIMEOUT });
      if (q.found) r = q;
    }
    r ||= await api(`/api/events/${enc(id)}/checkin/${mode}`, { method: 'POST', body: mode === 'admit' ? { code: raw, scanId: p.scanId } : { code: raw }, timeout: TIMEOUT });
    st2.pending = null;
    setNet(id, 'back');
    showResult(id, r, raw);
  } catch (err) {
    if (netFail(err)) {
      p.tries += 1; setNet(id, 'down');
      const wait = RETRY[Math.min(p.tries - 1, RETRY.length - 1)];
      showResult(id, { result: 'net', mode: p.mode, nextIn: wait }, raw);
      st2.retryTimer = setTimeout(() => { checking = false; if (ci[id]?.pending === p && onCheckinPage(id)) check(id, p.code, p.mode, p.scanId); }, wait * 1000);
    } else { st2.pending = null; toast(err.message, 'circle-alert'); }
  } finally { checking = false; }
}
/** Verbindungsanzeige auch ohne Scan: Browser meldet "offline"/"online". */
function watchNet(id) {
  if (window.__ciNet) return; window.__ciNet = true;
  window.addEventListener('offline', () => { for (const k of Object.keys(ci)) setNet(k, 'down'); });
  window.addEventListener('online', async () => {
    for (const k of Object.keys(ci)) {
      if (!onCheckinPage(k)) continue;
      try { const info = await api(`/api/events/${enc(k)}/checkin`, { timeout: TIMEOUT }); ci[k].info = info; setNet(k, 'back'); const c = document.getElementById('ci-counters'); if (c) c.innerHTML = counters(info); }
      catch { /* bleibt "keine Verbindung" */ }
      if (ci[k].pending) { clearTimeout(ci[k].retryTimer); check(k, ci[k].pending.code, ci[k].pending.mode, ci[k].pending.scanId); }
    }
  });
  // Kamera im Hintergrund abschalten (iOS beendet sie ohnehin) und beim Zurückkehren wieder starten
  const pause = () => { if (cam) { const e = cam.eventId; stopCam(); camResume = e; } };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else if (camResume && onCheckinPage(camResume)) { const e = camResume; camResume = null; startCam(e).catch(() => {}); }
  });
  window.addEventListener('pagehide', pause);
}
let camResume = null;
let facing = 'environment';

async function startCam(id, deviceId) {
  const note = document.getElementById('ci-cam-note'); const btnEl = document.querySelector('[data-action="ci-cam"]');
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    note.textContent = 'In diesem Browser lässt sich die Kamera hier nicht öffnen. Bitte „Foto vom QR-Code wählen“ – das öffnet auf dem Smartphone ebenfalls die Kamera – oder den Code eintippen.';
    document.querySelector('.ci-scan details')?.setAttribute('open', '');
    return;
  }
  stopCam();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: facing } }, audio: false });
    const video = document.getElementById('ci-video');
    if (!video) { stream.getTracks().forEach((t) => t.stop()); return; }
    video.srcObject = stream; await video.play().catch(() => {});
    document.getElementById('ci-video-wrap').hidden = false;
    if (btnEl) btnEl.querySelector('span').textContent = 'Kamera beenden';
    cam = { stream, video, eventId: id, raf: 0, timer: 0, lastCode: '', lastAt: 0, deviceId: stream.getVideoTracks()[0]?.getSettings?.().deviceId };
    note.textContent = 'Halten Sie den QR-Code des Tickets in den Rahmen. Er wird sofort beim Server geprüft.';
    // Kamerawechsel nur anbieten, wenn es mehr als eine Kamera gibt
    const devs = (await navigator.mediaDevices.enumerateDevices?.().catch(() => [])) || [];
    const sw = document.getElementById('ci-cam-switch'); if (sw) sw.hidden = devs.filter((d) => d.kind === 'videoinput').length < 2;
    const tick = async () => {
      if (!cam || !video.isConnected) { stopCam(); return; }
      const st2 = ci[id];
      if (video.readyState >= 2 && !checking && !st2?.pending && !(st2?.last?.result === 'valid')) {
        const w = Math.min(640, video.videoWidth); const h = Math.round(video.videoHeight * (w / video.videoWidth));
        const raw = w && h ? await decodeImage(video, w, h).catch(() => null) : null;
        // Denselben Code nicht sofort erneut prüfen (Kamera liefert viele Bilder pro Sekunde)
        if (raw && (raw !== cam?.lastCode || Date.now() - cam.lastAt > 4000)) { cam.lastCode = raw; cam.lastAt = Date.now(); await check(id, raw); }
      }
      if (cam) cam.timer = setTimeout(() => { if (cam) cam.raf = requestAnimationFrame(tick); }, 180);
    };
    tick();
  } catch (err) {
    document.getElementById('ci-video-wrap').hidden = true;
    if (btnEl) btnEl.querySelector('span').textContent = 'Kamera starten';
    note.textContent = err?.name === 'NotAllowedError'
      ? 'Der Zugriff auf die Kamera wurde nicht erlaubt. Auf dem iPhone: Einstellungen › Safari › Kamera › „Erlauben“. Bis dahin: Foto vom QR-Code wählen oder Code eintippen.'
      : err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError' ? 'Es wurde keine passende Kamera gefunden. Bitte Foto wählen oder Code eintippen.'
        : 'Die Kamera konnte nicht gestartet werden (vielleicht nutzt eine andere App sie gerade). Bitte erneut versuchen, ein Foto wählen oder den Code eintippen.';
    document.querySelector('.ci-scan details')?.setAttribute('open', '');
  }
}

export const checkin = {
  area: 'person',
  title: 'Einlass',
  render(params) {
    const id = params.id; const d = ci[id];
    const back = `<a class="backlink" href="#/veranstaltung/${enc(id)}">${icon('chevron-left')}Zur Veranstaltung</a>`;
    if (!S().user) return `<div class="page page--narrow">${empty({ ic: 'scan-line', h1: true, title: 'Einlass', text: 'Bitte melden Sie sich an.', action: btn('Anmelden', { href: loginHref(`/einlass/${id}`) }) })}</div>`;
    if (!d) return `<div class="page page--narrow">${back}<h1>Einlass</h1>${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `<div class="page page--narrow">${back}${empty({ ic: d.status === 0 ? 'wifi-off' : 'lock', h1: true, title: d.status === 404 ? 'Kein Zugang zum Einlass' : d.status === 0 ? 'Keine Verbindung' : 'Konnte nicht geladen werden', text: d.status === 404 ? 'Für diese Veranstaltung haben Sie keine Einlass-Rolle. Die Veranstaltung kann Sie über einen Link einladen.' : esc(d.error), action: d.status === 404 ? '' : btn('Erneut laden', { action: 'ci-reload', icon: 'refresh-cw' }) })}</div>`;
    const ev = d.info.event;
    return `<div class="page page--narrow checkin-page">${back}
      <div class="page-head"><p class="small muted icon-line" style="margin:0">${icon('scan-line', 'icon--sm')} Einlass · Ihre Rolle: ${esc(d.info.roleLabel)}</p><h1>${esc(ev.title)}</h1><p class="muted mt-2">${whenLabel(ev)}${ev.place ? ` · ${esc(ev.place)}` : ''}</p></div>
      ${!d.info.open ? alertBox('Kein Einlass möglich', 'Die Veranstaltung ist nicht veröffentlicht oder abgesagt.', 'warning') : ''}
      <div id="ci-net" aria-live="polite">${netHtml(d)}</div>
      <div class="ci-counters" id="ci-counters" aria-live="polite">${counters(d.info)}</div>
      <section class="ci-scan card card--pad mt-4" aria-label="QR-Code scannen">
        <div class="ci-video" id="ci-video-wrap" hidden><video id="ci-video" playsinline muted aria-label="Kamerabild"></video><div class="ci-frame" aria-hidden="true"></div></div>
        <div class="btn-row" id="ci-cam-btns">${btn(cam?.eventId === id ? 'Kamera beenden' : 'Kamera starten', { action: 'ci-cam', icon: 'camera', size: 'lg', block: true })}
          ${btn('Kamera wechseln', { action: 'ci-cam-switch', icon: 'switch-camera', variant: 'secondary', block: true, attrs: 'id="ci-cam-switch" hidden' })}</div>
        <p class="small muted mt-2" id="ci-cam-note">Halten Sie den QR-Code des Tickets vor die Kamera. Er wird sofort beim Server geprüft.</p>
        <details class="mt-4"><summary>Ohne Kamera: Foto wählen oder Code eintippen</summary>
          <div class="stack-sm mt-4">
            <label class="btn btn--secondary btn--block" for="ci-file">${icon('image')}<span>Foto vom QR-Code wählen</span></label>
            <input id="ci-file" type="file" accept="image/*" capture="environment" class="sr-only" data-change="ci-file">
            <form data-submit="ci-manual" class="stack-sm">${field({ id: 'ci-code', label: 'Ticketcode', hint: '32 Zeichen, steht unter dem QR-Code. Leerzeichen sind egal.', attrs: 'autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="60"' })}${btn('Code prüfen', { type: 'submit', variant: 'secondary', block: true })}</form>
          </div></details>
      </section>
      <div class="mt-4" id="ci-result" aria-live="assertive" aria-atomic="true">${resultHtml(d.last, d.code)}</div>
      <div class="mt-2">${btn('Letzten Scan erneut abrufen', { action: 'ci-last', variant: 'ghost', size: 'sm', icon: 'history' })}</div>
      <p class="small muted mt-6 icon-line">${icon('lock', 'icon--sm')} Jedes Ticket kann nur einmal eingelassen werden – auch wenn zwei Geräte gleichzeitig scannen oder die Verbindung abbricht. Ohne Antwort des Servers gilt niemand als eingelassen. Jede Prüfung wird mit Zeit und Ihrem Namen protokolliert.</p>
    </div>`;
  },
  mount(root, params, q, ctx) {
    const id = params.id;
    if (cam && (cam.eventId !== id || !cam.video.isConnected)) { const was = cam.eventId === id; stopCam(); if (was && ci[id]) startCam(id).catch(() => {}); }
    if (!S().user || ci[id]) return;
    watchNet(id);
    api(`/api/events/${enc(id)}/checkin`, { timeout: TIMEOUT }).then((info) => { ci[id] = { info, last: null }; }).catch((e) => { ci[id] = { error: e.message, status: e.status }; }).then(() => ctx.rerender({ focus: false }));
  },
  actions: {
    'ci-cam': async (el, e, ctx) => {
      const id = ctx.params.id;
      if (cam) { stopCam(); camResume = null; document.getElementById('ci-video-wrap').hidden = true; el.querySelector('span').textContent = 'Kamera starten'; document.getElementById('ci-cam-switch').hidden = true; return; }
      await startCam(id);
    },
    'ci-cam-switch': async (el, e, ctx) => {
      const devs = ((await navigator.mediaDevices.enumerateDevices().catch(() => [])) || []).filter((d) => d.kind === 'videoinput');
      if (devs.length < 2) { facing = facing === 'environment' ? 'user' : 'environment'; await startCam(ctx.params.id); return; }
      const i = devs.findIndex((d) => d.deviceId === cam?.deviceId);
      await startCam(ctx.params.id, devs[(i + 1) % devs.length].deviceId);
    },
    'ci-file': async (el, e, ctx) => {
      const file = el.files?.[0]; if (!file) return;
      try {
        // createImageBitmap fehlt in älteren Safari-Versionen: dann über ein <img> laden
        const src = window.createImageBitmap ? await createImageBitmap(file) : await new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = URL.createObjectURL(file); });
        const w0 = src.width || src.naturalWidth; const h0 = src.height || src.naturalHeight;
        const scale = Math.min(1, 1200 / Math.max(w0, h0));
        const raw = await decodeImage(src, Math.round(w0 * scale), Math.round(h0 * scale));
        if (!raw) toast('Auf dem Foto wurde kein QR-Code gefunden. Bitte näher heran oder Code eintippen.', 'circle-alert');
        else await check(ctx.params.id, raw);
      } catch { toast('Das Foto konnte nicht gelesen werden.', 'circle-alert'); }
      el.value = '';
    },
    'ci-admit': async (el, e, ctx) => { el.disabled = true; ci[ctx.params.id].pending = null; await check(ctx.params.id, el.dataset.code, 'admit'); },
    'ci-retry': async (el, e, ctx) => { const p = ci[ctx.params.id]?.pending; if (p) { clearTimeout(ci[ctx.params.id].retryTimer); checking = false; await check(ctx.params.id, p.code, p.mode, p.scanId); } },
    'ci-last': async (el, e, ctx) => {
      const id = ctx.params.id; const p = ci[id]?.pending;
      try {
        // Offener Einlassversuch: genau diesen nachfragen. Sonst: mein zuletzt gespeicherter Scan.
        const r = p?.mode === 'admit' ? await api(`/api/events/${enc(id)}/checkin/scans/${enc(p.scanId)}`, { timeout: TIMEOUT }) : await api(`/api/events/${enc(id)}/checkin/last`, { timeout: TIMEOUT });
        setNet(id, 'back');
        if (p?.mode === 'admit' && r.found) { clearTimeout(ci[id].retryTimer); ci[id].pending = null; showResult(id, r, p.code); return; }
        if (p?.mode === 'admit') { toast('Der Einlass ist beim Server noch nicht angekommen. Bitte „Jetzt erneut versuchen“.', 'circle-alert'); return; }
        if (!r.found) { toast('Sie haben bei dieser Veranstaltung noch nichts gescannt.'); return; }
        showResult(id, { ...r, recalled: true }, '');
      } catch (err) { if (netFail(err)) setNet(id, 'down'); toast(err.message, 'circle-alert'); }
    },
    'ci-reload': (el, e, ctx) => { delete ci[ctx.params.id]; ctx.rerender({ focus: false }); },
    'ci-next': (el, e, ctx) => {
      const id = ctx.params.id; clearTimeout(ci[id]?.retryTimer);
      if (ci[id]?.pending?.mode === 'admit') toast('Einlass abgebrochen. Ob er gespeichert wurde, sehen Sie später über „Letzten Scan erneut abrufen“ oder beim erneuten Scannen.');
      if (ci[id]) ci[id].pending = null;
      showResult(id, null, ''); const c = document.getElementById('ci-code'); if (c && !cam) { c.value = ''; } if (cam) cam.lastCode = ''; (cam ? document.querySelector('[data-action="ci-cam"]') : c || document.querySelector('[data-action="ci-cam"]'))?.focus();
    },
  },
  submit: {
    'ci-manual': async (form, data, ctx) => { ci[ctx.params.id].pending = null; await check(ctx.params.id, data['ci-code'] || ''); },
  },
};

// ================================================================ Einladung als Einlasskraft annehmen
const invCache = {};
export const staffInvite = {
  area: 'person',
  title: 'Einladung zum Einlass',
  render(params) {
    const tok = params.token;
    if (!S().user) return `<div class="page page--narrow">${empty({ ic: 'scan-line', h1: true, title: 'Einladung zum Einlass', text: 'Bitte melden Sie sich an oder registrieren Sie sich. Danach können Sie die Einladung annehmen.', action: btn('Anmelden', { href: loginHref(`/einlass-einladung/${tok}`) }) })}</div>`;
    const d = invCache[tok];
    if (!d) return `<div class="page page--narrow"><h1>Einladung zum Einlass</h1>${loadingBox('Einladung wird geprüft …')}</div>`;
    if (d.error) return `<div class="page page--narrow">${empty({ ic: 'lock', h1: true, title: 'Link nicht gültig', text: esc(d.error) })}</div>`;
    if (d.accepted) return `<div class="page page--narrow">${empty({ ic: 'check-circle-2', h1: true, title: 'Sie helfen beim Einlass', text: `Sie können jetzt bei „${esc(d.event.title)}“ Tickets prüfen und einlassen.`, action: btn('Einlass öffnen', { href: `#/einlass/${enc(d.eventId)}`, icon: 'scan-line' }) })}</div>`;
    return `<div class="page page--narrow"><div class="page-head"><h1>Einladung zum Einlass</h1></div>
      <div class="card card--pad"><p>Sie wurden eingeladen als <strong>${esc(d.roleLabel)}</strong> für</p><h2 class="mt-2" style="font-size:1.25rem">${esc(d.event.title)}</h2><p class="muted">${whenLabel(d.event)}</p>
      <p class="small muted mt-4">${d.role === 'admin' ? 'Sie dürfen Ticketarten und die Teilnehmerliste verwalten und Tickets einlassen.' : 'Sie dürfen am Eingang Tickets prüfen und einlassen. Eine Teilnehmerliste sehen Sie nicht.'} Die Rolle gilt nur für diese Veranstaltung und kann jederzeit beendet werden.</p>
      <div class="btn-row mt-4">${btn('Einladung annehmen', { action: 'si-accept', icon: 'check' })}</div></div></div>`;
  },
  mount(root, params, q, ctx) {
    if (!S().user || invCache[params.token]) return;
    api(`/api/event-staff-invites/${enc(params.token)}`).then((r) => { invCache[params.token] = r; }).catch((e) => { invCache[params.token] = { error: e.message }; }).then(() => ctx.rerender({ focus: false }));
  },
  actions: {
    'si-accept': async (el, e, ctx) => {
      const tok = ctx.params.token;
      try { const r = await api(`/api/event-staff-invites/${enc(tok)}/accept`, { method: 'POST' }); invCache[tok] = { ...invCache[tok], accepted: true, eventId: r.eventId }; delete ci[r.eventId]; toast('Einladung angenommen.'); }
      catch (err) { toast(err.message, 'circle-alert'); invCache[tok] = { error: err.message }; }
      ctx.rerender({ focus: false });
    },
  },
};


// ================================================================ Ticket übernehmen (Weitergabe-Link)
const xferCache = {};
export const transferAccept = {
  area: 'person',
  title: 'Ticket übernehmen',
  render(params) {
    const tok = params.token; const d = xferCache[tok];
    if (!d) return `<div class="page page--narrow"><h1>Ticket übernehmen</h1>${loadingBox('Link wird geprüft …')}</div>`;
    if (d.error) return `<div class="page page--narrow">${empty({ ic: 'lock', h1: true, title: 'Link nicht gültig', text: esc(d.error) })}</div>`;
    if (d.ticketId) return `<div class="page page--narrow">${empty({ ic: 'check-circle-2', h1: true, title: 'Das Ticket gehört jetzt Ihnen', text: 'Sie haben einen eigenen, neuen QR-Code bekommen. Der Code der früheren Inhaberin bzw. des früheren Inhabers gilt nicht mehr.', action: btn('Ticket öffnen', { href: `#/tickets/${enc(d.ticketId)}`, icon: 'ticket' }) })}</div>`;
    if (d.state !== 'open') return `<div class="page page--narrow">${empty({ ic: d.mine ? 'check-circle-2' : 'lock', h1: true, title: d.mine ? 'Schon übernommen' : 'Link nicht mehr gültig', text: esc(d.mine ? 'Sie haben dieses Ticket bereits übernommen. Sie finden es unter „Meine Tickets“.' : d.message || 'Dieser Link funktioniert nicht mehr.'), action: d.mine ? btn('Meine Tickets', { href: '#/tickets', icon: 'ticket' }) : '' })}</div>`;
    const ev = d.event || {};
    const login = !S().user;
    return `<div class="page page--narrow"><div class="page-head"><h1>Ticket übernehmen</h1></div>
      <div class="card card--pad">
        <p>${d.from ? `<strong>${esc(d.from)}</strong> möchte Ihnen ein Ticket geben:` : 'Ihnen wird ein Ticket angeboten:'}</p>
        <h2 class="mt-2" style="font-size:1.25rem">${esc(ev.title || '')}</h2>
        <p class="muted">${whenLabel(ev)}${ev.place ? ` · ${esc(ev.place)}${ev.district ? `, ${esc(ev.district)}` : ''}` : ''}</p>
        <p class="mt-2">${badge(esc(d.type || 'Ticket'), '', 'ticket')} ${badge('kostenlos', '')}</p>
        <p class="small muted mt-4">Mit der Annahme bekommen Sie einen eigenen QR-Code. Der Code der anderen Person wird ungültig. Der Link funktioniert nur einmal und bis ${esc(fmtTs(d.expiresAt))} Uhr. Die genaue Anschrift sehen Sie mit Ihrem Ticket.</p>
        ${d.own ? `<div class="mt-4">${alertBox('Das ist Ihr eigenes Ticket', 'Schicken Sie den Link an die Person, die das Ticket bekommen soll.', 'info', 'info')}</div>`
    : `<div class="btn-row mt-4">${login ? btn('Anmelden und übernehmen', { href: loginHref(`/ticket-uebernehmen/${tok}`), icon: 'arrow-right' }) : btn('Ticket übernehmen', { action: 'tx-accept', icon: 'check' })}</div>`}
      </div></div>`;
  },
  mount(root, params, q, ctx) {
    const tok = params.token;
    if (tok in xferCache) return;
    xferCache[tok] = undefined;
    api(`/api/ticket-transfers/${enc(tok)}`).then((r) => { xferCache[tok] = r; }).catch((e) => { xferCache[tok] = { error: e.message }; }).then(() => ctx.rerender({ focus: false }));
  },
  actions: {
    'tx-accept': async (el, e, ctx) => {
      const tok = ctx.params.token;
      el.disabled = true;
      try { const r = await api(`/api/ticket-transfers/${enc(tok)}/accept`, { method: 'POST' }); xferCache[tok] = { ticketId: r.ticketId }; mineCache.data = null; toast('Ticket übernommen.'); }
      catch (err) {
        if (err.status === 409 && /^offer_/.test(err.code || '')) xferCache[tok] = { error: err.message };
        else { toast(err.message, 'circle-alert'); el.disabled = false; }
      }
      ctx.rerender({ focus: false });
    },
  },
};

/** Für „Meine Veranstaltungen“: Veranstaltungen, bei denen ich beim Einlass helfe */
export async function myStaffEvents() { return (await api('/api/me/event-staff')).events; }
