// Anbieter: Aktivitätenliste und Teilnehmerliste pro Termin (ANB-06–08, ANB-13)
import { store, S, activity, contact, occList, counts, pickupTime } from '../../data/store.js';
import { icon, btn, esc, badge, alertBox, field, empty } from '../../components/ui.js';
import { shortDate, longDate, numDate, relativeDay } from '../../data/dates.js';
import { toast, openDialog, confirmDialog } from '../../components/overlay.js';
import { statusBadge, STATUS, STATUS_HELP, historyList } from '../../components/status.js';
import { PROVIDER_ID } from './nav.js';
import { PROVIDER_ACTS, pickupButtons } from './overview.js';
import { api, provider as prov, loadBookingList, loadProvider } from '../../data/api.js';

const SIM = '<span class="action-row__sub" style="font-style:italic">Simulation: wird noch nicht gespeichert</span>';

/** Zusatzhinweis für veröffentlichte Aktivitäten (der Status selbst kommt vom Server) */
function liveBadge(a) {
  if (a.status !== 'published') return statusBadge(a.status);
  if (a.public === false) return badge('nicht öffentlich', 'warning', 'triangle-alert');
  if (a.placeChangePending) return badge('Ortsänderung wird geprüft', 'warning', 'hourglass');
  if (a.confirmedAt < '2026-10-27') return badge('Bitte bestätigen', 'warning', 'refresh-cw');
  return statusBadge('published');
}

const GROUPS = [
  ['Braucht Ihre Bearbeitung', ['changes_requested', 'draft']],
  ['Beim CIRUNO-Team', ['submitted', 'in_review']],
  ['Nicht öffentlich', ['suspended', 'rejected']],
];

function item(a, focus) {
  const editHref = `#/anbieter/neu?id=${encodeURIComponent(a.id)}&schritt=1`;
  const buttons = [
    a.editable ? btn(a.status === 'draft' ? 'Weiter bearbeiten' : 'Überarbeiten', { href: editHref, size: 'sm', icon: 'pencil' }) : '',
    a.status === 'submitted' ? btn('Einreichung zurückziehen', { action: 'withdraw', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(a.id)}"` }) : '',
    btn('Verlauf', { action: 'history', size: 'sm', variant: 'secondary', icon: 'clock', attrs: `data-id="${esc(a.id)}"` }),
  ].join('');
  const reason = a.statusReason && ['changes_requested', 'rejected', 'suspended'].includes(a.status);
  return `<div class="queue-item ${focus ? 'is-focus' : ''}" id="akt-${esc(a.id)}">
    <div><p class="queue-item__title">${esc(a.title || 'Ohne Titel')} ${statusBadge(a.status)}</p>
      <p class="queue-item__sub">${esc(STATUS_HELP[a.status] || '')}</p>
      ${reason ? `<p class="small mt-2"><strong>Begründung des CIRUNO-Teams:</strong> „${esc(a.statusReason)}“</p>` : ''}
      ${a.status === 'suspended' && a.futureBookings ? `<p class="small mt-2">${a.futureBookings} bestehende Anmeldung${a.futureBookings === 1 ? '' : 'en'} bleiben gültig. Die Personen sehen in ihren Terminen einen Hinweis.</p>` : ''}
      <p class="queue-item__sub">${[a.submittedAt ? `eingereicht ${numDate(a.submittedAt.slice(0, 10))}` : '', a.statusChangedAt ? `Stand ${numDate(a.statusChangedAt.slice(0, 10))}` : ''].filter(Boolean).join(' · ')}</p></div>
    <div class="btn-row">${buttons}</div></div>`;
}

export const list = {
  area: 'provider',
  title: 'Aktivitäten',
  render(params, query) {
    const head = `<div class="workspace__head"><h1>Aktivitäten</h1>${btn('Neue Aktivität', { href: '#/anbieter/neu', icon: 'plus' })}</div>`;
    if (!prov.loaded) return `${head}<p class="muted mt-4" role="status" data-loading>Ihre Aktivitäten werden geladen …</p>`;
    if (prov.error) return `${head}<div class="mt-4">${alertBox('Konnte nicht geladen werden', esc(prov.error), 'danger')}</div>`;
    const all = prov.data.activities;
    const acts = PROVIDER_ACTS().filter((a) => a.status === 'published');
    const sections = GROUPS.map(([title, sts]) => [title, all.filter((a) => sts.includes(a.status))]).filter(([, xs]) => xs.length);
    if (!all.length) return `${head}<div class="mt-4">${empty({ ic: 'plus', title: 'Noch keine Aktivitäten', text: 'Legen Sie Ihre erste Aktivität an. Sie können sie als Entwurf speichern und später einreichen.', action: btn('Neue Aktivität anlegen', { href: '#/anbieter/neu', icon: 'plus' }) })}</div>`;
    return `${head}
      ${sections.map(([title, xs], i) => `<h2 class="${i ? 'mt-8' : ''}" style="font-size:1.25rem">${title}</h2><div class="card mt-4">${xs.map((a) => item(a, a.id === query.id)).join('')}</div>`).join('')}
      <h2 class="${sections.length ? 'mt-8' : ''}" style="font-size:1.25rem">Veröffentlicht</h2>
      <div class="table-wrap mt-4"><table class="table"><thead><tr><th>Aktivität</th><th>Nächster Termin</th><th>Angemeldet</th><th>Neue</th><th>Status</th><th><span class="sr-only">Aktion</span></th></tr></thead><tbody>
      ${acts.length ? '' : '<tr><td colspan="6" class="muted">Noch keine veröffentlichten Aktivitäten.</td></tr>'}
      ${acts.map((a) => { const o = occList(a, 1)[0]; if (!o) return `<tr><td><strong>${esc(a.title)}</strong></td><td colspan="3" class="muted">Kein kommender Termin</td><td>${liveBadge(a)}</td><td>${btn('Öffnen', { href: `#/anbieter/aktivitaet/${a.id}`, size: 'sm', variant: 'secondary' })}</td></tr>`; const c = counts(a, o.date); return `<tr><td><strong>${esc(a.title)}</strong><br><span class="muted">${esc(a.recurringLabel)}</span></td><td>${shortDate(o.date)}, ${o.time}</td><td>${c.total}</td><td>${c.fresh}</td><td>${liveBadge(a)}</td><td>${btn('Öffnen', { href: `#/anbieter/aktivitaet/${a.id}`, size: 'sm', variant: 'secondary' })}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  },
  mount(root, params, query, ctx) {
    if (root.querySelector('[data-loading]')) {
      loadProvider().catch((e) => { prov.error = e.message; prov.loaded = true; }).then(() => ctx.rerender({ focus: false }));
      return;
    }
    // Stand im Hintergrund auffrischen (z. B. Entscheidung des Teams); neu zeichnen nur bei Änderungen
    const sig = () => JSON.stringify((prov.data?.activities || []).map((a) => [a.id, a.status, a.statusReason, a.futureBookings]));
    const before = sig();
    if (list.justRefreshed) list.justRefreshed = false;
    else loadProvider().then(() => { if (sig() !== before) { list.justRefreshed = true; ctx.rerender({ focus: false }); } }).catch(() => {});
    if (query.id) root.querySelector(`#akt-${CSS.escape(query.id)}`)?.scrollIntoView({ block: 'center' });
  },
  actions: {
    withdraw: async (el, e, ctx) => {
      const ok = await confirmDialog({ title: 'Einreichung zurückziehen?', text: 'Die Aktivität wird wieder zum Entwurf. Das CIRUNO-Team prüft sie erst, wenn Sie sie erneut einreichen.', confirm: 'Zurückziehen' });
      if (!ok) return;
      try { await api(`/api/provider/activities/${encodeURIComponent(el.dataset.id)}/withdraw`, { method: 'POST', body: {} }); }
      catch (err) { toast(err.message, 'triangle-alert'); await loadProvider().catch(() => {}); ctx.rerender({ focus: false }); return; }
      await loadProvider().catch(() => {});
      toast('Zurückgezogen. Die Aktivität ist wieder ein Entwurf.');
      ctx.rerender({ focus: false });
    },
    history: async (el) => {
      let body;
      try { const r = await api(`/api/provider/activities/${encodeURIComponent(el.dataset.id)}`); body = historyList(r.history); }
      catch (err) { body = alertBox('Konnte nicht geladen werden', esc(err.message), 'danger'); }
      openDialog({ title: 'Verlauf', body });
    },
  },
};

export const detail = {
  area: 'provider',
  title: (p) => activity(p.id)?.title || 'Aktivität',
  render(params, query) {
    const a = activity(params.id);
    if (!a || a.providerId !== PROVIDER_ID) return empty({ title: 'Aktivität nicht gefunden', text: 'Sie können nur Aktivitäten Ihrer Gruppe sehen.', action: btn('Zu den Aktivitäten', { href: '#/anbieter/aktivitaeten' }) });
    const occs = occList(a, 6);
    const date = query.termin || occs[0]?.date;
    if (!date) return `<a class="backlink" href="#/anbieter/aktivitaeten">${icon('chevron-left')}Alle Aktivitäten</a><div class="workspace__head"><h1>${esc(a.title)}</h1><div class="row">${liveBadge(a)}</div></div>${alertBox(a.status === 'published' ? 'Keine kommenden Termine' : STATUS[a.status]?.[0] || 'Nicht veröffentlicht', a.status === 'published' ? 'Für diese Aktivität gibt es keinen kommenden Termin.' : esc(STATUS_HELP[a.status] || ''), 'info')}<div class="mt-4">${btn('Zur Übersicht', { href: `#/anbieter/aktivitaeten?id=${encodeURIComponent(a.id)}`, variant: 'secondary' })}</div>`;
    const list = prov.lists[`${a.id}_${date}`];
    if (!list || list.error) {
      return `<a class="backlink" href="#/anbieter/aktivitaeten">${icon('chevron-left')}Alle Aktivitäten</a><div class="workspace__head"><h1>${esc(a.title)}</h1></div>
        ${list?.error ? `${alertBox('Die Teilnehmerliste konnte nicht geladen werden', esc(list.error), 'danger')}<div class="mt-4">${btn('Noch einmal versuchen', { action: 'reload-list', variant: 'secondary' })}</div>` : '<p class="muted mt-4" role="status" data-loading-list>Teilnehmerliste wird geladen …</p>'}`;
    }
    const people = list.bookings;
    const c = list.counts;
    const fresh = people.filter((p) => p.firstVisit);
    const pick = list.pickup;
    const cancelledDate = (a.cancelledDates || []).includes(date);

    return `<a class="backlink no-print" href="#/anbieter/aktivitaeten">${icon('chevron-left')}Alle Aktivitäten</a>
      <div class="workspace__head"><div><h1>${esc(a.title)}</h1><p class="muted mt-2">${esc(a.recurringLabel)}, ${a.rule.time} Uhr · ${esc(a.place.name)}</p></div><div class="row no-print">${liveBadge(a)}</div></div>
      ${a.placeChangePending ? alertBox('Ortsänderung wird geprüft', `Neuer Ort: ${esc(a.placeChangePending)}. Bis zur Freigabe durch das CIRUNO-Team (meist 2 Werktage) gilt der bisherige Ort.`, 'warning') : ''}
      <nav class="tabs no-print mt-4" aria-label="Termine">${occs.map((o) => `<a class="tab ${o.date === date ? 'is-active' : ''}" href="#/anbieter/aktivitaet/${a.id}?termin=${o.date}" ${o.date === date ? 'aria-current="page"' : ''}>${relativeDay(o.date) === 'Morgen' ? 'Morgen' : shortDate(o.date)}</a>`).join('')}</nav>

      <div class="grid-2 mt-6" style="align-items:start">
        <section class="card">
          <div class="card--pad row row--between" style="padding-bottom:12px"><div><h2 style="font-size:1.25rem">Teilnehmerliste (${people.length})</h2><p class="muted small">${longDate(date)}, ${a.rule.time} Uhr</p></div>${btn('Drucken', { action: 'print', size: 'sm', variant: 'secondary', icon: 'printer' })}</div>
          ${cancelledDate ? `<div class="card--pad">${alertBox('Termin abgesagt', 'Alle Angemeldeten wurden informiert.', 'warning')}</div>` : ''}
          <div>${people.map((p) => `<div class="attendee"><div style="flex:1"><span class="attendee__name">${esc(p.firstName)}</span>
              <div class="attendee__extra">${[p.companions ? `+${p.companions} Begleitung` : '', p.callWish ? 'wünscht Vorab-Anruf (übernimmt das CIRUNO-Team)' : '', p.question ? 'hat eine Frage gestellt' : ''].filter(Boolean).join(' · ')}</div></div>
              ${p.firstVisit ? badge('Erstbesuch', 'welcome', 'hand-heart') : badge('kennt die Gruppe', '')}</div>`).join('')}
            ${people.length ? '' : '<div class="attendee"><span class="muted">Noch keine Anmeldungen für diesen Termin.</span></div>'}
            ${list.cancelled ? `<div class="attendee"><span class="muted small">${list.cancelled} ${list.cancelled === 1 ? 'Abmeldung' : 'Abmeldungen'}</span></div>` : ''}</div>
          <p class="card--pad small" style="padding-top:12px;padding-bottom:0"><strong>${c.total} ${c.total === 1 ? 'Person' : 'Personen'}</strong> insgesamt${a.signup?.limited ? ` von ${a.signup.seats} Plätzen` : ''}, davon ${c.fresh} neu. Begleitpersonen sind mitgezählt.</p>
          <p class="small muted card--pad" style="padding-top:12px"><strong>Vertraulich.</strong> Ausgedruckte Listen bitte nach dem Termin vernichten. Sie sehen nur Vornamen; Kontaktdaten gibt CIRUNO nicht weiter. Online ist die Liste bis 7 Tage nach dem Termin sichtbar.</p>
        </section>

        <div class="stack">
          <section class="card card--pad"><h2 style="font-size:1.25rem">Neue an diesem Termin: ${fresh.length}</h2>
            ${fresh.length ? (pick?.confirmedBy ? `<div class="mt-4">${alertBox(pick.confirmedBy === 'cancel' ? 'Termin fällt aus' : `${esc(contact(pick.confirmedBy).name)} holt ab`, `Treffpunkt: ${esc(a.meeting.label)}, ${pickupTime(a)} Uhr`, 'success')}</div>`
              : `<p class="mt-2 muted">Wer holt ${fresh.map((p) => esc(p.firstName)).join(' und ')} um ${pickupTime(a)} Uhr am Treffpunkt ab?</p><div class="mt-4">${pickupButtons({ actId: a.id, date })}</div>`) : '<p class="mt-2 muted">Keine Neuen angemeldet.</p>'}
          </section>
          <section class="card card--pad"><h2 style="font-size:1.25rem">Für Neue</h2>
            <p class="mt-2"><strong>Ansprechperson:</strong> ${esc(contact(a.contact).fullName)}<br><strong>Vertretung:</strong> ${esc(contact(a.deputy).fullName)}<br><strong>Treffpunkt:</strong> ${esc(a.meeting.label)}</p></section>
          <section class="card no-print"><div class="action-list">
            <div class="action-row" data-testid="no-cancel-hint"><span class="action-row__icon">${icon('info')}</span><span class="action-row__text"><span class="action-row__title">Termin absagen oder Ort ändern</span><span class="action-row__sub">Geht hier noch nicht automatisch: Angemeldete würden nicht benachrichtigt. Bitte melden Sie sich beim CIRUNO-Team – wir informieren alle Angemeldeten.</span></span></div>
            ${a.public ? `<a class="action-row" href="#/aktivitaet/${a.id}">`: '<span hidden>'}<span class="action-row__icon">${icon('eye')}</span><span class="action-row__text"><span class="action-row__title">So sehen Interessierte die Seite</span></span>${icon('chevron-right')}${a.public ? '</a>' : '</span>'}
          </div></section>
        </div>
      </div>`;
  },
  mount(root, params, query, ctx) {
    if (!root.querySelector('[data-loading-list]')) return;
    const a = activity(params.id);
    const date = query.termin || occList(a, 1)[0]?.date;
    loadBookingList(a.id, date).catch((e) => { prov.lists[`${a.id}_${date}`] = { error: e.message }; }).then(() => ctx.rerender({ focus: false }));
  },
  actions: {
    'reload-list': (el, e, ctx) => { const a = activity(ctx.params.id); delete prov.lists[`${a.id}_${ctx.query.termin || occList(a, 1)[0]?.date}`]; ctx.rerender({ focus: false }); },
    pickup: async (el, e, ctx) => {
      const [actId, date] = el.dataset.occ.split('_');
      const who = el.dataset.who;
      el.disabled = true;
      try {
        await api('/api/provider/pickups', { method: 'POST', body: { activityId: actId, date, confirmedBy: who } });
      } catch (err) { el.disabled = false; toast(err.message, 'circle-alert'); return; }
      await loadBookingList(actId, date).catch(() => {});
      toast(who === 'cancel' ? 'Termin als ausgefallen markiert. Die Benachrichtigung der Angemeldeten ist noch nicht angebunden.' : `Gespeichert: ${contact(who).name} holt die Neuen ab.`);
      ctx.rerender({ focus: false });
    },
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
        body: `${alertBox('Warum wird das geprüft?', 'Damit Neue sicher an einem öffentlichen Ort ankommen, prüft das CIRUNO-Team jede Ortsänderung vor der Veröffentlichung, meist innerhalb von 2 Werktagen.', 'info', 'shield-check')}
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
