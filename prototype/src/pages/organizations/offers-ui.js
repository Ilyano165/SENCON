// Angebote und Einnahmen in der Verwaltung einer Organisation, Angebotskarten für Profil und „Vor Ort“.
// Alle Rechte prüft der Server (server/modules/offers.js, server/modules/payments.js).
import { icon, btn, esc, field, alertBox, badge } from '../../components/ui.js';
import { toast, confirmDialog } from '../../components/overlay.js';
import { api } from '../../data/api.js';
import { numDate } from '../../data/dates.js';

const enc = encodeURIComponent;
export const OFFER_ICON = { aktion: 'sparkles', rabatt: 'percent', dienstleistung: 'wrench', job: 'briefcase' };
const STATUS_VARIANT = { draft: 'warning', published: 'success', archived: '', removed: 'danger' };
const euro = (c) => `${(c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

function validity(o) {
  if (o.validFrom && o.validUntil) return `${numDate(o.validFrom)} bis ${numDate(o.validUntil)}`;
  if (o.validUntil) return `bis ${numDate(o.validUntil)}`;
  if (o.validFrom) return `ab ${numDate(o.validFrom)}`;
  return 'ohne Enddatum';
}

/** Öffentliche Karte. withOrg: Name der Organisation verlinken (Suche); report: Melden-Knopf (angemeldet) */
export function offerCard(o, { withOrg = false, report = false } = {}) {
  return `<article class="card card--pad offer-card" data-offer="${esc(o.id)}">
    <p class="row" style="gap:8px;flex-wrap:wrap;margin:0">${badge(esc(o.typeLabel), 'info', OFFER_ICON[o.type])}${o.jobKindLabel ? badge(esc(o.jobKindLabel), '') : ''}</p>
    <h3 class="offer-card__title">${esc(o.title)}</h3>
    ${o.priceNote ? `<p class="offer-card__price">${esc(o.priceNote)}</p>` : ''}
    <p class="offer-card__text">${esc(o.description)}</p>
    ${o.conditions ? `<p class="small muted" style="margin:8px 0 0">${esc(o.conditions)}</p>` : ''}
    <p class="small muted offer-card__meta">${icon('calendar', 'icon--sm')}${esc(validity(o))}${o.place ? ` · ${icon('map-pin', 'icon--sm')}${esc(o.place)}` : ''}</p>
    ${withOrg && o.organization ? `<p class="small" style="margin:8px 0 0">${icon('building-2', 'icon--sm')}<a href="#/organisation/${enc(o.organization.slug)}">${esc(o.organization.name)}</a></p>` : ''}
    ${report ? `<p class="small" style="margin:8px 0 0"><button type="button" class="link-btn small" data-action="offer-report" data-id="${esc(o.id)}" data-name="${esc(o.title)}">${icon('flag', 'icon--sm')}Angebot melden</button></p>` : ''}
  </article>`;
}

// ---------------------------------------------------------------- Verwaltung: Angebote
export const offerForm = { editing: null, values: null, errors: {} };
const sel = (id, label, options, value, error = '', hint = '', attrs = '') => `<div class="field ${error ? 'field--error' : ''}" data-field="${id}">
  <label class="field__label" for="${id}">${label}</label>${hint ? `<span class="field__hint" id="${id}-hint">${hint}</span>` : ''}
  <select class="select" id="${id}" name="${id}" ${error ? 'aria-invalid="true"' : ''} ${attrs}><option value="">Bitte wählen</option>${Object.entries(options).map(([k, l]) => `<option value="${k}" ${value === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
  ${error ? `<p class="field__error">${icon('circle-alert')}<span>${error}</span></p>` : ''}</div>`;

function editor(td, v, e) {
  const isNew = offerForm.editing === 'new';
  return `<form class="card card--pad" data-submit="of-save" novalidate aria-labelledby="of-form-h">
    <h2 id="of-form-h" style="font-size:1.2rem">${isNew ? 'Neues Angebot' : 'Angebot bearbeiten'}</h2>
    ${Object.keys(e).length ? `<div class="mt-2">${alertBox('Bitte prüfen Sie die markierten Angaben', '', 'danger')}</div>` : ''}
    <div class="stack mt-4">
      ${sel('type', 'Art des Angebots', td.types, v.type, e.type, '', 'data-change="of-type"')}
      ${field({ id: 'title', label: 'Titel', value: v.title, error: e.title, attrs: 'maxlength="80" required' })}
      ${field({ id: 'priceNote', label: 'Kurz und auffällig', optional: true, value: v.priceNote, error: e.priceNote, hint: 'z. B. „10 % auf Kinderbücher“. Nur Text – über CIRUNO wird nichts verkauft.', attrs: 'maxlength="80"' })}
      ${field({ id: 'description', label: 'Beschreibung', textarea: true, rows: 4, value: v.description, error: e.description, attrs: 'maxlength="1500"' })}
      ${field({ id: 'conditions', label: 'Bedingungen', optional: true, value: v.conditions, error: e.conditions, hint: 'z. B. „gegen Vorlage an der Kasse“, „solange der Vorrat reicht“', attrs: 'maxlength="300"' })}
      <div data-job-only ${v.type === 'job' ? '' : 'hidden'}>${sel('jobKind', 'Art der Stelle', td.jobKinds, v.jobKind, e.jobKind)}</div>
      ${field({ id: 'place', label: 'Ort oder Filiale', optional: true, value: v.place, error: e.place, hint: 'Keine private Wohnanschrift.', attrs: 'maxlength="120"' })}
      <div class="grid-2">${field({ id: 'validFrom', label: 'Gültig ab', type: 'date', optional: true, value: v.validFrom, error: e.validFrom })}
        ${field({ id: 'validUntil', label: 'Gültig bis', type: 'date', optional: v.type === 'job' || v.type === 'dienstleistung', value: v.validUntil, error: e.validUntil, hint: 'Pflicht bei Aktionen und Rabatten.' })}</div>
    </div>
    <p class="small muted mt-4">${td.canPublish ? 'Gespeichert wird zuerst ein Entwurf. Öffentlich wird das Angebot erst, wenn Sie es veröffentlichen.' : 'Sie legen einen Entwurf an. Veröffentlichen kann die Verwaltung der Organisation; sie wird benachrichtigt.'}</p>
    <div class="btn-row mt-4">${btn(isNew ? 'Als Entwurf speichern' : 'Speichern', { type: 'submit', icon: 'check' })}${btn('Abbrechen', { action: 'of-cancel', variant: 'secondary' })}</div>
  </form>`;
}

function adminRow(o) {
  return `<div class="request-row"><div style="flex:1;min-width:0">
      <p style="margin:0"><strong>${esc(o.title)}</strong> ${badge(esc(o.statusLabel), STATUS_VARIANT[o.status])}${o.expired && o.status === 'published' ? ` ${badge('abgelaufen', 'danger')}` : ''}</p>
      <p class="small muted" style="margin:4px 0 0">${icon(OFFER_ICON[o.type], 'icon--sm')}${esc(o.typeLabel)}${o.jobKindLabel ? ` (${esc(o.jobKindLabel)})` : ''} · ${esc(validity(o))} · angelegt von ${esc(o.createdBy || '–')}</p>
      ${o.statusReason ? `<p class="small" style="margin:4px 0 0;color:var(--danger)">Begründung des CIRUNO-Teams: ${esc(o.statusReason)}</p>` : ''}</div>
    <div class="btn-row">${o.canEdit ? btn('Bearbeiten', { action: 'of-edit', size: 'sm', variant: 'secondary', icon: 'pencil', attrs: `data-id="${esc(o.id)}"` }) : ''}
      ${o.canPublish ? btn(o.status === 'archived' ? 'Wieder veröffentlichen' : 'Veröffentlichen', { action: 'of-publish', size: 'sm', icon: 'eye', attrs: `data-id="${esc(o.id)}" data-name="${esc(o.title)}"` }) : ''}
      ${o.canArchive ? btn('Beenden', { action: 'of-archive', size: 'sm', variant: 'ghost', attrs: `data-id="${esc(o.id)}" data-name="${esc(o.title)}"` }) : ''}</div></div>`;
}

export function offersTab(d, td) {
  if (!td) return '<p class="muted mt-4" role="status" data-loading>Angebote werden geladen …</p>';
  if (td.error) return alertBox('Konnte nicht geladen werden', esc(td.error), 'danger');
  if (offerForm.editing) {
    const cur = offerForm.editing === 'new' ? {} : td.offers.find((o) => o.id === offerForm.editing) || {};
    const v = offerForm.values || { type: cur.type || '', title: cur.title || '', priceNote: cur.priceNote || '', description: cur.description || '', conditions: cur.conditions || '',
      jobKind: cur.jobKind || '', place: cur.place || '', validFrom: cur.validFrom || '', validUntil: cur.validUntil || '' };
    return editor(td, v, offerForm.errors);
  }
  const active = td.offers.filter((o) => ['draft', 'published'].includes(o.status));
  const past = td.offers.filter((o) => !['draft', 'published'].includes(o.status));
  return `<div class="stack-lg">
    <div class="row row--between" style="gap:12px;flex-wrap:wrap"><p class="muted" style="max-width:62ch;margin:0">Aktionen, Rabatte, Dienstleistungen und Stellen Ihrer Organisation. Sie erscheinen auf Ihrem Profil und unter „Vor Ort entdecken“. Über CIRUNO wird dabei nichts verkauft oder bezahlt.</p>
      ${btn('Neues Angebot', { action: 'of-new', icon: 'plus' })}</div>
    ${!td.orgPublic ? alertBox('Ihr Profil ist noch nicht veröffentlicht', 'Entwürfe können Sie schon anlegen. Veröffentlichen lassen sich Angebote, sobald das Profil der Organisation öffentlich ist.', 'warning', 'eye') : ''}
    <section class="card card--pad"><h2 style="font-size:1.2rem">Aktuelle Angebote und Entwürfe</h2>
      ${active.length ? `<div class="mt-2">${active.map(adminRow).join('')}</div>` : '<p class="muted mt-2">Noch keine. Legen Sie Ihr erstes Angebot an – zum Beispiel eine Aktion oder eine offene Stelle.</p>'}</section>
    ${past.length ? `<details class="card card--pad"><summary><strong>Beendete und entfernte Angebote (${past.length})</strong></summary><div class="mt-2">${past.map(adminRow).join('')}</div></details>` : ''}
  </div>`;
}

// ---------------------------------------------------------------- Verwaltung: Einnahmen (vorbereitet)
export const finance = { amount: '20,00', quote: {} };
export function financeTab(d, td) {
  if (!td) return '<p class="muted mt-4" role="status" data-loading>Wird geladen …</p>';
  if (td.error) return alertBox('Konnte nicht geladen werden', esc(td.error), 'danger');
  const t = td.totals;
  const rules = td.fees.filter((r) => ['ticket', 'service', 'offer'].includes(r.txType));
  return `<div class="stack-lg">
    ${alertBox('Bezahlen über CIRUNO ist noch nicht freigeschaltet', 'Es werden keine Zahlungen angenommen und kein Geld ausgezahlt. Vor dem Start werden rechtliche, steuerliche und technische Fragen geprüft und ein Zahlungsdienstleister angebunden. Bis dahin bleiben alle Veranstaltungen und Angebote kostenlos bzw. werden vor Ort bezahlt.', 'info', 'wallet')}
    <section><h2 class="sr-only">Summen</h2><div class="kpi-grid">
      <div class="card kpi"><p class="kpi__label">Umsatz</p><p class="kpi__value">${euro(t.grossCents)}</p><p class="kpi__target">${t.count} Zahlungen</p></div>
      <div class="card kpi"><p class="kpi__label">CIRUNO-Gebühren</p><p class="kpi__value">${euro(t.feesCents)}</p></div>
      <div class="card kpi"><p class="kpi__label">Für Sie (nach Erstattungen)</p><p class="kpi__value">${euro(t.netCents)}</p></div>
    </div></section>
    <div class="grid-2" style="align-items:start">
      <section class="card card--pad"><h2 style="font-size:1.2rem">Auszahlungskonto</h2>
        ${td.account ? `<p class="mt-2">Status: ${esc(td.account.status)}</p>` : `<p class="muted mt-2">Noch nicht eingerichtet. Wenn Zahlungen starten, richten Sie das Konto direkt beim Zahlungsdienstleister ein. Er prüft auch, wer die Organisation vertritt. CIRUNO speichert dabei keine Kontonummern und keine Kartendaten.</p>`}</section>
      <section class="card card--pad"><h2 style="font-size:1.2rem">Gebühren</h2>
        <dl class="facts mt-4">${rules.map((r) => `<div><dt class="fact__label">${esc(r.label)}</dt><dd class="fact__value" style="margin:0">${r.active ? `${esc(r.description)} · ${esc(r.payerLabel)}` : 'Noch nicht festgelegt'}</dd></div>`).join('')}</dl>
        <p class="small muted mt-4">Die Gebühren legt das CIRUNO-Team zentral fest. Jede Änderung wird mit Datum gespeichert.</p></section>
    </div>
    <section class="card card--pad"><h2 style="font-size:1.2rem">Beispielrechnung für ein Ticket</h2>
      <form class="search-row mt-2" data-submit="fin-quote"><label class="sr-only" for="fin-amount">Ticketpreis in Euro</label>
        <input class="input" id="fin-amount" name="amount" inputmode="decimal" value="${esc(finance.amount)}" aria-describedby="fin-hint">${btn('Berechnen', { type: 'submit', variant: 'secondary' })}</form>
      <p class="small muted" id="fin-hint">Ticketpreis in Euro, z. B. 20,00. Berechnet wird auf dem Server mit der aktuell geltenden Regel.</p>
      <div data-quote role="status" aria-live="polite">${quoteHtml(finance.quote.ticket)}</div></section>
  </div>`;
}
function quoteHtml(q) {
  if (!q) return '';
  if (q.error) return `<p class="small" style="color:var(--danger)">${esc(q.error)}</p>`;
  const x = q.quote;
  if (!q.rule.active) return `<p class="mt-2">Für Tickets ist noch keine Gebühr festgelegt. Bei ${euro(x.amountCents)} bekämen Sie derzeit den vollen Betrag.</p>`;
  return `<dl class="facts mt-4">
    <div><dt class="fact__label">Käufer/in zahlt</dt><dd class="fact__value" style="margin:0">${euro(x.buyerTotalCents)}</dd></div>
    <div><dt class="fact__label">CIRUNO-Gebühr (${esc(q.rule.description)})</dt><dd class="fact__value" style="margin:0">${euro(x.platformFeeCents)}</dd></div>
    <div><dt class="fact__label">Für Ihre Organisation</dt><dd class="fact__value" style="margin:0">${euro(x.recipientCents)}</dd></div></dl>
    <p class="small muted mt-2">${esc(q.pspNote)}</p>`;
}

// ---------------------------------------------------------------- Aktionen und Formulare (in admin eingehängt)
const fromForm = (data) => ({ type: data.type || '', title: data.title || '', priceNote: data.priceNote || '', description: data.description || '', conditions: data.conditions || '',
  jobKind: data.jobKind || '', place: data.place || '', validFrom: data.validFrom || '', validUntil: data.validUntil || '' });

export function offerActions(reloadTab) {
  const path = (ctx, rest = '') => `/api/organizations/${enc(ctx.params.slug)}/offers${rest}`;
  return {
    'of-new': (el, e, ctx) => { Object.assign(offerForm, { editing: 'new', values: null, errors: {} }); ctx.rerender({ focus: false }); document.querySelector('#type')?.focus(); },
    'of-edit': (el, e, ctx) => { Object.assign(offerForm, { editing: el.dataset.id, values: null, errors: {} }); ctx.rerender({ focus: false }); document.querySelector('#title')?.focus(); },
    'of-cancel': (el, e, ctx) => { Object.assign(offerForm, { editing: null, values: null, errors: {} }); ctx.rerender({ focus: false }); },
    'of-type': (el) => { const box = document.querySelector('[data-job-only]'); if (box) box.hidden = el.value !== 'job'; },
    async 'of-publish'(el, e, ctx) {
      if (!(await confirmDialog({ title: `„${esc(el.dataset.name)}“ veröffentlichen?`, text: 'Das Angebot erscheint auf Ihrem Profil und unter „Vor Ort entdecken“. Es kann gemeldet und vom CIRUNO-Team geprüft werden.', confirm: 'Veröffentlichen' }))) return;
      try { await api(path(ctx, `/${enc(el.dataset.id)}/publish`), { method: 'POST', body: {} }); toast('Das Angebot ist veröffentlicht.'); reloadTab(ctx); }
      catch (err) { toast(Object.keys(err.fields || {}).length ? Object.values(err.fields).join(' ') : err.message, 'circle-alert'); }
    },
    async 'of-archive'(el, e, ctx) {
      if (!(await confirmDialog({ title: `„${esc(el.dataset.name)}“ beenden?`, text: 'Das Angebot ist dann nicht mehr öffentlich. Sie können es später wieder veröffentlichen.', confirm: 'Beenden', danger: true }))) return;
      try { await api(path(ctx, `/${enc(el.dataset.id)}/archive`), { method: 'POST', body: {} }); toast('Das Angebot ist beendet.'); reloadTab(ctx); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
  };
}
export function offerSubmits(reloadTab) {
  return {
    async 'of-save'(form, data, ctx) {
      const v = fromForm(data);
      offerForm.values = v; offerForm.errors = {};
      const isNew = offerForm.editing === 'new';
      const b = form.querySelector('button[type=submit]'); if (b) b.disabled = true;
      try {
        await api(`/api/organizations/${enc(ctx.params.slug)}/offers${isNew ? '' : `/${enc(offerForm.editing)}`}`, { method: isNew ? 'POST' : 'PATCH', body: v });
        Object.assign(offerForm, { editing: null, values: null, errors: {} });
        toast(isNew ? 'Entwurf gespeichert.' : 'Angebot gespeichert.');
        reloadTab(ctx);
      } catch (err) {
        offerForm.errors = err.fields || {};
        if (!Object.keys(offerForm.errors).length) toast(err.message, 'circle-alert');
        ctx.rerender({ focus: false });
        document.querySelector('[aria-invalid="true"]')?.focus();
      }
    },
    async 'fin-quote'(form, data, ctx) {
      finance.amount = data.amount || '';
      const cents = Math.round(Number(String(data.amount).replace(/\./g, '').replace(',', '.')) * 100);
      if (!Number.isFinite(cents) || cents < 0) { finance.quote.ticket = { error: 'Bitte einen Betrag wie 20,00 eingeben.' }; ctx.rerender({ focus: false }); return; }
      try { finance.quote.ticket = await api(`/api/fees/quote?type=ticket&amount=${cents}`); } catch (err) { finance.quote.ticket = { error: err.message }; }
      ctx.rerender({ focus: false });
    },
  };
}
