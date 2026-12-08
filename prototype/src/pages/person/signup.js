// Anmeldung nach UF-01 und UF-05: Kontakt → Code → Vorname/PLZ/Regeln (nur neue Konten) → Anmeldebildschirm (REG-02)
import { store, S, activity, occById, activeRegFor, contact, provider, addMessage, pickupTime, isFull, meetingPhone, welcomeConfirmed } from '../../data/store.js';
import { icon, btn, esc, field, choice, segmented, steps, photo, alertBox } from '../../components/ui.js';
import { longDate } from '../../data/dates.js';
import { openDialog, toast } from '../../components/overlay.js';
import { costLabel } from '../../components/activity.js';
import { TEAM_PHONE, TEAM_PHONE_HOURS } from '../../data/seed.js';

const SIM_CODE = '482913';
// Bestehendes Beispielkonto zum Testen von UF-01 „bekannte Adresse“ (erfunden, reservierte Domain)
const DEMO_ACCOUNT = { firstName: 'Monika', contact: 'monika@example.org', plz: '54321' };
let draft = { errors: {}, values: {}, known: null, codeTries: 0 };

function knownAccount(contactValue) {
  const norm = (x) => (x || '').replace(/[\s/-]/g, '').toLowerCase();
  const k = S().knownAccount;
  if (k && norm(k.contact) === norm(contactValue)) return k;
  if (norm(DEMO_ACCOUNT.contact) === norm(contactValue)) return DEMO_ACCOUNT;
  return null;
}

export function contactType(v) {
  const t = v.replace(/[\s/-]/g, '');
  if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v.trim())) return 'email';
  if (/^(\+49|0049|0)1[5-7]\d{7,10}$/.test(t)) return 'sms';
  if (/^(\+|00)\d{6,}$/.test(t)) return 'foreign';
  if (/^0\d{6,}$/.test(t)) return 'landline';
  return null;
}
const RULES = ['Wir begegnen uns freundlich und respektvoll.', 'Wir treffen uns an öffentlichen Orten, nie privat über SENCON.', 'Niemand verlangt Geld im Voraus oder fragt nach Bankdaten.', 'Wir respektieren ein Nein, auch bei Kontaktwünschen.', 'Probleme melden wir dem SENCON-Team. Das geht auch anonym gegenüber der Gruppe.'];

function summary(act, date) {
  return `<div class="summary-strip">${photo(act.photo, '', act.photoPos)}<div><strong>${esc(act.title)}</strong><br><span class="muted small">${longDate(date)}, ${act.rule.time} Uhr · ${costLabel(act.cost)}</span></div></div>`;
}

export default {
  area: 'person',
  title: 'Anmelden',
  render(params, query) {
    const act = activity(params.id);
    const occ = occById(`${params.id}_${params.date}`);
    if (!act || !occ || !welcomeConfirmed(act)) return '<div class="page section"><h1>Termin nicht verfügbar</h1><p class="mt-4"><a href="#/entdecken">Andere Aktivitäten ansehen</a></p></div>';
    const existing = activeRegFor(occ.id);
    if (existing) return `<div class="flow page"><div class="card flow__card">${alertBox('Sie sind für diesen Termin schon angemeldet', '', 'success')}<div class="mt-6">${btn('Zu Ihrem Termin', { href: `#/termin/${existing.id}` })}</div></div></div>`;
    const user = S().user;
    // UF-01: 1 Kontakt → 2 Code → 3 Vorname, PLZ, Regeln (nur neue Konten) → 4 Anmeldebildschirm (REG-02)
    let step = user ? 4 : Number(query.schritt || 1);
    if (!user && ((step === 2 && !draft.values.contact) || (step >= 3 && !draft.codeVerified))) step = 1;
    const total = 4;
    const vormerken = query.vormerken === '1';
    const q = (n) => `#/anmelden/${act.id}/${params.date}?schritt=${n}${vormerken ? '&vormerken=1' : ''}`;
    const back = step === 1 || user ? `#/aktivitaet/${act.id}?termin=${params.date}` : q(step === 3 ? 1 : step - 1);
    const e = draft.errors; const v = draft.values;
    const simNote = `<p class="sim-note">${icon('info', 'icon--sm')}<span>Prototyp: Bitte erfundene Angaben verwenden. Nichts wird gesendet oder gespeichert, außer in diesem Browser.</span></p>`;
    let body = '';

    if (step === 1) {
      body = `${steps(1, total)}
        <h1>${vormerken ? 'Damit wir Sie benachrichtigen können' : 'Wie dürfen wir Sie erreichen?'}</h1>
        <p class="muted">Dorthin schicken wir einen Code, die Bestätigung und eine Erinnerung. Keine Werbung, kein Passwort.</p>
        <form class="mt-6" data-submit="contact" novalidate>
          ${field({ id: 'contact', label: 'E-Mail-Adresse oder Handynummer', value: v.contact, error: e.contact, attrs: 'autocomplete="email" inputmode="email"' })}
          <div class="mt-8">${btn('Code anfordern', { type: 'submit', block: true, size: 'lg', iconRight: 'arrow-right' })}</div>
        </form>
        ${simNote}
        <p class="privacy-note">${icon('lock')}<span>Die Gruppe bekommt Ihre E-Mail-Adresse und Handynummer nicht. Sie sieht nur Ihren Vornamen.</span></p>
        <p class="small muted center mt-4">Lieber am Telefon? Unser Team meldet Sie gern an: <a href="#/hilfe" data-action="call-team">${TEAM_PHONE}</a></p>`;
    } else if (step === 2) {
      const ct = contactType(v.contact || '');
      body = `${steps(2, total)}
        <h1>Bitte geben Sie den Code ein</h1>
        <p class="muted">Wir haben einen 6-stelligen Code ${ct === 'sms' ? 'per SMS an' : 'per E-Mail an'} <strong>${esc(v.contact || '')}</strong> geschickt. Er gilt 10 Minuten.</p>
        <div class="sim-panel" style="margin-top:20px"><span class="sim-panel__title">${icon('smartphone', 'icon--sm')}Simulierte ${ct === 'sms' ? 'SMS' : 'E-Mail'}</span><p style="margin-bottom:0">„Ihr SENCON-Code: <strong style="letter-spacing:0.2em">${SIM_CODE}</strong>. Geben Sie ihn niemandem weiter.“</p></div>
        <form class="mt-6" data-submit="code" novalidate>
          ${draft.codeTries >= 5 ? alertBox('Zu viele Versuche', `Aus Sicherheitsgründen können Sie es in 15 Minuten erneut versuchen. Oder rufen Sie uns an: ${TEAM_PHONE}.`, 'danger') : `
          ${field({ id: 'code', label: 'Code', value: '', error: e.code, inputClass: 'input--code', attrs: 'inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*"' })}
          <div class="mt-6">${btn('Bestätigen', { type: 'submit', block: true, size: 'lg' })}</div>`}
        </form>
        <div class="row mt-6" style="justify-content:space-between">
          <button type="button" class="link-btn" data-action="resend">Code nicht erhalten?</button>
          <a class="link-btn" href="${q(1)}">Andere Adresse eingeben</a>
        </div>`;
    } else if (step === 3) {
      body = `${steps(3, total)}
        <h1>Wie heißen Sie, und wo wohnen Sie ungefähr?</h1>
        <form class="mt-6" data-submit="about" novalidate>
          ${field({ id: 'firstName', label: 'Ihr Vorname', hint: `So begrüßt ${esc(contact(act.contact).name)} Sie am Treffpunkt.`, value: v.firstName, error: e.firstName, attrs: 'autocomplete="given-name" autocapitalize="words"' })}
          ${field({ id: 'plz', label: 'Ihre Postleitzahl', hint: 'Nur um Entfernungen zu berechnen. Ihre Adresse brauchen wir nicht.', value: v.plz ?? S().search.plz, error: e.plz, attrs: 'inputmode="numeric" maxlength="5" autocomplete="postal-code"' })}
          <div class="field ${e.rules ? 'field--error' : ''}" data-field="rules">${choice({ name: 'rules', value: 'ok', label: 'Ich bin mindestens 18 Jahre alt und halte mich an die Gemeinschaftsregeln.', desc: '<button type="button" class="link-btn" data-action="show-rules" style="min-height:0;padding:0">Die 5 Regeln lesen</button>', checked: v.rules === 'ok' })}${e.rules ? `<p class="field__error">${icon('circle-alert')}<span>${e.rules}</span></p>` : ''}</div>
          <div class="mt-8">${btn('Weiter', { type: 'submit', block: true, size: 'lg', iconRight: 'arrow-right' })}</div>
        </form>
        ${simNote}`;
    } else {
      const c = contact(act.contact);
      const callChecked = v.callWish === 'yes';
      body = `${user && !draft.inFlow ? '' : steps(4, total)}
        <h1>${vormerken ? 'Benachrichtigung einrichten' : user && draft.known ? `Willkommen zurück, ${esc(user.firstName)}` : draft.inFlow ? 'Fast geschafft' : 'Ihre Anmeldung'}</h1>
        <div class="mt-4">${summary(act, params.date)}</div>
        ${vormerken ? `<p class="mt-6">Dieser Termin ist ausgebucht. Sobald ein Platz frei wird, schicken wir allen Vorgemerkten gleichzeitig eine Nachricht. Wer zuerst zusagt, bekommt den Platz.</p>
          <form data-submit="watch" class="mt-6">${btn('Benachrichtigen, wenn ein Platz frei wird', { type: 'submit', block: true, size: 'lg', icon: 'bell' })}</form>` : `
        <form class="mt-6" data-submit="register" novalidate>
          <fieldset style="border:0;padding:0;margin:0"><legend class="field__label">Waren Sie schon einmal dabei?</legend>
            <div class="choice-grid choice-grid--2">${choice({ name: 'first', value: 'yes', label: 'Nein, ich bin neu', desc: `${esc(c.name)} holt Sie um ${pickupTime(act)} Uhr ab.`, radio: true, checked: v.first !== 'no' })}${choice({ name: 'first', value: 'no', label: 'Ja, ich kenne die Gruppe', radio: true, checked: v.first === 'no' })}</div>
          </fieldset>
          <div class="field mt-6"><span class="field__label" id="comp-l">Bringen Sie jemanden mit?</span>${segmented('companions', [[0, 'Nein'], [1, '1 Person'], [2, '2 Personen']], v.companions ?? 0).replace('role="radiogroup"', 'role="radiogroup" aria-labelledby="comp-l"')}</div>
          <div class="field mt-6">${choice({ name: 'callWish', value: 'yes', label: 'Ich hätte vorher gern einen kurzen Anruf', desc: 'Jemand von der Gruppe oder vom SENCON-Team ruft Sie spätestens am Tag vor dem Termin an.', checked: callChecked, attrs: 'data-change="toggle-call"' })}</div>
          <div id="call-extra" ${callChecked ? '' : 'hidden'}>
            ${field({ id: 'callPhone', label: 'Unter welcher Nummer?', type: 'tel', hint: 'Handy oder Festnetz.', value: v.callPhone || (contactType(S().user?.contact || '') === 'sms' ? S().user.contact : ''), error: e.callPhone, attrs: 'autocomplete="tel"' })}
            <div class="mt-4 ${e.callConsent ? 'field--error' : ''}" data-field="callConsent">${choice({ name: 'callConsent', value: 'ok', label: `${esc(provider(act.providerId).short)} oder das SENCON-Team dürfen mich einmal unter dieser Nummer anrufen.`, desc: 'Die Nummer wird nur dafür verwendet und nach dem Termin gelöscht.', checked: v.callConsent === 'ok' })}${e.callConsent ? `<p class="field__error">${icon('circle-alert')}<span>${e.callConsent}</span></p>` : ''}</div>
          </div>
          <div class="mt-6">${field({ id: 'question', label: `Frage an ${esc(c.name)}`, optional: true, textarea: true, rows: 3, value: v.question, hint: 'Zum Beispiel: „Kann ich erst einmal zuschauen?“', attrs: 'maxlength="500"' })}</div>
          <div class="mt-8">${btn('Verbindlich anmelden', { type: 'submit', block: true, size: 'lg', icon: 'check' })}</div>
          <p class="small muted center mt-3">Sie können sich jederzeit mit einem Klick wieder abmelden.</p>
        </form>`}`;
    }
    return `<div class="page"><div class="flow">
      <a class="backlink" href="${back}">${icon('chevron-left')}Zurück</a>
      <div class="card flow__card">${body}</div>
    </div></div>`;
  },
  mount(root, params, query) {
    const first = root.querySelector('[aria-invalid="true"]') || (Number(query.schritt) === 2 ? root.querySelector('#code') : null);
    if (first) first.focus();
  },
  actions: {
    'show-rules': () => openDialog({ title: 'Unsere Gemeinschaftsregeln', body: `<ol style="padding-left:24px;display:grid;gap:12px">${RULES.map((r) => `<li>${r}</li>`).join('')}</ol>` }),
    resend: () => openDialog({ title: 'Code nicht erhalten?', body: `<ul style="padding-left:24px;display:grid;gap:8px"><li>Bei E-Mails: Schauen Sie bitte auch im Spam-Ordner nach.</li><li>Die Zustellung kann bis zu 2 Minuten dauern.</li><li>Prüfen Sie, ob die Adresse oder Nummer stimmt.</li></ul><p class="mt-4">Klappt es nicht? Rufen Sie uns an: <strong>${TEAM_PHONE}</strong></p>`, actions: [{ label: 'Schließen', value: 'close', variant: 'secondary' }, { label: 'Neuen Code senden', value: 'send' }], onAction: (v) => { if (v === 'send') toast('Ein neuer Code wurde gesendet (simuliert).'); } }),
    'toggle-call': (el) => { document.getElementById('call-extra').hidden = !el.checked; if (el.checked) document.getElementById('callPhone').focus(); },
  },
  submit: {
    contact(form, data, ctx) {
      const ct = contactType(data.contact || '');
      let err = null;
      if (!data.contact) err = 'Bitte geben Sie eine E-Mail-Adresse oder Handynummer ein.';
      else if (ct === 'foreign') err = 'Handynummern aus dem Ausland können wir noch nicht nutzen. Bitte verwenden Sie Ihre E-Mail-Adresse.';
      else if (ct === 'landline') err = 'Das sieht nach einer Festnetznummer aus. Dorthin können wir keine SMS schicken. Bitte geben Sie eine Handynummer oder E-Mail-Adresse an.';
      else if (!ct) err = 'Bitte prüfen Sie die Eingabe, z. B. name@example.org oder 0151 23456789.';
      draft.values = { ...draft.values, contact: (data.contact || '').trim() };
      draft.errors = err ? { contact: err } : {};
      if (err) { ctx.rerender({ focus: false }); document.getElementById('contact')?.focus(); return; }
      // SAF-03: Für bekannte und unbekannte Adressen sieht der nächste Schritt gleich aus.
      draft.codeTries = 0;
      ctx.go(`#/anmelden/${ctx.params.id}/${ctx.params.date}?schritt=2${ctx.query.vormerken ? '&vormerken=1' : ''}`);
    },
    code(form, data, ctx) {
      const code = (data.code || '').replace(/\s/g, '');
      if (code !== SIM_CODE) {
        draft.codeTries += 1;
        draft.errors = { code: code.length !== 6 ? 'Der Code hat 6 Ziffern.' : `Der Code stimmt nicht. Noch ${5 - draft.codeTries} ${5 - draft.codeTries === 1 ? 'Versuch' : 'Versuche'}.` };
        ctx.rerender({ focus: false }); document.getElementById('code')?.focus(); return;
      }
      draft.errors = {};
      const k = knownAccount(draft.values.contact);
      const vm = ctx.query.vormerken ? '&vormerken=1' : '';
      if (k) {
        // UF-01: bekannte Adresse → normaler Login, keine weiteren Angaben
        draft.known = true; draft.inFlow = true;
        store.update((s) => { s.user = { interests: [], times: [], access: [], digest: null, prefsDone: false, ...k, contact: draft.values.contact, contactType: contactType(draft.values.contact) }; if (!s.search.plz) s.search.plz = s.user.plz; });
        toast(`Willkommen zurück, ${k.firstName}.`);
        ctx.go(`#/anmelden/${ctx.params.id}/${ctx.params.date}?schritt=4${vm}`);
        return;
      }
      draft.codeVerified = true;
      ctx.go(`#/anmelden/${ctx.params.id}/${ctx.params.date}?schritt=3${vm}`);
    },
    about(form, data, ctx) {
      if (!draft.codeVerified) { ctx.go(`#/anmelden/${ctx.params.id}/${ctx.params.date}?schritt=1`); return; }
      const err = {};
      if (!data.firstName || data.firstName.trim().length < 2) err.firstName = 'Bitte geben Sie Ihren Vornamen ein.';
      if (!/^\d{5}$/.test((data.plz || '').trim())) err.plz = 'Bitte geben Sie eine fünfstellige Postleitzahl ein.';
      if (data.rules !== 'ok') err.rules = 'Bitte bestätigen Sie, dass Sie mindestens 18 sind und die Regeln einhalten.';
      draft.values = { ...draft.values, firstName: data.firstName, plz: data.plz, rules: data.rules };
      draft.errors = err;
      if (Object.keys(err).length) { ctx.rerender({ focus: false }); document.querySelector('[aria-invalid="true"], .field--error input')?.focus(); return; }
      const v = draft.values;
      store.update((s) => {
        s.user = { firstName: v.firstName.trim(), contact: v.contact, contactType: contactType(v.contact), plz: v.plz.trim(), interests: [], times: [], access: [], digest: null, prefsDone: false };
        if (!s.search.plz) s.search.plz = s.user.plz;
      });
      draft.known = false; draft.inFlow = true;
      toast(`Willkommen, ${S().user.firstName}. Ihr Konto ist angelegt.`);
      ctx.go(`#/anmelden/${ctx.params.id}/${ctx.params.date}?schritt=4${ctx.query.vormerken ? '&vormerken=1' : ''}`);
    },
    watch(form, data, ctx) {
      store.update((s) => { s.watch = [...(s.watch || []), `${ctx.params.id}_${ctx.params.date}`]; });
      toast('Vorgemerkt. Wird ein Platz frei, bekommen Sie sofort eine Nachricht.', 'bell');
      ctx.go(`#/aktivitaet/${ctx.params.id}?termin=${ctx.params.date}`);
    },
    register(form, data, ctx) {
      const err = {};
      if (data.callWish === 'yes') {
        const t = contactType(data.callPhone || '');
        if (!data.callPhone || !(t === 'sms' || t === 'landline')) err.callPhone = 'Bitte geben Sie eine deutsche Telefonnummer an.';
        if (data.callConsent !== 'ok') err.callConsent = 'Bitte bestätigen Sie, dass wir Sie anrufen dürfen.';
      }
      draft.values = { ...draft.values, first: data.first === 'yes' ? 'yes' : 'no', companions: Number(data.companions || 0), callWish: data.callWish, callPhone: data.callPhone, callConsent: data.callConsent, question: data.question };
      draft.errors = err;
      if (Object.keys(err).length) { ctx.rerender({ focus: false }); document.querySelector('[aria-invalid="true"]')?.focus() || document.querySelector('.field--error input')?.focus(); return; }
      const act = activity(ctx.params.id);
      if (isFull(act, ctx.params.date)) { toast('Leider ist der Termin inzwischen ausgebucht.', 'circle-alert'); ctx.go(`#/aktivitaet/${act.id}?termin=${ctx.params.date}`); return; }
      const id = store.nextId('t');
      const v = draft.values;
      const firstVisit = v.first !== 'no';
      store.update((s) => {
        s.regs.unshift({ id, occId: `${act.id}_${ctx.params.date}`, actId: act.id, date: ctx.params.date, time: act.rule.time, firstVisit, companions: v.companions, callWish: v.callWish === 'yes' ? { phone: v.callPhone, status: 'offen' } : null, question: v.question?.trim() || null, status: 'active', phase: 'booked', createdAt: 'Mo, 7.12., 10:04', feedback: null, followup21: null, nobody: null });
        if (v.question?.trim()) s.questions.unshift({ id: store.nextId('q'), actId: act.id, date: ctx.params.date, from: s.user.firstName, text: v.question.trim(), askedAt: '2026-12-07T10:04', answer: null, own: true, regId: id });
      });
      const c = contact(act.contact); const mp = meetingPhone(act);
      addMessage({ regId: id, channel: S().user.contactType === 'sms' ? 'sms' : 'email', at: 'Mo, 10:04', subject: `Sie sind dabei: ${act.title}`,
        body: `${longDate(ctx.params.date)}, ${act.rule.time} Uhr.${firstVisit ? `<br><br><strong>Ihr erster Besuch:</strong> ${esc(c.name)} erwartet Sie um ${pickupTime(act)} Uhr: ${esc(act.meeting.label)}. ${esc(c.name)} weiß, dass Sie zum ersten Mal kommen.<br>Niemand da? Warten Sie bis 5 Minuten nach Beginn und rufen Sie dann ${mp ? `das Treffpunkt-Telefon an: ${esc(mp.number)}` : `das SENCON-Team an: ${TEAM_PHONE} (${TEAM_PHONE_HOURS})`}.` : ''}`,
        actions: [['Termin ansehen', `#/termin/${id}`], ['Abmelden', `#/termin/${id}?abmelden=1`]] });
      draft = { errors: {}, values: {}, known: null, codeTries: 0 };
      ctx.go(`#/termin/${id}?neu=1`);
    },
  },
};
