// Informationsseiten, Fehlerseite und Komponentenübersicht
import { icon, btn, badge, alertBox, field, choice, segmented, empty, loading, skeletonCards, avatar, steps } from '../../components/ui.js';
import { activityCard, expectationCard } from '../../components/activity.js';
import { activity, occList } from '../../data/store.js';
import { TEAM_PHONE, TEAM_PHONE_HOURS } from '../../data/seed.js';
import { LEGAL_PAGES, LEGAL_ROUTES, LEGAL_STATUS_LABEL } from '../../data/legal.js';
import { esc } from '../../components/ui.js';
import { reportDialog } from './detail.js';
import { openDialog, toast, confirmDialog } from '../../components/overlay.js';

const page = (title, inner) => `<div class="page page--narrow"><div class="page-head"><h1>${title}</h1></div><div class="stack">${inner}</div></div>`;

export const how = {
  area: 'person', title: 'So funktioniert CIRUNO',
  render: () => page('So funktioniert CIRUNO', `
    <p class="lead">CIRUNO bringt Sie zu Gruppen in Ihrer Nähe, die sich auf Neue freuen. In fünf Schritten:</p>
    <ol class="how" style="grid-template-columns:1fr">
      <li><h3>Aktivität finden</h3><p class="muted">Wählen Sie, wann Sie Zeit haben, wie weit es sein darf und was Sie interessiert. Ohne Anmeldung.</p></li>
      <li><h3>Genau lesen, was Sie erwartet</h3><p class="muted">Ablauf, Anstrengung, Kosten, Mitbringen, Zugänglichkeit, Wetter: Jede Aktivität beantwortet dieselben Fragen.</p></li>
      <li><h3>Anmelden</h3><p class="muted">Vorname, E-Mail oder Handynummer, Postleitzahl. Sie bekommen einen Code, kein Passwort.</p></li>
      <li><h3>Abgeholt werden</h3><p class="muted">Beim ersten Besuch wartet eine Ansprechperson 10 Minuten vor Beginn am Treffpunkt. Am Vortag bestätigt die Gruppe, wer Sie abholt. Ist doch niemand da, hilft Ihnen der Ablauf „Niemand da?“.</p></li>
      <li><h3>Wiederkommen</h3><p class="muted">Am Tag danach fragen wir kurz, wie es war. Mit einem Klick sind Sie beim nächsten Mal wieder dabei.</p></li>
    </ol>
    <div class="card card--pad"><h2 style="font-size:1.25rem">Was CIRUNO nicht ist</h2><p class="mt-2 muted">Kein soziales Netzwerk: keine Profile anderer Menschen, keine Nachrichten von Fremden, keine Werbung. Kennenlernen passiert vor Ort.</p></div>
    <div class="card card--pad"><h2 style="font-size:1.25rem">Lieber am Telefon?</h2><p class="mt-2">Unser Team meldet Sie gern an: <strong>${TEAM_PHONE}</strong>, ${TEAM_PHONE_HOURS}.</p></div>
    ${btn('Aktivitäten entdecken', { href: '#/entdecken', iconRight: 'arrow-right' })}`),
};

export const rules = {
  area: 'person', title: 'Gemeinschaftsregeln',
  render: () => page('Gemeinschaftsregeln', `<ol style="padding-left:24px;display:grid;gap:16px;font-size:1.25rem">
    <li>Wir begegnen uns freundlich und respektvoll.</li><li>Wir treffen uns an öffentlichen Orten, nie privat über CIRUNO.</li>
    <li>Niemand verlangt Geld im Voraus oder fragt nach Bankdaten.</li><li>Wir respektieren ein Nein, auch bei Kontaktwünschen.</li>
    <li>Probleme melden wir dem CIRUNO-Team. Das geht auch anonym gegenüber der Gruppe.</li></ol>`),
};

export const report = {
  area: 'person', title: 'Problem melden',
  render: () => page('Problem melden', `<p class="lead">Wenn bei einem Treffen etwas vorgefallen ist oder eine Aktivität nicht stimmt, sagen Sie es uns.</p>
    <div class="grid-2">
      <div class="card card--pad"><h2 style="font-size:1.25rem">Bei einem Treffen ist etwas vorgefallen</h2><p class="muted mt-2">Wir melden uns innerhalb von 24 Stunden, auch am Wochenende.</p><div class="mt-4">${btn('Vorfall melden', { action: 'incident', variant: 'secondary' })}</div></div>
      <div class="card card--pad"><h2 style="font-size:1.25rem">Eine Angabe stimmt nicht</h2><p class="muted mt-2">Am einfachsten über „Problem melden“ auf der Seite der Aktivität.</p><div class="mt-4">${btn('Aktivitäten ansehen', { href: '#/entdecken', variant: 'secondary' })}</div></div>
    </div>
    ${alertBox('Bei akuter Gefahr', 'Wählen Sie bitte 110 (Polizei) oder 112 (Notruf).', 'warning')}`),
  actions: { incident: () => reportDialog(null, { incident: true }) },
};

// Phase 16: Rechts- und Informationstexte aus src/data/legal.js. Platzhalter sind unübersehbar gekennzeichnet.
export const legal = (key) => {
  const p = LEGAL_PAGES[key];
  return {
    area: 'person', title: p.title,
    render: () => {
      const items = (list) => `<ul class="legal-list">${list.map((i) => (typeof i === 'object'
        ? `<li class="legal-ph" data-testid="legal-placeholder"><span class="legal-ph__tag">Platzhalter</span> ${esc(i.ph)}</li>`
        : `<li>${esc(i)}</li>`)).join('')}</ul>`;
      return page(esc(p.title), `
        ${p.status === 'geprueft' ? '' : alertBox(LEGAL_STATUS_LABEL[p.status], 'Dieser Text ist noch nicht fertig. Markierte Stellen werden vor dem Pilot durch geprüfte Angaben ersetzt. Bis dahin ist nichts davon verbindlich.', 'warning')}
        <p class="lead">${esc(p.intro)}</p>
        ${p.sections.map((sec) => `<section class="card card--pad"><h2 style="font-size:1.25rem">${esc(sec.h)}</h2>${items(sec.items)}</section>`).join('')}
        <p class="small muted">Weitere Informationen: ${LEGAL_ROUTES.filter(([, k]) => k !== key).map(([href, k]) => `<a href="#${href}">${esc(LEGAL_PAGES[k].title)}</a>`).join(' · ')}</p>`);
    },
  };
};

export const notFound = {
  area: 'person', title: 'Seite nicht gefunden',
  render: () => `<div class="page page--narrow section">${empty({ h1: true, ic: 'map', title: 'Diese Seite gibt es nicht', text: 'Vielleicht ist der Link veraltet. Auf der Startseite finden Sie alle Aktivitäten.', action: btn('Zur Startseite', { href: '#/' }) })}</div>`,
};

/** Komponentenübersicht: alle Bausteine und Zustände an einem Ort */
export const components = {
  area: 'person', title: 'Komponenten',
  render() {
    const a = activity('a1');
    const sw = (name, hex, note) => `<div class="card" style="overflow:hidden"><div style="height:64px;background:${hex}"></div><div style="padding:10px 12px"><strong class="small">${name}</strong><br><span class="small muted">${hex} · ${note}</span></div></div>`;
    return `<div class="page"><div class="page-head"><p class="eyebrow">Designsystem</p><h1>Komponenten und Zustände</h1><p class="lead mt-2">Referenz für Gestaltung und Umsetzung. Beschreibung in docs/design/DESIGN_SYSTEM.md.</p></div>
    <div class="stack-lg">
      <section><h2>Farben</h2><div class="kpi-grid mt-4">${sw('Papier', '#F6F3EC', 'Hintergrund')}${sw('Fläche', '#FFFFFF', 'Karten')}${sw('Tinte', '#1B2420', 'Text')}${sw('Tannengrün', '#1F5248', 'Primär')}${sw('Ziegel', '#B4472A', 'nur „Neue willkommen“')}${sw('Sonne', '#F3CF7A', 'nur Fläche')}${sw('Erfolg', '#2D6A43', 'Status')}${sw('Warnung', '#7F5300', 'Status')}${sw('Fehler', '#A3261C', 'Status')}</div></section>
      <section><h2>Schrift</h2><div class="card card--pad mt-4 stack"><p class="h-display" style="font-size:3rem;line-height:1.1">Fraunces 48 – Überschrift</p><p class="h-display" style="font-size:2.375rem">Fraunces 38 – Seitentitel</p><p style="font-size:1.5rem;font-weight:700">Atkinson Hyperlegible Next 24 fett</p><p style="font-size:1.25rem">Atkinson 20 – Einleitung</p><p>Atkinson 18 – Fließtext. Gut lesbar, klare Buchstabenformen, Il1 und 0O sind unterscheidbar.</p><p class="small muted">Atkinson 16 – Nebentext</p></div></section>
      <section><h2>Schaltflächen</h2><div class="btn-row mt-4">${btn('Primär')}${btn('Sekundär', { variant: 'secondary' })}${btn('Ruhig', { variant: 'ghost' })}${btn('Neue willkommen', { variant: 'welcome', icon: 'hand-heart' })}${btn('Abmelden', { variant: 'danger' })}${btn('Deaktiviert', { disabled: true })}${btn('Klein', { size: 'sm' })}<button class="btn" type="button" disabled><span class="spinner" aria-hidden="true"></span><span>Wird gesendet …</span></button></div></section>
      <section><h2>Eingaben</h2><div class="grid-2 mt-4"><div class="card card--pad">${field({ id: 'demo1', label: 'Ihr Vorname', hint: 'So begrüßt man Sie am Treffpunkt.', value: 'Monika' })}${field({ id: 'demo2', label: 'Postleitzahl', value: '5432', error: 'Bitte geben Sie eine fünfstellige Postleitzahl ein.' })}${field({ id: 'demo3', label: 'Frage', optional: true, textarea: true, rows: 2 })}</div>
        <div class="card card--pad">${choice({ name: 'd1', value: '1', label: 'Ankreuzfeld', desc: 'mit Beschreibung', checked: true })}${choice({ name: 'd2', value: '1', label: 'Auswahl A', radio: true, checked: true })}${choice({ name: 'd2', value: '2', label: 'Auswahl B', radio: true })}<div class="mt-4">${segmented('d3', [[0, 'Nein'], [1, '1 Person'], [2, '2 Personen']], 0)}</div><div class="mt-6">${steps(2, 3)}</div></div></div></section>
      <section><h2>Filter und Kennzeichen</h2><div class="chip-row mt-4"><button class="chip" type="button">Heute</button><button class="chip is-active" type="button" aria-pressed="true">Am Wochenende</button>${badge('Ansprechperson', 'welcome')}${badge('geprüft', 'verified', 'badge-check')}${badge('erledigt', 'success')}${badge('offen', 'info')}${badge('ausgebucht', 'warning')}${badge('gesperrt', 'danger')}${avatar({ initials: 'G' })}${avatar({ initials: 'H', color: 'avatar--warm' })}</div></section>
      <section><h2>Meldungen</h2><div class="stack mt-4">${alertBox('Information', 'Am Vortag bestätigt die Gruppe, wer Sie abholt.', 'info')}${alertBox('Erfolg', 'Sie sind dabei.', 'success')}${alertBox('Warnung', 'Die Abholung ist noch nicht bestätigt.', 'warning')}${alertBox('Fehler', 'Das hat nicht geklappt. Bitte versuchen Sie es noch einmal.', 'danger')}</div></section>
      <section><h2>Karten</h2><div class="grid-3 mt-4">${activityCard(a, occList(a, 1)[0])}${activityCard(activity('a7'), occList(activity('a7'), 1)[0])}<div class="card card--pad"><h3>Einfache Karte</h3><p class="muted mt-2">Für Inhalte ohne Bild.</p></div></div></section>
      <section><h2>Erwartungskarte</h2>${expectationCard(a)}</section>
      <section><h2>Ladezustände</h2>${loading('Aktivitäten werden geladen …')}${skeletonCards(3)}</section>
      <section><h2>Leerer Zustand</h2>${empty({ title: 'Dafür haben wir gerade nichts gefunden', text: 'Versuchen Sie einen größeren Umkreis oder einen anderen Zeitraum.', action: btn('Auf 25 km erweitern') })}</section>
      <section><h2>Dialoge und Bestätigungen</h2><div class="btn-row mt-4">${btn('Dialog öffnen', { action: 'demo-dialog', variant: 'secondary' })}${btn('Bestätigung öffnen', { action: 'demo-confirm', variant: 'secondary' })}${btn('Kurzmeldung zeigen', { action: 'demo-toast', variant: 'secondary' })}</div></section>
    </div></div>`;
  },
  actions: {
    'demo-dialog': () => openDialog({ title: 'Beispiel-Dialog', body: '<p>Dialoge öffnen sich auf dem Handy von unten, am Computer in der Mitte. Escape oder das X schließen sie.</p>' }),
    'demo-confirm': () => confirmDialog({ title: 'Vom Termin abmelden?', text: 'Die Gruppe wird informiert.', confirm: 'Abmelden', danger: true }),
    'demo-toast': () => toast('Gespeichert.'),
  },
};
