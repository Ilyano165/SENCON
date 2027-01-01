import { api } from '../../data/api.js';
// „Niemand da?“-Ablauf (NEW-06, SAFETY §6.3): warten → Treffpunkt-Telefon bzw. Team-Telefon → Startpunkt oder abbrechen
import { store, reg, activity, contact, pickupTime, meetingPhone } from '../../data/store.js';
import { icon, btn, esc } from '../../components/ui.js';
import { timePlus, parseDate } from '../../data/dates.js';
import { TEAM_PHONE, TEAM_PHONE_HOURS, EMERGENCY_HINT } from '../../data/seed.js';
import { toast } from '../../components/overlay.js';

function callBtn(label, sub, number, secondary = false) {
  return `<button type="button" class="call-btn ${secondary ? 'call-btn--secondary' : ''}" data-action="call-sim" data-number="${esc(number)}" data-name="${esc(label)}">${icon('phone', 'icon--lg')}<span>${esc(label)}: ${esc(number)}<small>${esc(sub)}</small></span></button>`;
}

export default {
  area: 'person',
  title: 'Niemand da?',
  render(params) {
    const r = reg(params.id);
    if (!r) return '<div class="page section"><p>Termin nicht gefunden.</p><p class="mt-4"><a href="#/termine">Zu Meinen Terminen</a></p></div>';
    const act = activity(r.actId);
    const c = contact(act.contact);
    const mp = meetingPhone(act);
    const call = mp ? { number: mp.number, sub: mp.label, isTeam: false } : { number: TEAM_PHONE, sub: `${TEAM_PHONE_HOURS}`, isTeam: true };
    const st = r.nobody || { step: 1 };
    const wd = parseDate(r.date).getDay();
    const hr = Number(r.time.split(':')[0]);
    const teamOpen = wd >= 1 && wd <= 5 && hr >= 9 && hr < 17;
    const cls = (n) => (st.resolved ? (n <= st.step ? 'is-done' : '') : n < st.step ? 'is-done' : n === st.step ? 'is-current' : '');

    if (st.resolved) {
      const msg = { found: ['Schön, dass Sie sich gefunden haben!', 'Viel Freude beim Termin.'], start: ['Gute Idee', `Fragen Sie am Startpunkt (${esc(act.place.name)}) nach der Gruppe von ${esc(c.name)}.`], home: ['Das ist völlig in Ordnung', 'Danke, dass Sie es versucht haben. Es tut uns leid, dass es nicht geklappt hat.'] }[st.resolved];
      return `<div class="page"><div class="nobody">
        <div class="confirm-head"><div class="confirm-head__icon">${icon(st.resolved === 'found' ? 'check' : 'hand-heart')}</div><h1>${msg[0]}</h1><p class="lead mt-2">${msg[1]}</p></div>
        ${st.resolved !== 'found' ? `<div class="card card--pad"><h2 style="font-size:1.25rem">Was passiert als Nächstes</h2>
          <ul class="check-list mt-4">
            ${st.reported
              ? `<li>${icon('check')}<span>Ihre Meldung ist beim CIRUNO-Team angekommen.</span></li>
            <li>${icon('check')}<span>Das Team sieht sie sich innerhalb von 24 Stunden an, klärt mit der Gruppe, was passiert ist, und meldet sich bei Ihnen.</span></li>`
              : `<li>${icon('info')}<span>Das CIRUNO-Team erfährt nur davon, wenn Sie es melden. Eine automatische Nachfrage gibt es nicht.</span></li>`}
            <li>${icon('check')}<span>Wenn Sie möchten, suchen Sie sich einfach einen neuen Termin aus.</span></li>
          </ul>
          ${st.reported ? '' : `<div class="mt-6">${btn('Jetzt schon melden: Ich wurde nicht abgeholt', { action: 'nb-report', variant: 'secondary' })}</div>`}</div>` : ''}
        <div class="btn-row mt-6" style="justify-content:center">${btn('Zurück zum Termin', { href: `#/termin/${r.id}`, variant: 'secondary' })}</div>
      </div></div>`;
    }

    return `<div class="page"><div class="nobody">
      <a class="backlink" href="#/termin/${r.id}">${icon('chevron-left')}Zum Termin</a>
      <div class="nobody__head">
        <h1>Niemand am Treffpunkt?</h1>
        <p>Das kann passieren. So gehen Sie vor. Sie müssen nichts davon tun, was Ihnen unangenehm ist.</p>
        <p class="mt-4" style="color:#fff"><strong>${esc(act.meeting.label)}</strong> · Abholung ${pickupTime(act)} Uhr · Beginn ${r.time} Uhr</p>
      </div>
      <ol class="step-cards">
        <li class="step-card ${cls(1)}">
          <h2>Kurz warten</h2>
          <p>Warten Sie bis <strong>${timePlus(r.time, 5)} Uhr</strong> am Treffpunkt. Manchmal verspätet sich jemand um ein paar Minuten.</p>
          ${st.step === 1 ? `<div class="btn-row">${btn('Es ist jemand gekommen', { action: 'nb-resolve', variant: 'secondary', attrs: 'data-how="found"', icon: 'check' })}${btn(`Es ist ${timePlus(r.time, 5)} Uhr, immer noch niemand`, { action: 'nb-next', attrs: 'data-step="2"' })}</div>` : ''}
        </li>
        <li class="step-card ${cls(2)}">
          <h2>Anrufen</h2>
          ${call.isTeam
            ? `<p>Für diese Gruppe ist kein Treffpunkt-Telefon freigegeben. Rufen Sie das CIRUNO-Team an. ${teamOpen ? `Das Team ist jetzt besetzt (${TEAM_PHONE_HOURS}) und versucht, die Gruppe zu erreichen. Hilfe vor Ort kann es nicht versprechen.` : `Das Telefon ist nur ${TEAM_PHONE_HOURS} besetzt, also <strong>jetzt nicht</strong>. Gehen Sie dann gleich zu Schritt 3.`}</p>`
            : `<p>Rufen Sie das Treffpunkt-Telefon der Gruppe an (${esc(call.sub)}).</p>`}
          ${st.step === 2 ? `<div class="stack-sm mt-4">${callBtn(call.isTeam ? 'CIRUNO-Team' : 'Treffpunkt-Telefon', call.sub, call.number, call.isTeam && !teamOpen)}</div>
            ${!call.isTeam ? `<p class="small muted mt-2">Das CIRUNO-Team erreichen Sie ${TEAM_PHONE_HOURS} unter ${TEAM_PHONE}${teamOpen ? '' : ', also jetzt nicht'}.</p>` : ''}
            <div class="btn-row">${btn('Ich habe jemanden erreicht', { action: 'nb-resolve', variant: 'secondary', attrs: 'data-how="found"', icon: 'check' })}${btn('Niemand erreicht', { action: 'nb-next', attrs: 'data-step="3"' })}</div>` : ''}
        </li>
        <li class="step-card ${cls(3)}">
          <h2>Selbst entscheiden</h2>
          <p>Sie können direkt zum Startpunkt gehen und nach der Gruppe fragen (${esc(act.place.name)}). Oder Sie gehen nach Hause. <strong>Beides ist in Ordnung und hat keine Nachteile für Sie.</strong></p>
          ${st.step === 3 ? `<div class="btn-row">${btn('Ich gehe zum Startpunkt', { action: 'nb-resolve', attrs: 'data-how="start"', variant: 'secondary' })}${btn('Ich gehe nach Hause', { action: 'nb-resolve', attrs: 'data-how="home"', variant: 'secondary' })}</div>` : ''}
        </li>
      </ol>
      <div class="card card--pad mt-6">
        <h2 style="font-size:1.25rem">Was danach passiert</h2>
        <p class="mt-2">Morgen fragen wir Sie, ob Sie abgeholt wurden. Wenn nicht, ruft Sie das CIRUNO-Team am nächsten Werktag an und klärt mit der Gruppe, was passiert ist.</p>
      </div>
      <p class="small muted mt-6 row">${icon('shield-check', 'icon--sm')}<span>${EMERGENCY_HINT}</span></p>
    </div></div>`;
  },
  actions: {
    'nb-next': (el, e, ctx) => { store.update((s) => { const r = s.regs.find((x) => x.id === ctx.params.id); r.nobody = { ...(r.nobody || {}), step: Number(el.dataset.step) }; }); ctx.rerender({ focus: false }); document.querySelector('.step-card.is-current h2')?.scrollIntoView({ block: 'center' }); },
    'nb-resolve': (el, e, ctx) => { store.update((s) => { const r = s.regs.find((x) => x.id === ctx.params.id); r.nobody = { ...(r.nobody || { step: 1 }), resolved: el.dataset.how }; }); ctx.rerender(); },
    'nb-report': async (el, e, ctx) => {
      const r = reg(ctx.params.id);
      // Phase 15: echte Meldung an das CIRUNO-Team (Moderationsübersicht). Erst nach Bestätigung durch den Server gilt sie als gemeldet.
      el.disabled = true;
      let res;
      try {
        res = await api('/api/reports', { method: 'POST', body: { targetType: 'activity', targetId: r.actId, reason: 'other', details: `„Niemand da?“: Beim Termin am ${r.date} hat mich niemand abgeholt.` } });
      } catch (err) { el.disabled = false; toast(err.message, 'circle-alert'); return; }
      store.update((s) => {
        s.regs.find((x) => x.id === r.id).nobody.reported = true;
        s.notPickedUp.unshift({ id: store.nextId('np'), actId: r.actId, date: r.date, firstName: s.user.firstName, reportedAt: 'gerade eben', status: 'Folgeanruf offen', note: 'Gemeldet über „Niemand da?“' });
      });
      toast(res.message, 'shield-check');
      ctx.rerender({ focus: false });
    },
  },
};
