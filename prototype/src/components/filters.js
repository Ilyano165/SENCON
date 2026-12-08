// Drei Hauptfilter (Wann, Entfernung, Interesse) + „Mehr Filter“ (DIS-02)
import { store, S, category } from '../data/store.js';
import { CATEGORIES } from '../data/seed.js';
import { icon, esc, choice } from './ui.js';
import { openDialog } from './overlay.js';

export const WHEN = [['all', 'Alle Termine'], ['today', 'Heute'], ['tomorrow', 'Morgen'], ['weekend', 'Am Wochenende'], ['thisweek', 'Diese Woche'], ['nextweek', 'Nächste Woche']];
export const DIST = [[2, 'bis 2 km'], [5, 'bis 5 km'], [10, 'bis 10 km'], [25, 'bis 25 km']];

export function moreCount() {
  const m = S().search.more;
  return m.daytime.length + (m.cost !== 'all' ? 1 : 0) + m.access.length + m.effort.length + m.size.length + (m.kind !== 'all' ? 1 : 0);
}

export function filterBar() {
  const s = S().search;
  const whenLabel = WHEN.find(([v]) => v === s.when)[1];
  const intLabel = s.interests.length === 0 ? 'Alle Interessen' : s.interests.length === 1 ? category(s.interests[0]).label : `${s.interests.length} ausgewählt`;
  const mc = moreCount();
  const b = (action, label, value, set, ic) => `<button type="button" class="filter-btn ${set ? 'is-set' : ''}" data-action="${action}" aria-haspopup="dialog">
      <span><span class="filter-btn__label">${label}</span><span class="filter-btn__value">${esc(value)}</span></span>${icon(ic)}</button>`;
  return `<div class="filterbar" role="group" aria-label="Filter">
    ${b('f-when', 'Wann', whenLabel, s.when !== 'all', 'calendar')}
    ${b('f-dist', 'Entfernung', `bis ${s.dist} km`, s.dist !== 10, 'map-pin')}
    ${b('f-int', 'Interesse', intLabel, s.interests.length > 0, 'heart')}
    <button type="button" class="btn btn--secondary" data-action="f-more" aria-haspopup="dialog">${icon('sliders-horizontal')}<span>Mehr Filter${mc ? ` (${mc})` : ''}</span></button>
  </div>`;
}

function radioList(name, options, current) {
  return options.map(([v, l]) => choice({ name, value: v, label: l, radio: true, checked: String(current) === String(v) })).join('');
}

/** Liefert die Filter-Aktionen; nach jeder Änderung wird die Seite neu gezeichnet */
export function filterActions() {
  let ctx;
  const apply = (fn) => { store.update((s) => fn(s.search)); ctx?.rerender(); };
  const raw = {
    'f-when': () => openDialog({
      title: 'Wann haben Sie Zeit?',
      body: `<fieldset style="border:0;padding:0;margin:0"><legend class="sr-only">Zeitraum</legend>${radioList('when', WHEN, S().search.when)}</fieldset>`,
      actions: [{ label: 'Übernehmen', value: 'ok' }],
      onAction: (v, d) => { if (v === 'ok') apply((s) => { s.when = d.querySelector('input[name=when]:checked').value; }); },
    }),
    'f-dist': () => openDialog({
      title: 'Wie weit darf es sein?',
      body: `<p class="muted" style="margin-bottom:16px">Gemessen ab Ihrer Postleitzahl ${esc(S().search.plz || '54321')}.</p>${radioList('dist', DIST, S().search.dist)}`,
      actions: [{ label: 'Übernehmen', value: 'ok' }],
      onAction: (v, d) => { if (v === 'ok') apply((s) => { s.dist = Number(d.querySelector('input[name=dist]:checked').value); }); },
    }),
    'f-int': () => openDialog({
      title: 'Was interessiert Sie?',
      body: `<p class="muted" style="margin-bottom:16px">Mehrere Antworten sind möglich. Ohne Auswahl sehen Sie alles.</p>
        <div class="choice-grid choice-grid--2">${CATEGORIES.map((c) => choice({ name: 'int', value: c.id, label: c.label, checked: S().search.interests.includes(c.id) })).join('')}</div>`,
      actions: [{ label: 'Alle abwählen', value: 'none', variant: 'secondary' }, { label: 'Übernehmen', value: 'ok' }],
      onAction: (v, d) => {
        if (v === 'none') { d.querySelectorAll('input[name=int]').forEach((i) => { i.checked = false; }); return false; }
        if (v === 'ok') apply((s) => { s.interests = [...d.querySelectorAll('input[name=int]:checked')].map((i) => i.value); });
      },
    }),
    'f-more': () => {
      const m = S().search.more;
      const group = (title, inner) => `<fieldset style="border:0;padding:0;margin:0 0 24px"><legend class="field__label" style="font-size:1.125rem">${title}</legend>${inner}</fieldset>`;
      const cb = (name, v, l, list) => choice({ name, value: v, label: l, checked: list.includes(v) });
      openDialog({
        title: 'Mehr Filter',
        body: `
          ${group('Tageszeit', `<div class="choice-grid choice-grid--3">${cb('daytime', 'vormittags', 'Vormittags', m.daytime)}${cb('daytime', 'nachmittags', 'Nachmittags', m.daytime)}${cb('daytime', 'abends', 'Abends', m.daytime)}</div>`)}
          ${group('Kosten', radioList('cost', [['all', 'Alle'], ['free', 'Kostenlos oder Spende'], ['upto10', 'Bis 10 €']], m.cost))}
          ${group('Zugänglichkeit', `<div class="choice-grid choice-grid--2">${cb('access', 'stepfree', 'Stufenlos', m.access)}${cb('access', 'seating', 'Sitzmöglichkeiten', m.access)}${cb('access', 'transit', 'Haltestelle unter 300 m', m.access)}${cb('access', 'wc', 'Toilette', m.access)}</div>`)}
          ${group('Anstrengung', `<div class="choice-grid choice-grid--3">${cb('effort', '1', 'Leicht', m.effort)}${cb('effort', '2', 'Mittel', m.effort)}${cb('effort', '3', 'Anspruchsvoll', m.effort)}</div>`)}
          ${group('Gruppengröße', `<div class="choice-grid choice-grid--3">${cb('size', 'klein', 'Bis 12 Personen', m.size)}${cb('size', 'mittel', 'Bis 20', m.size)}${cb('size', 'gross', 'Mehr als 20', m.size)}</div>`)}
          ${group('Art', radioList('kind', [['all', 'Alle'], ['regular', 'Regelmäßig'], ['once', 'Einmalig']], m.kind))}`,
        actions: [{ label: 'Zurücksetzen', value: 'reset', variant: 'secondary' }, { label: 'Übernehmen', value: 'ok' }],
        onAction: (v, d) => {
          const all = (n) => [...d.querySelectorAll(`input[name=${n}]:checked`)].map((i) => i.value);
          if (v === 'reset') apply((s) => { s.more = { daytime: [], cost: 'all', access: [], effort: [], size: [], kind: 'all' }; });
          if (v === 'ok') apply((s) => { s.more = { daytime: all('daytime'), cost: all('cost')[0], access: all('access'), effort: all('effort'), size: all('size'), kind: all('kind')[0] }; });
        },
      });
    },
    'f-clear': () => apply((s) => { s.when = 'all'; s.dist = 10; s.interests = []; s.more = { daytime: [], cost: 'all', access: [], effort: [], size: [], kind: 'all' }; }),
    'f-dist-wider': () => apply((s) => { s.dist = s.dist < 10 ? 10 : 25; }),
    'f-when-all': () => apply((s) => { s.when = 'all'; }),
    'f-sort': (el) => apply((s) => { s.sort = el.value; }),
  };
  return Object.fromEntries(Object.entries(raw).map(([k, f]) => [k, (el, e, c) => { ctx = c; return f(el, e, c); }]));
}
