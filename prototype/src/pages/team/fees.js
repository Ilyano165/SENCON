// Team: Plattformgebühren je Art des Vorgangs. Versioniert – eine neue Regel beendet die alte, nichts wird
// überschrieben oder gelöscht. Zahlungen sind noch nicht freigeschaltet; die Regeln gelten erst mit dem Start.
import { icon, btn, esc, field, alertBox, badge } from '../../components/ui.js';
import { toast } from '../../components/overlay.js';
import { api } from '../../data/api.js';
import { reasonDialog } from './moderation.js';

const state = { data: null, form: { errors: {}, values: null }, loading: false };
const fmtTs = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
const toBp = (v) => (v === '' || v === undefined ? '' : Math.round(Number(String(v).replace(',', '.')) * 100));
const toCents = (v) => (v === '' || v === undefined ? '' : Math.round(Number(String(v).replace(/\./g, '').replace(',', '.')) * 100));

function ruleForm(d) {
  const e = state.form.errors; const v = state.form.values || { txType: 'ticket', percent: '', fixed: '', min: '', max: '', payer: 'recipient', note: '' };
  const opt = (map, cur) => Object.entries(map).map(([k, l]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const err = (k) => (e[k] ? `<p class="field__error">${icon('circle-alert')}<span>${esc(e[k])}</span></p>` : '');
  return `<form class="card card--pad" data-submit="fee-save" novalidate><h2 style="font-size:1.2rem">Neue Regel festlegen</h2>
    <p class="muted mt-2" style="max-width:62ch">Gilt sofort für die gewählte Art und ersetzt die bisherige Regel. Die bisherige bleibt im Verlauf.</p>
    ${Object.keys(e).length ? `<div class="mt-2">${alertBox('Bitte prüfen Sie die markierten Angaben', '', 'danger')}</div>` : ''}
    <div class="stack mt-4">
      <div class="field ${e.txType ? 'field--error' : ''}"><label class="field__label" for="txType">Art des Vorgangs</label><select class="select" id="txType" name="txType">${opt(d.types, v.txType)}</select>${err('txType')}</div>
      <div class="inline-fields">
        ${field({ id: 'percent', label: 'Prozent', optional: true, value: v.percent, error: e.percentBp, hint: 'z. B. 2,5', attrs: 'inputmode="decimal"' })}
        ${field({ id: 'fixed', label: 'Fester Betrag in €', optional: true, value: v.fixed, error: e.fixedCents, hint: 'z. B. 0,30', attrs: 'inputmode="decimal"' })}
      </div>
      <div class="inline-fields">
        ${field({ id: 'min', label: 'Mindestens (€)', optional: true, value: v.min, error: e.minCents, attrs: 'inputmode="decimal"' })}
        ${field({ id: 'max', label: 'Höchstens (€)', optional: true, value: v.max, error: e.maxCents, attrs: 'inputmode="decimal"' })}
      </div>
      <div class="field ${e.payer ? 'field--error' : ''}"><label class="field__label" for="payer">Wer trägt die Gebühr?</label><select class="select" id="payer" name="payer">${opt(d.payers, v.payer)}</select>${err('payer')}</div>
      ${field({ id: 'note', label: 'Begründung (intern)', textarea: true, rows: 2, value: v.note, error: e.note, hint: 'Warum gilt diese Regel? Mindestens 10 Zeichen.', attrs: 'maxlength="500"' })}
    </div>
    <div class="btn-row mt-4">${btn('Regel festlegen', { type: 'submit', icon: 'check' })}</div></form>`;
}

export const fees = {
  area: 'team',
  title: 'Gebühren',
  render() {
    const head = `<div class="page-head"><h1>Plattformgebühren</h1><p class="muted mt-2" style="max-width:68ch">Hier legt das CIRUNO-Team fest, was CIRUNO an Vorgängen verdient. Die geltenden Regeln sind öffentlich einsehbar. Berechnet wird immer auf dem Server, in ganzen Cent.</p></div>`;
    const d = state.data;
    if (!d) return `${head}<p class="muted mt-4" role="status">Wird geladen …</p>`;
    if (d.error) return `${head}${alertBox('Konnte nicht geladen werden', esc(d.error), 'danger')}<div class="mt-4">${btn('Noch einmal versuchen', { action: 'fee-reload', variant: 'secondary' })}</div>`;
    return `${head}
      ${!d.paymentsEnabled ? `<div class="mb-4">${alertBox('Zahlungen sind noch nicht freigeschaltet', 'Es wird nichts abgerechnet. Höhe und Träger der Gebühr sind eine offene Geschäftsentscheidung (P-04); vor dem Start braucht es außerdem die rechtliche und steuerliche Prüfung.', 'warning', 'wallet')}</div>` : ''}
      <section><h2 style="font-size:1.25rem">Geltende Regeln</h2>
        <div class="card mt-4">${d.current.map((r) => `<div class="request-row"><div><p style="margin:0"><strong>${esc(r.label)}</strong> ${r.active ? badge('gilt', 'success') : badge('keine Gebühr festgelegt', '')}</p>
          <p class="small muted" style="margin:4px 0 0">${r.active ? `${esc(r.description)} · ${esc(r.payerLabel)} · seit ${fmtTs(r.validFrom)}` : 'Vorgänge dieser Art wären derzeit gebührenfrei.'}</p></div>
          ${r.active ? btn('Beenden', { action: 'fee-end', size: 'sm', variant: 'ghost', attrs: `data-type="${r.txType}" data-name="${esc(r.label)}"` }) : ''}</div>`).join('')}</div></section>
      <div class="mt-8">${ruleForm(d)}</div>
      <section class="mt-8"><h2 style="font-size:1.25rem">Verlauf</h2>
        ${d.history.length ? `<ol class="history mt-4">${d.history.map((h) => `<li class="history__item"><p class="history__title"><strong>${esc(h.label)}: ${esc(h.description)}</strong> · ${esc(h.payerLabel)}</p>
          <p class="history__reason small">${fmtTs(h.validFrom)} bis ${h.validUntil ? fmtTs(h.validUntil) : 'heute'} · festgelegt von ${esc(h.createdBy || '–')}: „${esc(h.note)}“${h.endNote ? ` · beendet von ${esc(h.endedBy || '–')}: „${esc(h.endNote)}“` : ''}</p></li>`).join('')}</ol>` : '<p class="muted mt-2">Noch keine Regeln festgelegt.</p>'}</section>`;
  },
  mount(root, p, q, ctx) {
    if (state.data || state.loading) return;
    state.loading = true;
    api('/api/team/fees').then((d) => { state.data = d; }).catch((e) => { state.data = { error: e.message }; }).finally(() => { state.loading = false; ctx.rerender({ focus: false }); });
  },
  actions: {
    'fee-reload': (el, e, ctx) => { state.data = null; ctx.rerender({ focus: false }); },
    'fee-end': (el, e, ctx) => {
      reasonDialog({
        title: `Gebühr für ${esc(el.dataset.name)} beenden?`, text: 'Vorgänge dieser Art sind danach gebührenfrei, bis eine neue Regel festgelegt wird.', confirm: 'Beenden', danger: true,
        run: (reason) => api(`/api/team/fees/${el.dataset.type}/end`, { method: 'POST', body: { reason } }).then(() => { toast('Regel beendet.'); state.data = null; ctx.rerender({ focus: false }); }),
      });
    },
  },
  submit: {
    async 'fee-save'(form, data, ctx) {
      state.form.values = data; state.form.errors = {};
      const body = { txType: data.txType, percentBp: toBp(data.percent), fixedCents: toCents(data.fixed), minCents: toCents(data.min), maxCents: toCents(data.max), payer: data.payer, note: data.note };
      try {
        await api('/api/team/fees', { method: 'POST', body });
        state.form = { errors: {}, values: null }; state.data = null; toast('Die Regel gilt jetzt.');
      } catch (err) { state.form.errors = err.fields || {}; if (!Object.keys(err.fields || {}).length) toast(err.message, 'circle-alert'); }
      ctx.rerender({ focus: false });
    },
  },
};
