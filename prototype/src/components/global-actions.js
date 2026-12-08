// Aktionen, die auf mehreren Seiten vorkommen
import { store, S, activity, contact, addMessage } from '../data/store.js';
import { openDialog, toast } from './overlay.js';
import { field, esc, icon, alertBox } from './ui.js';
import { TEAM_PHONE, TEAM_PHONE_HOURS, EMERGENCY_HINT } from '../data/seed.js';

const SUGGESTIONS = {
  default: ['Kann ich erst einmal nur zuschauen?', 'Gibt es eine Toilette?', 'Wie erkenne ich Sie am Treffpunkt?'],
  outdoor: ['Wie schnell wird gegangen?', 'Kann ich zwischendurch Pause machen?', 'Wie erkenne ich Sie am Treffpunkt?'],
};

export function askDialog(actId, { regId } = {}) {
  const act = activity(actId);
  const c = contact(act.contact);
  const u = S().user;
  const sugg = act.outdoor ? SUGGESTIONS.outdoor : SUGGESTIONS.default;
  openDialog({
    title: `Frage an ${esc(c.name)}`,
    body: `<form id="ask-form" novalidate>
      <p class="muted">${esc(c.name)} (${esc(c.role)}) bekommt Ihre Frage per E-Mail und antwortet meist innerhalb von zwei Tagen. ${esc(c.name.split(" ")[0])} sieht nur Ihren Vornamen, nicht Ihre E-Mail-Adresse oder Nummer.</p>
      <p class="small mt-4" style="font-weight:700">Häufige Fragen zum Antippen</p>
      <div class="chip-row mt-2">${sugg.map((s) => `<button type="button" class="chip" data-sugg="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <div class="mt-4">${field({ id: 'q-text', label: 'Ihre Frage', textarea: true, rows: 4, attrs: 'maxlength="500" required' })}<p class="counter"><span data-count>0</span> / 500 Zeichen</p></div>
      ${u ? '' : `${field({ id: 'q-name', label: 'Ihr Vorname', attrs: 'autocomplete="given-name"' })}${field({ id: 'q-contact', label: 'E-Mail oder Mobilnummer für die Antwort', hint: 'Wir schicken Ihnen nur die Antwort. Keine Werbung.', attrs: 'autocomplete="email"' })}`}
      <div class="mt-4">${alertBox('', 'Bitte geben Sie hier keine Telefonnummer oder Adresse an. Bezahlt wird nie im Voraus.', 'info', 'shield-check')}</div>
    </form>`,
    actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Frage senden', value: 'send' }],
    onOpen: (dlg) => {
      const ta = dlg.querySelector('#q-text');
      const counter = dlg.querySelector('[data-count]');
      ta.addEventListener('input', () => { counter.textContent = ta.value.length; });
      dlg.querySelectorAll('[data-sugg]').forEach((b) => b.addEventListener('click', () => { ta.value = b.dataset.sugg; counter.textContent = ta.value.length; ta.focus(); }));
    },
    onAction: (v, dlg) => {
      if (v !== 'send') return;
      const text = dlg.querySelector('#q-text').value.trim();
      const name = u ? u.firstName : dlg.querySelector('#q-name')?.value.trim();
      const contactVal = u ? u.contact : dlg.querySelector('#q-contact')?.value.trim();
      const errs = [];
      if (text.length < 5) errs.push(['q-text', 'Bitte schreiben Sie Ihre Frage (mindestens 5 Zeichen).']);
      if (!u && !name) errs.push(['q-name', 'Bitte geben Sie Ihren Vornamen an.']);
      if (!u && !contactVal) errs.push(['q-contact', 'Bitte geben Sie eine E-Mail-Adresse oder Mobilnummer an.']);
      dlg.querySelectorAll('.field__error').forEach((e) => e.remove());
      dlg.querySelectorAll('.field--error').forEach((e) => e.classList.remove('field--error'));
      if (errs.length) {
        errs.forEach(([id, msg]) => { const f = dlg.querySelector(`[data-field="${id}"]`); f.classList.add('field--error'); f.insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>${msg}</span></p>`); });
        dlg.querySelector(`#${errs[0][0]}`).focus();
        return false;
      }
      const qid = store.nextId('q');
      store.update((s) => { s.questions.unshift({ id: qid, actId, date: null, from: name, text, askedAt: '2026-12-07T10:05', answer: null, own: true, regId: regId || null }); });
      addMessage({ channel: u?.contactType === 'sms' ? 'sms' : 'email', subject: `Ihre Frage an ${c.name} ist angekommen`, body: `„${text}“<br><br>${esc(c.name)} antwortet meist innerhalb von zwei Tagen. Die Antwort bekommen Sie hier und unter „Meine Termine“.`, at: 'Mo, 10:05' });
      toast(`Ihre Frage wurde an ${c.name} gesendet.`);
    },
  });
}

export function callTeamDialog() {
  openDialog({
    title: 'SENCON-Team anrufen',
    body: `<p class="lead">${TEAM_PHONE}</p><p class="muted">${TEAM_PHONE_HOURS}, kostenlos aus allen deutschen Netzen. Außerhalb dieser Zeiten ist das Telefon nicht besetzt.</p>
      <div class="mt-4">${alertBox('Im Prototyp', 'Es wird kein Anruf aufgebaut. Alle Nummern sind erfunden. Bitte nicht selbst wählen.', 'info')}</div>
      <p class="small muted mt-4">${EMERGENCY_HINT}</p>`,
  });
}

export const globalActions = {
  ask: (el) => askDialog(el.dataset.act, { regId: el.dataset.reg }),
  'call-team': () => callTeamDialog(),
  'call-sim': (el) => openDialog({ title: `Anruf: ${esc(el.dataset.name || '')}`, body: `<p class="lead">${esc(el.dataset.number)}</p><p class="muted">Auf einem Smartphone würde jetzt die Telefon-App mit dieser Nummer geöffnet.</p><div class="mt-4">${alertBox('Im Prototyp', 'Es wird kein Anruf aufgebaut. Alle Nummern sind erfunden. Bitte nicht selbst wählen.', 'info')}</div>` }),
  save: (el, e, ctx) => {
    const id = el.dataset.act;
    let saved;
    store.update((s) => { saved = !s.saved.includes(id); s.saved = saved ? [...s.saved, id] : s.saved.filter((x) => x !== id); });
    toast(saved ? 'Gemerkt. Sie finden die Aktivität unter „Meine Termine“.' : 'Nicht mehr gemerkt.');
    ctx.rerender();
  },
  share: (el) => {
    const act = activity(el.dataset.act);
    openDialog({ title: 'Aktivität teilen', body: `<p>Schicken Sie den Link zum Beispiel per WhatsApp oder E-Mail. Die Vorschau zeigt Titel, Datum und Foto.</p>
      <div class="card card--soft card--pad mt-4"><strong>${esc(act.title)}</strong><br><span class="muted small">sencon.example/a/${act.id} (Beispiel-Link)</span></div>`,
      actions: [{ label: 'Schließen', value: 'close', variant: 'secondary' }, { label: 'Link kopieren', value: 'copy' }],
      onAction: (v) => { if (v === 'copy') toast('Link kopiert (simuliert).'); } });
  },
  ics: () => toast('Kalendereintrag heruntergeladen (simuliert).', 'calendar-plus'),
  route: () => toast('Die Route würde in Ihrer Karten-App geöffnet (simuliert).', 'route'),
  print: () => window.print(),
};
