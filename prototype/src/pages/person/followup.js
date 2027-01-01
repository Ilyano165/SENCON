// Nachbereitung Tag + 1 (FUP-01–06) und Rückfrage Tag + 21 (FUP-07)
import { api, refreshAll } from '../../data/api.js';
import { store, reg, activity, contact, occList, similar } from '../../data/store.js';
import { icon, btn, esc, choice, field, alertBox } from '../../components/ui.js';
import { activityCard } from '../../components/activity.js';
import { shortDate, longDate } from '../../data/dates.js';
import { toast } from '../../components/overlay.js';
import { reportDialog } from './detail.js';

function wrap(inner, r) {
  return `<div class="page"><div class="flow"><a class="backlink" href="#/termin/${r.id}">${icon('chevron-left')}Zum Termin</a><div class="card flow__card">${inner}</div>
    <p class="center mt-6"><button type="button" class="link-btn" data-action="incident" style="font-weight:600">${icon('flag', 'icon--sm')}Etwas ist vorgefallen?</button></p></div></div>`;
}

export const followup = {
  area: 'person',
  title: 'Wie war es?',
  render(params, query) {
    const r = reg(params.id);
    if (!r) return '<div class="page section"><p>Termin nicht gefunden.</p><p class="mt-4"><a href="#/termine">Zu Meinen Terminen</a></p></div>';
    const act = activity(r.actId);
    const c = contact(act.contact);
    if (query.a && !r.feedback) store.update((s) => { s.regs.find((x) => x.id === r.id).feedback = { attended: query.a }; });
    const fb = reg(params.id).feedback || {};
    const answer = query.a || fb.attended;
    const next = occList(act, 6).find((o) => o.date > r.date);

    if (!answer) {
      return wrap(`<p class="eyebrow">${shortDate(r.date)} · ${esc(act.title)}</p>
        <h1>Wie war es?</h1><p class="muted">Ein Klick genügt. Ihre Antwort sieht nur das CIRUNO-Team.</p>
        <div class="stack mt-6">
          ${btn('War da, komme wieder', { href: `#/nachbereitung/${r.id}?a=again`, block: true, size: 'lg', icon: 'heart' })}
          ${btn('War da, war nicht meins', { href: `#/nachbereitung/${r.id}?a=notmine`, block: true, size: 'lg', variant: 'secondary' })}
          ${btn('War nicht da', { href: `#/nachbereitung/${r.id}?a=absent`, block: true, size: 'lg', variant: 'secondary' })}
        </div>`, r);
    }

    if (answer === 'absent') {
      return wrap(`<h1>Kein Problem</h1><p class="lead mt-2">Es kommt immer mal etwas dazwischen.</p>
        ${next ? `<div class="card card--soft card--pad mt-6"><p class="eyebrow">Nächster Termin</p><p class="mt-2" style="font-weight:700;font-size:1.25rem">${longDate(next.date)}, ${next.time} Uhr</p>
        <div class="mt-4">${btn('Für diesen Termin anmelden', { href: `#/anmelden/${act.id}/${next.date}` })}</div></div>` : ''}
        <div class="mt-6">${btn('Andere Aktivitäten ansehen', { href: '#/entdecken', variant: 'ghost', iconRight: 'arrow-right' })}</div>`, r);
    }

    // Folgefragen (je max. 2 kurze, alle freiwillig)
    const done = fb.saved;
    const pickedQ = r.firstVisit ? `<fieldset style="border:0;padding:0;margin:24px 0 0"><legend class="field__label">Wurden Sie am Treffpunkt abgeholt?</legend>
        <div class="choice-grid choice-grid--2">${choice({ name: 'picked', value: 'yes', label: 'Ja', radio: true, checked: fb.picked === 'yes' })}${choice({ name: 'picked', value: 'no', label: 'Nein', radio: true, checked: fb.picked === 'no' })}</div></fieldset>` : '';
    const metQ = `<fieldset style="border:0;padding:0;margin:24px 0 0"><legend class="field__label">Haben Sie jemanden kennengelernt, den Sie gern wiedersehen würden?</legend>
        ${[['exchanged', 'Ja, wir haben Kontakt ausgetauscht'], ['nochance', 'Ja, aber es gab keine Gelegenheit'], ['no', 'Nein']].map(([v, l]) => choice({ name: 'met', value: v, label: l, radio: true, checked: fb.met === v })).join('')}</fieldset>`;
    const reasonQ = `<fieldset style="border:0;padding:0;margin:24px 0 0"><legend class="field__label">Woran lag es? <span class="field__optional">(freiwillig)</span></legend>
        <div class="choice-grid choice-grid--2">${[['effort', 'Zu anstrengend'], ['size', 'Zu große Gruppe'], ['far', 'Zu weit weg'], ['people', 'Die Menschen passten nicht'], ['different', 'Anders als beschrieben'], ['other', 'Etwas anderes']].map(([v, l]) => choice({ name: 'reason', value: v, label: l, radio: true, checked: fb.reason === v })).join('')}</div></fieldset>`;

    // UF-09: höchstens 2 kurze Fragen. Reihenfolge: Grund (bei „nicht meins“), Abholung (bei Erstbesuch, FUP-03), Kennenlernen (FUP-04)
    const qs = [answer === 'notmine' ? reasonQ : '', pickedQ, metQ].filter(Boolean).slice(0, 2);

    if (done) {
      const alts = similar(act, 2);
      return wrap(`<div class="confirm-head" style="padding-top:0"><div class="confirm-head__icon">${icon('heart')}</div><h1>Danke für Ihre Rückmeldung</h1></div>
        ${answer === 'again' && next ? (fb.nextBooked ? alertBox('Sie sind wieder dabei', `${longDate(next.date)}, ${next.time} Uhr. Eine Bestätigung ist unterwegs.`, 'success')
          : `<div class="card card--soft card--pad"><p class="eyebrow">Nächster Termin</p><p class="mt-2" style="font-weight:700;font-size:1.25rem">${longDate(next.date)}, ${next.time} Uhr</p><div class="mt-4">${btn('Wieder dabei', { action: 'again', icon: 'check', size: 'lg' })}</div><p class="small muted mt-2">Ein Klick, keine weiteren Angaben nötig.</p></div>`) : ''}
        ${fb.picked === 'no' ? `<div class="mt-6">${alertBox('Das tut uns leid', 'Das CIRUNO-Team ruft Sie am nächsten Werktag an und klärt mit der Gruppe, was passiert ist.', 'warning')}</div>` : ''}
        ${answer === 'notmine' ? `<h2 class="mt-6" style="font-size:1.375rem">Vielleicht passt eines davon besser</h2><div class="grid-2 mt-4">${alts.map((a) => activityCard(a, occList(a, 1)[0])).join('')}</div>` : ''}
        <div class="mt-6">${btn('Zu Meinen Terminen', { href: '#/termine', variant: 'ghost', iconRight: 'arrow-right' })}</div>`, r);
    }

    return wrap(`<p class="eyebrow">${shortDate(r.date)} · ${esc(act.title)}</p>
      <h1>${answer === 'again' ? 'Schön, dass es Ihnen gefallen hat!' : 'Danke für Ihre Ehrlichkeit'}</h1>
      <p class="muted">Noch ${qs.length === 1 ? 'eine kurze Frage' : 'zwei kurze Fragen'}. Alles ist freiwillig.</p>
      <form data-submit="fb" class="mt-2">
        ${qs.join('')}
        ${field({ id: 'note', label: `Möchten Sie ${esc(c.name)} etwas sagen?`, optional: true, textarea: true, rows: 3, hint: 'Die Gruppe sieht Rückmeldungen erst, wenn mindestens drei vorliegen, und ohne Namen.' }).replace('class="field ', 'class="field mt-6 ')}
        <div class="btn-row mt-8">${btn('Absenden', { type: 'submit', size: 'lg' })}${btn('Überspringen', { type: 'submit', variant: 'ghost', attrs: 'name="skip" value="1"' })}</div>
      </form>`, r);
  },
  actions: {
    incident: (el, e, ctx) => reportDialog(reg(ctx.params.id).actId, { incident: true }),
    again: async (el, e, ctx) => {
      const r = reg(ctx.params.id); const act = activity(r.actId);
      const next = occList(act, 6).find((o) => o.date > r.date);
      if (!next) { toast('Für diese Aktivität gibt es gerade keinen weiteren Termin.', 'circle-alert'); return; }
      el.disabled = true;
      try {
        await api('/api/bookings', { method: 'POST', body: { activityId: act.id, date: next.date, firstVisit: false, companions: 0 } });
      } catch (err) {
        el.disabled = false;
        if (err.code !== 'already_booked') { toast(err.message, 'circle-alert'); return; }
      }
      await refreshAll().catch(() => {});
      store.update((s) => { const x = s.regs.find((y) => y.id === r.id); if (x?.feedback) x.feedback.nextBooked = true; });
      toast(`Sie sind wieder dabei: ${shortDate(next.date)}, ${next.time} Uhr.`);
      ctx.rerender({ focus: false });
    },
  },
  submit: {
    fb(form, data, ctx) {
      const r = reg(ctx.params.id);
      const attended = ctx.query.a || r.feedback?.attended;
      store.update((s) => {
        const x = s.regs.find((y) => y.id === r.id);
        x.feedback = { attended, picked: data.picked, met: data.met, reason: data.reason, note: data.note, saved: true };
        if (data.picked === 'no') s.notPickedUp.unshift({ id: store.nextId('np'), actId: r.actId, date: r.date, firstName: s.user.firstName, reportedAt: 'gerade eben', status: 'Folgeanruf offen', note: 'Gemeldet in der Nachbereitung' });
      });
      history.replaceState(null, '', `#/nachbereitung/${r.id}`);
      ctx.rerender();
    },
  },
};

export const day21 = {
  area: 'person',
  title: 'Rückfrage',
  render(params, query) {
    const r = reg(params.id);
    if (!r) return '<div class="page section"><p>Termin nicht gefunden.</p><p class="mt-4"><a href="#/termine">Zu Meinen Terminen</a></p></div>';
    const act = activity(r.actId);
    const a = query.a || r.followup21;
    if (a) {
      if (!r.followup21) store.update((s) => { s.regs.find((x) => x.id === r.id).followup21 = a; });
      const next = occList(act, 6).find((o) => o.date > r.date);
      return wrap(`<div class="confirm-head" style="padding-top:0"><div class="confirm-head__icon">${icon(a === 'no' ? 'hand-heart' : 'heart')}</div>
        <h1>${a === 'no' ? 'Danke für Ihre Antwort' : 'Wie schön!'}</h1>
        <p class="lead mt-2">${a === 'no' ? 'Vielleicht ist etwas anderes für Sie dabei.' : `Wir freuen uns, dass Sie bei „${esc(act.title)}“ Anschluss gefunden haben.`}</p></div>
        ${a === 'no' ? `<div class="grid-2">${similar(act, 2).map((x) => activityCard(x, occList(x, 1)[0])).join('')}</div>` : `<p class="muted center">Wir fragen Sie dazu nicht noch einmal.</p>`}
        <div class="btn-row mt-6" style="justify-content:center">${btn('Weitere Aktivitäten entdecken', { href: '#/entdecken', variant: 'secondary' })}</div>`, r);
    }
    return wrap(`<p class="eyebrow">Eine letzte kurze Frage</p>
      <h1>Waren Sie seit Ihrem ersten Besuch wieder bei „${esc(act.title)}“?</h1>
      <p class="muted mt-2">Viele kommen einfach wieder, ohne sich neu anzumelden. Ihre Antwort hilft uns zu verstehen, ob CIRUNO wirkt.</p>
      <div class="stack mt-6">
        ${btn('Ja, mehrmals', { href: `#/rueckfrage/${r.id}?a=multi`, block: true, size: 'lg' })}
        ${btn('Ja, einmal', { href: `#/rueckfrage/${r.id}?a=once`, block: true, size: 'lg', variant: 'secondary' })}
        ${btn('Nein', { href: `#/rueckfrage/${r.id}?a=no`, block: true, size: 'lg', variant: 'secondary' })}
      </div>`, r);
  },
  actions: { incident: (el, e, ctx) => reportDialog(reg(ctx.params.id).actId, { incident: true }) },
};
