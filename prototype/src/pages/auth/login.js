// Anmelden mit einem bestehenden Konto (Personen und Gruppen). Neue Konten entstehen bei der ersten Anmeldung zu einer Aktivität (UF-01).
import { S } from '../../data/store.js';
import { icon, btn, esc, field, alertBox, steps, choice } from '../../components/ui.js';
import { toast } from '../../components/overlay.js';
import { contactError, contactType } from '../../data/contact.js';
import { api, meta, refreshAll } from '../../data/api.js';
import { TEAM_PHONE } from '../../data/seed.js';

// Bereiche mit eigener Rolle. Der Server prüft die Rolle bei jeder Anfrage; diese Angaben steuern nur die Texte.
const AREAS = {
  anbieter: { role: 'provider', h1: 'Anmelden im Bereich für Gruppen', home: '#/anbieter', homeLabel: 'Zum Bereich für Gruppen',
    intro: 'Mit der E-Mail-Adresse oder Handynummer, die bei CIRUNO für Ihre Gruppe hinterlegt ist.',
    wrong: ['Dieses Konto gehört zu keiner Gruppe', 'Der Bereich für Gruppen ist nur für geprüfte Gruppen. Melden Sie sich bitte mit dem Konto Ihrer Gruppe an.'],
    samples: 'gerd@example.org (Wanderfreunde), sabine@example.org (Stadtteilzentrum)', noAccount: 'Gruppen werden vom CIRUNO-Team geprüft und freigeschaltet. Bitte wenden Sie sich an das Team.' },
  team: { role: 'team', h1: 'Anmelden in der Team-Konsole', home: '#/team/pruefung', homeLabel: 'Zur Team-Konsole',
    intro: 'Nur für Mitarbeitende des CIRUNO-Teams.',
    wrong: ['Dieses Konto hat keinen Zugang zur Team-Konsole', 'Die Team-Konsole ist nur für Mitarbeitende des CIRUNO-Teams. Melden Sie sich bitte mit Ihrem Team-Konto an.'],
    samples: 'team@example.org', noAccount: 'Team-Konten werden nur intern angelegt.' },
};
const HOME = { provider: '#/anbieter', team: '#/team/pruefung', person: '#/termine' };

let st = { contact: '', errors: {}, locked: false, noAccount: false, busy: false };

const url = (query, step) => `#/login?${new URLSearchParams({ ...(query.bereich ? { bereich: query.bereich } : {}), ...(query.ziel ? { ziel: query.ziel } : {}), ...(step ? { schritt: step } : {}) })}`;
// Nur interne Ziele innerhalb der App (kein Schema, kein Host); einfache Abfrageparameter wie ?tab=verwaltung sind erlaubt
const safeTarget = (z) => (z && /^\/[a-z0-9/_-]*(\?[a-z0-9=&_-]*)?$/i.test(z) ? `#${z}` : null);

async function requestCode(query, ctx, again) {
  try {
    await api('/api/auth/request-code', { method: 'POST', body: { contact: st.contact, website: document.querySelector('input[name=website]')?.value || '' } });
    st.errors = {}; st.locked = false;
    if (again) { toast(meta.devDelivery ? 'Neuer Code erstellt (Entwicklungsumgebung, nicht verschickt).' : 'Ein neuer Code wurde verschickt.'); ctx.rerender({ focus: false }); }
    return true;
  } catch (e) {
    st.errors = { contact: e.fields?.contact || e.message };
    if (again) { toast(e.message, 'circle-alert'); ctx.rerender({ focus: false }); }
    return false;
  }
}

export default {
  area: 'person',
  title: 'Anmelden',
  render(params, query) {
    const area = AREAS[query.bereich] || null;
    const forProvider = !!area;
    const user = S().user;
    if (user && (!area || user.role === area.role)) {
      return `<div class="page"><div class="flow"><div class="card flow__card">${alertBox(`Sie sind angemeldet als ${esc(user.firstName)}`, '', 'success')}
        <div class="mt-6">${btn(area ? area.homeLabel : user.role === 'provider' ? 'Zum Bereich für Gruppen' : user.role === 'team' ? 'Zur Team-Konsole' : 'Zu meinen Terminen', { href: area ? area.home : HOME[user.role] || '#/termine', block: true })}</div></div></div></div>`;
    }
    const step = Number(query.schritt) === 2 && st.contact ? 2 : 1;
    const e = st.errors;
    const devNote = meta.devDelivery ? `<p class="sim-note">${icon('info', 'icon--sm')}<span>Lokale Entwicklungsumgebung: Es werden keine E-Mails oder SMS verschickt. Beispielkonten: ${area ? area.samples : 'monika@example.org'}.</span></p>` : '';
    let body;
    if (step === 1) {
      body = `${steps(1, 2)}
        <h1>${area ? area.h1 : 'Anmelden'}</h1>
        <p class="muted">${area ? area.intro : 'Mit der E-Mail-Adresse oder Handynummer, die Sie bei Ihrer ersten Anmeldung angegeben haben.'} Sie bekommen einen Code. Ein Passwort brauchen Sie nicht.</p>
        ${user && area ? `<div class="mt-4">${alertBox(area.wrong[0], `Sie sind als ${esc(user.firstName)} angemeldet. ${area.wrong[1]}`, 'warning')}</div>` : ''}
        <form class="mt-6" data-submit="contact" novalidate>
          ${field({ id: 'contact', label: 'E-Mail-Adresse oder Handynummer', value: st.contact, error: e.contact, attrs: 'autocomplete="email" inputmode="email"' })}
          <div class="hp-field" aria-hidden="true"><label>Dieses Feld bitte leer lassen <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
          <div class="mt-8">${btn('Code anfordern', { type: 'submit', block: true, size: 'lg', iconRight: 'arrow-right' })}</div>
        </form>${devNote}
        <p class="small muted center mt-4">Probleme beim Anmelden? Unser Team hilft: ${TEAM_PHONE}</p>`;
    } else {
      const ct = contactType(st.contact);
      body = `${steps(2, 2)}
        <h1>${st.signupToken ? 'Konto anlegen' : 'Bitte geben Sie den Code ein'}</h1>
        <p class="muted" ${st.signupToken ? 'hidden' : ''}>${meta.devDelivery ? `Für <strong>${esc(st.contact)}</strong> wurde ein 6-stelliger Code erstellt. In der Entwicklungsversion wird er nicht verschickt, sondern unten angezeigt.` : `Wir haben einen 6-stelligen Code ${ct === 'sms' ? 'per SMS an' : 'per E-Mail an'} <strong>${esc(st.contact)}</strong> geschickt.`} Er gilt 10 Minuten.</p>
        ${meta.devDelivery && !st.signupToken ? `<div class="sim-panel" style="margin-top:20px"><span class="sim-panel__title">${icon('smartphone', 'icon--sm')}Entwicklungsumgebung: nicht verschickte ${ct === 'sms' ? 'SMS' : 'E-Mail'}</span><p style="margin-bottom:0" data-dev-code>Nachricht wird geladen …</p><p class="small muted" style="margin:8px 0 0">Nur in der lokalen Entwicklung sichtbar.</p></div>` : ''}
        ${st.signupToken ? `<div class="mt-6">${alertBox('Für diese Adresse gibt es noch kein Konto', 'Mit zwei Angaben legen Sie jetzt eins an. Andere Mitglieder sehen nur Ihren Vornamen.', 'info')}</div>
        <form class="mt-6" data-submit="profile" novalidate>
          ${field({ id: 'firstName', label: 'Vorname', value: st.firstName || '', error: e.firstName, attrs: 'autocomplete="given-name" maxlength="40"' })}
          ${field({ id: 'plz', label: 'Postleitzahl', value: st.plz || '', error: e.plz, hint: 'Damit wir Angebote in Ihrer Nähe zeigen. Sie ist für niemanden sichtbar.', attrs: 'inputmode="numeric" maxlength="5" autocomplete="postal-code"' })}
          <div class="field ${e.rules ? 'field--error' : ''}" data-field="rules">${choice({ name: 'rules', value: 'ok', label: 'Ich bin mindestens 18 Jahre alt und halte mich an die Gemeinschaftsregeln.', desc: '<a href="#/regeln">Die Regeln lesen</a>' })}${e.rules ? `<p class="field__error">${icon('circle-alert')}<span>${e.rules}</span></p>` : ''}</div>
          <div class="mt-6">${btn('Konto anlegen', { type: 'submit', block: true, size: 'lg' })}</div>
        </form>` : st.noAccount ? `<div class="mt-6">${alertBox('Für diese Adresse gibt es noch kein Konto', area ? area.noAccount : 'Ein Konto entsteht bei Ihrer ersten Anmeldung zu einer Aktivität.', 'info')}<div class="mt-4">${btn(forProvider ? 'Zurück' : 'Aktivitäten entdecken', { href: forProvider ? url(query, 1) : '#/entdecken', block: true, variant: 'secondary' })}</div></div>` : `
        <form class="mt-6" data-submit="code" novalidate>
          ${st.locked ? `${alertBox('Zu viele Versuche', 'Dieser Code gilt aus Sicherheitsgründen nicht mehr. Bitte fordern Sie einen neuen an.', 'danger')}<div class="mt-6">${btn('Neuen Code anfordern', { action: 'resend', block: true, variant: 'secondary' })}</div>` : `
          ${field({ id: 'code', label: 'Code', value: '', error: e.code, inputClass: 'input--code', attrs: 'inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*"' })}
          <div class="mt-6">${btn('Anmelden', { type: 'submit', block: true, size: 'lg' })}</div>`}
        </form>
        <div class="row mt-6" style="justify-content:space-between">
          <button type="button" class="link-btn" data-action="resend">Neuen Code senden</button>
          <a class="link-btn" href="${url(query, 1)}">Andere Adresse eingeben</a>
        </div>`}`;
    }
    return `<div class="page"><div class="flow"><a class="backlink" href="${step === 2 ? url(query, 1) : '#/'}">${icon('chevron-left')}Zurück</a><div class="card flow__card">${body}</div></div></div>`;
  },
  mount(root) {
    const first = root.querySelector('[aria-invalid="true"]') || root.querySelector('#code');
    if (first) first.focus();
    const out = root.querySelector('[data-dev-code]');
    if (out && st.contact) {
      api(`/api/dev/outbox?to=${encodeURIComponent(st.contact)}`).then((r) => { out.textContent = r.message ? `„${r.message.body}“` : 'Keine Nachricht gefunden.'; }).catch(() => { out.textContent = 'Die Nachricht konnte nicht geladen werden.'; });
    }
  },
  actions: {
    resend: async (el, e, ctx) => { await requestCode(ctx.query, ctx, true); },
  },
  submit: {
    async contact(form, data, ctx) {
      if (st.busy) return;
      st.contact = (data.contact || '').trim(); st.noAccount = false; st.signupToken = null;
      const err = contactError(st.contact);
      if (err) { st.errors = { contact: err }; ctx.rerender({ focus: false }); document.getElementById('contact')?.focus(); return; }
      st.busy = true; form.querySelector('button[type=submit]').disabled = true;
      const ok = await requestCode(ctx.query, ctx, false);
      st.busy = false;
      if (ok) ctx.go(url(ctx.query, 2)); else { ctx.rerender({ focus: false }); document.getElementById('contact')?.focus(); }
    },
    async profile(form, data, ctx) {
      if (st.busy) return;
      st.firstName = (data.firstName || '').trim(); st.plz = (data.plz || '').trim();
      const e = {};
      if (st.firstName.length < 2) e.firstName = 'Bitte geben Sie Ihren Vornamen ein.';
      if (!/^\d{5}$/.test(st.plz)) e.plz = 'Die Postleitzahl hat 5 Ziffern.';
      if (data.rules !== 'ok') e.rules = 'Bitte bestätigen Sie das, um fortzufahren.';
      st.errors = e;
      if (Object.keys(e).length) { ctx.rerender({ focus: false }); document.querySelector('[aria-invalid="true"], .field--error input')?.focus(); return; }
      st.busy = true;
      try {
        await api('/api/auth/register', { method: 'POST', body: { signupToken: st.signupToken, firstName: st.firstName, plz: st.plz, rulesAccepted: true } });
        await refreshAll();
        const target = safeTarget(ctx.query.ziel) || '#/communities';
        toast(`Willkommen bei CIRUNO, ${st.firstName}.`);
        st = { contact: '', errors: {}, locked: false, noAccount: false, busy: false };
        ctx.go(target);
      } catch (err) {
        if (err.code === 'signup_expired' || err.status === 401) { st = { ...st, signupToken: null, errors: { contact: 'Die Anmeldung ist abgelaufen. Bitte fordern Sie einen neuen Code an.' } }; ctx.go(url(ctx.query, 1)); return; }
        st.errors = err.fields && Object.keys(err.fields).length ? err.fields : { firstName: err.message };
        ctx.rerender({ focus: false });
      } finally { st.busy = false; }
    },
    async code(form, data, ctx) {
      if (st.busy) return;
      const code = (data.code || '').replace(/\s/g, '');
      if (!/^\d{6}$/.test(code)) { st.errors = { code: 'Der Code hat 6 Ziffern.' }; ctx.rerender({ focus: false }); document.getElementById('code')?.focus(); return; }
      st.busy = true; form.querySelector('button[type=submit]').disabled = true;
      try {
        const r = await api('/api/auth/verify', { method: 'POST', body: { contact: st.contact, code } });
        if (r.status !== 'signed_in') {
          // Personen können hier direkt ein Konto anlegen; Gruppen- und Team-Konten entstehen nur über das CIRUNO-Team
          if (!AREAS[ctx.query.bereich] && r.signupToken) st.signupToken = r.signupToken; else st.noAccount = true;
          st.errors = {}; ctx.rerender({ focus: false }); return;
        }
        await refreshAll();
        const target = safeTarget(ctx.query.ziel) || (HOME[r.user.role] || '#/termine');
        st = { contact: '', errors: {}, locked: false, noAccount: false, busy: false };
        toast(`Willkommen zurück, ${r.user.firstName}.`);
        ctx.go(target);
      } catch (e) {
        if (e.code === 'code_locked') st.locked = true;
        st.errors = { code: e.fields?.code || e.message };
        ctx.rerender({ focus: false }); document.getElementById('code')?.focus();
      } finally { st.busy = false; }
    },
  },
};
