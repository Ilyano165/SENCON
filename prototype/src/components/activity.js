// Fachliche Bausteine rund um Aktivitäten: Karte, Erwartungskarte, „Für Neue“, Treffpunkt
import { icon, esc, badge, avatar, photo, mapSketch } from './ui.js';
import { category, provider, contact, counts, isFull, seatsLeft, pickupTime } from '../data/store.js';
import { shortDate, relativeDay, durationLabel, longDate } from '../data/dates.js';
import { PHOTOS } from '../data/seed.js';

export const EFFORT = { 1: 'leicht', 2: 'mittel', 3: 'anspruchsvoll' };
export function effortLevel(n) { return `<span class="level" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`; }

export function costLabel(cost) {
  if (cost.kind === 'free') return 'kostenlos';
  if (cost.kind === 'donation') return 'Spende erwünscht';
  return `${cost.amount} €`;
}
export function groupLabel(g) { return `${g[0]}–${g[1]} Personen`; }

/** Aktivitätskarte in Listen (DIS-04) */
export function activityCard(act, occ) {
  const cat = category(act.categories[0]);
  const c = counts(act, occ.date);
  const full = isFull(act, occ.date);
  const rel = relativeDay(occ.date);
  const dateLabel = rel === 'Heute' || rel === 'Morgen' ? `${rel}, ${shortDate(occ.date).split(', ')[1]}` : shortDate(occ.date);
  return `<a class="card activity-card" href="#/aktivitaet/${act.id}?termin=${occ.date}">
    <div class="activity-card__media">${photo(act.photo, PHOTOS[act.photo], act.photoPos)}
      <span class="activity-card__cat">${badge(esc(cat.label), '', cat.icon)}</span></div>
    <div class="activity-card__body">
      <span class="activity-card__date">${icon('calendar', 'icon--sm')}<span>${dateLabel} · ${occ.time} Uhr${act.rule.freq !== 'once' ? `<span class="activity-card__rule">${esc(act.recurringLabel)}</span>` : ''}</span></span>
      <h3 class="activity-card__title">${esc(act.title)}</h3>
      <div class="activity-card__meta">
        <span>${icon('map-pin')}${esc(act.district)} · ${String(act.distanceKm).replace('.', ',')} km</span>
        <span>${icon('euro')}${costLabel(act.cost)}</span>
        <span>${icon('activity')}${EFFORT[act.effort]}</span>
      </div>
      ${full ? `<span class="badge badge--warning">${icon('hourglass')}Dieser Termin ist ausgebucht</span>` : ''}
      <div class="activity-card__welcome">${icon('hand-heart')}<span>Neue werden um ${pickupTime(act)} Uhr abgeholt${c.fresh ? ` · ${c.fresh} ${c.fresh === 1 ? 'neue Person' : 'Neue'} angemeldet` : ''}</span></div>
    </div></a>`;
}

/** Vier Kernangaben auf einen Blick */
export function glance(act) {
  return `<div class="glance" aria-label="Auf einen Blick">
    <div class="glance__item"><span class="glance__label">${icon('timer')}Dauer</span><span class="glance__value">${durationLabel(act.durationMin)}</span></div>
    <div class="glance__item"><span class="glance__label">${icon('activity')}Anstrengung</span><span class="glance__value">${EFFORT[act.effort]}${effortLevel(act.effort)}</span></div>
    <div class="glance__item"><span class="glance__label">${icon('users')}Gruppe</span><span class="glance__value">${groupLabel(act.group)}</span></div>
    <div class="glance__item"><span class="glance__label">${icon('euro')}Kosten</span><span class="glance__value">${costLabel(act.cost)}</span></div>
  </div>`;
}

function accessItem(ok, text) {
  const map = { ja: ['access-yes', 'check-circle-2'], true: ['access-yes', 'check-circle-2'], nein: ['access-no', 'x'], false: ['access-no', 'x'], teilweise: ['access-part', 'triangle-alert'] };
  const [cls, ic] = map[String(ok)] || map.teilweise;
  return `<li class="${cls}">${icon(ic)}<span>${text}</span></li>`;
}

/** Erwartungskarte (PRD §5.3): feste Reihenfolge, feste Symbole */
export function expectationCard(act, { compact = false } = {}) {
  const a = act.access || {};
  const rows = [
    ['footprints', 'Was machen wir?', esc(act.what)],
    ['clock', 'Wie läuft es ab?', `<ol class="timeline">${(act.schedule || []).map(([t, s]) => `<li><time>${esc(t)}</time><span>${esc(s)}</span></li>`).join('')}</ol>`],
    ['activity', 'Wie anstrengend ist es?', `<strong>${EFFORT[act.effort] || '–'}</strong>${effortLevel(act.effort)}${act.effortNote ? `<br>${esc(act.effortNote)}` : ''}`],
    ['users', 'Wie groß ist die Gruppe?', `<strong>${act.group ? groupLabel(act.group) : '–'}</strong>${act.ageMix ? `<br>Alter: ${esc(act.ageMix)}` : ''}`],
    ['euro', 'Was kostet es?', `<strong>${act.cost ? costLabel(act.cost) : '–'}</strong>${act.cost?.note ? `<br>${esc(act.cost.note)}` : ''}<br><span class="muted">Bezahlt wird nur vor Ort, nie im Voraus.</span>`],
    ['backpack', 'Was bringe ich mit?', esc(act.bring || '–')],
    ['book-open', 'Brauche ich Vorkenntnisse?', esc(act.skills || 'keine')],
    ['accessibility', 'Wie zugänglich ist es?', `<ul class="access-list">
        ${accessItem(a.stepfree, `Stufenlos: ${esc(a.stepfree || '–')}${a.stepfreeNote ? ` – ${esc(a.stepfreeNote)}` : ''}`)}
        ${accessItem(!!a.seating, a.seating ? 'Sitzmöglichkeiten vorhanden' : 'Keine Sitzmöglichkeiten')}
        ${accessItem(!!a.wc, a.wc ? `Toilette vorhanden${a.wcNote ? ` (${esc(a.wcNote)})` : ''}` : 'Keine Toilette')}
        <li class="access-yes">${icon('bus')}<span>${esc(a.transit || '–')}</span></li></ul>`],
  ];
  if (act.outdoor || act.weather) rows.push(['cloud-rain', 'Was passiert bei schlechtem Wetter?', esc(act.weather || '–')]);
  rows.push(['clipboard-check', 'Muss ich mich anmelden?', act.signup?.limited ? `<strong>Ja, die Plätze sind begrenzt (${act.signup.seats}).</strong>` : 'Sie können einfach kommen. Eine Anmeldung hilft bei der Planung, und nur dann werden Sie am Treffpunkt erwartet.']);
  return `<section class="xcard" aria-labelledby="xcard-${act.id}">
    <div class="xcard__head">${icon('clipboard-check', 'icon--lg')}<div><h2 id="xcard-${act.id}">Was Sie erwartet</h2>${compact ? '' : '<p>Jede Aktivität auf CIRUNO beantwortet diese Fragen.</p>'}</div></div>
    ${rows.map(([ic, q, aText]) => `<div class="xrow"><span class="xrow__icon">${icon(ic)}</span><div><p class="xrow__q">${q}</p><div class="xrow__a">${aText}</div></div></div>`).join('')}
  </section>`;
}

export function meetingPoint(act, { time } = {}) {
  const m = act.meeting;
  const media = m.photo ? photo(m.photo, `Foto vom Treffpunkt: ${m.label}`) : mapSketch(m.sketch, m.label);
  return `<div class="meeting">
    <div class="meeting__media">${media}</div>
    <div class="meeting__body">
      <span class="eyebrow">Treffpunkt für Neue</span>
      <span class="meeting__time">${time || pickupTime(act)} Uhr</span>
      <strong>${esc(m.label)}</strong>
      <span>${esc(m.text)}</span>
      <span class="muted small">${esc(act.place.address)}</span>
    </div></div>`;
}

export function personCard(c, role, tag = '') {
  return `<div class="person-card">${avatar(c)}<div class="person-card__text">${tag ? `<span class="person-card__tag">${tag}</span>` : ''}<span class="person-card__name">${esc(c.name)}</span><span class="person-card__role">${role}</span><span class="muted small">${esc(c.role)}</span></div></div>`;
}

/** Block „Für Neue“ (ACT-03, NEW-01) */
// withQuestion: Fragen an die Gruppe nach der Anmeldung laufen noch nicht über den Server (Phase 15) – daher standardmäßig aus.
// Die Frage im Anmeldeformular ist echt (wird mit der Buchung gespeichert und der Gruppe angezeigt).
export function welcomeBlock(act, { withQuestion = false } = {}) {
  const c = contact(act.contact), d = contact(act.deputy);
  return `<section class="welcome-block" aria-labelledby="wb-${act.id}">
    <div class="welcome-block__head"><span class="promise__icon" aria-hidden="true">${icon('hand-heart')}</span>
      <div><h2 id="wb-${act.id}">Beim ersten Mal holt Sie jemand ab</h2>
      <p class="muted">${esc(c.name)} weiß, dass Sie neu sind, und wartet ${10} Minuten vor Beginn am Treffpunkt. Sie müssen niemanden ansprechen.</p></div></div>
    <div class="welcome-block__body">
      ${personCard(c, 'Begrüßt Sie', badge('Ansprechperson', 'welcome'))}
      ${personCard(d, `Springt ein, falls ${esc(c.name)} verhindert ist`, badge('Vertretung', 'outline'))}
      ${meetingPoint(act)}
      ${withQuestion ? `<div class="btn-row">${'<button class="btn btn--secondary" type="button" data-action="ask" data-act="' + act.id + '">' + icon('message-circle-question') + `<span>Frage an ${esc(c.name)} stellen</span></button>`}</div>` : ''}
    </div></section>`;
}

export function providerLine(act) {
  const p = provider(act.providerId);
  return `<div class="provider-line"><span>${esc(p.name)}</span>${p.verified ? badge('geprüft', 'verified', 'badge-check') : badge('Prüfung läuft', 'warning')}${p.reference ? `<span class="small">· bestätigt durch ${esc(p.reference)}</span>` : ''}</div>`;
}

export function seatsInfo(act, date) {
  const left = seatsLeft(act, date);
  if (left === null) return '';
  if (left === 0 || isFull(act, date)) return badge('ausgebucht', 'warning', 'hourglass');
  return badge(`noch ${left} ${left === 1 ? 'Platz' : 'Plätze'}`, 'info');
}

export function dateLong(date, time) { return `${longDate(date)}, ${time} Uhr`; }
