// Interne Team-Konsole (OPS-01–10). Sachlich, dicht, funktional.
import { store, S, activity, contact, provider, occList, counts, logAccess } from '../../data/store.js';
import { icon, btn, esc, badge, alertBox, field, choice } from '../../components/ui.js';
import { shortDate, numDate, relativeDay } from '../../data/dates.js';
import { toast, openDialog, confirmDialog } from '../../components/overlay.js';
import { TIME_TASKS } from '../../data/seed.js';
import { confirmPickup, newcomersFor } from '../provider/overview.js';
import { contactType } from '../person/signup.js';

const head = (title, sub = '', right = '') => `<div class="workspace__head"><div><h1>${title}</h1>${sub ? `<p class="muted mt-2 small">${sub}</p>` : ''}</div>${right}</div>`;
const section = (title, count, inner, hint = '') => `<section class="mt-6"><div class="row row--between"><h2 style="font-size:1.125rem">${title} ${count !== null ? badge(String(count), count ? 'warning' : 'success') : ''}</h2>${hint ? `<span class="small muted">${hint}</span>` : ''}</div><div class="card mt-2">${inner}</div></section>`;
const none = (t) => `<div class="queue-item"><span class="muted small">${t}</span></div>`;
const actTitle = (id) => esc(activity(id)?.title || id);

// ---------- Tagesliste ----------
export const daily = {
  area: 'team', title: 'Tagesliste',
  render() {
    const s = S();
    const safety = s.reports.filter((r) => r.safety && r.status === 'neu');
    const picks = s.pickups.filter((p) => !p.confirmedBy && !p.teamCalled);
    const calls = [...s.otherRegs.filter((r) => r.callWish).map((r) => ({ name: r.firstName, actId: r.actId, date: r.date, done: r.callDone, phone: '0152 555 0188', other: r.id })),
      ...s.regs.filter((r) => r.callWish && r.status === 'active').map((r) => ({ name: s.user?.firstName || 'Testperson', actId: r.actId, date: r.date, done: r.callWish.status !== 'offen', phone: r.callWish.phone, reg: r.id }))];
    const esc48 = s.questions.filter((q) => !q.answer && q.escalated);
    const np = s.notPickedUp.filter((n) => n.status !== 'erledigt');
    return `${head('Tagesliste', 'Montag, 7. Dezember 2026 · 9:00 Uhr Durchsicht, 15:00 Uhr fehlende Abholbestätigungen')}
      ${section('Sicherheitsrelevante Meldungen (Erstreaktion ≤ 24 h)', safety.length, safety.length ? safety.map((r) => `<div class="queue-item"><div><p class="queue-item__title">${badge('Sicherheit', 'danger', 'triangle-alert')} ${esc(r.kind)} · ${actTitle(r.actId)}</p><p class="queue-item__sub">Eingang ${esc(r.at.replace('T', ', '))} · „${esc(r.text)}“</p></div>${btn('Bearbeiten', { href: '#/team/meldungen', size: 'sm' })}</div>`).join('') : none('Keine offenen sicherheitsrelevanten Meldungen.'))}
      ${section('Abholbestätigung fehlt für morgen (ab 15 Uhr anrufen)', picks.length, picks.length ? picks.map((p) => { const a = activity(p.actId); const pr = provider(a.providerId); return `<div class="queue-item"><div><p class="queue-item__title">${actTitle(p.actId)} · ${shortDate(p.date)}, ${a.rule.time} · ${p.newcomers.length || newcomersFor(p.actId, p.date).length} Neue</p><p class="queue-item__sub">${esc(pr.short)} · Ansprechperson ${esc(contact(a.contact).fullName)} ${esc(contact(a.contact).phone)} · Vertretung ${esc(contact(a.deputy).fullName)}</p></div>${btn('Anruf erfassen', { action: 'pick-call', size: 'sm', attrs: `data-occ="${p.actId}_${p.date}"` })}</div>`; }).join('') : none('Alle Abholungen für morgen sind bestätigt.'))}
      ${section('Anrufwünsche (bis 24 h vor Termin)', calls.filter((c) => !c.done).length, calls.map((c) => `<div class="queue-item"><div><p class="queue-item__title">${esc(c.name)} · ${actTitle(c.actId)} · ${shortDate(c.date)}</p><p class="queue-item__sub">Nummer: <button class="link-btn" style="min-height:0;padding:0" type="button" data-action="reveal" data-what="Telefonnummer ${esc(c.name)}" data-val="${esc(c.phone)}">anzeigen (wird protokolliert)</button> · Anbieter übernimmt Anrufe: nein</p></div>${c.done ? badge('erledigt', 'success', 'check') : `<span class="btn-row">${btn('Erledigt', { action: 'call-done', size: 'sm', attrs: `data-reg="${c.reg || ''}" data-other="${c.other || ''}" data-v="erledigt"` })}${btn('Nicht erreicht', { action: 'call-done', size: 'sm', variant: 'secondary', attrs: `data-reg="${c.reg || ''}" data-other="${c.other || ''}" data-v="nicht erreicht"` })}</span>`}</div>`).join('') || none('Keine Anrufwünsche.'))}
      ${section('Eskalierte Fragen (> 48 h ohne Antwort)', esc48.length, esc48.length ? esc48.map((q) => `<div class="queue-item"><div><p class="queue-item__title">${esc(q.from)}: „${esc(q.text)}“</p><p class="queue-item__sub">${actTitle(q.actId)} · gestellt ${esc(q.askedAt.replace('T', ', '))}</p></div>${btn('Bearbeiten', { href: '#/team/fragen', size: 'sm', variant: 'secondary' })}</div>`).join('') : none('Keine eskalierten Fragen.'))}
      ${section('„Nicht abgeholt“ – Folgeanruf innerhalb 1 Werktag', np.length, np.length ? np.map((n) => `<div class="queue-item"><div><p class="queue-item__title">${esc(n.firstName)} · ${actTitle(n.actId)} · ${shortDate(n.date)}</p><p class="queue-item__sub">${esc(n.note || '')} · Eskalationsstufe prüfen (SAFETY §6.3)</p></div>${btn('Folgeanruf erledigt', { action: 'np-done', size: 'sm', attrs: `data-id="${n.id}"` })}</div>`).join('') : none('Keine offenen Fälle.'))}`;
  },
  actions: {
    'pick-call': (el, e, ctx) => {
      const [actId, date] = el.dataset.occ.split('_'); const a = activity(actId);
      openDialog({ title: 'Anruf beim Anbieter erfassen', sheet: false,
        body: `<p class="small">${actTitle(actId)} · ${shortDate(date)}</p><fieldset class="mt-4" style="border:0;padding:0;margin:16px 0 0"><legend class="field__label">Ergebnis</legend>
          ${choice({ name: 'r', value: a.contact, label: `${esc(contact(a.contact).name)} holt ab`, radio: true, checked: true })}${choice({ name: 'r', value: a.deputy, label: `${esc(contact(a.deputy).name)} holt ab`, radio: true })}${choice({ name: 'r', value: 'cancel', label: 'Termin fällt aus (Absage an alle)', radio: true })}${choice({ name: 'r', value: 'none', label: 'Niemand erreicht → Hinweis an Neue um 17 Uhr', radio: true })}</fieldset>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Speichern', value: 'ok' }],
        onAction: (v, d) => {
          if (v !== 'ok') return;
          const r = d.querySelector('input[name=r]:checked').value;
          if (r === 'none') { store.update((s) => { s.pickups.find((p) => p.actId === actId && p.date === date).teamCalled = 'nicht erreicht'; s.regs.filter((x) => x.actId === actId && x.date === date).forEach((x) => { x.pickupUnconfirmed = true; }); }); toast('Erfasst. Neue erhalten mit der Erinnerung den Hinweis.'); }
          else { confirmPickup(el.dataset.occ, r); store.update((s) => { s.pickups.find((p) => p.actId === actId && p.date === date).teamCalled = 'bestätigt'; }); }
          ctx.rerender({ focus: false });
        } });
    },
    'call-done': (el, e, ctx) => {
      store.update((s) => {
        if (el.dataset.reg) s.regs.find((r) => r.id === el.dataset.reg).callWish.status = el.dataset.v;
        if (el.dataset.other) s.otherRegs.find((r) => r.id === el.dataset.other).callDone = true;
      });
      toast(el.dataset.v === 'erledigt' ? 'Als erledigt markiert. Die Nummer wird nach dem Termin gelöscht.' : 'Erfasst. Die Person bekommt eine Nachricht mit dem Team-Telefon.');
      ctx.rerender({ focus: false });
    },
    'np-done': (el, e, ctx) => openDialog({ title: 'Folgeanruf erfassen', sheet: false, body: `${field({ id: 'note', label: 'Notiz', textarea: true, rows: 3, value: 'Person erreicht, entschuldigt. Neuer Termin vereinbart.' })}<fieldset class="mt-4" style="border:0;padding:0;margin:16px 0 0"><legend class="field__label">Maßnahme beim Anbieter</legend>${choice({ name: 'm', value: '1', label: '1. Fall: Gespräch', radio: true, checked: true })}${choice({ name: 'm', value: '2', label: '2. Fall in 8 Wochen: Aktivität aussetzen', radio: true })}${choice({ name: 'm', value: '3', label: '3. Fall: 3 Monate entfernen', radio: true })}</fieldset>`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Speichern', value: 'ok' }],
      onAction: (v) => { if (v !== 'ok') return; store.update((s) => { s.notPickedUp.find((n) => n.id === el.dataset.id).status = 'erledigt'; }); toast('Gespeichert.'); ctx.rerender({ focus: false }); } }),
    reveal: (el) => { logAccess(el.dataset.what); el.outerHTML = `<strong>${esc(el.dataset.val)}</strong>`; toast('Zugriff protokolliert.', 'lock'); },
  },
};

// ---------- Prüfung ----------
export const review = {
  area: 'team', title: 'Prüfung',
  render(params, query) {
    const tab = query.tab || 'anbieter';
    const s = S();
    const provs = s.providers.filter((p) => !p.verified);
    const acts = s.pending;
    const pcs = s.placeChanges.filter((p) => !p.done);
    const tabs = [['anbieter', `Anbieter (${provs.filter((p) => !p.rejected).length})`], ['aktivitaeten', `Aktivitäten (${acts.filter((a) => !a.rejected).length})`], ['orte', `Ortsänderungen (${pcs.length})`]];
    let inner = '';
    if (tab === 'anbieter') inner = provs.length ? provs.map((p) => { const v = p.verification || {}; return `<div class="queue-item"><div><p class="queue-item__title">${esc(p.name)} ${badge(p.type, 'outline')} ${p.rejected ? badge('abgelehnt', 'danger') : ''}</p>
        <p class="queue-item__sub">Verantwortlich: ${esc(p.responsible)} · eingegangen ${numDate(p.since)}${p.reference ? ` · Referenzpartner: ${esc(p.reference)}` : ''}</p>
        <ul class="check-list mt-2 small">${p.type === 'Verein' ? `<li>${icon(v.register ? 'check' : 'hourglass')}<span>Registereintrag ${v.register ? 'geprüft' : 'offen'}</span></li>` : `<li>${icon(v.referenceLetter ? 'check' : 'hourglass')}<span>Schriftliche Bestätigung des Referenzpartners ${v.referenceLetter ? 'liegt vor' : 'fehlt'}</span></li>`}<li>${icon(v.callback ? 'check' : 'hourglass')}<span>Rückruf über unabhängig ermittelte Nummer ${v.callback ? 'erledigt' : 'offen'}</span></li><li>${icon(v.briefing ? 'check' : 'hourglass')}<span>Briefing der Ansprechpersonen ${v.briefing ? 'erledigt' : 'offen'}</span></li></ul>
        <p class="small muted mt-2">${esc(v.note || '')}</p></div>
        <div class="btn-row">${btn('Schritt abhaken', { action: 'prov-step', size: 'sm', variant: 'secondary', attrs: `data-id="${p.id}"` })}${btn('Freischalten', { action: 'prov-ok', size: 'sm', attrs: `data-id="${p.id}"` })}</div></div>`; }).join('') : none('Keine Anbieter in Prüfung.');
    if (tab === 'aktivitaeten') inner = acts.length ? acts.map((a) => `<div class="queue-item"><div><p class="queue-item__title">${esc(a.title)} ${a.rejected ? badge('Rückfrage gesendet', 'danger') : ''}</p>
        <p class="queue-item__sub">${esc(provider(a.providerId).name)} · ${esc(a.reviewReason)} · eingereicht ${numDate(a.submittedAt)} · Frist 2 Werktage</p>
        <p class="queue-item__sub">Ort: ${esc(a.placeName)} · Ansprechperson ${esc(contact(a.contact)?.name || a.contact)}, Vertretung ${esc(contact(a.deputy)?.name || a.deputy)}</p>
        <ul class="check-list mt-2 small"><li>${icon('check')}<span>Pflichtfelder der Erwartungskarte vollständig</span></li><li>${icon('check')}<span>Keine Links, keine Vorauszahlung</span></li><li>${icon('hourglass')}<span>Ort öffentlich? (manuell prüfen)</span></li>${provider(a.providerId).verified ? `<li>${icon('check')}<span>Anbieter geprüft</span></li>` : `<li>${icon('triangle-alert')}<span>Anbieter noch nicht freigeschaltet: Veröffentlichung erst danach</span></li>`}</ul></div>
        <div class="btn-row">${btn('Rückfrage', { action: 'act-no', size: 'sm', variant: 'secondary', attrs: `data-id="${a.id}"` })}${btn('Freigeben', { action: 'act-ok', size: 'sm', attrs: `data-id="${a.id}"`, disabled: !provider(a.providerId).verified })}</div></div>`).join('') : none('Keine Aktivitäten in Prüfung.');
    if (tab === 'orte') inner = pcs.length ? pcs.map((p) => `<div class="queue-item"><div><p class="queue-item__title">${actTitle(p.activityId)}</p><p class="queue-item__sub">Bisher: ${esc(p.from)}<br>Neu: <strong>${esc(p.to)}</strong></p><p class="small muted mt-2">${esc(p.note)} · eingereicht ${numDate(p.submittedAt)}</p></div>
        <div class="btn-row">${btn('Ablehnen', { action: 'pc', size: 'sm', variant: 'secondary', attrs: `data-id="${p.id}" data-v="no"` })}${btn('Freigeben', { action: 'pc', size: 'sm', attrs: `data-id="${p.id}" data-v="yes"` })}</div></div>`).join('') : none('Keine Ortsänderungen offen.');
    return `${head('Prüfung', 'Neue Anbieter, Aktivitäten in den ersten 8 Wochen und jede Änderung von Ort oder Treffpunkt werden vor Veröffentlichung geprüft.')}
      <nav class="tabs" aria-label="Prüfbereiche">${tabs.map(([k, l]) => `<a class="tab ${tab === k ? 'is-active' : ''}" href="#/team/pruefung?tab=${k}" ${tab === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
      <div class="card mt-4">${inner}</div>`;
  },
  actions: {
    'prov-step': (el, e, ctx) => { store.update((s) => { const v = s.providers.find((p) => p.id === el.dataset.id).verification; if (v.register === false) v.register = true; else if (!v.callback) v.callback = true; else if (v.referenceLetter === false) v.referenceLetter = true; else v.briefing = true; }); ctx.rerender({ focus: false }); },
    'prov-ok': async (el, e, ctx) => {
      const p = provider(el.dataset.id); const v = p.verification;
      const missing = (p.type === 'Verein' ? !v.register : !v.referenceLetter) || !v.callback || !v.briefing;
      if (missing) { await confirmDialog({ title: 'Noch nicht vollständig', text: 'Freischalten ist erst möglich, wenn alle Prüfschritte erledigt sind. Haken Sie die offenen Schritte zuerst ab.', confirm: 'Verstanden', cancel: 'Schließen' }); return; }
      store.update((s) => { const x = s.providers.find((y) => y.id === p.id); x.verified = true; x.verifiedAt = '2026-12-07'; });
      toast(`${p.name} ist freigeschaltet.`); ctx.rerender({ focus: false });
    },
    'act-ok': (el, e, ctx) => {
      const pend = S().pending.find((a) => a.id === el.dataset.id);
      store.update((s) => {
        s.pending = s.pending.filter((a) => a.id !== pend.id);
        s.activities.push(pend.draft ? fromDraft(pend) : fromSeed(pend));
      });
      toast('Freigegeben. Die Aktivität ist jetzt für alle sichtbar.');
      ctx.rerender({ focus: false });
    },
    'act-no': (el, e, ctx) => openDialog({ title: 'Rückfrage an den Anbieter', sheet: false, body: field({ id: 'msg', label: 'Nachricht', textarea: true, rows: 4, value: 'Bitte ergänzen Sie ein Foto vom Treffpunkt und die nächste Haltestelle.' }),
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Senden', value: 'ok' }],
      onAction: (v) => { if (v !== 'ok') return; store.update((s) => { s.pending.find((a) => a.id === el.dataset.id).rejected = true; }); toast('Rückfrage gesendet.'); ctx.rerender({ focus: false }); } }),
    pc: (el, e, ctx) => {
      store.update((s) => {
        const p = s.placeChanges.find((x) => x.id === el.dataset.id); p.done = el.dataset.v;
        const a = s.activities.find((x) => x.id === p.activityId);
        if (a) { if (el.dataset.v === 'yes' && a.placeChangePending) { const m = p.to.match(/^(.*) \(Treffpunkt: (.*)\)$/); if (m) { a.place.name = m[1]; a.meeting.label = m[2]; } } a.placeChangePending = null; }
      });
      toast(el.dataset.v === 'yes' ? 'Ortsänderung freigegeben. Angemeldete werden informiert.' : 'Abgelehnt. Der Anbieter wird informiert.');
      ctx.rerender({ focus: false });
    },
  },
};

// Beispiel a14 (Boule) als vollständige Aktivität, damit die Freigabe sichtbar wird
function fromSeed(p) {
  return {
    id: p.id, providerId: p.providerId, title: p.title, categories: p.categories, photo: 'wald', photoPos: 'center',
    rule: { freq: 'weekly', time: '14:30', first: '2026-12-10' }, durationMin: 120, district: p.district, distanceKm: 2.8,
    place: { name: p.placeName, address: 'Parkallee 1, 54326 Musterstadt' },
    what: 'Wir spielen Boule auf der Bahn im Stadtpark. Kugeln zum Ausleihen sind da, die Regeln erklären wir in fünf Minuten.',
    schedule: [['14:30', 'Begrüßung und kurze Regelerklärung'], ['14:45', 'Spielen in kleinen Teams'], ['16:00', 'Wer mag, trinkt noch einen Tee am Kiosk']],
    effort: 1, effortNote: 'Viel Stehen, kurze Wege. Zwischendurch Pausen auf der Bank.', group: [6, 12], ageMix: 'gemischt, meist 55 bis 80',
    cost: { kind: 'free', note: '' }, bring: 'Wetterfeste Kleidung', skills: 'keine', signup: { limited: false },
    access: { stepfree: 'ja', seating: true, wc: false, transit: 'Bus 4, Haltestelle Stadtpark (150 m)' },
    weather: 'Bei Regen fällt der Termin aus. Absage spätestens 2 Stunden vorher per Nachricht.', outdoor: true,
    contact: 'jacques', deputy: 'monique', meeting: { label: 'Am Eingang Parkallee', text: 'Am großen Parktor, direkt an der Bushaltestelle.', photo: null, sketch: 'tor' },
    description: 'Neu auf SENCON.', regCount: 0, newCount: 0, confirmedAt: '2026-12-07', recurringLabel: 'jeden Donnerstag',
  };
}

function fromDraft(p) {
  const d = p.draft;
  const wd = Number(d.rule.weekday);
  const start = new Date(2026, 11, 8); while (start.getDay() !== wd) start.setDate(start.getDate() + 1);
  const iso = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
  const wdName = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'][wd];
  return {
    id: p.id, providerId: p.providerId, title: d.title, categories: d.categories, photo: d.photo || 'wald', photoPos: 'center',
    rule: { freq: d.rule.freq, time: d.rule.time.replace(/^0/, ''), first: iso }, durationMin: Number(d.duration) || 90, district: 'Am Stadtwald', distanceKm: 2.1,
    place: { name: d.placeName, address: d.address }, what: d.what, schedule: d.schedule.filter(([t, x]) => t && x),
    effort: Number(d.effort), effortNote: d.effortNote, group: [Number(d.groupMin), Number(d.groupMax)], ageMix: d.ageMix,
    cost: d.cost.kind === 'paid' ? { kind: 'paid', amount: Number(d.cost.amount), note: d.cost.note } : { kind: d.cost.kind, note: d.cost.note || '' },
    bring: d.bring, skills: d.skills || 'keine', signup: d.limited === 'yes' ? { limited: true, seats: Number(d.seats) || 10 } : { limited: false },
    access: { stepfree: d.access.stepfree, seating: d.access.seating === 'yes', wc: d.access.wc === 'yes', transit: d.access.transit },
    weather: d.outdoor === 'yes' ? d.weather : null, outdoor: d.outdoor === 'yes',
    contact: d.contact, deputy: d.deputy, meeting: { label: d.meetLabel, text: d.meetText, photo: null, sketch: 'eingang' },
    description: 'Neu auf SENCON.', regCount: 0, newCount: 0, confirmedAt: '2026-12-07',
    recurringLabel: { once: 'einmalig', weekly: `jeden ${wdName}`, biweekly: `alle 2 Wochen ${wdName}s`, monthly: `einmal im Monat ${wdName}s` }[d.rule.freq],
  };
}

// ---------- Abholbestätigungen ----------
export const pickups = {
  area: 'team', title: 'Abholbestätigungen',
  render() {
    const list = S().pickups;
    const ok = list.filter((p) => p.confirmedBy && !p.teamCalled).length;
    return `${head('Abholbestätigungen', 'Anfrage an Anbieter am Vortag 10 Uhr · ohne Bestätigung Teamanruf ab 15 Uhr · Hinweis an Neue um 17 Uhr')}
      <div class="kpi-grid"><div class="card kpi"><p class="kpi__label">Ohne Teamanruf bestätigt (Woche)</p><p class="kpi__value">83 %</p><p class="kpi__target">Mindestens 80 % · Ziel 95 %</p></div><div class="card kpi"><p class="kpi__label">Teamanrufe nötig (Woche)</p><p class="kpi__value">4 von 23</p><p class="kpi__target">Mindestens ≤ 20 % · Ziel ≤ 5 %</p></div></div>
      <div class="table-wrap mt-6"><table class="table"><thead><tr><th>Termin</th><th>Anbieter</th><th>Neue</th><th>Status</th><th><span class="sr-only">Aktion</span></th></tr></thead><tbody>
      ${list.map((p) => { const a = activity(p.actId); return `<tr><td><strong>${actTitle(p.actId)}</strong><br>${relativeDay(p.date)}, ${shortDate(p.date)}, ${a.rule.time}</td><td>${esc(provider(a.providerId).short)}</td><td>${(p.newcomers.length ? p.newcomers : newcomersFor(p.actId, p.date)).map(esc).join(', ')}</td>
        <td>${p.confirmedBy ? badge(p.confirmedBy === 'cancel' ? 'fällt aus' : `${esc(contact(p.confirmedBy).name)} holt ab${p.teamCalled ? ' (nach Anruf)' : ''}`, 'success') : p.teamCalled ? badge('nicht erreicht', 'danger') : badge('offen', 'warning')}</td>
        <td>${!p.confirmedBy && !p.teamCalled ? btn('Anruf erfassen', { href: '#/team', size: 'sm', variant: 'secondary' }) : ''}</td></tr>`; }).join('')}
      </tbody></table></div>
      <p class="small muted mt-4">Anbieter-Link zum Testen: <a href="#/anbieter/link/abholung/a2_2026-12-08">E-Mail-Link „Wer holt ab?“ für das Offene Singen öffnen</a></p>`;
  },
};

// ---------- Fragen ----------
export const questions = {
  area: 'team', title: 'Fragen',
  render() {
    const qs = S().questions;
    const status = (q) => q.held && !q.released ? badge('Antwort wartet auf Freigabe', 'danger') : q.answer ? badge('beantwortet', 'success') : q.escalated ? badge('eskaliert > 48 h', 'warning') : badge('offen', 'info');
    return `${head('Fragen', 'Fragen gehen an den Anbieter. Nach 48 h ohne Antwort oder bei Fragen weniger als 48 h vor dem Termin übernimmt das Team.')}
      <div class="card">${qs.map((q) => `<div class="queue-item"><div><p class="queue-item__title">${esc(q.from)}: „${esc(q.text)}“ ${status(q)}</p><p class="queue-item__sub">${actTitle(q.actId)} · gestellt ${esc((q.askedAt || '').replace('T', ', '))}</p>${q.answer ? `<p class="small mt-2">Antwort: „${esc(q.answer)}“${q.held ? ` <span class="muted">(Treffer: ${q.held.join(', ')})</span>` : ''}</p>` : ''}</div>
        <div class="btn-row">${q.held && !q.released ? `${btn('Freigeben', { action: 'q-release', size: 'sm', attrs: `data-id="${q.id}"` })}${btn('Zurückhalten', { action: 'q-block', size: 'sm', variant: 'danger', attrs: `data-id="${q.id}"` })}` : ''}${!q.answer ? `${btn('Selbst beantworten', { action: 'q-answer', size: 'sm', variant: 'secondary', attrs: `data-id="${q.id}"` })}${btn('Anbieter-Link', { href: `#/anbieter/link/frage/${q.id}`, size: 'sm', variant: 'ghost' })}` : ''}</div></div>`).join('')}</div>`;
  },
  actions: {
    'q-release': (el, e, ctx) => { store.update((s) => { s.questions.find((q) => q.id === el.dataset.id).released = true; }); toast('Antwort freigegeben und zugestellt.'); ctx.rerender({ focus: false }); },
    'q-block': (el, e, ctx) => { store.update((s) => { const q = s.questions.find((x) => x.id === el.dataset.id); q.released = true; q.answer = '(vom Team zurückgehalten)'; q.held = null; }); toast('Zurückgehalten. Anbieter wird kontaktiert.'); ctx.rerender({ focus: false }); },
    'q-answer': (el, e, ctx) => openDialog({ title: 'Frage beantworten', sheet: false, body: field({ id: 'a', label: 'Antwort im Namen des SENCON-Teams', textarea: true, rows: 4 }), actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Senden', value: 'ok' }],
      onAction: (v, d) => { if (v !== 'ok') return; const t = d.querySelector('#a').value.trim() || 'Wir haben bei der Gruppe nachgefragt und melden uns.'; store.update((s) => { s.questions.find((q) => q.id === el.dataset.id).answer = `${t} (SENCON-Team)`; }); toast('Antwort gesendet.'); ctx.rerender({ focus: false }); } }),
  },
};

// ---------- Meldungen ----------
export const reports = {
  area: 'team', title: 'Meldungen',
  render() {
    const rs = S().reports;
    return `${head('Meldungen und Beschwerden', 'Sicherheitsrelevant (Belästigung, Bedrohung, Geldforderung, Verkauf): Erstreaktion ≤ 24 h, auch am Wochenende (Rufbereitschaft). Sonstige: ≤ 3 Werktage.')}
      <div class="card">${rs.length ? rs.map((r) => `<div class="queue-item"><div><p class="queue-item__title">${r.safety ? badge('Sicherheit', 'danger', 'triangle-alert') : ''} ${esc(r.kind)} · ${actTitle(r.actId)} ${badge(r.status, r.status === 'neu' ? 'warning' : r.status === 'abgeschlossen' ? 'success' : 'info')}</p>
        <p class="queue-item__sub">Eingang ${esc(r.at.replace('T', ', '))} · von ${esc(r.from)}</p><p class="small mt-2">„${esc(r.text)}“</p>${r.note ? `<p class="small muted mt-2">Notiz: ${esc(r.note)}</p>` : ''}</div>
        <div class="btn-row">${r.status === 'neu' ? btn('Erstreaktion erfassen', { action: 'rep-first', size: 'sm', attrs: `data-id="${r.id}"` }) : ''}${r.status !== 'abgeschlossen' ? `${btn('Maßnahme', { action: 'rep-measure', size: 'sm', variant: 'secondary', attrs: `data-id="${r.id}"` })}${btn('Abschließen', { action: 'rep-close', size: 'sm', variant: 'ghost', attrs: `data-id="${r.id}"` })}` : ''}</div></div>`).join('') : none('Keine Meldungen.')}</div>`;
  },
  actions: {
    'rep-first': (el, e, ctx) => { store.update((s) => { const r = s.reports.find((x) => x.id === el.dataset.id); r.status = 'in Bearbeitung'; r.note = 'Meldende Person angerufen, Sachverhalt aufgenommen.'; }); toast('Erstreaktion erfasst.'); ctx.rerender({ focus: false }); },
    'rep-measure': (el, e, ctx) => openDialog({ title: 'Maßnahme', sheet: false, body: `${[['warn', 'Hinweis bzw. Gespräch'], ['suspend-act', 'Aktivität aussetzen (verschwindet sofort aus der Suche)'], ['block-contact', 'Ansprechperson sperren (Aktivität wird ausgesetzt, SAF-33)'], ['block-person', 'Person vorläufig sperren (Konto und Anmeldungen)']].map(([v, l], i) => choice({ name: 'm', value: v, label: l, radio: true, checked: i === 0 })).join('')}${field({ id: 'n', label: 'Begründung', hint: 'Geht an die Betroffenen (SAF-43). Über einen Widerspruch entscheidet eine andere Person im Team.', textarea: true, rows: 2 }).replace('class="field ', 'class="field mt-4 ')}`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Ausführen', value: 'ok', variant: 'danger' }],
      onAction: (v, d) => { if (v !== 'ok') return; const mv = d.querySelector('input[name=m]:checked').value; const m = d.querySelector('input[name=m]:checked').closest('label').querySelector('.choice__title').textContent; store.update((s) => { const r = s.reports.find((x) => x.id === el.dataset.id); if (mv === 'suspend-act' || mv === 'block-contact') { const a = s.activities.find((x) => x.id === r.actId); if (a) a.hidden = mv; } r.note = `${r.note ? r.note + ' · ' : ''}Maßnahme: ${m}`; r.status = 'in Bearbeitung'; }); toast(`Maßnahme erfasst: ${m}.`); ctx.rerender({ focus: false }); } }),
    'rep-close': (el, e, ctx) => { store.update((s) => { s.reports.find((x) => x.id === el.dataset.id).status = 'abgeschlossen'; }); toast('Abgeschlossen.'); ctx.rerender({ focus: false }); },
  },
};

// ---------- Aktivitäten ----------
export const activities = {
  area: 'team', title: 'Alle Aktivitäten',
  render(params, query) {
    const q = (query.q || '').toLowerCase();
    const list = S().activities.filter((a) => !q || a.title.toLowerCase().includes(q) || provider(a.providerId).name.toLowerCase().includes(q));
    return `${head('Alle Aktivitäten', `${S().activities.length} veröffentlicht · ${S().pending.length} in Prüfung · Aktualität alle 6 Wochen`)}
      <form data-submit="search" class="input-group" style="max-width:520px"><input class="input" name="q" value="${esc(query.q || '')}" placeholder="Titel oder Anbieter suchen" aria-label="Suche">${btn('Suchen', { type: 'submit', variant: 'secondary' })}</form>
      <div class="table-wrap mt-4"><table class="table"><thead><tr><th>Aktivität</th><th>Anbieter</th><th>Nächster Termin</th><th>Angem.</th><th>Neue</th><th>Bestätigt</th><th>Status</th><th><span class="sr-only">Ansehen</span></th></tr></thead><tbody>
      ${list.map((a) => { const o = occList(a, 1)[0]; const c = counts(a, o.date); const due = a.confirmedAt < '2026-10-27'; return `<tr><td><strong>${esc(a.title)}</strong></td><td>${esc(provider(a.providerId).short)}</td><td>${shortDate(o.date)}, ${o.time}</td><td>${c.total}</td><td>${c.fresh}</td><td>${numDate(a.confirmedAt)}</td><td>${a.hidden ? badge('ausgesetzt', 'danger') : a.placeChangePending ? badge('Ortsänderung', 'warning') : due ? badge('Aktualität fällig', 'warning') : badge('online', 'success')}</td><td>${a.hidden ? btn('Wieder freigeben', { action: 'unhide', size: 'sm', variant: 'secondary', attrs: `data-id="${a.id}"` }) : btn('Ansehen', { href: `#/aktivitaet/${a.id}`, size: 'sm', variant: 'ghost' })}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  },
  submit: { search(form, data, ctx) { ctx.go(`#/team/aktivitaeten?q=${encodeURIComponent(data.q || '')}`); } },
  actions: { unhide: (el, e, ctx) => { store.update((s) => { s.activities.find((a) => a.id === el.dataset.id).hidden = null; }); toast('Wieder freigegeben.'); ctx.rerender({ focus: false }); } },
};

// ---------- Anmeldungen ----------
export const registrations = {
  area: 'team', title: 'Anmeldungen',
  render() {
    const s = S();
    const rows = [
      ...s.regs.map((r) => ({ name: s.user?.firstName || 'Testperson', actId: r.actId, date: r.date, first: r.firstVisit, comp: r.companions, call: !!r.callWish, status: r.status === 'active' ? 'angemeldet' : 'abgemeldet', test: true })),
      ...s.otherRegs.map((r) => ({ name: r.firstName, actId: r.actId, date: r.date, first: r.firstVisit, comp: r.companions, call: !!r.callWish, status: r.past ? 'vergangen' : 'angemeldet' })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    return `${head('Anmeldungen', 'Kontaktdaten werden nur auf Klick angezeigt und protokolliert (OPS-08).')}
      <div class="table-wrap"><table class="table"><thead><tr><th>Termin</th><th>Aktivität</th><th>Vorname</th><th>Erstbesuch</th><th>Begl.</th><th>Anruf</th><th>Status</th><th>Kontakt</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${shortDate(r.date)}</td><td>${actTitle(r.actId)}</td><td>${esc(r.name)}${r.test ? ' <span class="muted">(Test)</span>' : ''}</td><td>${r.first ? badge('ja', 'welcome') : 'nein'}</td><td>${r.comp || '–'}</td><td>${r.call ? 'ja' : '–'}</td><td>${esc(r.status)}</td><td><button class="link-btn" style="min-height:0;padding:0;font-size:inherit" type="button" data-action="reveal" data-what="Kontakt ${esc(r.name)}" data-val="${r.test ? esc(s.user?.contact || '') : 'teilnehmerin@example.org'}">anzeigen</button></td></tr>`).join('')}
      </tbody></table></div>
      ${s.log.length ? `<h2 class="mt-8" style="font-size:1.125rem">Zugriffsprotokoll (heute)</h2><div class="card mt-2">${s.log.map((l) => `<div class="queue-item"><span class="small">${esc(l.at)} · Jana · ${esc(l.what)}</span></div>`).join('')}</div>` : ''}`;
  },
  actions: { reveal: daily.actions.reveal },
};

// ---------- Telefonische Anmeldung (OPS-10) ----------
export const phone = {
  area: 'team', title: 'Telefonische Anmeldung',
  render(params, query) {
    const acts = S().activities;
    return `${head('Telefonische Anmeldung', 'Für Menschen, die lieber anrufen. Bestätigung und Erinnerung gehen per SMS. Nur mit Festnetz ist im Pilot nicht möglich (D-20).')}
      <form data-submit="phone" class="card card--pad" style="max-width:720px" novalidate>
        <div class="inline-fields">${field({ id: 'fn', label: 'Vorname' })}${field({ id: 'mob', label: 'Handynummer', type: 'tel' })}</div>
        <div class="inline-fields mt-4">${field({ id: 'plz', label: 'Postleitzahl', attrs: 'inputmode="numeric" maxlength="5"' })}<div class="field"><label class="field__label" for="act">Aktivität und Termin</label><select class="select" id="act" name="act">${acts.map((a) => occList(a, 2).map((o) => `<option value="${o.id}">${esc(a.title)} · ${shortDate(o.date)}, ${o.time}</option>`).join('')).join('')}</select></div></div>
        <div class="mt-4">${choice({ name: 'first', value: 'yes', label: 'Erstbesuch', checked: true })}</div>
        <div class="mt-4">${choice({ name: 'consent', value: 'yes', label: 'Mündliche Einwilligung eingeholt und vorgelesen: Datenschutzhinweis, Gemeinschaftsregeln, 18+', desc: 'Wird mit Uhrzeit und Ihrem Namen dokumentiert.' })}</div>
        <div class="mt-6">${btn('Konto anlegen und anmelden', { type: 'submit' })}</div>
      </form>
      ${query.ok ? `<div class="mt-4" style="max-width:720px">${alertBox('Angemeldet', 'SMS-Bestätigung wurde gesendet (simuliert). Einwilligung dokumentiert.', 'success')}</div>` : ''}`;
  },
  submit: {
    phone(form, data, ctx) {
      const t = contactType(data.mob || '');
      const errs = [];
      if (!data.fn) errs.push('Vorname fehlt.');
      if (t === 'landline') errs.push('Das ist eine Festnetznummer. Im Pilot ist eine Handynummer nötig (D-20).');
      else if (t !== 'sms') errs.push('Bitte eine deutsche Handynummer eingeben.');
      if (!/^\d{5}$/.test(data.plz || '')) errs.push('Postleitzahl fehlt.');
      if (data.consent !== 'yes') errs.push('Ohne dokumentierte Einwilligung keine Anmeldung.');
      if (errs.length) { openDialog({ title: 'Bitte prüfen', sheet: false, body: `<ul style="padding-left:20px">${errs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` }); return; }
      const [actId, date] = data.act.split('_');
      store.update((s) => { s.otherRegs.push({ id: store.nextId('or'), actId, date, firstName: data.fn, firstVisit: data.first === 'yes', companions: 0, phoneReg: true }); });
      ctx.go('#/team/telefon?ok=1');
    },
  },
};

// ---------- Zeiterfassung (OPS-09) ----------
export const time = {
  area: 'team', title: 'Zeiterfassung',
  render() {
    const entries = S().timeEntries;
    const total = entries.reduce((n, e) => n + e.min, 0);
    const byTask = TIME_TASKS.map((t) => [t, entries.filter((e) => e.task === t).reduce((n, e) => n + e.min, 0)]).filter(([, m]) => m);
    const h = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`;
    const pct = Math.min(100, (total / 60 / 30) * 100);
    return `${head('Zeiterfassung', 'Betrieb ohne Akquise und Vertrieb. Grundlage für die Wirtschaftlichkeit (MVP_SCOPE §5.8).')}
      <div class="grid-2" style="align-items:start">
        <section class="card card--pad"><h2 style="font-size:1.125rem">Diese Woche: ${h(total)}</h2>
          <div class="meter mt-4" aria-hidden="true"><div class="meter__fill" style="width:${pct}%;${total / 60 > 15 ? 'background:#B07A12' : ''}"></div><span class="meter__mark" style="left:50%"></span></div>
          <p class="small muted mt-2">Strich = 15 h (Ziel). Ganze Leiste = 30 h (Mindestanforderung).</p>
          <table class="table mt-4"><tbody>${byTask.map(([t, m]) => `<tr><td>${esc(t)}</td><td style="text-align:right">${h(m)}</td></tr>`).join('')}</tbody></table></section>
        <section class="card card--pad"><h2 style="font-size:1.125rem">Zeit eintragen</h2>
          <form data-submit="time" class="mt-4" novalidate>
            <div class="field"><label class="field__label" for="task">Aufgabe</label><select class="select" id="task" name="task">${TIME_TASKS.map((t) => `<option>${esc(t)}</option>`).join('')}</select></div>
            ${field({ id: 'min', label: 'Minuten', type: 'number', value: '30', attrs: 'min="5" max="600" step="5"' })}
            <div class="mt-4">${btn('Eintragen', { type: 'submit' })}</div></form></section>
      </div>
      <div class="table-wrap mt-6"><table class="table"><thead><tr><th>Tag</th><th>Aufgabe</th><th>Dauer</th></tr></thead><tbody>${entries.slice().reverse().map((e) => `<tr><td>${esc(e.day)} ${numDate(e.date)}</td><td>${esc(e.task)}</td><td>${e.min} Min.</td></tr>`).join('')}</tbody></table></div>`;
  },
  submit: {
    time(form, data, ctx) {
      const m = Number(data.min);
      if (!m || m < 5) { toast('Bitte mindestens 5 Minuten eintragen.', 'circle-alert'); return; }
      store.update((s) => { s.timeEntries.push({ day: 'Mo', date: '2026-12-07', task: data.task, min: m }); });
      toast('Eingetragen.'); ctx.rerender({ focus: false });
    },
  },
};

// ---------- Kennzahlen ----------
export const kpis = {
  area: 'team', title: 'Kennzahlen',
  render() {
    const k = (label, value, min, amb, pctVal, minPct, note = '') => `<div class="card kpi"><p class="kpi__label">${label}</p><p class="kpi__value">${value}</p>
      <div class="meter" aria-hidden="true"><div class="meter__fill" style="width:${Math.min(100, pctVal)}%;${pctVal < minPct ? 'background:#B07A12' : ''}"></div><span class="meter__mark" style="left:${minPct}%"></span></div>
      <p class="kpi__target">Mindest ${min} · Ziel ${amb}${note ? ` · ${note}` : ''}</p></div>`;
    const total = S().timeEntries.reduce((n, e) => n + e.min, 0) / 60;
    return `${head('Kennzahlen', 'Pilotwoche 7 von 13 · Beispielwerte, Zielwerte aus MVP_SCOPE §5 · Strich = Mindestwert')}
      <h2 style="font-size:1.125rem">Erscheinen und Willkommen</h2>
      <div class="kpi-grid mt-2">${k('Erscheinensquote Erstbesuch', '68 %', '≥ 60 %', '≥ 75 %', 68, 60)}${k('Rücklaufquote (Person oder Anbieter)', '61 %', '≥ 50 %', '≥ 70 %', 61, 50, 'Voraussetzung für alle Quoten')}${k('Am Treffpunkt abgeholt', '89 %', '≥ 85 %', '≥ 95 %', 89, 85)}${k('Abholbestätigung ohne Teamanruf', '83 %', '≥ 80 %', '≥ 95 %', 83, 80)}${k('Fragen in ≤ 48 h beantwortet', '92 %', '≥ 90 %', '≥ 98 %', 92, 90)}</div>
      <h2 class="mt-8" style="font-size:1.125rem">Wiederkehr</h2>
      <div class="kpi-grid mt-2">${k('Wiederkehr in ≤ 30 Tagen', '27 %', '≥ 30 %', '≥ 45 %', 27, 30, 'unter Mindestwert')}${k('Nordstern: ≥ 2 bestätigte Teilnahmen im Monat', '41 Personen', '≥ 60', '≥ 150', 41 / 1.5, 40)}${k('Anmeldungen über „Wieder dabei“', '18 %', '≥ 20 %', '≥ 35 %', 18, 20)}</div>
      <h2 class="mt-8" style="font-size:1.125rem">Anbieter und Betrieb</h2>
      <div class="kpi-grid mt-2">${k('Aktive Anbieter', '38', '≥ 35', '≥ 60', 38 / 0.6, 58)}${k('Aktualitätsquote', '91 %', '≥ 85 %', '≥ 95 %', 91, 85)}${k('Teamzeit Betrieb (diese Woche)', `${total.toFixed(1).replace('.', ',')} h`, '≤ 30 h', '≤ 15 h', 100 - (total / 30) * 100, 0, 'weniger ist besser')}${k('„Kennengelernt, aber keine Gelegenheit“', '22 %', '—', '—', 22, 30, 'P1-Auslöser bei ≥ 30 %')}</div>
      <p class="small muted mt-6">Alle Zahlen sind Beispielwerte für den Prototyp. Im Pilot werden sie aus den Ereignissen berechnet (PRD §10).</p>`;
  },
};
