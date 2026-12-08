// Anbieter: Aktivitätenliste und Teilnehmerliste pro Termin (ANB-06–08, ANB-13)
import { store, S, activity, contact, occList, counts, pickupTime } from '../../data/store.js';
import { icon, btn, esc, badge, alertBox, field, empty } from '../../components/ui.js';
import { shortDate, longDate, numDate, relativeDay } from '../../data/dates.js';
import { toast, openDialog } from '../../components/overlay.js';
import { PROVIDER_ID } from './nav.js';
import { PROVIDER_ACTS, confirmPickup, pickupButtons } from './overview.js';

function statusBadge(a) {
  if (a.placeChangePending) return badge('Ortsänderung wird geprüft', 'warning', 'hourglass');
  if (a.paused) return badge('pausiert', '');
  if (a.confirmedAt < '2026-10-27') return badge('Bitte bestätigen', 'warning', 'refresh-cw');
  return badge('online', 'success', 'check');
}

export const list = {
  area: 'provider',
  title: 'Aktivitäten',
  render() {
    const acts = PROVIDER_ACTS();
    const pend = S().pending.filter((p) => p.providerId === PROVIDER_ID);
    return `<div class="workspace__head"><h1>Aktivitäten</h1>${btn('Neue Aktivität', { href: '#/anbieter/neu', icon: 'plus' })}</div>
      ${pend.length ? `<h2 style="font-size:1.25rem">In Prüfung</h2><div class="card mt-4">${pend.map((p) => `<div class="list-item"><span class="list-item__main"><span class="list-item__title">${esc(p.title)}</span><span class="list-item__sub">Eingereicht am ${numDate(p.submittedAt)} · Das SENCON-Team prüft innerhalb von 2 Werktagen.</span></span>${badge(p.rejected ? 'Rückfrage vom Team' : 'in Prüfung', p.rejected ? 'danger' : 'warning', 'hourglass')}</div>`).join('')}</div>` : ''}
      <h2 class="${pend.length ? 'mt-8' : ''}" style="font-size:1.25rem">Veröffentlicht</h2>
      <div class="table-wrap mt-4"><table class="table"><thead><tr><th>Aktivität</th><th>Nächster Termin</th><th>Angemeldet</th><th>Neue</th><th>Status</th><th><span class="sr-only">Aktion</span></th></tr></thead><tbody>
      ${acts.map((a) => { const o = occList(a, 1)[0]; const c = counts(a, o.date); return `<tr><td><strong>${esc(a.title)}</strong><br><span class="muted">${esc(a.recurringLabel)}</span></td><td>${shortDate(o.date)}, ${o.time}</td><td>${c.total}</td><td>${c.fresh}</td><td>${statusBadge(a)}</td><td>${btn('Öffnen', { href: `#/anbieter/aktivitaet/${a.id}`, size: 'sm', variant: 'secondary' })}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  },
};

export const detail = {
  area: 'provider',
  title: (p) => activity(p.id)?.title || 'Aktivität',
  render(params, query) {
    const a = activity(params.id);
    if (!a || a.providerId !== PROVIDER_ID) return empty({ title: 'Aktivität nicht gefunden', text: 'Sie können nur Aktivitäten Ihrer Gruppe sehen.', action: btn('Zu den Aktivitäten', { href: '#/anbieter/aktivitaeten' }) });
    const occs = occList(a, 6);
    const date = query.termin || occs[0].date;
    const others = S().otherRegs.filter((r) => r.actId === a.id && r.date === date);
    const own = S().regs.filter((r) => r.actId === a.id && r.date === date && r.status === 'active').map((r) => ({ firstName: S().user?.firstName || 'Testperson', firstVisit: r.firstVisit, companions: r.companions, callWish: !!r.callWish, question: r.question, own: true, id: r.id }));
    const cancelledOwn = S().regs.filter((r) => r.actId === a.id && r.date === date && r.status === 'cancelled');
    const people = [...others, ...own];
    const c = counts(a, date);
    const fresh = people.filter((p) => p.firstVisit);
    const pick = S().pickups.find((p) => p.actId === a.id && p.date === date);
    const cancelledDate = (a.cancelledDates || []).includes(date);
    const unknown = Math.max(0, c.total - people.reduce((n, p) => n + 1 + (p.companions || 0), 0));

    return `<a class="backlink no-print" href="#/anbieter/aktivitaeten">${icon('chevron-left')}Alle Aktivitäten</a>
      <div class="workspace__head"><div><h1>${esc(a.title)}</h1><p class="muted mt-2">${esc(a.recurringLabel)}, ${a.rule.time} Uhr · ${esc(a.place.name)}</p></div><div class="row no-print">${statusBadge(a)}</div></div>
      ${a.placeChangePending ? alertBox('Ortsänderung wird geprüft', `Neuer Ort: ${esc(a.placeChangePending)}. Bis zur Freigabe durch das SENCON-Team (meist 2 Werktage) gilt der bisherige Ort.`, 'warning') : ''}
      <nav class="tabs no-print mt-4" aria-label="Termine">${occs.map((o) => `<a class="tab ${o.date === date ? 'is-active' : ''}" href="#/anbieter/aktivitaet/${a.id}?termin=${o.date}" ${o.date === date ? 'aria-current="page"' : ''}>${relativeDay(o.date) === 'Morgen' ? 'Morgen' : shortDate(o.date)}</a>`).join('')}</nav>

      <div class="grid-2 mt-6" style="align-items:start">
        <section class="card">
          <div class="card--pad row row--between" style="padding-bottom:12px"><div><h2 style="font-size:1.25rem">Teilnehmerliste</h2><p class="muted small">${longDate(date)}, ${a.rule.time} Uhr</p></div>${btn('Drucken', { action: 'print', size: 'sm', variant: 'secondary', icon: 'printer' })}</div>
          ${cancelledDate ? `<div class="card--pad">${alertBox('Termin abgesagt', 'Alle Angemeldeten wurden informiert.', 'warning')}</div>` : ''}
          <div>${people.map((p) => `<div class="attendee"><div style="flex:1"><span class="attendee__name">${esc(p.firstName)}${p.own ? ' <span class="small muted">(Ihre Testperson)</span>' : ''}</span>
              <div class="attendee__extra">${[p.companions ? `+${p.companions} Begleitung` : '', p.callWish ? 'wünscht Vorab-Anruf (übernimmt das SENCON-Team)' : '', p.question ? 'hat eine Frage gestellt' : ''].filter(Boolean).join(' · ')}</div></div>
              ${p.firstVisit ? badge('Erstbesuch', 'welcome', 'hand-heart') : badge('kennt die Gruppe', '')}</div>`).join('')}
            ${unknown ? `<div class="attendee"><span class="muted small">+ ${unknown} weitere Anmeldungen (Beispieldaten)</span></div>` : ''}
            ${cancelledOwn.length ? `<div class="attendee"><span class="muted small">${cancelledOwn.length} kurzfristige Abmeldung</span></div>` : ''}</div>
          <p class="small muted card--pad" style="padding-top:12px"><strong>Vertraulich.</strong> Ausgedruckte Listen bitte nach dem Termin vernichten. Sie sehen nur Vornamen; Kontaktdaten gibt SENCON nicht weiter. Online ist die Liste bis 7 Tage nach dem Termin sichtbar.</p>
        </section>

        <div class="stack">
          <section class="card card--pad"><h2 style="font-size:1.25rem">Neue an diesem Termin: ${fresh.length}</h2>
            ${fresh.length ? (pick?.confirmedBy ? `<div class="mt-4">${alertBox(pick.confirmedBy === 'cancel' ? 'Termin fällt aus' : `${esc(contact(pick.confirmedBy).name)} holt ab`, `Treffpunkt: ${esc(a.meeting.label)}, ${pickupTime(a)} Uhr`, 'success')}</div>`
              : `<p class="mt-2 muted">Wer holt ${fresh.map((p) => esc(p.firstName)).join(' und ')} um ${pickupTime(a)} Uhr am Treffpunkt ab?</p><div class="mt-4">${pickupButtons({ actId: a.id, date })}</div>`) : '<p class="mt-2 muted">Keine Neuen angemeldet.</p>'}
          </section>
          <section class="card card--pad"><h2 style="font-size:1.25rem">Für Neue</h2>
            <p class="mt-2"><strong>Ansprechperson:</strong> ${esc(contact(a.contact).fullName)}<br><strong>Vertretung:</strong> ${esc(contact(a.deputy).fullName)}<br><strong>Treffpunkt:</strong> ${esc(a.meeting.label)}</p></section>
          <section class="card no-print"><div class="action-list">
            <button class="action-row" type="button" data-action="cancel-date" data-date="${date}"><span class="action-row__icon">${icon('x')}</span><span class="action-row__text"><span class="action-row__title">Diesen Termin absagen</span><span class="action-row__sub">Alle Angemeldeten werden sofort informiert</span></span></button>
            <button class="action-row" type="button" data-action="change-place"><span class="action-row__icon">${icon('map-pin')}</span><span class="action-row__text"><span class="action-row__title">Ort oder Treffpunkt ändern</span><span class="action-row__sub">Wird vor Veröffentlichung vom Team geprüft</span></span></button>
            <button class="action-row" type="button" data-action="fresh-ok2"><span class="action-row__icon">${icon('refresh-cw')}</span><span class="action-row__text"><span class="action-row__title">Angaben sind aktuell</span><span class="action-row__sub">Zuletzt bestätigt am ${numDate(a.confirmedAt)}</span></span></button>
            <a class="action-row" href="#/aktivitaet/${a.id}"><span class="action-row__icon">${icon('eye')}</span><span class="action-row__text"><span class="action-row__title">So sehen Interessierte die Seite</span></span>${icon('chevron-right')}</a>
          </div></section>
        </div>
      </div>`;
  },
  actions: {
    pickup: (el, e, ctx) => { confirmPickup(el.dataset.occ, el.dataset.who); if (el.dataset.who === 'cancel') store.update((s) => { const a = s.activities.find((x) => x.id === ctx.params.id); a.cancelledDates = [...(a.cancelledDates || []), el.dataset.occ.split('_')[1]]; }); ctx.rerender({ focus: false }); },
    'cancel-date': (el, e, ctx) => openDialog({
      title: 'Termin absagen?',
      body: `<p>${longDate(el.dataset.date)}. Alle Angemeldeten bekommen sofort eine Nachricht${'.'}</p>${field({ id: 'why', label: 'Grund (wird den Angemeldeten angezeigt)', value: 'Krankheit der Leitung', attrs: 'maxlength="120"' }).replace('class="field ', 'class="field mt-4 ')}`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Termin absagen', value: 'yes', variant: 'danger' }],
      onAction: (v) => { if (v !== 'yes') return; store.update((s) => { const a = s.activities.find((x) => x.id === ctx.params.id); a.cancelledDates = [...(a.cancelledDates || []), el.dataset.date]; }); toast('Termin abgesagt. Alle Angemeldeten wurden informiert.'); ctx.rerender({ focus: false }); },
    }),
    'change-place': (el, e, ctx) => {
      const a = activity(ctx.params.id);
      openDialog({
        title: 'Ort oder Treffpunkt ändern',
        body: `${alertBox('Warum wird das geprüft?', 'Damit Neue sicher an einem öffentlichen Ort ankommen, prüft das SENCON-Team jede Ortsänderung vor der Veröffentlichung, meist innerhalb von 2 Werktagen.', 'info', 'shield-check')}
          <div class="mt-4">${field({ id: 'np', label: 'Neuer Ort', value: a.place.name })}${field({ id: 'nm', label: 'Neuer Treffpunkt für Neue', value: a.meeting.label })}</div>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Zur Prüfung senden', value: 'ok' }],
        onAction: (v, d) => {
          if (v !== 'ok') return;
          const np = d.querySelector('#np').value.trim(), nm = d.querySelector('#nm').value.trim();
          store.update((s) => { const x = s.activities.find((y) => y.id === a.id); x.placeChangePending = `${np} (Treffpunkt: ${nm})`; s.placeChanges.unshift({ id: store.nextId('pc'), activityId: a.id, from: `${a.place.name} (Treffpunkt: ${a.meeting.label})`, to: `${np} (Treffpunkt: ${nm})`, submittedAt: '2026-12-07', note: 'Eingereicht durch Gerd Albers' }); });
          toast('Zur Prüfung gesendet. Bis zur Freigabe gilt der bisherige Ort.');
          ctx.rerender({ focus: false });
        },
      });
    },
    'fresh-ok2': (el, e, ctx) => { store.update((s) => { s.activities.find((a) => a.id === ctx.params.id).confirmedAt = '2026-12-07'; }); toast('Danke. Für weitere 6 Wochen bestätigt.'); ctx.rerender({ focus: false }); },
  },
};
