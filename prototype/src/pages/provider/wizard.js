// Anbieter: Neue Aktivität in 4 Schritten + Prüfen (UF-A2, ANB-03/04, §5.3, §6.5)
import { store, S, contact } from '../../data/store.js';
import { icon, btn, esc, field, choice, alertBox, photo, avatar } from '../../components/ui.js';
import { expectationCard } from '../../components/activity.js';
import { CATEGORIES, PHOTOS } from '../../data/seed.js';
import { toast } from '../../components/overlay.js';
import { PROVIDER_ID } from './nav.js';
import { contentFlags } from './overview.js';

// ANB-03: 4 Schritte; „Vorschau und einreichen“ ist kein eigener Eingabeschritt
const STEPS = ['Grundlagen', 'Erwartungskarte', 'Termine', 'Für Neue', 'Vorschau'];
const WEEKDAYS = [['1', 'Montag'], ['2', 'Dienstag'], ['3', 'Mittwoch'], ['4', 'Donnerstag'], ['5', 'Freitag'], ['6', 'Samstag'], ['0', 'Sonntag']];
const SAMPLE_PHOTOS = ['wald', 'kaffee', 'setzlinge', 'werkzeug', 'farben', 'schach'];

function draft() {
  const s = S();
  if (!s.drafts.new) store.update((st) => { st.drafts.new = { schedule: [['', ''], ['', ''], ['', '']], categories: [], access: {}, cost: { kind: 'free' }, rule: { freq: 'weekly', weekday: '4', time: '' }, contact: 'gerd', deputy: 'helga', promise: false }; });
  return S().drafts.new;
}
const set = (fn) => store.update((s) => fn(s.drafts.new));

function preview(d) {
  const act = {
    id: 'preview', what: d.what || 'Hier erscheint Ihre Beschreibung.', schedule: d.schedule.filter(([t, x]) => t || x),
    effort: Number(d.effort) || 0, effortNote: d.effortNote, group: d.groupMin && d.groupMax ? [d.groupMin, d.groupMax] : null, ageMix: d.ageMix,
    cost: d.cost.kind === 'paid' ? { kind: 'paid', amount: d.cost.amount || '?', note: d.cost.note } : { kind: d.cost.kind, note: d.cost.note },
    bring: d.bring, skills: d.skills, access: { stepfree: d.access.stepfree || '–', seating: d.access.seating === 'yes', wc: d.access.wc === 'yes', transit: d.access.transit || '–' },
    outdoor: d.outdoor === 'yes', weather: d.weather, signup: { limited: d.limited === 'yes', seats: d.seats },
  };
  return `<aside class="wizard__preview" aria-label="Vorschau"><p class="eyebrow" style="margin-bottom:8px">Vorschau für Interessierte</p>${expectationCard(act, { compact: true })}</aside>`;
}

function stepper(cur) {
  return `<ol class="stepper" aria-label="Fortschritt">${STEPS.map((s, i) => `<li class="${i + 1 < cur ? 'is-done' : i + 1 === cur ? 'is-current' : ''}" ${i + 1 === cur ? 'aria-current="step"' : ''}>${i < 4 ? `${i + 1}. ` : ''}${s}</li>`).join('')}</ol>`;
}

const ex = (t) => `<p class="example">Beispiel: ${t}</p>`;

export default {
  area: 'provider',
  title: 'Neue Aktivität',
  render(params, query) {
    const d = draft();
    const step = Math.min(5, Math.max(1, Number(query.schritt || 1)));
    const e = d.errors || {};
    let body = '';

    if (step === 1) body = `
      <section class="card form-section"><h2>Worum geht es?</h2>
        ${field({ id: 'title', label: 'Titel', value: d.title, error: e.title, hint: 'Kurz und konkret, ohne Großbuchstaben oder Ausrufezeichen.', attrs: 'maxlength="70" placeholder="z. B. Spaziergang mit Kaffee am Stadtwald"' })}
        <fieldset class="field mt-6" style="border:0;padding:0;margin:24px 0 0"><legend class="field__label">Kategorie (1 oder 2)</legend>
          <div class="chip-row">${CATEGORIES.map((c) => `<button type="button" class="chip ${d.categories.includes(c.id) ? 'is-active' : ''}" aria-pressed="${d.categories.includes(c.id)}" data-action="cat" data-id="${c.id}">${icon(c.icon)}${esc(c.label)}</button>`).join('')}</div>
          ${e.categories ? `<p class="field__error">${icon('circle-alert')}<span>${e.categories}</span></p>` : ''}</fieldset></section>
      <section class="card form-section"><h2>Wo findet es statt?</h2>
        ${field({ id: 'placeName', label: 'Name des Ortes', value: d.placeName, error: e.placeName, attrs: 'placeholder="z. B. Waldparkplatz Seestraße"' })}
        ${field({ id: 'address', label: 'Adresse', value: d.address, error: e.address, hint: 'Nur öffentliche Orte. Privatwohnungen sind nicht erlaubt.', attrs: 'placeholder="Straße, Hausnummer, PLZ"' })}</section>
      <section class="card form-section"><h2>Foto</h2><p class="muted" style="margin-bottom:16px">Ein echtes Foto Ihrer Gruppe oder des Ortes wirkt am besten. Im Prototyp wählen Sie ein Beispielbild.</p>
        <div class="choice-grid choice-grid--3">${SAMPLE_PHOTOS.map((p) => `<label class="interest"><input type="radio" name="photo" value="${p}" ${d.photo === p ? 'checked' : ''}><span style="padding:0;overflow:hidden;min-height:0">${photo(p, PHOTOS[p]).replace('<img', '<img style="aspect-ratio:16/10;width:100%;object-fit:cover"')}<span style="padding:8px 12px;font-size:0.95rem">${esc(PHOTOS[p])}</span></span></label>`).join('')}</div></section>`;

    if (step === 2) body = `
      <section class="card form-section"><h2>Was machen wir?</h2>${ex('„Wir gehen in gemütlichem Tempo 4 km durch den Stadtwald und trinken danach Kaffee.“')}
        ${field({ id: 'what', label: 'Was passiert? (1 bis 3 Sätze)', textarea: true, rows: 3, value: d.what, error: e.what, attrs: 'maxlength="400"' })}</section>
      <section class="card form-section"><h2>Wie läuft es ab?</h2><p class="muted" style="margin-bottom:12px">Bis zu 5 Zeilen. Die erste Zeile ist das Treffen der Neuen.</p>
        ${d.schedule.map(([t, x], i) => `<div class="input-group" style="margin-top:8px"><input class="input" style="max-width:110px" name="st${i}" value="${esc(t)}" placeholder="9:50" aria-label="Uhrzeit Zeile ${i + 1}"><input class="input" name="sx${i}" value="${esc(x)}" placeholder="${['Treffen am Treffpunkt, Begrüßung der Neuen', 'Start', 'Ende'][i] || ''}" aria-label="Beschreibung Zeile ${i + 1}"></div>`).join('')}
        ${d.schedule.length < 5 ? `<button type="button" class="link-btn mt-2" data-action="add-row">${icon('plus', 'icon--sm')}Zeile hinzufügen</button>` : ''}
        ${e.schedule ? `<p class="field__error">${icon('circle-alert')}<span>${e.schedule}</span></p>` : ''}</section>
      <section class="card form-section"><h2>Anstrengung, Dauer und Gruppe</h2>
        <fieldset style="border:0;padding:0;margin:0"><legend class="field__label">Wie anstrengend ist es?</legend><div class="choice-grid choice-grid--3">${[['1', 'Leicht', 'z. B. im Sitzen, gemütliches Gehen'], ['2', 'Mittel', 'z. B. zügiges Gehen, Bücken'], ['3', 'Anspruchsvoll', 'z. B. Steigungen, lange Strecken']].map(([v, l, de]) => choice({ name: 'effort', value: v, label: l, desc: de, radio: true, checked: d.effort === v })).join('')}</div>
        ${e.effort ? `<p class="field__error">${icon('circle-alert')}<span>${e.effort}</span></p>` : ''}</fieldset>
        <div class="mt-4">${field({ id: 'effortNote', label: 'Ein Satz dazu', optional: true, value: d.effortNote, attrs: 'placeholder="z. B. Flache Wege, Bänke unterwegs"' })}</div>
        <div class="inline-fields mt-6">${field({ id: 'duration', label: 'Dauer in Minuten', type: 'number', value: d.duration, error: e.duration, attrs: 'min="15" max="600" inputmode="numeric"' })}<div class="field"><span class="field__label">Gruppengröße (üblich)</span><div class="input-group"><input class="input" name="groupMin" type="number" value="${esc(d.groupMin || '')}" aria-label="von" placeholder="von"><input class="input" name="groupMax" type="number" value="${esc(d.groupMax || '')}" aria-label="bis" placeholder="bis"></div>${e.group ? `<p class="field__error">${icon('circle-alert')}<span>${e.group}</span></p>` : ''}</div></div>
        <div class="mt-4">${field({ id: 'ageMix', label: 'Altersmischung', optional: true, value: d.ageMix, attrs: 'placeholder="z. B. meist 60–75 oder gemischt"' })}</div></section>
      <section class="card form-section"><h2>Kosten und Mitbringen</h2>
        <fieldset style="border:0;padding:0;margin:0"><legend class="field__label">Was kostet es?</legend><div class="choice-grid choice-grid--3">${[['free', 'Kostenlos'], ['donation', 'Spende erwünscht'], ['paid', 'Fester Betrag']].map(([v, l]) => choice({ name: 'costKind', value: v, label: l, radio: true, checked: d.cost.kind === v })).join('')}</div></fieldset>
        <div class="inline-fields mt-4">${field({ id: 'costAmount', label: 'Betrag in Euro (bei festem Betrag)', type: 'number', value: d.cost.amount, error: e.costAmount, attrs: 'min="0" step="0.5"' })}${field({ id: 'costNote', label: 'Wofür?', optional: true, value: d.cost.note, attrs: 'placeholder="z. B. für Material"' })}</div>
        <div class="mt-4">${alertBox('', 'Bezahlt wird auf SENCON nur vor Ort. Vorauszahlungen, Überweisungen und Bezahllinks sind nicht erlaubt.', 'info', 'shield-check')}</div>
        <div class="mt-6">${field({ id: 'bring', label: 'Was bringe ich mit?', value: d.bring, error: e.bring, hint: 'Schreiben Sie „Nichts“, wenn nichts nötig ist.' })}</div>
        <fieldset class="mt-6" style="border:0;padding:0;margin:24px 0 0"><legend class="field__label">Vorkenntnisse</legend><div class="choice-grid choice-grid--3">${[['keine', 'Keine'], ['Grundkenntnisse', 'Grundkenntnisse'], ['erfahren', 'Erfahren']].map(([v, l]) => choice({ name: 'skills', value: v, label: l, radio: true, checked: (d.skills || 'keine') === v })).join('')}</div></fieldset></section>
      <section class="card form-section"><h2>Zugänglichkeit</h2>
        <fieldset style="border:0;padding:0;margin:0"><legend class="field__label">Stufenlos erreichbar?</legend><div class="choice-grid choice-grid--3">${['ja', 'teilweise', 'nein'].map((v) => choice({ name: 'stepfree', value: v, label: v[0].toUpperCase() + v.slice(1), radio: true, checked: d.access.stepfree === v })).join('')}</div>${e.stepfree ? `<p class="field__error">${icon('circle-alert')}<span>${e.stepfree}</span></p>` : ''}</fieldset>
        <div class="choice-grid choice-grid--2 mt-4">${choice({ name: 'seating', value: 'yes', label: 'Sitzmöglichkeiten vorhanden', checked: d.access.seating === 'yes' })}${choice({ name: 'wc', value: 'yes', label: 'Toilette vorhanden', checked: d.access.wc === 'yes' })}</div>
        <div class="mt-4">${field({ id: 'transit', label: 'Nächste Haltestelle und Entfernung', value: d.access.transit, error: e.transit, attrs: 'placeholder="z. B. Bus 7, Haltestelle „Waldparkplatz“, 150 m"' })}</div></section>
      <section class="card form-section"><h2>Draußen und Anmeldung</h2>
        ${choice({ name: 'outdoor', value: 'yes', label: 'Die Aktivität findet draußen statt', checked: d.outdoor === 'yes' })}
        <div class="mt-4">${field({ id: 'weather', label: 'Was passiert bei schlechtem Wetter?', value: d.weather, error: e.weather, attrs: 'placeholder="z. B. Findet bei Regen statt, fällt bei Glatteis aus"' })}</div>
        <div class="mt-6">${choice({ name: 'limited', value: 'yes', label: 'Die Plätze sind begrenzt', checked: d.limited === 'yes' })}</div>
        <div class="mt-4">${field({ id: 'seats', label: 'Anzahl Plätze', type: 'number', value: d.seats, attrs: 'min="1" max="200"' })}</div></section>`;

    if (step === 3) body = `
      <section class="card form-section"><h2>Wann findet es statt?</h2>
        <fieldset style="border:0;padding:0;margin:0"><legend class="field__label">Wie oft?</legend><div class="choice-grid choice-grid--2">${[['once', 'Einmalig'], ['weekly', 'Jede Woche'], ['biweekly', 'Alle 2 Wochen'], ['monthly', 'Einmal im Monat']].map(([v, l]) => choice({ name: 'freq', value: v, label: l, radio: true, checked: d.rule.freq === v })).join('')}</div></fieldset>
        <div class="inline-fields mt-6">
          <div class="field"><label class="field__label" for="weekday">Wochentag</label><select class="select" id="weekday" name="weekday">${WEEKDAYS.map(([v, l]) => `<option value="${v}" ${d.rule.weekday === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          ${field({ id: 'time', label: 'Uhrzeit (Beginn)', type: 'time', value: d.rule.time, error: e.time })}</div>
        <div class="mt-4">${field({ id: 'firstDate', label: 'Erster Termin', type: 'date', value: d.rule.firstDate || '2026-12-17', attrs: 'min="2026-12-08"' })}</div>
        <div class="mt-4">${field({ id: 'exceptions', label: 'Ausnahmen', optional: true, value: d.rule.exceptions, hint: 'Termine, die ausfallen, z. B. 24.12. und 31.12.' })}</div></section>`;

    if (step === 4) {
      const people = S().providerContacts[PROVIDER_ID].map((k) => [k, contact(k)]);
      const sel = (name, cur, err) => `<div class="choice-grid choice-grid--2">${people.map(([k, c]) => `<label class="choice choice--radio"><input type="radio" name="${name}" value="${k}" ${cur === k ? 'checked' : ''}><span class="choice__box"></span><span class="choice__body row" style="flex-wrap:nowrap">${avatar(c, 'sm')}<span><span class="choice__title">${esc(c.fullName)}</span><span class="choice__desc">${esc(c.role)}</span></span></span></label>`).join('')}</div>${err ? `<p class="field__error">${icon('circle-alert')}<span>${err}</span></p>` : ''}`;
      body = `
      <section class="card form-section"><h2>Wer begrüßt die Neuen?</h2>
        <fieldset style="border:0;padding:0;margin:0"><legend class="field__label">Ansprechperson</legend>${sel('contact', d.contact)}</fieldset>
        <fieldset class="mt-6" style="border:0;padding:0;margin:24px 0 0"><legend class="field__label">Vertretung (springt ein, wenn die Ansprechperson verhindert ist)</legend>${sel('deputy', d.deputy, e.deputy)}</fieldset>
        <p class="mt-4"><a href="#/anbieter/personen">Weitere Ansprechperson hinzufügen</a></p></section>
      <section class="card form-section"><h2>Wo werden Neue abgeholt?</h2>
        ${field({ id: 'meetLabel', label: 'Treffpunkt (kurz)', value: d.meetLabel, error: e.meetLabel, attrs: 'placeholder="z. B. Kiosk am Waldparkplatz"' })}
        ${field({ id: 'meetText', label: 'So findet man ihn', textarea: true, rows: 2, value: d.meetText, error: e.meetText, attrs: 'placeholder="z. B. Vor dem Kiosk, neben dem großen Holzschild"' })}
        <p class="small muted mt-2">Neue werden 10 Minuten vor Beginn am Treffpunkt abgeholt. Ein Foto vom Treffpunkt hilft sehr (im Prototyp nicht nötig).</p>
        <fieldset class="mt-6" style="border:0;padding:0;margin:24px 0 0"><legend class="field__label">Treffpunkt-Telefon für „Niemand da?“</legend>
          ${choice({ name: 'meetPhone', value: 'person', label: 'Handy der Ansprechperson', desc: 'Nur, wenn die Person zugestimmt hat. Gerd und Helga haben zugestimmt.', radio: true, checked: (d.meetPhone || 'person') === 'person' })}
          ${choice({ name: 'meetPhone', value: 'service', label: 'Diensttelefon oder Vereinshandy', radio: true, checked: d.meetPhone === 'service' })}</fieldset>
        <fieldset class="mt-6" style="border:0;padding:0;margin:24px 0 0"><legend class="field__label">Wer übernimmt gewünschte Vorab-Anrufe?</legend>
          ${choice({ name: 'calls', value: 'self', label: 'Wir rufen selbst an', desc: 'Sie sehen die Nummer bis zum Termin.', radio: true, checked: d.calls === 'self' })}
          ${choice({ name: 'calls', value: 'team', label: 'Das SENCON-Team ruft an', radio: true, checked: (d.calls || 'team') === 'team' })}</fieldset></section>
      <section class="card form-section" style="border:2px solid var(--c-accent-line)"><h2 class="row">${icon('hand-heart')}Zusage „Neue willkommen“</h2>
        <ul class="check-list" style="margin-bottom:16px"><li>${icon('check')}<span>Wir holen Neue 10 Minuten vor Beginn am Treffpunkt ab.</span></li><li>${icon('check')}<span>Wir bestätigen am Vortag mit einem Klick, wer abholt.</span></li><li>${icon('check')}<span>Wir beantworten Fragen innerhalb von 48 Stunden.</span></li><li>${icon('check')}<span>Wir sagen Termine, die ausfallen, über SENCON ab.</span></li></ul>
        <div class="${e.promise ? 'field--error' : ''}">${choice({ name: 'promise', value: 'yes', label: 'Das sagen wir zu.', checked: d.promise })}${e.promise ? `<p class="field__error">${icon('circle-alert')}<span>${e.promise}</span></p>` : ''}</div></section>`;
    }

    if (step === 5) {
      const c = contact(d.contact), dp = contact(d.deputy);
      body = `<section class="card form-section"><h2>Alles prüfen</h2>
        <dl class="facts">
          ${[['Titel', esc(d.title)], ['Kategorie', d.categories.map((id) => esc(CATEGORIES.find((x) => x.id === id).label)).join(', ')], ['Ort', `${esc(d.placeName)}, ${esc(d.address)}`], ['Termine', `${{ once: 'Einmalig', weekly: 'Jede Woche', biweekly: 'Alle 2 Wochen', monthly: 'Einmal im Monat' }[d.rule.freq]}, ${WEEKDAYS.find(([v]) => v === d.rule.weekday)[1]}, ${esc(d.rule.time)} Uhr`], ['Ansprechperson', `${esc(c.fullName)} · Vertretung: ${esc(dp.fullName)}`], ['Treffpunkt', esc(d.meetLabel)]].map(([l, v]) => `<div><dt class="fact__label">${l}</dt><dd class="fact__value" style="margin:0">${v}</dd></div>`).join('')}
        </dl>
        <div class="btn-row mt-4">${[1, 2, 3, 4].map((n) => `<a class="link-btn" href="#/anbieter/neu?schritt=${n}">${STEPS[n - 1]} ändern</a>`).join('')}</div></section>
        <div class="mt-4">${alertBox('So geht es weiter', 'In den ersten 8 Wochen prüft das SENCON-Team jede neue Aktivität, bevor sie erscheint. Das dauert meist 2 Werktage. Sie bekommen eine E-Mail, sobald sie online ist.', 'info', 'shield-check')}</div>`;
    }

    return `<a class="backlink" href="#/anbieter/aktivitaeten">${icon('chevron-left')}Abbrechen</a>
      <div class="workspace__head"><div><h1>Neue Aktivität</h1><p class="muted mt-2">Etwa 10 Minuten. Ihre Eingaben werden automatisch gespeichert.</p></div></div>
      ${stepper(step)}
      <div class="wizard mt-6"><form data-submit="step" novalidate>${body}
        <div class="btn-row mt-6" style="justify-content:space-between">${step > 1 ? btn('Zurück', { href: `#/anbieter/neu?schritt=${step - 1}`, variant: 'secondary', icon: 'arrow-left' }) : '<span></span>'}${btn(step === 5 ? 'Zur Prüfung einreichen' : 'Weiter', { type: 'submit', iconRight: step === 5 ? 'check' : 'arrow-right', size: 'lg' })}</div>
      </form>${step === 2 || step === 4 || step === 5 ? preview(d) : ''}</div>`;
  },
  mount(root) { root.querySelector('[aria-invalid="true"]')?.focus(); },
  actions: {
    cat: (el, e, ctx) => {
      saveForm(ctx);
      set((d) => { const id = el.dataset.id; d.categories = d.categories.includes(id) ? d.categories.filter((x) => x !== id) : d.categories.length < 2 ? [...d.categories, id] : [d.categories[1], id]; });
      ctx.rerender({ focus: false });
    },
    'add-row': (el, e, ctx) => { saveForm(ctx); set((d) => { d.schedule.push(['', '']); }); ctx.rerender({ focus: false }); },
  },
  submit: {
    step(form, data, ctx) {
      const step = Number(ctx.query.schritt || 1);
      saveForm(ctx);
      const d = S().drafts.new;
      const err = validate(step, d);
      set((x) => { x.errors = err; });
      if (Object.keys(err).length) { ctx.rerender({ focus: false }); const f = document.querySelector('[aria-invalid="true"]') || document.querySelector('.field__error'); f?.scrollIntoView({ block: 'center' }); f?.focus?.(); return; }
      if (step < 5) { ctx.go(`#/anbieter/neu?schritt=${step + 1}`); return; }
      submitDraft(ctx);
    },
  },
};

function saveForm(ctx) {
  const form = document.querySelector('form[data-submit="step"]');
  if (!form) return;
  const fd = new FormData(form);
  const g = (k) => fd.get(k);
  const step = Number(ctx.query.schritt || 1);
  set((d) => {
    if (step === 1) { d.title = g('title') ?? d.title; d.placeName = g('placeName') ?? d.placeName; d.address = g('address') ?? d.address; d.photo = g('photo') || d.photo; }
    if (step === 2) {
      d.what = g('what'); d.schedule = d.schedule.map((_, i) => [g(`st${i}`) || '', g(`sx${i}`) || '']);
      d.effort = g('effort') || d.effort; d.effortNote = g('effortNote'); d.duration = g('duration'); d.groupMin = g('groupMin'); d.groupMax = g('groupMax'); d.ageMix = g('ageMix');
      d.cost = { kind: g('costKind') || 'free', amount: g('costAmount'), note: g('costNote') }; d.bring = g('bring'); d.skills = g('skills');
      d.access = { stepfree: g('stepfree'), seating: g('seating'), wc: g('wc'), transit: g('transit') }; d.outdoor = g('outdoor'); d.weather = g('weather'); d.limited = g('limited'); d.seats = g('seats');
    }
    if (step === 3) d.rule = { freq: g('freq'), weekday: g('weekday'), time: g('time'), firstDate: g('firstDate'), exceptions: g('exceptions') };
    if (step === 4) { d.contact = g('contact'); d.deputy = g('deputy'); d.meetLabel = g('meetLabel'); d.meetText = g('meetText'); d.meetPhone = g('meetPhone'); d.calls = g('calls'); d.promise = g('promise') === 'yes'; }
  });
}

function validate(step, d) {
  const e = {};
  const linkCheck = (k, v) => { const f = contentFlags(v || ''); if (f.length) e[k] = `Bitte entfernen Sie ${f.join(' und ')}. Das ist auf SENCON nicht erlaubt.`; };
  if (step === 1) {
    if (!d.title || d.title.trim().length < 5) e.title = 'Bitte geben Sie einen Titel mit mindestens 5 Zeichen ein.';
    if (!d.categories.length) e.categories = 'Bitte wählen Sie mindestens eine Kategorie.';
    if (!d.placeName) e.placeName = 'Bitte nennen Sie den Ort.';
    if (!d.address || !/\d{5}/.test(d.address)) e.address = 'Bitte geben Sie die Adresse mit Postleitzahl an.';
    linkCheck('title', d.title);
  }
  if (step === 2) {
    if (!d.what || d.what.trim().length < 20) e.what = 'Bitte beschreiben Sie in 1 bis 3 Sätzen, was passiert.';
    linkCheck('what', d.what);
    if (!d.schedule.some(([t, x]) => t && x)) e.schedule = 'Bitte geben Sie mindestens eine Zeile mit Uhrzeit und Beschreibung an.';
    if (!d.effort) e.effort = 'Bitte wählen Sie, wie anstrengend es ist.';
    if (!d.duration) e.duration = 'Bitte geben Sie die Dauer an.';
    if (!d.groupMin || !d.groupMax || Number(d.groupMin) > Number(d.groupMax)) e.group = 'Bitte geben Sie eine Spanne an, z. B. 8 bis 15.';
    if (d.cost.kind === 'paid' && !d.cost.amount) e.costAmount = 'Bitte geben Sie den Betrag an.';
    if (!d.bring) e.bring = 'Bitte ausfüllen, notfalls mit „Nichts“.';
    if (!d.access.stepfree) e.stepfree = 'Bitte wählen Sie eine Antwort.';
    if (!d.access.transit) e.transit = 'Bitte nennen Sie die nächste Haltestelle.';
    if (d.outdoor === 'yes' && !d.weather) e.weather = 'Bitte sagen Sie, was bei schlechtem Wetter passiert.';
  }
  if (step === 3 && !d.rule.time) e.time = 'Bitte geben Sie die Uhrzeit an.';
  if (step === 4) {
    if (d.contact === d.deputy) e.deputy = 'Die Vertretung muss eine andere Person sein als die Ansprechperson.';
    if (!d.meetLabel) e.meetLabel = 'Bitte nennen Sie den Treffpunkt.';
    if (!d.meetText) e.meetText = 'Bitte beschreiben Sie kurz, wie man den Treffpunkt findet.';
    if (!d.promise) e.promise = 'Ohne diese Zusage kann die Aktivität nicht auf SENCON erscheinen.';
  }
  return e;
}

function submitDraft(ctx) {
  const d = S().drafts.new;
  const id = store.nextId('n');
  store.update((s) => {
    s.pending.unshift({
      id, providerId: PROVIDER_ID, title: d.title, categories: d.categories, photo: d.photo || 'wald', submittedAt: '2026-12-07', reviewReason: 'Anbieter in den ersten 8 Wochen',
      district: 'Am Stadtwald', placeName: `${d.placeName}, ${d.address}`, contact: contact(d.contact).name, deputy: contact(d.deputy).name,
      checks: { fields: true, links: true, prepayment: true, place: null }, draft: JSON.parse(JSON.stringify(d)),
    });
    delete s.drafts.new;
  });
  toast('Eingereicht. Das SENCON-Team prüft die Aktivität meist innerhalb von 2 Werktagen.');
  ctx.go('#/anbieter/aktivitaeten');
}
