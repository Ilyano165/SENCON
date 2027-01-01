// Gemeinden: öffentliche Gemeindeseiten, Mitteilungen, Folgen, Verwaltung (Profil, Veranstaltungen, Mitteilungen,
// Organisationen, Mitarbeitende, Verlauf), Einladung zur Mitarbeit, Bereich der Organisationen, Team-Verwaltung
// und „Vor Ort entdecken“. Alle Daten und Rechte prüft der Server (server/modules/municipalities.js);
// die Oberfläche blendet nur aus, was die Person ohnehin nicht darf.
import { S } from '../../data/store.js';
import { icon, btn, esc, field, alertBox, empty, badge, photo, viewSwitch } from '../../components/ui.js';
import { toast, openDialog, confirmDialog } from '../../components/overlay.js';
import { api, ApiError } from '../../data/api.js';
import { PHOTOS } from '../../data/seed.js';
import { numDate } from '../../data/dates.js';
import { statusBadge } from '../../components/status.js';
import { eventCard, reportDialog } from '../events/events.js';
import { offerCard } from '../organizations/offers-ui.js';
const OFFER_TYPE_LABEL = { aktion: 'Aktion', rabatt: 'Rabatt', dienstleistung: 'Dienstleistung', job: 'Stellenangebot' };
import { CATEGORY as COMMUNITY_CATEGORY } from '../communities/communities.js';
import { ORG_KIND_LABEL } from '../../data/org-kinds.js';

const enc = encodeURIComponent;
const cache = { list: null, page: {}, post: {}, dash: {}, tabData: {}, mine: null, invite: {}, org: null, team: null, discover: {}, official: {} };
const fresh = new Set();
function refresh(key, fn, ctx) {
  if (fresh.has(key)) { fresh.delete(key); return; }
  fn().then(() => { fresh.add(key); ctx.rerender({ focus: false }); });
}
const loadingBox = (t) => `<p class="muted mt-4" role="status" data-loading>${t}</p>`;
const errorBox = (msg, action = 'm-reload') => `<div class="mt-4">${alertBox('Konnte nicht geladen werden', esc(msg), 'danger')}<div class="mt-4">${btn('Noch einmal versuchen', { action, variant: 'secondary' })}</div></div>`;
const loggedIn = () => !!S().user;
const loginHref = (ziel) => `#/login?ziel=${enc(ziel)}`;
const fmtTs = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
const dateOf = (iso) => (iso ? numDate(iso.slice(0, 10)) : '');
const nl2br = (t) => esc(t).replace(/\n/g, '<br>');
export const ORG_ICON = { Unternehmen: 'building-2', Einzelhandel: 'shopping-bag', Verein: 'users', Schule: 'book-open', Kultureinrichtung: 'palette', Sporteinrichtung: 'dumbbell', Institution: 'landmark', Initiative: 'hand-heart', Kirchengemeinde: 'home', Sonstige: 'building-2' };
export { ORG_KIND_LABEL };
const COVERS = ['cafe-strasse', 'wald', 'waldbruecke', 'bibliothek', 'noten', 'farben', 'setzlinge', 'kaffee'];
const LINK_VARIANT = { requested: 'warning', invited: 'info', accepted: 'success', declined: 'danger', ended: '' };

/** Hintergrundbild der Gemeinde: hochgeladenes Titelbild, sonst Beispielbild */
function coverImg(m) {
  if (m.coverUrl) return `<img src="${esc(m.coverUrl)}" alt="" loading="lazy">`;
  return photo(m.cover || 'cafe-strasse', PHOTOS[m.cover] || '');
}
function logoImg(m, cls = 'muni-logo') {
  if (m.logo) return `<img class="${cls}" src="${esc(m.logo)}" alt="Wappen oder Logo von ${esc(m.name)}">`;
  return `<span class="${cls} muni-logo--blank" aria-hidden="true">${icon('landmark')}</span>`;
}

/** Datei als Rohdaten hochladen (nur PNG/JPEG; der Server prüft Inhalt, Typ und Größe noch einmal) */
async function upload(path, file) {
  let res;
  try { res = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type }, body: file }); }
  catch { throw new ApiError(0, { message: 'Keine Verbindung. Bitte versuchen Sie es noch einmal.' }); }
  let data = null; try { data = await res.json(); } catch { /* keine JSON-Antwort */ }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

// ================================================================ Karten
export function municipalityCard(m) {
  return `<a class="card activity-card muni-card" href="#/gemeinde/${enc(m.slug)}">
    <div class="activity-card__media">${coverImg(m)}<span class="activity-card__cat">${badge('Gemeinde', 'verified', 'landmark')}</span></div>
    <div class="activity-card__body">
      <div class="muni-card__head">${logoImg(m, 'muni-logo muni-logo--sm')}<div><h3 class="activity-card__title">${esc(m.name)}</h3>${m.region ? `<p class="small muted" style="margin:0">${esc(m.region)}</p>` : ''}</div></div>
      ${m.description ? `<p class="muted muni-card__text">${esc(m.description)}</p>` : ''}
      <div class="activity-card__meta"><span>${icon('users')}${m.followerCount} ${m.followerCount === 1 ? 'folgt' : 'folgen'}</span><span>${icon('building-2')}${m.organizationCount} ${m.organizationCount === 1 ? 'Organisation' : 'Organisationen'}</span></div>
      ${m.following ? badge(`${icon('check')}Sie folgen`, 'success') : ''}
    </div></a>`;
}
export function orgRow(o, { showMunis = false } = {}) {
  const nameHtml = o.slug ? `<a href="#/organisation/${enc(o.slug)}">${esc(o.name)}</a>` : esc(o.name);
  return `<div class="org-row">
    ${o.logo ? `<img class="org-row__logo" src="${esc(o.logo)}" alt="">` : `<span class="org-row__icon" aria-hidden="true">${icon(ORG_ICON[o.kind] || 'building-2')}</span>`}
    <div class="org-row__main"><p class="org-row__name"><strong>${nameHtml}</strong>${o.verified ? ` ${badge('geprüft', 'verified', 'badge-check')}` : ''}</p>
      <p class="small muted" style="margin:0">${esc(ORG_KIND_LABEL[o.kind] || o.kind)}${o.district ? ` · ${esc(o.district)}` : ''}${showMunis && o.municipalities?.length ? ` · ${o.municipalities.map((m) => `<a href="#/gemeinde/${enc(m.slug)}">${esc(m.name)}</a>`).join(', ')}` : ''}</p>
      ${o.description ? `<p class="small mt-2" style="margin-bottom:0">${esc(o.description)}</p>` : ''}
      ${o.upcoming ? `<p class="small mt-2" style="margin-bottom:0">${icon('calendar', 'icon--sm')}Nächster Termin: <a href="#/veranstaltung/${enc(o.upcoming.id)}">${esc(o.upcoming.title)}</a> · ${o.upcoming.date ? numDate(o.upcoming.date) : ''}</p>` : ''}
      ${o.website ? `<p class="small mt-2" style="margin-bottom:0"><a href="${esc(o.website)}" target="_blank" rel="noopener noreferrer nofollow">${icon('globe', 'icon--sm')}Website</a></p>` : ''}</div></div>`;
}
export function postCard(p, slug, { showTenant = false } = {}) {
  const s = slug || p.tenant?.slug;
  return `<a class="card post-card" href="#/gemeinde/${enc(s)}/mitteilung/${enc(p.id)}">
    <p class="post-card__meta">${icon('megaphone', 'icon--sm')}${esc(p.categoryLabel || '')}${showTenant && p.tenant ? ` · ${esc(p.tenant.name)}` : ''} · ${dateOf(p.publishedAt)}</p>
    <h3 class="post-card__title">${esc(p.title)}</h3>
    <p class="post-card__body">${esc(p.body.length > 180 ? `${p.body.slice(0, 180)} …` : p.body)}</p></a>`;
}
function communityMini(c) {
  const cat = COMMUNITY_CATEGORY[c.category];
  return `<a class="list-item" href="#/community/${enc(c.slug)}"><img class="list-item__thumb" src="assets/img/${esc(c.cover || 'kaffee')}.jpg" alt="">
    <span class="list-item__main"><span class="list-item__title">${esc(c.name)}</span><span class="list-item__sub">${cat ? `${esc(cat[0])} · ` : ''}${c.memberCount} ${c.memberCount === 1 ? 'Mitglied' : 'Mitglieder'}</span></span>${icon('chevron-right')}</a>`;
}

// ================================================================ Liste
export const list = {
  area: 'person',
  title: 'Gemeinden',
  render() {
    const head = `<div class="page">${discoverSwitch('gemeinden')}<div class="page-head"><h1>Gemeinden</h1>
      <p class="muted mt-2" style="max-width:62ch">Gemeinden und Städte auf CIRUNO: offizielle Veranstaltungen, Mitteilungen aus dem Rathaus und die Vereine, Unternehmen und Einrichtungen vor Ort.</p></div>`;
    const d = cache.list;
    if (!d) return `${head}${loadingBox('Gemeinden werden geladen …')}</div>`;
    if (d.error) return `${head}${errorBox(d.error)}</div>`;
    return `${head}
      ${d.mine.length ? `<section class="mb-6"><h2 style="font-size:1.25rem">Ihre Mitarbeit</h2><div class="card mt-4">${d.mine.map((m) => `<a class="list-item" href="#/gemeinde/${enc(m.slug)}/verwaltung">
          <span class="org-row__icon" aria-hidden="true">${icon('landmark')}</span><span class="list-item__main"><span class="list-item__title">${esc(m.name)}</span><span class="list-item__sub">${esc(m.roleLabel)} · Verwaltung öffnen</span></span>${icon('chevron-right')}</a>`).join('')}</div></section>` : ''}
      ${d.municipalities.length ? `<div class="grid-3">${d.municipalities.map(municipalityCard).join('')}</div>`
        : empty({ ic: 'landmark', title: 'Noch keine Gemeinde veröffentlicht', text: 'Sobald eine Gemeinde ihr Profil veröffentlicht, erscheint sie hier.' })}</div>`;
  },
  mount(root, p, q, ctx) {
    refresh('list', async () => { try { cache.list = await api('/api/municipalities'); } catch (e) { cache.list = { error: e.message }; } }, ctx);
  },
  actions: { 'm-reload': (el, e, ctx) => { cache.list = null; ctx.rerender({ focus: false }); } },
};

// ================================================================ Öffentliche Gemeindeseite
const PTABS = [['uebersicht', 'Übersicht'], ['veranstaltungen', 'Veranstaltungen'], ['mitteilungen', 'Mitteilungen'], ['netzwerk', 'Vor Ort']];

function followButton(m) {
  if (!m.published) return '';
  if (!loggedIn()) return btn('Anmelden und folgen', { href: loginHref(`/gemeinde/${m.slug}`), icon: 'bell' });
  if (m.me.following) return `<span class="row" style="gap:8px">${badge(`${icon('check')}Sie folgen`, 'success')}<button type="button" class="link-btn" data-action="m-unfollow">Nicht mehr folgen</button></span>`;
  return btn('Folgen', { action: 'm-follow', icon: 'bell' });
}

export const page = {
  area: 'person',
  title: (p) => cache.page[p.slug]?.municipality?.name || 'Gemeinde',
  render(params, query) {
    const back = `<a class="backlink" href="#/gemeinden">${icon('chevron-left')}Gemeinden</a>`;
    const d = cache.page[params.slug];
    if (!d) return `<div class="page">${back}<h1>Gemeinde</h1>${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `<div class="page">${back}${d.status === 404 ? empty({ ic: 'landmark', h1: true, title: 'Diese Gemeinde gibt es nicht oder sie ist noch nicht sichtbar', text: 'Gemeinden erscheinen hier, sobald sie ihr Profil veröffentlicht haben.', action: btn('Alle Gemeinden', { href: '#/gemeinden' }) }) : `<h1>Gemeinde</h1>${errorBox(d.error)}`}</div>`;
    const m = d.municipality;
    const tab = PTABS.some(([k]) => k === query.tab) ? query.tab : 'uebersicht';
    const staffBar = m.me.role ? `<div class="mb-4">${alertBox(`Sie arbeiten hier mit: ${esc(m.me.roleLabel)}`, `${m.published ? 'So sieht die Öffentlichkeit Ihre Gemeindeseite.' : 'Diese Seite ist noch nicht veröffentlicht. Nur Mitarbeitende sehen sie.'} <a href="#/gemeinde/${enc(m.slug)}/verwaltung">Zur Verwaltung</a>`, m.published ? 'info' : 'warning', 'landmark')}</div>` : '';
    const contact = `<section class="card card--pad"><h2 style="font-size:1.2rem">Kontakt</h2><dl class="facts mt-4">
        ${m.address ? `<div><dt class="fact__label">Anschrift</dt><dd class="fact__value" style="margin:0">${nl2br(m.address)}</dd></div>` : ''}
        ${m.contactEmail ? `<div><dt class="fact__label">E-Mail</dt><dd class="fact__value" style="margin:0"><a href="mailto:${esc(m.contactEmail)}">${esc(m.contactEmail)}</a></dd></div>` : ''}
        ${m.contactPhone ? `<div><dt class="fact__label">Telefon</dt><dd class="fact__value" style="margin:0">${esc(m.contactPhone)}</dd></div>` : ''}
        ${m.website ? `<div><dt class="fact__label">Offizielle Website</dt><dd class="fact__value" style="margin:0"><a href="${esc(m.website)}" target="_blank" rel="noopener noreferrer">${esc(m.website.replace(/^https:\/\//, ''))}</a></dd></div>` : ''}
      </dl><p class="small muted mt-4">Offizielle Kontaktdaten der Gemeinde. Persönliche Daten von Mitarbeitenden zeigt CIRUNO nicht.</p></section>`;
    let body = '';
    if (tab === 'uebersicht') {
      body = `<div class="grid-2" style="align-items:start">
        <div class="stack">
          <section class="card card--pad"><h2 style="font-size:1.2rem">Über ${esc(m.name)}</h2><p class="mt-2 prewrap">${esc(m.description || '')}</p></section>
          <section><div class="row row--between"><h2 style="font-size:1.2rem">Neueste Mitteilungen</h2>${d.posts.length > 2 ? `<a href="#/gemeinde/${enc(m.slug)}?tab=mitteilungen">Alle ${d.posts.length}</a>` : ''}</div>
            <div class="stack mt-4">${d.posts.length ? d.posts.slice(0, 2).map((p) => postCard(p, m.slug)).join('') : '<p class="muted">Noch keine Mitteilungen.</p>'}</div></section>
        </div>
        <div class="stack">${contact}${officialBox(m.slug)}
          <section class="card card--pad"><h2 style="font-size:1.2rem">Auf einen Blick</h2><dl class="facts mt-4">
            <div><dt class="fact__label">Folgen</dt><dd class="fact__value" style="margin:0">${m.followerCount} ${m.followerCount === 1 ? 'Person' : 'Personen'}</dd></div>
            <div><dt class="fact__label">Kommende offizielle Veranstaltungen</dt><dd class="fact__value" style="margin:0">${d.events.length}</dd></div>
            <div><dt class="fact__label">Organisationen im Netzwerk</dt><dd class="fact__value" style="margin:0">${d.organizations.length}</dd></div></dl></section>
        </div></div>
        ${d.events.length ? `<section class="mt-8"><div class="row row--between"><h2 style="font-size:1.25rem">Offizielle Veranstaltungen</h2><a href="#/gemeinde/${enc(m.slug)}?tab=veranstaltungen">Alle</a></div><div class="grid-3 mt-4">${d.events.slice(0, 3).map(eventCard).join('')}</div></section>` : ''}`;
    }
    if (tab === 'veranstaltungen') {
      body = `<section><h2 style="font-size:1.25rem">Veranstaltungen der Gemeinde</h2>
          ${d.events.length ? `<div class="grid-3 mt-4">${d.events.map(eventCard).join('')}</div>` : `<p class="muted mt-2">Gerade keine kommenden offiziellen Veranstaltungen.</p>`}</section>
        <section class="mt-8"><h2 style="font-size:1.25rem">Aus dem Netzwerk vor Ort</h2><p class="small muted mt-2">Veranstaltungen von Vereinen, Unternehmen und Einrichtungen, die mit ${esc(m.name)} verknüpft sind. Verantwortlich ist jeweils die Organisation.</p>
          ${d.networkEvents.length ? `<div class="grid-3 mt-4">${d.networkEvents.map(eventCard).join('')}</div>` : `<p class="muted mt-2">Gerade keine.</p>`}</section>`;
    }
    if (tab === 'mitteilungen') body = d.posts.length ? `<div class="stack">${d.posts.map((p) => postCard(p, m.slug)).join('')}</div>` : empty({ ic: 'megaphone', title: 'Noch keine Mitteilungen', text: 'Wenn Sie der Gemeinde folgen, erscheinen neue Mitteilungen in Ihrem Postfach.' });
    if (tab === 'netzwerk') {
      body = `<div class="grid-2" style="align-items:start">
        <section><h2 style="font-size:1.25rem">Organisationen</h2><p class="small muted mt-2">Vereine, Unternehmen und Einrichtungen, die mit der Gemeinde verknüpft sind. Die Verknüpfung gibt der Gemeinde keinen Zugriff auf deren interne Daten.</p>
          ${d.organizations.length ? `<div class="card mt-4">${d.organizations.map((o) => orgRow(o)).join('')}</div>` : '<p class="muted mt-4">Noch keine Organisationen verknüpft.</p>'}</section>
        <section><h2 style="font-size:1.25rem">Communities</h2><p class="small muted mt-2">Öffentliche Communities in ${esc(m.name)}.</p>
          ${d.communities.length ? `<div class="card mt-4">${d.communities.map(communityMini).join('')}</div>` : '<p class="muted mt-4">Noch keine öffentlichen Communities.</p>'}</section></div>`;
    }
    return `<div class="community-hero muni-hero">${coverImg(m)}</div>
      <div class="page community-head">${back}${staffBar}
        <div class="community-head__row"><div class="muni-head">${logoImg(m)}<div>
          <p class="row" style="gap:8px;flex-wrap:wrap">${badge('Offizielle Gemeindeseite', 'verified', 'badge-check')}${m.published ? '' : ` ${badge('Nicht veröffentlicht', 'warning', 'eye')}`}</p>
          <h1 class="mt-2">${esc(m.name)}</h1>${m.region ? `<p class="lead muted">${esc(m.region)}</p>` : ''}</div></div>
          <div class="community-head__action">${followButton(m)}</div></div>
        <nav class="tabs mt-6" aria-label="Bereiche der Gemeinde">${PTABS.map(([k, l]) => `<a class="tab ${tab === k ? 'is-active' : ''}" href="#/gemeinde/${enc(m.slug)}${k === 'uebersicht' ? '' : `?tab=${k}`}" ${tab === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
        <div class="mt-6">${body}</div></div>`;
  },
  mount(root, params, query, ctx) {
    refresh(`p:${params.slug}`, async () => {
      try { cache.page[params.slug] = await api(`/api/municipalities/${enc(params.slug)}`); } catch (e) { cache.page[params.slug] = { error: e.message, status: e.status }; }
      await loadOfficial(params.slug);
    }, ctx);
  },
  actions: {
    'm-reload': (el, e, ctx) => { delete cache.page[ctx.params.slug]; ctx.rerender({ focus: false }); },
    'm-follow': (el, e, ctx) => follow(ctx, true),
    'm-unfollow': (el, e, ctx) => follow(ctx, false),
  },
};
async function follow(ctx, on) {
  const slug = ctx.params.slug;
  try {
    const r = await api(`/api/municipalities/${enc(slug)}/${on ? 'follow' : 'unfollow'}`, { method: 'POST' });
    const d = cache.page[slug];
    if (d) { d.municipality.me.following = r.following; d.municipality.followerCount = r.followerCount; }
    cache.list = null; cache.mine = null;
    toast(on ? 'Sie folgen jetzt dieser Gemeinde. Neue Mitteilungen kommen in Ihr Postfach.' : 'Sie folgen der Gemeinde nicht mehr.');
    ctx.rerender({ focus: false });
  } catch (err) { toast(err.message, 'circle-alert'); }
}

/** Offizielle Gemeinde-Community: Ort für Austausch mit Einwohner/innen. Nur die Gemeinde schreibt Beiträge (Voreinstellung). */
function officialBox(slug, { admin = false } = {}) {
  const o = cache.official[slug];
  if (!o || o.error) return '';
  if (o.community) {
    const c = o.community;
    return `<section class="card card--pad"><h2 style="font-size:1.2rem">Offizielle Community</h2>
      <p class="small muted mt-2">${admin ? 'Hier veröffentlichen Sie Beiträge für Einwohner/innen. Mitglieder können kommentieren; neue Beiträge schreiben nur Sie und die Redaktion der Community.' : 'Die Gemeinde schreibt hier, Mitglieder können kommentieren und Fragen stellen.'}</p>
      <a class="list-item mt-4" href="#/community/${enc(c.slug)}?tab=beitraege"><span class="list-item__main"><span class="list-item__title">${esc(c.name)}</span><span class="list-item__sub">${c.memberCount} Mitglieder${o.community.member ? ' · Sie sind Mitglied' : ''}</span></span>${icon('chevron-right')}</a></section>`;
  }
  if (!admin || !o.canCreate) return '';
  return `<section class="card card--pad"><h2 style="font-size:1.2rem">Offizielle Community einrichten</h2>
    <p class="mt-2">Mitteilungen erreichen die Personen, die Ihrer Gemeinde folgen. In einer offiziellen Community können Einwohner/innen zusätzlich kommentieren und Fragen stellen. Sie ist öffentlich, jede Person kann beitreten, Beiträge schreiben zunächst nur Sie. Die Gemeinde-Mitarbeit erhält dadurch keine Rechte in anderen Communities.</p>
    ${o.needsPublication ? `<p class="small muted mt-2">Zuerst muss die Gemeindeseite veröffentlicht sein.</p>` : `<div class="btn-row mt-4">${btn('Offizielle Community anlegen', { action: 'm-official-create', icon: 'plus' })}</div>`}</section>`;
}
const loadOfficial = (slug) => api(`/api/municipalities/${enc(slug)}/official-community`).then((r) => { cache.official[slug] = r; }).catch((e) => { cache.official[slug] = { error: e.message }; });

// ================================================================ Einzelne Mitteilung
export const post = {
  area: 'person',
  title: (p) => cache.post[p.pid]?.post?.title || 'Mitteilung',
  render(params) {
    const back = `<a class="backlink" href="#/gemeinde/${enc(params.slug)}?tab=mitteilungen">${icon('chevron-left')}Mitteilungen</a>`;
    const d = cache.post[params.pid];
    if (!d) return `<div class="page page--narrow">${back}<h1>Mitteilung</h1>${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `<div class="page page--narrow">${back}${empty({ ic: 'megaphone', h1: true, title: 'Diese Mitteilung gibt es nicht (mehr)', text: esc(d.error), action: btn('Zur Gemeinde', { href: `#/gemeinde/${enc(params.slug)}` }) })}</div>`;
    const p = d.post;
    return `<div class="page page--narrow">${back}
      <article class="card card--pad mt-4 post-full">
        <p class="post-card__meta">${icon('megaphone', 'icon--sm')}${esc(p.categoryLabel)} · ${dateOf(p.publishedAt)}${p.status !== 'published' ? ` · ${badge(p.status === 'draft' ? 'Entwurf' : 'Archiviert', 'warning')}` : ''}</p>
        <h1 class="mt-2">${esc(p.title)}</h1>
        <p class="mt-4 prewrap" style="font-size:1.0625rem">${esc(p.body)}</p>
        ${p.event ? `<div class="mt-6">${btn(`Zur Veranstaltung: ${esc(p.event.title)}`, { href: `#/veranstaltung/${enc(p.event.id)}`, variant: 'secondary', icon: 'calendar' })}</div>` : ''}
        <p class="small muted mt-6">Offizielle Mitteilung von <a href="#/gemeinde/${enc(p.tenant.slug)}">${esc(p.tenant.name)}</a>.</p>
      </article></div>`;
  },
  mount(root, params, q, ctx) {
    refresh(`post:${params.pid}`, async () => {
      try { cache.post[params.pid] = await api(`/api/municipalities/${enc(params.slug)}/posts/${enc(params.pid)}`); } catch (e) { cache.post[params.pid] = { error: e.message }; }
    }, ctx);
  },
};

// ================================================================ Verwaltung
const ATABS = [['uebersicht', 'Übersicht', 'home', 'editor'], ['profil', 'Profil', 'landmark', 'owner'], ['veranstaltungen', 'Veranstaltungen', 'calendar', 'editor'], ['mitteilungen', 'Mitteilungen', 'megaphone', 'editor'],
  ['organisationen', 'Organisationen', 'building-2', 'admin'], ['mitarbeitende', 'Mitarbeitende', 'users', 'admin'], ['verlauf', 'Verlauf', 'list', 'admin']];
const RANK = { editor: 1, admin: 2, owner: 3 };
const form = { profile: { errors: {}, values: null }, post: { errors: {}, values: null, editing: null } };

function kpi(label, value, sub = '', href = '') {
  const inner = `<p class="kpi__label">${label}</p><p class="kpi__value">${value}</p>${sub ? `<p class="kpi__target">${sub}</p>` : ''}`;
  return href ? `<a class="card kpi kpi--link" href="${href}">${inner}</a>` : `<div class="card kpi">${inner}</div>`;
}
const checkList = (checks) => `<ul class="check-list check-list--warn mt-2">${Object.values(checks).map((t) => `<li>${icon('circle-alert', 'icon--sm')}${esc(t)}</li>`).join('')}</ul>`;

function adminOverview(d, base) {
  const s = d.stats;
  const unpublished = d.municipality.publication !== 'published';
  return `<div class="stack-lg">
    ${unpublished ? `<section class="card card--pad">${alertBox('Ihre Gemeindeseite ist noch nicht veröffentlicht', 'Niemand außer den Mitarbeitenden sieht sie. Mitteilungen lassen sich erst nach der Veröffentlichung verteilen.', 'warning', 'eye')}
      ${Object.keys(d.checks).length ? `<p class="mt-4" style="margin-bottom:0"><strong>Es fehlt noch:</strong></p>${checkList(d.checks)}` : '<p class="mt-4">Das Profil ist vollständig.</p>'}
      ${d.can.profile ? `<div class="mt-4">${btn(Object.keys(d.checks).length ? 'Profil vervollständigen' : 'Profil prüfen und veröffentlichen', { href: `${base}?tab=profil`, icon: 'arrow-right' })}</div>` : '<p class="small muted mt-2">Veröffentlichen kann die Inhaberin oder der Inhaber.</p>'}</section>` : ''}
    <section><h2 class="sr-only">Kennzahlen</h2><div class="kpi-grid kpi-grid--muni">
      ${kpi('Folgen der Gemeinde', s.followers, 'Nur die Anzahl, keine Namen')}
      ${kpi('Veröffentlichte Veranstaltungen', s.eventsPublished, `${s.eventsDraft} Entwürfe · ${s.eventsInReview} in Prüfung`, `${base}?tab=veranstaltungen`)}
      ${kpi('Organisationen im Netzwerk', s.organizations, `${s.invited} eingeladen`, d.can.organizations ? `${base}?tab=organisationen` : '')}
      ${kpi('Offene Anfragen', s.requests, s.requests ? 'Bitte prüfen' : 'Keine offenen', d.can.organizations ? `${base}?tab=organisationen` : '')}
      ${kpi('Mitteilungen', s.posts, `${s.postDrafts} Entwürfe`, `${base}?tab=mitteilungen`)}
    </div></section>
    <div class="grid-2" style="align-items:start">
      <section class="card card--pad"><h2 style="font-size:1.2rem">Benachrichtigungen</h2>
        ${d.notifications.length ? `<ul class="plain-list mt-4">${d.notifications.map((n) => `<li class="request-row"><div><strong>${esc(n.title)}</strong>${n.read ? '' : ` ${badge('neu', 'info')}`}<p class="small muted" style="margin:4px 0 0">${fmtTs(n.at)}</p></div>${n.link ? `<a class="btn btn--sm btn--secondary" href="${esc(n.link)}">Öffnen</a>` : ''}</li>`).join('')}</ul>` : '<p class="muted mt-2">Keine aktuellen Benachrichtigungen.</p>'}
        <p class="small mt-4"><a href="#/postfach">Zum Postfach</a></p></section>
      <section class="card card--pad"><h2 style="font-size:1.2rem">Letzte Aktivitäten</h2>
        ${d.activity.length ? `<ol class="history mt-4">${d.activity.map(histItem).join('')}</ol>` : '<p class="muted mt-2">Noch keine.</p>'}
        ${d.can.organizations ? `<p class="small mt-4"><a href="${base}?tab=verlauf">Vollständiger Verlauf</a></p>` : ''}</section>
    </div></div>`;
}
const histItem = (l) => `<li class="history__item"><p class="history__title"><strong>${esc(l.label)}</strong></p><p class="history__reason small">${esc(l.actor || '–')}${l.role ? ` (${esc(l.role)})` : ''} · ${fmtTs(l.at)}${l.detail ? ` · ${esc(l.detail)}` : ''}</p></li>`;

function profileTab(d, td) {
  if (!td) return loadingBox('Profil wird geladen …');
  if (td.error) return errorBox(td.error, 'm-tab-reload');
  const p = form.profile.values || td.profile; const e = form.profile.errors;
  const pub = td.profile.publication === 'published';
  return `<div class="stack-lg">
    <section class="card card--pad"><div class="row row--between" style="gap:12px;flex-wrap:wrap"><div><h2 style="font-size:1.2rem">Veröffentlichung</h2>
        <p class="muted mt-2" style="margin-bottom:0">${pub ? `Veröffentlicht seit ${dateOf(td.profile.publishedAt)}. Die Seite ist für alle sichtbar.` : 'Noch nicht veröffentlicht. Nur Mitarbeitende sehen die Seite.'}</p></div>
      ${pub ? btn('Veröffentlichung zurücknehmen', { action: 'm-unpublish', variant: 'secondary', icon: 'eye' }) : btn('Jetzt veröffentlichen', { action: 'm-publish', icon: 'check', disabled: Object.keys(td.checks).length > 0 })}</div>
      ${!pub && Object.keys(td.checks).length ? `<div class="mt-4">${alertBox('Vor dem Veröffentlichen fehlt noch', checkList(td.checks), 'warning')}</div>` : ''}
      <p class="small muted mt-4"><a href="#/gemeinde/${enc(td.profile.slug)}">Seite ansehen, wie sie andere sehen</a></p></section>

    <section class="card card--pad"><h2 style="font-size:1.2rem">Wappen oder Logo und Titelbild</h2>
      <p class="muted mt-2">PNG oder JPEG, höchstens 2 MB. Ortsangaben und Kameradaten (EXIF) entfernt CIRUNO beim Hochladen.</p>
      <div class="media-edit mt-4">
        <div class="media-edit__item"><p class="field__label">Logo</p>${logoImg({ ...td.profile, logo: td.profile.logo }, 'muni-logo muni-logo--lg')}
          <div class="btn-row mt-2"><label class="btn btn--secondary btn--sm file-btn">${icon('upload')}<span>Logo hochladen</span><input type="file" accept="image/png,image/jpeg" data-change="m-upload" data-purpose="logo" class="sr-only"></label>
          ${td.profile.logo ? btn('Entfernen', { action: 'm-media-remove', size: 'sm', variant: 'ghost', attrs: 'data-purpose="logo"' }) : ''}</div></div>
        <div class="media-edit__item media-edit__item--wide"><p class="field__label">Titelbild</p><div class="media-edit__cover">${coverImg(td.profile)}</div>
          <div class="btn-row mt-2"><label class="btn btn--secondary btn--sm file-btn">${icon('upload')}<span>Titelbild hochladen</span><input type="file" accept="image/png,image/jpeg" data-change="m-upload" data-purpose="cover" class="sr-only"></label>
          ${td.profile.coverUrl ? btn('Eigenes Bild entfernen', { action: 'm-media-remove', size: 'sm', variant: 'ghost', attrs: 'data-purpose="cover"' }) : ''}</div></div>
      </div>
      <p class="small muted mt-4" data-upload-status role="status"></p></section>

    <form class="card card--pad" data-submit="m-profile" novalidate><h2 style="font-size:1.2rem">Angaben</h2>
      ${Object.keys(e).length ? `<div class="mt-4">${alertBox('Bitte prüfen Sie die markierten Angaben', '', 'danger')}</div>` : ''}
      <div class="mt-4">${field({ id: 'name', label: 'Name der Gemeinde', value: p.name, error: e.name, attrs: 'maxlength="80" autocomplete="organization"' })}
      ${field({ id: 'region', label: 'Region oder Landkreis', optional: true, value: p.region || '', error: e.region, attrs: 'maxlength="80"' })}
      ${field({ id: 'description', label: 'Beschreibung', textarea: true, rows: 5, value: p.description || '', error: e.description, hint: 'Was macht die Gemeinde aus? Mindestens zwei Sätze.', attrs: 'maxlength="3000"' })}
      ${field({ id: 'address', label: 'Anschrift mit Postleitzahl', value: p.address || '', error: e.address, hint: 'Die offizielle Anschrift, z. B. das Rathaus.', attrs: 'maxlength="200"' })}
      <div class="inline-fields">${field({ id: 'contactEmail', label: 'Offizielle E-Mail', type: 'email', optional: true, value: p.contactEmail || '', error: e.contactEmail, attrs: 'maxlength="120"' })}
        ${field({ id: 'contactPhone', label: 'Offizielle Telefonnummer', type: 'tel', optional: true, value: p.contactPhone || '', error: e.contactPhone, attrs: 'maxlength="40"' })}</div>
      <p class="small muted">Bitte nur zentrale Kontaktdaten der Verwaltung, keine persönlichen Nummern oder Adressen von Mitarbeitenden.</p>
      ${field({ id: 'website', label: 'Offizielle Website', type: 'url', optional: true, value: p.website || '', error: e.website, hint: 'Mit https://', attrs: 'maxlength="200" inputmode="url"' })}
      <fieldset class="field"><legend class="field__label">Beispielbild, wenn kein eigenes Titelbild hochgeladen ist</legend>
        <div class="choice-grid choice-grid--4">${COVERS.map((c) => `<label class="interest"><input type="radio" name="cover" value="${c}" ${(p.cover || 'cafe-strasse') === c ? 'checked' : ''}><span style="padding:0;overflow:hidden;min-height:0">${photo(c, PHOTOS[c]).replace('<img', '<img style="width:100%;aspect-ratio:4/3;object-fit:cover"')}</span></label>`).join('')}</div></fieldset>
      <div class="mt-4">${btn('Änderungen speichern', { type: 'submit', icon: 'check' })}</div></div></form>
  </div>`;
}

function eventsTab(d, td, base) {
  if (!td) return loadingBox('Veranstaltungen werden geladen …');
  if (td.error) return errorBox(td.error, 'm-tab-reload');
  const full = d.can.publishEvents;
  const intro = `<div class="row row--between mb-4" style="gap:12px;flex-wrap:wrap"><p class="muted" style="margin:0;max-width:60ch">${full ? 'Offizielle Veranstaltungen der Gemeinde. Öffentliche Veranstaltungen prüft das CIRUNO-Team, bevor sie erscheinen.' : 'Als Redaktion bereiten Sie Entwürfe vor. Einreichen, Ändern veröffentlichter Termine und Teilnehmerlisten sind der Verwaltung vorbehalten.'}</p>
    ${td.providerId ? btn('Veranstaltung anlegen', { href: `#/veranstaltungen/neu?veranstalter=${enc(td.providerId)}`, icon: 'plus' }) : ''}</div>`;
  if (!td.events.length) return intro + empty({ ic: 'calendar', title: 'Noch keine Veranstaltungen', text: 'Legen Sie die erste offizielle Veranstaltung an, zum Beispiel ein Stadtfest oder eine Bürgerversammlung.' });
  return intro + `<div class="card">${td.events.map((e) => `<a class="list-item" href="#/veranstaltungen/verwalten/${enc(e.id)}">
      <img class="list-item__thumb" src="assets/img/${esc(e.cover || 'kaffee')}.jpg" alt="">
      <span class="list-item__main"><span class="list-item__title">${esc(e.title || 'Ohne Titel')}</span>
        <span class="list-item__sub">${e.date ? dateOf(e.date) : 'Termin offen'}${e.start ? `, ${esc(e.start)} Uhr` : ''} · ${e.seats ? `${e.seatsTaken} von ${e.seats} Plätzen` : `${e.bookings} Anmeldungen`}${e.community ? ` · Community: ${esc(e.community.name)}` : ''}</span></span>
      ${statusBadge(e.status)}${icon('chevron-right')}</a>`).join('')}</div>`;
}

function postsTab(d, td) {
  if (!td) return loadingBox('Mitteilungen werden geladen …');
  if (td.error) return errorBox(td.error, 'm-tab-reload');
  const f = form.post; const v = f.values || { title: '', body: '', category: '', eventId: '' }; const e = f.errors;
  const editing = f.editing && td.posts.find((p) => p.id === f.editing);
  const canEditPublished = d.can.publishPosts;
  const formHtml = `<form class="card card--pad" data-submit="m-post" novalidate id="post-form"><h2 style="font-size:1.2rem">${editing ? 'Mitteilung bearbeiten' : 'Neue Mitteilung'}</h2>
    ${Object.keys(e).length ? `<div class="mt-4">${alertBox('Bitte prüfen Sie die markierten Angaben', '', 'danger')}</div>` : ''}
    <div class="mt-4"><div class="field ${e.category ? 'field--error' : ''}"><label class="field__label" for="category">Art der Mitteilung</label>
      <select class="select" id="category" name="category" ${e.category ? 'aria-invalid="true"' : ''}><option value="">Bitte wählen</option>${Object.entries(td.categories).map(([k, l]) => `<option value="${k}" ${v.category === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      ${e.category ? `<p class="field__error">${icon('circle-alert')}<span>${esc(e.category)}</span></p>` : ''}</div>
    ${field({ id: 'title', label: 'Titel', value: v.title, error: e.title, attrs: 'maxlength="120"' })}
    ${field({ id: 'body', label: 'Text', textarea: true, rows: 6, value: v.body, error: e.body, hint: 'Keine Links zu Bezahlseiten, keine Kontonummern.', attrs: 'maxlength="4000"' })}
    ${td.linkableEvents.length ? `<div class="field"><label class="field__label" for="eventId">Zugehörige Veranstaltung <span class="field__optional">(freiwillig)</span></label>
      <select class="select" id="eventId" name="eventId"><option value="">Keine</option>${td.linkableEvents.map((x) => `<option value="${esc(x.id)}" ${v.eventId === x.id ? 'selected' : ''}>${esc(x.title)}${x.date ? ` (${dateOf(x.date)})` : ''}</option>`).join('')}</select>
      ${e.eventId ? `<p class="field__error">${icon('circle-alert')}<span>${esc(e.eventId)}</span></p>` : ''}</div>` : ''}
    <div class="btn-row mt-4">${btn(editing ? 'Änderungen speichern' : 'Als Entwurf speichern', { type: 'submit', icon: 'check' })}${editing ? btn('Abbrechen', { action: 'm-post-cancel', variant: 'secondary' }) : ''}</div>
    <p class="small muted mt-2">${d.can.publishPosts ? 'Nach dem Speichern veröffentlichen Sie den Entwurf. Dann erhalten alle, die der Gemeinde folgen, eine Nachricht im Postfach.' : 'Veröffentlichen kann die Verwaltung der Gemeinde.'}</p></div></form>`;
  const rows = td.posts.map((p) => `<div class="request-row"><div style="min-width:0;flex:1">
      <p style="margin:0"><strong>${esc(p.title)}</strong> ${badge(p.status === 'draft' ? 'Entwurf' : p.status === 'published' ? 'Veröffentlicht' : 'Archiviert', p.status === 'published' ? 'success' : p.status === 'draft' ? 'warning' : '')}</p>
      <p class="small muted" style="margin:4px 0 0">${esc(p.categoryLabel)} · ${p.publishedAt ? `veröffentlicht ${fmtTs(p.publishedAt)}${p.notified ? ' · an Folgende verteilt' : ''}` : `zuletzt bearbeitet ${fmtTs(p.updatedAt)}`} · ${esc(p.author || '')}</p></div>
    <div class="btn-row">${p.status === 'published' ? btn('Ansehen', { href: `#/gemeinde/${enc(d.municipality.slug)}/mitteilung/${enc(p.id)}`, size: 'sm', variant: 'ghost' }) : ''}
      ${p.status === 'draft' || (p.status === 'published' && canEditPublished) ? btn('Bearbeiten', { action: 'm-post-edit', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(p.id)}"` }) : ''}
      ${p.status === 'draft' && d.can.publishPosts ? btn('Veröffentlichen', { action: 'm-post-publish', size: 'sm', attrs: `data-id="${esc(p.id)}"` }) : ''}
      ${p.status !== 'archived' && d.can.publishPosts ? btn('Archivieren', { action: 'm-post-archive', size: 'sm', variant: 'ghost', attrs: `data-id="${esc(p.id)}"` }) : ''}</div></div>`).join('');
  return `<div class="grid-2 grid-2--wide-left" style="align-items:start">
    <section class="card card--pad"><h2 style="font-size:1.2rem">Alle Mitteilungen</h2>${td.posts.length ? `<div class="mt-2">${rows}</div>` : '<p class="muted mt-2">Noch keine Mitteilungen.</p>'}</section>
    ${formHtml}</div>`;
}

function orgsTab(d, td) {
  if (!td) return loadingBox('Organisationen werden geladen …');
  if (td.error) return errorBox(td.error, 'm-tab-reload');
  const by = (s) => td.links.filter((l) => l.status === s);
  const row = (l, actions) => `<div class="request-row"><div style="flex:1;min-width:0">${orgRow(l.organization)}${l.message ? `<p class="small mt-2" style="margin-bottom:0">Nachricht: „${esc(l.message)}“</p>` : ''}<p class="small muted" style="margin:4px 0 0">${badge(esc(l.statusLabel), LINK_VARIANT[l.status])} · seit ${dateOf(l.updatedAt)}${l.reason ? ` · Begründung: „${esc(l.reason)}“` : ''}</p></div><div class="btn-row">${actions}</div></div>`;
  const act = (l, a, label, variant = '') => btn(label, { action: 'm-link', size: 'sm', variant, attrs: `data-id="${esc(l.id)}" data-link-action="${a}" data-name="${esc(l.organization?.name || '')}"` });
  const section = (title, items, actions, emptyText) => `<section class="card card--pad"><h2 style="font-size:1.2rem">${title} (${items.length})</h2>${items.length ? `<div class="mt-2">${items.map((l) => row(l, actions(l))).join('')}</div>` : `<p class="muted mt-2">${emptyText}</p>`}</section>`;
  const search = td.search;
  return `<div class="stack-lg">
    ${section('Anfragen von Organisationen', by('requested'), (l) => act(l, 'accept', 'Annehmen') + act(l, 'decline', 'Ablehnen', 'secondary'), 'Keine offenen Anfragen.')}
    ${section('Verknüpfte Organisationen', by('accepted'), (l) => act(l, 'end', 'Verknüpfung beenden', 'ghost'), 'Noch keine. Laden Sie Vereine, Unternehmen und Einrichtungen ein.')}
    ${section('Eingeladen, noch nicht beantwortet', by('invited'), (l) => act(l, 'withdraw', 'Einladung zurückziehen', 'ghost'), 'Keine offenen Einladungen.')}
    <section class="card card--pad"><h2 style="font-size:1.2rem">Organisation einladen</h2>
      <p class="muted mt-2">Eingeladen werden können geprüfte Organisationen auf CIRUNO. Die Verknüpfung zeigt die Organisation auf Ihrer Gemeindeseite. Sie gibt der Gemeinde keine Verwaltungsrechte und keinen Zugriff auf interne Daten der Organisation.</p>
      <form class="search-row mt-4" data-submit="m-org-search" role="search"><label class="sr-only" for="oq">Organisationen suchen</label>
        <input class="input" id="oq" name="q" type="search" value="${esc(search?.q || '')}" placeholder="Name, Art oder Stadtteil">${btn('Suchen', { type: 'submit', variant: 'secondary', icon: 'search' })}</form>
      ${search ? search.loading ? loadingBox('Suche …') : search.error ? alertBox('Fehler', esc(search.error), 'danger') : search.organizations.length ? `<div class="mt-4">${search.organizations.map((o) => `<div class="request-row"><div style="flex:1;min-width:0">${orgRow(o)}</div><div>${o.linked ? badge('bereits verbunden oder angefragt', '') : btn('Einladen', { action: 'm-org-invite', size: 'sm', attrs: `data-id="${esc(o.id)}" data-name="${esc(o.name)}"` })}</div></div>`).join('')}</div>` : '<p class="muted mt-4">Keine passende geprüfte Organisation gefunden.</p>' : ''}
    </section>
    ${td.links.some((l) => ['declined', 'ended'].includes(l.status)) ? `<details class="card card--pad"><summary><strong>Frühere Verknüpfungen und Ablehnungen</strong></summary><div class="mt-2">${td.links.filter((l) => ['declined', 'ended'].includes(l.status)).map((l) => row(l, '')).join('')}</div></details>` : ''}
  </div>`;
}

function staffTab(d, td) {
  if (!td) return loadingBox('Mitarbeitende werden geladen …');
  if (td.error) return errorBox(td.error, 'm-tab-reload');
  const owner = d.role === 'owner';
  const roleSel = (s) => `<label class="sr-only" for="role-${esc(s.id)}">Rolle von ${esc(s.name)}</label><select class="select select--sm" id="role-${esc(s.id)}" data-change="m-staff-role" data-uid="${esc(s.id)}">${Object.entries(td.roles).map(([k, l]) => `<option value="${k}" ${s.role === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div class="stack-lg">
    <section class="card card--pad"><h2 style="font-size:1.2rem">Wer hier mitarbeitet</h2>
      <dl class="role-help mt-2"><div><dt>Inhaber/in</dt><dd>alles, auch Profil, Veröffentlichung und Mitarbeitende</dd></div><div><dt>Verwaltung</dt><dd>Veranstaltungen, Mitteilungen veröffentlichen, Organisationen, Verlauf</dd></div><div><dt>Redaktion</dt><dd>Mitteilungen schreiben, Veranstaltungen als Entwurf vorbereiten</dd></div></dl>
      <div class="mt-4">${td.staff.map((s) => `<div class="member-row"><span class="avatar avatar--sm" aria-hidden="true">${esc((s.name || '?')[0])}</span>
        <span class="member-row__main"><strong>${esc(s.name)}</strong>${s.me ? ' <span class="muted">(Sie)</span>' : ''}<span class="small muted">seit ${dateOf(s.since)}</span></span>
        ${owner && !s.me ? `<span class="member-row__actions">${roleSel(s)}${btn('Entfernen', { action: 'm-staff-remove', size: 'sm', variant: 'secondary', attrs: `data-uid="${esc(s.id)}" data-name="${esc(s.name)}"` })}</span>` : badge(esc(s.roleLabel), s.role === 'owner' ? 'verified' : 'info')}
        ${s.me ? `<button type="button" class="link-btn small" data-action="m-staff-leave" data-uid="${esc(s.id)}">Mitarbeit beenden</button>` : ''}</div>`).join('')}</div>
      <p class="small muted mt-4">Hier stehen nur Anzeigenamen. E-Mail-Adressen und Telefonnummern der Mitarbeitenden zeigt CIRUNO nicht an.</p></section>
    ${owner ? `<section class="card card--pad"><h2 style="font-size:1.2rem">Zur Mitarbeit einladen</h2>
      <p class="muted mt-2">Der Link gilt 7 Tage, nur einmal und wird nur jetzt angezeigt. Geben Sie ihn persönlich weiter, z. B. über Ihr dienstliches E-Mail-Postfach. CIRUNO verschickt in dieser Version nichts.</p>
      <form class="mt-4" data-submit="m-staff-invite" novalidate><div class="inline-fields">
        <div class="field"><label class="field__label" for="irole">Rolle</label><select class="select" id="irole" name="role">${Object.entries(td.roles).reverse().map(([k, l]) => `<option value="${k}" ${k === 'editor' ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        ${field({ id: 'label', label: 'Notiz für Sie', optional: true, hint: 'z. B. „Pressestelle“', attrs: 'maxlength="60"' })}</div>
        ${btn('Einladungslink erstellen', { type: 'submit', icon: 'plus' })}</form>
      ${td.invites.length ? `<h3 class="form-subhead mt-6">Bisherige Einladungslinks</h3><ul class="plain-list">${td.invites.map((i) => `<li class="request-row"><div><strong>${esc(i.roleLabel)}</strong>${i.label ? ` · ${esc(i.label)}` : ''}<p class="small muted" style="margin:4px 0 0">${i.used ? `angenommen von ${esc(i.usedBy || '–')}` : i.revoked ? 'widerrufen' : i.expired ? 'abgelaufen' : `gültig bis ${fmtTs(i.expiresAt)}`}</p></div>
        ${!i.used && !i.revoked && !i.expired ? btn('Widerrufen', { action: 'm-invite-revoke', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(i.id)}"` }) : ''}</li>`).join('')}</ul>` : ''}</section>` : ''}
  </div>`;
}

function logTab(td) {
  if (!td) return loadingBox('Verlauf wird geladen …');
  if (td.error) return errorBox(td.error, 'm-tab-reload');
  return `<section class="card card--pad"><h2 style="font-size:1.2rem">Verlauf</h2><p class="small muted mt-2">Alle Verwaltungsaktionen dieser Gemeinde. Einträge lassen sich nicht ändern oder löschen.</p>
    ${td.log.length ? `<ol class="history mt-4">${td.log.map(histItem).join('')}</ol>` : '<p class="muted mt-4">Noch keine Einträge.</p>'}</section>`;
}

const TAB_LOADERS = {
  profil: (slug) => api(`/api/municipalities/${enc(slug)}/profile`),
  veranstaltungen: (slug) => api(`/api/municipalities/${enc(slug)}/events`),
  mitteilungen: (slug) => api(`/api/municipalities/${enc(slug)}/posts`),
  organisationen: (slug) => api(`/api/municipalities/${enc(slug)}/organizations`),
  mitarbeitende: (slug) => api(`/api/municipalities/${enc(slug)}/staff`),
  verlauf: (slug) => api(`/api/municipalities/${enc(slug)}/log`),
};
const tabKey = (slug, tab) => `${slug}:${tab}`;
function reloadTab(ctx, tab) { const slug = ctx.params.slug; delete cache.tabData[tabKey(slug, tab || ctx.query.tab)]; delete cache.dash[slug]; cache.page = {}; cache.list = null; ctx.rerender({ focus: false }); }

export const admin = {
  area: 'person',
  title: (p) => `Verwaltung ${cache.dash[p.slug]?.municipality?.name || ''}`.trim(),
  render(params, query) {
    const slug = params.slug;
    const d = cache.dash[slug];
    const back = `<a class="backlink" href="#/gemeinde/${enc(slug)}">${icon('chevron-left')}Zur Gemeindeseite</a>`;
    if (!loggedIn()) return `<div class="page">${empty({ ic: 'lock', h1: true, title: 'Bitte melden Sie sich an', text: 'Die Gemeindeverwaltung ist nur für Mitarbeitende der Gemeinde.', action: btn('Anmelden', { href: loginHref(`/gemeinde/${slug}/verwaltung`) }) })}</div>`;
    if (!d) return `<div class="page">${back}<h1>Gemeindeverwaltung</h1>${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `<div class="page">${back}${d.status === 404 || d.status === 403 ? empty({ ic: 'lock', h1: true, title: 'Kein Zugang', text: 'Diese Verwaltung gibt es nicht oder Sie arbeiten dort nicht mit. Zugang erhalten Sie nur über einen Einladungslink der Gemeinde.', action: btn('Zu den Gemeinden', { href: '#/gemeinden' }) }) : `<h1>Gemeindeverwaltung</h1>${errorBox(d.error)}`}</div>`;
    const tabs = ATABS.filter(([, , , min]) => RANK[d.role] >= RANK[min]);
    const tab = tabs.some(([k]) => k === query.tab) ? query.tab : 'uebersicht';
    const base = `#/gemeinde/${enc(slug)}/verwaltung`;
    const td = cache.tabData[tabKey(slug, tab)];
    let body = '';
    if (tab === 'uebersicht') body = adminOverview(d, base);
    if (tab === 'profil') body = profileTab(d, td);
    if (tab === 'veranstaltungen') body = eventsTab(d, td, base);
    if (tab === 'mitteilungen') body = `${officialBox(params.slug, { admin: true }) ? `<div class="mb-6">${officialBox(params.slug, { admin: true })}</div>` : ''}${postsTab(d, td)}`;
    if (tab === 'organisationen') body = orgsTab(d, td);
    if (tab === 'mitarbeitende') body = staffTab(d, td);
    if (tab === 'verlauf') body = logTab(td);
    const m = d.municipality;
    return `<div class="page">${back}
      <div class="page-head muni-admin-head"><div class="muni-head">${logoImg({ ...m }, 'muni-logo muni-logo--sm')}<div>
        <p class="eyebrow" style="margin:0">Gemeindeverwaltung</p><h1 style="margin:0">${esc(m.name)}</h1>
        <p class="row mt-2" style="gap:8px;flex-wrap:wrap">${badge(`Ihre Rolle: ${esc(d.roleLabel)}`, 'info', 'user')}${m.publication === 'published' ? badge('Veröffentlicht', 'success', 'eye') : badge('Nicht veröffentlicht', 'warning', 'eye')}${m.status !== 'active' ? badge('Vom Team pausiert', 'danger') : ''}</p></div></div></div>
      <nav class="tabs" aria-label="Bereiche der Verwaltung">${tabs.map(([k, l, ic]) => `<a class="tab ${tab === k ? 'is-active' : ''}" href="${base}${k === 'uebersicht' ? '' : `?tab=${k}`}" ${tab === k ? 'aria-current="page"' : ''}>${l}${k === 'organisationen' && d.stats.requests ? ` <span class="nav-count">${d.stats.requests}</span>` : ''}</a>`).join('')}</nav>
      <div class="mt-6">${body}</div></div>`;
  },
  mount(root, params, query, ctx) {
    if (!loggedIn()) return;
    const slug = params.slug;
    const tab = query.tab || 'uebersicht';
    refresh(`a:${slug}:${tab}`, async () => {
      try { cache.dash[slug] = await api(`/api/municipalities/${enc(slug)}/dashboard`); } catch (e) { cache.dash[slug] = { error: e.message, status: e.status }; return; }
      if (tab === 'mitteilungen') await loadOfficial(slug);
      const loader = TAB_LOADERS[tab];
      if (loader) { try { cache.tabData[tabKey(slug, tab)] = { ...(await loader(slug)), search: cache.tabData[tabKey(slug, tab)]?.search }; } catch (e) { cache.tabData[tabKey(slug, tab)] = { error: e.message }; } }
    }, ctx);
  },
  actions: {
    'm-reload': (el, e, ctx) => { delete cache.dash[ctx.params.slug]; ctx.rerender({ focus: false }); },
    'm-tab-reload': (el, e, ctx) => reloadTab(ctx),
    async 'm-official-create'(el, e, ctx) {
      const slug = ctx.params.slug;
      try {
        const r = await api(`/api/municipalities/${enc(slug)}/official-community`, { method: 'POST' });
        toast('Offizielle Community angelegt.');
        ctx.go(`#/community/${enc(r.community.slug)}?tab=beitraege`);
      } catch (err) { toast(err.message, 'circle-alert'); await loadOfficial(slug); ctx.rerender({ focus: false }); }
    },
    async 'm-publish'(el, e, ctx) {
      if (!(await confirmDialog({ title: 'Gemeindeseite veröffentlichen?', text: 'Die Seite wird für alle sichtbar: Beschreibung, offizielle Kontaktdaten, Mitteilungen, Veranstaltungen und verknüpfte Organisationen.', confirm: 'Veröffentlichen' }))) return;
      try { await api(`/api/municipalities/${enc(ctx.params.slug)}/publish`, { method: 'POST' }); toast('Die Gemeindeseite ist veröffentlicht.'); reloadTab(ctx); }
      catch (err) { toast(err.message, 'circle-alert'); reloadTab(ctx); }
    },
    async 'm-unpublish'(el, e, ctx) {
      if (!(await confirmDialog({ title: 'Veröffentlichung zurücknehmen?', text: 'Die Gemeindeseite und ihre Mitteilungen sind dann nicht mehr öffentlich sichtbar. Wer folgt, folgt weiterhin; Veranstaltungen bleiben unverändert.', confirm: 'Zurücknehmen', danger: true }))) return;
      try { await api(`/api/municipalities/${enc(ctx.params.slug)}/unpublish`, { method: 'POST' }); toast('Die Seite ist nicht mehr öffentlich.'); reloadTab(ctx); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
    async 'm-upload'(el, e, ctx) {
      const file = el.files?.[0]; if (!file) return;
      const status = document.querySelector('[data-upload-status]');
      if (!['image/png', 'image/jpeg'].includes(file.type)) { toast('Bitte nur PNG- oder JPEG-Bilder.', 'circle-alert'); el.value = ''; return; }
      if (file.size > 2 * 1024 * 1024) { toast('Das Bild ist größer als 2 MB. Bitte verkleinern Sie es.', 'circle-alert'); el.value = ''; return; }
      if (status) status.textContent = 'Bild wird hochgeladen und geprüft …';
      try { await upload(`/api/municipalities/${enc(ctx.params.slug)}/media/${el.dataset.purpose}`, file); toast(el.dataset.purpose === 'logo' ? 'Logo gespeichert.' : 'Titelbild gespeichert.'); reloadTab(ctx); }
      catch (err) { if (status) status.textContent = ''; toast(err.message, 'circle-alert'); el.value = ''; }
    },
    async 'm-media-remove'(el, e, ctx) {
      try { await api(`/api/municipalities/${enc(ctx.params.slug)}/media/${el.dataset.purpose}/remove`, { method: 'POST' }); toast('Bild entfernt.'); reloadTab(ctx); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
    'm-post-edit': (el, e, ctx) => {
      const td = cache.tabData[tabKey(ctx.params.slug, 'mitteilungen')];
      const p = td.posts.find((x) => x.id === el.dataset.id);
      Object.assign(form.post, { editing: p.id, errors: {}, values: { title: p.title, body: p.body, category: p.category, eventId: p.event?.id || '' } });
      ctx.rerender({ focus: false });
      document.getElementById('post-form')?.scrollIntoView({ block: 'start' });
      document.getElementById('title')?.focus();
    },
    'm-post-cancel': (el, e, ctx) => { Object.assign(form.post, { editing: null, errors: {}, values: null }); ctx.rerender({ focus: false }); },
    async 'm-post-publish'(el, e, ctx) {
      const d = cache.dash[ctx.params.slug];
      if (!(await confirmDialog({ title: 'Mitteilung veröffentlichen?', text: `Die Mitteilung erscheint auf der Gemeindeseite. ${d.stats.followers} ${d.stats.followers === 1 ? 'Person, die' : 'Personen, die'} der Gemeinde ${d.stats.followers === 1 ? 'folgt, erhält' : 'folgen, erhalten'} eine Nachricht im CIRUNO-Postfach. Es werden keine E-Mails verschickt.`, confirm: 'Veröffentlichen' }))) return;
      try { const r = await api(`/api/municipalities/${enc(ctx.params.slug)}/posts/${enc(el.dataset.id)}/publish`, { method: 'POST' }); toast(`Veröffentlicht. ${r.notified} ${r.notified === 1 ? 'Person wurde' : 'Personen wurden'} benachrichtigt.`); reloadTab(ctx); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
    async 'm-post-archive'(el, e, ctx) {
      if (!(await confirmDialog({ title: 'Mitteilung archivieren?', text: 'Sie verschwindet von der Gemeindeseite. Bereits zugestellte Postfach-Nachrichten bleiben bei den Empfängern.', confirm: 'Archivieren', danger: true }))) return;
      try { await api(`/api/municipalities/${enc(ctx.params.slug)}/posts/${enc(el.dataset.id)}/archive`, { method: 'POST' }); toast('Archiviert.'); reloadTab(ctx); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
    async 'm-link'(el, e, ctx) {
      const a = el.dataset.linkAction; const nm = el.dataset.name;
      const texts = { accept: ['Verknüpfung annehmen?', `${nm} erscheint dann auf Ihrer Gemeindeseite. Die Gemeinde erhält keinen Zugriff auf interne Daten der Organisation.`, 'Annehmen', false],
        decline: ['Anfrage ablehnen?', `Die Organisation ${nm} erhält eine Nachricht mit Ihrer Begründung.`, 'Ablehnen', true],
        withdraw: ['Einladung zurückziehen?', `${nm} kann die Einladung danach nicht mehr annehmen.`, 'Zurückziehen', true],
        end: ['Verknüpfung beenden?', `${nm} wird nicht mehr auf Ihrer Gemeindeseite gezeigt. Die Organisation erhält eine Nachricht.`, 'Beenden', true] }[a];
      const needsReason = a === 'decline' || a === 'end';
      openDialog({
        title: texts[0], body: `<p>${esc(texts[1])}</p>${needsReason ? `<div class="mt-4">${field({ id: 'lreason', label: 'Begründung', optional: true, textarea: true, rows: 3, hint: 'Wird der Organisation mitgeteilt und im Verlauf gespeichert.', attrs: 'maxlength="500"' })}</div>` : ''}`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: texts[2], value: 'go', variant: texts[3] ? 'danger' : '' }],
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          api(`/api/municipalities/${enc(ctx.params.slug)}/organizations/${enc(el.dataset.id)}/${a}`, { method: 'POST', body: { reason: dlg.querySelector('#lreason')?.value || '' } })
            .then(() => { dlg.close(); toast('Gespeichert.'); reloadTab(ctx); }).catch((err) => toast(err.message, 'circle-alert'));
          return false;
        },
      });
    },
    'm-org-invite': (el, e, ctx) => {
      openDialog({
        title: `${esc(el.dataset.name)} einladen`, body: `<p class="muted">Die Organisation erhält eine Nachricht in ihrem Postfach und kann annehmen oder ablehnen.</p><div class="mt-4">${field({ id: 'imsg', label: 'Nachricht', optional: true, textarea: true, rows: 3, attrs: 'maxlength="500"' })}</div>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Einladung senden', value: 'go' }],
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          api(`/api/municipalities/${enc(ctx.params.slug)}/organizations/invite`, { method: 'POST', body: { providerId: el.dataset.id, message: dlg.querySelector('#imsg').value } })
            .then(() => { dlg.close(); toast('Einladung gesendet.'); const td = cache.tabData[tabKey(ctx.params.slug, 'organisationen')]; if (td) td.search = null; reloadTab(ctx); })
            .catch((err) => toast(err.message, 'circle-alert'));
          return false;
        },
      });
    },
    async 'm-staff-role'(el, e, ctx) {
      try { await api(`/api/municipalities/${enc(ctx.params.slug)}/staff/${enc(el.dataset.uid)}/role`, { method: 'POST', body: { role: el.value } }); toast('Rolle geändert.'); reloadTab(ctx); }
      catch (err) { toast(err.message, 'circle-alert'); reloadTab(ctx); }
    },
    async 'm-staff-remove'(el, e, ctx) {
      if (!(await confirmDialog({ title: `${el.dataset.name} entfernen?`, text: 'Die Person verliert sofort den Zugang zur Gemeindeverwaltung. Ihre bisherigen Beiträge bleiben erhalten.', confirm: 'Entfernen', danger: true }))) return;
      try { await api(`/api/municipalities/${enc(ctx.params.slug)}/staff/${enc(el.dataset.uid)}/remove`, { method: 'POST' }); toast('Entfernt.'); reloadTab(ctx); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
    async 'm-staff-leave'(el, e, ctx) {
      if (!(await confirmDialog({ title: 'Mitarbeit beenden?', text: 'Sie verlieren sofort den Zugang zur Verwaltung dieser Gemeinde. Wieder hinein kommen Sie nur mit einer neuen Einladung.', confirm: 'Mitarbeit beenden', danger: true }))) return;
      try { await api(`/api/municipalities/${enc(ctx.params.slug)}/staff/${enc(el.dataset.uid)}/remove`, { method: 'POST' }); toast('Ihre Mitarbeit ist beendet.'); cache.dash = {}; cache.list = null; ctx.go(`#/gemeinde/${enc(ctx.params.slug)}`); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
    async 'm-invite-revoke'(el, e, ctx) {
      try { await api(`/api/municipalities/${enc(ctx.params.slug)}/staff/invites/${enc(el.dataset.id)}/revoke`, { method: 'POST' }); toast('Link widerrufen.'); reloadTab(ctx); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
  },
  submit: {
    async 'm-profile'(f, data, ctx) {
      const v = { name: data.name, region: data.region, description: data.description, address: data.address, contactEmail: data.contactEmail, contactPhone: data.contactPhone, website: data.website, cover: data.cover };
      form.profile.values = v; form.profile.errors = {};
      try { await api(`/api/municipalities/${enc(ctx.params.slug)}`, { method: 'PATCH', body: v }); form.profile.values = null; toast('Profil gespeichert.'); reloadTab(ctx); }
      catch (err) { form.profile.errors = err.fields || {}; toast(err.message, 'circle-alert'); ctx.rerender({ focus: false }); document.querySelector('[aria-invalid="true"]')?.focus(); }
    },
    async 'm-post'(f, data, ctx) {
      const v = { title: data.title, body: data.body, category: data.category, eventId: data.eventId || '' };
      form.post.values = v; form.post.errors = {};
      const id = form.post.editing;
      try {
        await api(`/api/municipalities/${enc(ctx.params.slug)}/posts${id ? `/${enc(id)}` : ''}`, { method: id ? 'PUT' : 'POST', body: v });
        Object.assign(form.post, { values: null, editing: null });
        toast(id ? 'Änderungen gespeichert.' : 'Entwurf gespeichert.'); reloadTab(ctx);
      } catch (err) { form.post.errors = err.fields || {}; toast(err.message, 'circle-alert'); ctx.rerender({ focus: false }); document.querySelector('#post-form [aria-invalid="true"]')?.focus(); }
    },
    async 'm-org-search'(f, data, ctx) {
      const key = tabKey(ctx.params.slug, 'organisationen');
      const td = cache.tabData[key]; if (!td) return;
      td.search = { q: data.q, loading: true }; ctx.rerender({ focus: false });
      try { const r = await api(`/api/municipalities/${enc(ctx.params.slug)}/organization-search?q=${enc(data.q || '')}`); td.search = { q: data.q, organizations: r.organizations }; }
      catch (err) { td.search = { q: data.q, error: err.message }; }
      ctx.rerender({ focus: false });
    },
    async 'm-staff-invite'(f, data, ctx) {
      try {
        const r = await api(`/api/municipalities/${enc(ctx.params.slug)}/staff/invites`, { method: 'POST', body: { role: data.role, label: data.label } });
        const url = `${location.origin}${location.pathname}${r.invite.link}`;
        openDialog({ title: 'Einladungslink', body: `<p>Dieser Link wird nur jetzt angezeigt. Er gilt bis ${fmtTs(r.invite.expiresAt)} und nur für eine Person.</p>
          <label class="field__label mt-4" for="ilink">Link</label><input class="input" id="ilink" readonly value="${esc(url)}">
          <p class="small muted mt-2">Wer den Link öffnet und sich anmeldet, arbeitet danach in der gewählten Rolle mit. Geben Sie ihn nur an die richtige Person weiter.</p>`,
        actions: [{ label: 'Link kopieren', value: 'copy', variant: 'secondary' }, { label: 'Fertig', value: 'close' }],
        onAction: (v, dlg) => { if (v === 'copy') { const i = dlg.querySelector('#ilink'); i.select(); navigator.clipboard?.writeText(i.value).then(() => toast('Kopiert.')).catch(() => toast('Bitte markieren und kopieren Sie den Link selbst.')); return false; } return true; },
        onOpen: (dlg) => dlg.querySelector('#ilink').select() });
        reloadTab(ctx);
      } catch (err) { toast(err.message, 'circle-alert'); }
    },
  },
};

// ================================================================ Einladung zur Mitarbeit annehmen
export const staffInvite = {
  area: 'person',
  title: 'Einladung zur Mitarbeit',
  render(params) {
    const d = cache.invite[params.token];
    if (!d) return `<div class="page page--narrow"><h1>Einladung zur Mitarbeit</h1>${loadingBox('Einladung wird geprüft …')}</div>`;
    if (d.error) return `<div class="page page--narrow">${empty({ ic: 'lock', h1: true, title: 'Dieser Link funktioniert nicht', text: esc(d.error) + ' Bitten Sie die Gemeinde um einen neuen Link.', action: btn('Zur Startseite', { href: '#/' }) })}</div>`;
    const i = d.invite;
    const user = S().user;
    return `<div class="page page--narrow"><div class="page-head"><p class="eyebrow">Einladung zur Mitarbeit</p><h1>${esc(i.municipality)}</h1>
      <p class="lead muted mt-2">Sie sind eingeladen, in der Gemeindeverwaltung als <strong>${esc(i.roleLabel)}</strong> mitzuarbeiten.</p></div>
      <section class="card card--pad"><h2 style="font-size:1.2rem">Was das bedeutet</h2>
        <ul class="mt-2">${i.role === 'owner' ? '<li>Sie verwalten Profil, Veröffentlichung, Mitarbeitende und alles andere.</li>' : ''}${i.role !== 'editor' ? '<li>Sie veröffentlichen Mitteilungen und Veranstaltungen und verwalten Organisationen.</li>' : '<li>Sie schreiben Mitteilungen und bereiten Veranstaltungen als Entwurf vor.</li>'}
          <li>Andere Mitarbeitende sehen Ihren Anzeigenamen, nicht Ihre E-Mail-Adresse.</li><li>Sie können die Mitarbeit jederzeit selbst beenden.</li></ul>
        <p class="small muted mt-2">Der Link gilt bis ${fmtTs(i.expiresAt)} und nur einmal.</p>
        <div class="mt-4">${user ? btn(`Als ${esc(user.firstName)} annehmen`, { action: 'm-accept', icon: 'check', block: true }) : btn('Anmelden und annehmen', { href: loginHref(`/gemeinde-einladung/${params.token}`), icon: 'log-out', block: true })}</div></section></div>`;
  },
  mount(root, params, q, ctx) {
    refresh(`inv:${params.token}`, async () => {
      try { cache.invite[params.token] = await api(`/api/staff-invites/${enc(params.token)}`); } catch (e) { cache.invite[params.token] = { error: e.message }; }
    }, ctx);
  },
  actions: {
    async 'm-accept'(el, e, ctx) {
      try { const r = await api(`/api/staff-invites/${enc(ctx.params.token)}/accept`, { method: 'POST' }); delete cache.invite[ctx.params.token]; cache.dash = {}; cache.list = null; toast('Willkommen in der Gemeindeverwaltung.'); ctx.go(`#/gemeinde/${enc(r.slug)}/verwaltung`); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
  },
};

// ================================================================ Bereich der Organisation (Anbieter)
export const orgArea = {
  area: 'provider',
  title: 'Gemeinden',
  render() {
    const head = `<div class="page-head"><h1>Gemeinden</h1><p class="muted mt-2" style="max-width:62ch">Verknüpfen Sie Ihre Organisation mit einer Gemeinde. Sie erscheinen dann auf deren Gemeindeseite und Ihre Veranstaltungen im lokalen Netzwerk. Die Gemeinde erhält keinen Zugriff auf Ihre internen Daten, Anmeldungen oder Ansprechpersonen.</p></div>`;
    const d = cache.org;
    if (!d) return `${head}${loadingBox('Wird geladen …')}`;
    if (d.error) return `${head}${d.status === 403 ? `${alertBox('Nicht für dieses Konto', esc(d.error), 'info', 'landmark')}${d.staff?.length ? `<div class="card mt-4">${d.staff.map((m) => `<a class="list-item" href="#/gemeinde/${enc(m.slug)}/verwaltung"><span class="list-item__main"><span class="list-item__title">${esc(m.name)}</span><span class="list-item__sub">${esc(m.roleLabel)} · Gemeindeverwaltung öffnen</span></span>${icon('chevron-right')}</a>`).join('')}</div>` : ''}` : errorBox(d.error)}`;
    const active = d.links.filter((l) => ['requested', 'invited', 'accepted'].includes(l.status));
    const past = d.links.filter((l) => !['requested', 'invited', 'accepted'].includes(l.status));
    const act = (l, a, label, variant = '') => btn(label, { action: 'o-link', size: 'sm', variant, attrs: `data-id="${esc(l.id)}" data-link-action="${a}" data-name="${esc(l.municipality.name)}"` });
    const row = (l) => `<div class="request-row"><div><p style="margin:0"><strong>${l.municipality.visible ? `<a href="#/gemeinde/${enc(l.municipality.slug)}">${esc(l.municipality.name)}</a>` : esc(l.municipality.name)}</strong> ${badge(esc(l.statusLabel), LINK_VARIANT[l.status])}</p>
      <p class="small muted" style="margin:4px 0 0">${l.initiatedBy === 'tenant' ? 'Einladung der Gemeinde' : 'Ihre Anfrage'} · ${dateOf(l.updatedAt)}${l.message ? ` · „${esc(l.message)}“` : ''}${l.reason ? ` · Begründung: „${esc(l.reason)}“` : ''}</p></div>
      <div class="btn-row">${l.status === 'invited' ? act(l, 'accept', 'Annehmen') + act(l, 'decline', 'Ablehnen', 'secondary') : l.status === 'requested' ? act(l, 'withdraw', 'Anfrage zurückziehen', 'ghost') : l.status === 'accepted' ? act(l, 'end', 'Verknüpfung beenden', 'ghost') : ''}</div></div>`;
    const avail = d.municipalities.filter((m) => !m.linked);
    return `${head}<div class="stack-lg">
      <section class="card card--pad"><h2 style="font-size:1.2rem">Ihre Verknüpfungen</h2>${active.length ? `<div class="mt-2">${active.map(row).join('')}</div>` : '<p class="muted mt-2">Noch keine.</p>'}</section>
      <section class="card card--pad"><h2 style="font-size:1.2rem">Gemeinde anfragen</h2>
        ${!d.organization.canRequest ? alertBox('Noch nicht möglich', 'Ihre Organisation ist noch nicht vom CIRUNO-Team geprüft. Danach können Sie Gemeinden anfragen.', 'warning') : avail.length ? `<div class="mt-2">${avail.map((m) => `<div class="request-row"><div><strong>${esc(m.name)}</strong>${m.region ? `<p class="small muted" style="margin:4px 0 0">${esc(m.region)}</p>` : ''}</div>${btn('Verknüpfung anfragen', { action: 'o-request', size: 'sm', attrs: `data-id="${esc(m.id)}" data-name="${esc(m.name)}"` })}</div>`).join('')}</div>` : '<p class="muted mt-2">Mit allen veröffentlichten Gemeinden besteht bereits eine Anfrage oder Verknüpfung.</p>'}</section>
      ${past.length ? `<details class="card card--pad"><summary><strong>Frühere Verknüpfungen</strong></summary><div class="mt-2">${past.map(row).join('')}</div></details>` : ''}
    </div>`;
  },
  mount(root, p, q, ctx) {
    refresh('org', async () => {
      try { cache.org = await api('/api/me/organization/municipalities'); }
      catch (e) { cache.org = { error: e.message, status: e.status }; if (e.status === 403) { try { cache.org.staff = (await api('/api/me/municipalities')).staff; } catch { /* ohne Liste */ } } }
    }, ctx);
  },
  actions: {
    'm-reload': (el, e, ctx) => { cache.org = null; ctx.rerender({ focus: false }); },
    'o-request': (el, e, ctx) => {
      openDialog({
        title: `${esc(el.dataset.name)} anfragen`, body: `<p class="muted">Die Verwaltung der Gemeinde entscheidet. Sie erhalten die Antwort in Ihrem Postfach.</p><div class="mt-4">${field({ id: 'rmsg', label: 'Nachricht an die Gemeinde', optional: true, textarea: true, rows: 3, hint: 'Wer sind Sie, was bieten Sie vor Ort an?', attrs: 'maxlength="500"' })}</div>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Anfrage senden', value: 'go' }],
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          api(`/api/me/organization/municipalities/${enc(el.dataset.id)}/request`, { method: 'POST', body: { message: dlg.querySelector('#rmsg').value } })
            .then(() => { dlg.close(); toast('Anfrage gesendet.'); cache.org = null; ctx.rerender({ focus: false }); }).catch((err) => toast(err.message, 'circle-alert'));
          return false;
        },
      });
    },
    async 'o-link'(el, e, ctx) {
      const a = el.dataset.linkAction;
      const t = { accept: ['Einladung annehmen?', `Ihre Organisation erscheint auf der Seite von ${el.dataset.name}. Die Gemeinde erhält keinen Zugriff auf Ihre internen Daten.`, 'Annehmen', false],
        decline: ['Einladung ablehnen?', 'Die Gemeinde erhält eine Nachricht.', 'Ablehnen', true], withdraw: ['Anfrage zurückziehen?', 'Die Gemeinde sieht die Anfrage danach nicht mehr als offen.', 'Zurückziehen', true],
        end: ['Verknüpfung beenden?', `Ihre Organisation erscheint nicht mehr auf der Seite von ${el.dataset.name}.`, 'Beenden', true] }[a];
      if (!(await confirmDialog({ title: t[0], text: esc(t[1]), confirm: t[2], danger: t[3] }))) return;
      try { await api(`/api/me/organization/links/${enc(el.dataset.id)}/${a}`, { method: 'POST' }); toast('Gespeichert.'); cache.org = null; ctx.rerender({ focus: false }); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
  },
};

// ================================================================ CIRUNO-Team: Gemeinden anlegen und pausieren
export const teamMunicipalities = {
  area: 'team',
  title: 'Gemeinden',
  render() {
    const d = cache.team;
    const head = `<div class="page-head"><h1>Gemeinden</h1><p class="muted mt-2">Gemeinden als Mandanten anlegen, die erste Inhaberin oder den ersten Inhaber einladen und bei Verstößen pausieren. Das Team sieht hier nur Zahlen, keine Namen von Folgenden.</p></div>`;
    if (!d) return `${head}${loadingBox('Wird geladen …')}`;
    if (d.error) return `${head}${errorBox(d.error)}`;
    return `${head}<div class="stack-lg">
      <section class="card card--pad"><h2 style="font-size:1.2rem">Neue Gemeinde anlegen</h2>
        <form class="mt-4" data-submit="t-create" novalidate>${d.errors?._ ? alertBox(esc(d.errors._), '', 'danger') : ''}<div class="inline-fields">
          ${field({ id: 'name', label: 'Name', value: d.values?.name || '', error: d.errors?.name, attrs: 'maxlength="80"' })}
          ${field({ id: 'region', label: 'Region oder Landkreis', optional: true, value: d.values?.region || '', attrs: 'maxlength="80"' })}
          ${field({ id: 'slug', label: 'Kennung in der Adresse', optional: true, value: d.values?.slug || '', error: d.errors?.slug, hint: 'Nur Kleinbuchstaben, Ziffern und Bindestriche. Leer lassen: aus dem Namen.', attrs: 'maxlength="40"' })}</div>
          ${btn('Gemeinde anlegen', { type: 'submit', icon: 'plus' })}
          <p class="small muted mt-2">Die Gemeinde ist zunächst unveröffentlicht. Sie erhalten einen einmaligen Einladungslink für die erste Inhaberin oder den ersten Inhaber.</p></form></section>
      <section class="table-wrap"><table class="table"><thead><tr><th>Gemeinde</th><th>Status</th><th class="num">Mitarbeitende</th><th class="num">Folgen</th><th class="num">Organisationen</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>
        ${d.municipalities.map((m) => `<tr><td><strong>${esc(m.name)}</strong><br><span class="small muted">${esc(m.slug)}${m.region ? ` · ${esc(m.region)}` : ''}</span></td>
          <td>${m.status === 'paused' ? badge('Pausiert', 'danger') : m.publication === 'published' ? badge('Veröffentlicht', 'success') : badge('Entwurf', 'warning')}</td>
          <td class="num">${m.staff}${m.owners ? '' : ` ${badge('ohne Inhaber/in', 'warning')}`}</td><td class="num">${m.followers}</td><td class="num">${m.organizations}</td>
          <td><div class="btn-row" style="justify-content:flex-end">${btn('Inhaber-Link', { action: 't-owner-link', size: 'sm', variant: 'ghost', attrs: `data-id="${esc(m.id)}"` })}${m.status === 'paused' ? btn('Fortsetzen', { action: 't-resume', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(m.id)}"` }) : btn('Pausieren', { action: 't-pause', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(m.id)}" data-name="${esc(m.name)}"` })}</div></td></tr>`).join('')}
      </tbody></table></section></div>`;
  },
  mount(root, p, q, ctx) {
    refresh('team', async () => { try { cache.team = { ...(await api('/api/team/municipalities')), values: cache.team?.values, errors: cache.team?.errors }; } catch (e) { cache.team = { error: e.message }; } }, ctx);
  },
  actions: {
    'm-reload': (el, e, ctx) => { cache.team = null; ctx.rerender({ focus: false }); },
    async 't-owner-link'(el, e, ctx) {
      if (!(await confirmDialog({ title: 'Neuen Inhaber-Link erstellen?', text: 'Wer diesen Link annimmt, wird Inhaberin oder Inhaber der Gemeinde mit allen Rechten. Nur nach geprüftem Auftrag der Gemeinde erstellen.', confirm: 'Link erstellen' }))) return;
      try { const r = await api(`/api/team/municipalities/${enc(el.dataset.id)}/owner-invite`, { method: 'POST' }); showOwnerLink(r.ownerInvite); cache.team = null; ctx.rerender({ focus: false }); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
    't-pause': (el, e, ctx) => {
      openDialog({
        title: `${esc(el.dataset.name)} pausieren`, body: `<p>Die Gemeindeseite, ihre Mitteilungen und die Verwaltung sind dann nicht mehr erreichbar. Die Inhaber erhalten die Begründung.</p><div class="mt-4">${field({ id: 'preason', label: 'Begründung', textarea: true, rows: 3, hint: 'Mindestens 10 Zeichen. Wird im Verlauf gespeichert.', attrs: 'maxlength="500"' })}</div>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Pausieren', value: 'go', variant: 'danger' }],
        onAction: (v, dlg) => {
          if (v !== 'go') return true;
          api(`/api/team/municipalities/${enc(el.dataset.id)}/pause`, { method: 'POST', body: { reason: dlg.querySelector('#preason').value } })
            .then(() => { dlg.close(); toast('Pausiert.'); cache.team = null; ctx.rerender({ focus: false }); }).catch((err) => toast(err.message, 'circle-alert'));
          return false;
        },
      });
    },
    async 't-resume'(el, e, ctx) {
      try { await api(`/api/team/municipalities/${enc(el.dataset.id)}/resume`, { method: 'POST' }); toast('Die Gemeinde ist wieder aktiv.'); cache.team = null; ctx.rerender({ focus: false }); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
  },
  submit: {
    async 't-create'(f, data, ctx) {
      const values = { name: data.name, region: data.region, slug: data.slug };
      try {
        const r = await api('/api/team/municipalities', { method: 'POST', body: values });
        cache.team = null; toast(`${r.municipality.name} ist angelegt.`); showOwnerLink(r.ownerInvite); ctx.rerender({ focus: false });
      } catch (err) { Object.assign(cache.team, { values, errors: Object.keys(err.fields || {}).length ? err.fields : { _: err.message } }); ctx.rerender({ focus: false }); }
    },
  },
};
function showOwnerLink(inv) {
  const url = `${location.origin}${location.pathname}${inv.link}`;
  openDialog({ title: 'Einladungslink für die Inhaberin oder den Inhaber', body: `<p>Dieser Link wird nur jetzt angezeigt. Er gilt bis ${fmtTs(inv.expiresAt)} und nur einmal. Geben Sie ihn nur an die verantwortliche Person der Gemeinde weiter.</p>
    <label class="field__label mt-4" for="olink">Link</label><input class="input" id="olink" readonly value="${esc(url)}">`, actions: [{ label: 'Fertig', value: 'close' }], onOpen: (dlg) => dlg.querySelector('#olink').select() });
}

// ================================================================ Vor Ort entdecken
const DTYPES = [['', 'Alles'], ['veranstaltungen', 'Veranstaltungen'], ['gemeinden', 'Gemeinden'], ['organisationen', 'Organisationen'], ['communities', 'Communities'], ['angebote', 'Angebote'], ['mitteilungen', 'Mitteilungen']];
export function discoverSwitch(active) {
  return viewSwitch('Was möchten Sie entdecken?', [['Gruppen für Neue', '#/entdecken', active === 'gruppen'], ['Veranstaltungen', '#/veranstaltungen', active === 'veranstaltungen'], ['Vor Ort', '#/vor-ort', active === 'vor-ort' || active === 'gemeinden']]);
}
const dkey = (q) => JSON.stringify([q.q || '', q.typ || '', q.ort || '', q.kategorie || '', q.art || '']);

export const discoverLocal = {
  area: 'person',
  title: 'Vor Ort entdecken',
  render(params, query) {
    const d = cache.discover[dkey(query)];
    const qs = (o) => { const p = new URLSearchParams({ q: query.q || '', typ: query.typ || '', ort: query.ort || '', kategorie: query.kategorie || '', art: query.art || '', ...o }); [...p.keys()].forEach((k) => !p.get(k) && p.delete(k)); return `#/vor-ort${p.toString() ? `?${p}` : ''}`; };
    const places = d?.places || [];
    const catApplies = !query.typ || ['veranstaltungen', 'communities'].includes(query.typ);
    const filters = `<form class="discover-local__filters" data-submit="d-search" role="search">
        <div class="search-row"><label class="sr-only" for="dq">Suchbegriff</label><input class="input" id="dq" name="q" type="search" value="${esc(query.q || '')}" placeholder="Was suchen Sie? z. B. Chor, Stadtfest, Sportverein">${btn('Suchen', { type: 'submit', icon: 'search' })}</div>
        <div class="inline-fields mt-4">
          <div class="field"><label class="field__label" for="dort">Ort</label><select class="select" id="dort" name="ort" data-change="d-filter"><option value="">Alle Orte</option>${places.map((p) => `<option value="${esc(p.slug)}" ${query.ort === p.slug ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
          <div class="field"><label class="field__label" for="dkat">Kategorie</label><select class="select" id="dkat" name="kategorie" data-change="d-filter" ${catApplies ? '' : 'disabled'}><option value="">Alle Kategorien</option>${Object.entries(COMMUNITY_CATEGORY).map(([k, [l]]) => `<option value="${k}" ${query.kategorie === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
            ${catApplies ? '' : '<span class="field__hint">Kategorien gibt es für Veranstaltungen und Communities.</span>'}</div>
          ${query.typ === 'angebote' ? `<div class="field"><label class="field__label" for="dart">Art des Angebots</label><select class="select" id="dart" name="art" data-change="d-filter"><option value="">Alle Arten</option>${Object.entries(OFFER_TYPE_LABEL).map(([k, l]) => `<option value="${k}" ${query.art === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>` : ''}
          ${query.typ === 'organisationen' ? `<div class="field"><label class="field__label" for="dart">Art der Organisation</label><select class="select" id="dart" name="art" data-change="d-filter"><option value="">Alle Arten</option>${Object.entries(ORG_KIND_LABEL).map(([k, l]) => `<option value="${k}" ${query.art === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>` : ''}
        </div><input type="hidden" name="typ" value="${esc(query.typ || '')}"></form>
      <nav class="chip-scroll mt-4" aria-label="Art der Ergebnisse">${DTYPES.map(([k, l]) => `<a class="chip ${(query.typ || '') === k ? 'is-active' : ''}" href="${qs({ typ: k, art: '' })}" ${(query.typ || '') === k ? 'aria-current="true"' : ''}>${l}</a>`).join('')}</nav>`;
    const head = `<div class="page">${discoverSwitch('vor-ort')}<div class="page-head"><h1>Vor Ort entdecken</h1><p class="muted mt-2" style="max-width:62ch">Gemeinden, Vereine, Unternehmen, Einrichtungen, Communities und Veranstaltungen in Ihrer Nähe – an einem Ort.</p></div>${filters}`;
    if (!d) return `${head}${loadingBox('Wird gesucht …')}</div>`;
    if (d.error) return `${head}${errorBox(d.error, 'd-reload')}</div>`;
    const all = !query.typ;
    const more = (typ, n) => (all && n >= 6 ? `<a href="${qs({ typ })}">Alle anzeigen</a>` : '');
    const sec = (title, typ, items, html) => (items && (items.length || !all) ? `<section class="mt-8"><div class="row row--between"><h2 style="font-size:1.25rem">${title}</h2>${more(typ, items.length)}</div>${items.length ? html : '<p class="muted mt-2">Keine Treffer.</p>'}</section>` : '');
    const total = ['events', 'municipalities', 'organizations', 'communities', 'posts', 'offers'].reduce((n, k) => n + (d[k]?.length || 0), 0);
    return `${head}<p class="small muted mt-4" role="status">${total ? `${total} ${total === 1 ? 'Treffer' : 'Treffer'}${all ? ' (je Bereich die ersten)' : ''}` : ''}</p>
      ${total === 0 ? empty({ ic: 'search', title: 'Nichts gefunden', text: 'Versuchen Sie einen anderen Begriff oder wählen Sie „Alle Orte“.', action: btn('Filter zurücksetzen', { href: '#/vor-ort', variant: 'secondary' }) }) : ''}
      ${sec('Veranstaltungen', 'veranstaltungen', d.events, `<div class="grid-3 mt-4">${(d.events || []).map(eventCard).join('')}</div>`)}
      ${sec('Gemeinden', 'gemeinden', d.municipalities, `<div class="grid-3 mt-4">${(d.municipalities || []).map(municipalityCard).join('')}</div>`)}
      ${sec('Mitteilungen der Gemeinden', 'mitteilungen', d.posts, `<div class="grid-2 mt-4">${(d.posts || []).map((p) => postCard(p, null, { showTenant: true })).join('')}</div>`)}
      ${sec('Vereine, Unternehmen und Einrichtungen', 'organisationen', d.organizations, `<div class="card mt-4">${(d.organizations || []).map((o) => orgRow(o, { showMunis: true })).join('')}</div>${query.typ === 'organisationen' ? `<p class="small muted mt-4">Ihre Organisation fehlt? <a href="#/organisation/neu">Profil beantragen</a></p>` : ''}`)}
      ${sec('Communities', 'communities', d.communities, `<div class="card mt-4">${(d.communities || []).map(communityMini).join('')}</div>`)}
      ${sec('Angebote aus dem Ort', 'angebote', d.offers, `<div class="grid-3 mt-4">${(d.offers || []).map((o) => offerCard(o, { withOrg: true, report: !!S().user })).join('')}</div><p class="small muted mt-4">Aktionen, Rabatte, Dienstleistungen und Stellen geprüfter Organisationen. Über CIRUNO wird nichts verkauft.</p>`)}
    </div>`;
  },
  mount(root, params, query, ctx) {
    const k = dkey(query);
    refresh(`d:${k}`, async () => {
      const p = new URLSearchParams({ q: query.q || '', typ: query.typ || '', ort: query.ort || '', kategorie: query.kategorie || '', art: ['organisationen', 'angebote'].includes(query.typ) ? query.art || '' : '' });
      try { cache.discover[k] = await api(`/api/discover?${p}`); } catch (e) { cache.discover[k] = { error: e.message }; }
    }, ctx);
  },
  actions: {
    'd-reload': (el, e, ctx) => { delete cache.discover[dkey(ctx.query)]; ctx.rerender({ focus: false }); },
    'd-filter': (el, e, ctx) => { el.form.requestSubmit(); },
    'offer-report': (el) => reportDialog('offer', el.dataset.id, 'Angebot melden'),
  },
  submit: {
    'd-search': (f, data, ctx) => {
      const p = new URLSearchParams({ q: (data.q || '').trim(), typ: data.typ || '', ort: data.ort || '', kategorie: data.kategorie || '', art: ['organisationen', 'angebote'].includes(data.typ) ? data.art || '' : '' });
      [...p.keys()].forEach((k) => !p.get(k) && p.delete(k));
      ctx.go(`#/vor-ort${p.toString() ? `?${p}` : ''}`);
    },
  },
};

// ================================================================ Persönlicher Bereich: gefolgte Gemeinden
export const mine = {
  area: 'person',
  title: 'Meine Gemeinden',
  render() {
    const head = `<div class="page page--narrow"><div class="page-head"><h1>Meine Gemeinden</h1><p class="muted mt-2">Gemeinden, denen Sie folgen, und ihre neuesten Mitteilungen. Die Gemeinde sieht nur, wie viele Personen folgen – nicht, wer.</p></div>`;
    if (!loggedIn()) return `${head}${empty({ ic: 'landmark', title: 'Bitte melden Sie sich an', text: 'Dann sehen Sie hier die Gemeinden, denen Sie folgen.', action: btn('Anmelden', { href: loginHref('/meine-gemeinden') }) })}</div>`;
    const d = cache.mine;
    if (!d) return `${head}${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `${head}${errorBox(d.error)}</div>`;
    return `${head}<div class="stack-lg">
      ${d.staff.length ? `<section><h2 style="font-size:1.25rem">Ihre Mitarbeit</h2><div class="card mt-4">${d.staff.map((m) => `<a class="list-item" href="#/gemeinde/${enc(m.slug)}/verwaltung"><span class="org-row__icon" aria-hidden="true">${icon('landmark')}</span><span class="list-item__main"><span class="list-item__title">${esc(m.name)}</span><span class="list-item__sub">${esc(m.roleLabel)} · Verwaltung öffnen</span></span>${icon('chevron-right')}</a>`).join('')}</div></section>` : ''}
      <section><h2 style="font-size:1.25rem">Sie folgen</h2>${d.following.length ? `<div class="card mt-4">${d.following.map((m) => `<a class="list-item" href="#/gemeinde/${enc(m.slug)}">${logoImg(m, 'muni-logo muni-logo--sm')}<span class="list-item__main"><span class="list-item__title">${esc(m.name)}</span><span class="list-item__sub">${esc(m.region || '')}</span></span>${icon('chevron-right')}</a>`).join('')}</div>`
        : `<div class="mt-4">${empty({ ic: 'landmark', title: 'Sie folgen noch keiner Gemeinde', text: 'Folgen Sie Ihrer Gemeinde, um offizielle Mitteilungen im Postfach zu bekommen.', action: btn('Gemeinden ansehen', { href: '#/gemeinden' }) })}</div>`}</section>
      ${d.posts.length ? `<section><h2 style="font-size:1.25rem">Neueste Mitteilungen</h2><div class="stack mt-4">${d.posts.map((p) => postCard(p, null, { showTenant: true })).join('')}</div></section>` : ''}
    </div></div>`;
  },
  mount(root, p, q, ctx) {
    if (!loggedIn()) return;
    refresh('mine', async () => { try { cache.mine = await api('/api/me/municipalities'); } catch (e) { cache.mine = { error: e.message }; } }, ctx);
  },
  actions: { 'm-reload': (el, e, ctx) => { cache.mine = null; ctx.rerender({ focus: false }); } },
};

export function invalidateMunicipalities() { Object.assign(cache, { list: null, page: {}, post: {}, dash: {}, tabData: {}, mine: null, invite: {}, org: null, team: null, discover: {} }); }
