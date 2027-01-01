// Team: Pilot-Zugänge (Phase 16). Echte Serverfunktion (GET/POST /api/team/pilot…): Testpersonen per E-Mail-Adresse
// einladen, Einladungen widerrufen, Stand sehen. Ohne Einladung (oder Eintrag in CIRUNO_PILOT_ALLOWLIST) entsteht kein Konto.
import { btn, esc, alertBox, badge, field } from '../../components/ui.js';
import { toast, confirmDialog } from '../../components/overlay.js';
import { api } from '../../data/api.js';

const state = { data: null, loading: false, form: { values: { days: '14' }, errors: {} }, busy: false };
const TONE = { open: 'info', used: 'success', revoked: 'outline', expired: 'warning' };
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }) : '–');

function load(ctx) {
  state.loading = true;
  api('/api/team/pilot').then((d) => { state.data = d; }).catch((e) => { state.data = { error: e.message }; })
    .finally(() => { state.loading = false; ctx.rerender({ focus: false }); });
}

function modeBox(d) {
  if (d.operation !== 'pilot') return alertBox('Öffentlicher Betrieb', 'CIRUNO läuft nicht im Pilotbetrieb – jede Person kann ein Konto anlegen. Einladungen haben hier keine Wirkung.', 'warning');
  if (d.openRegistration) return alertBox('Entwicklungsumgebung: Registrierung offen', 'Ohne CIRUNO_PILOT_ALLOWLIST ist die Registrierung nur lokal offen. Im Betrieb startet CIRUNO so nicht; dort gilt immer: nur mit Einladung oder Listeneintrag.', 'warning');
  return alertBox('Pilotbetrieb: Registrierung nur mit Einladung', `Neue Konten entstehen nur für eingeladene Adressen${d.allowlist ? ` oder ${d.allowlist} feste Einträge der Betriebskonfiguration` : ''}. Bestehende Konten melden sich normal an.`, 'success');
}

export const teamPilot = {
  area: 'team',
  title: 'Pilot-Zugänge',
  render() {
    const head = `<div class="page-head"><h1>Pilot-Zugänge</h1><p class="muted mt-2" style="max-width:68ch">Hier laden Sie Testpersonen zum begleiteten Pilot ein. Eine Einladung gilt für genau eine E-Mail-Adresse, ist befristet, nur einmal verwendbar und lässt sich widerrufen, solange sie nicht angenommen ist. Teilnehmen dürfen im Pilot nur Volljährige.</p></div>`;
    const d = state.data;
    if (!d) return `${head}<p class="muted mt-4" role="status">Wird geladen …</p>`;
    if (d.error) return `${head}${alertBox('Konnte nicht geladen werden', esc(d.error), 'danger')}<div class="mt-4">${btn('Noch einmal versuchen', { action: 'pilot-reload', variant: 'secondary' })}</div>`;
    const v = state.form.values; const e = state.form.errors;
    const mailHint = d.mailMode === 'dev' ? 'Entwicklungsumgebung: Die Einladungs-E-Mail landet nur in der lokalen Ablage, sie wird nicht verschickt.'
      : d.mailConfigured ? 'Die Person bekommt eine E-Mail mit dem Hinweis, sich mit dieser Adresse zu registrieren.' : 'Es ist kein E-Mail-Versand eingerichtet: Bitte informieren Sie die Person selbst (Telefon, persönlich).';
    const rows = d.invites;
    return `${head}
      ${modeBox(d)}
      <div class="kpi-grid mt-6">${[['Offen', d.counts.open], ['Angenommen', d.counts.used], ['Abgelaufen', d.counts.expired], ['Widerrufen', d.counts.revoked]].map(([l, n]) => `<div class="card kpi"><span class="kpi__label">${l}</span><span class="kpi__value">${n}</span></div>`).join('')}</div>
      <form class="card card--pad mt-8" data-submit="pilot-invite" novalidate>
        <h2 style="font-size:1.25rem">Testperson einladen</h2>
        <div class="stack-sm mt-4">
          ${field({ id: 'email', label: 'E-Mail-Adresse der Testperson', type: 'email', value: v.email || '', error: e.email, attrs: 'autocomplete="off" required' })}
          ${field({ id: 'days', label: 'Gültig für (Tage)', type: 'number', value: v.days || '14', error: e.days, hint: `1 bis ${d.maxDays} Tage`, attrs: `min="1" max="${d.maxDays}" inputmode="numeric"` })}
          ${field({ id: 'note', label: 'Notiz für das Team', value: v.note || '', optional: true, hint: 'z. B. „Gruppe Seniorentreff“. Keine Gesundheits- oder anderen sensiblen Angaben.', attrs: 'maxlength="120"' })}
        </div>
        <p class="small muted mt-4">${esc(mailHint)}</p>
        <div class="mt-6">${btn(state.busy ? 'Wird angelegt …' : 'Einladung anlegen', { type: 'submit', icon: 'mail', attrs: state.busy ? 'disabled aria-busy="true"' : '' })}</div>
      </form>
      <section class="mt-8"><h2 style="font-size:1.25rem">Einladungen</h2>
        ${rows.length ? `<div class="table-wrap mt-4"><table class="table" data-testid="pilot-invites"><caption class="sr-only">Pilot-Einladungen, neueste zuerst</caption>
          <thead><tr><th scope="col">E-Mail-Adresse</th><th scope="col">Status</th><th scope="col">Gültig bis</th><th scope="col">Notiz</th><th scope="col"><span class="sr-only">Aktion</span></th></tr></thead>
          <tbody>${rows.map((r) => `<tr data-invite="${esc(r.id)}"><td>${esc(r.email)}</td><td>${badge(r.statusLabel, TONE[r.status])}${r.status === 'used' ? `<div class="small muted">am ${day(r.usedAt)}</div>` : ''}</td><td>${day(r.expiresAt)}</td><td>${esc(r.note || '')}</td>
            <td>${r.status === 'open' ? btn('Widerrufen', { action: 'pilot-revoke', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(r.id)}" data-email="${esc(r.email)}"` }) : ''}</td></tr>`).join('')}</tbody></table></div>`
          : '<p class="muted mt-2">Noch keine Einladungen.</p>'}
      </section>`;
  },
  mount(root, p, q, ctx) { if (!state.data && !state.loading) load(ctx); },
  submit: {
    async 'pilot-invite'(form, data, ctx) {
      if (state.busy) return;
      state.form = { values: data, errors: {} }; state.busy = true; ctx.rerender({ focus: false });
      try {
        const r = await api('/api/team/pilot/invites', { method: 'POST', body: { email: data.email, days: Number(data.days), note: data.note } });
        state.form = { values: { days: data.days }, errors: {} };
        // Nur bestätigter Versand wird als „verschickt“ gemeldet
        toast(!r.mail.attempted ? 'Einladung angelegt. Bitte informieren Sie die Person selbst.'
          : r.mail.ok ? (state.data?.mailMode === 'dev' ? 'Einladung angelegt (Entwicklungsumgebung: E-Mail nur lokal abgelegt).' : 'Einladung angelegt und E-Mail verschickt.')
            : 'Einladung angelegt, aber die E-Mail konnte nicht verschickt werden. Bitte informieren Sie die Person selbst.', r.mail.attempted && !r.mail.ok ? 'circle-alert' : 'check-circle-2');
        state.data = null; load(ctx);
      } catch (err) { state.form.errors = err.fields || {}; if (!Object.keys(err.fields || {}).length) toast(err.message, 'circle-alert'); }
      state.busy = false; ctx.rerender({ focus: false });
    },
  },
  actions: {
    'pilot-reload': (el, e, ctx) => { state.data = null; ctx.rerender({ focus: false }); load(ctx); },
    'pilot-revoke': async (el, e, ctx) => {
      if (!await confirmDialog({ title: 'Einladung widerrufen?', text: `${el.dataset.email} kann danach kein Konto mehr anlegen. Sie können später eine neue Einladung anlegen.`, confirm: 'Widerrufen', danger: true })) return;
      try { await api(`/api/team/pilot/invites/${encodeURIComponent(el.dataset.id)}/revoke`, { method: 'POST' }); toast('Einladung widerrufen.'); }
      catch (err) { toast(err.message, 'circle-alert'); }
      state.data = null; load(ctx);
    },
  },
};
