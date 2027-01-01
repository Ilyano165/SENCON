// Team: Betriebsübersicht (Phase 14). Zeigt die gemeinsame Messung ALLER Serverinstanzen aus der Datenbank
// (GET /api/team/ops → shared) – nur Zählwerte und Zeiten je Routen-Muster, keine Personen, IDs oder Inhalte.
import { btn, esc, alertBox, badge } from '../../components/ui.js';
import { api } from '../../data/api.js';

const state = { data: null, loading: false, hours: 24 };
const nf = (n) => Number(n || 0).toLocaleString('de-DE');
const WINDOWS = [[1, '1 Stunde'], [24, '24 Stunden'], [168, '7 Tage']];
// Verständliche Namen für die wichtigsten Zähler (alle übrigen erscheinen unter „Weitere Zähler“)
const KEY_COUNTERS = [
  ['tickets.order_confirmed', 'Ticketbestellungen abgeschlossen'],
  ['tickets.order_released', 'Bestellungen abgebrochen'],
  ['tickets.reservation_expired', 'Reservierungen abgelaufen'],
  ['tickets.scan.admitted', 'Einlass erfolgreich'],
  ['tickets.scan.already_used', 'Doppelte Scanversuche'],
  ['tickets.transfer.accepted', 'Weitergaben angenommen'],
  ['db.unavailable', 'Datenbank nicht erreichbar (Anfragen)'],
  ['notify.failed', 'Benachrichtigungen fehlgeschlagen'],
];

function load(ctx) {
  state.loading = true;
  api(`/api/team/ops?hours=${state.hours}`).then((d) => { state.data = d; }).catch((e) => { state.data = { error: e.message }; })
    .finally(() => { state.loading = false; ctx.rerender({ focus: false }); });
}

export const teamOps = {
  area: 'team',
  title: 'Betrieb',
  render() {
    const head = `<div class="page-head"><h1>Betrieb</h1><p class="muted mt-2" style="max-width:68ch">Gemeinsame Messung aller Serverinstanzen: Anfragen, Fehler, Antwortzeiten, Tickets und Einlass. Gespeichert werden nur Zählwerte je Funktion – keine Personen, keine Kennungen, keine Inhalte.</p></div>`;
    const d = state.data;
    if (!d) return `${head}<p class="muted mt-4" role="status">Wird geladen …</p>`;
    if (d.error) return `${head}${alertBox('Konnte nicht geladen werden', esc(d.error), 'danger')}<div class="mt-4">${btn('Noch einmal versuchen', { action: 'ops-reload', variant: 'secondary' })}</div>`;
    const sh = d.shared;
    const failed = Object.entries(sh.counters).filter(([k]) => k.startsWith('tickets.order_failed.') || k.startsWith('tickets.transfer.failed')).reduce((a, [, n]) => a + n, 0);
    const errState = sh.errorRatePct >= 2 ? ['danger', 'Auffällig'] : sh.errorRatePct > 0 ? ['warning', 'Einzelne Fehler'] : ['success', 'Unauffällig'];
    const tiles = [
      ['Anfragen', nf(sh.requests), ''],
      ['Serverfehler', `${nf(sh.errors5xx)} (${String(sh.errorRatePct).replace('.', ',')} %)`, badge(errState[1], errState[0])],
      ['Datenbank', d.database ? 'erreichbar' : 'unbekannt', badge(d.database ? 'ok' : 'prüfen', d.database ? 'success' : 'warning')],
      ['Datenbankschutz (RLS)', d.rls?.enforced ? 'wirksam' : 'nicht wirksam', badge(d.rls?.hardened ? 'gehärtet' : 'nur Entwicklung', d.rls?.hardened ? 'success' : 'warning')],
    ];
    const routes = Object.entries(sh.routes).sort((a, b) => b[1].p95Ms - a[1].p95Ms).slice(0, 12);
    const others = Object.entries(sh.counters).filter(([k]) => !KEY_COUNTERS.some(([c]) => c === k)).sort();
    return `${head}
      <div class="btn-row" role="group" aria-label="Zeitraum">${WINDOWS.map(([h, l]) => btn(l, { action: 'ops-window', size: 'sm', variant: state.hours === h ? 'primary' : 'secondary', attrs: `data-hours="${h}" aria-pressed="${state.hours === h}"` })).join('')}
        ${btn('Aktualisieren', { action: 'ops-reload', size: 'sm', variant: 'ghost', icon: 'refresh-cw' })}</div>
      <div class="kpi-grid kpi-grid--ops mt-4">${tiles.map(([l, v, b]) => `<div class="card kpi"><span class="kpi__label">${esc(l)}</span><span class="kpi__value">${esc(v)}</span>${b ? `<div class="mt-2">${b}</div>` : ''}</div>`).join('')}</div>
      <section class="mt-8"><h2 style="font-size:1.25rem">Tickets und Einlass</h2>
        <div class="card card--pad mt-4"><dl class="ops-list">${KEY_COUNTERS.map(([k, l]) => `<div class="ops-list__row"><dt>${esc(l)}</dt><dd>${nf(sh.counters[k])}</dd></div>`).join('')}
          <div class="ops-list__row"><dt>Fehlgeschlagene Bestellungen und Weitergaben</dt><dd>${nf(failed)}</dd></div></dl></div></section>
      <section class="mt-8"><h2 style="font-size:1.25rem">Langsamste Funktionen</h2>
        ${routes.length ? `<div class="table-wrap mt-4"><table class="table"><caption class="sr-only">Antwortzeiten je Funktion im gewählten Zeitraum</caption>
          <thead><tr><th scope="col">Funktion</th><th scope="col">Aufrufe</th><th scope="col">Fehler</th><th scope="col">Median</th><th scope="col">95 %</th><th scope="col">Höchstwert</th></tr></thead>
          <tbody>${routes.map(([k, r]) => `<tr><td><code>${esc(k)}</code></td><td>${nf(r.count)}</td><td>${r.errors5xx ? badge(nf(r.errors5xx), 'danger') : '0'}</td><td>${nf(r.p50Ms)} ms</td><td>${nf(r.p95Ms)} ms</td><td>${nf(r.maxMs)} ms</td></tr>`).join('')}</tbody></table></div>`
          : '<p class="muted mt-2">Im gewählten Zeitraum noch keine Messwerte.</p>'}</section>
      ${others.length ? `<details class="mt-8"><summary>Weitere Zähler (${others.length})</summary><ul class="small mt-2">${others.map(([k, n]) => `<li><code>${esc(k)}</code>: ${nf(n)}</li>`).join('')}</ul></details>` : ''}
      <p class="small muted mt-8">${esc(sh.note)} Aufbewahrung: 5-Minuten-Werte 2 Tage, danach Tagessummen 400 Tage. Stand: ${new Date(d.at).toLocaleString('de-DE')}.</p>`;
  },
  mount(root, p, q, ctx) { if (!state.data && !state.loading) load(ctx); },
  actions: {
    'ops-reload': (el, e, ctx) => { state.data = null; ctx.rerender({ focus: false }); load(ctx); },
    'ops-window': (el, e, ctx) => { state.hours = Number(el.dataset.hours); state.data = null; ctx.rerender({ focus: false }); load(ctx); },
  },
};
