// Aktivitätsübersicht mit Filtern und Sortierung (UF-03, DIS-01–05)
import { store, S, search, category } from '../../data/store.js';
import { icon, btn, esc, skeletonCards, viewSwitch } from '../../components/ui.js';
import { activityCard } from '../../components/activity.js';
import { filterBar, filterActions, WHEN } from '../../components/filters.js';
import { emptyResults } from './home.js';
import { openDialog } from '../../components/overlay.js';
import { field } from '../../components/ui.js';

export default {
  area: 'person',
  title: 'Aktivitäten entdecken',
  render(params, query) {
    const s = S().search;
    const results = search();
    const chips = [];
    if (s.when !== 'all') chips.push(['when', WHEN.find(([v]) => v === s.when)[1]]);
    if (s.dist !== 10) chips.push(['dist', `bis ${s.dist} km`]);
    s.interests.forEach((i) => chips.push([`int:${i}`, category(i).label]));
    const m = s.more;
    m.daytime.forEach((d) => chips.push([`daytime:${d}`, d[0].toUpperCase() + d.slice(1)]));
    if (m.cost !== 'all') chips.push(['cost', m.cost === 'free' ? 'Kostenlos oder Spende' : 'Bis 10 €']);
    m.access.forEach((a) => chips.push([`access:${a}`, { stepfree: 'Stufenlos', seating: 'Sitzmöglichkeiten', transit: 'Haltestelle < 300 m', wc: 'Toilette' }[a]]));
    m.effort.forEach((e) => chips.push([`effort:${e}`, ['', 'Leicht', 'Mittel', 'Anspruchsvoll'][e]]));
    m.size.forEach((z) => chips.push([`size:${z}`, { klein: 'Bis 12 Personen', mittel: 'Bis 20 Personen', gross: 'Mehr als 20' }[z]]));
    if (m.kind !== 'all') chips.push(['kind', m.kind === 'regular' ? 'Regelmäßig' : 'Einmalig']);
    const ua = S().user?.access || [];

    return `<div class="page">
      ${viewSwitch('Was möchten Sie entdecken?', [['Gruppen für Neue', '#/entdecken', true], ['Veranstaltungen', '#/veranstaltungen', false], ['Vor Ort', '#/vor-ort', false]])}
      <div class="page-head">
        <h1>Aktivitäten entdecken</h1>
        <p class="muted mt-2 row">${icon('map-pin', 'icon--sm')}<span>Rund um ${esc(s.plz || '54321')} (Musterstadt)</span><button class="link-btn" type="button" data-action="change-plz">Ändern</button></p>
      </div>
      ${filterBar()}
      ${chips.length ? `<div class="active-filters"><span class="small muted">Aktive Filter:</span>${chips.map(([k, l]) => `<button type="button" class="chip" data-action="remove-filter" data-key="${k}" aria-label="Filter ${esc(l)} entfernen">${esc(l)} ${icon('x')}</button>`).join('')}<button type="button" class="link-btn" data-action="f-clear">Alle entfernen</button></div>` : ''}
      ${ua.length ? `<p class="small muted mt-4 row">${icon('accessibility', 'icon--sm')}Ihre Vorlieben werden berücksichtigt: ${ua.map((a) => ({ stepfree: 'stufenlos', seating: 'Sitzmöglichkeiten', transit: 'gut mit Bus und Bahn' }[a])).join(', ')}. <a href="#/vorlieben">Ändern</a></p>` : ''}
      <div class="results-head">
        <p role="status"><strong>${results.length}</strong> ${results.length === 1 ? 'Aktivität' : 'Aktivitäten'}</p>
        <label class="row small"><span style="font-weight:700">Sortieren:</span>
          <select class="select" data-change="f-sort" aria-label="Sortierung">
            <option value="match" ${s.sort === 'match' ? 'selected' : ''}>Passt am besten</option>
            <option value="date" ${s.sort === 'date' ? 'selected' : ''}>Nächster Termin zuerst</option>
            <option value="distance" ${s.sort === 'distance' ? 'selected' : ''}>Am nächsten zuerst</option>
          </select></label>
      </div>
      <div id="results">${query.laden ? skeletonCards(6) : results.length ? `<div class="grid-3">${results.map((r) => activityCard(r.act, r.occ)).join('')}</div>` : emptyResults()}</div>
      <p class="small muted mt-8">Die Reihenfolge „Passt am besten“ richtet sich nach Ihren Interessen, der Entfernung und Ihren Zeiten. Niemand kann sich einen besseren Platz kaufen.</p>
    </div>`;
  },
  mount(root, params, query, ctx) {
    if (query.laden) setTimeout(() => { history.replaceState(null, '', '#/entdecken'); ctx.rerender(); }, 700);
  },
  actions: {
    ...filterActions(),
    'remove-filter': (el, e, ctx) => {
      const [k, v] = el.dataset.key.split(':');
      store.update((st) => {
        const s = st.search;
        if (k === 'when') s.when = 'all';
        else if (k === 'dist') s.dist = 10;
        else if (k === 'int') s.interests = s.interests.filter((x) => x !== v);
        else if (k === 'cost') s.more.cost = 'all';
        else if (k === 'kind') s.more.kind = 'all';
        else s.more[k] = s.more[k].filter((x) => x !== v);
      });
      ctx.rerender();
    },
    'change-plz': (el, e, ctx) => openDialog({
      title: 'Postleitzahl ändern',
      body: `<form id="plz2" novalidate>${field({ id: 'plz-new', label: 'Postleitzahl', value: S().search.plz, attrs: 'inputmode="numeric" maxlength="5" autocomplete="postal-code"' })}</form><p class="small muted mt-4">Im Prototyp gibt es nur Beispieldaten für Musterstadt (54321–54329).</p>`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Übernehmen', value: 'ok' }],
      onAction: (v, d) => {
        const val = d.querySelector('#plz-new').value.trim();
        if (!/^\d{5}$/.test(val)) {
          const f = d.querySelector('[data-field="plz-new"]');
          if (!f.querySelector('.field__error')) { f.classList.add('field--error'); f.insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>Bitte fünf Ziffern eingeben.</span></p>`); }
          return false;
        }
        store.update((s) => { s.search.plz = val; });
        history.replaceState(null, '', '#/entdecken?laden=1');
        ctx.rerender();
      },
    }),
  },
};
