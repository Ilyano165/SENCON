// Mein Termin: Bestätigung, „Ihr erster Besuch“, Frage, Anruf, Abmelden, Zeitsimulation (UF-05–UF-08)
import { api, refreshAll, meta } from '../../data/api.js';
import { store, S, reg, activity, contact, addMessage, pickupTime, provider, meetingPhone, welcomeConfirmed } from '../../data/store.js';
import { icon, btn, esc, badge, alertBox, field, choice } from '../../components/ui.js';
import { meetingPoint, personCard } from '../../components/activity.js';
import { longDate, timePlus, addDays, parseDate, isoDate, shortDate } from '../../data/dates.js';
import { openDialog, toast } from '../../components/overlay.js';
import { TEAM_PHONE, TEAM_PHONE_HOURS } from '../../data/seed.js';

/** Wen man anruft, wenn niemand da ist: Treffpunkt-Telefon, sonst Team-Telefon (NEW-06) */
export function nobodyCallText(act) {
  const mp = meetingPhone(act);
  return mp ? { label: 'das Treffpunkt-Telefon', number: mp.number, sub: mp.label } : { label: 'das CIRUNO-Team', number: TEAM_PHONE, sub: `${TEAM_PHONE_HOURS}` };
}

export const PHASES = [
  ['booked', 'Jetzt (angemeldet)'],
  ['eve', 'Vortag, 17 Uhr'],
  ['day', 'Am Treffpunkt'],
  ['after', 'Tag danach'],
  ['day21', '21 Tage später'],
];

function pickupLine(r, act) {
  const c = contact(act.contact);
  if (!r.firstVisit) return '';
  if (r.phase === 'booked') return alertBox('Abholung', `Am Vortag bestätigt die Gruppe, wer Sie abholt. Wir sagen Ihnen dann Bescheid.`, 'info', 'hourglass');
  if (r.pickupUnconfirmed) return alertBox('Die Abholung ist noch nicht bestätigt', `Gehen Sie bitte direkt zum Startpunkt (${esc(act.place.name)}) und fragen Sie dort nach der Gruppe. Im Zweifel erreichen Sie uns unter ${TEAM_PHONE} (${TEAM_PHONE_HOURS}).`, 'warning');
  return alertBox(`Bestätigt: ${esc(c.name)} holt Sie ab`, `${esc(c.name)} erwartet Sie um ${pickupTime(act)} Uhr am Treffpunkt.`, 'success', 'user-round-check');
}

export function firstVisitBlock(r, act) {
  const c = contact(act.contact), d = contact(act.deputy); const call = nobodyCallText(act);
  return `<section class="welcome-block" aria-labelledby="fv-${r.id}">
    <div class="welcome-block__head"><span class="promise__icon" aria-hidden="true">${icon('hand-heart')}</span>
      <div><h2 id="fv-${r.id}">Ihr erster Besuch</h2><p class="muted">${esc(c.name)} weiß, dass Sie zum ersten Mal kommen, und holt Sie am Treffpunkt ab. Weitere Neue werden ebenfalls dort abgeholt.</p></div></div>
    <div class="welcome-block__body">
      ${meetingPoint(act)}
      ${personCard(c, 'Holt Sie ab', badge('Ansprechperson', 'welcome'))}
      ${personCard(d, `Springt ein, falls ${esc(c.name)} verhindert ist`, badge('Vertretung', 'outline'))}
      <div class="card card--flat card--pad" style="background:#fff">
        <h3 class="row">${icon('circle-help')}Niemand da?</h3>
        <ol style="padding-left:22px;margin-top:8px;display:grid;gap:4px">
          <li>Warten Sie bis ${timePlus(act.rule.time, 5)} Uhr am Treffpunkt.</li>
          <li>Rufen Sie dann ${esc(call.label)} an: <button type="button" class="link-btn" style="min-height:0;padding:0" data-action="call-sim" data-number="${esc(call.number)}" data-name="${esc(call.sub)}">${esc(call.number)}</button>.</li>
          <li>Oder gehen Sie direkt zum Startpunkt, oder gehen Sie nach Hause. Das ist völlig in Ordnung.</li>
        </ol>
        <div class="mt-4">${btn('Ich bin da, aber niemand ist da', { href: `#/niemand-da/${r.id}`, variant: 'secondary', icon: 'circle-help', block: true })}</div>
      </div>
    </div></section>`;
}

export default {
  area: 'person',
  title: (p) => { const r = reg(p.id); return r ? activity(r.actId).title : 'Termin'; },
  render(params, query) {
    const r = reg(params.id);
    if (!r) return `<div class="page section"><p>Termin nicht gefunden.</p><p class="mt-4"><a href="#/termine">Zu Meinen Terminen</a></p></div>`;
    const act = activity(r.actId);
    const c = contact(act.contact);
    const u = S().user;
    const cancelled = r.status === 'cancelled';
    const past = r.phase === 'after' || r.phase === 'day21';
    // Zusage nicht mehr erfüllt (z. B. Aktivität ausgesetzt): keine Abholung versprechen
    const suspended = !welcomeConfirmed(act) && !cancelled && !past;
    const myQs = S().questions.filter((q) => q.own && q.actId === act.id);

    const head = query.neu ? `<div class="confirm-head"><div class="confirm-head__icon">${icon('check')}</div>
        <h1>Sie sind dabei, ${esc(u?.firstName || '')}!</h1>
        <p class="lead mt-2">Ihre Anmeldung ist gespeichert. Sie finden sie jederzeit unter „Meine Termine“.</p>${meta.devDelivery ? `<p class="small muted mt-2">Entwicklungsversion: Bestätigung und Erinnerung werden noch nicht per ${u?.contactType === 'sms' ? 'SMS' : 'E-Mail'} verschickt.</p>` : ''}</div>`
      : `<div class="page-head"><a class="backlink" href="#/termine">${icon('chevron-left')}Meine Termine</a><h1>${esc(act.title)}</h1></div>`;

    const dayView = r.phase === 'day' && !cancelled && !suspended ? `<div class="card card--pad mt-6" style="border:2px solid var(--c-accent)">
        <p class="eyebrow">Heute</p><h2 class="mt-2">${esc(c.name)} erwartet Sie um ${pickupTime(act)} Uhr</h2>
        <p class="mt-2">${esc(act.meeting.label)}. ${esc(act.meeting.text)}</p>
        <div class="btn-row mt-4">${btn('Niemand da?', { href: `#/niemand-da/${r.id}`, variant: 'welcome', icon: 'circle-help', size: 'lg' })}${btn('Route', { action: 'route', variant: 'secondary', icon: 'route', attrs: `data-act="${act.id}"` })}</div></div>` : '';

    const afterView = past && !cancelled ? `<div class="card card--pad mt-6">
        <h2>${r.feedback ? 'Danke für Ihre Rückmeldung' : 'Wie war es?'}</h2>
        ${r.feedback ? `<p class="mt-2 muted">${{ again: 'Sie haben gesagt: Sie kommen wieder.', notmine: 'Sie haben gesagt: Das war nicht Ihres.', absent: 'Sie waren nicht da. Kein Problem.' }[r.feedback.attended]}</p>` : `<p class="mt-2 muted">Ein Klick genügt.</p><div class="btn-row mt-4">${btn('Rückmeldung geben', { href: `#/nachbereitung/${r.id}` })}</div>`}
        ${r.phase === 'day21' && r.firstVisit && !r.followup21 ? `<div class="mt-6">${alertBox('Eine letzte kurze Frage', `Waren Sie seit Ihrem ersten Besuch wieder bei „${esc(act.title)}“?`, 'info', 'refresh-cw')}<div class="mt-4">${btn('Antworten', { href: `#/rueckfrage/${r.id}` })}</div></div>` : ''}
      </div>` : '';

    const actions = cancelled ? '' : `<div class="card mt-6"><div class="action-list">
        <button hidden class="action-row" type="button" data-action="ask" data-act="${act.id}" data-reg="${r.id}"><span class="action-row__icon">${icon('message-circle-question')}</span><span class="action-row__text"><span class="action-row__title">Frage an ${esc(c.name)} stellen</span><span class="action-row__sub">Antwort meist innerhalb von zwei Tagen</span></span>${icon('chevron-right')}</button>
        ${r.callWish ? `<div class="action-row"><span class="action-row__icon">${icon('phone-call')}</span><span class="action-row__text"><span class="action-row__title">Vorab-Anruf angefragt</span><span class="action-row__sub">${r.callWish.status === 'erledigt' ? 'Erledigt' : `Wir rufen Sie bis spätestens einen Tag vor dem Termin unter ${esc(r.callWish.phone)} an.`}</span></span>${badge(r.callWish.status === 'erledigt' ? 'erledigt' : 'offen', r.callWish.status === 'erledigt' ? 'success' : 'info')}</div>`
          : `<button class="action-row" type="button" data-action="request-call"><span class="action-row__icon">${icon('phone-call')}</span><span class="action-row__text"><span class="action-row__title">Vorher kurz telefonieren</span><span class="action-row__sub">Jemand ruft Sie einmal an und beantwortet Ihre Fragen</span></span>${icon('chevron-right')}</button>`}
        <button class="action-row" type="button" data-action="ics" data-act="${act.id}" data-date="${r.date}"><span class="action-row__icon">${icon('calendar-plus')}</span><span class="action-row__text"><span class="action-row__title">In den Kalender eintragen</span></span>${icon('chevron-right')}</button>
        <a class="action-row" href="#/aktivitaet/${act.id}?termin=${r.date}"><span class="action-row__icon">${icon('clipboard-check')}</span><span class="action-row__text"><span class="action-row__title">Was Sie erwartet</span><span class="action-row__sub">Ablauf, Mitbringen, Zugänglichkeit</span></span>${icon('chevron-right')}</a>
        ${past ? '' : `<button class="action-row action-row--danger" type="button" data-action="cancel"><span class="action-row__icon">${icon('x')}</span><span class="action-row__text"><span class="action-row__title">Abmelden</span><span class="action-row__sub">Kein Problem, ein Klick genügt</span></span></button>`}
      </div></div>`;

    const questions = myQs.length ? `<section class="mt-8"><h2 style="font-size:1.375rem">Ihre Fragen</h2><div class="card mt-4">${myQs.map((q) => `<div class="task"><span class="task__icon ${q.answer ? 'task__icon--ok' : 'task__icon--info'}">${icon(q.answer ? 'check' : 'hourglass')}</span><div class="task__text"><span class="task__title">„${esc(q.text)}“</span><span class="task__sub">${q.answer ? `Antwort von ${esc(c.name)}: ${esc(q.answer)}` : `Noch keine Antwort. ${esc(c.name)} antwortet meist innerhalb von zwei Tagen.`}</span></div></div>`).join('')}</div></section>` : '';

    const prefsPrompt = query.neu && !u?.prefsDone ? `<div class="card card--pad mt-6 row row--between"><div style="max-width:520px"><h2 style="font-size:1.25rem">Möchten Sie passende Vorschläge?</h2><p class="muted mt-2">Sagen Sie uns in einer Minute, was Sie gern machen. Das ist freiwillig.</p></div>${btn('Vorlieben angeben', { href: '#/vorlieben?von=' + r.id, variant: 'secondary' })}</div>` : '';

    return `<div class="page page--narrow">
      ${head}
      ${cancelled ? alertBox('Sie haben sich abgemeldet', 'Die Gruppe wurde informiert. Sie können sich jederzeit wieder anmelden.', 'info') : ''}
      <div class="card card--pad ${query.neu ? '' : 'mt-2'}">
        <div class="row row--top" style="gap:16px">
          <div style="flex:1;min-width:220px">
            <p class="eyebrow">${cancelled ? 'Abgemeldet' : r.firstVisit ? 'Ihr erster Besuch' : 'Angemeldet'}</p>
            ${query.neu ? `<h2 class="mt-2">${esc(act.title)}</h2>` : ''}
            <p class="mt-2 row" style="font-size:1.25rem;font-weight:700">${icon('calendar')}<span>${longDate(r.date)}, ${r.time} Uhr</span></p>
            <p class="mt-2 row">${icon('map-pin')}<span>${esc(act.place.name)}<br><span class="muted small">${esc(act.place.address)}</span></span></p>
            ${r.companions ? `<p class="mt-2 row">${icon('users')}<span>Sie bringen ${r.companions} ${r.companions === 1 ? 'Person' : 'Personen'} mit.</span></p>` : ''}
          </div>
        </div>
        ${!cancelled && r.firstVisit && !past ? `<div class="mt-4">${pickupLine(r, act)}</div>` : ''}
      </div>
      ${dayView}${afterView}
      ${suspended ? `<div class="mt-6">${alertBox('Dieser Termin ist derzeit ausgesetzt', `Bitte gehen Sie vorerst nicht hin. Das CIRUNO-Team meldet sich bei Ihnen. Fragen: ${TEAM_PHONE} (${TEAM_PHONE_HOURS}).`, 'warning')}</div>` : ''}
      ${!suspended && !cancelled && r.firstVisit && !past && r.phase !== 'day' ? `<div class="mt-6">${firstVisitBlock(r, act)}</div>` : ''}
      ${!cancelled && !r.firstVisit && !past ? `<div class="card card--pad mt-6"><h2 style="font-size:1.25rem">Treffpunkt</h2><p class="mt-2">${esc(act.place.name)}, Beginn ${r.time} Uhr. Ansprechperson: ${esc(c.name)}.</p></div>` : ''}
      ${prefsPrompt}
      ${actions}
      ${questions}
      ${cancelled ? '' : simPanel(r)}
    </div>`;
  },
  mount(root, params, query, ctx) {
    if (query.abmelden) { history.replaceState(null, '', `#/termin/${params.id}`); setTimeout(() => cancelFlow(reg(params.id), ctx), 50); }
  },
  actions: {
    'request-call': (el, e, ctx) => {
      const r = reg(ctx.params.id); const act = activity(r.actId); const p = provider(act.providerId);
      openDialog({
        title: 'Vorher kurz telefonieren',
        body: `<p class="muted">Jemand von ${esc(p.short)} oder vom CIRUNO-Team ruft Sie einmal an, spätestens einen Tag vor dem Termin.</p>
          <form id="callf" class="mt-4" novalidate>${field({ id: 'cphone', label: 'Ihre Telefonnummer', type: 'tel', value: S().user?.contactType === 'sms' ? S().user.contact : '', attrs: 'autocomplete="tel"' })}
          <div class="mt-4">${choice({ name: 'consent', value: 'ok', label: `${esc(p.short)} oder das CIRUNO-Team darf mich einmal unter dieser Nummer anrufen.`, desc: 'Die Nummer wird nach dem Termin gelöscht.' })}</div></form>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Anruf anfragen', value: 'ok' }],
        onAction: (v, d) => {
          if (v !== 'ok') return;
          const phone = d.querySelector('#cphone').value.trim();
          const ok = d.querySelector('input[name=consent]').checked;
          d.querySelectorAll('.field__error').forEach((x) => x.remove());
          if (phone.replace(/\D/g, '').length < 7 || !ok) {
            d.querySelector('#callf').insertAdjacentHTML('beforeend', `<p class="field__error mt-4">${icon('circle-alert')}<span>${!ok ? 'Bitte bestätigen Sie, dass wir Sie anrufen dürfen.' : 'Bitte geben Sie eine Telefonnummer ein.'}</span></p>`);
            return false;
          }
          api(`/api/bookings/${encodeURIComponent(r.id)}/call-wish`, { method: 'POST', body: { callPhone: phone, callConsent: true } })
            .then(() => refreshAll())
            .then(() => { toast('Anruf angefragt. Wir melden uns spätestens einen Tag vor dem Termin.', 'phone-call'); ctx.rerender(); })
            .catch((err) => toast(err.fields?.callPhone || err.message, 'circle-alert'));
        },
      });
    },
    cancel: (el, e, ctx) => cancelFlow(reg(ctx.params.id), ctx),
    phase: (el, e, ctx) => setPhase(reg(ctx.params.id), el.dataset.phase, ctx, el.dataset.variant),
  },
};

async function cancelFlow(r, ctx) {
  const act = activity(r.actId);
  openDialog({
    title: 'Vom Termin abmelden?',
    body: `<p>${esc(act.title)}<br><strong>${longDate(r.date)}, ${r.time} Uhr</strong></p>
      <fieldset class="mt-4" style="border:0;padding:0;margin:16px 0 0"><legend class="field__label">Möchten Sie uns den Grund sagen? <span class="field__optional">(freiwillig)</span></legend>
      ${[['zeit', 'Mir ist etwas dazwischengekommen'], ['gesundheit', 'Mir geht es nicht gut'], ['unsicher', 'Ich bin mir unsicher geworden'], ['anders', 'Anderer Grund']].map(([v, l]) => choice({ name: 'why', value: v, label: l, radio: true })).join('')}</fieldset>`,
    actions: [{ label: 'Doch nicht', value: 'close', variant: 'secondary' }, { label: 'Abmelden', value: 'yes', variant: 'danger' }],
    onAction: async (v, d) => {
      if (v !== 'yes') return;
      const why = d.querySelector('input[name=why]:checked')?.value;
      try {
        await api(`/api/bookings/${encodeURIComponent(r.id)}/cancel`, { method: 'POST', body: { reason: why || null } });
      } catch (e) {
        toast(e.message, 'circle-alert');
        return;
      } finally {
        await refreshAll().catch(() => {});
      }
      addMessage({ regId: r.id, channel: S().user.contactType === 'sms' ? 'sms' : 'email', at: 'gerade eben', subject: 'Abmeldung bestätigt', body: `Sie sind von „${esc(act.title)}“ am ${longDate(r.date)} abgemeldet. Die Gruppe wurde informiert.` });
      toast('Sie sind abgemeldet. Die Gruppe wurde informiert.');
      if (why === 'unsicher') setTimeout(() => openDialog({ title: 'Können wir helfen?', body: `<p>Viele sind vor dem ersten Mal unsicher. Möchten Sie vorher kurz mit jemandem sprechen? Unser Team ruft Sie gern an oder beantwortet Fragen: <strong>${TEAM_PHONE}</strong>.</p>` }), 400);
      ctx.go('#/termine');
    },
  });
}

function simPanel(r) {
  return `<section class="sim-panel" aria-label="Simulation">
    <span class="sim-panel__title">${icon('timer', 'icon--sm')}Simulation: Zeit vorspulen</span>
    <p>Nur im Prototyp. Damit sehen Sie, was vor, während und nach dem Termin passiert. Jeder Schritt erzeugt die passende Nachricht unter „Nachrichten“.</p>
    <div class="btn-row">${PHASES.map(([p, l]) => `<button type="button" class="btn btn--sm ${r.phase === p ? 'is-current' : ''}" data-action="phase" data-phase="${p}" ${r.phase === p ? 'aria-pressed="true"' : ''}>${l}</button>`).join('')}</div>
    ${r.firstVisit ? `<p style="margin-top:16px">Variante für Tests: <button type="button" class="link-btn" data-action="phase" data-phase="eve" data-variant="unconfirmed">Vortag, aber die Gruppe hat die Abholung nicht bestätigt</button></p>` : ''}
  </section>`;
}

function setPhase(r, phase, ctx, variant) {
  const act = activity(r.actId);
  const c = contact(act.contact);
  const ch = S().user?.contactType === 'sms' ? 'sms' : 'email';
  const dayBefore = shortDate(isoDate(addDays(parseDate(r.date), -1)));
  store.update((s) => { const x = s.regs.find((y) => y.id === r.id); x.phase = phase; x.pickupUnconfirmed = variant === 'unconfirmed'; });
  if (phase === 'eve') {
    const confirmed = variant !== 'unconfirmed';
    addMessage({ regId: r.id, channel: ch, at: `${dayBefore}, 17:00`, subject: `Morgen: ${act.title}`,
      body: `Morgen ${r.time} Uhr, ${esc(act.place.name)}.${r.firstVisit ? (confirmed ? `<br><strong>${esc(c.name)} erwartet Sie um ${pickupTime(act)} Uhr: ${esc(act.meeting.label)}.</strong>` : `<br><strong>Die Abholung ist noch nicht bestätigt.</strong> Bitte melden Sie sich direkt beim Startpunkt, und im Zweifel erreichen Sie uns unter ${TEAM_PHONE} (${TEAM_PHONE_HOURS}).`) : ''}${act.weather ? `<br>${esc(act.weather)}` : ''}<br>Mitbringen: ${esc(act.bring)}.${r.firstVisit ? `<br>Niemand da? Warten Sie bis ${timePlus(r.time, 5)} Uhr und rufen Sie dann ${esc(nobodyCallText(act).label)} an: ${esc(nobodyCallText(act).number)}.` : ''}`,
      actions: [['Termin ansehen', `#/termin/${r.id}`], ['Doch verhindert? Abmelden', `#/termin/${r.id}?abmelden=1`]] });
  }
  if (phase === 'day') toast('Termintag: Die Seite zeigt jetzt den Treffpunkt und „Niemand da?“.', 'timer');
  if (phase === 'after') {
    addMessage({ regId: r.id, channel: ch, at: `Tag danach, 10:00`, subject: `Wie war „${act.title}“?`, body: 'Ein Klick genügt.',
      actions: [['War da, komme wieder', `#/nachbereitung/${r.id}?a=again`], ['War da, war nicht meins', `#/nachbereitung/${r.id}?a=notmine`], ['War nicht da', `#/nachbereitung/${r.id}?a=absent`]] });
  }
  if (phase === 'day21' && r.firstVisit) {
    addMessage({ regId: r.id, channel: ch, at: '21 Tage später, 10:00', subject: 'Eine letzte kurze Frage', body: `Waren Sie seit Ihrem ersten Besuch wieder bei „${esc(act.title)}“?`,
      actions: [['Ja, mehrmals', `#/rueckfrage/${r.id}?a=multi`], ['Ja, einmal', `#/rueckfrage/${r.id}?a=once`], ['Nein', `#/rueckfrage/${r.id}?a=no`]] });
  }
  if (phase !== 'day') toast('Neue Nachricht unter „Nachrichten“.', 'inbox');
  ctx.rerender({ focus: false });
}
