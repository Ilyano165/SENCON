// Startseite (UF-03, DIS-01)
import { store, S, search } from '../../data/store.js';
import { icon, btn, photo, field, alertBox } from '../../components/ui.js';
import { activityCard } from '../../components/activity.js';
import { filterBar, filterActions } from '../../components/filters.js';
import { CITY } from '../../data/seed.js';

export default {
  area: 'person',
  title: 'Gruppen in Ihrer Nähe',
  render(params, query) {
    const s = S().search;
    const results = search();
    const plzError = query.plzfehler;
    return `
    <section class="hero"><div class="page hero__grid">
      <div>
        <p class="eyebrow">${CITY} · kostenlos · ohne Werbung</p>
        <h1 class="mt-4">Gruppen in Ihrer Nähe, die sich auf Neue <em>freuen</em>.</h1>
        <p class="lead">Spazieren, singen, gärtnern oder Schach spielen: Sie sehen vorher genau, was Sie erwartet. Und beim ersten Mal holt Sie jemand am Treffpunkt ab.</p>
        <form class="plz-form" data-submit="plz" novalidate>
          ${field({ id: 'plz', label: 'Wo wohnen Sie?', hint: 'Ihre Postleitzahl genügt. Wir speichern sie nur, wenn Sie sich anmelden.', value: s.plz, error: plzError === 'format' ? 'Bitte geben Sie eine fünfstellige Postleitzahl ein, zum Beispiel 54321.' : '', attrs: 'inputmode="numeric" autocomplete="postal-code" maxlength="5" placeholder="z. B. 54321"' })}
          <div class="btn-row mt-4">${btn('Aktivitäten zeigen', { type: 'submit', iconRight: 'arrow-right' })}<a class="link-btn" href="#/entdecken">Ohne Postleitzahl stöbern</a></div>
          ${plzError === 'region' ? `<div class="mt-4">${alertBox('Noch nicht in Ihrer Region', 'SENCON startet zuerst in Musterstadt (Postleitzahlen 54321 bis 54329). Im Prototyp zeigen wir Ihnen die Beispiele aus Musterstadt.', 'info')}</div>` : ''}
        </form>
      </div>
      <div class="hero__visual" aria-hidden="true">
        <div class="tall">${photo('wald', '', 'center 55%')}</div>
        <div class="wide">${photo('kaffee', '')}</div>
        <div class="wide">${photo('setzlinge', '')}</div>
        <div class="hero__note"><span class="avatar avatar--sm">G</span><span><strong>Gerd erwartet Sie um 9:50 Uhr</strong><br>am Kiosk. Er weiß, dass Sie zum ersten Mal kommen.</span></div>
      </div>
    </div></section>

    <div class="page">
      <div class="promise">
        <span class="promise__icon" aria-hidden="true">${icon('hand-heart', 'icon--lg')}</span>
        <div><strong>Überall hier werden Neue erwartet und am Treffpunkt abgeholt.</strong>
        <span class="muted">Jede Gruppe auf SENCON hat eine Ansprechperson und eine Vertretung, die Sie beim ersten Besuch begrüßen.</span></div>
      </div>
    </div>

    <section class="section--lg"><div class="page" id="entdecken-vorschau">
      <div class="section-head"><div><h2>Diese Woche und bald in Ihrer Nähe</h2><p class="muted mt-2">${results.length} ${results.length === 1 ? 'Aktivität passt' : 'Aktivitäten passen'} zu Ihrer Auswahl.</p></div></div>
      ${filterBar()}
      <div class="grid-3 mt-6">${results.slice(0, 6).map((r) => activityCard(r.act, r.occ)).join('') || ''}</div>
      ${results.length === 0 ? `<div class="mt-6">${emptyResults()}</div>` : ''}
      ${results.length > 6 ? `<div class="center mt-8">${btn(`Alle ${results.length} Aktivitäten ansehen`, { href: '#/entdecken', variant: 'secondary', iconRight: 'arrow-right', size: 'lg' })}</div>` : ''}
    </div></section>

    <section class="section"><div class="page">
      <h2>So einfach geht es</h2>
      <ol class="how mt-6">
        <li><h3>Finden und verstehen</h3><p class="muted">Jede Aktivität beantwortet dieselben Fragen: Was passiert, wie anstrengend ist es, was kostet es, wer begrüßt mich?</p></li>
        <li><h3>Mit wenigen Angaben anmelden</h3><p class="muted">Vorname, E-Mail oder Handynummer und Postleitzahl. Kein Passwort, keine Werbung.</p></li>
        <li><h3>Abgeholt werden</h3><p class="muted">Beim ersten Mal wartet jemand 10 Minuten vor Beginn am Treffpunkt auf Sie. Danach entscheiden Sie, ob Sie wiederkommen.</p></li>
      </ol>
      <p class="mt-6"><a href="#/so-funktionierts">Mehr dazu, wie SENCON funktioniert</a></p>
    </div></section>

    <section class="section"><div class="page">
      <div class="card card--pad row row--between">
        <div style="max-width:620px"><h2 style="font-size:1.5rem">Sie leiten einen Verein oder eine Gruppe?</h2><p class="muted mt-2">Tragen Sie Ihre Termine einmal ein, holen Sie Neue am Treffpunkt ab, und bestätigen Sie am Vortag mit einem Klick, wer abholt. Kostenlos.</p></div>
        ${btn('Zum Bereich für Gruppen', { href: '#/anbieter', variant: 'secondary', iconRight: 'arrow-right' })}
      </div>
    </div></section>`;
  },
  submit: {
    plz(form, data, ctx) {
      const plz = (data.plz || '').trim();
      if (!/^\d{5}$/.test(plz)) { ctx.go('#/?plzfehler=format'); setTimeout(() => document.getElementById('plz')?.focus(), 0); return; }
      store.update((s) => { s.search.plz = plz; });
      if (!/^5432\d$/.test(plz)) { ctx.go('#/?plzfehler=region'); return; }
      ctx.go('#/entdecken');
    },
  },
  actions: filterActions(),
};

export function emptyResults() {
  const s = S().search;
  const wider = s.dist < 25;
  return `<div class="empty"><div class="empty__icon">${icon('search', 'icon--lg')}</div>
    <p class="empty__title">Dafür haben wir gerade nichts gefunden</p>
    <p class="empty__text">${s.interests.length ? 'Zu diesem Interesse gibt es in Ihrer Nähe noch keine Gruppe. ' : ''}Versuchen Sie einen größeren Umkreis oder einen anderen Zeitraum.</p>
    <div class="btn-row" style="justify-content:center">${wider ? btn(`Auf ${s.dist < 10 ? 10 : 25} km erweitern`, { action: 'f-dist-wider' }) : ''}${s.when !== 'all' ? btn('Alle Termine zeigen', { action: 'f-when-all', variant: 'secondary' }) : ''}${btn('Alle Filter zurücksetzen', { action: 'f-clear', variant: 'ghost' })}</div></div>`;
}
