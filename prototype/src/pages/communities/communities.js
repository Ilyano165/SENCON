// Communities: entdecken, gründen, Detail mit Übersicht, Veranstaltungen, Ankündigungen, Mitgliedern und Verwaltung,
// Einladungslink annehmen. Alle Daten und Rechte kommen vom Server (server/modules/communities.js).
import { S } from '../../data/store.js';
import { icon, btn, esc, field, alertBox, empty, badge, photo, choice } from '../../components/ui.js';
import { toast, openDialog, confirmDialog } from '../../components/overlay.js';
import { api } from '../../data/api.js';
import { PHOTOS } from '../../data/seed.js';
import { numDate } from '../../data/dates.js';
import { eventCard } from '../events/events.js';
import { communityChatLinks, communityChatSettings } from '../chat/chat.js';
import { feed, storeList, postCard, listHtml, composerHtml, feedActions, feedSubmit, setFeedReload, setLoggedIn, openPost, reportDialog, emptyFeed, uploadFile } from './feed-ui.js';

export const CATEGORY = {
  sport: ['Sport & Bewegung', 'dumbbell'], musik: ['Musik', 'music'], kunst: ['Kunst & Kreatives', 'palette'], natur: ['Natur & Wandern', 'trees'],
  bildung: ['Bildung & Austausch', 'book-open'], nachbarschaft: ['Nachbarschaft', 'home'], verein: ['Verein & Organisation', 'users'], spiele: ['Spiele', 'puzzle'],
  gaming: ['Gaming', 'sparkles'], kultur: ['Kultur', 'star'], engagement: ['Engagement', 'hand-heart'], sonstiges: ['Sonstiges', 'circle-help'],
};
const VIS = {
  public: ['Öffentlich', 'Alle sehen Profil, Beiträge und Veranstaltungen.', 'eye'],
  private: ['Privat', 'Alle sehen das Profil. Beiträge, Veranstaltungen und Mitglieder sehen nur Mitglieder.', 'lock'],
  hidden: ['Versteckt', 'Nur Mitglieder sehen die Community. Neue kommen nur mit Einladungslink hinein.', 'lock'],
};
const JOIN = {
  open: ['Offen', 'Jede angemeldete Person kann sofort beitreten.'],
  request: ['Auf Anfrage', 'Die Moderation nimmt Beitrittsanfragen an oder lehnt sie ab.'],
  invite: ['Nur mit Einladung', 'Beitritt nur über einen Einladungslink.'],
};
const COVERS = ['wald', 'noten', 'schach', 'farben', 'setzlinge', 'kaffee', 'bibliothek', 'werkzeug'];
const REASONS = [['safety', 'Gefahr für Personen'], ['harassment', 'Belästigung oder Beleidigung'], ['fraud', 'Betrug oder Geldforderung'], ['spam', 'Werbung oder Spam'], ['inappropriate', 'Unangemessene Inhalte'], ['other', 'Etwas anderes']];
const RULES_TEMPLATE = 'Wir gehen freundlich und respektvoll miteinander um.\nKeine Werbung, keine Spendenaufrufe, keine Links zu Bezahlseiten.\nTelefonnummern und Adressen teilen wir nur mit Einverständnis.\nProbleme melden wir der Moderation oder dem CIRUNO-Team.';

// Zwischenspeicher nur im Speicher; jeder Aufruf einer Seite lädt im Hintergrund neu
const cache = { chat: {}, list: null, discover: null, invitesMine: null, detail: {}, members: {}, invites: {}, log: {}, appeals: {}, orgLinks: {}, pending: {}, reports: {}, candidates: {} };
const fresh = new Set();
const loadingBox = (t) => `<p class="muted mt-4" role="status" data-loading>${t}</p>`;
const errorBox = (msg) => `<div class="mt-4">${alertBox('Konnte nicht geladen werden', esc(msg), 'danger')}<div class="mt-4">${btn('Noch einmal versuchen', { action: 'c-reload', variant: 'secondary' })}</div></div>`;
const loggedIn = () => !!S().user;
setLoggedIn(loggedIn);
const loginHref = (ziel) => `#/login?ziel=${encodeURIComponent(ziel)}`;

/** Lädt per Funktion und zeichnet neu; verhindert Endlosschleifen über den Schlüssel in `fresh` */
function refresh(key, fn, ctx) {
  if (ctx.local) return; // reine Änderung im Browser: nichts nachladen (sonst ersetzt das Nachladen den Entwurf beim Tippen)
  if (fresh.has(key)) { fresh.delete(key); return; }
  fn().then(() => { fresh.add(key); ctx.rerender({ focus: false }); });
}
const catBadge = (c) => (CATEGORY[c] ? badge(esc(CATEGORY[c][0]), '', CATEGORY[c][1]) : '');
const visBadge = (c) => `${badge(VIS[c.visibility][0], c.visibility === 'public' ? '' : 'info', VIS[c.visibility][2])} ${badge(JOIN[c.joinPolicy][0], c.joinPolicy === 'open' ? 'success' : '')}`;

function card(c) {
  return `<a class="activity-card card community-card" href="#/community/${encodeURIComponent(c.slug)}">
    <div class="activity-card__media">${photo(c.cover || 'kaffee', PHOTOS[c.cover] || '')}<span class="activity-card__cat">${catBadge(c.category)}</span></div>
    <div class="activity-card__body">
      <h3 class="activity-card__title">${esc(c.name)}</h3>
      ${c.tagline ? `<p class="muted" style="margin:0">${esc(c.tagline)}</p>` : ''}
      <div class="activity-card__meta"><span>${icon('users')}${c.memberCount} ${c.memberCount === 1 ? 'Mitglied' : 'Mitglieder'}</span>${c.place ? `<span>${icon('map-pin')}${esc(c.place)}</span>` : ''}</div>
      <div class="community-card__foot">${visBadge(c)}</div>
    </div></a>`;
}

// ---------------------------------------------------------------- Liste
const VIEWS = [['feed', 'Beiträge', 'message-circle'], ['entdecken', 'Entdecken', 'search'], ['gespeichert', 'Gespeichert', 'bookmark']];
function viewOf(query) { const v = query.ansicht || (loggedIn() ? 'feed' : 'entdecken'); return VIEWS.some(([k]) => k === v) ? v : 'entdecken'; }
function miniCard(c) {
  return `<a class="list-item" href="#/community/${encodeURIComponent(c.slug)}">
    ${c.avatarUrl ? `<img class="list-item__thumb" src="${esc(c.avatarUrl)}" alt="">` : `<img class="list-item__thumb" src="assets/img/${esc(c.cover || 'kaffee')}.jpg" alt="">`}
    <span class="list-item__main"><span class="list-item__title">${esc(c.name)}${c.official ? ` <span class="badge badge--info">${icon('landmark')}Offiziell</span>` : ''}</span><span class="list-item__sub">${esc(c.place || CATEGORY[c.category]?.[0] || '')} · ${c.memberCount} Mitglieder</span></span>${icon('chevron-right')}</a>`;
}
function invitesBanner() {
  const inv = cache.invitesMine?.invites || [];
  if (!inv.length) return '';
  return `<section class="card mt-6" aria-labelledby="inv-h"><h2 id="inv-h" style="font-size:1.125rem">${inv.length === 1 ? 'Eine Einladung' : `${inv.length} Einladungen`}</h2>
    ${inv.map((i) => `<div class="row row--between mt-4" style="gap:12px;flex-wrap:wrap"><div><a href="#/community/${encodeURIComponent(i.community.slug)}"><strong>${esc(i.community.name)}</strong></a><p class="small muted">${i.from ? `Von ${esc(i.from)} · ` : ''}${i.community.memberCount} Mitglieder · gilt bis ${new Date(i.expiresAt).toLocaleDateString('de-DE')}</p></div>
      <div class="btn-row">${btn('Ablehnen', { variant: 'secondary', size: 'sm', attrs: `data-action="c-inv-decide" data-id="${esc(i.id)}" data-decision="decline"` })}${btn('Beitreten', { size: 'sm', attrs: `data-action="c-inv-decide" data-id="${esc(i.id)}" data-decision="accept"` })}</div></div>`).join('')}</section>`;
}
function discoverView(query) {
    const d = cache.list;
    if (!d) return loadingBox('Communities werden geladen …');
    if (d.error) return errorBox(d.error);
    const q = (query.q || '').trim().toLowerCase(); const cat = query.kategorie || '';
    let shown = d.communities;
    if (cat) shown = shown.filter((c) => c.category === cat);
    if (q) shown = shown.filter((c) => `${c.name} ${c.tagline} ${c.description} ${c.place}`.toLowerCase().includes(q));
    const cats = [...new Set(d.communities.map((c) => c.category))];
    const qs = (o) => { const p = new URLSearchParams({ ansicht: 'entdecken', ...(q ? { q } : {}), ...(cat ? { kategorie: cat } : {}), ...o }); [...p.keys()].forEach((k) => !p.get(k) && p.delete(k)); return `#/communities${p.toString() ? `?${p}` : ''}`; };
    return `
      ${d.mine.length ? `<section class="mt-8"><h2 style="font-size:1.25rem">Ihre Communities</h2><div class="card mt-4">${d.mine.map((c) => `<a class="list-item" href="#/community/${encodeURIComponent(c.slug)}">
          <img class="list-item__thumb" src="assets/img/${esc(c.cover || 'kaffee')}.jpg" alt="">
          <span class="list-item__main"><span class="list-item__title">${esc(c.name)}</span><span class="list-item__sub">${esc(c.myRoleLabel)} · ${c.memberCount} Mitglieder${c.status !== 'active' ? ` · ${c.status === 'archived' ? 'archiviert' : 'ausgesetzt'}` : ''}</span></span>${icon('chevron-right')}</a>`).join('')}</div></section>` : ''}
      <section class="mt-8"><h2 style="font-size:1.25rem">Communities entdecken</h2>
        <form class="search-row mt-4" data-submit="c-search" role="search"><label class="sr-only" for="cq">Communities durchsuchen</label>
          <input class="input" id="cq" name="q" type="search" value="${esc(query.q || '')}" placeholder="Name oder Thema">${btn('Suchen', { type: 'submit', variant: 'secondary', icon: 'search' })}</form>
        <div class="chip-row mt-4" role="group" aria-label="Kategorie">
          <a class="chip ${!cat ? 'is-active' : ''}" href="${qs({ kategorie: '' })}" ${!cat ? 'aria-current="true"' : ''}>Alle</a>
          ${cats.map((k) => `<a class="chip ${cat === k ? 'is-active' : ''}" href="${qs({ kategorie: k })}" ${cat === k ? 'aria-current="true"' : ''}>${icon(CATEGORY[k]?.[1] || 'circle-help')}${esc(CATEGORY[k]?.[0] || k)}</a>`).join('')}
        </div>
        <p class="small muted mt-4" role="status"><strong>${shown.length}</strong> ${shown.length === 1 ? 'Community' : 'Communities'}</p>
        ${shown.length ? `<div class="grid-3 mt-4">${shown.map(card).join('')}</div>`
          : `<div class="mt-4">${empty({ ic: 'users', title: 'Keine passende Community', text: 'Versuchen Sie einen anderen Suchbegriff oder eine andere Kategorie.', action: btn('Community gründen', { href: loggedIn() ? '#/communities/neu' : loginHref('/communities/neu'), variant: 'secondary' }) })}</div>`}
      </section>`;
}

function discoverSections() {
  const x = cache.discover; if (!x || x.error) return '';
  const sec = (title, list, text) => list?.length ? `<section class="mt-8"><h2 style="font-size:1.25rem">${title}</h2>${text ? `<p class="small muted mt-1">${text}</p>` : ''}<div class="card mt-4">${list.map(miniCard).join('')}</div></section>` : '';
  return sec('Offizielle Gemeinde-Communities', x.official, 'Betrieben von Gemeinden. Hier erscheinen ihre offiziellen Mitteilungen.')
    + sec('In Ihren Orten', x.local, x.followsMunicipality ? 'Communities aus den Gemeinden, denen Sie folgen.' : '')
    + sec('Neu auf CIRUNO', x.newest);
}
export const list = {
  area: 'person',
  title: 'Communities',
  render(params, query) {
    const view = viewOf(query);
    const head = `<div class="page"><div class="page-head row row--between" style="align-items:flex-end;gap:16px;flex-wrap:wrap">
      <div><h1>Communities</h1><p class="muted mt-2" style="max-width:60ch">Auf CIRUNO wird nur in Communities geschrieben: in Vereinen, Nachbarschaften, Chören, Spielrunden und den offiziellen Communities Ihrer Gemeinde.</p></div>
      ${btn('Community gründen', { href: loggedIn() ? '#/communities/neu' : loginHref('/communities/neu'), icon: 'plus' })}</div>
      <nav class="tabs mt-6" aria-label="Ansicht">${VIEWS.map(([k, l, ic]) => `<a class="tab ${view === k ? 'is-active' : ''}" href="#/communities?ansicht=${k}" ${view === k ? 'aria-current="page"' : ''}>${icon(ic)}${l}</a>`).join('')}</nav>`;
    if (view === 'entdecken') return `${head}${discoverSections()}${discoverView(query)}</div>`;
    if (!loggedIn()) return `${head}<div class="mt-6">${empty({ ic: view === 'feed' ? 'message-circle' : 'bookmark', title: 'Bitte melden Sie sich an', text: view === 'feed' ? 'Hier sehen Sie die Beiträge aus Ihren Communities.' : 'Hier finden Sie Beiträge, die Sie gespeichert haben.', action: btn('Anmelden', { href: loginHref(`/communities?ansicht=${view}`) }) })}</div></div>`;
    if (view === 'gespeichert') {
      return `${head}<div class="feed-col mt-6"><p class="small muted">Nur Sie sehen, was Sie gespeichert haben. Wird ein Beitrag gelöscht oder verlieren Sie den Zugang, verschwindet er hier.</p>
        ${listHtml('saved', { showCommunity: true, emptyState: empty({ ic: 'bookmark', title: 'Noch nichts gespeichert', text: 'Tippen Sie bei einem Beitrag auf „Merken“, um ihn hier wiederzufinden.' }) })}</div></div>`;
    }
    const mine = cache.list?.mine || [];
    return `${head}${invitesBanner()}<div class="feed-layout mt-6">
      <div class="feed-col">${listHtml('feed', { showCommunity: true, emptyState: empty({ ic: 'message-circle', title: mine.length ? 'Noch keine Beiträge' : 'Sie sind noch in keiner Community', text: mine.length ? 'In Ihren Communities wurde noch nichts geschrieben. Schreiben Sie den ersten Beitrag in einer Ihrer Communities.' : 'Treten Sie einer Community bei. Dann sehen Sie hier, was dort geschrieben wird.', action: btn('Communities entdecken', { href: '#/communities?ansicht=entdecken', variant: 'secondary' }) }) })}</div>
      ${mine.length ? `<aside class="feed-aside"><h2 style="font-size:1.125rem">Ihre Communities</h2><div class="card mt-4">${mine.map((c) => `<a class="list-item" href="#/community/${encodeURIComponent(c.slug)}?tab=beitraege"><span class="list-item__main"><span class="list-item__title">${esc(c.name)}</span><span class="list-item__sub">${esc(c.myRoleLabel)}</span></span>${icon('chevron-right')}</a>`).join('')}</div></aside>` : ''}
    </div></div>`;
  },
  mount(root, params, query, ctx) {
    setFeedReload(() => { feed.lists.feed = null; feed.lists.saved = null; ctx.rerender({ focus: false }); });
    const view = viewOf(query);
    refresh('list', () => api('/api/communities').then((r) => { cache.list = r; }).catch((e) => { cache.list = { error: e.message }; }), ctx);
    if (view === 'entdecken') refresh('discover', () => api('/api/communities-discover').then((r) => { cache.discover = r; }).catch((e) => { cache.discover = { error: e.message }; }), ctx);
    if (!loggedIn()) return;
    if (view === 'feed') {
      refresh('invitesMine', () => api('/api/me/community-invites').then((r) => { cache.invitesMine = r; }).catch(() => { cache.invitesMine = { invites: [] }; }), ctx);
      if (!feed.lists.feed) api('/api/feed').then((r) => { storeList('feed', r); ctx.rerender({ focus: false }); }).catch((e) => { feed.lists.feed = { error: e.message }; ctx.rerender({ focus: false }); });
    }
    if (view === 'gespeichert' && !feed.lists.saved) api('/api/me/saved').then((r) => { storeList('saved', r); ctx.rerender({ focus: false }); }).catch((e) => { feed.lists.saved = { error: e.message }; ctx.rerender({ focus: false }); });
  },
  actions: {
    'c-reload': (el, e, ctx) => { cache.list = null; feed.lists.feed = null; ctx.rerender({ focus: false }); },
    async 'c-inv-decide'(el, e, ctx) {
      try { await api(`/api/me/community-invites/${encodeURIComponent(el.dataset.id)}/${el.dataset.decision}`, { method: 'POST' }); toast(el.dataset.decision === 'accept' ? 'Willkommen in der Community.' : 'Einladung abgelehnt.'); }
      catch (err) { toast(err.message, 'triangle-alert'); }
      cache.invitesMine = null; cache.list = null; feed.lists.feed = null; fresh.delete('invitesMine'); fresh.delete('list'); ctx.rerender({ focus: false });
    },
    ...feedActions,
  },
  submit: { 'c-search': (form, data, ctx) => ctx.go(`#/communities?ansicht=entdecken${data.q?.trim() ? `&q=${encodeURIComponent(data.q.trim())}` : ''}`), ...feedSubmit },
};

// ---------------------------------------------------------------- Gründen
const formState = { v: null, errors: {} };
function communityForm(v, e, { submitLabel, submitName }) {
  const radio = (name, map, cur, err) => `<div class="stack-sm">${Object.entries(map).map(([k, [l, d]]) => choice({ name, value: k, label: l, desc: d, radio: true, checked: cur === k })).join('')}</div>${err ? `<p class="field__error">${icon('circle-alert')}<span>${err}</span></p>` : ''}`;
  return `<form data-submit="${submitName}" novalidate>
    <section class="card form-section"><h2>Worum geht es?</h2>
      ${field({ id: 'name', label: 'Name', value: v.name, error: e.name, attrs: 'maxlength="60" placeholder="z. B. Lauftreff Nordviertel"' })}
      ${field({ id: 'tagline', label: 'Kurz gesagt', optional: true, value: v.tagline, error: e.tagline, attrs: 'maxlength="120" placeholder="z. B. Locker laufen, gemeinsam"' })}
      ${field({ id: 'description', label: 'Beschreibung', textarea: true, rows: 4, value: v.description, error: e.description, hint: 'Was machen Sie, für wen ist die Community, wie oft trifft man sich?', attrs: 'maxlength="2000"' })}
      <div class="inline-fields">
        <div class="field ${e.category ? 'field--error' : ''}"><label class="field__label" for="category">Kategorie</label><select class="select" id="category" name="category" ${e.category ? 'aria-invalid="true"' : ''}><option value="">Bitte wählen</option>${Object.entries(CATEGORY).map(([k, [l]]) => `<option value="${k}" ${v.category === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${e.category ? `<p class="field__error">${icon('circle-alert')}<span>${e.category}</span></p>` : ''}</div>
        ${field({ id: 'place', label: 'Ort oder Stadtteil', optional: true, value: v.place, error: e.place, hint: 'Keine Wohnadresse.', attrs: 'maxlength="80"' })}
      </div></section>
    <section class="card form-section"><h2>Titelbild</h2><p class="muted" style="margin-bottom:16px">Hochladen eigener Bilder folgt. Bis dahin wählen Sie ein Beispielbild.</p>
      <div class="choice-grid choice-grid--4">${COVERS.map((p) => `<label class="interest"><input type="radio" name="cover" value="${p}" ${v.cover === p ? 'checked' : ''}><span style="padding:0;overflow:hidden;min-height:0">${photo(p, PHOTOS[p]).replace('<img', '<img style="aspect-ratio:16/10;width:100%;object-fit:cover"')}<span style="padding:6px 10px;font-size:0.9rem">${esc(PHOTOS[p])}</span></span></label>`).join('')}</div></section>
    <section class="card form-section"><h2>Wer kann die Community sehen?</h2>${radio('visibility', VIS, v.visibility, e.visibility)}</section>
    <section class="card form-section"><h2>Wie tritt man bei?</h2>${radio('joinPolicy', JOIN, v.joinPolicy, e.joinPolicy)}
      <p class="small muted mt-2">Private Communities brauchen eine Anfrage oder Einladung. Versteckte nur Einladungen.</p></section>
    <section class="card form-section"><h2>Regeln der Community</h2>
      ${field({ id: 'guidelines', label: 'Regeln', textarea: true, rows: 5, value: v.guidelines, error: e.guidelines, hint: 'Gelten zusätzlich zu den Gemeinschaftsregeln von CIRUNO.', attrs: 'maxlength="2000"' })}</section>
    <div class="btn-row mt-6" style="justify-content:flex-end">${btn(submitLabel, { type: 'submit', size: 'lg', iconRight: 'check' })}</div>
  </form>`;
}
const readForm = (data) => ({ name: data.name || '', tagline: data.tagline || '', description: data.description || '', category: data.category || '', place: data.place || '', cover: data.cover || null, visibility: data.visibility || '', joinPolicy: data.joinPolicy || '', guidelines: data.guidelines || '' });

// Gründung für eine Organisation (#/communities/neu?fuer=<Kennung>). Ob das erlaubt ist, entscheidet der Server.
const operatorState = { orgs: null, uid: null };
function operatorBox(slug) {
  if (!slug) return '';
  const org = operatorState.orgs?.find((o) => o.slug === slug);
  const name = org ? esc(org.name) : 'Ihre Organisation';
  return `<div class="mt-4">${alertBox(`Für ${name}`, `Die Community erscheint mit dem Hinweis „Betrieben von ${name}“. Sie selbst werden Eigentümer/in. Andere Verantwortliche der Organisation erhalten dadurch keine Rechte in der Community – die vergeben Sie dort einzeln.`, 'info', 'building-2')}</div>`;
}

export const create = {
  area: 'person',
  title: 'Community gründen',
  render(params, query = {}) {
    if (!loggedIn()) return `<div class="page"><div class="flow"><div class="card flow__card">${empty({ ic: 'users', title: 'Bitte melden Sie sich an', text: 'Communities gründen können nur angemeldete Personen.', action: btn('Anmelden', { href: loginHref('/communities/neu') }), h1: true })}</div></div></div>`;
    // Phase 23 (geschlossener Pilot): ohne Organisation gründet nur das CIRUNO-Team. Alle anderen sehen, warum – und für
    // welche ihrer Organisationen sie gründen dürfen. Der Server prüft dasselbe (API und Datenbank).
    if (!query.fuer && S().user?.role !== 'team') {
      const mine = (operatorState.orgs || []).filter((o) => o.mayFoundCommunities);
      return `<div class="page"><div class="flow"><a class="backlink" href="#/communities">${icon('chevron-left')}Communities</a>
        <h1>Community gründen</h1>
        <div class="mt-4">${alertBox('Im Pilot gründen nur freigegebene Organisationen', 'Während des geschlossenen Pilots gründen das CIRUNO-Team und Organisationen, für die das Team es freigegeben hat, neue Communities. So hat jede Community von Anfang an eine verantwortliche Moderation. Bestehenden Communities können Sie wie gewohnt beitreten.', 'info', 'shield-check')}</div>
        ${operatorState.orgs === null ? `<p class="muted mt-4" role="status">Ihre Organisationen werden geladen …</p>`
          : mine.length ? `<h2 class="mt-6">Für eine Ihrer Organisationen gründen</h2><ul class="mt-2">${mine.map((o) => `<li class="mt-2">${btn(`Für ${esc(o.name)} gründen`, { href: `#/communities/neu?fuer=${encodeURIComponent(o.slug)}`, icon: 'building-2' })}</li>`).join('')}</ul>`
            : `<p class="mt-4">Für keine Ihrer Organisationen ist das Gründen freigegeben. Wenn Ihr Verein oder Ihre Einrichtung eine Community betreiben möchte, wenden Sie sich an das CIRUNO-Team.</p>
               <div class="mt-4">${btn('Communities entdecken', { href: '#/communities', icon: 'users', variant: 'secondary' })}</div>`}
      </div></div>`;
    }
    // Datenschutzfreundliche Voreinstellung: privat und auf Anfrage
    formState.v ??= { name: '', tagline: '', description: '', category: '', place: '', cover: 'kaffee', visibility: 'private', joinPolicy: 'request', guidelines: RULES_TEMPLATE };
    return `<div class="page"><div class="flow flow--wide"><a class="backlink" href="#/communities">${icon('chevron-left')}Communities</a>
      <h1>Community gründen</h1><p class="muted mt-2">Sie werden Eigentümerin oder Eigentümer und können später Administration und Moderation vergeben. Alles lässt sich nachträglich ändern.</p>
      ${operatorBox(query.fuer)}
      ${Object.keys(formState.errors).length ? `<div class="mt-4">${alertBox('Bitte prüfen Sie die markierten Angaben', '', 'danger')}</div>` : ''}
      <div class="mt-6">${communityForm(formState.v, formState.errors, { submitLabel: 'Community gründen', submitName: 'c-create' })}</div></div></div>`;
  },
  mount(root, params, query = {}, ctx) {
    root.querySelector('[aria-invalid="true"]')?.focus();
    if (operatorState.uid !== (S().user?.id || null)) { operatorState.orgs = null; operatorState.uid = S().user?.id || null; } // anderes Konto: neu laden
    if (loggedIn() && !operatorState.orgs && (query.fuer || S().user?.role !== 'team')) {
      api('/api/me/organizations').then((r) => { operatorState.orgs = r.organizations || []; ctx?.rerender({ focus: false }); }).catch(() => { operatorState.orgs = []; ctx?.rerender({ focus: false }); });
    }
  },
  submit: {
    async 'c-create'(form, data, ctx) {
      formState.v = readForm(data); formState.errors = {};
      const btnEl = form.querySelector('button[type=submit]'); btnEl.disabled = true;
      try {
        const operator = ctx.query?.fuer || null;
        const r = await api('/api/communities', { method: 'POST', body: { ...formState.v, ...(operator ? { operator } : {}) } });
        formState.v = null; cache.list = null;
        toast('Ihre Community ist gegründet.');
        ctx.go(`#/community/${encodeURIComponent(r.community.slug)}?tab=verwaltung`);
      } catch (err) {
        btnEl.disabled = false;
        formState.errors = err.fields || {};
        if (!Object.keys(formState.errors).length) toast(err.message, 'triangle-alert');
        ctx.rerender({ focus: false });
        document.querySelector('[aria-invalid="true"], .field__error')?.scrollIntoView({ block: 'center' });
      }
    },
  },
};

// ---------------------------------------------------------------- Detail
const TABS = [['uebersicht', 'Übersicht'], ['beitraege', 'Beiträge'], ['veranstaltungen', 'Veranstaltungen'], ['mitglieder', 'Mitglieder'], ['verwaltung', 'Verwaltung']];
const TYPE_LABEL = { official: ['Offizielle Gemeinde-Community', 'landmark'], club: ['Verein', 'users'], business: ['Unternehmen', 'shopping-bag'], school: ['Schule', 'book-open'], institution: ['Einrichtung', 'landmark'], interest: null };
const typeBadge = (c) => (TYPE_LABEL[c.type] ? badge(TYPE_LABEL[c.type][0], c.type === 'official' ? 'verified' : '', TYPE_LABEL[c.type][1]) : '');
const POLICY = {
  postPolicy: { members: ['Alle Mitglieder', 'Jedes Mitglied kann Beiträge veröffentlichen.'], editors: ['Redaktion und höher', 'Mitglieder lesen, kommentieren und liken. Beiträge schreiben Redaktion, Moderation und Administration.'], admins: ['Nur Administration', 'Wie ein Ankündigungskanal.'] },
  commentPolicy: { members: ['Mitglieder können kommentieren', ''], off: ['Kommentare aus', 'Niemand kann kommentieren.'] },
  postReview: { none: ['Sofort sichtbar', 'Beiträge erscheinen direkt. Die Moderation kann sie danach entfernen.'], new_members: ['Neue Mitglieder: vorab prüfen', 'In den ersten 7 Tagen nach dem Beitritt gibt die Moderation Beiträge frei.'], all: ['Alle Beiträge vorab prüfen', 'Jeder Beitrag von Mitgliedern wartet auf Freigabe. Redaktion und höher sind ausgenommen.'] },
};
const settingsState = { errors: {} };
const autoOpened = new Set();

function primaryAction(c) {
  const me = c.me;
  if (c.status !== 'active') return '';
  if (!loggedIn()) return btn(c.joinPolicy === 'invite' ? 'Nur mit Einladung' : 'Anmelden und beitreten', { href: loginHref(`/community/${c.slug}`), icon: 'log-out' });
  if (me.role) return `<span class="row" style="gap:8px">${badge(`${icon('check')}Mitglied${me.role !== 'member' ? ` · ${esc(me.roleLabel)}` : ''}`, 'success')}${me.role !== 'owner' ? `<button type="button" class="link-btn" data-action="c-leave">Austreten</button>` : ''}</span>`;
  if (me.banned) return badge('Beitritt nicht möglich', 'danger');
  if (me.pendingRequest) return `<span class="row" style="gap:8px">${badge('Anfrage gesendet', 'warning', 'hourglass')}<button type="button" class="link-btn" data-action="c-withdraw">Zurückziehen</button></span>`;
  if (me.can.join) return btn('Beitreten', { action: 'c-join', icon: 'plus' });
  if (me.can.request) return btn('Beitritt anfragen', { action: 'c-request', icon: 'plus' });
  return badge('Nur mit Einladung', '', 'lock');
}

function announcementsHtml(c, list, { compact = false } = {}) {
  if (!list?.length) return `<p class="muted">Noch keine Ankündigungen.</p>`;
  return list.slice(0, compact ? 2 : 20).map((a) => `<article class="announcement ${a.pinned ? 'is-pinned' : ''}">
      <header class="row row--between" style="gap:8px;align-items:flex-start"><div><p class="announcement__meta">${a.pinned ? `${icon('bookmark', 'icon--sm')}Angeheftet · ` : ''}${esc(a.author || 'Administration')} · ${numDate(a.createdAt.slice(0, 10))}</p><h3 class="announcement__title"><a href="#/community/${encodeURIComponent(c.slug)}?tab=beitraege&beitrag=${encodeURIComponent(a.id)}">${esc(a.title)}</a></h3></div>
        </header>
      <p class="announcement__body">${esc(a.body).replace(/\n/g, '<br>')}</p></article>`).join('');
}

function eventsHtml(c) {
  const evs = c.communityEvents || [];
  const create = c.me.can.manage && c.status === 'active' ? `<div class="row row--between mb-4" style="gap:12px;flex-wrap:wrap"><p class="small muted" style="margin:0">Termine nur für Mitglieder brauchen keine Prüfung. Öffentliche Termine prüft das CIRUNO-Team.</p>${btn('Veranstaltung anlegen', { href: '#/veranstaltungen/neu', icon: 'plus', size: 'sm' })}</div>` : '';
  const list = evs.length ? `<div class="grid-2">${evs.map(eventCard).join('')}</div>` : '';
  const offers = c.events?.length ? `<h2 class="mt-8" style="font-size:1.125rem">Regelmäßige Gruppenangebote</h2><div class="card mt-4">${c.events.map((ev) => `<a class="list-item" href="#/aktivitaet/${encodeURIComponent(ev.id)}">${ev.photo ? `<img class="list-item__thumb" src="assets/img/${esc(ev.photo)}.jpg" alt="">` : ''}
    <span class="list-item__main"><span class="list-item__title">${esc(ev.title)}</span><span class="list-item__sub">${esc(ev.recurringLabel)}${ev.time ? `, ${esc(ev.time)} Uhr` : ''}${ev.place ? ` · ${esc(ev.place)}` : ''}</span></span>${icon('chevron-right')}</a>`).join('')}</div>` : '';
  if (!list && !offers) return create + empty({ ic: 'calendar', title: 'Noch keine Veranstaltungen', text: c.me.can.manage ? 'Legen Sie den ersten Termin an – nur für Mitglieder oder öffentlich.' : 'Diese Community hat gerade keine kommenden Termine.' });
  return create + list + offers;
}

function membersHtml(c, m) {
  if (!m) return loadingBox('Mitglieder werden geladen …');
  if (m.error) return errorBox(m.error);
  const canManage = c.me.can.moderate;
  const RANKS = { owner: 5, admin: 4, moderator: 3, editor: 2, member: 1 };
  const myRank = RANKS[c.me.role] || 0;
  const rank = (r) => RANKS[r];
  const roleOpts = (cur) => ['member', 'editor', 'moderator', 'admin'].filter((r) => rank(r) < myRank).map((r) => `<option value="${r}" ${cur === r ? 'selected' : ''}>${{ member: 'Mitglied', editor: 'Redaktion', moderator: 'Moderation', admin: 'Administration' }[r]}</option>`).join('');
  const muted = (p) => p.mutedUntil && p.mutedUntil > new Date().toISOString();
  return `<div class="card">${m.members.map((p) => `<div class="member-row">
      <span class="avatar avatar--sm" aria-hidden="true">${esc((p.name || '?')[0])}</span>
      <span class="member-row__main"><strong>${esc(p.name)}</strong>${p.me ? ' <span class="muted">(Sie)</span>' : ''}<span class="small muted">${p.username ? `@${esc(p.username)} · ` : ''}seit ${numDate(p.joinedAt.slice(0, 10))}</span></span>
      ${p.role !== 'member' ? badge(esc(p.roleLabel), p.role === 'owner' ? 'verified' : 'info') : ''}
      ${muted(p) ? badge(`Eingeschränkt bis ${numDate(p.mutedUntil.slice(0, 10))}`, 'warning', 'lock') : ''}
      ${canManage && !p.me && rank(p.role) < myRank ? `<span class="member-row__actions">
        ${c.me.can.manage ? `<label class="sr-only" for="role-${esc(p.userId)}">Rolle von ${esc(p.name)}</label><select class="select select--sm" id="role-${esc(p.userId)}" data-change="c-role" data-uid="${esc(p.userId)}">${roleOpts(p.role)}</select>` : ''}
        ${muted(p) ? `<button type="button" class="btn btn--sm btn--ghost" data-action="c-unmute" data-uid="${esc(p.userId)}">Einschränkung aufheben</button>` : `<button type="button" class="btn btn--sm btn--ghost" data-action="c-mute" data-uid="${esc(p.userId)}" data-name="${esc(p.name)}">Einschränken</button>`}
        <button type="button" class="btn btn--sm btn--secondary" data-action="c-remove" data-uid="${esc(p.userId)}" data-name="${esc(p.name)}">Entfernen</button></span>` : ''}
      ${!canManage && !p.me ? `<button type="button" class="link-btn small" data-action="p-report" data-type="user" data-id="${esc(p.userId)}" data-community="${esc(c.id)}">Melden</button>` : ''}
    </div>`).join('')}</div>
    <p class="small muted mt-4">Mitglieder sehen hier nur Vornamen und Rollen. E-Mail-Adressen und Telefonnummern zeigt CIRUNO niemandem.</p>`;
}

function manageHtml(c, m, inv, log) {
  const sections = [];
  if (c.status === 'active' && cache.chat[c.id]?.canManage) sections.push(communityChatSettings(cache.chat[c.id]));
  if (c.status === 'archived') sections.push(`<section class="card card--pad">${alertBox('Archiviert', 'Die Community ist für Außenstehende nicht mehr sichtbar. Niemand kann beitreten, Ankündigungen sind gesperrt.', 'warning')}${c.me.can.own ? `<div class="mt-4">${btn('Wiederherstellen', { action: 'c-restore', icon: 'refresh-cw' })}</div>` : ''}</section>`);
  if (c.status === 'suspended') {
    const ap = cache.appeals[c.id];
    const open = ap?.appeals?.find((a) => a.status === 'open');
    sections.push(`<section class="card card--pad">${alertBox('Vom CIRUNO-Team ausgesetzt', `${c.statusReason ? `Begründung: „${esc(c.statusReason)}“. ` : ''}Die Community ist für Außenstehende nicht sichtbar; Beitritte, Ankündigungen und neue Veranstaltungen sind gesperrt.`, 'danger')}
      ${open ? `<div class="mt-4">${alertBox('Einspruch liegt beim Team', 'Eine andere Person im CIRUNO-Team entscheidet. Die Antwort kommt in Ihr Postfach.', 'info', 'hourglass')}</div>`
        : c.me.can.manage ? `<div class="btn-row mt-4">${btn('Einspruch einlegen', { action: 'c-appeal', variant: 'secondary', icon: 'flag' })}</div>` : ''}
      ${(ap?.appeals || []).filter((a) => a.status !== 'open').map((a) => `<p class="small muted mt-2">Früherer Einspruch: ${esc(a.statusLabel)}${a.decision ? ` – „${esc(a.decision)}“` : ''}</p>`).join('')}</section>`);
  }
  // Beiträge zur Freigabe
  const pend = cache.pending[c.id];
  if (pend && (pend.error || pend.posts.length || c.postReview !== 'none')) {
    sections.push(`<section class="card card--pad"><h2 style="font-size:1.2rem">Beiträge zur Freigabe (${pend.posts?.length || 0})</h2>
      ${pend.error ? errorBox(pend.error) : pend.posts.length ? `<div class="post-list mt-4">${pend.posts.map((p) => postCard(feed.posts[p.id] || p)).join('')}</div>` : '<p class="muted mt-2">Nichts zu prüfen.</p>'}</section>`);
  }
  // Meldungen aus der Community
  const rep_ = cache.reports[c.id];
  sections.push(`<section class="card card--pad"><h2 style="font-size:1.2rem">Meldungen (${rep_?.reports?.length || 0})</h2>
    <p class="small muted mt-2">Gemeldete Beiträge, Kommentare, Bilder und Personen dieser Community. Wer gemeldet hat, sehen Sie nicht. Über eigene Inhalte entscheiden Sie nicht selbst – übergeben Sie diese an das CIRUNO-Team.</p>
    ${!rep_ ? loadingBox('Wird geladen …') : rep_.error ? errorBox(rep_.error) : rep_.reports.length ? `<ul class="plain-list mt-4">${rep_.reports.map((r) => `<li class="report-row">
        <p style="margin:0"><strong>${esc({ post: 'Beitrag', announcement: 'Ankündigung', comment: 'Kommentar', image: 'Bild', user: 'Person' }[r.targetType])}</strong> · ${badge(esc(r.reasonLabel), ['safety', 'harassment', 'fraud'].includes(r.reason) ? 'danger' : 'warning')} <span class="small muted">· ${numDate(r.createdAt.slice(0, 10))}</span>${r.escalated ? ` ${badge('Beim CIRUNO-Team', 'info', 'hourglass')}` : ''}</p>
        <p class="report-row__target">${r.target.missing ? esc(r.target.label) : `${r.target.author ? `${esc(r.target.author)}: ` : ''}${r.target.imageUrl ? `<img src="${esc(r.target.imageUrl)}" alt="Gemeldetes Bild" class="report-row__img">` : `„${esc(r.target.label)}“`}`}${r.target.link ? ` <a href="${esc(r.target.link)}">Ansehen</a>` : ''}</p>
        ${r.details ? `<p class="small muted" style="margin:4px 0 0">Hinweis: „${esc(r.details)}“</p>` : ''}
        ${r.escalated ? '' : r.ownContent ? `<div class="btn-row mt-2">${btn('An das Team übergeben', { action: 'c-report-decide', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(r.id)}" data-decision="escalate"` })}</div>` : `<div class="btn-row mt-2">
          ${r.targetType !== 'user' && !r.target.removed && !r.target.missing ? btn('Entfernen', { action: 'c-report-decide', size: 'sm', variant: 'danger', attrs: `data-id="${esc(r.id)}" data-decision="remove"` }) : ''}
          ${btn('Erledigt', { action: 'c-report-decide', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(r.id)}" data-decision="resolve"` })}
          ${btn('Kein Verstoß', { action: 'c-report-decide', size: 'sm', variant: 'ghost', attrs: `data-id="${esc(r.id)}" data-decision="dismiss"` })}
          ${btn('An das Team übergeben', { action: 'c-report-decide', size: 'sm', variant: 'ghost', attrs: `data-id="${esc(r.id)}" data-decision="escalate"` })}</div>`}
      </li>`).join('')}</ul>` : '<p class="muted mt-2">Keine offenen Meldungen.</p>'}</section>`);
  // Beitrittsanfragen
  if (m && !m.error && m.requests) {
    sections.push(`<section class="card card--pad"><h2 style="font-size:1.2rem">Beitrittsanfragen (${m.requests.length})</h2>
      ${m.requests.length ? m.requests.map((r) => `<div class="request-row mt-4"><div><strong>${esc(r.name)}</strong> <span class="small muted">· ${numDate(r.createdAt.slice(0, 10))}</span>${r.message ? `<p class="mt-2" style="margin-bottom:0">„${esc(r.message)}“</p>` : ''}</div>
        <div class="btn-row">${btn('Annehmen', { action: 'c-decide', size: 'sm', attrs: `data-id="${esc(r.id)}" data-decision="approve"` })}${btn('Ablehnen', { action: 'c-decide', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(r.id)}" data-decision="decline"` })}</div></div>`).join('') : '<p class="muted mt-2">Keine offenen Anfragen.</p>'}</section>`);
    if (m.bans?.length) sections.push(`<section class="card card--pad"><h2 style="font-size:1.2rem">Gesperrte Personen</h2>${m.bans.map((b) => `<div class="request-row mt-4"><div><strong>${esc(b.name)}</strong><p class="small muted" style="margin:4px 0 0">„${esc(b.reason)}“ · ${numDate(b.createdAt.slice(0, 10))}</p></div>${c.me.can.manage ? btn('Sperre aufheben', { action: 'c-unban', size: 'sm', variant: 'secondary', attrs: `data-uid="${esc(b.userId)}"` }) : ''}</div>`).join('')}</section>`);
  }
  if (c.me.can.manage) {
    // Einladungen
    sections.push(`<section class="card card--pad"><div class="row row--between" style="gap:12px;flex-wrap:wrap"><h2 style="font-size:1.2rem">Einladungslinks</h2>${c.status === 'active' ? btn('Neuen Link erstellen', { action: 'c-invite', size: 'sm', icon: 'plus' }) : ''}</div>
      <p class="small muted mt-2">Ein Link wird nur einmal angezeigt. Er läuft automatisch ab und lässt sich jederzeit widerrufen.</p>
      ${!inv ? loadingBox('Wird geladen …') : inv.error ? errorBox(inv.error) : inv.invites.length ? `<ul class="plain-list mt-4">${inv.invites.map((i) => `<li class="request-row"><div><strong>${esc(i.label || 'Einladungslink')}</strong><span class="small muted"> · ${i.uses}${i.maxUses ? ` von ${i.maxUses}` : ''} genutzt · ${i.active ? `gültig bis ${numDate(i.expiresAt.slice(0, 10))}` : i.revoked ? 'widerrufen' : 'abgelaufen'}</span></div>${i.active ? btn('Widerrufen', { action: 'c-revoke', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(i.id)}"` }) : ''}</li>`).join('')}</ul>` : '<p class="muted mt-2">Noch keine Einladungslinks.</p>'}</section>`);
    // Organisationen: Verknüpfung nur mit Zustimmung der Community
    const ol = cache.orgLinks[c.id];
    const olRow = (l) => `<div class="request-row"><div><p style="margin:0"><strong>${l.organization.slug ? `<a href="#/organisation/${encodeURIComponent(l.organization.slug)}">${esc(l.organization.name)}</a>` : esc(l.organization.name)}</strong> <span class="small muted">· ${esc(l.organization.kindLabel)}</span> ${badge(esc(l.statusLabel), l.status === 'requested' ? 'warning' : l.status === 'accepted' ? 'success' : '')}</p>${l.message ? `<p class="small mt-2" style="margin-bottom:0">„${esc(l.message)}“</p>` : ''}</div>
      <div class="btn-row">${l.status === 'requested' ? btn('Annehmen', { action: 'c-orglink', size: 'sm', attrs: `data-id="${esc(l.id)}" data-link-action="accept" data-name="${esc(l.organization.name)}"` }) + btn('Ablehnen', { action: 'c-orglink', size: 'sm', variant: 'secondary', attrs: `data-id="${esc(l.id)}" data-link-action="decline" data-name="${esc(l.organization.name)}"` }) : l.status === 'accepted' ? btn('Beenden', { action: 'c-orglink', size: 'sm', variant: 'ghost', attrs: `data-id="${esc(l.id)}" data-link-action="end" data-name="${esc(l.organization.name)}"` }) : ''}</div></div>`;
    const olCur = ol?.links?.filter((l) => ['requested', 'accepted'].includes(l.status)) || [];
    sections.push(`<section class="card card--pad"><h2 style="font-size:1.2rem">Organisationen</h2>
      <p class="small muted mt-2">Vereine, Unternehmen und Einrichtungen können anfragen, ihre Veranstaltungen dieser Community zuzuordnen. Ohne Ihre Zustimmung geht das nicht. Die Organisation erhält dadurch keine Rechte in der Community.</p>
      ${!ol ? loadingBox('Wird geladen …') : ol.error ? errorBox(ol.error) : olCur.length ? `<div class="mt-2">${olCur.map(olRow).join('')}</div>` : '<p class="muted mt-2">Keine Anfragen und keine Verknüpfungen.</p>'}</section>`);
    // Direkte Einladungen an Personen, die man aus anderen Communities kennt
    if (c.status === 'active') {
      const cd = cache.candidates[c.id];
      sections.push(`<section class="card card--pad"><h2 style="font-size:1.2rem">Personen einladen</h2>
        <p class="small muted mt-2">Vorgeschlagen werden nur Personen, mit denen Sie schon eine andere Community teilen. Sie erhalten die Einladung in ihr Postfach und entscheiden selbst. Kontaktdaten sieht dabei niemand.</p>
        ${!cd ? loadingBox('Wird geladen …') : cd.error ? errorBox(cd.error) : cd.candidates.length ? `<ul class="plain-list mt-4">${cd.candidates.map((p) => `<li class="request-row"><div><span class="avatar avatar--sm" aria-hidden="true">${esc(p.name[0])}</span> <strong>${esc(p.name)}</strong></div>${p.invited ? badge('Eingeladen', 'success', 'check') : btn('Einladen', { action: 'c-direct-invite', size: 'sm', variant: 'secondary', attrs: `data-uid="${esc(p.userId)}" data-name="${esc(p.name)}"` })}</li>`).join('')}</ul>` : '<p class="muted mt-2">Niemand vorzuschlagen. Nutzen Sie einen Einladungslink.</p>'}</section>`);
    }
    // Bilder der Community
    if (c.status === 'active') sections.push(`<section class="card card--pad"><h2 style="font-size:1.2rem">Profil- und Titelbild</h2>
      <p class="small muted mt-2">PNG oder JPEG, höchstens 2 MB. CIRUNO entfernt Standortdaten und andere Metadaten aus dem Bild.</p>
      <div class="image-admin mt-4">
        <div><p class="field__label">Profilbild</p>${c.avatarUrl ? `<img class="community-avatar community-avatar--lg" src="${esc(c.avatarUrl)}" alt="Aktuelles Profilbild">` : `<span class="community-avatar community-avatar--lg community-avatar--empty" aria-hidden="true">${esc(c.name[0])}</span>`}
          <div class="btn-row mt-2"><label class="btn btn--secondary btn--sm file-btn">${icon('upload')}<span>Hochladen</span><input type="file" accept="image/png,image/jpeg" class="sr-only" data-change="c-img-upload" data-purpose="avatar"></label>${c.avatarUrl ? btn('Entfernen', { action: 'c-img-remove', size: 'sm', variant: 'ghost', attrs: 'data-purpose="avatar"' }) : ''}</div></div>
        <div><p class="field__label">Titelbild</p>${c.coverUrl ? `<img class="image-admin__cover" src="${esc(c.coverUrl)}" alt="Aktuelles Titelbild">` : `<p class="small muted">Zurzeit das Beispielbild „${esc(PHOTOS[c.cover] || 'Kaffee')}“.</p>`}
          <div class="btn-row mt-2"><label class="btn btn--secondary btn--sm file-btn">${icon('upload')}<span>Hochladen</span><input type="file" accept="image/png,image/jpeg" class="sr-only" data-change="c-img-upload" data-purpose="cover"></label>${c.coverUrl ? btn('Entfernen', { action: 'c-img-remove', size: 'sm', variant: 'ghost', attrs: 'data-purpose="cover"' }) : ''}</div></div>
      </div><p class="small muted mt-2" data-upload-status role="status"></p></section>`);
    // Regeln für Beiträge
    if (c.status === 'active') {
      const radios = (name) => `<fieldset class="policy"><legend class="field__label">${{ postPolicy: 'Wer darf Beiträge veröffentlichen?', commentPolicy: 'Kommentare', postReview: 'Freigabe vor dem Veröffentlichen' }[name]}</legend><div class="stack-sm">${Object.entries(POLICY[name]).map(([k, [l, d]]) => choice({ name, value: k, label: l, desc: d, radio: true, checked: c[name] === k, attrs: name === 'postPolicy' && c.type === 'official' && k === 'members' ? '' : '' })).join('')}</div></fieldset>`;
      sections.push(`<section class="card card--pad"><h2 style="font-size:1.2rem">Regeln für Beiträge</h2>
        <form data-submit="c-policy" class="stack mt-4" novalidate>${radios('postPolicy')}${radios('commentPolicy')}${radios('postReview')}<div>${btn('Regeln speichern', { type: 'submit', icon: 'check' })}</div></form></section>`);
    }
    // Einstellungen
    if (c.status === 'active') sections.push(`<details class="card card--pad settings-panel"><summary><h2 style="font-size:1.2rem;display:inline">Profil und Einstellungen bearbeiten</h2></summary>
      <div class="mt-4">${communityForm({ ...c }, settingsState.errors, { submitLabel: 'Änderungen speichern', submitName: 'c-settings' })}</div></details>`);
  }
  if (c.me.can.own && c.status === 'active') {
    sections.push(`<section class="card card--pad danger-zone"><h2 style="font-size:1.2rem">Eigentum und Archiv</h2>
      <p class="muted mt-2">Wenn Sie die Community abgeben möchten, übertragen Sie das Eigentum an ein Mitglied. Sie werden dann Administration.</p>
      <div class="btn-row mt-4">${btn('Eigentum übertragen', { action: 'c-transfer', variant: 'secondary', icon: 'user-round-check' })}${btn('Community archivieren', { action: 'c-archive', variant: 'danger', icon: 'lock' })}</div></section>`);
  }
  if (c.me.can.manage) {
    sections.push(`<section class="card card--pad"><h2 style="font-size:1.2rem">Verlauf</h2><p class="small muted mt-2">Alle Verwaltungsaktionen. Nicht änderbar.</p>
      ${!log ? loadingBox('Wird geladen …') : log.error ? errorBox(log.error) : `<ol class="history mt-4">${log.log.slice(0, 30).map((l) => `<li class="history__item"><p class="history__title"><strong>${esc(l.label)}</strong> <span class="muted small">· ${esc(l.actor || '–')}${l.target ? ` → ${esc(l.target)}` : ''} · ${new Date(l.at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></p>${l.detail ? `<p class="history__reason">${esc(l.detail)}</p>` : ''}</li>`).join('')}</ol>`}</section>`);
  }
  return `<div class="stack">${sections.join('')}</div>`;
}

export const detail = {
  area: 'person',
  title: (p) => cache.detail[p.slug]?.community?.name || 'Community',
  render(params, query) {
    const back = `<a class="backlink" href="#/communities">${icon('chevron-left')}Communities</a>`;
    const d = cache.detail[params.slug];
    if (!d) return `<div class="page">${back}<h1>Community</h1>${loadingBox('Wird geladen …')}</div>`;
    if (d.error) return `<div class="page">${back}${d.status === 404 ? empty({ ic: 'lock', title: 'Diese Community gibt es nicht oder sie ist nicht sichtbar', text: 'Versteckte Communities sieht man nur als Mitglied oder mit einer Einladung.', action: btn('Communities entdecken', { href: '#/communities' }), h1: true }) : `<h1>Community</h1>${errorBox(d.error)}`}</div>`;
    const c = d.community;
    const tabs = TABS.filter(([k]) => (k === 'mitglieder' ? c.me.can.seeMembers : k === 'verwaltung' ? c.me.can.moderate : k === 'uebersicht' || c.me.can.seeContent));
    const want = query.tab === 'ankuendigungen' ? 'beitraege' : query.tab;
    const tab = tabs.some(([k]) => k === want) ? want : 'uebersicht';
    let body = '';
    if (tab === 'uebersicht') {
      body = `<div class="grid-2" style="align-items:start">
        <div class="stack">
          <section class="card card--pad"><h2 style="font-size:1.2rem">Über die Community</h2><p class="mt-2 prewrap">${esc(c.description)}</p></section>
          ${c.me.can.seeContent ? `<section class="card card--pad"><div class="row row--between"><h2 style="font-size:1.2rem">Neueste Ankündigungen</h2><a href="#/community/${esc(c.slug)}?tab=beitraege">Alle Beiträge</a></div><div class="mt-4">${announcementsHtml(c, c.announcements, { compact: true })}</div></section>`
            : `<section class="card card--pad">${alertBox('Private Community', 'Beiträge, Veranstaltungen und Mitglieder sehen nur Mitglieder.', 'info', 'lock')}</section>`}
        </div>
        <div class="stack">
          <section class="card card--pad"><h2 style="font-size:1.2rem">Auf einen Blick</h2>
            <dl class="facts mt-4">
              <div><dt class="fact__label">Mitglieder</dt><dd class="fact__value" style="margin:0">${c.memberCount}</dd></div>
              <div><dt class="fact__label">Sichtbarkeit</dt><dd class="fact__value" style="margin:0">${VIS[c.visibility][0]}<br><span class="small muted">${VIS[c.visibility][1]}</span></dd></div>
              <div><dt class="fact__label">Beitritt</dt><dd class="fact__value" style="margin:0">${JOIN[c.joinPolicy][0]}</dd></div>
              ${c.owner ? `<div><dt class="fact__label">Gegründet von</dt><dd class="fact__value" style="margin:0">${esc(c.owner)} · ${numDate(c.createdAt.slice(0, 10))}</dd></div>` : ''}
              ${c.operator ? `<div><dt class="fact__label">Betrieben von</dt><dd class="fact__value" style="margin:0"><a href="#/organisation/${encodeURIComponent(c.operator.slug)}">${esc(c.operator.name)}</a></dd></div>` : ''}
              ${c.official ? `<div><dt class="fact__label">Offiziell für</dt><dd class="fact__value" style="margin:0"><a href="#/gemeinde/${encodeURIComponent(c.official.slug)}">${esc(c.official.name)}</a></dd></div>` : c.tenant ? `<div><dt class="fact__label">Gemeinde</dt><dd class="fact__value" style="margin:0">${esc(c.tenant.name)}</dd></div>` : ''}
              <div><dt class="fact__label">Beiträge</dt><dd class="fact__value" style="margin:0">${esc(POLICY.postPolicy[c.postPolicy]?.[0] || '')}${c.postReview !== 'none' ? '<br><span class="small muted">mit Freigabe durch die Moderation</span>' : ''}</dd></div>
            </dl></section>
          ${c.guidelines ? `<section class="card card--pad"><h2 style="font-size:1.2rem">Regeln</h2><p class="mt-2 prewrap">${esc(c.guidelines)}</p><p class="small muted mt-2">Zusätzlich gelten die <a href="#/regeln">Gemeinschaftsregeln von CIRUNO</a>.</p></section>` : ''}
          ${loggedIn() && !c.me.can.own ? `<p class="small"><button type="button" class="link-btn" data-action="c-report" data-type="community" data-id="${esc(c.id)}">${icon('flag', 'icon--sm')}Community melden</button></p>` : ''}
        </div></div>`;
    }
    if (tab === 'veranstaltungen') body = eventsHtml(c);
    if (tab === 'beitraege') {
      const l = feed.lists[`c:${c.id}`];
      const mine = (l?.mine || []).map((id) => feed.posts[id]).filter(Boolean);
      body = `<div class="feed-col">
        ${loggedIn() && c.me.role && c.status === 'active' ? `<div class="mb-4">${composerHtml(c)}</div>` : ''}
        ${!loggedIn() && c.status === 'active' ? `<p class="small muted mb-4">${icon('info', 'icon--sm')}<a href="${loginHref(`/community/${c.slug}?tab=beitraege`)}">Melden Sie sich an</a> und treten Sie bei, um zu kommentieren und eigene Beiträge zu schreiben.</p>` : ''}
        ${l?.pendingCount ? `<div class="mb-4">${alertBox(`${l.pendingCount} ${l.pendingCount === 1 ? 'Beitrag wartet' : 'Beiträge warten'} auf Freigabe`, `<a href="#/community/${encodeURIComponent(c.slug)}?tab=verwaltung">Zur Verwaltung</a>`, 'warning', 'hourglass')}</div>` : ''}
        ${mine.length ? `<section class="mb-6"><h2 class="feed-heading">Nur für Sie sichtbar</h2><p class="small muted">Beiträge, die auf Freigabe warten oder nicht veröffentlicht sind. Entfernte Inhalte werden nach 90 Tagen gelöscht.</p><div class="post-list">${mine.map((p) => postCard(p)).join('')}</div></section>` : ''}
        ${listHtml(`c:${c.id}`, { emptyState: emptyFeed('Noch keine Beiträge', c.me.can.post ? 'Schreiben Sie den ersten Beitrag – zum Beispiel eine Begrüßung oder einen Hinweis auf das nächste Treffen.' : 'Hier erscheinen Beiträge der Community.') })}
      </div>`;
    }
    if (tab === 'mitglieder') body = membersHtml(c, cache.members[c.id]);
    if (tab === 'verwaltung') body = manageHtml(c, cache.members[c.id], cache.invites[c.id], cache.log[c.id]);
    return `<div class="community-hero">${c.coverUrl ? `<img src="${esc(c.coverUrl)}" alt="">` : photo(c.cover || 'kaffee', PHOTOS[c.cover] || '')}</div>
      <div class="page community-head">${back}
        <div class="community-head__row"><div>${c.avatarUrl ? `<img class="community-avatar" src="${esc(c.avatarUrl)}" alt="">` : ''}<p class="row" style="gap:8px;flex-wrap:wrap">${typeBadge(c)} ${catBadge(c.category)} ${visBadge(c)} ${c.status !== 'active' ? badge(c.status === 'archived' ? 'Archiviert' : 'Ausgesetzt', 'danger') : ''}</p>
          <h1 class="mt-2">${esc(c.name)}</h1>${c.tagline ? `<p class="lead muted">${esc(c.tagline)}</p>` : ''}
          <p class="community-meta"><span>${icon('users', 'icon--sm')}${c.memberCount} ${c.memberCount === 1 ? 'Mitglied' : 'Mitglieder'}</span>${c.place ? `<span>${icon('map-pin', 'icon--sm')}${esc(c.place)}</span>` : ''}${cache.chat[c.id] && !cache.chat[c.id].member && cache.chat[c.id].chat?.enabled ? `<span>${icon('message-circle', 'icon--sm')}Chat für Mitglieder</span>` : ''}</p>
          ${communityChatLinks(cache.chat[c.id])}</div>
          <div class="community-head__action">${primaryAction(c)}</div></div>
        <nav class="tabs mt-6" aria-label="Bereiche der Community">${tabs.map(([k, l]) => `<a class="tab ${tab === k ? 'is-active' : ''}" href="#/community/${encodeURIComponent(c.slug)}${k === 'uebersicht' ? '' : `?tab=${k}`}" ${tab === k ? 'aria-current="page"' : ''}>${l}${k === 'verwaltung' && manageCount(c) ? ` <span class="nav-count">${manageCount(c)}</span>` : ''}</a>`).join('')}</nav>
        <div class="mt-6">${body}</div></div>`;
  },
  mount(root, params, query, ctx) {
    const slug = params.slug;
    refresh(`d:${slug}`, async () => {
      try {
        cache.detail[slug] = await api(`/api/communities/${encodeURIComponent(slug)}`);
        const c = cache.detail[slug].community;
        const tasks = [];
        if (loggedIn()) tasks.push(api(`/api/communities/${c.id}/chat`).then((r) => { cache.chat[c.id] = r; }).catch(() => { delete cache.chat[c.id]; }));
        if (c.me.can.seeMembers) tasks.push(api(`/api/communities/${c.id}/members`).then((r) => { cache.members[c.id] = r; }).catch((e) => { cache.members[c.id] = { error: e.message }; }));
        const tab = query.tab === 'ankuendigungen' ? 'beitraege' : query.tab;
        if (c.me.can.seeContent && (tab === 'beitraege' || query.beitrag)) {
          tasks.push(api(`/api/communities/${c.id}/posts`).then((r) => { storeList(`c:${c.id}`, r); }).catch((e) => { feed.lists[`c:${c.id}`] = { error: e.message }; }));
          if (c.me.role && c.status === 'active') tasks.push(api(`/api/communities/${c.id}/post-options`).then((r) => { feed.options[c.id] = r; }).catch(() => { feed.options[c.id] = { events: [], offers: [], canPost: false, canAnnounce: false, maxImages: 4 }; }));
        }
        if (c.me.can.moderate) {
          tasks.push(api(`/api/communities/${c.id}/posts/pending`).then((r) => { cache.pending[c.id] = r; for (const p of r.posts) feed.posts[p.id] = p; }).catch((e) => { cache.pending[c.id] = { error: e.message }; }));
          tasks.push(api(`/api/communities/${c.id}/reports`).then((r) => { cache.reports[c.id] = r; }).catch((e) => { cache.reports[c.id] = { error: e.message }; }));
        }
        if (c.me.can.manage && tab === 'verwaltung' && c.status === 'active') tasks.push(api(`/api/communities/${c.id}/invite-candidates`).then((r) => { cache.candidates[c.id] = r; }).catch((e) => { cache.candidates[c.id] = { error: e.message }; }));
        if (c.me.can.manage && query.tab === 'verwaltung') {
          tasks.push(api(`/api/communities/${c.id}/invites`).then((r) => { cache.invites[c.id] = r; }).catch((e) => { cache.invites[c.id] = { error: e.message }; }));
          tasks.push(api(`/api/communities/${c.id}/log`).then((r) => { cache.log[c.id] = r; }).catch((e) => { cache.log[c.id] = { error: e.message }; }));
          tasks.push(api(`/api/communities/${encodeURIComponent(c.slug)}/org-links`).then((r) => { cache.orgLinks[c.id] = r; }).catch((e) => { cache.orgLinks[c.id] = { error: e.message }; }));
          if (c.status === 'suspended') tasks.push(api(`/api/appeals?subjectType=community&subjectId=${encodeURIComponent(c.id)}`).then((r) => { cache.appeals[c.id] = r; }).catch(() => { cache.appeals[c.id] = { appeals: [] }; }));
        }
        await Promise.all(tasks);
      } catch (e) { cache.detail[slug] = { error: e.message, status: e.status }; }
    }, ctx);
    setFeedReload((c2) => { invalidate(c2); c2.rerender({ focus: false }); });
    // Aus einer Benachrichtigung: Beitrag öffnen
    if (query.beitrag && cache.detail[slug]?.community && !autoOpened.has(query.beitrag)) { autoOpened.add(query.beitrag); openPost(query.beitrag, ctx); }
  },
  actions: {
    'c-reload': (el, e, ctx) => { delete cache.detail[ctx.params.slug]; ctx.rerender({ focus: false }); },
    'c-appeal': (el, e, ctx) => {
      const c = cache.detail[ctx.params.slug].community;
      openDialog({
        title: 'Einspruch einlegen',
        body: `<p class="muted">Eine andere Person im CIRUNO-Team prüft Ihren Einspruch – nicht die Person, die entschieden hat.</p><div class="mt-4">${field({ id: 'atext', label: 'Warum ist die Aussetzung aus Ihrer Sicht falsch?', textarea: true, rows: 5, hint: 'Mindestens 20 Zeichen.', attrs: 'maxlength="3000"' })}</div>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Einspruch senden', value: 'send' }],
        onAction: (v, dlg) => {
          if (v !== 'send') return true;
          api('/api/appeals', { method: 'POST', body: { subjectType: 'community', subjectId: c.id, text: dlg.querySelector('#atext').value } })
            .then((r) => { dlg.close(); toast(r.message); delete cache.detail[ctx.params.slug]; ctx.rerender({ focus: false }); })
            .catch((err) => toast(err.message, 'circle-alert'));
          return false;
        },
      });
    },
    async 'c-orglink'(el, e, ctx) {
      const c = cache.detail[ctx.params.slug].community;
      const a = el.dataset.linkAction; const nm = esc(el.dataset.name);
      const t = { accept: ['Verknüpfung annehmen?', `${nm} kann danach Veranstaltungen dieser Community zuordnen. Die Organisation erhält keine Rechte in der Community, und Sie können die Verknüpfung jederzeit beenden.`, 'Annehmen', false],
        decline: ['Anfrage ablehnen?', `${nm} erhält eine Nachricht.`, 'Ablehnen', true],
        end: ['Verknüpfung beenden?', `Veranstaltungen von ${nm} werden der Community nicht mehr zugeordnet. Die Organisation erhält eine Nachricht.`, 'Beenden', true] }[a];
      if (!(await confirmDialog({ title: t[0], text: t[1], confirm: t[2], danger: t[3] }))) return;
      try { await api(`/api/communities/${encodeURIComponent(c.slug)}/org-links/${encodeURIComponent(el.dataset.id)}/${a}`, { method: 'POST', body: {} }); toast('Gespeichert.'); delete cache.orgLinks[c.id]; delete cache.detail[ctx.params.slug]; ctx.rerender({ focus: false }); }
      catch (err) { toast(err.message, 'circle-alert'); }
    },
    'c-join': (el, e, ctx) => run(ctx, 'join', {}, 'Willkommen in der Community.'),
    'c-request': (el, e, ctx) => openDialog({
      title: 'Beitritt anfragen', sheet: false,
      body: `<p>Die Moderation sieht Ihren Vornamen und Ihre Nachricht.</p>${field({ id: 'jmsg', label: 'Nachricht an die Moderation', optional: true, textarea: true, rows: 3, attrs: 'maxlength="500" placeholder="z. B. warum Sie dabei sein möchten"' })}`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Anfrage senden', value: 'ok' }],
      onAction: (v, dlg) => { if (v === 'ok') run(ctx, 'join', { message: dlg.querySelector('#jmsg').value }, 'Anfrage gesendet. Sie sehen hier, sobald entschieden ist.'); },
    }),
    'c-withdraw': (el, e, ctx) => run(ctx, 'request/withdraw', {}, 'Anfrage zurückgezogen.'),
    'c-leave': async (el, e, ctx) => { if (await confirmDialog({ title: 'Aus der Community austreten?', text: 'Sie sehen danach keine Inhalte nur für Mitglieder mehr. Sie können später wieder beitreten oder anfragen.', confirm: 'Austreten', danger: true })) run(ctx, 'leave', {}, 'Sie sind ausgetreten.'); },
    'c-decide': (el, e, ctx) => run(ctx, `requests/${el.dataset.id}`, { decision: el.dataset.decision }, el.dataset.decision === 'approve' ? 'Anfrage angenommen.' : 'Anfrage abgelehnt.'),
    'c-remove': (el, e, ctx) => openDialog({
      title: `${el.dataset.name} entfernen`, sheet: false,
      body: `<p>Die Person verliert den Zugang zu Inhalten nur für Mitglieder.</p>${choice({ name: 'ban', value: 'yes', label: 'Zusätzlich sperren', desc: 'Die Person kann nicht wieder beitreten, auch nicht mit Einladung.' })}
        <div class="field mt-4" data-field="reason"><label class="field__label" for="rreason">Begründung (Pflicht beim Sperren, steht im Verlauf)</label><textarea class="textarea" id="rreason" rows="3" maxlength="500"></textarea></div>`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Entfernen', value: 'ok', variant: 'danger' }],
      onAction: (v, dlg) => {
        if (v !== 'ok') return;
        const ban = dlg.querySelector('input[name=ban]').checked; const reason = dlg.querySelector('#rreason').value.trim();
        if (ban && reason.length < 10) { dlg.querySelector('.field__error')?.remove(); dlg.querySelector('[data-field=reason]').insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>Bitte begründen Sie die Sperre (mindestens 10 Zeichen).</span></p>`); dlg.querySelector('#rreason').focus(); return false; }
        run(ctx, `members/${el.dataset.uid}/remove`, { ban, reason }, ban ? 'Entfernt und gesperrt.' : 'Entfernt.');
      },
    }),
    'c-unban': (el, e, ctx) => run(ctx, `bans/${el.dataset.uid}/lift`, {}, 'Sperre aufgehoben.'),
    'c-revoke': async (el, e, ctx) => { if (await confirmDialog({ title: 'Einladungslink widerrufen?', text: 'Der Link funktioniert danach nicht mehr. Wer schon beigetreten ist, bleibt Mitglied.', confirm: 'Widerrufen' })) run(ctx, `invites/${el.dataset.id}/revoke`, {}, 'Link widerrufen.'); },
    'c-invite': (el, e, ctx) => openDialog({
      title: 'Einladungslink erstellen', sheet: false,
      body: `${field({ id: 'ilabel', label: 'Bezeichnung (nur für Sie)', optional: true, attrs: 'maxlength="60" placeholder="z. B. Aushang Stadtteilzentrum"' })}
        <div class="inline-fields">${field({ id: 'idays', label: 'Gültig (Tage)', type: 'number', value: '14', attrs: 'min="1" max="30"' })}${field({ id: 'imax', label: 'Höchstens so oft nutzbar', optional: true, type: 'number', attrs: 'min="1" max="500" placeholder="unbegrenzt"' })}</div>`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Link erstellen', value: 'ok' }],
      onAction: (v, dlg) => {
        if (v !== 'ok') return;
        const c = cache.detail[ctx.params.slug].community;
        const days = Number(dlg.querySelector('#idays').value) || 14; const max = dlg.querySelector('#imax').value;
        api(`/api/communities/${c.id}/invites`, { method: 'POST', body: { label: dlg.querySelector('#ilabel').value, days, maxUses: max ? Number(max) : null } })
          .then((r) => {
            const link = `${location.origin}${location.pathname}#/einladung/${r.invite.token}`;
            openDialog({ title: 'Ihr Einladungslink', sheet: false, body: `${alertBox('Nur jetzt sichtbar', 'CIRUNO speichert den Link nicht lesbar. Kopieren Sie ihn jetzt und teilen Sie ihn nur mit Menschen, die Sie einladen möchten.', 'warning')}
              <div class="field mt-4"><label class="field__label" for="ilink">Link</label><input class="input" id="ilink" readonly value="${esc(link)}"></div>`,
              actions: [{ label: 'Kopieren', value: 'copy' }, { label: 'Fertig', value: 'close', variant: 'secondary' }],
              onAction: (vv, d2) => { if (vv === 'copy') { d2.querySelector('#ilink').select(); navigator.clipboard?.writeText(link).then(() => toast('Link kopiert.')).catch(() => toast('Bitte markieren und kopieren Sie den Link.')); return false; } return undefined; } });
            invalidate(ctx); ctx.rerender({ focus: false });
          }).catch((err) => toast(err.message, 'triangle-alert'));
      },
    }),
    'c-ann-remove': async (el, e, ctx) => { if (await confirmDialog({ title: 'Ankündigung entfernen?', text: 'Sie verschwindet für alle. Der Vorgang steht im Verlauf.', confirm: 'Entfernen', danger: true })) run(ctx, `announcements/${el.dataset.id}/remove`, {}, 'Ankündigung entfernt.'); },
    'c-transfer': (el, e, ctx) => {
      const c = cache.detail[ctx.params.slug].community; const m = cache.members[c.id];
      const others = (m?.members || []).filter((p) => !p.me);
      if (!others.length) { toast('Es gibt noch kein anderes Mitglied.', 'info'); return; }
      openDialog({ title: 'Eigentum übertragen', sheet: false,
        body: `<p>Die neue Person kann die Community archivieren und Administration vergeben. Sie selbst werden Administration. Das lässt sich nur durch die neue Person rückgängig machen.</p>
          <div class="field mt-4"><label class="field__label" for="tuser">An wen?</label><select class="select" id="tuser">${others.map((p) => `<option value="${esc(p.userId)}">${esc(p.name)} (${esc(p.roleLabel)})</option>`).join('')}</select></div>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Übertragen', value: 'ok', variant: 'danger' }],
        onAction: (v, dlg) => { if (v === 'ok') run(ctx, 'transfer', { userId: dlg.querySelector('#tuser').value, confirm: true }, 'Eigentum übertragen.'); } });
    },
    'c-archive': (el, e, ctx) => openDialog({ title: 'Community archivieren?', sheet: false,
      body: `<p>Die Community wird für Außenstehende unsichtbar, offene Anfragen werden abgelehnt und Einladungslinks widerrufen. Mitglieder bleiben gespeichert. Sie können sie später wiederherstellen.</p>${field({ id: 'areason', label: 'Grund', optional: true, attrs: 'maxlength="300"' })}`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Archivieren', value: 'ok', variant: 'danger' }],
      onAction: (v, dlg) => { if (v === 'ok') run(ctx, 'archive', { reason: dlg.querySelector('#areason').value }, 'Community archiviert.'); } }),
    'c-restore': (el, e, ctx) => run(ctx, 'restore', {}, 'Community wiederhergestellt.'),
    'c-role': (el, e, ctx) => run(ctx, `members/${el.dataset.uid}/role`, { role: el.value }, 'Rolle geändert.'),
    'c-report': (el) => reportDialog(el.dataset.type, el.dataset.id),
    'c-mute': (el, e, ctx) => openDialog({
      title: `${el.dataset.name} einschränken`, sheet: false,
      body: `<p>Die Person bleibt Mitglied und kann lesen, aber für die gewählte Zeit nichts veröffentlichen und nicht kommentieren. Sie erhält Ihre Begründung.</p>
        <div class="field mt-4"><label class="field__label" for="mdays">Wie lange?</label><select class="select" id="mdays">${[1, 3, 7, 14, 30].map((d) => `<option value="${d}" ${d === 7 ? 'selected' : ''}>${d} ${d === 1 ? 'Tag' : 'Tage'}</option>`).join('')}</select></div>
        <div class="field mt-4" data-field="mr"><label class="field__label" for="mreason2">Begründung</label><textarea class="textarea" id="mreason2" rows="3" maxlength="500"></textarea></div>`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Einschränken', value: 'ok', variant: 'danger' }],
      onAction: (v, dlg) => {
        if (v !== 'ok') return undefined;
        const reason = dlg.querySelector('#mreason2').value.trim();
        if (reason.length < 10) { dlg.querySelector('[data-field=mr] .field__error')?.remove(); dlg.querySelector('[data-field=mr]').insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>Bitte mindestens 10 Zeichen.</span></p>`); return false; }
        run(ctx, `members/${el.dataset.uid}/mute`, { days: Number(dlg.querySelector('#mdays').value), reason }, 'Eingeschränkt.');
        return undefined;
      },
    }),
    'c-unmute': (el, e, ctx) => run(ctx, `members/${el.dataset.uid}/unmute`, {}, 'Einschränkung aufgehoben.'),
    'c-direct-invite': async (el, e, ctx) => {
      if (!(await confirmDialog({ title: `${el.dataset.name} einladen?`, text: 'Die Person bekommt eine Nachricht in ihr Postfach und kann annehmen oder ablehnen. Die Einladung gilt 14 Tage.', confirm: 'Einladen' }))) return;
      run(ctx, 'invites/direct', { userId: el.dataset.uid }, 'Einladung verschickt.');
    },
    'c-report-decide': (el, e, ctx) => {
      const d = el.dataset.decision;
      const t = { remove: ['Inhalt entfernen', 'Der Inhalt verschwindet für alle, die Person erhält Ihre Begründung. Die Meldung wird abgeschlossen.', 'Entfernen'],
        resolve: ['Meldung abschließen', 'Zum Beispiel, wenn Sie das Problem schon anders gelöst haben (Gespräch, Einschränkung).', 'Abschließen'],
        dismiss: ['Kein Verstoß', 'Der Inhalt bleibt sichtbar. Bitte begründen Sie kurz, warum kein Verstoß vorliegt.', 'Verwerfen'],
        escalate: ['An das CIRUNO-Team übergeben', 'Bei Gefahr, Betrug, schwerer Belästigung oder wenn Sie selbst betroffen sind. Das Team entscheidet dann.', 'Übergeben'] }[d];
      openDialog({ title: t[0], sheet: false,
        body: `<p>${t[1]}</p><div class="field mt-4" data-field="rn"><label class="field__label" for="rnote">Begründung (steht im Verlauf der Meldung)</label><textarea class="textarea" id="rnote" rows="3" maxlength="1000"></textarea></div>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: t[2], value: 'ok', variant: d === 'remove' ? 'danger' : '' }],
        onAction: (v, dlg) => {
          if (v !== 'ok') return undefined;
          const note = dlg.querySelector('#rnote').value.trim();
          if (note.length < 10) { dlg.querySelector('[data-field=rn] .field__error')?.remove(); dlg.querySelector('[data-field=rn]').insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>Bitte mindestens 10 Zeichen.</span></p>`); return false; }
          run(ctx, `reports/${el.dataset.id}/decide`, { decision: d, note }, { remove: 'Entfernt und abgeschlossen.', resolve: 'Abgeschlossen.', dismiss: 'Verworfen.', escalate: 'An das CIRUNO-Team übergeben.' }[d]);
          return undefined;
        } });
    },
    async 'c-img-upload'(el, e, ctx) {
      const c = cache.detail[ctx.params.slug].community; const file = el.files?.[0]; if (!file) return;
      const status = document.querySelector('[data-upload-status]'); if (status) status.textContent = 'Bild wird hochgeladen …';
      try { await uploadFile(`/api/communities/${encodeURIComponent(c.id)}/media/${el.dataset.purpose}`, file); toast('Bild gespeichert.'); }
      catch (err) { toast(Object.values(err.fields || {})[0] || err.message, 'triangle-alert'); }
      invalidate(ctx); ctx.rerender({ focus: false });
    },
    'c-img-remove': (el, e, ctx) => run(ctx, `media/${el.dataset.purpose}/remove`, {}, 'Bild entfernt.'),
    ...feedActions,
  },
  submit: {
    async 'c-chat'(form, data, ctx) {
      const c = cache.detail[ctx.params.slug].community;
      const f = new FormData(form);
      try {
        cache.chat[c.id] = await api(`/api/communities/${c.id}/chat`, { method: 'POST', body: { chat: f.get('chat') === '1', announcements: f.get('announcements') === '1', announcementsRole: f.get('announcementsRole') || 'admin' } });
        toast('Chat-Einstellungen gespeichert.'); ctx.rerender({ focus: false });
      } catch (err) { toast(err.message, 'triangle-alert'); }
    },
    async 'c-policy'(form, data, ctx) {
      const c = cache.detail[ctx.params.slug].community;
      try { await api(`/api/communities/${c.id}`, { method: 'PATCH', body: { postPolicy: data.postPolicy, commentPolicy: data.commentPolicy, postReview: data.postReview } }); toast('Regeln gespeichert.'); invalidate(ctx); ctx.rerender({ focus: false }); }
      catch (err) { toast(Object.values(err.fields || {})[0] || err.message, 'triangle-alert'); }
    },
    ...feedSubmit,
    async 'c-settings'(form, data, ctx) {
      const c = cache.detail[ctx.params.slug].community;
      settingsState.errors = {};
      try {
        const r = await api(`/api/communities/${c.id}`, { method: 'PATCH', body: readForm(data) });
        toast('Gespeichert.'); invalidate(ctx);
        if (r.community.slug !== ctx.params.slug) ctx.go(`#/community/${encodeURIComponent(r.community.slug)}?tab=verwaltung`); else ctx.rerender({ focus: false });
      } catch (err) { settingsState.errors = err.fields || {}; toast(err.message, 'triangle-alert'); ctx.rerender({ focus: false }); document.querySelector('.settings-panel')?.setAttribute('open', ''); }
    },
  },
};

function manageCount(c) {
  return (cache.members[c.id]?.requests?.length || 0) + (cache.pending[c.id]?.posts?.length || 0) + (cache.reports[c.id]?.reports?.filter((r) => !r.escalated).length || 0);
}
function invalidate(ctx) {
  const d = cache.detail[ctx.params.slug]; const id = d?.community?.id;
  delete cache.detail[ctx.params.slug]; if (id) { delete cache.members[id]; delete cache.invites[id]; delete cache.log[id]; delete cache.pending[id]; delete cache.reports[id]; delete cache.candidates[id]; delete feed.lists[`c:${id}`]; delete feed.options[id]; }
  cache.list = null;
}
/** Aktion an die API schicken, danach frisch laden. Fehler verständlich anzeigen. */
async function run(ctx, path, body, success) {
  const c = cache.detail[ctx.params.slug]?.community;
  if (!c) return;
  try {
    await api(`/api/communities/${encodeURIComponent(c.id)}/${path}`, { method: 'POST', body });
    toast(success);
  } catch (err) { toast(err.message, 'triangle-alert'); }
  invalidate(ctx); ctx.rerender({ focus: false });
}

// ---------------------------------------------------------------- Einladung annehmen
const inviteCache = {};
export const invite = {
  area: 'person',
  title: 'Einladung',
  render(params) {
    const d = inviteCache[params.token];
    const wrap = (inner) => `<div class="page"><div class="flow"><div class="card flow__card">${inner}</div></div></div>`;
    if (!d) return wrap(`<h1>Einladung</h1>${loadingBox('Einladung wird geprüft …')}`);
    if (d.error) return wrap(empty({ ic: 'lock', title: d.status === 410 ? 'Diese Einladung gilt nicht mehr' : 'Diese Einladung gibt es nicht', text: d.status === 410 ? 'Sie ist abgelaufen oder wurde zurückgezogen. Bitten Sie die Person, die Sie eingeladen hat, um einen neuen Link.' : 'Bitte prüfen Sie, ob der Link vollständig ist.', action: btn('Communities entdecken', { href: '#/communities', variant: 'secondary' }), h1: true }));
    const c = d.community;
    return wrap(`<p class="eyebrow">Einladung</p><h1>${esc(c.name)}</h1>${c.tagline ? `<p class="lead muted">${esc(c.tagline)}</p>` : ''}
      <div class="invite-cover mt-4">${photo(c.cover || 'kaffee', PHOTOS[c.cover] || '')}</div>
      <p class="mt-4">${catBadge(c.category)} ${badge(`${c.memberCount} Mitglieder`, '', 'users')}</p>
      ${d.alreadyMember ? `<div class="mt-6">${alertBox('Sie sind schon Mitglied', '', 'success')}<div class="mt-4">${btn('Zur Community', { href: `#/community/${encodeURIComponent(c.slug)}`, block: true })}</div></div>`
        : loggedIn() ? `<div class="mt-6">${btn('Einladung annehmen', { action: 'inv-accept', block: true, size: 'lg' })}</div><p class="small muted mt-4">Die anderen Mitglieder sehen Ihren Vornamen. Kontaktdaten sieht niemand.</p>`
          : `<div class="mt-6">${btn('Anmelden und annehmen', { href: loginHref(`/einladung/${params.token}`), block: true, size: 'lg' })}</div><p class="small muted mt-4">Noch kein Konto? Das legen Sie bei der Anmeldung in einem Schritt an.</p>`}`);
  },
  mount(root, params, query, ctx) {
    if (inviteCache[params.token]) return;
    api(`/api/invites/${encodeURIComponent(params.token)}`).then((r) => { inviteCache[params.token] = r; })
      .catch((e) => { inviteCache[params.token] = { error: e.message, status: e.status }; }).then(() => ctx.rerender({ focus: false }));
  },
  actions: {
    'inv-accept': async (el, e, ctx) => {
      el.disabled = true;
      try {
        const r = await api(`/api/invites/${encodeURIComponent(ctx.params.token)}/accept`, { method: 'POST', body: {} });
        delete inviteCache[ctx.params.token]; cache.list = null; delete cache.detail[r.slug];
        toast('Willkommen in der Community.'); ctx.go(`#/community/${encodeURIComponent(r.slug)}`);
      } catch (err) { el.disabled = false; toast(err.message, 'triangle-alert'); }
    },
  },
};
