// Beiträge, Kommentare und Feeds der Communities (Oberfläche). Wird von der Community-Seite und der Liste
// „Communities“ (Feed, Gespeichert) verwendet. Jeder Beitrag zeigt, aus welcher Community er stammt.
// Alle Rechte prüft der Server (server/modules/social.js); die Oberfläche blendet nur aus, was ohnehin nicht geht.
import { icon, btn, esc, field, alertBox, empty, badge, choice } from '../../components/ui.js';
import { toast, openDialog, confirmDialog } from '../../components/overlay.js';
import { api, ApiError } from '../../data/api.js';
import { numDate } from '../../data/dates.js';

export const REASONS = [['safety', 'Gefahr für Personen'], ['harassment', 'Belästigung oder Beleidigung'], ['fraud', 'Betrug oder Geldforderung'], ['spam', 'Werbung oder Spam'], ['inappropriate', 'Unangemessene Inhalte'], ['other', 'Etwas anderes']];

/** Zentraler Speicher: Beiträge nach ID, Listen nur als ID-Folgen, damit eine Änderung überall sichtbar ist */
export const feed = { posts: {}, lists: {}, comments: {}, open: new Set(), replyTo: {}, uploads: {}, options: {}, composerOpen: {}, drafts: {}, commentDrafts: {} };
let reloadHook = () => {};
/** Die Seite meldet, wie sie nach größeren Änderungen neu lädt */
export function setFeedReload(fn) { reloadHook = fn; }

export function storeList(key, r) {
  for (const p of [...(r.pinned || []), ...(r.posts || []), ...(r.mine || [])]) feed.posts[p.id] = p;
  const prev = feed.lists[key];
  feed.lists[key] = { ...r, pinned: (r.pinned || []).map((p) => p.id), posts: (r.posts || []).map((p) => p.id), mine: (r.mine || []).map((p) => p.id), more: r.nextBefore || null };
  return prev;
}
export function appendList(key, r) {
  const l = feed.lists[key];
  for (const p of r.posts || []) feed.posts[p.id] = p;
  l.posts = [...l.posts, ...(r.posts || []).map((p) => p.id).filter((id) => !l.posts.includes(id))];
  l.more = r.nextBefore || null;
}

// ---------- Darstellung ----------
function when(iso) {
  if (!iso) return '';
  const d = new Date(iso); const now = new Date();
  const mins = Math.round((now - d) / 60000);
  if (mins >= 0 && mins < 1) return 'gerade eben';
  if (mins >= 0 && mins < 60) return `vor ${mins} Min.`;
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `heute, ${time}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `gestern, ${time}`;
  return numDate(iso.slice(0, 10));
}
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const initial = (n) => esc((n || '?').trim()[0] || '?');
const STATUS = { pending: ['Wartet auf Freigabe', 'warning', 'hourglass'], declined: ['Nicht freigegeben', 'danger', 'circle-alert'], removed: ['Von der Moderation entfernt', 'danger', 'circle-alert'] };

function eventBox(e) {
  if (!e) return '';
  if (e.unavailable) return `<p class="post__ref post__ref--gone">${icon('calendar', 'icon--sm')}${e.membersOnly ? 'Eine Veranstaltung nur für Mitglieder einer Community' : 'Diese Veranstaltung ist nicht mehr verfügbar.'}</p>`;
  return `<a class="post__ref" href="#/veranstaltung/${encodeURIComponent(e.id)}">${icon('calendar')}<span><strong>${esc(e.title)}</strong><span class="small muted">${numDate(e.date)}${e.start ? `, ${esc(e.start)} Uhr` : ''}${e.placeName ? ` · ${esc(e.placeName)}` : ''}${e.status === 'cancelled' ? ' · abgesagt' : ''}</span></span>${icon('chevron-right')}</a>`;
}
function offerBox(o) {
  if (!o) return '';
  if (o.unavailable) return `<p class="post__ref post__ref--gone">${icon('tag', 'icon--sm')}Dieses Angebot ist beendet.</p>`;
  return `<a class="post__ref post__ref--offer" href="#/organisation/${encodeURIComponent(o.organization?.slug || '')}">${icon(o.type === 'job' ? 'briefcase' : 'tag')}<span><strong>${esc(o.title)}</strong><span class="small muted">${esc(o.typeLabel)} · ${esc(o.organization?.name || '')}${o.priceNote ? ` · ${esc(o.priceNote)}` : ''}</span></span>${icon('chevron-right')}</a>`;
}
function imagesBox(p) {
  if (!p.images?.length) return '';
  return `<div class="post__images post__images--${Math.min(p.images.length, 4)}">${p.images.map((i) => `<figure class="post__img"><img src="${esc(i.url)}" alt="${esc(i.alt || '')}" loading="lazy" width="${i.width || ''}" height="${i.height || ''}">
    ${p.me?.canReport ? `<button type="button" class="post__img-report" data-action="p-report" data-type="image" data-id="${esc(i.id)}" aria-label="Bild melden">${icon('flag', 'icon--sm')}</button>` : ''}</figure>`).join('')}</div>`;
}

function menu(p) {
  const items = [];
  if (p.me.canEdit) items.push(`<button type="button" data-action="p-edit" data-id="${esc(p.id)}">${icon('pencil', 'icon--sm')}Bearbeiten</button>`);
  if (p.me.canDelete) items.push(`<button type="button" data-action="p-delete" data-id="${esc(p.id)}">${icon('trash-2', 'icon--sm')}Löschen</button>`);
  if (p.me.canPin && p.status === 'published') {
    items.push(`<button type="button" data-action="p-mod" data-mod="${p.pinned ? 'unpin' : 'pin'}" data-id="${esc(p.id)}">${icon('pin', 'icon--sm')}${p.pinned ? 'Nicht mehr anheften' : 'Oben anheften'}</button>`);
    items.push(`<button type="button" data-action="p-mod" data-mod="${p.commentsLocked ? 'unlock' : 'lock'}" data-id="${esc(p.id)}">${icon('lock', 'icon--sm')}${p.commentsLocked ? 'Kommentare öffnen' : 'Kommentare schließen'}</button>`);
  }
  if (p.me.canModerate && p.status === 'published' && !p.author.isMe) items.push(`<button type="button" data-action="p-mod" data-mod="remove" data-id="${esc(p.id)}" class="is-danger">${icon('circle-alert', 'icon--sm')}Entfernen (Moderation)</button>`);
  if (p.me.canReport) items.push(`<button type="button" data-action="p-report" data-type="${p.kind === 'announcement' ? 'announcement' : 'post'}" data-id="${esc(p.id)}">${icon('flag', 'icon--sm')}Melden</button>`);
  if (!items.length) return '';
  return `<details class="post__menu"><summary aria-label="Weitere Aktionen zum Beitrag">${icon('ellipsis')}<span class="sr-only">Mehr</span></summary><div class="post__menu-list">${items.join('')}</div></details>`;
}

/** Ein Beitrag als Karte. showCommunity: im Feed sichtbar, aus welcher Community er stammt. */
export function postCard(p, { showCommunity = false, nested = false } = {}) {
  if (!p) return '';
  if (p.unavailable) return `<div class="post post--shared post--gone"><p class="muted small" style="margin:0">${icon('lock', 'icon--sm')}Dieser Beitrag ist nicht mehr verfügbar.</p></div>`;
  const st = STATUS[p.status];
  const open = feed.open.has(p.id);
  const head = `<header class="post__head">
      <span class="avatar avatar--sm" aria-hidden="true">${initial(p.author.name)}</span>
      <span class="post__who"><span><strong>${esc(p.author.name)}</strong>${p.author.roleLabel ? ` <span class="post__role">${esc(p.author.roleLabel)}</span>` : ''}${p.author.isMe ? ' <span class="muted">(Sie)</span>' : ''}</span>
        <span class="post__meta">${showCommunity || nested ? `<a href="#/community/${encodeURIComponent(p.community.slug)}?tab=beitraege">${p.community.official ? `${icon('landmark', 'icon--sm')}` : ''}${esc(p.community.name)}</a> · ` : ''}<time datetime="${esc(p.publishedAt || p.createdAt)}">${when(p.publishedAt || p.createdAt)}</time>${p.editedAt ? ' · bearbeitet' : ''}</span></span>
      ${!nested ? menu(p) : ''}
    </header>`;
  const tags = [
    p.kind === 'announcement' ? badge('Ankündigung', 'info', 'megaphone') : '',
    p.pinned ? badge('Angeheftet', '', 'pin') : '',
    st ? badge(st[0], st[1], st[2]) : '',
    p.kind === 'share' ? `<span class="small muted">${icon('share-2', 'icon--sm')}hat einen Beitrag geteilt</span>` : '',
  ].filter(Boolean).join(' ');
  const body = `${tags ? `<p class="post__tags">${tags}</p>` : ''}
    ${p.title ? `<h3 class="post__title">${esc(p.title)}</h3>` : ''}
    ${p.body ? `<p class="post__body">${esc(p.body)}</p>` : ''}
    ${imagesBox(p)}
    ${p.linkUrl ? `<a class="post__link" href="${esc(p.linkUrl)}" target="_blank" rel="noopener noreferrer nofollow ugc">${icon('link', 'icon--sm')}<span>${esc(host(p.linkUrl))}</span><span class="sr-only"> (öffnet eine externe Seite)</span></a>` : ''}
    ${eventBox(p.event)}${offerBox(p.offer)}
    ${p.shared ? `<div class="post__shared">${postCard(p.shared, { nested: true })}</div>` : ''}
    ${p.removedReason ? `<div class="mt-4">${alertBox(p.status === 'declined' ? 'Nicht freigegeben' : 'Entfernt', `Begründung der Moderation: „${esc(p.removedReason)}“`, 'danger')}</div>` : ''}`;
  if (nested) return `<div class="post post--shared">${head}${body}</div>`;
  const c = p.counts || {};
  const pendingActions = p.status === 'pending' && p.me.canModerate
    ? `<div class="btn-row post__review">${btn('Freigeben', { action: 'p-mod', size: 'sm', icon: 'check', attrs: `data-mod="approve" data-id="${esc(p.id)}"` })}${btn('Nicht freigeben', { action: 'p-mod', size: 'sm', variant: 'secondary', attrs: `data-mod="decline" data-id="${esc(p.id)}"` })}</div>` : '';
  const actions = p.status === 'published' ? `<footer class="post__actions">
      <button type="button" class="post__act ${p.me.liked ? 'is-on' : ''}" data-action="p-like" data-id="${esc(p.id)}" aria-pressed="${p.me.liked}" ${p.me.canLike ? '' : `disabled title="Gefällt mir können nur Mitglieder vergeben"`}>${icon('heart')}<span>${c.likes || 0}</span><span class="sr-only"> Gefällt mir</span></button>
      <button type="button" class="post__act" data-action="p-comments" data-id="${esc(p.id)}" aria-expanded="${open}" aria-controls="cm-${esc(p.id)}">${icon('message-circle')}<span>${c.comments || 0}</span><span class="sr-only"> Kommentare</span></button>
      ${p.me.canShare ? `<button type="button" class="post__act" data-action="p-share" data-id="${esc(p.id)}">${icon('share-2')}<span class="post__act-label">Teilen</span></button>` : ''}
      <span class="post__spacer"></span>
      ${c.views !== undefined ? `<span class="post__views small muted" title="Aufrufe angemeldeter Personen (ohne Ihre eigenen)">${icon('eye', 'icon--sm')}${c.views}</span>` : ''}
      ${S_logged() ? `<button type="button" class="post__act ${p.me.saved ? 'is-on' : ''}" data-action="p-save" data-id="${esc(p.id)}" aria-pressed="${p.me.saved}">${icon('bookmark')}<span class="post__act-label">${p.me.saved ? 'Gespeichert' : 'Speichern'}</span></button>` : ''}
    </footer>` : '';
  return `<article class="post ${p.pinned ? 'is-pinned' : ''} ${p.kind === 'announcement' ? 'post--announcement' : ''}" id="post-${esc(p.id)}" aria-labelledby="ph-${esc(p.id)}">
    <span class="sr-only" id="ph-${esc(p.id)}">Beitrag von ${esc(p.author.name)}${p.title ? `: ${esc(p.title)}` : ''}</span>
    ${head}${body}${pendingActions}${actions}
    ${open ? `<section class="post__comments" id="cm-${esc(p.id)}" aria-label="Kommentare">${commentsHtml(p)}</section>` : ''}
  </article>`;
}
let loggedFn = () => false;
const S_logged = () => loggedFn();
export function setLoggedIn(fn) { loggedFn = fn; }

function commentForm(p, parentId = '') {
  return `<form class="comment-form" data-submit="cm-add" data-post="${esc(p.id)}" data-parent="${esc(parentId)}" novalidate>
    <label class="sr-only" for="cmb-${esc(p.id)}-${esc(parentId)}">${parentId ? 'Antwort schreiben' : 'Kommentar schreiben'}</label>
    <textarea class="textarea" id="cmb-${esc(p.id)}-${esc(parentId)}" name="body" rows="2" maxlength="2000" placeholder="${parentId ? 'Antwort schreiben …' : 'Kommentar schreiben …'}">${esc(feed.commentDrafts[`cmb-${p.id}-${parentId}`] || '')}</textarea>
    <div class="btn-row">${btn(parentId ? 'Antworten' : 'Kommentieren', { type: 'submit', size: 'sm' })}${parentId ? btn('Abbrechen', { action: 'cm-reply', size: 'sm', variant: 'ghost', attrs: `data-post="${esc(p.id)}" data-id=""` }) : ''}</div></form>`;
}
function commentHtml(p, cm, replies) {
  const gone = cm.status !== 'published';
  const actions = gone ? '' : [
    cm.me.canReply ? `<button type="button" class="link-btn small" data-action="cm-reply" data-post="${esc(p.id)}" data-id="${esc(cm.id)}">Antworten</button>` : '',
    cm.me.canMarkHelpful ? `<button type="button" class="link-btn small" data-action="cm-helpful" data-post="${esc(p.id)}" data-id="${esc(cm.id)}" data-on="${cm.helpful ? '0' : '1'}">${cm.helpful ? 'Nicht mehr hilfreich' : 'Hilfreich'}</button>` : '',
    cm.me.canEdit ? `<button type="button" class="link-btn small" data-action="cm-edit" data-post="${esc(p.id)}" data-id="${esc(cm.id)}">Bearbeiten</button>` : '',
    cm.me.canDelete ? `<button type="button" class="link-btn small" data-action="cm-delete" data-post="${esc(p.id)}" data-id="${esc(cm.id)}">Löschen</button>` : '',
    cm.me.canRemove ? `<button type="button" class="link-btn small" data-action="cm-remove" data-post="${esc(p.id)}" data-id="${esc(cm.id)}">Entfernen</button>` : '',
    cm.me.canReport ? `<button type="button" class="link-btn small" data-action="p-report" data-type="comment" data-id="${esc(cm.id)}">Melden</button>` : '',
  ].filter(Boolean).join('');
  return `<li class="comment ${cm.parentId ? 'comment--reply' : ''}" id="comment-${esc(cm.id)}">
    ${gone ? `<p class="comment__gone">${cm.status === 'removed' ? 'Von der Moderation entfernt.' : 'Gelöscht.'}</p>` : `
    <p class="comment__head"><strong>${esc(cm.author.name)}</strong>${cm.author.roleLabel ? ` <span class="post__role">${esc(cm.author.roleLabel)}</span>` : ''}${cm.author.isPostAuthor ? ' <span class="post__role">Verfasser/in</span>' : ''}
      <span class="small muted"> · ${when(cm.createdAt)}${cm.editedAt ? ' · bearbeitet' : ''}</span>${cm.helpful ? ` ${badge('Hilfreich', 'success', 'check')}` : ''}</p>
    <p class="comment__body">${esc(cm.body)}</p>
    ${actions ? `<p class="comment__actions">${actions}</p>` : ''}`}
    ${feed.replyTo[p.id] === cm.id ? commentForm(p, cm.id) : ''}
    ${replies.length ? `<ul class="comment-list comment-list--replies">${replies.map((r) => commentHtml(p, r, [])).join('')}</ul>` : ''}
  </li>`;
}
export function commentsHtml(p) {
  const list = feed.comments[p.id];
  if (!list) return `<p class="muted small" role="status">Kommentare werden geladen …</p>`;
  if (list.error) return alertBox('Kommentare konnten nicht geladen werden', esc(list.error), 'danger');
  const top = list.filter((c) => !c.parentId);
  const form = p.me.canComment ? commentForm(p) : `<p class="small muted">${p.commentsLocked ? `${icon('lock', 'icon--sm')}Die Moderation hat die Kommentare geschlossen.` : S_logged() ? 'Kommentieren können nur Mitglieder der Community.' : 'Melden Sie sich an und treten Sie bei, um zu kommentieren.'}</p>`;
  return `${top.length ? `<ul class="comment-list">${top.map((c) => commentHtml(p, c, list.filter((r) => r.parentId === c.id))).join('')}</ul>` : '<p class="muted small">Noch keine Kommentare.</p>'}${form}`;
}

/** Liste mit „Mehr laden“ */
export function listHtml(key, { showCommunity = false, emptyState = '' } = {}) {
  const l = feed.lists[key];
  if (!l) return `<p class="muted mt-4" role="status">Beiträge werden geladen …</p>`;
  if (l.error) return `<div class="mt-4">${alertBox('Beiträge konnten nicht geladen werden', esc(l.error), 'danger')}</div>`;
  const ids = [...l.pinned, ...l.posts];
  if (!ids.length) return emptyState;
  return `<div class="post-list">${ids.map((id) => postCard(feed.posts[id], { showCommunity })).join('')}</div>
    ${l.more ? `<div class="mt-6" style="text-align:center">${btn('Ältere Beiträge laden', { action: 'p-more', variant: 'secondary', attrs: `data-key="${esc(key)}"` })}</div>` : ''}`;
}

// ---------- Editor ----------
export function composerHtml(c) {
  const o = feed.options[c.id];
  const ups = feed.uploads[c.id] || [];
  const openNow = feed.composerOpen[c.id];
  if (!o) return `<p class="muted small" role="status">Editor wird geladen …</p>`;
  if (!o.canPost && !o.canAnnounce) return c.me.can.postBlockedReason ? `<div class="mb-4">${alertBox('Sie können hier gerade nichts veröffentlichen', esc(c.me.can.postBlockedReason), 'info', 'lock')}</div>` : '';
  if (!openNow) {
    return `<button type="button" class="composer-start" data-action="p-compose-open" data-cid="${esc(c.id)}"><span class="avatar avatar--sm" aria-hidden="true">${icon('pencil', 'icon--sm')}</span><span>Etwas mit ${esc(c.name)} teilen …</span></button>`;
  }
  const d = feed.drafts[c.id] || {};
  return `<form class="card composer" data-submit="p-compose" data-cid="${esc(c.id)}" novalidate>
    <h2 class="composer__title">Neuer Beitrag in ${esc(c.name)}</h2>
    <p class="small muted">Sichtbar für ${c.visibility === 'public' ? 'alle, auch ohne Konto' : 'Mitglieder dieser Community'}.${o.reviewed ? ' Die Moderation gibt Ihren Beitrag vorher frei.' : ''}</p>
    ${field({ id: 'pbody', label: 'Text', textarea: true, rows: 4, value: d.pbody || '', attrs: 'maxlength="5000" placeholder="Was möchten Sie erzählen?"', hint: 'Links bitte im Feld „Link“ angeben, nicht im Text.' })}
    ${ups.length ? `<ul class="upload-list">${ups.map((u, i) => `<li class="upload-item"><img src="${esc(u.url)}" alt=""><label class="sr-only" for="alt-${i}">Bildbeschreibung ${i + 1}</label><input class="input input--sm" id="alt-${i}" name="alt-${i}" maxlength="200" placeholder="Bildbeschreibung (für Menschen, die nicht sehen)" value="${esc(u.alt || '')}"><button type="button" class="btn btn--sm btn--ghost" data-action="p-upload-remove" data-cid="${esc(c.id)}" data-index="${i}" aria-label="Bild ${i + 1} entfernen">${icon('x', 'icon--sm')}</button></li>`).join('')}</ul>` : ''}
    <div class="composer__tools">
      ${ups.length < o.maxImages ? `<label class="btn btn--secondary btn--sm file-btn">${icon('image')}<span>Bild hinzufügen</span><input type="file" accept="image/png,image/jpeg" data-change="p-upload" data-cid="${esc(c.id)}" class="sr-only"></label>` : `<span class="small muted">Höchstens ${o.maxImages} Bilder</span>`}
      <span class="small muted" data-upload-status role="status"></span>
    </div>
    <details class="composer__more" ${d.ptitle || d.plink || d.pevent || d.poffer ? 'open' : ''}><summary>Überschrift, Link, Veranstaltung${o.offers.length ? ' oder Angebot' : ''}</summary>
      ${field({ id: 'ptitle', label: 'Überschrift', optional: true, value: d.ptitle || '', attrs: 'maxlength="120"' })}
      ${field({ id: 'plink', label: 'Link', optional: true, type: 'url', value: d.plink || '', attrs: 'maxlength="500" placeholder="https://"', hint: 'Nur sichere Adressen (https).' })}
      ${o.events.length ? `<div class="field"><label class="field__label" for="pevent">Veranstaltung verlinken <span class="field__optional">(freiwillig)</span></label><select class="select" id="pevent" name="pevent"><option value="">Keine</option>${o.events.map((e) => `<option value="${esc(e.id)}" ${d.pevent === e.id ? 'selected' : ''}>${esc(e.title)} · ${numDate(e.date)}${e.own ? ' · diese Community' : ''}</option>`).join('')}</select></div>` : ''}
      ${o.offers.length ? `<div class="field"><label class="field__label" for="poffer">Angebot Ihrer Organisation <span class="field__optional">(freiwillig)</span></label><select class="select" id="poffer" name="poffer"><option value="">Keins</option>${o.offers.map((x) => `<option value="${esc(x.id)}" ${d.poffer === x.id ? 'selected' : ''}>${esc(x.title)} · ${esc(x.organization)}</option>`).join('')}</select></div>` : ''}
    </details>
    ${o.canAnnounce ? choice({ name: 'announcement', value: 'yes', checked: !!d.announcement, label: 'Als Ankündigung veröffentlichen', desc: 'Alle Mitglieder bekommen eine Nachricht in ihr Postfach. Eine Überschrift ist dann Pflicht.' }) : ''}
    <div class="btn-row mt-4" style="justify-content:flex-end">${btn('Abbrechen', { action: 'p-compose-close', variant: 'ghost', attrs: `data-cid="${esc(c.id)}"` })}${btn(o.reviewed ? 'Zur Freigabe senden' : 'Veröffentlichen', { type: 'submit', icon: 'check' })}</div>
  </form>`;
}

// ---------- Melden (für alle Arten) ----------
const REPORT_TITLE = { community: 'Community melden', announcement: 'Ankündigung melden', post: 'Beitrag melden', comment: 'Kommentar melden', image: 'Bild melden', user: 'Person melden', chat_message: 'Nachricht melden' };
export function reportDialog(type, id, extra = {}) {
  // Community-Inhalte gehen zuerst an die Moderation vor Ort; Nachrichten aus Veranstaltungs-Chats direkt an das Team
  const local = ['post', 'announcement', 'comment', 'image', 'user'].includes(type) || (type === 'chat_message' && !extra.teamOnly);
  delete extra.teamOnly;
  openDialog({
    title: REPORT_TITLE[type] || 'Melden', sheet: false,
    body: `<p>${local ? 'Ihre Meldung geht vertraulich an die Moderation der Community und, falls nötig, an das CIRUNO-Team. Ihr Name wird der Moderation der Community nicht gezeigt.' : 'Ihre Meldung geht vertraulich an das CIRUNO-Team, nicht an die Community.'} Bei Gefahr rufen Sie bitte 110.</p>
      <fieldset style="border:0;padding:0;margin:16px 0 0" data-field="reason"><legend class="field__label">Grund</legend><div class="stack-sm">${REASONS.map(([k, l]) => choice({ name: 'reason', value: k, label: l, radio: true })).join('')}</div></fieldset>
      ${field({ id: 'rdetails', label: 'Was ist passiert?', optional: true, textarea: true, rows: 3, attrs: 'maxlength="2000"' }).replace('class="field ', 'class="field mt-4 ')}`,
    actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Meldung senden', value: 'ok' }],
    onAction: (v, dlg) => {
      if (v !== 'ok') return undefined;
      const reason = dlg.querySelector('input[name=reason]:checked')?.value;
      if (!reason) { dlg.querySelector('[data-field=reason] .field__error')?.remove(); dlg.querySelector('[data-field=reason]').insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>Bitte wählen Sie einen Grund.</span></p>`); return false; }
      api('/api/reports', { method: 'POST', body: { targetType: type, targetId: id, reason, details: dlg.querySelector('#rdetails').value, ...extra } })
        .then((r) => toast(r.message)).catch((err) => toast(err.message, 'triangle-alert'));
      return undefined;
    },
  });
}

/** Dialog mit Pflicht-Begründung; liefert den Text oder null */
export function reasonDialog(title, text, confirm) {
  return new Promise((resolve) => {
    openDialog({
      title, sheet: false,
      body: `<p>${text}</p><div class="field mt-4" data-field="reason"><label class="field__label" for="mreason">Begründung (die Person sieht sie)</label><textarea class="textarea" id="mreason" rows="3" maxlength="500"></textarea></div>`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: confirm, value: 'ok', variant: 'danger' }],
      onAction: (v, dlg) => {
        if (v !== 'ok') { resolve(null); return undefined; }
        const r = dlg.querySelector('#mreason').value.trim();
        if (r.length < 10) { dlg.querySelector('[data-field=reason] .field__error')?.remove(); dlg.querySelector('[data-field=reason]').insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>Bitte mindestens 10 Zeichen.</span></p>`); return false; }
        resolve(r); return undefined;
      },
    });
  });
}

async function loadComments(id) {
  try { const r = await api(`/api/posts/${encodeURIComponent(id)}`); feed.posts[id] = r.post; feed.comments[id] = r.comments; }
  catch (e) { feed.comments[id] = { error: e.message }; }
}
/** Beitrag mit Kommentaren öffnen, z. B. aus einer Benachrichtigung (?beitrag=…) */
export async function openPost(id, ctx) {
  feed.open.add(id);
  await loadComments(id);
  ctx.rerender({ focus: false });
  requestAnimationFrame(() => document.getElementById(`post-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}

async function uploadFile(path, file) {
  let res;
  try { res = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type }, body: file }); }
  catch { throw new ApiError(0, { message: 'Keine Verbindung. Bitte versuchen Sie es noch einmal.' }); }
  let data = null; try { data = await res.json(); } catch { /* keine JSON-Antwort */ }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
export { uploadFile };

const removeFromLists = (id) => { for (const l of Object.values(feed.lists)) { if (l.posts) { l.posts = l.posts.filter((x) => x !== id); l.pinned = l.pinned.filter((x) => x !== id); l.mine = (l.mine || []).filter((x) => x !== id); } } };

// ---------- Aktionen ----------
export const feedActions = {
  async 'p-like'(el, e, ctx) {
    const p = feed.posts[el.dataset.id]; if (!p) return;
    try {
      const r = await api(`/api/posts/${encodeURIComponent(p.id)}/${p.me.liked ? 'unlike' : 'like'}`, { method: 'POST' });
      p.me.liked = r.liked; p.counts.likes = r.likes; ctx.rerender({ focus: false });
      document.querySelector(`#post-${CSS.escape(p.id)} [data-action=p-like]`)?.focus();
    } catch (err) { toast(err.message, 'triangle-alert'); }
  },
  async 'p-save'(el, e, ctx) {
    const p = feed.posts[el.dataset.id]; if (!p) return;
    try {
      const r = await api(`/api/posts/${encodeURIComponent(p.id)}/${p.me.saved ? 'unsave' : 'save'}`, { method: 'POST' });
      p.me.saved = r.saved; toast(r.saved ? 'Gespeichert. Sie finden den Beitrag unter „Gespeichert“.' : 'Nicht mehr gespeichert.');
      if (!r.saved && feed.lists.saved) feed.lists.saved.posts = feed.lists.saved.posts.filter((x) => x !== p.id);
      ctx.rerender({ focus: false });
    } catch (err) { toast(err.message, 'triangle-alert'); }
  },
  async 'p-comments'(el, e, ctx) {
    const id = el.dataset.id;
    if (feed.open.has(id)) { feed.open.delete(id); ctx.rerender({ focus: false }); return; }
    feed.open.add(id); ctx.rerender({ focus: false });
    await loadComments(id); ctx.rerender({ focus: false });
    document.querySelector(`#cm-${CSS.escape(id)} textarea`)?.focus();
  },
  async 'p-more'(el, e, ctx) {
    const key = el.dataset.key; const l = feed.lists[key]; if (!l?.more) return;
    el.disabled = true;
    const path = key === 'feed' ? '/api/feed' : `/api/communities/${encodeURIComponent(key.slice(2))}/posts`;
    try { appendList(key, await api(`${path}?before=${encodeURIComponent(l.more)}`)); } catch (err) { toast(err.message, 'triangle-alert'); }
    ctx.rerender({ focus: false });
  },
  'p-report': (el) => reportDialog(el.dataset.type, el.dataset.id, el.dataset.community ? { communityId: el.dataset.community } : {}),
  async 'p-delete'(el, e, ctx) {
    if (!(await confirmDialog({ title: 'Beitrag löschen?', text: 'Text, Bilder und alle Kommentare verschwinden sofort und endgültig.', confirm: 'Löschen', danger: true }))) return;
    try { await api(`/api/posts/${encodeURIComponent(el.dataset.id)}/delete`, { method: 'POST' }); removeFromLists(el.dataset.id); toast('Beitrag gelöscht.'); }
    catch (err) { toast(err.message, 'triangle-alert'); }
    ctx.rerender({ focus: false });
  },
  async 'p-mod'(el, e, ctx) {
    const id = el.dataset.id; const mod = el.dataset.mod;
    let reason = '';
    if (mod === 'remove') { reason = await reasonDialog('Beitrag entfernen', 'Der Beitrag verschwindet für alle. Die Verfasserin oder der Verfasser erhält Ihre Begründung. Der Vorgang steht im Verlauf der Community.', 'Entfernen'); if (!reason) return; }
    if (mod === 'decline') { reason = await reasonDialog('Beitrag nicht freigeben', 'Die Person erhält Ihre Begründung und kann den Beitrag überarbeitet neu einreichen.', 'Nicht freigeben'); if (!reason) return; }
    try {
      const r = await api(`/api/posts/${encodeURIComponent(id)}/moderate`, { method: 'POST', body: { action: mod, reason } });
      feed.posts[id] = r.post;
      toast({ remove: 'Beitrag entfernt.', approve: 'Freigegeben.', decline: 'Nicht freigegeben.', pin: 'Oben angeheftet.', unpin: 'Nicht mehr angeheftet.', lock: 'Kommentare geschlossen.', unlock: 'Kommentare geöffnet.' }[mod]);
      if (['remove', 'decline', 'approve', 'pin', 'unpin'].includes(mod)) reloadHook(ctx);
    } catch (err) { toast(err.message, 'triangle-alert'); }
    ctx.rerender({ focus: false });
  },
  'p-edit': (el, e, ctx) => {
    const p = feed.posts[el.dataset.id]; if (!p) return;
    openDialog({
      title: 'Beitrag bearbeiten', sheet: false,
      body: `${field({ id: 'etitle', label: 'Überschrift', optional: p.kind !== 'announcement', value: p.title, attrs: 'maxlength="120"' })}
        ${field({ id: 'ebody', label: 'Text', textarea: true, rows: 5, value: p.body, attrs: 'maxlength="5000"' })}
        ${field({ id: 'elink', label: 'Link', optional: true, type: 'url', value: p.linkUrl || '', attrs: 'maxlength="500" placeholder="https://"' })}
        ${p.images.length ? `<fieldset style="border:0;padding:0;margin:8px 0 0"><legend class="field__label">Bilder behalten</legend>${p.images.map((i, n) => choice({ name: 'keep', value: i.id, label: i.alt || `Bild ${n + 1}`, checked: true })).join('')}</fieldset>` : ''}`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Speichern', value: 'ok' }],
      onAction: (v, dlg) => {
        if (v !== 'ok') return undefined;
        const body = { title: dlg.querySelector('#etitle').value, body: dlg.querySelector('#ebody').value, linkUrl: dlg.querySelector('#elink').value };
        if (p.images.length) body.keepImages = [...dlg.querySelectorAll('input[name=keep]:checked')].map((x) => x.value);
        api(`/api/posts/${encodeURIComponent(p.id)}`, { method: 'PATCH', body })
          .then((r) => { feed.posts[p.id] = r.post; dlg.close(); toast('Gespeichert.'); ctx.rerender({ focus: false }); })
          .catch((err) => toast(Object.values(err.fields || {})[0] || err.message, 'triangle-alert'));
        return false;
      },
    });
  },
  async 'p-share'(el, e, ctx) {
    const p = feed.posts[el.dataset.id]; if (!p) return;
    let targets;
    try { targets = (await api(`/api/posts/${encodeURIComponent(p.id)}/share-targets`)).targets.filter((t) => t.id !== p.community.id); }
    catch (err) { toast(err.message, 'triangle-alert'); return; }
    if (!targets.length) { toast('Sie sind in keiner anderen Community, in der Sie veröffentlichen dürfen.', 'info'); return; }
    openDialog({
      title: 'In einer Community teilen', sheet: false,
      body: `<p class="muted">Geteilt wird innerhalb von CIRUNO, nur in Communities, in denen Sie Mitglied sind. Der Beitrag bleibt mit seiner ursprünglichen Community verbunden.</p>
        <div class="field mt-4"><label class="field__label" for="starget">Wohin?</label><select class="select" id="starget">${targets.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></div>
        ${field({ id: 'stext', label: 'Ihr Kommentar dazu', optional: true, textarea: true, rows: 3, attrs: 'maxlength="2000"' })}`,
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Teilen', value: 'ok' }],
      onAction: (v, dlg) => {
        if (v !== 'ok') return undefined;
        api(`/api/posts/${encodeURIComponent(p.id)}/share`, { method: 'POST', body: { communityId: dlg.querySelector('#starget').value, body: dlg.querySelector('#stext').value } })
          .then((r) => { dlg.close(); toast(r.message === 'Veröffentlicht.' ? 'Geteilt.' : r.message); reloadHook(ctx); })
          .catch((err) => toast(Object.values(err.fields || {})[0] || err.message, 'triangle-alert'));
        return false;
      },
    });
  },
  'cm-reply': (el, e, ctx) => {
    feed.replyTo[el.dataset.post] = el.dataset.id || null; ctx.rerender({ focus: false });
    if (el.dataset.id) document.getElementById(`cmb-${el.dataset.post}-${el.dataset.id}`)?.focus();
  },
  async 'cm-helpful'(el, e, ctx) {
    try { await api(`/api/comments/${encodeURIComponent(el.dataset.id)}/helpful`, { method: 'POST', body: { helpful: el.dataset.on === '1' } }); await loadComments(el.dataset.post); }
    catch (err) { toast(err.message, 'triangle-alert'); }
    ctx.rerender({ focus: false });
  },
  'cm-edit': (el, e, ctx) => {
    const cm = (feed.comments[el.dataset.post] || []).find((x) => x.id === el.dataset.id); if (!cm) return;
    openDialog({
      title: 'Kommentar bearbeiten', sheet: false,
      body: field({ id: 'cmedit', label: 'Kommentar', textarea: true, rows: 4, value: cm.body, attrs: 'maxlength="2000"' }),
      actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: 'Speichern', value: 'ok' }],
      onAction: (v, dlg) => {
        if (v !== 'ok') return undefined;
        api(`/api/comments/${encodeURIComponent(cm.id)}`, { method: 'PATCH', body: { body: dlg.querySelector('#cmedit').value } })
          .then(async () => { dlg.close(); await loadComments(el.dataset.post); ctx.rerender({ focus: false }); })
          .catch((err) => toast(Object.values(err.fields || {})[0] || err.message, 'triangle-alert'));
        return false;
      },
    });
  },
  async 'cm-delete'(el, e, ctx) {
    if (!(await confirmDialog({ title: 'Kommentar löschen?', text: 'Der Text verschwindet sofort.', confirm: 'Löschen', danger: true }))) return;
    try { const r = await api(`/api/comments/${encodeURIComponent(el.dataset.id)}/delete`, { method: 'POST' }); feed.posts[el.dataset.post].counts.comments = r.commentCount; await loadComments(el.dataset.post); }
    catch (err) { toast(err.message, 'triangle-alert'); }
    ctx.rerender({ focus: false });
  },
  async 'cm-remove'(el, e, ctx) {
    const reason = await reasonDialog('Kommentar entfernen', 'Der Kommentar verschwindet für alle. Die Person erhält Ihre Begründung.', 'Entfernen');
    if (!reason) return;
    try { const r = await api(`/api/comments/${encodeURIComponent(el.dataset.id)}/remove`, { method: 'POST', body: { reason } }); feed.posts[el.dataset.post].counts.comments = r.commentCount; await loadComments(el.dataset.post); toast('Kommentar entfernt.'); }
    catch (err) { toast(err.message, 'triangle-alert'); }
    ctx.rerender({ focus: false });
  },
  async 'p-compose-open'(el, e, ctx) {
    feed.composerOpen[el.dataset.cid] = true; ctx.rerender({ focus: false });
    document.getElementById('pbody')?.focus();
  },
  'p-compose-close': (el, e, ctx) => { feed.composerOpen[el.dataset.cid] = false; feed.uploads[el.dataset.cid] = []; feed.drafts[el.dataset.cid] = {}; ctx.rerender({ focus: false }); },
  'p-upload-remove': (el, e, ctx) => { const list = feed.uploads[el.dataset.cid] || []; list.splice(Number(el.dataset.index), 1); keepDraft(); ctx.rerender({ focus: false, local: true }); restoreDraft(); },
  async 'p-upload'(el, e, ctx) {
    const file = el.files?.[0]; if (!file) return;
    const status = document.querySelector('[data-upload-status]');
    if (file.size > 2 * 1024 * 1024) { toast('Das Bild ist größer als 2 MB. Bitte verkleinern Sie es.', 'triangle-alert'); return; }
    if (status) status.textContent = 'Bild wird hochgeladen …';
    keepDraft();
    try {
      const r = await uploadFile(`/api/communities/${encodeURIComponent(el.dataset.cid)}/uploads`, file);
      (feed.uploads[el.dataset.cid] ||= []).push({ id: r.image.id, url: r.image.url, alt: '' });
    } catch (err) { toast(Object.values(err.fields || {})[0] || err.message, 'triangle-alert'); }
    ctx.rerender({ focus: false, local: true }); restoreDraft();
  },
};

// Eingaben im Editor über ein Neuzeichnen hinweg behalten
/** Entwurf im Speicher halten, damit Neuzeichnen (Bild hochladen, Nachladen) nichts löscht */
function keepDraft() {
  const f = document.querySelector('form[data-submit=p-compose]'); if (!f) return;
  const cid = f.dataset.cid;
  const d = Object.fromEntries([...f.elements].filter((x) => x.name && x.type !== 'file' && !x.name.startsWith('alt-')).map((x) => [x.name, x.type === 'checkbox' ? x.checked : x.value]));
  feed.drafts[cid] = d;
  (feed.uploads[cid] || []).forEach((u, i) => { const el = f.elements[`alt-${i}`]; if (el) u.alt = el.value; });
}
const restoreDraft = () => {};
if (typeof document !== 'undefined') {
  document.addEventListener('input', (e) => {
    if (e.target.closest?.('form[data-submit=p-compose]')) keepDraft();
    if (e.target.closest?.('form[data-submit=cm-add]') && e.target.id) feed.commentDrafts[e.target.id] = e.target.value;
  });
  document.addEventListener('change', (e) => { if (e.target.closest?.('form[data-submit=p-compose]') && e.target.type !== 'file') keepDraft(); });
}

export const feedSubmit = {
  async 'p-compose'(form, data, ctx) {
    const cid = form.dataset.cid;
    const ups = (feed.uploads[cid] || []).map((u, i) => ({ id: u.id, alt: data[`alt-${i}`] || '' }));
    const b = form.querySelector('button[type=submit]'); b.disabled = true;
    form.querySelectorAll('.field__error').forEach((x) => x.remove()); form.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
    try {
      const r = await api(`/api/communities/${encodeURIComponent(cid)}/posts`, { method: 'POST', body: { title: data.ptitle || '', body: data.pbody || '', linkUrl: data.plink || '', eventId: data.pevent || '', offerId: data.poffer || '', images: ups, announcement: data.announcement === 'yes' } });
      feed.uploads[cid] = []; feed.composerOpen[cid] = false; feed.drafts[cid] = {};
      toast(r.message);
      reloadHook(ctx);
    } catch (err) {
      b.disabled = false;
      const map = { body: 'pbody', title: 'ptitle', linkUrl: 'plink', eventId: 'pevent', offerId: 'poffer' };
      const fields = err.fields || {};
      if (fields.title || fields.linkUrl || fields.eventId || fields.offerId) form.querySelector('.composer__more')?.setAttribute('open', '');
      for (const [k, msg] of Object.entries(fields)) {
        const input = form.querySelector(`#${map[k] || 'pbody'}`);
        if (input) { input.setAttribute('aria-invalid', 'true'); input.closest('.field')?.insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>${esc(msg)}</span></p>`); }
      }
      if (!Object.keys(fields).length) toast(err.message, 'triangle-alert');
      form.querySelector('[aria-invalid="true"]')?.focus();
    }
  },
  async 'cm-add'(form, data, ctx) {
    const pid = form.dataset.post;
    const b = form.querySelector('button[type=submit]'); b.disabled = true;
    try {
      const r = await api(`/api/posts/${encodeURIComponent(pid)}/comments`, { method: 'POST', body: { body: data.body || '', parentId: form.dataset.parent || null } });
      feed.posts[pid].counts.comments = r.commentCount; feed.replyTo[pid] = null; delete feed.commentDrafts[`cmb-${pid}-${form.dataset.parent || ''}`];
      await loadComments(pid); ctx.rerender({ focus: false });
      document.getElementById(`comment-${r.comment.id}`)?.focus?.();
    } catch (err) {
      b.disabled = false;
      form.querySelector('.field__error')?.remove();
      form.querySelector('textarea').setAttribute('aria-invalid', 'true');
      form.querySelector('textarea').insertAdjacentHTML('afterend', `<p class="field__error comment-form__error">${icon('circle-alert')}<span>${esc(Object.values(err.fields || {})[0] || err.message)}</span></p>`);
    }
  },
};

/** Leerer Zustand für Feeds */
export const emptyFeed = (title, text, action = '') => `<div class="mt-4">${empty({ ic: 'message-circle', title, text, action })}</div>`;
