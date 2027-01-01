// Aktivitätsdetailseite mit Erwartungskarte (UF-04, ACT-01–10)
import { store, S, activity, occList, isFull, counts, activeRegFor, similar, provider, contact, category, welcomeConfirmed } from '../../data/store.js';
import { icon, btn, esc, badge, photo, empty, choice, field } from '../../components/ui.js';
import { glance, expectationCard, welcomeBlock, providerLine, activityCard, seatsInfo, costLabel } from '../../components/activity.js';
import { longDate, shortDate, numDate, relativeDay } from '../../data/dates.js';
import { PHOTOS } from '../../data/seed.js';
import { openDialog, toast } from '../../components/overlay.js';
import { api } from '../../data/api.js';

function selected(act, query) {
  const occs = occList(act, 6);
  return occs.find((o) => o.date === query.termin) || occs.find((o) => !isFull(act, o.date)) || occs[0];
}

export default {
  area: 'person',
  title: (p) => activity(p.id)?.title || 'Aktivität',
  render(params, query) {
    const act = activity(params.id);
    if (!act || !welcomeConfirmed(act)) return `<div class="page section">${empty({ h1: true, ic: 'calendar', title: 'Diese Aktivität ist derzeit nicht verfügbar', text: 'Sie wurde beendet, vorübergehend ausgesetzt oder ist derzeit nicht aktuell bestätigt.', action: btn('Andere Aktivitäten entdecken', { href: '#/entdecken' }) })}</div>`;
    const occ = selected(act, query);
    const occs = occList(act, 6);
    const c = counts(act, occ.date);
    const mine = activeRegFor(occ.id);
    const full = isFull(act, occ.date);
    const saved = S().saved.includes(act.id);
    const watching = (S().watch || []).includes(occ.id);
    const cp = contact(act.contact);

    const cta = mine
      ? `<a class="btn btn--block" href="#/termin/${mine.id}">${icon('check-circle-2')}<span>Sie sind angemeldet</span></a>`
      : full
        ? (watching ? `<p class="alert alert--info">${icon('bell')}<span>Auf diesem Gerät vorgemerkt. Eine automatische Nachricht bei freiem Platz gibt es noch nicht – bitte schauen Sie später wieder vorbei.</span></p>` : btn('Auf diesem Gerät vormerken', { action: 'watch', block: true, variant: 'secondary', icon: 'bell', attrs: `data-occ="${occ.id}"` }))
        : btn('Ich komme', { href: `#/anmelden/${act.id}/${occ.date}`, block: true, size: 'lg', iconRight: 'arrow-right' });

    const bookBox = `<div class="card book-box">
      <p class="eyebrow">Termin wählen</p>
      <p class="book-box__date mt-2">${longDate(occ.date)}, ${occ.time} Uhr</p>
      <p class="muted small">${esc(act.recurringLabel)} · ${seatsInfo(act, occ.date) || 'Plätze nicht begrenzt'}</p>
      <ul class="date-list" aria-label="Weitere Termine">${occs.map((o) => {
        const f = isFull(act, o.date); const r = activeRegFor(o.id);
        return `<li><button type="button" class="date-option" data-action="pick-date" data-date="${o.date}" aria-pressed="${o.date === occ.date}">
          <span><span class="date-option__day">${relativeDay(o.date) === 'Morgen' ? 'Morgen, ' + shortDate(o.date).split(', ')[1] : shortDate(o.date)}</span><span class="date-option__sub">${o.time} Uhr</span></span>
          ${r ? badge('angemeldet', 'success', 'check') : f ? badge('ausgebucht', 'warning') : ''}</button></li>`;
      }).join('')}</ul>
      <div class="mt-6">${cta}</div>
      ${!mine && !full ? `<p class="small muted mt-3 center">Kostenlos anmelden. Sie können sich jederzeit wieder abmelden.</p>` : ''}
    </div>`;

    return `<div class="page">
      <a class="backlink" href="#/entdecken">${icon('chevron-left')}Alle Aktivitäten</a>
      <div class="detail-hero">${photo(act.photo, PHOTOS[act.photo], act.photoPos)}</div>
      <div class="split mt-6">
        <div>
          <div class="row">${act.categories.map((id) => badge(esc(category(id).label), '', category(id).icon)).join('')}</div>
          <h1 class="detail-title">${esc(act.title)}</h1>
          ${providerLine(act)}
          <p class="mt-4 row">${icon('map-pin')}<span><strong>${esc(act.place.name)}</strong><br><span class="muted">${esc(act.place.address)} · ${String(act.distanceKm).replace('.', ',')} km entfernt</span></span></p>
          <div class="btn-row mt-2"><button class="link-btn" type="button" data-action="route" data-act="${act.id}">${icon('route')}Route anzeigen</button></div>
          ${glance(act)}
          ${expectationCard(act)}
          ${welcomeBlock(act)}

          <section class="mt-8 card card--pad">
            <h2 style="font-size:1.5rem">Wer kommt?</h2>
            <p class="mt-2">${c.total} Personen haben sich für ${relativeDay(occ.date) === 'Morgen' ? 'morgen' : shortDate(occ.date)} über CIRUNO angemeldet${c.fresh ? `, davon <strong>${c.fresh} zum ersten Mal</strong>` : ''}.</p>
            <p class="muted small mt-2">Namen anderer Teilnehmender zeigen wir nicht. Kennenlernen passiert vor Ort.</p>
          </section>

          <section class="mt-8">
            <h2 style="font-size:1.5rem">Über die Gruppe</h2>
            <p class="mt-4">${esc(act.description)}</p>
            <p class="small muted mt-4">${esc(provider(act.providerId).name)}${provider(act.providerId).website ? ` · Webseite: ${esc(provider(act.providerId).website)}` : ''}</p>
          </section>

          <div class="divider"></div>
          <div class="row row--between">
            <p class="small muted row">${icon('badge-check', 'icon--sm')}Angaben bestätigt am ${numDate(act.confirmedAt)}</p>
            <div class="btn-row">
              <button class="btn btn--ghost btn--sm" type="button" data-action="save" data-act="${act.id}" aria-pressed="${saved}">${icon('bookmark')}<span>${saved ? 'Gemerkt' : 'Merken'}</span></button>
              <button class="btn btn--ghost btn--sm" type="button" data-action="share" data-act="${act.id}">${icon('share-2')}<span>Teilen</span></button>
              <button class="btn btn--ghost btn--sm" type="button" data-action="ics" data-act="${act.id}" data-date="${occ.date}">${icon('calendar-plus')}<span>In den Kalender</span></button>
              <button class="btn btn--ghost btn--sm" type="button" data-action="report-act" data-act="${act.id}">${icon('flag')}<span>Problem melden</span></button>
            </div>
          </div>
        </div>
        <aside class="sticky" aria-label="Anmeldung">${bookBox}</aside>
      </div>

      <section class="section--lg">
        <h2>Das könnte Ihnen auch gefallen</h2>
        <div class="grid-3 mt-6">${similar(act).map((a) => activityCard(a, occList(a, 1)[0])).join('')}</div>
      </section>
    </div>
    ${mine || full ? '' : `<div class="mobile-cta"><div class="mobile-cta__info"><strong>${shortDate(occ.date)}, ${occ.time} Uhr</strong>${costLabel(act.cost)} · Abholung durch ${esc(cp.name)}</div>${btn('Ich komme', { href: `#/anmelden/${act.id}/${occ.date}` })}</div>`}`;
  },
  actions: {
    'pick-date': (el, e, ctx) => {
      history.replaceState(null, '', `#/aktivitaet/${ctx.params.id}?termin=${el.dataset.date}`);
      ctx.rerender();
      document.querySelector(`[data-date="${el.dataset.date}"]`)?.focus();
    },
    watch: (el, e, ctx) => {
      if (!S().user) { ctx.go(`#/anmelden/${ctx.params.id}/${el.dataset.occ.split('_')[1]}?vormerken=1`); return; }
      store.update((s) => { s.watch = [...(s.watch || []), el.dataset.occ]; });
      toast('Auf diesem Gerät vorgemerkt. Eine Nachricht bei freiem Platz gibt es noch nicht – bitte schauen Sie später wieder vorbei.', 'bell');
      ctx.rerender();
    },
    'report-act': (el) => reportDialog(el.dataset.act),
  },
};

// Gründe der Oberfläche → Gründe des Servers (server/modules/moderation.js). Gespeichert wird nur auf dem Server.
const SERVER_REASON = { belaestigung: 'harassment', bedraengen: 'safety', verkauf: 'spam', geld: 'fraud', abgeholt: 'other', sonst: 'other', falsch: 'other', ausfall: 'other', unangemessen: 'inappropriate' };

export function reportDialog(actId, { incident = false } = {}) {
  // Kategorien nach SAFETY §6.1; sicherheitsrelevant nach SAF-40 (Erstreaktion ≤ 24 h, auch am Wochenende)
  const reasons = incident
    ? [['belaestigung', 'Belästigung', true], ['bedraengen', 'Jemand hat mich bedrängt', true], ['verkauf', 'Jemand wollte mir etwas verkaufen', true], ['geld', 'Jemand wollte Geld oder Bankdaten', true], ['abgeholt', 'Ich wurde nicht abgeholt', false], ['sonst', 'Etwas anderes', false]]
    : [['falsch', 'Angaben stimmen nicht', false], ['ausfall', 'Findet nicht statt', false], ['unangemessen', 'Unangemessener Inhalt', false], ['verkauf', 'Verkauf oder Werbung', true], ['geld', 'Geldforderung', true], ['sonst', 'Etwas anderes', false]];
  const phoneHint = `<p class="small mt-4">Sie erreichen das Team auch telefonisch. <strong>Bei akuter Gefahr wählen Sie bitte 110.</strong></p>`;
  if (!S().user) {
    openDialog({ title: incident ? 'Etwas ist vorgefallen' : 'Problem melden', body: `<p>Zum Melden brauchen Sie ein Konto, damit das Team bei Rückfragen auf Sie zukommen kann.</p>${phoneHint}`,
      actions: [{ label: 'Schließen', value: 'close', variant: 'secondary' }, { label: 'Anmelden', value: 'login' }],
      onAction: (v) => { if (v === 'login') location.hash = `#/login?ziel=${encodeURIComponent(location.hash.slice(1) || '/')}`; } });
    return;
  }
  // Ohne bestimmte Aktivität (Seite „Problem melden“): eine der eigenen Anmeldungen auswählen
  const own = actId ? [] : [...new Map(S().regs.map((r) => [r.actId, activity(r.actId)]).filter(([, a]) => a)).values()];
  if (!actId && !own.length) {
    openDialog({ title: 'Etwas ist vorgefallen', body: `<p>Meldungen beziehen sich immer auf eine Aktivität oder Veranstaltung. Öffnen Sie bitte deren Seite und wählen Sie dort „Problem melden“ bzw. „Veranstaltung melden“.</p>${phoneHint}` });
    return;
  }
  openDialog({
    title: incident ? 'Etwas ist vorgefallen' : 'Problem melden',
    body: `<p class="muted">${incident ? 'Danke, dass Sie uns Bescheid geben. Ihre Meldung sieht nur das CIRUNO-Team, nicht die Gruppe.' : 'Ihre Meldung geht an das CIRUNO-Team. Die Gruppe erfährt nicht, wer gemeldet hat.'}</p>
      ${own.length ? `<div class="field mt-4"><label class="field__label" for="rep-act">Bei welcher Aktivität?</label><select class="select" id="rep-act">${own.map((a) => `<option value="${esc(a.id)}">${esc(a.title)}</option>`).join('')}</select></div>` : ''}
      <fieldset class="mt-4" style="border:0;padding:0;margin:16px 0 0"><legend class="field__label">Worum geht es?</legend>${reasons.map(([v, l], i) => choice({ name: 'reason', value: v, label: l, radio: true, checked: i === 0 })).join('')}</fieldset>
      <div class="mt-4">${field({ id: 'rep-text', label: 'Was ist passiert?', textarea: true, optional: true, rows: 3, attrs: 'maxlength="1800"' })}</div>
      ${incident ? `<p class="small mt-4"><strong>Bei akuter Gefahr wählen Sie bitte 110.</strong> CIRUNO ist keine Notrufstelle. Bei Belästigung, Bedrängen, Verkaufsversuchen oder Geldforderungen meldet sich das Team innerhalb von 24 Stunden, auch am Wochenende. Sonst innerhalb von 3 Werktagen.</p>` : `<p class="small muted mt-4">Wir prüfen Meldungen innerhalb von 3 Werktagen, Hinweise auf Verkauf oder Geldforderungen innerhalb von 24 Stunden.</p>`}`,
    actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Meldung senden', value: 'send' }],
    onAction: (v, d) => {
      if (v !== 'send') return true;
      const reason = d.querySelector('input[name=reason]:checked');
      const label = reason.closest('label').querySelector('.choice__title').textContent;
      const text = d.querySelector('#rep-text').value.trim();
      const target = actId || d.querySelector('#rep-act').value;
      api('/api/reports', { method: 'POST', body: { targetType: 'activity', targetId: target, reason: SERVER_REASON[reason.value] || 'other', details: `${label}${text ? `: ${text}` : ''}` } })
        .then((r) => { d.close(); toast(r.message, 'shield-check'); })
        .catch((err) => toast(err.message, 'circle-alert'));
      return false;
    },
  });
}
