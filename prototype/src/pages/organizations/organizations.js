// Organisationen: öffentliches Profil, Antrag auf ein neues Profil, Übernahme-Anfrage, Verwaltung (Übersicht, Profil,
// Veranstaltungen, Gemeinden, Communities, Mitarbeitende, Verlauf), Einladung zur Mitarbeit, „Meine Organisationen“
// und die Prüfung durch das CIRUNO-Team. Alle Rechte prüft der Server (server/modules/organizations.js);
// die Oberfläche blendet nur aus, was die Person ohnehin nicht darf.
import { S } from '../../data/store.js';
import { icon, btn, esc, field, alertBox, empty, badge, photo } from '../../components/ui.js';
import { toast, openDialog, confirmDialog } from '../../components/overlay.js';
import { api, ApiError } from '../../data/api.js';
import { PHOTOS } from '../../data/seed.js';
import { numDate } from '../../data/dates.js';
import { DISTRICTS } from '../../data/districts.js';
import { statusBadge } from '../../components/status.js';
import { eventCard } from '../events/events.js';
import { CATEGORY as COMMUNITY_CATEGORY } from '../communities/communities.js';
import { ORG_ICON, ORG_KIND_LABEL } from '../municipalities/municipalities.js';
import { reportDialog } from '../events/events.js';
import { offerCard, offersTab, financeTab, offerActions, offerSubmits, offerForm } from './offers-ui.js';

const enc = encodeURIComponent;
const cache = { page: {}, dash: {}, tabData: {}, mine: null, invite: {}, team: null };
const fresh = new Set();
function refresh(key, fn, ctx) {
  if (fresh.has(key)) { fresh.delete(key); return; }
  fn().then(() => { fresh.add(key); ctx.rerender({ focus: false }); });
}
const loadingBox = (t) => `<p class="muted mt-4" role="status" data-loading>${t}</p>`;
const errorBox = (msg, action = 'o-reload') => `<div class="mt-4">${alertBox('Konnte nicht geladen werden', esc(msg), 'danger')}<div class="mt-4">${btn('Noch einmal versuchen', { action, variant: 'secondary' })}</div></div>`;
const loggedIn = () => !!S().user;
const loginHref = (ziel) => `#/login?ziel=${enc(ziel)}`;
const fmtTs = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
const dateOf = (iso) => (iso ? numDate(iso.slice(0, 10)) : '');
const nl2br = (t) => esc(t).replace(/\n/g, '<br>');
const COVERS = ['cafe-strasse', 'wald', 'waldbruecke', 'bibliothek', 'noten', 'farben', 'setzlinge', 'kaffee'];
const LINK_VARIANT = { requested: 'warning', invited: 'info', accepted: 'success', declined: 'danger', ended: '' };
const ROLE_HELP = [['owner', 'Inhaber/in', 'alles, auch Mitarbeitende, Rollen, Übertragen und Deaktivieren'],
  ['admin', 'Verwaltung', 'Profil, Veröffentlichung, Veranstaltungen, Angebote, Gemeinden, Communities und Einnahmen'],
  ['editor', 'Redaktion', 'Profiltexte vorschlagen, Veranstaltungen und Angebote als Entwurf vorbereiten'],
  ['member', 'Mitarbeit', 'nur die ausdrücklich freigegebenen Aufgaben']];
export const KINDS = Object.entries(ORG_KIND_LABEL);

function coverImg(o) {
  if (o.coverUrl) return `<img src="${esc(o.coverUrl)}" alt="" loading="lazy">`;
  return photo(o.cover || 'cafe-strasse', PHOTOS[o.cover] || '');
}
function logoImg(o, cls = 'muni-logo') {
  if (o.logo) return `<img class="${cls}" src="${esc(o.logo)}" alt="Logo von ${esc(o.name)}">`;
  return `<span class="${cls} muni-logo--blank" aria-hidden="true">${icon(ORG_ICON[o.kind] || 'building-2')}</span>`;
}
const verifiedBadge = (v) => (v?.verified ? badge('vom Team geprüft', 'verified', 'badge-check') : badge('nicht geprüft', 'warning', 'shield-check'));

/** Datei als Rohdaten hochladen (nur PNG/JPEG; der Server prüft Inhalt, Typ und Größe noch einmal) */
async function upload(path, file) {
  let res;
  try { res = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type }, body: file }); }
  catch { throw new ApiError(0, { message: 'Keine Verbindung. Bitte versuchen Sie es noch einmal.' }); }
  let data = null; try { data = await res.json(); } catch { /* keine JSON-Antwort */ }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
function communityMini(c) {
  const cat = COMMUNITY_CATEGORY[c.category];
  return `<a class="list-item" href="#/community/${enc(c.slug)}"><img class="list-item__thumb" src="assets/img/${esc(c.cover || 'kaffee')}.jpg" alt="">
    <span class="list-item__main"><span class="list-item__title">${esc(c.name)}</span><span class="list-item__sub">${cat ? `${esc(cat[0])} · ` : ''}${c.memberCount} ${c.memberCount === 1 ? 'Mitglied' : 'Mitglieder'}</span></span>${icon('chevron-right')}</a>`;
}
/** Dialog mit Begründungsfeld; ruft go(reason) auf, schließt bei Erfolg */
function reasonDialog({ title, text, label = 'Begründung', required = false, confirm, danger = false, go }) {
  openDialog({
    title, body: `<p>${text}</p><div class="mt-4">${field({ id: 'dreason', label, optional: !required, textarea: true, rows: 3, attrs: 'maxlength="500"' })}</div><p class="small" data-dlg-error role="alert" style="color:var(--danger)"></p>`,
    actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: confirm, value: 'go', variant: danger ? 'danger' : '' }],
    onAction: (v, dlg) => {
      if (v !== 'go') return true;
      const reason = dlg.querySelector('#dreason').value.trim();
      go(reason).then(() => dlg.close()).catch((err) => { const p = dlg.querySelector('[data-dlg-error]'); if (p) p.textContent = err.fields?.reason || err.message; });
      return false;
    },
  });
}

// ================================================================ Öffentliches Profil
export const profile = {
  area: 'person',
  title: (p) => cache.page[p.slug]?.organization?.name || 'Organisation',
  render(params) {
    const back = `<a class="backlink" href="#/vor-ort?typ=organisationen">${icon('chevron-left')}Organisationen vor Ort</a>`;
    const d = cache.page[params.slug];
    if (!d) return `<div class="page">${back}<h1>Organisation</h1>${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `<div class="page">${back}${d.status === 404 ? empty({ ic: 'building-2', h1: true, title: 'Diese Organisation gibt es nicht oder sie ist noch nicht sichtbar', text: 'Organisationen erscheinen hier, sobald das CIRUNO-Team sie geprüft und die Organisation ihr Profil veröffentlicht hat.', action: btn('Organisationen entdecken', { href: '#/vor-ort?typ=organisationen' }) }) : `<h1>Organisation</h1>${errorBox(d.error)}`}</div>`;
    const o = d.organization; const me = d.me;
    const staffBar = me.role ? `<div class="mb-4">${alertBox(`Sie arbeiten hier mit: ${esc(me.roleLabel)}`, `${me.preview ? 'Dieses Profil ist noch nicht öffentlich. Nur Mitarbeitende sehen es.' : 'So sieht die Öffentlichkeit Ihr Profil.'} <a href="#/organisation/${enc(o.slug)}/verwaltung">Zur Verwaltung</a>`, me.preview ? 'warning' : 'info', 'building-2')}</div>` : '';
    const contacts = [
      o.address ? ['Anschrift', nl2br(o.address)] : null,
      o.contactEmail ? ['E-Mail', `<a href="mailto:${esc(o.contactEmail)}">${esc(o.contactEmail)}</a>`] : null,
      o.contactPhone ? ['Telefon', esc(o.contactPhone)] : null,
      o.website ? ['Website', `<a href="${esc(o.website)}" target="_blank" rel="noopener noreferrer nofollow">${esc(o.website.replace(/^https:\/\//, ''))}</a>`] : null,
    ].filter(Boolean);
    const facts = [['Art', esc(o.kindLabel)], o.district ? ['Ort', esc(o.district)] : null, ...o.extra.map((x) => [esc(x.label), nl2br(x.value)])].filter(Boolean);
    const claimBox = me.claim
      ? `<section class="card card--pad"><h2 style="font-size:1.2rem">Ihre Anfrage zur Mitarbeit</h2><p class="mt-2">${badge(esc(me.claim.statusLabel), me.claim.status === 'pending' ? 'warning' : me.claim.status === 'approved' ? 'success' : '')} gestellt am ${dateOf(me.claim.at)}</p></section>`
      : me.canClaim ? `<section class="card card--pad"><h2 style="font-size:1.2rem">Gehören Sie zu ${esc(o.name)}?</h2><p class="muted mt-2">Verantwortliche können die Mitarbeit an diesem Profil anfragen. Die bisherigen Verantwortlichen entscheiden, sonst das CIRUNO-Team. Bis dahin ändert sich nichts.</p><div class="mt-4">${btn('Mitarbeit anfragen', { action: 'o-claim', variant: 'secondary', icon: 'user' })}</div></section>`
        : !loggedIn() ? `<p class="small muted">Gehören Sie zu dieser Organisation? <a href="${loginHref(`/organisation/${o.slug}`)}">Melden Sie sich an</a>, um die Mitarbeit anzufragen.</p>` : '';
    return `<div class="community-hero muni-hero">${coverImg(o)}</div>
      <div class="page community-head">${back}${staffBar}
        <div class="community-head__row"><div class="muni-head">${logoImg(o)}<div>
          <p class="row" style="gap:8px;flex-wrap:wrap">${badge(esc(o.kindLabel), 'info', ORG_ICON[o.kind] || 'building-2')}${verifiedBadge(o.verification)}${me.preview ? badge('Nicht veröffentlicht', 'warning', 'eye') : ''}</p>
          <h1 class="mt-2">${esc(o.name)}</h1>${o.district ? `<p class="lead muted">${esc(o.district)}</p>` : ''}</div></div></div>
        <div class="grid-2 mt-6" style="align-items:start">
          <div class="stack">
            <section class="card card--pad"><h2 style="font-size:1.2rem">Über uns</h2><p class="mt-2 prewrap">${esc(o.description || '')}</p></section>
            <section><h2 style="font-size:1.25rem">Veranstaltungen</h2>
              ${d.events.length ? `<div class="grid-2 mt-4">${d.events.map(eventCard).join('')}</div>` : '<p class="muted mt-2">Gerade keine kommenden öffentlichen Veranstaltungen.</p>'}</section>
            ${d.offers?.length ? `<section><h2 style="font-size:1.25rem">Angebote</h2><div class="grid-2 mt-4">${d.offers.map((x) => offerCard(x, { report: loggedIn() && !me.role })).join('')}</div>
              <p class="small muted mt-2">Angebote der Organisation. Über CIRUNO wird nichts verkauft; es gelten die Bedingungen der Organisation.</p></section>` : ''}
          </div>
          <div class="stack">
            ${contacts.length ? `<section class="card card--pad"><h2 style="font-size:1.2rem">Kontakt</h2><dl class="facts mt-4">${contacts.map(([l, v]) => `<div><dt class="fact__label">${l}</dt><dd class="fact__value" style="margin:0">${v}</dd></div>`).join('')}</dl>
              <p class="small muted mt-4">Öffentliche Kontaktdaten der Organisation. Persönliche Daten von Mitarbeitenden zeigt CIRUNO nicht.</p></section>` : ''}
            <section class="card card--pad"><h2 style="font-size:1.2rem">Auf einen Blick</h2><dl class="facts mt-4">${facts.map(([l, v]) => `<div><dt class="fact__label">${l}</dt><dd class="fact__value" style="margin:0">${v}</dd></div>`).join('')}
              <div><dt class="fact__label">Prüfung</dt><dd class="fact__value" style="margin:0">${esc(o.verification.text)}</dd></div></dl></section>
            <section class="card card--pad"><h2 style="font-size:1.2rem">Verknüpfte Gemeinden</h2>
              ${d.municipalities.length ? `<ul class="plain-list mt-2">${d.municipalities.map((m) => `<li><a href="#/gemeinde/${enc(m.slug)}">${icon('landmark', 'icon--sm')}${esc(m.name)}</a></li>`).join('')}</ul>` : '<p class="muted mt-2">Noch mit keiner Gemeinde verknüpft.</p>'}</section>
            ${d.communities.length ? `<section><h2 style="font-size:1.2rem">Communities</h2><div class="card mt-4">${d.communities.map(communityMini).join('')}</div></section>` : ''}
            ${claimBox}
          </div></div></div>`;
  },
  mount(root, params, q, ctx) {
    refresh(`p:${params.slug}`, async () => {
      try { cache.page[params.slug] = await api(`/api/organizations/${enc(params.slug)}`); } catch (e) { cache.page[params.slug] = { error: e.message, status: e.status }; }
    }, ctx);
  },
  actions: {
    'o-reload': (el, e, ctx) => { delete cache.page[ctx.params.slug]; ctx.rerender({ focus: false }); },
    'offer-report': (el) => reportDialog('offer', el.dataset.id, 'Angebot melden'),
    'o-claim': (el, e, ctx) => {
      const name = cache.page[ctx.params.slug]?.organization?.name || '';
      openDialog({
        title: `Mitarbeit bei ${esc(name)} anfragen`,
        body: `<p class="muted">Ihre Angaben sehen nur die bisherigen Verantwortlichen der Organisation oder, wenn es keine gibt, das CIRUNO-Team.</p>
          <div class="mt-4">${field({ id: 'cposition', label: 'Ihre Aufgabe in der Organisation', hint: 'z. B. Vorstand, Inhaberin, Schulleitung', attrs: 'maxlength="80"' })}
          ${field({ id: 'cnote', label: 'Woran erkennt man, dass Sie für die Organisation sprechen dürfen?', textarea: true, rows: 3, hint: 'z. B. „Ich stehe im Impressum der Website“ oder „Rückruf über die Vereinsnummer möglich“.', attrs: 'maxlength="800"' })}</div>
          <p class="small" data-dlg-error role="alert" style="color:var(--danger)"></p>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Anfrage senden', value: 'go' }],
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          api(`/api/organizations/${enc(ctx.params.slug)}/claim`, { method: 'POST', body: { position: dlg.querySelector('#cposition').value, note: dlg.querySelector('#cnote').value } })
            .then((r) => { dlg.close(); toast(r.application.decidedBy === 'owner' ? 'Anfrage gesendet. Die Verantwortlichen entscheiden.' : 'Anfrage gesendet. Das CIRUNO-Team entscheidet.'); delete cache.page[ctx.params.slug]; cache.mine = null; ctx.rerender({ focus: false }); })
            .catch((err) => { const p = dlg.querySelector('[data-dlg-error]'); if (p) p.textContent = Object.keys(err.fields || {}).length ? Object.values(err.fields).join(' ') : err.message; });
          return false;
        },
      });
    },
  },
};

// ================================================================ Antrag auf ein neues Profil
const applyForm = { values: {}, errors: {}, exists: null, done: null };
export const apply = {
  area: 'person',
  title: 'Organisation anmelden',
  render() {
    const head = `<a class="backlink" href="#/vor-ort?typ=organisationen">${icon('chevron-left')}Organisationen vor Ort</a>
      <div class="page-head"><p class="eyebrow">Für Vereine, Unternehmen, Schulen und Einrichtungen</p><h1>Organisation auf CIRUNO anmelden</h1>
      <p class="lead muted mt-2" style="max-width:62ch">Das CIRUNO-Team prüft jeden Antrag von Hand. Erst danach legen wir das Profil an. Sichtbar wird es, wenn Sie es selbst veröffentlichen.</p></div>`;
    if (!loggedIn()) return `<div class="page page--narrow">${head}${empty({ ic: 'lock', title: 'Bitte melden Sie sich zuerst an', text: 'Den Antrag stellt eine verantwortliche Person mit ihrem eigenen Konto. Sie wird danach Inhaber/in des Profils.', action: btn('Anmelden', { href: loginHref('/organisation/neu') }) })}</div>`;
    if (S().user.role === 'team') return `<div class="page page--narrow">${head}${alertBox('Nicht für Team-Konten', 'Konten des CIRUNO-Teams stellen keine Anträge.', 'info')}</div>`;
    if (applyForm.done) return `<div class="page page--narrow">${head}<section class="card card--pad">${alertBox('Antrag eingegangen', `Ihr Antrag für <strong>${esc(applyForm.done)}</strong> liegt jetzt beim CIRUNO-Team. Die Entscheidung kommt in Ihr CIRUNO-Postfach. Es wird keine E-Mail verschickt.`, 'success', 'check')}
      <div class="btn-row mt-4">${btn('Meine Organisationen', { href: '#/meine-organisationen' })}${btn('Weiteren Antrag stellen', { action: 'o-apply-again', variant: 'secondary' })}</div></section></div>`;
    const v = applyForm.values; const e = applyForm.errors;
    return `<div class="page page--narrow">${head}
      <section class="card card--pad mb-6"><h2 style="font-size:1.2rem">So läuft es ab</h2><ol class="mt-2">
        <li>Sie stellen den Antrag mit den wichtigsten Angaben.</li><li>Das CIRUNO-Team prüft die Angaben von Hand, z. B. über Impressum, Vereinsregister oder einen Rückruf über die offizielle Nummer. Eine automatische Prüfung gibt es nicht.</li>
        <li>Nach der Freigabe sind Sie Inhaber/in, ergänzen Logo und Titelbild und veröffentlichen das Profil.</li></ol></section>
      ${applyForm.exists ? `<div class="mb-4">${alertBox('Diese Organisation gibt es schon', `Bitte fragen Sie auf dem bestehenden Profil die Mitarbeit an. <a href="#/organisation/${enc(applyForm.exists)}">Zum Profil</a>`, 'warning')}</div>` : ''}
      <form class="card card--pad" data-submit="o-apply" novalidate>
        ${Object.keys(e).length ? `<div class="mb-4">${alertBox('Bitte prüfen Sie die markierten Angaben', '', 'danger')}</div>` : ''}
        <h2 class="form-subhead" style="margin-top:0">Die Organisation</h2>
        ${field({ id: 'name', label: 'Name der Organisation', value: v.name || '', error: e.name, attrs: 'maxlength="80" autocomplete="organization"' })}
        <div class="field"><label class="field__label" for="kind">Art der Organisation</label><select class="select" id="kind" name="kind" ${e.kind ? 'aria-invalid="true" aria-describedby="kind-err"' : ''}><option value="">Bitte wählen</option>${KINDS.map(([k, l]) => `<option value="${k}" ${v.kind === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${e.kind ? `<p class="field__error" id="kind-err">${esc(e.kind)}</p>` : ''}</div>
        ${field({ id: 'description', label: 'Kurze Beschreibung', textarea: true, rows: 4, value: v.description || '', error: e.description, hint: 'Was macht die Organisation? Mindestens zwei Sätze.', attrs: 'maxlength="3000"' })}
        <div class="inline-fields">${field({ id: 'district', label: 'Ort oder Stadtteil', value: v.district || '', error: e.district, attrs: 'maxlength="80" list="districts"' })}
          ${field({ id: 'address', label: 'Anschrift', optional: true, value: v.address || '', error: e.address, hint: 'Nur eine öffentliche Geschäfts- oder Vereinsadresse, keine Privatadresse.', attrs: 'maxlength="200"' })}</div>
        <datalist id="districts">${DISTRICTS.map(([n]) => `<option value="${esc(n)}">`).join('')}</datalist>
        <div class="inline-fields">${field({ id: 'website', label: 'Website', type: 'url', optional: true, value: v.website || '', error: e.website, hint: 'Mit https://', attrs: 'maxlength="200" inputmode="url"' })}
          ${field({ id: 'contactEmail', label: 'Öffentliche E-Mail', type: 'email', optional: true, value: v.contactEmail || '', error: e.contactEmail, attrs: 'maxlength="120"' })}</div>
        <h2 class="form-subhead">Ihre Rolle</h2>
        ${field({ id: 'position', label: 'Ihre Aufgabe in der Organisation', value: v.position || '', error: e.position, hint: 'z. B. Vorstand, Inhaberin, Schulleitung', attrs: 'maxlength="80"' })}
        ${field({ id: 'note', label: 'Wie kann das Team Ihre Angaben prüfen?', textarea: true, rows: 3, value: v.note || '', error: e.note, hint: 'Nur das CIRUNO-Team sieht diese Notiz.', attrs: 'maxlength="800"' })}
        <p class="small muted">Kostenpflichtige Veranstaltungen und Ticketverkauf sind auf CIRUNO noch nicht möglich. Konten für Minderjährige gibt es noch nicht.</p>
        <div class="mt-4">${btn('Antrag senden', { type: 'submit', icon: 'check' })}</div></form></div>`;
  },
  actions: { 'o-apply-again': (el, e, ctx) => { Object.assign(applyForm, { values: {}, errors: {}, exists: null, done: null }); ctx.rerender(); } },
  submit: {
    async 'o-apply'(f, data, ctx) {
      const v = { name: data.name, kind: data.kind, description: data.description, district: data.district, address: data.address, website: data.website, contactEmail: data.contactEmail, position: data.position, note: data.note };
      Object.assign(applyForm, { values: v, errors: {}, exists: null });
      try { await api('/api/organizations/apply', { method: 'POST', body: v }); Object.assign(applyForm, { values: {}, done: v.name }); cache.mine = null; ctx.rerender(); }
      catch (err) {
        if (err.status === 409 && err.fields?.slug) applyForm.exists = err.fields.slug;
        else applyForm.errors = err.fields || {};
        toast(err.message, 'circle-alert'); ctx.rerender({ focus: false }); document.querySelector('[aria-invalid="true"]')?.focus();
      }
    },
  },
};

// ================================================================ Verwaltung
const ATABS = [['uebersicht', 'Übersicht', () => true], ['profil', 'Profil', (c) => c.prepareProfile], ['veranstaltungen', 'Veranstaltungen', (c) => c.prepareEvents],
  ['angebote', 'Angebote', (c) => c.prepareOffers], ['gemeinden', 'Gemeinden', (c) => c.municipalities], ['communities', 'Communities', (c) => c.municipalities],
  ['mitarbeitende', 'Mitarbeitende', (c) => c.staff], ['einnahmen', 'Einnahmen', (c) => c.finance], ['verlauf', 'Verlauf', (c) => c.log]];
const form = { profile: { errors: {}, values: null } };
const TAB_LOADERS = {
  profil: (s) => api(`/api/organizations/${enc(s)}/profile`),
  veranstaltungen: (s) => api(`/api/organizations/${enc(s)}/events`),
  angebote: (s) => api(`/api/organizations/${enc(s)}/offers`),
  einnahmen: (s) => api(`/api/organizations/${enc(s)}/finance`),
  gemeinden: (s) => api(`/api/organizations/${enc(s)}/municipalities`),
  communities: (s) => api(`/api/organizations/${enc(s)}/communities`),
  mitarbeitende: (s) => api(`/api/organizations/${enc(s)}/staff`),
  verlauf: (s) => api(`/api/organizations/${enc(s)}/log`),
};
const tabKey = (slug, tab) => `${slug}:${tab}`;
function reloadTab(ctx) { const slug = ctx.params.slug; Object.keys(cache.tabData).filter((k) => k.startsWith(`${slug}:`)).forEach((k) => delete cache.tabData[k]); delete cache.dash[slug]; delete cache.page[slug]; cache.mine = null; ctx.rerender({ focus: false }); }

function kpi(label, value, sub = '', href = '') {
  const inner = `<p class="kpi__label">${label}</p><p class="kpi__value">${value}</p>${sub ? `<p class="kpi__target">${sub}</p>` : ''}`;
  return href ? `<a class="card kpi kpi--link" href="${href}">${inner}</a>` : `<div class="card kpi">${inner}</div>`;
}
const checkList = (checks) => `<ul class="check-list check-list--warn mt-2">${Object.values(checks).map((t) => `<li>${icon('circle-alert', 'icon--sm')}${esc(t)}</li>`).join('')}</ul>`;
const histItem = (l) => `<li class="history__item"><p class="history__title"><strong>${esc(l.label)}</strong>${l.eventId ? ` · <a href="#/veranstaltungen/verwalten/${enc(l.eventId)}">${esc(l.detail || '')}</a>` : ''}</p><p class="history__reason small">${esc(l.actor || '–')}${l.role ? ` (${esc(l.role)})` : ''} · ${fmtTs(l.at)}${l.detail && !l.eventId ? ` · ${esc(l.detail)}` : ''}</p></li>`;

function overviewTab(d, base) {
  const s = d.stats; const c = d.can; const o = d.organization;
  const unpublished = o.publication !== 'published';
  return `<div class="stack-lg">
    ${o.status !== 'active' ? alertBox('Die Organisation ist deaktiviert', `Sie ist nicht öffentlich sichtbar, und es lassen sich keine Änderungen speichern. ${c.owner ? 'Sie können sie unter „Mitarbeitende“ wieder aktivieren.' : 'Wieder aktivieren kann die Inhaberin oder der Inhaber.'}`, 'danger', 'lock') : ''}
    ${!o.verification.verified ? alertBox('Noch nicht vom CIRUNO-Team geprüft', 'Bis zur Prüfung kann das Profil nicht veröffentlicht werden, und Anfragen an Gemeinden und Communities sind gesperrt.', 'warning', 'shield-check') : ''}
    ${unpublished && o.status === 'active' ? `<section class="card card--pad">${alertBox('Ihr Profil ist noch nicht veröffentlicht', 'Nur Mitarbeitende sehen es. Veranstaltungen erscheinen trotzdem, sobald sie freigegeben sind.', 'warning', 'eye')}
      ${Object.keys(d.checks).length ? `<p class="mt-4" style="margin-bottom:0"><strong>Es fehlt noch:</strong></p>${checkList(d.checks)}` : '<p class="mt-4">Das Profil ist vollständig.</p>'}
      ${c.publish ? `<div class="mt-4">${btn(Object.keys(d.checks).length ? 'Profil vervollständigen' : 'Profil prüfen und veröffentlichen', { href: `${base}?tab=profil`, icon: 'arrow-right' })}</div>` : '<p class="small muted mt-2">Veröffentlichen kann die Verwaltung.</p>'}</section>` : ''}
    ${s.draftPending && c.profile ? alertBox('Ein Vorschlag für das Profil wartet', `Jemand aus der Redaktion hat Änderungen vorbereitet. <a href="${base}?tab=profil">Vorschlag ansehen</a>`, 'info', 'pencil') : ''}
    <section><h2 class="sr-only">Kennzahlen</h2><div class="kpi-grid kpi-grid--muni">
      ${kpi('Kommende Veranstaltungen', s.eventsUpcoming, `${s.eventsPublished} veröffentlicht insgesamt`, c.prepareEvents ? `${base}?tab=veranstaltungen` : '')}
      ${kpi('Entwürfe und Prüfung', s.eventsDraft + s.eventsInReview, `${s.eventsDraft} Entwürfe · ${s.eventsInReview} in Prüfung`, c.prepareEvents ? `${base}?tab=veranstaltungen` : '')}
      ${kpi('Verknüpfte Gemeinden', s.municipalities, s.requests ? `${s.requests} offen` : 'Keine offenen Anfragen', c.municipalities ? `${base}?tab=gemeinden` : '')}
      ${kpi('Communities', s.communities + s.operatedCommunities, `${s.operatedCommunities} eigene · ${s.communities} verknüpft`, c.municipalities ? `${base}?tab=communities` : '')}
      ${kpi('Aktuelle Angebote', s.offersPublished, s.offersDraft ? `${s.offersDraft} Entwurf${s.offersDraft === 1 ? '' : 'e'}` : 'Keine Entwürfe', c.prepareOffers ? `${base}?tab=angebote` : '')}
      ${kpi('Mitarbeitende', s.staff, s.claims ? `${s.claims} Anfrage${s.claims === 1 ? '' : 'n'} offen` : '', c.staff ? `${base}?tab=mitarbeitende` : '')}
      ${kpi('Profilaufrufe', '–', 'Werden nicht gemessen')}
    </div></section>
    <div class="grid-2" style="align-items:start">
      <section class="card card--pad"><h2 style="font-size:1.2rem">Benachrichtigungen</h2>
        ${d.notifications.length ? `<ul class="plain-list mt-4">${d.notifications.map((n) => `<li class="request-row"><div><strong>${esc(n.title)}</strong>${n.read ? '' : ` ${badge('neu', 'info')}`}<p class="small muted" style="margin:4px 0 0">${fmtTs(n.at)}</p></div>${n.link ? `<a class="btn btn--sm btn--secondary" href="${esc(n.link)}">Öffnen</a>` : ''}</li>`).join('')}</ul>` : '<p class="muted mt-2">Keine aktuellen Benachrichtigungen.</p>'}
        <p class="small mt-4"><a href="#/postfach">Zum Postfach</a></p></section>
      <section class="card card--pad"><h2 style="font-size:1.2rem">Letzte Aktivitäten</h2>
        ${c.log ? (d.activity.length ? `<ol class="history mt-4">${d.activity.map(histItem).join('')}</ol><p class="small mt-4"><a href="${base}?tab=verlauf">Vollständiger Verlauf</a></p>` : '<p class="muted mt-2">Noch keine.</p>') : '<p class="muted mt-2">Den Verlauf sieht die Verwaltung.</p>'}</section>
    </div></div>`;
}

function profileTab(d, td) {
  if (!td) return loadingBox('Profil wird geladen …');
  if (td.error) return errorBox(td.error, 'o-tab-reload');
  const pr = td.profile; const c = d.can;
  const p = form.profile.values || (c.profile ? pr : { ...pr, ...(pr.draft?.values || {}), extraValues: pr.draft?.values?.extra || pr.extraValues });
  const e = form.profile.errors;
  const pub = pr.publication === 'published';
  const draftBox = pr.draft ? (c.profile
    ? `<section class="card card--pad">${alertBox(`Vorschlag von ${esc(pr.draft.by || 'der Redaktion')}`, 'Diese Änderungen sind noch nicht übernommen.', 'info', 'pencil')}
        <dl class="facts mt-4">${Object.entries(pr.draft.values).map(([k, v]) => `<div><dt class="fact__label">${esc({ name: 'Name', description: 'Beschreibung', website: 'Website', contactEmail: 'E-Mail', contactPhone: 'Telefon', address: 'Anschrift', district: 'Ort', cover: 'Beispielbild', extra: 'Zusatzangaben' }[k] || k)}</dt><dd class="fact__value prewrap" style="margin:0">${esc(typeof v === 'object' ? Object.values(v || {}).join(' · ') : v || '–')}</dd></div>`).join('')}</dl>
        <div class="btn-row mt-4">${btn('Vorschlag übernehmen', { action: 'o-draft', icon: 'check', attrs: 'data-draft="apply"' })}${btn('Verwerfen', { action: 'o-draft', variant: 'secondary', attrs: 'data-draft="discard"' })}</div></section>`
    : alertBox('Ihr Vorschlag liegt bei der Verwaltung', 'Sie können ihn weiter bearbeiten. Die Verwaltung entscheidet, ob er übernommen wird.', 'info', 'pencil')) : '';
  return `<div class="stack-lg">
    ${c.publish ? `<section class="card card--pad"><div class="row row--between" style="gap:12px;flex-wrap:wrap"><div><h2 style="font-size:1.2rem">Veröffentlichung</h2>
        <p class="muted mt-2" style="margin-bottom:0">${pub ? `Veröffentlicht seit ${dateOf(pr.publishedAt)}. Das Profil ist für alle sichtbar.` : 'Noch nicht veröffentlicht. Nur Mitarbeitende sehen das Profil.'}</p></div>
      ${pub ? btn('Veröffentlichung zurücknehmen', { action: 'o-unpublish', variant: 'secondary', icon: 'eye' }) : btn('Jetzt veröffentlichen', { action: 'o-publish', icon: 'check', disabled: Object.keys(td.checks).length > 0 || pr.status !== 'active' })}</div>
      ${!pub && Object.keys(td.checks).length ? `<div class="mt-4">${alertBox('Vor dem Veröffentlichen fehlt noch', checkList(td.checks), 'warning')}</div>` : ''}
      <p class="small muted mt-4"><a href="#/organisation/${enc(pr.slug)}">Profil ansehen, wie es andere sehen</a> · ${esc(pr.verification.text)}</p></section>` : ''}
    ${draftBox}
    ${c.profile ? `<section class="card card--pad"><h2 style="font-size:1.2rem">Logo und Titelbild</h2>
      <p class="muted mt-2">PNG oder JPEG, höchstens 2 MB. Ortsangaben und Kameradaten (EXIF) entfernt CIRUNO beim Hochladen. Sichtbar werden die Bilder erst mit dem veröffentlichten Profil.</p>
      <div class="media-edit mt-4">
        <div class="media-edit__item"><p class="field__label">Logo</p>${logoImg(pr, 'muni-logo muni-logo--lg')}
          <div class="btn-row mt-2"><label class="btn btn--secondary btn--sm file-btn">${icon('upload')}<span>Logo hochladen</span><input type="file" accept="image/png,image/jpeg" data-change="o-upload" data-purpose="logo" class="sr-only"></label>
          ${pr.logo ? btn('Entfernen', { action: 'o-media-remove', size: 'sm', variant: 'ghost', attrs: 'data-purpose="logo"' }) : ''}</div></div>
        <div class="media-edit__item media-edit__item--wide"><p class="field__label">Titelbild</p><div class="media-edit__cover">${coverImg(pr)}</div>
          <div class="btn-row mt-2"><label class="btn btn--secondary btn--sm file-btn">${icon('upload')}<span>Titelbild hochladen</span><input type="file" accept="image/png,image/jpeg" data-change="o-upload" data-purpose="cover" class="sr-only"></label>
          ${pr.coverUrl ? btn('Eigenes Bild entfernen', { action: 'o-media-remove', size: 'sm', variant: 'ghost', attrs: 'data-purpose="cover"' }) : ''}</div></div>
      </div><p class="small muted mt-4" data-upload-status role="status"></p></section>` : ''}
    <form class="card card--pad" data-submit="o-profile" novalidate><h2 style="font-size:1.2rem">Angaben</h2>
      ${c.profile ? '' : '<p class="muted mt-2">Als Redaktion speichern Sie einen Vorschlag. Die Verwaltung entscheidet, ob er übernommen wird.</p>'}
      ${Object.keys(e).length ? `<div class="mt-4">${alertBox('Bitte prüfen Sie die markierten Angaben', Object.keys(e).filter((k) => !['name', 'description', 'address', 'district', 'website', 'contactEmail', 'contactPhone'].includes(k) && !k.startsWith('extra.')).map((k) => esc(e[k])).join('<br>'), 'danger')}</div>` : ''}
      <div class="mt-4">${field({ id: 'name', label: 'Name der Organisation', value: p.name, error: e.name, attrs: 'maxlength="80" autocomplete="organization"' })}
      ${field({ id: 'description', label: 'Beschreibung', textarea: true, rows: 5, value: p.description || '', error: e.description, hint: 'Was macht die Organisation? Mindestens zwei Sätze.', attrs: 'maxlength="3000"' })}
      <div class="inline-fields">${field({ id: 'district', label: 'Ort oder Stadtteil', value: p.district || '', error: e.district, attrs: 'maxlength="80" list="districts"' })}
        ${field({ id: 'address', label: 'Anschrift', optional: true, value: p.address || '', error: e.address, hint: 'Öffentliche Geschäfts- oder Vereinsadresse. Keine Privatadresse.', attrs: 'maxlength="200"' })}</div>
      <datalist id="districts">${DISTRICTS.map(([n]) => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="inline-fields">${field({ id: 'contactEmail', label: 'Öffentliche E-Mail', type: 'email', optional: true, value: p.contactEmail || '', error: e.contactEmail, attrs: 'maxlength="120"' })}
        ${field({ id: 'contactPhone', label: 'Öffentliche Telefonnummer', type: 'tel', optional: true, value: p.contactPhone || '', error: e.contactPhone, attrs: 'maxlength="40"' })}</div>
      <p class="small muted">Diese Kontaktdaten erscheinen öffentlich. Bitte nur allgemeine Adressen der Organisation, keine privaten Nummern.</p>
      ${field({ id: 'website', label: 'Website', type: 'url', optional: true, value: p.website || '', error: e.website, hint: 'Mit https://', attrs: 'maxlength="200" inputmode="url"' })}
      ${pr.extraFields.length ? `<h3 class="form-subhead">Angaben für ${esc(pr.kindLabel)}</h3>${pr.extraFields.map((x) => field({ id: `extra-${x.key}`, label: x.label, optional: true, value: (p.extraValues || {})[x.key] || '', error: e[`extra.${x.key}`], textarea: x.max > 100, rows: 2, attrs: `maxlength="${x.max}"` })).join('')}` : ''}
      <fieldset class="field"><legend class="field__label">Beispielbild, wenn kein eigenes Titelbild hochgeladen ist</legend>
        <div class="choice-grid choice-grid--4">${COVERS.map((cv) => `<label class="interest"><input type="radio" name="cover" value="${cv}" ${(p.cover || 'cafe-strasse') === cv ? 'checked' : ''}><span style="padding:0;overflow:hidden;min-height:0">${photo(cv, PHOTOS[cv]).replace('<img', '<img style="width:100%;aspect-ratio:4/3;object-fit:cover"')}</span></label>`).join('')}</div></fieldset>
      <div class="mt-4">${btn(c.profile ? 'Änderungen speichern' : 'Vorschlag speichern', { type: 'submit', icon: 'check', disabled: pr.status !== 'active' })}</div></div></form>
  </div>`;
}

function eventsTab(d, td) {
  if (!td) return loadingBox('Veranstaltungen werden geladen …');
  if (td.error) return errorBox(td.error, 'o-tab-reload');
  const full = td.level === 'full';
  const active = d.organization.status === 'active';
  const intro = `<div class="row row--between mb-4" style="gap:12px;flex-wrap:wrap"><p class="muted" style="margin:0;max-width:62ch">${full ? 'Veranstaltungen Ihrer Organisation. Öffentliche Veranstaltungen prüft das CIRUNO-Team, bevor sie erscheinen. Absagen und Änderungen erreichen alle Angemeldeten im Postfach.' : 'Sie bereiten Veranstaltungen als Entwurf vor. Einreichen, Ändern veröffentlichter Termine und Teilnehmerlisten sind der Verwaltung vorbehalten.'}</p>
    ${active ? btn('Veranstaltung anlegen', { href: `#/veranstaltungen/neu?veranstalter=${enc(td.providerId)}`, icon: 'plus' }) : ''}</div>`;
  if (!td.events.length) return intro + empty({ ic: 'calendar', title: 'Noch keine Veranstaltungen', text: 'Legen Sie die erste Veranstaltung an, zum Beispiel einen Tag der offenen Tür oder ein Training zum Ausprobieren.' });
  return `${intro}<div class="card">${td.events.map((e) => `<a class="list-item" href="#/veranstaltungen/verwalten/${enc(e.id)}">
      <img class="list-item__thumb" src="assets/img/${esc(e.cover || 'kaffee')}.jpg" alt="">
      <span class="list-item__main"><span class="list-item__title">${esc(e.title || 'Ohne Titel')}</span>
        <span class="list-item__sub">${e.date ? dateOf(e.date) : 'Termin offen'}${e.start ? `, ${esc(e.start)} Uhr` : ''} · ${e.seats ? `${e.seatsTaken} von ${e.seats} Plätzen` : `${e.bookings} Anmeldungen`}${e.community ? ` · Community: ${esc(e.community.name)}` : ''}</span></span>
      ${statusBadge(e.status)}${icon('chevron-right')}</a>`).join('')}</div>`;
}

function municipalitiesTab(d, td) {
  if (!td) return loadingBox('Gemeinden werden geladen …');
  if (td.error) return errorBox(td.error, 'o-tab-reload');
  const activeLinks = td.links.filter((l) => ['requested', 'invited', 'accepted'].includes(l.status));
  const past = td.links.filter((l) => !['requested', 'invited', 'accepted'].includes(l.status));
  const act = (l, a, label, variant = '') => btn(label, { action: 'o-mlink', size: 'sm', variant, attrs: `data-id="${esc(l.id)}" data-link-action="${a}" data-name="${esc(l.municipality.name)}"` });
  const row = (l) => `<div class="request-row"><div><p style="margin:0"><strong>${l.municipality.visible ? `<a href="#/gemeinde/${enc(l.municipality.slug)}">${esc(l.municipality.name)}</a>` : esc(l.municipality.name)}</strong> ${badge(esc(l.statusLabel), LINK_VARIANT[l.status])}</p>
    <p class="small muted" style="margin:4px 0 0">${l.initiatedBy === 'tenant' ? 'Einladung der Gemeinde' : 'Ihre Anfrage'} · ${dateOf(l.updatedAt)}${l.message ? ` · „${esc(l.message)}“` : ''}${l.reason ? ` · Begründung: „${esc(l.reason)}“` : ''}</p></div>
    <div class="btn-row">${l.status === 'invited' ? act(l, 'accept', 'Annehmen') + act(l, 'decline', 'Ablehnen', 'secondary') : l.status === 'requested' ? act(l, 'withdraw', 'Anfrage zurückziehen', 'ghost') : l.status === 'accepted' ? act(l, 'end', 'Verknüpfung beenden', 'ghost') : ''}</div></div>`;
  const avail = td.municipalities.filter((m) => !m.linked);
  return `<div class="stack-lg">
    <p class="muted" style="max-width:62ch;margin:0">Mit einer Gemeinde verknüpft erscheinen Sie auf deren Seite, und Ihre Veranstaltungen können der Gemeinde zugeordnet werden. Die Gemeinde erhält dadurch keinen Zugriff auf Ihre internen Daten und keine Verwaltungsrechte.</p>
    <section class="card card--pad"><h2 style="font-size:1.2rem">Ihre Verknüpfungen</h2>${activeLinks.length ? `<div class="mt-2">${activeLinks.map(row).join('')}</div>` : '<p class="muted mt-2">Noch keine.</p>'}</section>
    <section class="card card--pad"><h2 style="font-size:1.2rem">Gemeinde anfragen</h2>
      ${!td.organization.canRequest ? `<div class="mt-2">${alertBox('Noch nicht möglich', 'Anfragen sind möglich, sobald das CIRUNO-Team Ihre Organisation geprüft hat und sie aktiv ist.', 'warning')}</div>` : avail.length ? `<div class="mt-2">${avail.map((m) => `<div class="request-row"><div><strong>${esc(m.name)}</strong>${m.region ? `<p class="small muted" style="margin:4px 0 0">${esc(m.region)}</p>` : ''}</div>${btn('Anfragen', { action: 'o-mrequest', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(m.id)}" data-name="${esc(m.name)}"` })}</div>`).join('')}</div>` : '<p class="muted mt-2">Alle Gemeinden auf CIRUNO sind bereits verknüpft oder angefragt.</p>'}</section>
    ${past.length ? `<details class="card card--pad"><summary><strong>Frühere Verknüpfungen</strong></summary><div class="mt-2">${past.map(row).join('')}</div></details>` : ''}
  </div>`;
}

function communitiesTab(d, td) {
  if (!td) return loadingBox('Communities werden geladen …');
  if (td.error) return errorBox(td.error, 'o-tab-reload');
  const act = (l, a, label, variant = '') => btn(label, { action: 'o-clink', size: 'sm', variant, attrs: `data-id="${esc(l.id)}" data-link-action="${a}" data-name="${esc(l.community.name)}"` });
  const row = (l) => `<div class="request-row"><div><p style="margin:0"><strong>${l.community.visible ? `<a href="#/community/${enc(l.community.slug)}">${esc(l.community.name)}</a>` : esc(l.community.name)}</strong> ${badge(esc(l.statusLabel), LINK_VARIANT[l.status])}</p>
    <p class="small muted" style="margin:4px 0 0">${dateOf(l.updatedAt)}${l.message ? ` · „${esc(l.message)}“` : ''}${l.reason ? ` · Begründung: „${esc(l.reason)}“` : ''}</p></div>
    <div class="btn-row">${l.status === 'requested' ? act(l, 'withdraw', 'Anfrage zurückziehen', 'ghost') : l.status === 'accepted' ? act(l, 'end', 'Verknüpfung beenden', 'ghost') : ''}</div></div>`;
  const cur = td.links.filter((l) => ['requested', 'accepted'].includes(l.status));
  const past = td.links.filter((l) => !['requested', 'accepted'].includes(l.status));
  const verified = d.organization.verification.verified;
  const op = td.operation || {};
  const VIS = { public: 'öffentlich', private: 'privat', hidden: 'versteckt' };
  const own = `<section class="card card--pad"><h2 style="font-size:1.2rem">Eigene Communities</h2>
    <p class="muted mt-2" style="max-width:62ch">Communities, die Ihre Organisation betreibt. Wer gründet, wird Eigentümer/in; andere Verantwortliche bekommen Rechte nur, wenn sie dort eingeladen werden.</p>
    ${td.operated?.length ? `<div class="mt-2">${td.operated.map((x) => `<div class="request-row"><div><p style="margin:0"><strong><a href="#/community/${enc(x.slug)}">${esc(x.name)}</a></strong> ${x.status !== 'active' ? badge(x.status === 'suspended' ? 'ausgesetzt' : 'archiviert', 'warning') : ''}</p>
      <p class="small muted" style="margin:4px 0 0">${esc(VIS[x.visibility] || x.visibility)} · ${x.memberCount} Mitglied${x.memberCount === 1 ? '' : 'er'}${x.myRole ? ' · Sie sind dort Mitglied' : ' · Sie sind dort kein Mitglied'}</p></div></div>`).join('')}</div>` : '<p class="muted mt-2">Noch keine.</p>'}
    ${op.allowed ? `<div class="mt-4">${btn('Community für die Organisation gründen', { href: `#/communities/neu?fuer=${enc(d.organization.slug)}`, icon: 'plus', variant: 'secondary' })}</div>`
      : `<div class="mt-4">${alertBox('Gründen noch nicht möglich', !op.public ? 'Ihre Organisation kann Communities gründen, sobald ihr Profil geprüft und veröffentlicht ist.' : op.commercial ? 'Unternehmen und Geschäfte können eigene Communities erst nach Freigabe durch das CIRUNO-Team gründen. Einen Antrag dafür gibt es in CIRUNO noch nicht.' : 'Das CIRUNO-Team hat das Gründen für Ihre Organisation derzeit nicht freigegeben.', 'info')}</div>`}</section>`;
  return `<div class="stack-lg">
    ${own}
    <p class="muted" style="max-width:62ch;margin:0">Veranstaltungen Ihrer Organisation lassen sich einer fremden Community nur zuordnen, wenn deren Administration zugestimmt hat. So veröffentlicht niemand ungefragt in fremden Communities.</p>
    <section class="card card--pad"><h2 style="font-size:1.2rem">Verknüpfte und angefragte Communities</h2>${cur.length ? `<div class="mt-2">${cur.map(row).join('')}</div>` : '<p class="muted mt-2">Noch keine.</p>'}</section>
    <section class="card card--pad"><h2 style="font-size:1.2rem">Community anfragen</h2>
      ${!verified ? `<div class="mt-2">${alertBox('Noch nicht möglich', 'Anfragen sind möglich, sobald das CIRUNO-Team Ihre Organisation geprüft hat.', 'warning')}</div>` : `
      <form class="search-row mt-2" data-submit="o-csearch" role="search"><label class="sr-only" for="cq">Communities suchen</label><input class="input" id="cq" name="q" type="search" value="${esc(td.q || '')}" placeholder="Name, Ort oder Thema">${btn('Suchen', { type: 'submit', variant: 'secondary', icon: 'search' })}</form>
      ${td.communities.length ? `<div class="mt-4">${td.communities.map((c) => `<div class="request-row"><div><strong>${esc(c.name)}</strong>${c.place ? `<p class="small muted" style="margin:4px 0 0">${esc(c.place)}</p>` : ''}</div>${c.linked ? badge('verknüpft oder angefragt', '') : btn('Anfragen', { action: 'o-crequest', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(c.id)}" data-name="${esc(c.name)}"` })}</div>`).join('')}</div>` : '<p class="muted mt-4">Keine passenden öffentlichen Communities.</p>'}`}</section>
    ${past.length ? `<details class="card card--pad"><summary><strong>Frühere Verknüpfungen</strong></summary><div class="mt-2">${past.map(row).join('')}</div></details>` : ''}
  </div>`;
}

function roleSelect(id, current, roles, attrs = '') {
  return `<select class="select select--sm" id="${id}" ${attrs}>${roles.map(([k, l]) => `<option value="${k}" ${current === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}
function permBoxes(prefix, labels, selected = []) {
  return `<div class="perm-boxes">${Object.entries(labels).map(([k, l]) => `<label class="check"><input type="checkbox" name="perm" value="${k}" data-perm-of="${prefix}" ${selected.includes(k) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
}
function staffTab(d, td) {
  if (!td) return loadingBox('Mitarbeitende werden geladen …');
  if (td.error) return errorBox(td.error, 'o-tab-reload');
  const owner = d.can.owner; const active = d.organization.status === 'active';
  const roles = ROLE_HELP.map(([k, l]) => [k, l]);
  const inviteRoles = owner ? roles : roles.filter(([k]) => ['editor', 'member'].includes(k));
  const others = td.staff.filter((s) => !s.me);
  return `<div class="stack-lg">
    <section class="card card--pad"><h2 style="font-size:1.2rem">Wer hier mitarbeitet</h2>
      <dl class="role-help mt-2">${ROLE_HELP.map(([, l, t]) => `<div><dt>${l}</dt><dd>${t}</dd></div>`).join('')}</dl>
      <div class="mt-4">${td.staff.map((s) => `<div class="member-row"><span class="avatar avatar--sm" aria-hidden="true">${esc((s.name || '?')[0])}</span>
        <span class="member-row__main"><strong>${esc(s.name)}</strong>${s.me ? ' <span class="muted">(Sie)</span>' : ''}<span class="small muted">${esc(s.roleLabel)}${s.permissions.length ? ` · ${s.permissions.map((x) => esc(td.permissionLabels[x])).join(', ')}` : ''} · seit ${dateOf(s.since)}</span></span>
        ${owner && !s.me && active ? `<span class="member-row__actions">${btn('Rolle ändern', { action: 'o-staff-role', size: 'sm', variant: 'secondary', attrs: `data-uid="${esc(s.id)}"` })}${btn('Entfernen', { action: 'o-staff-remove', size: 'sm', variant: 'ghost', attrs: `data-uid="${esc(s.id)}" data-name="${esc(s.name)}"` })}</span>` : badge(esc(s.roleLabel), s.role === 'owner' ? 'verified' : 'info')}
        ${s.me ? `<button type="button" class="link-btn small" data-action="o-staff-leave" data-uid="${esc(s.id)}">Mitarbeit beenden</button>` : ''}</div>`).join('')}</div>
      <p class="small muted mt-4">Hier stehen nur Anzeigenamen. E-Mail-Adressen und Telefonnummern der Mitarbeitenden zeigt CIRUNO nicht an.</p></section>
    ${td.claims.length ? `<section class="card card--pad"><h2 style="font-size:1.2rem">Anfragen zur Mitarbeit (${td.claims.length})</h2>
      <p class="muted mt-2">Diese Personen möchten das Profil mitverwalten. Prüfen Sie, ob Sie die Person kennen, bevor Sie zustimmen.</p>
      <div class="mt-2">${td.claims.map((a) => `<div class="request-row"><div style="flex:1;min-width:0"><strong>${esc(a.name)}</strong> · ${esc(a.position || '')}<p class="small" style="margin:4px 0 0">„${esc(a.note || '')}“</p><p class="small muted" style="margin:4px 0 0">${dateOf(a.createdAt)}</p></div>
        <div class="btn-row">${btn('Zustimmen', { action: 'o-claim-approve', size: 'sm', attrs: `data-id="${esc(a.id)}" data-name="${esc(a.name)}"` })}${btn('Ablehnen', { action: 'o-claim-reject', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(a.id)}" data-name="${esc(a.name)}"` })}</div></div>`).join('')}</div></section>` : ''}
    ${td.canInvite && active ? `<section class="card card--pad"><h2 style="font-size:1.2rem">Zur Mitarbeit einladen</h2>
      <p class="muted mt-2">Der Link gilt 7 Tage, nur einmal und wird nur jetzt angezeigt. Geben Sie ihn persönlich weiter. CIRUNO verschickt in dieser Version keine E-Mails.</p>
      <form class="mt-4" data-submit="o-staff-invite" novalidate><div class="inline-fields">
        <div class="field"><label class="field__label" for="irole">Rolle</label>${roleSelect('irole', 'editor', inviteRoles, 'name="role" data-change="o-role-perm" data-perm-target="invite"')}</div>
        ${field({ id: 'label', label: 'Notiz für Sie', optional: true, hint: 'z. B. „Kassenwart“', attrs: 'maxlength="60"' })}</div>
        <fieldset class="field" data-perm-box="invite" hidden><legend class="field__label">Freigegebene Aufgaben</legend>${permBoxes('invite', td.permissionLabels)}</fieldset>
        ${btn('Einladungslink erstellen', { type: 'submit', icon: 'plus' })}</form>
      ${td.invites.length ? `<h3 class="form-subhead mt-6">Bisherige Einladungslinks</h3><ul class="plain-list">${td.invites.map((i) => `<li class="request-row"><div><strong>${esc(i.roleLabel)}</strong>${i.label ? ` · ${esc(i.label)}` : ''}<p class="small muted" style="margin:4px 0 0">${i.used ? `angenommen von ${esc(i.usedBy || '–')}` : i.revoked ? 'widerrufen' : i.expired ? 'abgelaufen' : `gültig bis ${fmtTs(i.expiresAt)}`}</p></div>
        ${!i.used && !i.revoked && !i.expired ? btn('Widerrufen', { action: 'o-invite-revoke', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(i.id)}"` }) : ''}</li>`).join('')}</ul>` : ''}</section>` : ''}
    ${owner ? `<section class="card card--pad"><h2 style="font-size:1.2rem">Einstellungen und Eigentum</h2>
      <label class="check mt-2"><input type="checkbox" data-change="o-settings" ${td.settings.adminsCanInvite ? 'checked' : ''} ${active ? '' : 'disabled'}><span>Die Verwaltung darf Redaktion und Mitarbeit einladen</span></label>
      <div class="btn-row mt-4">${others.length && active ? btn('Organisation übertragen', { action: 'o-transfer', variant: 'secondary', icon: 'user' }) : ''}
        ${active ? btn('Organisation deaktivieren', { action: 'o-deactivate', variant: 'ghost', icon: 'lock' }) : btn('Organisation wieder aktivieren', { action: 'o-reactivate', icon: 'check' })}</div>
      <p class="small muted mt-2">Beim Übertragen wird die gewählte Person Inhaber/in, und Sie arbeiten in der Verwaltung weiter. Deaktivieren geht nur ohne kommende Veranstaltungen.</p></section>` : ''}
  </div>`;
}

function logTab(td) {
  if (!td) return loadingBox('Verlauf wird geladen …');
  if (td.error) return errorBox(td.error, 'o-tab-reload');
  return `<section class="card card--pad"><h2 style="font-size:1.2rem">Verlauf</h2><p class="small muted mt-2">Profil, Mitarbeitende, Verknüpfungen und Veranstaltungen dieser Organisation. Einträge lassen sich nicht ändern oder löschen.</p>
    ${td.log.length ? `<ol class="history mt-4">${td.log.map(histItem).join('')}</ol>` : '<p class="muted mt-4">Noch keine Einträge.</p>'}</section>`;
}

const post = (ctx, path, body = {}) => api(`/api/organizations/${enc(ctx.params.slug)}${path}`, { method: 'POST', body });
async function run(ctx, p, msg) { try { await p; toast(msg); reloadTab(ctx); } catch (err) { toast(err.message, 'circle-alert'); } }
const readPerms = (root, prefix) => [...root.querySelectorAll(`[data-perm-of="${prefix}"]:checked`)].map((x) => x.value);

export const admin = {
  area: 'person',
  title: (p) => `Verwaltung ${cache.dash[p.slug]?.organization?.name || ''}`.trim(),
  render(params, query) {
    const slug = params.slug;
    const d = cache.dash[slug];
    const back = `<a class="backlink" href="#/organisation/${enc(slug)}">${icon('chevron-left')}Zum Profil</a>`;
    if (!loggedIn()) return `<div class="page">${empty({ ic: 'lock', h1: true, title: 'Bitte melden Sie sich an', text: 'Die Verwaltung ist nur für Mitarbeitende der Organisation.', action: btn('Anmelden', { href: loginHref(`/organisation/${slug}/verwaltung`) }) })}</div>`;
    if (!d) return `<div class="page">${back}<h1>Verwaltung</h1>${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `<div class="page">${d.status === 404 || d.status === 403 ? empty({ ic: 'lock', h1: true, title: 'Kein Zugang', text: 'Diese Verwaltung gibt es nicht oder Sie arbeiten dort nicht mit. Zugang erhalten Sie über einen Einladungslink oder eine Anfrage auf dem Profil.', action: btn('Meine Organisationen', { href: '#/meine-organisationen' }) }) : `${back}<h1>Verwaltung</h1>${errorBox(d.error)}`}</div>`;
    const tabs = ATABS.filter(([, , ok]) => ok(d.can));
    const tab = tabs.some(([k]) => k === query.tab) ? query.tab : 'uebersicht';
    const base = `#/organisation/${enc(slug)}/verwaltung`;
    const td = cache.tabData[tabKey(slug, tab)];
    const body = { uebersicht: () => overviewTab(d, base), profil: () => profileTab(d, td), veranstaltungen: () => eventsTab(d, td), gemeinden: () => municipalitiesTab(d, td), communities: () => communitiesTab(d, td), mitarbeitende: () => staffTab(d, td), verlauf: () => logTab(td),
      angebote: () => offersTab(d, td), einnahmen: () => financeTab(d, td) }[tab]();
    if (tab !== 'angebote' && offerForm.editing) Object.assign(offerForm, { editing: null, values: null, errors: {} });
    const o = d.organization;
    const count = { gemeinden: d.stats.requests, mitarbeitende: d.stats.claims };
    return `<div class="page">${back}
      <div class="page-head muni-admin-head"><div class="muni-head">${logoImg(o, 'muni-logo muni-logo--sm')}<div>
        <p class="eyebrow" style="margin:0">Organisation verwalten · ${esc(o.kindLabel)}</p><h1 style="margin:0">${esc(o.name)}</h1>
        <p class="row mt-2" style="gap:8px;flex-wrap:wrap">${badge(`Ihre Rolle: ${esc(d.roleLabel)}`, 'info', 'user')}${verifiedBadge(o.verification)}${o.publication === 'published' ? badge('Veröffentlicht', 'success', 'eye') : badge('Nicht veröffentlicht', 'warning', 'eye')}${o.status !== 'active' ? badge('Deaktiviert', 'danger', 'lock') : ''}</p></div></div></div>
      <nav class="tabs" aria-label="Bereiche der Verwaltung">${tabs.map(([k, l]) => `<a class="tab ${tab === k ? 'is-active' : ''}" href="${base}${k === 'uebersicht' ? '' : `?tab=${k}`}" ${tab === k ? 'aria-current="page"' : ''}>${l}${count[k] ? ` <span class="nav-count">${count[k]}</span>` : ''}</a>`).join('')}</nav>
      <div class="mt-6">${body}</div></div>`;
  },
  mount(root, params, query, ctx) {
    if (!loggedIn()) return;
    const slug = params.slug; const tab = query.tab || 'uebersicht';
    refresh(`a:${slug}:${tab}`, async () => {
      try { cache.dash[slug] = await api(`/api/organizations/${enc(slug)}/dashboard`); } catch (e) { cache.dash[slug] = { error: e.message, status: e.status }; return; }
      const loader = TAB_LOADERS[tab];
      if (loader && ATABS.find(([k]) => k === tab)?.[2](cache.dash[slug].can)) {
        try { cache.tabData[tabKey(slug, tab)] = await loader(slug); } catch (e) { cache.tabData[tabKey(slug, tab)] = { error: e.message }; }
      }
    }, ctx);
  },
  actions: {
    'o-reload': (el, e, ctx) => { delete cache.dash[ctx.params.slug]; ctx.rerender({ focus: false }); },
    'o-tab-reload': (el, e, ctx) => reloadTab(ctx),
    ...offerActions((ctx) => reloadTab(ctx)),
    async 'o-publish'(el, e, ctx) {
      if (!(await confirmDialog({ title: 'Profil veröffentlichen?', text: 'Das Profil wird für alle sichtbar: Beschreibung, öffentliche Kontaktdaten, Logo, Titelbild, Veranstaltungen und verknüpfte Gemeinden.', confirm: 'Veröffentlichen' }))) return;
      run(ctx, post(ctx, '/publish'), 'Das Profil ist veröffentlicht.');
    },
    async 'o-unpublish'(el, e, ctx) {
      if (!(await confirmDialog({ title: 'Veröffentlichung zurücknehmen?', text: 'Das Profil ist dann nicht mehr öffentlich. Freigegebene Veranstaltungen bleiben bestehen und zeigen den Namen der Organisation weiter an.', confirm: 'Zurücknehmen', danger: true }))) return;
      run(ctx, post(ctx, '/unpublish'), 'Das Profil ist nicht mehr öffentlich.');
    },
    'o-draft': (el, e, ctx) => run(ctx, post(ctx, `/draft/${el.dataset.draft}`), el.dataset.draft === 'apply' ? 'Vorschlag übernommen.' : 'Vorschlag verworfen.'),
    async 'o-upload'(el, e, ctx) {
      const file = el.files?.[0]; if (!file) return;
      const status = document.querySelector('[data-upload-status]');
      if (!['image/png', 'image/jpeg'].includes(file.type)) { toast('Bitte nur PNG- oder JPEG-Bilder.', 'circle-alert'); el.value = ''; return; }
      if (file.size > 2 * 1024 * 1024) { toast('Das Bild ist größer als 2 MB. Bitte verkleinern Sie es.', 'circle-alert'); el.value = ''; return; }
      if (status) status.textContent = 'Bild wird hochgeladen und geprüft …';
      try { await upload(`/api/organizations/${enc(ctx.params.slug)}/media/${el.dataset.purpose}`, file); toast(el.dataset.purpose === 'logo' ? 'Logo gespeichert.' : 'Titelbild gespeichert.'); reloadTab(ctx); }
      catch (err) { if (status) status.textContent = ''; toast(err.message, 'circle-alert'); el.value = ''; }
    },
    'o-media-remove': (el, e, ctx) => run(ctx, post(ctx, `/media/${el.dataset.purpose}/remove`), 'Bild entfernt.'),
    'o-mrequest': (el, e, ctx) => {
      openDialog({
        title: `${esc(el.dataset.name)} anfragen`, body: `<p class="muted">Die Verwaltung der Gemeinde entscheidet. Die Antwort kommt in Ihr Postfach.</p><div class="mt-4">${field({ id: 'rmsg', label: 'Nachricht an die Gemeinde', optional: true, textarea: true, rows: 3, hint: 'Wer sind Sie, was bieten Sie vor Ort an?', attrs: 'maxlength="500"' })}</div>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Anfrage senden', value: 'go' }],
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          post(ctx, `/municipalities/${enc(el.dataset.id)}/request`, { message: dlg.querySelector('#rmsg').value })
            .then(() => { dlg.close(); toast('Anfrage gesendet.'); reloadTab(ctx); }).catch((err) => toast(err.message, 'circle-alert'));
          return false;
        },
      });
    },
    async 'o-mlink'(el, e, ctx) {
      const a = el.dataset.linkAction; const nm = esc(el.dataset.name);
      const t = { accept: ['Einladung annehmen?', `Ihre Organisation erscheint auf der Seite von ${nm}. Die Gemeinde erhält keinen Zugriff auf Ihre internen Daten.`, 'Annehmen', false],
        decline: ['Einladung ablehnen?', `${nm} erhält eine Nachricht.`, 'Ablehnen', true], withdraw: ['Anfrage zurückziehen?', 'Die Gemeinde sieht die Anfrage danach nicht mehr als offen.', 'Zurückziehen', true],
        end: ['Verknüpfung beenden?', `Ihre Organisation erscheint nicht mehr auf der Seite von ${nm}. Ihre Veranstaltungen bleiben bestehen.`, 'Beenden', true] }[a];
      if (a === 'decline' || a === 'end') return reasonDialog({ title: t[0], text: t[1], confirm: t[2], danger: true, go: (reason) => post(ctx, `/municipality-links/${enc(el.dataset.id)}/${a}`, { reason }).then(() => { toast('Gespeichert.'); reloadTab(ctx); }) });
      if (!(await confirmDialog({ title: t[0], text: t[1], confirm: t[2], danger: t[3] }))) return;
      run(ctx, post(ctx, `/municipality-links/${enc(el.dataset.id)}/${a}`), 'Gespeichert.');
    },
    'o-crequest': (el, e, ctx) => {
      openDialog({
        title: `${esc(el.dataset.name)} anfragen`, body: `<p class="muted">Die Administration der Community entscheidet. Erst nach ihrer Zustimmung können Sie Veranstaltungen der Community zuordnen.</p><div class="mt-4">${field({ id: 'rmsg', label: 'Nachricht an die Community', optional: true, textarea: true, rows: 3, attrs: 'maxlength="500"' })}</div><p class="small" data-dlg-error role="alert" style="color:var(--danger)"></p>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Anfrage senden', value: 'go' }],
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          post(ctx, `/communities/${enc(el.dataset.id)}/request`, { message: dlg.querySelector('#rmsg').value })
            .then(() => { dlg.close(); toast('Anfrage gesendet.'); reloadTab(ctx); })
            .catch((err) => { const p = dlg.querySelector('[data-dlg-error]'); if (p) p.textContent = err.fields?.message || err.message; });
          return false;
        },
      });
    },
    async 'o-clink'(el, e, ctx) {
      const a = el.dataset.linkAction; const nm = esc(el.dataset.name);
      if (a === 'end') return reasonDialog({ title: 'Verknüpfung beenden?', text: `Ihre Veranstaltungen werden ${nm} nicht mehr zugeordnet. Sie selbst bleiben bestehen.`, confirm: 'Beenden', danger: true, go: (reason) => post(ctx, `/community-links/${enc(el.dataset.id)}/end`, { reason }).then(() => { toast('Verknüpfung beendet.'); reloadTab(ctx); }) });
      if (!(await confirmDialog({ title: 'Anfrage zurückziehen?', text: `${nm} sieht die Anfrage danach nicht mehr.`, confirm: 'Zurückziehen', danger: true }))) return;
      run(ctx, post(ctx, `/community-links/${enc(el.dataset.id)}/withdraw`), 'Anfrage zurückgezogen.');
    },
    'o-role-perm': (el) => { const box = document.querySelector(`[data-perm-box="${el.dataset.permTarget}"]`); if (box) box.hidden = el.value !== 'member'; },
    'o-staff-role': (el, e, ctx) => {
      const td = cache.tabData[tabKey(ctx.params.slug, 'mitarbeitende')];
      const s = td.staff.find((x) => x.id === el.dataset.uid);
      openDialog({
        title: `Rolle von ${esc(s.name)}`,
        body: `<div class="field"><label class="field__label" for="srole">Rolle</label>${roleSelect('srole', s.role, ROLE_HELP.map(([k, l]) => [k, l]), 'data-change="o-role-perm" data-perm-target="staff"')}</div>
          <fieldset class="field" data-perm-box="staff" ${s.role === 'member' ? '' : 'hidden'}><legend class="field__label">Freigegebene Aufgaben</legend>${permBoxes('staff', td.permissionLabels, s.permissions)}</fieldset>
          <p class="small" data-dlg-error role="alert" style="color:var(--danger)"></p>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Speichern', value: 'go' }],
        onOpen: (dlg) => { const sel = dlg.querySelector('#srole'); sel.addEventListener('change', () => { dlg.querySelector('[data-perm-box="staff"]').hidden = sel.value !== 'member'; }); },
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          post(ctx, `/staff/${enc(s.id)}/role`, { role: dlg.querySelector('#srole').value, permissions: readPerms(dlg, 'staff') })
            .then(() => { dlg.close(); toast('Rolle geändert.'); reloadTab(ctx); })
            .catch((err) => { const p = dlg.querySelector('[data-dlg-error]'); if (p) p.textContent = err.message; });
          return false;
        },
      });
    },
    async 'o-staff-remove'(el, e, ctx) {
      if (!(await confirmDialog({ title: `${esc(el.dataset.name)} entfernen?`, text: 'Die Person verliert sofort den Zugang zur Verwaltung. Ihre bisherigen Beiträge bleiben erhalten.', confirm: 'Entfernen', danger: true }))) return;
      run(ctx, post(ctx, `/staff/${enc(el.dataset.uid)}/remove`), 'Entfernt.');
    },
    async 'o-staff-leave'(el, e, ctx) {
      if (!(await confirmDialog({ title: 'Mitarbeit beenden?', text: 'Sie verlieren sofort den Zugang zur Verwaltung dieser Organisation. Wieder hinein kommen Sie nur mit einer neuen Einladung.', confirm: 'Mitarbeit beenden', danger: true }))) return;
      try { await post(ctx, `/staff/${enc(el.dataset.uid)}/remove`); toast('Ihre Mitarbeit ist beendet.'); cache.dash = {}; cache.mine = null; ctx.go('#/meine-organisationen'); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
    'o-invite-revoke': (el, e, ctx) => run(ctx, post(ctx, `/staff/invites/${enc(el.dataset.id)}/revoke`), 'Link widerrufen.'),
    'o-settings': (el, e, ctx) => run(ctx, post(ctx, '/settings', { adminsCanInvite: el.checked }), 'Einstellung gespeichert.'),
    'o-claim-approve': (el, e, ctx) => {
      const td = cache.tabData[tabKey(ctx.params.slug, 'mitarbeitende')];
      openDialog({
        title: `${esc(el.dataset.name)} aufnehmen`,
        body: `<p class="muted">In welcher Rolle soll die Person mitarbeiten? Sie können die Rolle später ändern.</p>
          <div class="field mt-4"><label class="field__label" for="crole">Rolle</label>${roleSelect('crole', 'editor', ROLE_HELP.map(([k, l]) => [k, l]))}</div>
          <fieldset class="field" data-perm-box="claim" hidden><legend class="field__label">Freigegebene Aufgaben</legend>${permBoxes('claim', td.permissionLabels)}</fieldset>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Zustimmen', value: 'go' }],
        onOpen: (dlg) => { const sel = dlg.querySelector('#crole'); sel.addEventListener('change', () => { dlg.querySelector('[data-perm-box="claim"]').hidden = sel.value !== 'member'; }); },
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          post(ctx, `/claims/${enc(el.dataset.id)}/approve`, { role: dlg.querySelector('#crole').value, permissions: readPerms(dlg, 'claim') })
            .then(() => { dlg.close(); toast('Die Person arbeitet jetzt mit.'); reloadTab(ctx); }).catch((err) => toast(err.message, 'circle-alert'));
          return false;
        },
      });
    },
    'o-claim-reject': (el, e, ctx) => reasonDialog({ title: `Anfrage von ${esc(el.dataset.name)} ablehnen?`, text: 'Die Person erhält eine Nachricht im Postfach, mit Ihrer Begründung, falls Sie eine angeben.', confirm: 'Ablehnen', danger: true,
      go: (reason) => post(ctx, `/claims/${enc(el.dataset.id)}/reject`, { reason }).then(() => { toast('Anfrage abgelehnt.'); reloadTab(ctx); }) }),
    'o-transfer': (el, e, ctx) => {
      const td = cache.tabData[tabKey(ctx.params.slug, 'mitarbeitende')]; const name = cache.dash[ctx.params.slug].organization.name;
      openDialog({
        title: 'Organisation übertragen',
        body: `<p>Die gewählte Person wird Inhaber/in. Sie selbst arbeiten danach in der Verwaltung weiter.</p>
          <div class="field mt-4"><label class="field__label" for="tuser">Neue Inhaberin oder neuer Inhaber</label><select class="select" id="tuser">${td.staff.filter((s) => !s.me).map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.roleLabel)})</option>`).join('')}</select></div>
          ${field({ id: 'tconfirm', label: `Zur Bestätigung den Namen eingeben: ${esc(name)}`, attrs: 'autocomplete="off"' })}<p class="small" data-dlg-error role="alert" style="color:var(--danger)"></p>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Übertragen', value: 'go', variant: 'danger' }],
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          post(ctx, '/transfer', { userId: dlg.querySelector('#tuser').value, confirm: dlg.querySelector('#tconfirm').value })
            .then(() => { dlg.close(); toast('Die Organisation ist übertragen.'); reloadTab(ctx); })
            .catch((err) => { const p = dlg.querySelector('[data-dlg-error]'); if (p) p.textContent = err.fields?.confirm || err.message; });
          return false;
        },
      });
    },
    'o-deactivate': (el, e, ctx) => {
      const name = cache.dash[ctx.params.slug].organization.name;
      openDialog({
        title: 'Organisation deaktivieren?',
        body: `<p>Das Profil verschwindet aus der Öffentlichkeit, und niemand kann mehr Änderungen speichern. Das geht nur, wenn keine kommenden Veranstaltungen mehr laufen. Daten werden nicht gelöscht; Sie können die Organisation wieder aktivieren.</p>
          ${field({ id: 'dreason', label: 'Grund', optional: true, textarea: true, rows: 2, attrs: 'maxlength="300"' })}
          ${field({ id: 'dconfirm', label: `Zur Bestätigung den Namen eingeben: ${esc(name)}`, attrs: 'autocomplete="off"' })}<p class="small" data-dlg-error role="alert" style="color:var(--danger)"></p>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Deaktivieren', value: 'go', variant: 'danger' }],
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          post(ctx, '/deactivate', { confirm: dlg.querySelector('#dconfirm').value, reason: dlg.querySelector('#dreason').value })
            .then(() => { dlg.close(); toast('Die Organisation ist deaktiviert.'); reloadTab(ctx); })
            .catch((err) => { const p = dlg.querySelector('[data-dlg-error]'); if (p) p.textContent = err.fields?.confirm || err.message; });
          return false;
        },
      });
    },
    'o-reactivate': (el, e, ctx) => run(ctx, post(ctx, '/reactivate'), 'Die Organisation ist wieder aktiv.'),
  },
  submit: {
    ...offerSubmits((ctx) => reloadTab(ctx)),
    async 'o-profile'(f, data, ctx) {
      const td = cache.tabData[tabKey(ctx.params.slug, 'profil')];
      const extra = Object.fromEntries(td.profile.extraFields.map((x) => [x.key, data[`extra-${x.key}`] || '']));
      const v = { name: data.name, description: data.description, district: data.district, address: data.address, contactEmail: data.contactEmail, contactPhone: data.contactPhone, website: data.website, cover: data.cover, extra };
      form.profile.values = { ...v, extraValues: extra }; form.profile.errors = {};
      try { const r = await api(`/api/organizations/${enc(ctx.params.slug)}`, { method: 'PATCH', body: v }); form.profile.values = null; toast(r.applied ? 'Profil gespeichert.' : 'Vorschlag gespeichert. Die Verwaltung wurde benachrichtigt.'); reloadTab(ctx); }
      catch (err) { form.profile.errors = err.fields || {}; toast(err.message, 'circle-alert'); ctx.rerender({ focus: false }); document.querySelector('[aria-invalid="true"]')?.focus(); }
    },
    async 'o-csearch'(f, data, ctx) {
      const key = tabKey(ctx.params.slug, 'communities');
      try { cache.tabData[key] = { ...(await api(`/api/organizations/${enc(ctx.params.slug)}/communities?q=${enc(data.q || '')}`)), q: data.q }; } catch (err) { toast(err.message, 'circle-alert'); }
      ctx.rerender({ focus: false });
    },
    async 'o-staff-invite'(f, data, ctx) {
      try {
        const r = await post(ctx, '/staff/invites', { role: data.role, label: data.label, permissions: readPerms(f, 'invite') });
        const url = `${location.origin}${location.pathname}${r.invite.link}`;
        openDialog({ title: 'Einladungslink', body: `<p>Dieser Link wird nur jetzt angezeigt. Er gilt bis ${fmtTs(r.invite.expiresAt)} und nur für eine Person.</p>
          <label class="field__label mt-4" for="ilink">Link</label><input class="input" id="ilink" readonly value="${esc(url)}">
          <p class="small muted mt-2">Wer den Link öffnet und sich anmeldet, arbeitet danach als ${esc(r.invite.roleLabel)} mit. Geben Sie ihn nur an die richtige Person weiter. Sie können ihn jederzeit widerrufen.</p>`,
        actions: [{ label: 'Link kopieren', value: 'copy', variant: 'secondary' }, { label: 'Fertig', value: 'close' }],
        onAction: (v, dlg) => { if (v === 'copy') { const i = dlg.querySelector('#ilink'); i.select(); navigator.clipboard?.writeText(i.value).then(() => toast('Kopiert.')).catch(() => toast('Bitte markieren und kopieren Sie den Link selbst.')); return false; } return true; },
        onOpen: (dlg) => dlg.querySelector('#ilink').select() });
        reloadTab(ctx);
      } catch (err) { toast(err.message, 'circle-alert'); }
    },
  },
};

// ================================================================ Einladung zur Mitarbeit annehmen
export const invite = {
  area: 'person',
  title: 'Einladung zur Mitarbeit',
  render(params) {
    const d = cache.invite[params.token];
    if (!d) return `<div class="page page--narrow"><h1>Einladung zur Mitarbeit</h1>${loadingBox('Einladung wird geprüft …')}</div>`;
    if (d.error) return `<div class="page page--narrow">${empty({ ic: 'lock', h1: true, title: 'Dieser Link funktioniert nicht', text: `${esc(d.error)} Bitten Sie die Organisation um einen neuen Link.`, action: btn('Zur Startseite', { href: '#/' }) })}</div>`;
    const i = d.invite; const user = S().user;
    const what = { owner: 'Sie verwalten alles, auch Mitarbeitende, Rollen und die Organisation selbst.', admin: 'Sie verwalten Profil, Veranstaltungen, Gemeinden und Communities.', editor: 'Sie schlagen Profiltexte vor und bereiten Veranstaltungen als Entwurf vor.', member: i.permissions.length ? `Freigegeben: ${i.permissions.join(', ')}.` : 'Sie sehen die Übersicht der Organisation.' }[i.role];
    return `<div class="page page--narrow"><div class="page-head"><p class="eyebrow">Einladung zur Mitarbeit · ${esc(i.kindLabel || '')}</p><h1>${esc(i.organization)}</h1>
      <p class="lead muted mt-2">Sie sind eingeladen, als <strong>${esc(i.roleLabel)}</strong> mitzuarbeiten.</p></div>
      <section class="card card--pad"><h2 style="font-size:1.2rem">Was das bedeutet</h2>
        <ul class="mt-2"><li>${esc(what)}</li><li>Andere Mitarbeitende sehen Ihren Anzeigenamen, nicht Ihre E-Mail-Adresse.</li><li>Sie können die Mitarbeit jederzeit selbst beenden.</li></ul>
        <p class="small muted mt-2">Der Link gilt bis ${fmtTs(i.expiresAt)} und nur einmal.</p>
        <div class="mt-4">${user ? btn(`Als ${esc(user.firstName)} annehmen`, { action: 'o-accept', icon: 'check', block: true }) : btn('Anmelden und annehmen', { href: loginHref(`/organisation-einladung/${params.token}`), icon: 'log-out', block: true })}</div></section></div>`;
  },
  mount(root, params, q, ctx) {
    refresh(`inv:${params.token}`, async () => {
      try { cache.invite[params.token] = await api(`/api/org-invites/${enc(params.token)}`); } catch (e) { cache.invite[params.token] = { error: e.message }; }
    }, ctx);
  },
  actions: {
    async 'o-accept'(el, e, ctx) {
      try { const r = await api(`/api/org-invites/${enc(ctx.params.token)}/accept`, { method: 'POST' }); delete cache.invite[ctx.params.token]; cache.dash = {}; cache.mine = null; toast('Willkommen in der Organisation.'); ctx.go(`#/organisation/${enc(r.slug)}/verwaltung`); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
  },
};

// ================================================================ Meine Organisationen
export const mine = {
  area: 'person',
  title: 'Meine Organisationen',
  render() {
    const head = `<div class="page-head"><h1>Meine Organisationen</h1><p class="muted mt-2" style="max-width:62ch">Vereine, Unternehmen und Einrichtungen, in denen Sie mitarbeiten, und Ihre Anträge.</p></div>`;
    if (!loggedIn()) return `<div class="page">${head}${empty({ ic: 'lock', title: 'Bitte melden Sie sich an', action: btn('Anmelden', { href: loginHref('/meine-organisationen') }) })}</div>`;
    const d = cache.mine;
    if (!d) return `<div class="page">${head}${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `<div class="page">${head}${errorBox(d.error, 'o-mine-reload')}</div>`;
    const appStatus = { pending: 'warning', approved: 'success', rejected: 'danger', withdrawn: '' };
    return `<div class="page">${head}
      <section><div class="row row--between" style="gap:12px;flex-wrap:wrap"><h2 style="font-size:1.25rem">Mitarbeit</h2>${btn('Organisation anmelden', { href: '#/organisation/neu', icon: 'plus', variant: 'secondary', size: 'sm' })}</div>
        ${d.organizations.length ? `<div class="card mt-4">${d.organizations.map((o) => `<a class="list-item" href="#/organisation/${enc(o.slug)}/verwaltung">
          <span class="org-row__icon" aria-hidden="true">${icon(ORG_ICON[o.kind] || 'building-2')}</span><span class="list-item__main"><span class="list-item__title">${esc(o.name)}</span>
          <span class="list-item__sub">${esc(o.roleLabel)} · ${esc(o.kindLabel)} · ${o.status !== 'active' ? 'deaktiviert' : o.publication === 'published' ? 'veröffentlicht' : 'nicht veröffentlicht'}${o.verified ? '' : ' · noch nicht geprüft'}</span></span>${icon('chevron-right')}</a>`).join('')}</div>`
          : `<div class="mt-4">${empty({ ic: 'building-2', title: 'Sie arbeiten in keiner Organisation mit', text: 'Stellen Sie einen Antrag für Ihren Verein, Ihr Unternehmen oder Ihre Einrichtung, oder fragen Sie auf einem bestehenden Profil die Mitarbeit an.', action: btn('Organisation anmelden', { href: '#/organisation/neu' }) })}</div>`}</section>
      ${d.applications.length ? `<section class="mt-8"><h2 style="font-size:1.25rem">Ihre Anträge und Anfragen</h2><div class="card card--pad mt-4">${d.applications.map((a) => `<div class="request-row"><div><p style="margin:0"><strong>${a.slug ? `<a href="#/organisation/${enc(a.slug)}">${esc(a.name || '')}</a>` : esc(a.name || '')}</strong> ${badge(esc(a.statusLabel), appStatus[a.status])}</p>
          <p class="small muted" style="margin:4px 0 0">${a.type === 'create' ? 'Antrag auf ein neues Profil' : 'Anfrage zur Mitarbeit'} · ${dateOf(a.createdAt)}${a.reason && a.status === 'rejected' ? ` · Begründung: „${esc(a.reason)}“` : ''}</p></div>
          ${a.status === 'pending' ? btn('Zurückziehen', { action: 'o-withdraw', size: 'sm', variant: 'ghost', attrs: `data-id="${esc(a.id)}"` }) : ''}</div>`).join('')}</div></section>` : ''}</div>`;
  },
  mount(root, p, q, ctx) {
    if (!loggedIn()) return;
    refresh('mine', async () => { try { cache.mine = await api('/api/me/organizations'); } catch (e) { cache.mine = { error: e.message }; } }, ctx);
  },
  actions: {
    'o-mine-reload': (el, e, ctx) => { cache.mine = null; ctx.rerender({ focus: false }); },
    async 'o-withdraw'(el, e, ctx) {
      if (!(await confirmDialog({ title: 'Antrag zurückziehen?', text: 'Das CIRUNO-Team bzw. die Verantwortlichen sehen den Antrag danach nicht mehr als offen.', confirm: 'Zurückziehen', danger: true }))) return;
      try { await api(`/api/me/org-applications/${enc(el.dataset.id)}/withdraw`, { method: 'POST' }); toast('Zurückgezogen.'); cache.mine = null; ctx.rerender({ focus: false }); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
  },
};

// ================================================================ CIRUNO-Team: Anträge prüfen, Prüfung zurücknehmen
export const team = {
  area: 'team',
  title: 'Organisationen',
  render() {
    const head = `<div class="page-head"><h1>Organisationen</h1><p class="muted mt-2" style="max-width:68ch">Anträge auf neue Profile und Übernahmen ohne Verantwortliche. Jede Prüfung erfolgt von Hand. Notieren Sie, wie geprüft wurde (z. B. Impressum, Vereinsregister, Rückruf über die offizielle Nummer). Die Notiz sieht nur das Team.</p></div>`;
    const d = cache.team;
    if (!d) return `${head}${loadingBox('Wird geladen …')}`;
    if (d.error) return `${head}${errorBox(d.error, 'o-team-reload')}`;
    const app = (a) => `<article class="card card--pad"><div class="row row--between" style="gap:12px;flex-wrap:wrap"><div>
        <p class="eyebrow" style="margin:0">${a.type === 'create' ? 'Neues Profil' : 'Übernahme ohne Verantwortliche'} · ${dateOf(a.createdAt)}</p>
        <h2 style="font-size:1.2rem;margin:4px 0 0">${esc(a.type === 'create' ? a.data.name : a.organization?.name || '')}</h2>
        <p class="small muted" style="margin:4px 0 0">${esc(a.type === 'create' ? a.data.kindLabel || '' : a.organization?.kindLabel || '')} · beantragt von ${esc(a.applicant || '')} (${esc(a.data.position || '')})</p></div></div>
      <dl class="facts mt-4">${[a.type === 'create' ? ['Beschreibung', a.data.description] : null, a.type === 'create' ? ['Ort', a.data.district] : null, ['Anschrift', a.data.address], ['Website', a.data.website], ['E-Mail', a.data.contactEmail], ['So lässt es sich prüfen', a.data.note]].filter((x) => x && x[1]).map(([l, v]) => `<div><dt class="fact__label">${l}</dt><dd class="fact__value prewrap" style="margin:0">${esc(v)}</dd></div>`).join('')}</dl>
      <div class="btn-row mt-4">${btn('Geprüft, annehmen', { action: 'o-team-app', icon: 'check', attrs: `data-id="${esc(a.id)}" data-decision="approve"` })}${btn('Ablehnen', { action: 'o-team-app', variant: 'secondary', attrs: `data-id="${esc(a.id)}" data-decision="reject"` })}</div></article>`;
    return `${head}
      <section><h2 style="font-size:1.25rem">Offene Anträge (${d.applications.length})</h2>
        ${d.applications.length ? `<div class="stack mt-4">${d.applications.map(app).join('')}</div>` : '<p class="muted mt-2">Keine offenen Anträge.</p>'}</section>
      <section class="mt-8"><h2 style="font-size:1.25rem">Alle Organisationen (${d.organizations.length})</h2>
        <div class="card mt-4">${d.organizations.map((o) => `<div class="request-row"><div style="flex:1;min-width:0"><p style="margin:0"><strong>${o.slug && o.publication === 'published' && o.verified ? `<a href="#/organisation/${enc(o.slug)}">${esc(o.name)}</a>` : esc(o.name)}</strong> ${o.verified ? badge('geprüft', 'verified', 'badge-check') : badge('nicht geprüft', 'warning')}</p>
          <p class="small muted" style="margin:4px 0 0">${esc(o.kindLabel)} · ${o.publication === 'published' ? 'veröffentlicht' : 'nicht veröffentlicht'}${o.status !== 'active' ? ' · deaktiviert' : ''} · ${o.staff} Mitarbeitende, ${o.owners} Inhaber/in${o.verified && o.reference ? ` · Prüfnotiz: ${esc(o.reference)}` : ''}</p></div>
          ${o.verified ? btn('Prüfung zurücknehmen', { action: 'o-team-verify', size: 'sm', variant: 'ghost', attrs: `data-id="${esc(o.slug || o.id)}" data-decision="unverify" data-name="${esc(o.name)}"` }) : btn('Als geprüft markieren', { action: 'o-team-verify', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(o.slug || o.id)}" data-decision="verify" data-name="${esc(o.name)}"` })}
          ${o.commercial ? btn(o.communitiesAllowed ? 'Communities nicht mehr erlauben' : 'Eigene Communities erlauben', { action: 'o-team-communities', size: 'sm', variant: 'ghost', attrs: `data-id="${esc(o.slug || o.id)}" data-decision="${o.communitiesAllowed ? 'disallow_communities' : 'allow_communities'}" data-name="${esc(o.name)}"` }) : ''}</div>`).join('')}</div></section>`;
  },
  mount(root, p, q, ctx) {
    refresh('team', async () => { try { cache.team = await api('/api/team/organizations'); } catch (e) { cache.team = { error: e.message }; } }, ctx);
  },
  actions: {
    'o-team-reload': (el, e, ctx) => { cache.team = null; ctx.rerender({ focus: false }); },
    'o-team-app': (el, e, ctx) => {
      const approve = el.dataset.decision === 'approve';
      reasonDialog({
        title: approve ? 'Antrag annehmen?' : 'Antrag ablehnen?',
        text: approve ? 'Die antragstellende Person wird Inhaber/in. Das Profil bleibt unveröffentlicht, bis die Organisation es selbst veröffentlicht.' : 'Die antragstellende Person erhält Ihre Begründung im Postfach.',
        label: approve ? 'Wie wurde geprüft? (nur für das Team)' : 'Begründung für die Person', required: true, confirm: approve ? 'Annehmen' : 'Ablehnen', danger: !approve,
        go: (reason) => api(`/api/team/org-applications/${enc(el.dataset.id)}/${el.dataset.decision}`, { method: 'POST', body: { reason } }).then(() => { toast(approve ? 'Angenommen. Die Organisation ist angelegt.' : 'Abgelehnt.'); cache.team = null; ctx.rerender({ focus: false }); }),
      });
    },
    'o-team-communities': (el, e, ctx) => {
      const allow = el.dataset.decision === 'allow_communities';
      reasonDialog({
        title: allow ? `${esc(el.dataset.name)}: eigene Communities erlauben?` : `${esc(el.dataset.name)}: keine neuen Communities mehr?`,
        text: allow ? 'Die Verwaltung der Organisation kann dann Communities gründen, die mit „Betrieben von …“ gekennzeichnet sind.' : 'Bestehende Communities bleiben bestehen; sie gehören ihren Mitgliedern. Neue können nicht mehr gegründet werden.',
        label: 'Begründung', required: true, confirm: allow ? 'Erlauben' : 'Nicht mehr erlauben', danger: !allow,
        go: (reason) => api(`/api/team/organizations/${enc(el.dataset.id)}/${el.dataset.decision}`, { method: 'POST', body: { reason } }).then(() => { toast('Gespeichert.'); cache.team = null; ctx.rerender({ focus: false }); }),
      });
    },
    'o-team-verify': (el, e, ctx) => {
      const verify = el.dataset.decision === 'verify';
      reasonDialog({
        title: verify ? `${esc(el.dataset.name)} als geprüft markieren?` : `Prüfung von ${esc(el.dataset.name)} zurücknehmen?`,
        text: verify ? 'Danach kann die Organisation ihr Profil veröffentlichen und Gemeinden sowie Communities anfragen.' : 'Das Profil ist danach nicht mehr öffentlich. Die Verantwortlichen erhalten Ihre Begründung.',
        label: verify ? 'Wie wurde geprüft?' : 'Begründung', required: true, confirm: verify ? 'Als geprüft markieren' : 'Zurücknehmen', danger: !verify,
        go: (reason) => api(`/api/team/organizations/${enc(el.dataset.id)}/${el.dataset.decision}`, { method: 'POST', body: { reason } }).then(() => { toast('Gespeichert.'); cache.team = null; ctx.rerender({ focus: false }); }),
      });
    },
  },
};

export function invalidateOrganizations() { Object.assign(cache, { page: {}, dash: {}, tabData: {}, mine: null, invite: {}, team: null }); }
