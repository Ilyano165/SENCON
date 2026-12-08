// Meine Termine, Nachrichten (simuliert), Vorlieben, Konto
import { store, S, activity, contact, occList, category } from '../../data/store.js';
import { icon, btn, esc, badge, empty, choice, photo } from '../../components/ui.js';
import { longDate } from '../../data/dates.js';
import { CATEGORIES } from '../../data/seed.js';
import { toast, confirmDialog } from '../../components/overlay.js';
import { activityCard } from '../../components/activity.js';

const loginHint = (what) => `<div class="page page--narrow section">${empty({ h1: true, ic: 'user', title: `Noch keine ${what}`, text: 'Sobald Sie sich für eine Aktivität anmelden, finden Sie hier alles Wichtige. Ein Konto entsteht erst bei Ihrer ersten Anmeldung.', action: btn('Aktivitäten entdecken', { href: '#/entdecken' }) })}</div>`;

export const myBookings = {
  area: 'person',
  title: 'Meine Termine',
  render() {
    const regs = S().regs;
    const saved = S().saved.map((id) => activity(id)).filter(Boolean);
    if (!regs.length && !saved.length) return loginHint('Termine');
    const upcoming = regs.filter((r) => r.status === 'active' && !['after', 'day21'].includes(r.phase));
    const past = regs.filter((r) => r.status === 'active' && ['after', 'day21'].includes(r.phase));
    const cancelled = regs.filter((r) => r.status === 'cancelled');
    const row = (r) => {
      const a = activity(r.actId); const c = contact(a.contact);
      return `<a class="list-item" href="#/termin/${r.id}">${photo(a.photo, '', a.photoPos).replace('<img', '<img class="list-item__thumb"')}
        <span class="list-item__main"><span class="list-item__title">${esc(a.title)}</span><span class="list-item__sub">${longDate(r.date)}, ${r.time} Uhr</span>
        ${r.status === 'active' && r.firstVisit && !['after', 'day21'].includes(r.phase) ? `<span class="list-item__sub" style="color:#8F3519;font-weight:600">Erster Besuch · ${esc(c.name)} holt Sie ab</span>` : ''}
        ${['after', 'day21'].includes(r.phase) && !r.feedback ? `<span class="list-item__sub" style="font-weight:600;color:var(--c-primary)">Rückmeldung offen</span>` : ''}</span>${icon('chevron-right')}</a>`;
    };
    return `<div class="page page--narrow">
      <div class="page-head"><h1>Meine Termine</h1></div>
      <h2 style="font-size:1.25rem">Kommende Termine</h2>
      <div class="card mt-4">${upcoming.length ? upcoming.map(row).join('') : `<p class="card--pad muted">Keine kommenden Termine. <a href="#/entdecken">Aktivitäten entdecken</a></p>`}</div>
      ${past.length ? `<h2 class="mt-8" style="font-size:1.25rem">Vergangen</h2><div class="card mt-4">${past.map(row).join('')}</div>` : ''}
      ${saved.length ? `<h2 class="mt-8" style="font-size:1.25rem">Gemerkt</h2><div class="grid-2 mt-4">${saved.map((a) => activityCard(a, occList(a, 1)[0])).join('')}</div>` : ''}
      ${cancelled.length ? `<h2 class="mt-8" style="font-size:1.25rem">Abgemeldet</h2><div class="card mt-4">${cancelled.map(row).join('')}</div>` : ''}
    </div>`;
  },
};

export const inbox = {
  area: 'person',
  title: 'Nachrichten',
  render() {
    const msgs = S().messages;
    const u = S().user;
    return `<div class="page page--narrow">
      <div class="page-head"><h1>Nachrichten</h1>
      <p class="muted mt-2">Im echten SENCON kommen diese Nachrichten per ${u?.contactType === 'sms' ? 'SMS' : 'E-Mail'}. Im Prototyp sammeln wir sie hier, damit Sie die Abläufe testen können. Die Schaltflächen funktionieren wie die Links in einer echten Nachricht: ein Klick, kein Login.</p></div>
      ${msgs.length ? `<div class="inbox">${msgs.map((m) => `<article class="msg ${m.channel === 'sms' ? 'msg--sms' : ''} ${m.read ? '' : 'is-new'}">
        <div class="msg__meta"><span class="row">${icon(m.channel === 'sms' ? 'smartphone' : 'mail', 'icon--sm')}${m.channel === 'sms' ? 'SMS' : 'E-Mail'} von SENCON${m.read ? '' : ' ' + badge('neu', 'welcome')}</span><span>${esc(m.at)}</span></div>
        <div class="msg__body"><div class="${m.channel === 'sms' ? 'bubble' : ''}"><p class="msg__subject">${esc(m.subject)}</p><p>${m.body}</p>
        ${m.actions?.length ? `<div class="btn-row">${m.actions.map(([l, h], i) => btn(esc(l), { href: h, variant: i === 0 ? '' : 'secondary', size: 'sm' })).join('')}</div>` : ''}
        ${m.channel === 'email' ? `<p class="small muted mt-4">Diese Nachrichten abbestellen · Datenschutz · SENCON, Musterstadt</p>` : ''}</div></div></article>`).join('')}</div>`
      : empty({ ic: 'inbox', title: 'Noch keine Nachrichten', text: 'Nach Ihrer ersten Anmeldung erscheinen hier Bestätigung, Erinnerung und Rückfragen.', action: btn('Aktivitäten entdecken', { href: '#/entdecken' }) })}
    </div>`;
  },
  mount() { if (S().messages.some((m) => !m.read)) setTimeout(() => store.update((s) => s.messages.forEach((m) => { m.read = true; })), 1500); },
};

export const prefs = {
  area: 'person',
  title: 'Ihre Vorlieben',
  render(params, query) {
    const u = S().user;
    if (!u) return loginHint('Vorlieben');
    const step = Number(query.schritt || 1);
    const back = query.von ? `#/termin/${query.von}` : '#/konto';
    const nav = (n) => `#/vorlieben?schritt=${n}${query.von ? '&von=' + query.von : ''}`;
    let body = '';
    if (step === 1) body = `<h1>Was machen Sie gern, oder was wollten Sie schon immer mal ausprobieren?</h1><p class="muted mt-2">Mehrere Antworten möglich.</p>
      <form data-submit="p1" class="mt-6"><div class="interest-grid">${CATEGORIES.map((c) => `<label class="interest"><input type="checkbox" name="i" value="${c.id}" ${u.interests.includes(c.id) ? 'checked' : ''}><span>${icon(c.icon)}${esc(c.label)}</span></label>`).join('')}</div>
      <div class="btn-row mt-8">${btn('Weiter', { type: 'submit', iconRight: 'arrow-right' })}<a class="btn btn--ghost" href="${nav(2)}">Überspringen</a></div></form>`;
    if (step === 2) body = `<h1>Wann haben Sie meistens Zeit?</h1><p class="muted mt-2">Mehrere Antworten möglich.</p>
      <form data-submit="p2" class="mt-6"><div class="choice-grid choice-grid--2">${[['vormittags', 'Vormittags'], ['nachmittags', 'Nachmittags'], ['abends', 'Abends'], ['wochenende', 'Am Wochenende']].map(([v, l]) => choice({ name: 't', value: v, label: l, checked: u.times.includes(v) })).join('')}</div>
      <div class="btn-row mt-8">${btn('Weiter', { type: 'submit', iconRight: 'arrow-right' })}<a class="btn btn--ghost" href="${nav(3)}">Überspringen</a></div></form>`;
    if (step === 3) body = `<h1>Ist Ihnen etwas besonders wichtig?</h1><p class="muted mt-2">Wir zeigen Ihnen dann nur Aktivitäten, die das erfüllen.</p>
      <form data-submit="p3" class="mt-6">${[['stepfree', 'Stufenlos erreichbar'], ['seating', 'Sitzmöglichkeiten'], ['transit', 'Gut mit Bus und Bahn']].map(([v, l]) => choice({ name: 'a', value: v, label: l, checked: u.access.includes(v) })).join('')}
      <div class="btn-row mt-8">${btn('Weiter', { type: 'submit', iconRight: 'arrow-right' })}<a class="btn btn--ghost" href="${nav(4)}">Überspringen</a></div></form>`;
    if (step === 4) body = `<h1>Möchten Sie jeden Donnerstag bis zu 5 Vorschläge per E-Mail?</h1>
      <p class="muted mt-2">Passend zu Ihren Interessen, mit Ihren eigenen Terminen. Sie können das jederzeit abbestellen.</p>
      <div class="btn-row btn-row--stack mt-8">${btn('Ja, gern', { action: 'digest', attrs: 'data-v="yes"', size: 'lg' })}${btn('Nein, danke', { action: 'digest', attrs: 'data-v="no"', size: 'lg', variant: 'secondary' })}</div>`;
    return `<div class="page"><div class="flow"><a class="backlink" href="${step > 1 ? nav(step - 1) : back}">${icon('chevron-left')}Zurück</a>
      <div class="card flow__card"><div class="steps"><span>Frage ${step} von 4</span><span class="steps__bar">${[1, 2, 3, 4].map((i) => `<span class="${i <= step ? 'is-done' : ''}"></span>`).join('')}</span></div><div class="mt-4">${body}</div></div></div></div>`;
  },
  actions: {
    digest: (el, e, ctx) => {
      store.update((s) => { s.user.digest = el.dataset.v === 'yes'; s.user.prefsDone = true; });
      toast(el.dataset.v === 'yes' ? 'Gern. Die erste Übersicht kommt am Donnerstag.' : 'In Ordnung. Sie bekommen keine Vorschläge per E-Mail.');
      ctx.go(ctx.query.von ? `#/termin/${ctx.query.von}` : '#/entdecken');
    },
  },
  submit: {
    p1(f, d, ctx) { store.update((s) => { s.user.interests = [].concat(d.i || []); }); ctx.go(`#/vorlieben?schritt=2${ctx.query.von ? '&von=' + ctx.query.von : ''}`); },
    p2(f, d, ctx) { store.update((s) => { s.user.times = [].concat(d.t || []); }); ctx.go(`#/vorlieben?schritt=3${ctx.query.von ? '&von=' + ctx.query.von : ''}`); },
    p3(f, d, ctx) { store.update((s) => { s.user.access = [].concat(d.a || []); }); ctx.go(`#/vorlieben?schritt=4${ctx.query.von ? '&von=' + ctx.query.von : ''}`); },
  },
};

export const account = {
  area: 'person',
  title: 'Ihr Konto',
  render() {
    const u = S().user;
    if (!u) return `<div class="page page--narrow section">${empty({ h1: true, ic: 'user', title: 'Sie haben noch kein Konto', text: 'Ein Konto entsteht automatisch bei Ihrer ersten Anmeldung zu einer Aktivität. Dafür brauchen Sie nur Ihren Vornamen, eine E-Mail-Adresse oder Handynummer und Ihre Postleitzahl.', action: btn('Aktivitäten entdecken', { href: '#/entdecken' }) })}</div>`;
    const row = (label, value) => `<div class="task"><div class="task__text"><span class="task__sub">${label}</span><span class="task__title">${value}</span></div></div>`;
    return `<div class="page page--narrow">
      <div class="page-head"><h1>Ihr Konto</h1></div>
      <div class="card">${row('Vorname', esc(u.firstName))}${row(u.contactType === 'sms' ? 'Handynummer' : 'E-Mail-Adresse', esc(u.contact))}${row('Postleitzahl', esc(u.plz))}
        ${row('Interessen', u.interests.length ? u.interests.map((i) => esc(category(i).label)).join(', ') : '<span class="muted">nicht angegeben</span>')}
        ${row('Wochenübersicht per E-Mail', u.digest ? 'Ja, donnerstags' : 'Nein')}</div>
      <div class="btn-row mt-4">${btn('Vorlieben ändern', { href: '#/vorlieben', variant: 'secondary', icon: 'pencil' })}</div>

      <section class="mt-8"><h2 style="font-size:1.375rem">Was andere über Sie sehen</h2>
        <div class="card card--pad mt-4"><ul class="check-list">
          <li>${icon('check')}<span><strong>Die Gruppe</strong>, bei der Sie angemeldet sind, sieht Ihren Vornamen und ob Sie zum ersten Mal kommen.</span></li>
          <li>${icon('check')}<span><strong>Ihre Telefonnummer</strong> sieht die Gruppe nur, wenn Sie einen Vorab-Anruf wünschen, und nur bis zum Termin.</span></li>
          <li>${icon('check')}<span><strong>Andere Teilnehmende</strong> sehen nichts von Ihnen, nur die Zahl der Angemeldeten.</span></li>
          <li>${icon('check')}<span><strong>Ihre E-Mail-Adresse</strong> sieht niemand außer dem SENCON-Team.</span></li>
        </ul></div></section>

      <section class="mt-8"><h2 style="font-size:1.375rem">Ihre Daten</h2>
        <div class="card mt-4"><div class="action-list">
          <button class="action-row" type="button" data-action="export"><span class="action-row__icon">${icon('clipboard-check')}</span><span class="action-row__text"><span class="action-row__title">Meine Daten herunterladen</span><span class="action-row__sub">Alles, was SENCON über Sie gespeichert hat</span></span>${icon('chevron-right')}</button>
          <button class="action-row" type="button" data-action="logout"><span class="action-row__icon">${icon('log-out')}</span><span class="action-row__text"><span class="action-row__title">Auf diesem Gerät abmelden</span></span>${icon('chevron-right')}</button>
          <button class="action-row action-row--danger" type="button" data-action="delete"><span class="action-row__icon">${icon('trash-2')}</span><span class="action-row__text"><span class="action-row__title">Konto löschen</span><span class="action-row__sub">Alle Anmeldungen werden abgesagt</span></span></button>
        </div></div></section>
    </div>`;
  },
  actions: {
    export: () => toast('Ihre Daten wurden als Datei bereitgestellt (simuliert).'),
    logout: async (el, e, ctx) => { if (await confirmDialog({ title: 'Abmelden?', text: 'Sie können sich jederzeit mit einem Code wieder anmelden.', confirm: 'Abmelden' })) { store.update((s) => { s.knownAccount = s.user; s.user = null; }); toast('Sie sind abgemeldet.'); ctx.go('#/'); } },
    delete: async (el, e, ctx) => {
      if (await confirmDialog({ title: 'Konto wirklich löschen?', text: 'Alle Anmeldungen werden abgesagt und die Gruppen informiert. Ihre Daten werden gelöscht. Das lässt sich nicht rückgängig machen.', confirm: 'Konto löschen', danger: true })) {
        store.update((s) => { s.user = null; s.knownAccount = null; s.regs = []; s.messages = []; s.saved = []; });
        toast('Ihr Konto wurde gelöscht.'); ctx.go('#/');
      }
    },
  },
};
