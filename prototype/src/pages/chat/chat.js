// Chats: Übersicht (#/chats) und Gespräch (#/chat/:id). Community-Chats, Ankündigungskanäle, Veranstaltungs-Chats.
// Bewusst keine Direktnachrichten zwischen einzelnen Personen. Alle Rechte prüft der Server (server/modules/chat.js);
// die Oberfläche blendet nur aus, was ohnehin nicht geht. Neue Nachrichten kommen als Signal (src/data/live.js)
// und werden danach über die API nachgeladen.
import { icon, btn, esc, alertBox, empty, badge, choice } from '../../components/ui.js';
import { toast, openDialog, confirmDialog } from '../../components/overlay.js';
import { api } from '../../data/api.js';
import { S } from '../../data/store.js';
import { longDate, today, isoDate } from '../../data/dates.js';
import { live, onLive, refreshUnread } from '../../data/live.js';
import { reportDialog, reasonDialog, uploadFile } from '../communities/feed-ui.js';

const state = { list: null, listError: null, channels: {}, drafts: {}, filter: 'alle' };
const KIND = { community: ['Community-Chat', 'message-circle', ''], announcements: ['Ankündigungen', 'megaphone', 'info'], event: ['Veranstaltung', 'calendar', 'success'] };
const loggedIn = () => !!S().user;
let currentId = null; // offener Kanal
let rerenderHook = null;
let pendingSync = Promise.resolve();

// ---------- Hilfen ----------
const time = (iso) => new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
function dayLabel(iso) {
  const d = isoDate(new Date(iso)); const t = isoDate(today());
  const y = new Date(today()); y.setDate(y.getDate() - 1);
  if (d === t) return 'Heute';
  if (d === isoDate(y)) return 'Gestern';
  return longDate(d);
}
function shortWhen(iso) {
  if (!iso) return '';
  const d = isoDate(new Date(iso));
  if (d === isoDate(today())) return time(iso);
  return dayLabel(iso).replace(/^(\w+), /, '');
}
/** Text sicher darstellen: maskieren, Links klickbar (nur http/https), Zeilenumbrüche erhalten */
function richText(t) {
  return esc(t).replace(/(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/g, (m) => {
    const clean = m.replace(/[.,;:!?)]+$/, ''); const rest = m.slice(clean.length);
    const href = clean.startsWith('http') ? clean : `https://${clean}`;
    return `<a href="${href}" target="_blank" rel="noopener noreferrer nofollow ugc">${clean}</a>${rest}`;
  });
}
const newClientId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9_-]/g, '');
const chan = (id) => (state.channels[id] ||= { info: null, messages: [], hasMore: false, error: null, replyTo: null, editing: null, uploads: [], pending: [], newBelow: 0, lastRead: 0, unreadMarker: null });

function avatarHtml(item, size = '') {
  const c = item.context || {};
  if (c.type === 'event') return `<span class="chat-avatar chat-avatar--event ${size}" aria-hidden="true">${icon('calendar')}</span>`;
  if (c.avatarUrl) return `<img class="chat-avatar ${size}" src="${esc(c.avatarUrl)}" alt="">`;
  return `<span class="chat-avatar ${size}" aria-hidden="true">${esc((c.name || '?')[0])}</span>`;
}
function kindBadge(kind) { const [l, ic, v] = KIND[kind]; return badge(l, v, ic); }
const loginPrompt = (ziel) => empty({ ic: 'message-circle', h1: true, title: 'Chats', text: 'Melden Sie sich an, um die Chats Ihrer Communities und Veranstaltungen zu sehen.', action: btn('Anmelden', { href: `#/login?ziel=${encodeURIComponent(ziel)}`, icon: 'log-out' }) });

function connectionBanner() {
  if (live.state !== 'lost' && live.state !== 'reconnecting') return '';
  return `<div class="chat-connection" role="status">${icon('wifi-off', 'icon--sm')}<span>Verbindung unterbrochen. Wir verbinden automatisch neu und laden verpasste Nachrichten nach.</span></div>`;
}

// ---------- Übersicht ----------
function listItems(items, activeId) {
  return items.map((c) => {
    const last = c.last;
    return `<li><a class="chat-item ${c.id === activeId ? 'is-active' : ''}" href="#/chat/${encodeURIComponent(c.id)}" ${c.id === activeId ? 'aria-current="page"' : ''}>
      ${avatarHtml(c)}
      <span class="chat-item__main">
        <span class="chat-item__top"><span class="chat-item__title">${esc(c.title)}</span><span class="chat-item__time">${last ? esc(shortWhen(last.at)) : ''}</span></span>
        <span class="chat-item__kind">${icon(KIND[c.kind][1], 'icon--sm')}${KIND[c.kind][0]}${c.readOnly ? ' · nur lesen' : ''}${c.muted ? ` · ${icon('bell-off', 'icon--sm')}<span class="sr-only">stumm</span>` : ''}</span>
        <span class="chat-item__preview">${last ? `${last.important ? '<strong class="chat-item__important">Wichtig:</strong> ' : ''}${esc(last.author)}: ${esc(last.text)}` : '<span class="muted">Noch keine Nachrichten</span>'}</span>
      </span>
      ${c.unread ? `<span class="chat-item__unread ${c.muted ? 'is-muted' : ''}" aria-label="${c.unread} ungelesen">${c.unread > 99 ? '99+' : c.unread}</span>` : ''}
    </a></li>`;
  }).join('');
}
const FILTERS = [['alle', 'Alle'], ['communities', 'Communities'], ['veranstaltungen', 'Veranstaltungen'], ['ankuendigungen', 'Ankündigungen']];
const filterFn = { alle: () => true, communities: (c) => c.kind === 'community', veranstaltungen: (c) => c.kind === 'event', ankuendigungen: (c) => c.kind === 'announcements' };

function sidebar(activeId) {
  if (state.listError) return alertBox('Chats konnten nicht geladen werden', esc(state.listError), 'danger');
  if (!state.list) return `<p class="muted" role="status">Chats werden geladen …</p>`;
  const items = state.list.filter(filterFn[state.filter] || filterFn.alle);
  return `<div class="chat-filters" role="group" aria-label="Chats filtern">${FILTERS.map(([k, l]) => `<button type="button" class="chip ${state.filter === k ? 'is-active' : ''}" data-action="chat-filter" data-filter="${k}" aria-pressed="${state.filter === k}">${l}</button>`).join('')}</div>
    ${items.length ? `<ul class="chat-list" aria-label="Ihre Chats">${listItems(items, activeId)}</ul>`
    : state.list.length ? `<p class="muted mt-4">In dieser Auswahl gibt es keine Chats.</p>`
    : empty({ ic: 'message-circle', title: 'Noch keine Chats', text: 'Chats gibt es in Communities, die einen Chat eingeschaltet haben, und bei Veranstaltungen, zu denen Sie angemeldet sind.', action: `<div class="btn-row" style="justify-content:center">${btn('Communities entdecken', { href: '#/communities?ansicht=entdecken', variant: 'secondary', icon: 'users' })}${btn('Veranstaltungen', { href: '#/veranstaltungen', variant: 'secondary', icon: 'calendar' })}</div>` })}
    <p class="small muted chat-dm-note">${icon('shield-check', 'icon--sm')}Bei CIRUNO gibt es bewusst keine privaten Nachrichten zwischen einzelnen Personen. Gesprochen wird in Communities und Veranstaltungen – mit Moderation.</p>`;
}
async function loadList() {
  try { const r = await api('/api/chats'); state.list = r.chats; state.listError = null; live.unread = r.unread; }
  catch (e) { state.listError = e.message; }
}

export const overview = {
  area: 'person',
  title: 'Chats',
  render() {
    if (!loggedIn()) return `<div class="page">${loginPrompt('/chats')}</div>`;
    return `<div class="page chat-page">${connectionBanner()}
      <div class="chat-layout">
        <section class="chat-sidebar is-only" aria-labelledby="chats-h"><h1 id="chats-h">Chats</h1>${sidebar(null)}</section>
        <section class="chat-empty-pane" aria-hidden="true">${icon('message-circle', 'icon--lg')}<p>Wählen Sie links einen Chat.</p></section>
      </div></div>`;
  },
  mount(root, params, query, ctx) {
    currentId = null;
    rerenderHook = () => ctx.rerender({ focus: false });
    if (!loggedIn()) return;
    if (!state.list || overview.stale) { overview.stale = false; loadList().then(() => ctx.rerender({ focus: false })); }
  },
  actions: {
    'chat-filter': (el, e, ctx) => { state.filter = el.dataset.filter; ctx.rerender({ focus: false }); },
  },
};

// ---------- Gespräch ----------
function replyQuote(r) {
  if (!r) return '';
  return `<button type="button" class="chat-quote ${r.gone ? 'is-gone' : ''}" data-action="chat-jump" data-seq="${r.seq}">${icon('reply', 'icon--sm')}<span><strong>${esc(r.author || '')}</strong> ${esc(r.text)}</span></button>`;
}
function refBox(ref) {
  if (!ref) return '';
  if (ref.type === 'municipal_post') {
    if (ref.unavailable) return `<p class="chat-ref is-gone">${icon('landmark', 'icon--sm')}Diese Mitteilung ist nicht mehr verfügbar.</p>`;
    return `<a class="chat-ref" href="${esc(ref.link)}">${icon('landmark')}<span><strong>${esc(ref.title)}</strong><span class="small muted">Offizielle Mitteilung · ganzen Text lesen</span></span>${icon('chevron-right', 'icon--sm')}</a>`;
  }
  const e = ref.event;
  if (!e || e.unavailable) return `<p class="chat-ref is-gone">${icon('calendar', 'icon--sm')}${e?.membersOnly ? 'Eine Veranstaltung nur für Mitglieder einer Community' : 'Diese Veranstaltung ist nicht mehr verfügbar.'}</p>`;
  return `<a class="chat-ref" href="#/veranstaltung/${encodeURIComponent(e.id)}">${icon('calendar')}<span><strong>${esc(e.title)}</strong><span class="small muted">${esc(e.date ? longDate(e.date) : '')}${e.start ? `, ${esc(e.start)} Uhr` : ''}</span></span>${icon('chevron-right', 'icon--sm')}</a>`;
}
function menu(m) {
  const items = [];
  if (m.status === 'published' && !m.blocked) items.push(['chat-reply', 'reply', 'Antworten']);
  if (m.canEdit) items.push(['chat-edit', 'pencil', 'Bearbeiten']);
  if (m.canDelete && !m.deleted) items.push(['chat-delete', 'trash-2', 'Löschen']);
  if (m.canReport && m.status === 'published' && !m.blocked) items.push(['chat-report', 'flag', 'Melden']);
  if (m.canBlock && !m.blocked) items.push(['chat-block', 'ban', 'Person blockieren']);
  if (m.canRemove && m.status === 'published') items.push(['chat-remove', 'circle-alert', 'Entfernen (Moderation)', 'is-danger']);
  if (m.canBan) items.push(['chat-ban', 'user-round-x', 'Aus dem Chat ausschließen', 'is-danger']);
  if (!items.length) return '';
  return `<details class="chat-msg__menu"><summary aria-label="Aktionen zur Nachricht von ${esc(m.author.name)}, ${time(m.createdAt)}">${icon('ellipsis')}</summary><div class="post__menu-list">${items.map(([a, ic, l, cls]) => `<button type="button" class="${cls || ''}" data-action="${a}" data-seq="${m.seq}">${icon(ic, 'icon--sm')}${l}</button>`).join('')}</div></details>`;
}
function bodyHtml(m) {
  if (m.deleted) return `<p class="chat-msg__gone">${icon('trash-2', 'icon--sm')}Nachricht gelöscht</p>`;
  if (m.removed) return `<p class="chat-msg__gone">${icon('circle-alert', 'icon--sm')}Von der Moderation entfernt${m.mine && m.removedReason ? `. Begründung: ${esc(m.removedReason)}` : ''}</p>${m.mine && m.text ? `<p class="chat-msg__text is-struck">${richText(m.text)}</p><p class="small muted">Nur Sie sehen den ursprünglichen Text. Er wird nach 90 Tagen gelöscht.</p>` : ''}`;
  if (m.blocked) return `<p class="chat-msg__gone">${icon('ban', 'icon--sm')}Nachricht einer blockierten Person ausgeblendet</p>`;
  const imgs = m.images?.length ? `<div class="chat-msg__images chat-msg__images--${Math.min(m.images.length, 4)}">${m.images.map((i) => `<a href="${esc(i.url)}" target="_blank" rel="noopener"><img src="${esc(i.url)}" alt="${esc(i.alt || 'Bild ohne Beschreibung')}" loading="lazy" width="${i.width}" height="${i.height}"></a>`).join('')}</div>` : '';
  return `${replyQuote(m.replyTo)}${m.text ? `<p class="chat-msg__text">${richText(m.text)}</p>` : ''}${imgs}${refBox(m.ref)}`;
}
function messageHtml(m, prev, isAnn) {
  const grouped = !isAnn && prev && !prev.pending && prev.author.key === m.author.key && new Date(m.createdAt) - new Date(prev.createdAt) < 5 * 60000 && !m.replyTo;
  const meta = `<span class="chat-msg__time">${time(m.createdAt)}${m.editedAt && !m.deleted && !m.removed ? ' · bearbeitet' : ''}</span>`;
  if (isAnn) {
    return `<li class="chat-ann ${m.important ? 'is-important' : ''}" id="msg-${m.seq}" data-seq="${m.seq}">
      <header class="chat-ann__head">${m.important ? badge('Wichtig', 'warning', 'triangle-alert') : ''}<span class="chat-ann__author">${esc(m.author.name)}${m.author.badge ? ` <span class="chat-role">${esc(m.author.badge)}</span>` : ''}</span>${meta}${menu(m)}</header>
      ${bodyHtml(m)}</li>`;
  }
  return `<li class="chat-msg ${m.mine ? 'is-mine' : ''} ${grouped ? 'is-grouped' : ''} ${m.pending ? 'is-pending' : ''} ${m.failed ? 'is-failed' : ''}" id="msg-${m.seq || m.clientId}" data-seq="${m.seq || ''}">
    ${!m.mine && !grouped ? `<span class="chat-msg__avatar" aria-hidden="true">${esc(m.author.initial)}</span>` : ''}
    <div class="chat-msg__bubble">
      ${!m.mine && !grouped ? `<p class="chat-msg__author">${esc(m.author.name)}${m.author.badge ? ` <span class="chat-role">${esc(m.author.badge)}</span>` : ''}</p>` : ''}
      ${bodyHtml(m)}
      <p class="chat-msg__meta">${m.pending ? (m.failed ? `<span class="chat-msg__failed">${icon('circle-alert', 'icon--sm')}Nicht gesendet</span> <button type="button" class="link-btn" data-action="chat-retry" data-client="${esc(m.clientId)}">Erneut senden</button>` : `<span>${icon('clock', 'icon--sm')}Wird gesendet …</span>`) : meta}</p>
    </div>
    ${m.pending ? '' : menu(m)}
  </li>`;
}
function historyHtml(c) {
  const isAnn = c.info.channel.kind === 'announcements';
  const out = []; let lastDay = null; let prev = null;
  const all = [...c.messages, ...c.pending];
  for (const m of all) {
    const day = isoDate(new Date(m.createdAt));
    if (day !== lastDay) { out.push(`<li class="chat-day" role="separator"><span>${esc(dayLabel(m.createdAt))}</span></li>`); lastDay = day; prev = null; }
    if (c.unreadMarker && m.seq === c.unreadMarker) out.push(`<li class="chat-new" role="separator"><span>Neue Nachrichten</span></li>`);
    out.push(messageHtml(m, prev, isAnn)); prev = m;
  }
  return out.join('');
}
function composer(c) {
  const me = c.info.me;
  if (!me.canPost) return `<div class="chat-composer chat-composer--blocked" role="status">${icon(me.readOnly ? 'lock' : 'info', 'icon--sm')}<span>${esc(me.postBlock || 'Hier können Sie nicht schreiben.')}</span></div>`;
  const reply = c.replyTo ? c.messages.find((m) => m.seq === c.replyTo) : null;
  const edit = c.editing ? c.messages.find((m) => m.seq === c.editing) : null;
  const isAnn = c.info.channel.kind === 'announcements';
  const draft = state.drafts[c.info.channel.id] || { text: '', important: false };
  return `<form class="chat-composer" data-submit="chat-send" novalidate>
    ${reply ? `<div class="chat-composer__context">${icon('reply', 'icon--sm')}<span>Antwort an <strong>${esc(reply.author.name)}</strong>: ${esc((reply.text || '').slice(0, 80))}</span><button type="button" class="icon-btn" data-action="chat-reply-cancel" aria-label="Antwort abbrechen">${icon('x')}</button></div>` : ''}
    ${edit ? `<div class="chat-composer__context">${icon('pencil', 'icon--sm')}<span>Nachricht bearbeiten</span><button type="button" class="icon-btn" data-action="chat-edit-cancel" aria-label="Bearbeiten abbrechen">${icon('x')}</button></div>` : ''}
    ${c.uploads.length ? `<ul class="chat-uploads">${c.uploads.map((u, i) => `<li><img src="${esc(u.url)}" alt=""><label class="sr-only" for="calt-${i}">Bildbeschreibung ${i + 1}</label><input class="input input--sm" id="calt-${i}" data-alt-index="${i}" placeholder="Was ist zu sehen? (freiwillig)" maxlength="200" value="${esc(u.alt || '')}"><button type="button" class="icon-btn" data-action="chat-upload-remove" data-index="${i}" aria-label="Bild ${i + 1} entfernen">${icon('x')}</button></li>`).join('')}</ul>` : ''}
    <div class="chat-composer__row">
      ${!edit && c.uploads.length < (c.info.maxImages || 4) ? `<label class="icon-btn chat-composer__attach" title="Bild anhängen">${icon('image')}<span class="sr-only">Bild anhängen (PNG oder JPEG, höchstens 2 MB)</span><input type="file" accept="image/png,image/jpeg" class="sr-only" data-change="chat-upload"></label>` : ''}
      <label class="sr-only" for="chat-text">${isAnn ? 'Ankündigung schreiben' : 'Nachricht schreiben'}</label>
      <textarea id="chat-text" class="textarea chat-composer__input" rows="1" maxlength="${c.info.maxText || 2000}" placeholder="${isAnn ? 'Ankündigung schreiben …' : 'Nachricht schreiben …'}" data-chat-input>${esc(edit ? (state.drafts[`edit:${edit.seq}`] ?? edit.text ?? '') : draft.text)}</textarea>
      <button type="submit" class="btn chat-composer__send" aria-label="${edit ? 'Änderung speichern' : 'Senden'}">${icon(edit ? 'check' : 'send')}</button>
    </div>
    <div class="chat-composer__foot">
      ${me.canImportant && !edit ? `<label class="chat-important"><input type="checkbox" name="important" ${draft.important ? 'checked' : ''} data-chat-important> Als wichtig markieren (alle Mitglieder werden benachrichtigt)</label>` : ''}
      <span class="small muted" data-chat-status role="status"></span>
      <span class="small muted chat-composer__hint">Strg + Eingabe sendet</span>
    </div>
  </form>`;
}
function header(c) {
  const ch = c.info.channel; const ctxInfo = ch.context; const me = c.info.me;
  const sub = ctxInfo.type === 'event'
    ? `<a href="${esc(ctxInfo.link)}">${icon('calendar', 'icon--sm')}${esc(ctxInfo.date ? longDate(ctxInfo.date) : '')}${ctxInfo.time ? `, ${esc(ctxInfo.time)} Uhr` : ''}${ctxInfo.placeName ? ` · ${esc(ctxInfo.placeName)}` : ''}</a>`
    : `<a href="${esc(ctxInfo.link)}">${icon('users', 'icon--sm')}${esc(ctxInfo.name)}${c.info.members ? ` · ${c.info.members} Mitglieder` : ''}</a>`;
  return `<header class="chat-head">
    <a class="icon-btn chat-head__back" href="#/chats" aria-label="Zurück zur Chat-Übersicht">${icon('chevron-left')}</a>
    ${avatarHtml(ch)}
    <div class="chat-head__main"><h1 class="chat-head__title">${esc(ch.kind === 'announcements' ? ctxInfo.name : ch.title)}</h1>
      <p class="chat-head__sub">${kindBadge(ch.kind)} ${sub}</p></div>
    <div class="chat-head__actions">
      <button type="button" class="icon-btn" data-action="chat-settings" aria-label="Benachrichtigungen für diesen Chat">${icon(me.notify === 'off' || me.mutedUntil ? 'bell-off' : 'bell')}</button>
      ${me.canModerate ? `<button type="button" class="icon-btn" data-action="chat-modtools" aria-label="Moderation dieses Chats">${icon('shield-check')}</button>` : ''}
    </div>
  </header>`;
}

export const conversation = {
  area: 'person',
  title: (p) => state.channels[p.id]?.info?.channel?.title || 'Chat',
  render(params) {
    if (!loggedIn()) return `<div class="page">${loginPrompt(`/chat/${params.id}`)}</div>`;
    const c = chan(params.id);
    let main;
    if (c.error) {
      main = `<div class="chat-main chat-main--empty">${empty({ ic: c.status === 404 ? 'lock' : 'circle-alert', h1: true, title: c.status === 404 ? 'Diesen Chat gibt es nicht oder Sie haben keinen Zugang' : c.status === 403 ? 'Kein Zugang' : 'Chat konnte nicht geladen werden', text: esc(c.error), action: btn('Zur Übersicht', { href: '#/chats', variant: 'secondary', icon: 'chevron-left' }) })}</div>`;
    } else if (!c.info) {
      main = `<div class="chat-main"><h1 class="sr-only">Chat</h1><p class="muted" role="status" style="padding:24px">Chat wird geladen …</p></div>`;
    } else {
      const isAnn = c.info.channel.kind === 'announcements';
      main = `<div class="chat-main">${header(c)}
        <div class="chat-scroll">
          ${c.info.me.readOnly ? `<div class="chat-notice">${alertBox('', esc(c.info.me.readOnly), 'warning', 'lock')}</div>` : ''}
          <details class="chat-rules"><summary>${icon('info', 'icon--sm')}Regeln und Datenschutz in diesem Chat</summary><p class="prewrap">${esc(c.info.rules)}</p>
            <p class="small muted">Nur ${c.info.channel.kind === 'event' ? 'Angemeldete und die Veranstaltung' : 'Mitglieder'} können mitlesen – das CIRUNO-Team nicht. Es sieht nur gemeldete Nachrichten. Es gibt keine Lesebestätigungen. Gelöschte Nachrichten verschwinden sofort; von der Moderation entfernte nach 90 Tagen.</p></details>
          ${c.hasMore ? `<div class="chat-more">${btn('Ältere Nachrichten laden', { action: 'chat-older', variant: 'secondary', size: 'sm', icon: 'chevron-down' })}</div>` : ''}
          ${c.messages.length || c.pending.length ? `<ol class="chat-log ${isAnn ? 'chat-log--ann' : ''}" aria-label="Nachrichten" aria-live="polite" aria-relevant="additions">${historyHtml(c)}</ol>`
            : `<div class="chat-main--empty">${empty({ ic: isAnn ? 'megaphone' : 'message-circle', title: isAnn ? 'Noch keine Ankündigungen' : 'Noch keine Nachrichten', text: c.info.me.canPost ? (isAnn ? 'Ankündigungen erreichen alle Mitglieder. Schreiben Sie die erste.' : 'Schreiben Sie die erste Nachricht – zum Beispiel eine Begrüßung.') : 'Hier erscheinen Nachrichten, sobald jemand schreibt.' })}</div>`}
        </div>
        ${c.newBelow ? `<button type="button" class="chat-newbelow" data-action="chat-to-bottom">${icon('chevron-down', 'icon--sm')}${c.newBelow} neue ${c.newBelow === 1 ? 'Nachricht' : 'Nachrichten'}</button>` : ''}
        ${composer(c)}
      </div>`;
    }
    return `<div class="page chat-page chat-page--open">${connectionBanner()}
      <div class="chat-layout">
        <section class="chat-sidebar" aria-label="Alle Chats"><h2 class="chat-sidebar__title">Chats</h2>${sidebar(params.id)}</section>
        ${main}
      </div></div>`;
  },
  mount(root, params, query, ctx) {
    const id = params.id;
    const c = chan(id);
    const first = currentId !== id;
    currentId = id;
    rerenderHook = () => ctx.rerender({ focus: false });
    if (!loggedIn()) return;
    if (!state.list) loadList().then(() => rerenderHook?.());
    if (first && !c.loading) {
      c.loading = true;
      openChannel(id).then(() => { c.loading = false; rerenderHook?.(); requestAnimationFrame(() => scrollToEnd(true)); });
    }
    // Eingaben merken (Entwurf überlebt Neuzeichnen und Seitenwechsel)
    const ta = root.querySelector('[data-chat-input]');
    if (ta) {
      autosize(ta);
      ta.addEventListener('input', () => {
        autosize(ta);
        if (c.editing) state.drafts[`edit:${c.editing}`] = ta.value; else (state.drafts[id] ||= { text: '', important: false }).text = ta.value;
      });
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ta.form.requestSubmit(); } });
    }
    root.querySelector('[data-chat-important]')?.addEventListener('change', (e) => { (state.drafts[id] ||= { text: '', important: false }).important = e.target.checked; });
    root.querySelectorAll('[data-alt-index]').forEach((inp) => inp.addEventListener('input', () => { const u = c.uploads[Number(inp.dataset.altIndex)]; if (u) u.alt = inp.value; }));
  },
  actions: {
    'chat-filter': (el, e, ctx) => { state.filter = el.dataset.filter; ctx.rerender({ focus: false }); },
    'chat-reply': (el, e, ctx) => { const c = chan(ctx.params.id); c.replyTo = Number(el.dataset.seq); c.editing = null; closeMenus(); ctx.rerender({ focus: false }); focusInput(); },
    'chat-reply-cancel': (el, e, ctx) => { chan(ctx.params.id).replyTo = null; ctx.rerender({ focus: false }); focusInput(); },
    'chat-edit': (el, e, ctx) => { const c = chan(ctx.params.id); c.editing = Number(el.dataset.seq); c.replyTo = null; closeMenus(); ctx.rerender({ focus: false }); focusInput(); },
    'chat-edit-cancel': (el, e, ctx) => { const c = chan(ctx.params.id); delete state.drafts[`edit:${c.editing}`]; c.editing = null; ctx.rerender({ focus: false }); },
    'chat-jump': (el) => { const t = document.getElementById(`msg-${el.dataset.seq}`); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('is-highlight'); setTimeout(() => t.classList.remove('is-highlight'), 1600); } },
    'chat-to-bottom': (el, e, ctx) => { chan(ctx.params.id).newBelow = 0; ctx.rerender({ focus: false }); scrollToEnd(true); markRead(ctx.params.id); },
    async 'chat-older'(el, e, ctx) {
      const c = chan(ctx.params.id);
      const before = c.messages[0]?.seq; if (!before) return;
      try {
        const r = await api(`/api/chat/channels/${encodeURIComponent(ctx.params.id)}/messages?before=${before}`);
        const h = document.documentElement.scrollHeight;
        c.messages = [...r.messages, ...c.messages]; c.hasMore = r.hasMore;
        ctx.rerender({ focus: false });
        window.scrollBy(0, document.documentElement.scrollHeight - h);
      } catch (err) { toast(err.message, 'triangle-alert'); }
    },
    async 'chat-delete'(el, e, ctx) {
      closeMenus();
      if (!(await confirmDialog({ title: 'Nachricht löschen?', text: 'Die Nachricht verschwindet für alle. Das lässt sich nicht rückgängig machen.', confirm: 'Löschen', danger: true }))) return;
      try { await api(`/api/chat/messages/${el.dataset.seq}`, { method: 'DELETE' }); await reloadOne(ctx.params.id, Number(el.dataset.seq)); toast('Nachricht gelöscht.'); }
      catch (err) { toast(err.message, 'triangle-alert'); }
      ctx.rerender({ focus: false });
    },
    'chat-report': (el, e, ctx) => { closeMenus(); reportDialog('chat_message', el.dataset.seq, { teamOnly: chan(ctx.params.id).info?.channel.kind === 'event' }); },
    async 'chat-block'(el, e, ctx) {
      closeMenus();
      const m = chan(ctx.params.id).messages.find((x) => x.seq === Number(el.dataset.seq));
      if (!(await confirmDialog({ title: `${esc(m?.author.name || 'Person')} blockieren?`, text: 'Sie sehen keine Nachrichten dieser Person mehr – in keinem Chat – und bekommen keine Benachrichtigungen von ihr. Die Person erfährt davon nichts. Sie können das jederzeit in den Chat-Einstellungen aufheben. Wenn jemand Sie belästigt, melden Sie die Nachricht bitte zusätzlich.', confirm: 'Blockieren', danger: true }))) return;
      try { const r = await api('/api/me/blocks', { method: 'POST', body: { messageSeq: Number(el.dataset.seq) } }); toast(`${r.name} ist blockiert.`); await reloadAll(ctx.params.id); }
      catch (err) { toast(err.message, 'triangle-alert'); }
      ctx.rerender({ focus: false });
    },
    async 'chat-remove'(el, e, ctx) {
      closeMenus();
      const reason = await reasonDialog('Nachricht entfernen', 'Die Nachricht verschwindet für alle. Die Person erhält Ihre Begründung. Der Vorgang steht im Moderationsverlauf des Chats.', 'Entfernen');
      if (!reason) return;
      try { await api(`/api/chat/messages/${el.dataset.seq}/remove`, { method: 'POST', body: { reason } }); await reloadOne(ctx.params.id, Number(el.dataset.seq)); toast('Nachricht entfernt.'); }
      catch (err) { toast(err.message, 'triangle-alert'); }
      ctx.rerender({ focus: false });
    },
    async 'chat-ban'(el, e, ctx) {
      closeMenus();
      const reason = await reasonDialog('Aus dem Chat ausschließen', 'Die Person kann in diesem Chat nichts mehr schreiben' + (chan(ctx.params.id).info?.channel.kind === 'event' ? ' und ihn nicht mehr lesen' : '') + '. Ihre Mitgliedschaft bzw. Anmeldung bleibt bestehen. Sie erhält Ihre Begründung. Sie können den Ausschluss in der Moderation wieder aufheben.', 'Ausschließen');
      if (!reason) return;
      try { await api(`/api/chat/messages/${el.dataset.seq}/ban`, { method: 'POST', body: { reason } }); toast('Die Person ist aus diesem Chat ausgeschlossen.'); }
      catch (err) { toast(err.message, 'triangle-alert'); }
    },
    'chat-upload-remove': (el, e, ctx) => {
      const c = chan(ctx.params.id); const [u] = c.uploads.splice(Number(el.dataset.index), 1);
      if (u) api(`/api/chat/uploads/${encodeURIComponent(u.id)}`, { method: 'DELETE' }).catch(() => {});
      ctx.rerender({ focus: false });
    },
    async 'chat-upload'(el, e, ctx) {
      const file = el.files?.[0]; if (!file) return;
      const status = document.querySelector('[data-chat-status]');
      if (!['image/png', 'image/jpeg'].includes(file.type)) { if (status) status.textContent = 'Bitte ein Bild als PNG oder JPEG wählen.'; return; }
      if (file.size > 2 * 1024 * 1024) { if (status) status.textContent = 'Das Bild ist zu groß (höchstens 2 MB).'; return; }
      if (status) status.textContent = 'Bild wird hochgeladen …';
      try { const r = await uploadFile(`/api/chat/channels/${encodeURIComponent(ctx.params.id)}/uploads`, file); chan(ctx.params.id).uploads.push({ ...r.upload, alt: '' }); ctx.rerender({ focus: false }); }
      catch (err) { if (status) status.textContent = err.message; else toast(err.message, 'triangle-alert'); }
    },
    'chat-retry': (el, e, ctx) => { const c = chan(ctx.params.id); const p = c.pending.find((x) => x.clientId === el.dataset.client); if (p) { p.failed = false; ctx.rerender({ focus: false }); sendPending(ctx.params.id, p); } },
    'chat-settings': (el, e, ctx) => settingsDialog(ctx.params.id),
    'chat-modtools': (el, e, ctx) => modDialog(ctx.params.id),
  },
  submit: {
    async 'chat-send'(form, data, ctx) {
      const id = ctx.params.id; const c = chan(id);
      const ta = form.querySelector('[data-chat-input]');
      const text = (ta?.value || '').trim();
      const status = form.querySelector('[data-chat-status]');
      if (c.editing) {
        const seq = c.editing;
        try {
          const r = await api(`/api/chat/messages/${seq}`, { method: 'PATCH', body: { text } });
          replaceMessage(c, r.message); c.editing = null; delete state.drafts[`edit:${seq}`]; ctx.rerender({ focus: false }); focusInput();
        } catch (err) { if (status) status.textContent = err.message; }
        return;
      }
      if (!text && !c.uploads.length) { if (status) status.textContent = 'Bitte schreiben Sie etwas.'; ta?.focus(); return; }
      const draft = state.drafts[id] || {};
      const p = {
        pending: true, clientId: newClientId(), text, images: [], createdAt: new Date().toISOString(), mine: true, author: { name: 'Sie', key: 'me', initial: 'S' },
        body: { text, replyTo: c.replyTo || undefined, important: !!draft.important || undefined, images: c.uploads.map((u) => ({ id: u.id, alt: u.alt || '' })) },
        replyTo: c.replyTo ? { seq: c.replyTo, ...(() => { const r = c.messages.find((m) => m.seq === c.replyTo); return { author: r?.author.name, text: (r?.text || '').slice(0, 90) }; })() } : null,
      };
      c.pending.push(p);
      state.drafts[id] = { text: '', important: false }; c.replyTo = null; c.uploads = [];
      ctx.rerender({ focus: false }); scrollToEnd(true); focusInput();
      await sendPending(id, p);
    },
  },
};

// ---------- Laden und Echtzeit ----------
async function openChannel(id) {
  const c = chan(id);
  try {
    const [info, msgs] = await Promise.all([api(`/api/chat/channels/${encodeURIComponent(id)}`), api(`/api/chat/channels/${encodeURIComponent(id)}/messages`)]);
    c.info = info; c.messages = msgs.messages; c.hasMore = msgs.hasMore; c.error = null;
    c.unreadMarker = msgs.messages.find((m) => m.seq > info.me.lastRead && !m.mine)?.seq || null;
    markRead(id);
  } catch (e) { c.error = e.message; c.status = e.status; }
}
async function reloadAll(id) {
  const c = chan(id); c.info = null; c.messages = [];
  await openChannel(id);
}
async function reloadOne(id, seq) {
  const c = chan(id);
  try { const r = await api(`/api/chat/messages/${seq}`); replaceMessage(c, r.message); }
  catch (e) { if (e.status === 404) c.messages = c.messages.filter((m) => m.seq !== seq); }
}
function replaceMessage(c, m) { const i = c.messages.findIndex((x) => x.seq === m.seq); if (i >= 0) c.messages[i] = m; }
/** Neue Nachrichten ab dem letzten bekannten Stand holen (nach Signal oder Wiederverbindung) */
function catchUp(id) {
  pendingSync = pendingSync.then(async () => {
    const c = chan(id);
    if (!c.info) return;
    const after = c.messages.reduce((mx, m) => Math.max(mx, m.seq || 0), 0);
    let r;
    try { r = await api(`/api/chat/channels/${encodeURIComponent(id)}/messages?after=${after}&limit=100`); }
    catch (e) { if (e.status === 404 || e.status === 403) { c.error = e.message; c.status = e.status; rerenderHook?.(); } return; }
    if (!r.messages.length) return;
    const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160;
    const fresh = r.messages.filter((m) => !c.messages.some((x) => x.seq === m.seq));
    c.messages.push(...fresh);
    // Eigene, noch als „wird gesendet“ angezeigte Nachrichten nicht doppelt zeigen
    c.pending = c.pending.filter((p) => !fresh.some((m) => m.mine && m.text === p.text && p.sent));
    if (currentId === id) {
      if (nearBottom && document.visibilityState === 'visible') { rerenderHook?.(); scrollToEnd(false); markRead(id); }
      else { c.newBelow += fresh.filter((m) => !m.mine).length; rerenderHook?.(); }
    }
  }).catch(() => {});
  return pendingSync;
}
async function sendPending(id, p) {
  const c = chan(id);
  try {
    const r = await api(`/api/chat/channels/${encodeURIComponent(id)}/messages`, { method: 'POST', body: { ...p.body, clientId: p.clientId } });
    c.pending = c.pending.filter((x) => x !== p);
    if (!c.messages.some((m) => m.seq === r.message.seq)) c.messages.push(r.message);
    c.messages.sort((a, b) => a.seq - b.seq);
  } catch (err) {
    if (err.status === 0) { p.failed = true; } // offline: Nachricht bleibt, „Erneut senden“ nutzt dieselbe Kennung
    else {
      c.pending = c.pending.filter((x) => x !== p);
      // Text zurück in das Eingabefeld, damit nichts verloren geht
      state.drafts[id] = { text: p.text, important: !!p.body.important };
      toast(err.message, 'triangle-alert');
    }
  }
  if (currentId === id) { rerenderHook?.(); scrollToEnd(false); }
}
let readTimer = null;
function markRead(id) {
  clearTimeout(readTimer);
  readTimer = setTimeout(() => {
    const c = chan(id); const seq = c.messages.reduce((mx, m) => Math.max(mx, m.seq || 0), 0);
    if (!seq) return;
    api(`/api/chat/channels/${encodeURIComponent(id)}/read`, { method: 'POST', body: { seq } }).then(() => {
      const item = state.list?.find((x) => x.id === id); if (item) item.unread = 0;
      refreshUnread();
    }).catch(() => {});
  }, 300);
}
// Ohne Animation: Springt direkt ans Ende (ruhig, auch bei „Bewegung reduzieren“)
function scrollToEnd() { requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'auto' })); }
function focusInput() { requestAnimationFrame(() => { const t = document.getElementById('chat-text'); if (t) { t.focus({ preventScroll: true }); const n = t.value.length; t.setSelectionRange(n, n); } }); }
function autosize(t) { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 180)}px`; }
function closeMenus() { document.querySelectorAll('.chat-msg__menu[open]').forEach((d) => d.removeAttribute('open')); }

let listTimer = null;
function refreshListSoon() { clearTimeout(listTimer); listTimer = setTimeout(() => { if (loggedIn()) loadList().then(() => { if (/^#\/chats?(\/|$)/.test(location.hash)) rerenderHook?.(); }); }, 400); }

onLive((ev) => {
  if (ev.type === 'state') { if (/^#\/chats?(\/|$|\?)/.test(location.hash)) rerenderHook?.(); return; }
  if (ev.type === 'resync') { if (currentId) catchUp(currentId); state.list && refreshListSoon(); overview.stale = true; return; }
  if (ev.type === 'message') {
    if (ev.channelId === currentId && /^#\/chat\//.test(location.hash)) catchUp(ev.channelId);
    refreshListSoon();
  }
  if (ev.type === 'update' && state.channels[ev.channelId]?.info) {
    reloadOne(ev.channelId, ev.seq).then(() => { if (ev.channelId === currentId) rerenderHook?.(); });
  }
  if (ev.type === 'channel') {
    const c = state.channels[ev.channelId];
    if (c) { c.info = null; if (ev.channelId === currentId) openChannel(ev.channelId).then(() => rerenderHook?.()); }
    refreshListSoon();
  }
});

/** Nach Abmelden: alles vergessen (keine Inhalte im Speicher lassen) */
export function resetChats() { state.list = null; state.channels = {}; state.drafts = {}; currentId = null; }

// ---------- Dialoge ----------
function settingsDialog(id) {
  const c = chan(id); const me = c.info?.me; if (!me) return;
  const modes = [['all', 'Bei jeder neuen Nachricht', 'Höchstens eine Benachrichtigung, bis Sie den Chat wieder öffnen.'], ['replies', 'Nur bei Antworten an mich und wichtigen Ankündigungen', ''], ['off', 'Nie', 'Ungelesene Nachrichten sehen Sie weiterhin in der Übersicht.']];
  const dlg = openDialog({
    title: 'Benachrichtigungen', sheet: true,
    body: `<fieldset class="policy" data-field="notify"><legend class="field__label">Wann möchten Sie benachrichtigt werden?</legend><div class="stack-sm">${modes.map(([k, l, d]) => choice({ name: 'notify', value: k, label: l, desc: d, radio: true, checked: me.notify === k })).join('')}</div></fieldset>
      <fieldset class="policy mt-4"><legend class="field__label">Vorübergehend stummschalten</legend>
        ${me.mutedUntil ? `<p class="small">Stumm bis ${esc(longDate(me.mutedUntil.slice(0, 10)))}.</p>` : ''}
        <div class="btn-row mt-2">${[1, 7, 30].map((d) => `<button type="button" class="btn btn--secondary btn--sm" data-mute="${d}">${d === 1 ? '1 Tag' : `${d} Tage`}</button>`).join('')}${me.mutedUntil ? '<button type="button" class="btn btn--secondary btn--sm" data-mute="0">Stummschaltung aufheben</button>' : ''}</div></fieldset>
      <section class="mt-6"><h3 class="field__label">Blockierte Personen</h3><div data-blocks><p class="small muted">Wird geladen …</p></div></section>
      <p class="small muted mt-4">Es gibt keine E-Mail- oder Push-Benachrichtigungen. Benachrichtigungen erscheinen im CIRUNO-Postfach.</p>`,
    actions: [{ label: 'Schließen', value: 'close', variant: 'secondary' }, { label: 'Speichern', value: 'save' }],
    onAction: (v, d) => {
      if (v !== 'save') return undefined;
      const notify = d.querySelector('input[name=notify]:checked')?.value;
      api(`/api/chat/channels/${encodeURIComponent(id)}/settings`, { method: 'PUT', body: { notify } })
        .then((r) => { me.notify = r.notify; me.mutedUntil = r.mutedUntil; toast('Gespeichert.'); refreshListSoon(); rerenderHook?.(); }).catch((e) => toast(e.message, 'triangle-alert'));
      return undefined;
    },
  });
  dlg.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-mute]');
    if (b) {
      try { const r = await api(`/api/chat/channels/${encodeURIComponent(id)}/settings`, { method: 'PUT', body: { muteDays: Number(b.dataset.mute) } }); me.mutedUntil = r.mutedUntil; toast(r.mutedUntil ? `Stumm bis ${longDate(r.mutedUntil.slice(0, 10))}.` : 'Stummschaltung aufgehoben.'); dlg.close(); refreshListSoon(); rerenderHook?.(); }
      catch (err) { toast(err.message, 'triangle-alert'); }
    }
    const u = e.target.closest('[data-unblock]');
    if (u) {
      try { await api(`/api/me/blocks/${encodeURIComponent(u.dataset.unblock)}`, { method: 'DELETE' }); u.closest('li').remove(); toast('Blockierung aufgehoben.'); reloadAll(id).then(() => rerenderHook?.()); }
      catch (err) { toast(err.message, 'triangle-alert'); }
    }
  });
  api('/api/me/blocks').then((r) => {
    const box = dlg.querySelector('[data-blocks]'); if (!box) return;
    box.innerHTML = r.blocks.length ? `<ul class="plain-list">${r.blocks.map((b) => `<li class="row row--between"><span>${esc(b.name)}</span><button type="button" class="btn btn--secondary btn--sm" data-unblock="${esc(b.key)}">Aufheben</button></li>`).join('')}</ul>` : '<p class="small muted">Sie haben niemanden blockiert.</p>';
  }).catch(() => {});
}
function modDialog(id) {
  const c = chan(id); if (!c.info?.me.canModerate) return;
  const dlg = openDialog({
    title: 'Moderation dieses Chats', sheet: true,
    body: `<p class="small muted">Nachrichten entfernen und Personen ausschließen Sie über das Menü (…) an der Nachricht. Gemeldete Nachrichten ${c.info.channel.kind === 'event' ? 'bearbeitet das CIRUNO-Team' : 'finden Sie in der Verwaltung der Community unter „Meldungen“'}.</p>
      <section class="mt-4"><h3 class="field__label">Ausgeschlossene Personen</h3><div data-bans><p class="small muted">Wird geladen …</p></div></section>
      <section class="mt-4"><h3 class="field__label">Verlauf</h3><div data-log><p class="small muted">Wird geladen …</p></div></section>
      ${c.info.me.canManage && c.info.channel.context.type === 'community' ? `<p class="mt-4"><a href="#/community/${encodeURIComponent(c.info.channel.context.slug)}?tab=verwaltung#chat-settings">Chat ein- und ausschalten (Verwaltung der Community)</a></p>` : ''}
      ${c.info.me.canManage && c.info.channel.context.type === 'event' ? `<p class="mt-4"><a href="#/veranstaltungen/verwalten/${encodeURIComponent(c.info.channel.context.id)}">Chat ein- und ausschalten (Verwaltung der Veranstaltung)</a></p>` : ''}`,
  });
  const load = () => {
    api(`/api/chat/channels/${encodeURIComponent(id)}/bans`).then((r) => {
      const box = dlg.querySelector('[data-bans]'); if (!box) return;
      box.innerHTML = r.bans.length ? `<ul class="plain-list">${r.bans.map((b) => `<li><div class="row row--between"><strong>${esc(b.name)}</strong><button type="button" class="btn btn--secondary btn--sm" data-unban="${esc(b.key)}">Aufheben</button></div><p class="small muted">${esc(b.reason)} · ${esc(b.by)}, ${esc(longDate(b.at.slice(0, 10)))}</p></li>`).join('')}</ul>` : '<p class="small muted">Niemand ist ausgeschlossen.</p>';
    }).catch(() => {});
    api(`/api/chat/channels/${encodeURIComponent(id)}/log`).then((r) => {
      const box = dlg.querySelector('[data-log]'); if (!box) return;
      box.innerHTML = r.log.length ? `<ol class="history">${r.log.slice(0, 30).map((l) => `<li class="history__item"><p class="history__title"><strong>${esc(l.label)}</strong> <span class="muted small">· ${esc(l.by)}${l.target ? ` → ${esc(l.target)}` : ''} · ${esc(longDate(l.at.slice(0, 10)))}</span></p>${l.detail ? `<p class="small">${esc(l.detail)}</p>` : ''}</li>`).join('')}</ol>` : '<p class="small muted">Noch keine Einträge.</p>';
    }).catch(() => {});
  };
  load();
  dlg.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-unban]'); if (!b) return;
    try { await api(`/api/chat/channels/${encodeURIComponent(id)}/bans/${encodeURIComponent(b.dataset.unban)}`, { method: 'DELETE' }); toast('Ausschluss aufgehoben.'); load(); }
    catch (err) { toast(err.message, 'triangle-alert'); }
  });
}

// ---------- Bausteine für Community- und Veranstaltungsseiten ----------
/** Links zu Chat und Ankündigungen einer Community (nur für Mitglieder mit Zugang) */
export function communityChatLinks(info) {
  if (!info?.member) return '';
  const items = [];
  if (info.chat?.id && info.chat.enabled) items.push(`<a class="btn btn--secondary btn--sm" href="#/chat/${encodeURIComponent(info.chat.id)}">${icon('message-circle')}<span>Chat${info.chat.unread ? ` <span class="nav-count">${info.chat.unread}</span>` : ''}</span></a>`);
  if (info.announcements?.id && info.announcements.enabled) items.push(`<a class="btn btn--secondary btn--sm" href="#/chat/${encodeURIComponent(info.announcements.id)}">${icon('megaphone')}<span>Ankündigungen${info.announcements.unread ? ` <span class="nav-count">${info.announcements.unread}</span>` : ''}</span></a>`);
  return items.length ? `<div class="btn-row chat-links">${items.join('')}</div>` : '';
}
/** Verwaltung: Chat und Ankündigungskanal ein-/ausschalten */
export function communityChatSettings(info) {
  if (!info?.canManage) return '';
  const role = info.announcements?.postRole || 'admin';
  return `<section class="card card--pad" id="chat-settings"><h2 style="font-size:1.2rem">Chat und Ankündigungskanal</h2>
    <p class="small muted mt-2">Nur Mitglieder können mitlesen. Das CIRUNO-Team liest nicht mit, es sieht nur gemeldete Nachrichten. Private Nachrichten zwischen einzelnen Personen gibt es nicht.</p>
    <form data-submit="c-chat" class="stack mt-4" novalidate>
      ${choice({ name: 'chat', value: '1', label: 'Community-Chat', desc: 'Alle Mitglieder können schreiben. Moderation und Administration können Nachrichten entfernen und Personen ausschließen.', checked: !!info.chat?.enabled })}
      ${choice({ name: 'announcements', value: '1', label: 'Ankündigungskanal', desc: 'Mitglieder lesen, nur berechtigte Rollen schreiben. Ankündigungen lassen sich als „wichtig“ markieren.', checked: !!info.announcements?.enabled })}
      <fieldset class="policy"><legend class="field__label">Wer darf Ankündigungen schreiben?</legend><div class="stack-sm">
        ${choice({ name: 'announcementsRole', value: 'admin', label: 'Administration und Eigentümer/in', radio: true, checked: role === 'admin' })}
        ${choice({ name: 'announcementsRole', value: 'moderator', label: 'Zusätzlich die Moderation', radio: true, checked: role === 'moderator' })}</div></fieldset>
      <p class="small muted">Ausschalten verbirgt den Kanal für Mitglieder. Der Verlauf bleibt erhalten und ist beim Wiedereinschalten wieder sichtbar.</p>
      <div>${btn('Speichern', { type: 'submit', icon: 'check' })}</div>
    </form></section>`;
}
/** Veranstaltung: Zugang zum Chat (Teilnehmende) bzw. Ein-/Ausschalten (Verwaltung) */
export function eventChatBox(info, { manage = false } = {}) {
  if (!info || info.loginRequired) return '';
  if (manage) {
    if (!info.canManage) return '';
    return `<section class="card card--pad"><h2 style="font-size:1.2rem">${icon('message-circle')} Chat zur Veranstaltung</h2>
      <p class="small muted mt-2">Ein Chat für Fragen und Absprachen. Lesen und schreiben können nur bestätigte Teilnehmende und die Verwaltung der Veranstaltung. Adresse und Teilnehmerliste erscheinen dort nicht. Sie können Nachrichten entfernen und Personen ausschließen. Sieben Tage nach der Veranstaltung wird der Chat schreibgeschützt.</p>
      <div class="btn-row mt-4">${info.enabled ? `${info.id ? btn('Chat öffnen', { href: `#/chat/${encodeURIComponent(info.id)}`, icon: 'message-circle' }) : ''}${btn('Chat ausschalten', { action: 'ev-chat-toggle', variant: 'secondary', attrs: 'data-on="0"' })}`
        : info.available ? btn('Chat einschalten', { action: 'ev-chat-toggle', icon: 'message-circle', attrs: 'data-on="1"' }) : '<p class="small muted">Für diese Veranstaltung ist kein Chat mehr möglich.</p>'}</div></section>`;
  }
  if (!info.enabled) return '';
  if (info.banned) return `<p class="small muted">${icon('ban', 'icon--sm')}Die Veranstaltung hat Sie vom Chat ausgeschlossen.</p>`;
  if (!info.id) return `<p class="small muted">${icon('message-circle', 'icon--sm')}Zu dieser Veranstaltung gibt es einen Chat für Angemeldete.</p>`;
  return `<a class="btn btn--secondary btn--block" href="#/chat/${encodeURIComponent(info.id)}">${icon('message-circle')}<span>Zum Chat der Veranstaltung${info.unread ? ` <span class="nav-count">${info.unread}</span>` : ''}</span></a>`;
}
