// Anbieter: Übersicht mit Aufgaben (UF-A3)
import { store, S, activity, contact, occList, counts, provider } from '../../data/store.js';
import { icon, btn, esc, badge, alertBox, field } from '../../components/ui.js';
import { shortDate, relativeDay, numDate } from '../../data/dates.js';
import { toast, openDialog } from '../../components/overlay.js';
import { PROVIDER_ID, PROVIDER_USER } from './nav.js';

export const PROVIDER_ACTS = () => S().activities.filter((a) => a.providerId === PROVIDER_ID);

export { contentFlags } from '../../data/content.js';
import { contentFlags } from '../../data/content.js';

export function answerDialog(q, ctx) {
  const a = activity(q.actId);
  openDialog({
    title: `Frage von ${esc(q.from)}`,
    body: `<p class="small muted">${esc(a.title)}${q.date ? ` · ${shortDate(q.date)}` : ''}</p><blockquote class="card card--soft card--pad mt-2" style="margin:8px 0 0">„${esc(q.text)}“</blockquote>
      <div class="mt-4">${field({ id: 'ans', label: 'Ihre Antwort', textarea: true, rows: 4, hint: `${esc(q.from)} bekommt die Antwort per E-Mail oder SMS. Links und Zahlungsaufforderungen sind nicht erlaubt.` })}</div>`,
    actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Antwort senden', value: 'send' }],
    onAction: (v, d) => {
      if (v !== 'send') return;
      const text = d.querySelector('#ans').value.trim();
      d.querySelectorAll('.field__error').forEach((x) => x.remove());
      if (text.length < 3) { d.querySelector('[data-field="ans"]').insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>Bitte schreiben Sie eine Antwort.</span></p>`); return false; }
      const flags = contentFlags(text);
      store.update((s) => { const x = s.questions.find((y) => y.id === q.id); x.answer = text; x.answeredAt = 'gerade eben'; x.held = flags.length ? flags : null; });
      if (flags.length) toast(`Ihre Antwort enthält ${flags.join(' und ')}. Vorschau: nur auf diesem Gerät gespeichert, nichts verschickt.`, 'shield-check');
      else toast(`Vorschau: Antwort nur auf diesem Gerät gespeichert, nicht an ${q.from} verschickt.`, 'info');
      ctx?.rerender();
    },
  });
}

export function pickupButtons(p) {
  const a = activity(p.actId);
  return `<div class="btn-row">${[a.contact, a.deputy].map((k) => btn(`${esc(contact(k).name)} holt ab`, { action: 'pickup', size: 'sm', variant: k === a.contact ? '' : 'secondary', attrs: `data-occ="${p.actId}_${p.date}" data-who="${k}"` })).join('')}${btn('Termin fällt aus', { action: 'pickup', size: 'sm', variant: 'ghost', attrs: `data-occ="${p.actId}_${p.date}" data-who="cancel"` })}</div>`;
}

export function confirmPickup(occId, who) {
  const [actId, date] = occId.split('_');
  store.update((s) => {
    let p = s.pickups.find((x) => x.actId === actId && x.date === date);
    if (!p) { p = { actId, date, newcomers: [], providerId: PROVIDER_ID }; s.pickups.push(p); }
    p.confirmedBy = who;
    s.regs.filter((r) => r.actId === actId && r.date === date).forEach((r) => { r.pickupUnconfirmed = false; });
  });
  toast(who === 'cancel' ? 'Vorschau: als ausgefallen markiert (nur auf diesem Gerät). Angemeldete werden NICHT informiert.' : `Vorschau: ${contact(who).name} holt die Neuen ab (nur auf diesem Gerät gespeichert).`, 'info');
}

/** Neue (inkl. Testperson) für einen Termin */
export function newcomersFor(actId, date) {
  const others = S().otherRegs.filter((r) => r.actId === actId && r.date === date && r.firstVisit).map((r) => r.firstName);
  const own = S().regs.filter((r) => r.actId === actId && r.date === date && r.status === 'active' && r.firstVisit).map(() => S().user?.firstName || 'Testperson');
  return [...others, ...own];
}

export default {
  preview: true, // Phase 15: Vorschau – Fragen, Abholung und Anwesenheit laufen hier nur im Browser
  area: 'provider',
  title: 'Übersicht für Gruppen',
  render(params, query, ctx) {
    const s = S();
    const p = provider(PROVIDER_ID);
    const acts = PROVIDER_ACTS();
    const tomorrowPick = s.pickups.filter((x) => x.providerId === PROVIDER_ID);
    // eigene Anmeldungen der Testperson erzeugen ggf. weitere Abholbestätigungen
    s.regs.filter((r) => r.status === 'active' && r.firstVisit && activity(r.actId).providerId === PROVIDER_ID).forEach((r) => {
      if (!tomorrowPick.find((x) => x.actId === r.actId && x.date === r.date)) tomorrowPick.push({ actId: r.actId, date: r.date, newcomers: newcomersFor(r.actId, r.date), providerId: PROVIDER_ID, confirmedBy: null, upcoming: true });
    });
    const att = s.attendance['a12_2026-11-15'] || {};
    const qs = s.questions.filter((q) => acts.some((a) => a.id === q.actId) && !q.answer);
    const freshDue = acts.filter((a) => a.confirmedAt < '2026-10-27');
    const ownRegs = s.regs.filter((r) => r.status === 'active' && activity(r.actId).providerId === PROVIDER_ID);

    const tasks = [];
    tomorrowPick.forEach((x) => {
      const a = activity(x.actId);
      const names = x.newcomers.length ? x.newcomers : newcomersFor(x.actId, x.date);
      const isTomorrow = relativeDay(x.date) === 'Morgen';
      tasks.push(x.confirmedBy
        ? `<div class="task"><span class="task__icon task__icon--ok">${icon('user-round-check')}</span><div class="task__text"><span class="task__title">${x.confirmedBy === 'cancel' ? 'Termin abgesagt' : `${esc(contact(x.confirmedBy).name)} holt die Neuen ab`}</span><span class="task__sub">${esc(a.title)} · ${relativeDay(x.date) === 'Morgen' ? 'morgen' : shortDate(x.date)}, ${a.rule.time} Uhr · bestätigt</span></div></div>`
        : `<div class="task"><span class="task__icon task__icon--welcome">${icon('hand-heart')}</span><div class="task__text"><span class="task__title">${isTomorrow ? 'Morgen' : shortDate(x.date)} ${names.length === 1 ? 'kommt 1 Neue/r' : `kommen ${names.length} Neue`} (${names.map(esc).join(', ')}). Wer holt ab?</span><span class="task__sub">${esc(a.title)} · ${a.rule.time} Uhr · Treffpunkt: ${esc(a.meeting.label)}${isTomorrow ? '' : ' · wird am Vortag um 10 Uhr per E-Mail angefragt'}</span><div class="mt-2">${pickupButtons(x)}</div></div></div>`);
    });
    if (Object.keys(att).length < 2) {
      tasks.push(`<div class="task"><span class="task__icon task__icon--info">${icon('clipboard-check')}</span><div class="task__text"><span class="task__title">Sind die Neuen gekommen?</span><span class="task__sub">Monatswanderung, So 15.11. · freiwillig, hilft uns beim Messen</span>
        <div class="mt-2" style="display:grid;gap:8px">${['Renate', 'Horst'].map((n) => `<div class="row"><strong style="min-width:90px">${n}</strong>${att[n] === undefined ? `${btn('Ja', { action: 'attend', size: 'sm', variant: 'secondary', attrs: `data-name="${n}" data-v="yes"` })}${btn('Nein', { action: 'attend', size: 'sm', variant: 'secondary', attrs: `data-name="${n}" data-v="no"` })}` : badge(att[n] === 'yes' ? 'gekommen' : 'nicht gekommen', att[n] === 'yes' ? 'success' : '')}</div>`).join('')}</div></div></div>`);
    }
    qs.forEach((q) => tasks.push(`<div class="task"><span class="task__icon task__icon--info">${icon('message-circle-question')}</span><div class="task__text"><span class="task__title">Frage von ${esc(q.from)}: „${esc(q.text)}“</span><span class="task__sub">${esc(activity(q.actId).title)} · bitte innerhalb von 48 Stunden beantworten</span></div>${btn('Antworten', { action: 'answer', size: 'sm', attrs: `data-q="${q.id}"` })}</div>`));
    freshDue.forEach((a) => tasks.push(`<div class="task"><span class="task__icon task__icon--warn">${icon('refresh-cw')}</span><div class="task__text"><span class="task__title">Läuft „${esc(a.title)}“ noch so wie beschrieben?</span><span class="task__sub">Zuletzt bestätigt am ${numDate(a.confirmedAt)}. Ohne Bestätigung wird die Aktivität in 14 Tagen ausgeblendet.</span><div class="mt-2 btn-row">${btn('Ja, alles stimmt', { action: 'fresh-ok', size: 'sm', attrs: `data-act="${a.id}"` })}${btn('Etwas hat sich geändert', { href: `#/anbieter/aktivitaet/${a.id}`, size: 'sm', variant: 'secondary' })}</div></div></div>`));
    const done = tasks.length === 0;

    return `<div class="workspace__head"><div><h1>Guten Tag, ${PROVIDER_USER.name}</h1><p class="muted mt-2 row">${esc(p.name)} ${badge('geprüft', 'verified', 'badge-check')}</p></div>${btn('Neue Aktivität', { href: '#/anbieter/neu', icon: 'plus' })}</div>
      <div style="margin-bottom:24px">${alertBox('Entwicklungsversion', 'Die Aufgaben auf dieser Seite sind noch Beispieldaten. Echte Anmeldungen und die Abholung finden Sie unter <a href="#/anbieter/aktivitaeten">Aktivitäten</a>.', 'info')}</div>
      <section><h2 style="font-size:1.375rem">Zu erledigen</h2>
        <div class="card mt-4">${done ? `<div class="card--pad">${alertBox('Alles erledigt', 'Wir melden uns per E-Mail, sobald es etwas zu tun gibt.', 'success')}</div>` : tasks.join('')}</div>
        <p class="small muted mt-2">Alle Aufgaben kommen auch per E-Mail und lassen sich dort mit einem Klick erledigen, ohne Anmeldung.</p></section>
      <section class="sim-panel mt-6" aria-label="Simulierte E-Mails"><span class="sim-panel__title">${icon('mail', 'icon--sm')}Simuliert: So sehen die E-Mails an Gerd aus</span>
        <p>Jede Aufgabe lässt sich direkt aus der E-Mail erledigen, ohne Passwort. Die Links öffnen die Seite, die Gerd auf dem Handy sieht.</p>
        <ul class="stack-sm" style="list-style:none;padding:0;margin:0">
          <li><a href="#/anbieter/link/abholung/a13_2026-12-08">„Morgen 2 Neue bei der Morgenrunde – wer holt ab?“</a></li>
          <li><a href="#/anbieter/link/erschienen/a12_2026-11-15">„Sind Renate und Horst am 15. November gekommen?“</a></li>
          <li><a href="#/anbieter/link/frage/q1">„Brigitte hat eine Frage zum Spaziergang“</a></li>
          <li><a href="#/anbieter/link/aktuell/a1">„Läuft der Spaziergang noch so wie beschrieben?“</a></li>
        </ul></section>
      <div class="grid-3 mt-8">
        <div class="card kpi"><p class="kpi__label">Neue im Dezember</p><p class="kpi__value">${5 + ownRegs.filter((r) => r.firstVisit).length}</p><p class="kpi__target">angemeldet über CIRUNO</p></div>
        <div class="card kpi"><p class="kpi__label">Davon erschienen</p><p class="kpi__value">${Object.values(att).filter((v) => v === 'yes').length + 2}</p><p class="kpi__target">laut Ihrer Bestätigung</p></div>
        <div class="card kpi"><p class="kpi__label">Kommen wieder</p><p class="kpi__value">2</p><p class="kpi__target">„Komme wieder“ in der Rückmeldung</p></div>
      </div>
      <section class="mt-8"><div class="row row--between"><h2 style="font-size:1.375rem">Ihre Aktivitäten</h2><a href="#/anbieter/aktivitaeten">Alle ansehen</a></div>
        <div class="card mt-4">${acts.map((a) => { const o = occList(a, 1)[0]; const c = counts(a, o.date); return `<a class="list-item" href="#/anbieter/aktivitaet/${a.id}"><span class="list-item__main"><span class="list-item__title">${esc(a.title)}</span><span class="list-item__sub">Nächster Termin ${shortDate(o.date)}, ${o.time} Uhr · ${c.total} angemeldet, davon ${c.fresh} neu</span></span>${icon('chevron-right')}</a>`; }).join('')}</div></section>`;
  },
  actions: {
    pickup: (el, e, ctx) => { confirmPickup(el.dataset.occ, el.dataset.who); ctx.rerender({ focus: false }); },
    attend: (el, e, ctx) => { store.update((s) => { s.attendance['a12_2026-11-15'][el.dataset.name] = el.dataset.v; }); toast('Vorschau: nur auf diesem Gerät gespeichert.', 'info'); ctx.rerender({ focus: false }); },
    answer: (el, e, ctx) => answerDialog(S().questions.find((q) => q.id === el.dataset.q), ctx),
    'fresh-ok': (el, e, ctx) => { store.update((s) => { s.activities.find((a) => a.id === el.dataset.act).confirmedAt = '2026-12-07'; }); toast('Danke. Die Aktivität ist für weitere 6 Wochen bestätigt.'); ctx.rerender({ focus: false }); },
  },
};
