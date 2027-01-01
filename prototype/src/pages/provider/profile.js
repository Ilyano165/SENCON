// Anbieter: Profil und Verifizierung, Ansprechpersonen, Einzelaktionen aus E-Mail-Links
import { store, S, activity, contact, provider, occById } from '../../data/store.js';
import { icon, btn, esc, badge, alertBox, field, choice, avatar, logo } from '../../components/ui.js';
import { numDate, longDate } from '../../data/dates.js';
import { toast, openDialog } from '../../components/overlay.js';
import { PROVIDER_ID } from './nav.js';
import { confirmPickup, newcomersFor, contentFlags } from './overview.js';

export const profile = {
  preview: true, // Phase 15: Vorschau – nur Browserdaten, nichts wird gespeichert oder verschickt
  area: 'provider',
  title: 'Profil und Prüfung',
  render() {
    const p = provider(PROVIDER_ID);
    const step = (done, title, sub) => `<li><span class="dot ${done ? 'done' : 'open'}">${icon(done ? 'check' : 'hourglass', 'icon--sm')}</span><span><strong>${title}</strong><br><span class="small muted">${sub}</span></span></li>`;
    return `<div class="workspace__head"><h1>Profil und Prüfung</h1></div>
      <div class="grid-2" style="align-items:start">
        <section class="card card--pad"><h2 style="font-size:1.25rem">Ihre Gruppe</h2>
          <dl class="facts mt-4">${[['Name', esc(p.name)], ['Art', esc(p.type)], ['Webseite', esc(p.website || '–')], ['Verantwortliche Person', `${esc(p.responsible)} (Vorstand)`], ['Auf CIRUNO seit', numDate(p.since)]].map(([l, v]) => `<div><dt class="fact__label">${l}</dt><dd class="fact__value" style="margin:0">${v}</dd></div>`).join('')}</dl>
          <p class="small muted mt-4">Änderungen an Name, Art oder verantwortlicher Person prüft das CIRUNO-Team mit Ihrem Vorstand. Rufen Sie uns dazu an.</p></section>
        <section class="card card--pad"><div class="row row--between"><h2 style="font-size:1.25rem">Status der Prüfung</h2>${badge('geprüft', 'verified', 'badge-check')}</div>
          <ol class="verify-steps mt-4">
            ${step(true, 'Eintrag im Vereinsregister geprüft', 'VR 2210, Amtsgericht Musterstadt')}
            ${step(true, 'Rückruf beim Vorstand', 'Über eine unabhängig ermittelte Nummer, 10.10.2026')}
            ${step(true, 'Ansprechpersonen bestätigt', 'Gerd Albers, Helga Rieck')}
            ${step(true, 'Kurzes Einführungsgespräch', '20 Minuten mit dem CIRUNO-Team, 12.10.2026')}
            ${step(true, 'Freigeschaltet', `Seit ${numDate(p.verifiedAt)} · neue Aktivitäten werden bis 7.12.2026 vorab geprüft`)}
          </ol></section>
      </div>
      <section class="card card--pad mt-6"><h2 style="font-size:1.25rem">Was Interessierte von Ihnen sehen</h2>
        <ul class="check-list mt-4"><li>${icon('check')}<span>Name der Gruppe mit Kennzeichen „geprüft“ und Ihre Webseite</span></li><li>${icon('check')}<span>Vorname, Rolle und Foto der Ansprechperson und der Vertretung</span></li><li>${icon('check')}<span>Das Treffpunkt-Telefon, nur in der Anmeldebestätigung und im Ablauf „Niemand da?“</span></li></ul></section>`;
  },
};

export const people = {
  preview: true, // Phase 15: Vorschau – nur Browserdaten, nichts wird gespeichert oder verschickt
  area: 'provider',
  title: 'Ansprechpersonen',
  render() {
    const keys = S().providerContacts[PROVIDER_ID];
    const pend = S().pendingContacts || [];
    return `<div class="workspace__head"><div><h1>Ansprechpersonen</h1><p class="muted mt-2">Wer Neue am Treffpunkt abholt. Jede Aktivität braucht eine Ansprechperson und eine Vertretung.</p></div>${btn('Person hinzufügen', { action: 'add-person', icon: 'plus' })}</div>
      <div class="card">${keys.map((k) => { const c = contact(k); return `<div class="task">${avatar(c)}<div class="task__text"><span class="task__title">${esc(c.fullName)}</span><span class="task__sub">${esc(c.role)} · Treffpunkt-Telefon: ${esc(c.phone)} (Zustimmung liegt vor)</span></div>${badge('bestätigt', 'success', 'check')}${badge('Einführung erledigt', 'verified')}</div>`; }).join('')}
      ${pend.map((c) => `<div class="task">${avatar({ initials: c.name[0], color: 'avatar--olive' })}<div class="task__text"><span class="task__title">${esc(c.name)}</span><span class="task__sub">${esc(c.role)} · ${c.phoneOk ? 'Telefon darf angezeigt werden' : 'Telefon wird nicht angezeigt'}</span></div>${badge('Bestätigung per E-Mail ausstehend', 'warning', 'hourglass')}${badge('Einführung ausstehend', '')}</div>`).join('')}</div>
      <p class="small muted mt-4">Neue Ansprechpersonen bestätigt die verantwortliche Person per E-Mail-Link. Danach führt das CIRUNO-Team ein kurzes Einführungsgespräch (20 Minuten). Erst dann kann die Person Neue abholen.</p>`;
  },
  actions: {
    'add-person': (el, e, ctx) => openDialog({
      title: 'Ansprechperson hinzufügen',
      body: `<form id="pf" novalidate>${field({ id: 'pn', label: 'Vor- und Nachname' })}${field({ id: 'pr', label: 'Rolle in der Gruppe', attrs: 'placeholder="z. B. Wanderleiterin"' })}${field({ id: 'pp', label: 'Handynummer', type: 'tel', hint: 'Das CIRUNO-Team kennt die Nummer. Angezeigt wird sie nur mit Zustimmung.' })}
        <div class="mt-4">${choice({ name: 'pok', value: 'yes', label: 'Die Person ist einverstanden, dass ihre Nummer Neuen als Treffpunkt-Telefon angezeigt wird.' })}</div></form>`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Hinzufügen', value: 'ok' }],
      onAction: (v, d) => {
        if (v !== 'ok') return;
        const name = d.querySelector('#pn').value.trim(), role = d.querySelector('#pr').value.trim();
        d.querySelectorAll('.field__error').forEach((x) => x.remove());
        if (name.length < 3 || !role) { d.querySelector('#pf').insertAdjacentHTML('beforeend', `<p class="field__error mt-4">${icon('circle-alert')}<span>Bitte Name und Rolle angeben.</span></p>`); return false; }
        store.update((s) => { s.pendingContacts = [...(s.pendingContacts || []), { name, role, phoneOk: d.querySelector('input[name=pok]').checked }]; });
        toast('Vorschau: nur auf diesem Gerät hinzugefügt. Es wird keine E-Mail verschickt.', 'info');
        ctx.rerender({ focus: false });
      },
    }),
  },
};

// ---------- Einzelaktionen aus E-Mail-Links (ohne Login, ANB-09/10/11) ----------
const linkFrame = (inner) => `<div class="linkpage"><a class="logo" href="#/anbieter">${logo('für Gruppen')}</a>
  <p class="linkpage__from mt-6">${icon('mail', 'icon--sm')}Geöffnet aus Ihrer E-Mail von CIRUNO · ohne Anmeldung</p><div class="card card--pad">${inner}</div>
  <p class="small muted center mt-6">Dieser Link gilt nur für diese eine Aktion. Im echten Betrieb ist er nicht erratbar und läuft nach der Nutzung ab, spätestens nach 30 Tagen (Antworten auf Fragen: 14 Tage).</p></div>`;

export const linkPickup = {
  preview: true, // Phase 15: Vorschau – nur Browserdaten, nichts wird gespeichert oder verschickt
  area: 'link-provider', title: 'Abholung bestätigen',
  render(params) {
    const o = occById(params.occ); const a = activity(o.actId);
    const p = S().pickups.find((x) => x.actId === a.id && x.date === o.date);
    const names = p?.newcomers?.length ? p.newcomers : newcomersFor(a.id, o.date);
    if (p?.confirmedBy) return linkFrame(`${alertBox(p.confirmedBy === 'cancel' ? 'Termin als ausgefallen gemeldet' : `Danke! ${esc(contact(p.confirmedBy).name)} holt ab.`, p.confirmedBy === 'cancel' ? 'Alle Angemeldeten werden informiert.' : `${names.map(esc).join(' und ')} ${names.length === 1 ? 'bekommt' : 'bekommen'} heute um 17 Uhr die Erinnerung mit Treffpunkt.`, 'success')}<div class="mt-4">${btn('Zur Übersicht', { href: '#/anbieter', variant: 'secondary' })}</div>`);
    return linkFrame(`<p class="eyebrow">${esc(a.title)}</p><h1 class="mt-2" style="font-size:1.75rem">Morgen ${names.length === 1 ? 'kommt 1 Neue/r' : `kommen ${names.length} Neue`}: ${names.map(esc).join(', ')}</h1>
      <p class="mt-2 muted">${longDate(o.date)}, Treffpunkt ${esc(a.meeting.label)} um ${o.time.replace(/^(\d+):(\d+)$/, (m, h, mm) => { const t = Number(h) * 60 + Number(mm) - 10; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; })} Uhr.</p>
      <h2 class="mt-6" style="font-size:1.25rem">Wer holt sie ab?</h2>
      <div class="stack mt-4">${[a.contact, a.deputy].map((k) => btn(`${esc(contact(k).fullName)}`, { action: 'lp', block: true, size: 'lg', variant: k === a.contact ? '' : 'secondary', attrs: `data-who="${k}"` })).join('')}${btn('Der Termin fällt aus', { action: 'lp', block: true, variant: 'danger', attrs: 'data-who="cancel"' })}</div>
      <p class="small muted mt-4">Ohne Bestätigung bis 15 Uhr ruft Sie das CIRUNO-Team kurz an.</p>`);
  },
  actions: { lp: (el, e, ctx) => { confirmPickup(ctx.params.occ, el.dataset.who); ctx.rerender(); } },
};

export const linkAttendance = {
  preview: true, // Phase 15: Vorschau – nur Browserdaten, nichts wird gespeichert oder verschickt
  area: 'link-provider', title: 'Erscheinen bestätigen',
  render() {
    const att = S().attendance['a12_2026-11-15'];
    const done = Object.keys(att).length >= 2;
    return linkFrame(`<p class="eyebrow">Monatswanderung · So, 15.11.</p><h1 class="mt-2" style="font-size:1.75rem">Sind diese Neuen gekommen?</h1><p class="muted mt-2">Freiwillig. Es hilft uns zu verstehen, ob CIRUNO wirkt.</p>
      <div class="mt-6" style="display:grid;gap:12px">${['Renate', 'Horst'].map((n) => `<div class="row row--between card card--soft" style="padding:12px 16px"><strong>${n}</strong>${att[n] ? badge(att[n] === 'yes' ? 'gekommen' : 'nicht gekommen', att[n] === 'yes' ? 'success' : '') : `<span class="btn-row">${btn('Ja', { action: 'la', size: 'sm', attrs: `data-n="${n}" data-v="yes"` })}${btn('Nein', { action: 'la', size: 'sm', variant: 'secondary', attrs: `data-n="${n}" data-v="no"` })}</span>`}</div>`).join('')}</div>
      ${done ? `<div class="mt-6">${alertBox('Danke, gespeichert.', '', 'success')}</div>` : ''}`);
  },
  actions: { la: (el, e, ctx) => { store.update((s) => { s.attendance['a12_2026-11-15'][el.dataset.n] = el.dataset.v; }); ctx.rerender({ focus: false }); } },
};

export const linkFresh = {
  preview: true, // Phase 15: Vorschau – nur Browserdaten, nichts wird gespeichert oder verschickt
  area: 'link-provider', title: 'Aktualität bestätigen',
  render(params) {
    const a = activity(params.id);
    const ok = a.confirmedAt >= '2026-12-07';
    return linkFrame(ok ? alertBox('Danke! Bestätigt für weitere 6 Wochen.', '', 'success') : `<h1 style="font-size:1.75rem">Läuft „${esc(a.title)}“ noch so?</h1>
      <p class="muted mt-2">${esc(a.recurringLabel)}, ${a.rule.time} Uhr · ${esc(a.place.name)} · Ansprechperson ${esc(contact(a.contact).name)}</p>
      <div class="stack mt-6">${btn('Ja, alles stimmt', { action: 'lf', block: true, size: 'lg' })}${btn('Etwas hat sich geändert', { href: `#/anbieter/aktivitaet/${a.id}`, block: true, variant: 'secondary' })}${btn('Die Aktivität gibt es nicht mehr', { action: 'lf-end', block: true, variant: 'ghost' })}</div>
      <p class="small muted mt-4">Ohne Antwort erinnern wir Sie nach 7 Tagen. Nach 14 Tagen wird die Aktivität ausgeblendet, bis Sie sie bestätigen.</p>`);
  },
  actions: {
    lf: (el, e, ctx) => { store.update((s) => { s.activities.find((a) => a.id === ctx.params.id).confirmedAt = '2026-12-07'; }); ctx.rerender(); },
    'lf-end': (el, e, ctx) => openDialog({ title: 'Aktivität beenden?', body: '<p>Sie wird sofort ausgeblendet. Alle Angemeldeten bekommen eine Absage.</p>', actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Beenden', value: 'y', variant: 'danger' }], onAction: (v) => { if (v === 'y') toast('Im Prototyp nicht ausgeführt, damit die Beispieldaten erhalten bleiben.', 'info'); } }),
  },
};

export const linkQuestion = {
  preview: true, // Phase 15: Vorschau – nur Browserdaten, nichts wird gespeichert oder verschickt
  area: 'link-provider', title: 'Frage beantworten',
  render(params) {
    const q = S().questions.find((x) => x.id === params.id);
    if (!q) return linkFrame('<p>Diese Frage gibt es nicht mehr.</p>');
    const a = activity(q.actId);
    return linkFrame(q.answer ? `${alertBox(q.held ? 'Wird vom CIRUNO-Team geprüft' : 'Antwort gesendet', q.held ? `Ihre Antwort enthält ${q.held.join(' und ')} und wird vor dem Versand geprüft.` : `${esc(q.from)} bekommt Ihre Antwort per E-Mail oder SMS.`, q.held ? 'warning' : 'success')}<p class="mt-4 muted">„${esc(q.answer)}“</p>`
      : `<p class="eyebrow">${esc(a.title)}</p><h1 class="mt-2" style="font-size:1.75rem">Frage von ${esc(q.from)}</h1><blockquote class="card card--soft card--pad mt-4" style="margin:16px 0 0">„${esc(q.text)}“</blockquote>
      <form data-submit="lq" class="mt-6">${field({ id: 'ans', label: 'Ihre Antwort', textarea: true, rows: 4, hint: 'Links, Kontonummern und Zahlungsaufforderungen sind nicht erlaubt.' })}<div class="mt-4">${btn('Antwort senden', { type: 'submit', block: true, size: 'lg' })}</div></form>`);
  },
  submit: {
    lq(form, data, ctx) {
      const text = (data.ans || '').trim();
      if (text.length < 3) { toast('Bitte schreiben Sie eine Antwort.', 'circle-alert'); return; }
      const flags = contentFlags(text);
      store.update((s) => { const q = s.questions.find((x) => x.id === ctx.params.id); q.answer = text; q.held = flags.length ? flags : null; });
      ctx.rerender();
    },
  },
};
