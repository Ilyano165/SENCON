// Einstieg: Hash-Router, Rahmen, Ereignis-Delegation
import { loadNotifications, resetNotifications } from './data/notifications.js';
import { store } from './data/store.js';
import { personShell, workspaceShell, linkShell } from './components/shell.js';
import { toast, confirmDialog } from './components/overlay.js';
import { globalActions } from './components/global-actions.js';
import { routes } from './routes.js';
import { providerNav, PROVIDER_ID } from './pages/provider/nav.js';
import loginPage from './pages/auth/login.js';
import { teamNav } from './pages/team/nav.js';
import { bootstrap, refreshAll, api, meta } from './data/api.js';
import { connectLive, disconnectLive, onLive, live } from './data/live.js';
import { resetChats } from './pages/chat/chat.js';

const app = document.getElementById('app');
let current = null; // { page, params, query, path }
let lastHash = ''; // Hash der zuletzt gezeichneten Seite (gleiche Seite neu gezeichnet → Eingaben erhalten)

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { path: path || '/', query };
}

let notesFor = null;
let chatsFor = null;

function match(path) {
  for (const [pattern, page] of routes) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:[^/]+/g, (k) => { keys.push(k.slice(1)); return '([^/]+)'; }) + '/?$');
    const m = path.match(re);
    if (m) return { page, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

const PREVIEW_NOTE = `<div class="preview-note" role="note" data-testid="preview-note"><strong>Vorschau</strong> – Diese Seite arbeitet noch mit Beispieldaten. Was Sie hier eintragen, bleibt nur auf diesem Gerät; es wird nichts gespeichert oder verschickt.</div>`;
// Phase 16: Vorschauseiten (nur Beispieldaten im Browser) sind im Betrieb nicht erreichbar und nicht im Menü.
// Umkehrbar: Sobald eine Seite echte Serverfunktionen hat, entfällt ihr „preview“-Kennzeichen und sie erscheint wieder.
const PREVIEW_PATHS = new Set(routes.filter(([, pg]) => pg.preview === true).map(([p]) => p));
function pilotNav(nav) {
  if (meta.devDelivery) return nav;
  return { ...nav, items: nav.items.filter(([, href]) => !PREVIEW_PATHS.has(href.replace(/^#/, '').split('?')[0])) };
}
function unavailablePage(orig) {
  return {
    area: orig.area, title: orig.title,
    render: () => {
      const nav = orig.area === 'team' ? pilotNav(teamNav()) : orig.area === 'provider' ? pilotNav(providerNav()) : null;
      const links = nav ? nav.items.map(([label, href]) => `<li><a href="${href}">${label}</a></li>`).join('') : '';
      return `<div class="page page--narrow section" data-testid="preview-unavailable"><div class="page-head"><h1>${orig.title}</h1></div>
        <div class="card card--pad"><h2 style="font-size:1.25rem">In Vorbereitung</h2>
        <p class="mt-2">Dieser Bereich ist im Pilot noch nicht verfügbar. Er arbeitet bisher nur mit Beispieldaten; echte Angaben werden hier weder angezeigt noch gespeichert.</p>
        ${links ? `<p class="mt-4"><strong>Verfügbar sind:</strong></p><ul class="mt-2">${links}</ul>` : '<p class="mt-4">Bei Fragen hilft das CIRUNO-Team.</p>'}</div></div>`;
    },
  };
}

export function render({ keepScroll = false, focus = true, local = false } = {}) {
  const { path, query } = parseHash();
  const found = match(path) || match('/404');
  let { page, params } = found;
  // Anbieterbereich nur für angemeldete Gruppen; der Server prüft das zusätzlich bei jeder Anfrage.
  if (page.area === 'provider' && !PROVIDER_ID) { page = loginPage; Object.assign(query, { bereich: 'anbieter', ziel: path }); }
  if (page.area === 'team' && store.state.user?.role !== 'team') { page = loginPage; Object.assign(query, { bereich: 'team', ziel: path }); }
  // Chats: beim Wechsel der angemeldeten Person alles vergessen und die Echtzeit-Verbindung neu aufbauen
  const uidNow = store.state.user?.id || null;
  if (uidNow !== chatsFor) { chatsFor = uidNow; resetChats(); if (uidNow) connectLive(uidNow); else disconnectLive(); }
  // local: Neuzeichnen nur wegen einer Änderung im Browser (z. B. Bild im Entwurf) – Seiten laden dann nichts nach
  const ctx = { params, query, path, local, rerender: (o) => render({ keepScroll: true, focus: false, ...o }), go };
  // Phase 15: Seiten, die nur mit Browserdaten arbeiten, sind deutlich als Vorschau gekennzeichnet (keine vorgetäuschten Erfolge)
  // Phase 16: Im Betrieb (kein lokaler Entwicklungsversand) zeigen sie KEINE Beispieldaten, sondern „In Vorbereitung“.
  const isPreview = typeof page.preview === 'function' ? page.preview(query) : !!page.preview;
  if (isPreview && !meta.devDelivery) page = unavailablePage(page);
  const content = (isPreview && meta.devDelivery ? PREVIEW_NOTE : '') + page.render(params, query, ctx);
  const area = page.area || 'person';
  let shell;
  if (area === 'person') shell = personShell(content, path);
  else if (area === 'provider') shell = workspaceShell(content, path, pilotNav(providerNav()));
  else if (area === 'team') shell = workspaceShell(content, path, pilotNav(teamNav()));
  else shell = linkShell(content, area.replace('link-', ''));
  const y = window.scrollY;
  // Beim Neuzeichnen derselben Seite (z. B. nach Nachladen im Hintergrund) Fokus, Eingabe und Cursor erhalten
  const active = keepScroll && document.activeElement?.id && app.contains(document.activeElement) ? document.activeElement : null;
  const keep = active && /^(INPUT|TEXTAREA)$/.test(active.tagName) && !['file', 'checkbox', 'radio'].includes(active.type)
    ? { id: active.id, value: active.value, start: active.selectionStart, end: active.selectionEnd } : active ? { id: active.id } : null;
  // Alle von der Person geänderten Formularfelder sichern, nicht nur das fokussierte (sonst setzt ein Nachladen im
  // Hintergrund z. B. eine gewählte Auswahlliste zurück, während die Person noch tippt)
  const samePage = current && current.path === path && current.page === page && location.hash === lastHash;
  const edited = keepScroll || samePage ? editedFields(app) : [];
  app.innerHTML = shell;
  document.body.classList.toggle('has-tabbar', area === 'person');
  document.body.classList.toggle('has-mobile-cta', !!app.querySelector('.mobile-cta'));
  const title = typeof page.title === 'function' ? page.title(params, query) : page.title;
  document.title = `${title ? title + ' · ' : ''}CIRUNO`;
  current = { page, params, query, path, ctx };
  lastHash = location.hash;
  if (page.mount) page.mount(app, params, query, ctx);
  // Benachrichtigungen (Glocke) einmal pro Anmeldung laden; Abmelden setzt sie zurück
  const uid = store.state.user?.id || null;
  if (uid !== notesFor) { notesFor = uid; resetNotifications(); if (uid && area === 'person') loadNotifications().then(() => { if (current?.path === path) render({ keepScroll: true, focus: false }); }); }
  if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
  restoreFields(app, edited);
  if (keep && !focus) {
    const el = document.getElementById(keep.id);
    if (el) {
      if (keep.value !== undefined && el.value === '' && keep.value !== '') el.value = keep.value;
      el.focus({ preventScroll: true });
      if (keep.start != null) try { el.setSelectionRange(keep.start, keep.end); } catch { /* nicht jedes Feld */ }
    }
  }
  if (focus) {
    const h1 = app.querySelector('main h1');
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
  }
}

const isDirty = (el) => el.type === 'checkbox' || el.type === 'radio' ? el.checked !== el.defaultChecked
  // Auswahlliste: Ausgangswert ist die Option mit selected-Attribut, sonst (einfache Liste) die erste Option
  : el.tagName === 'SELECT' ? (el.multiple ? [...el.options].some((o) => o.selected !== o.defaultSelected)
    : el.value !== ([...el.options].find((o) => o.defaultSelected) || el.options[0])?.value)
  : el.value !== el.defaultValue;
function editedFields(root) {
  return [...root.querySelectorAll('form input[id], form select[id], form textarea[id]')]
    .filter((el) => el.type !== 'file' && el.type !== 'password' && isDirty(el))
    .map((el) => ({ id: el.id, type: el.type, value: el.value, checked: el.checked, multi: el.multiple ? [...el.selectedOptions].map((o) => o.value) : null }));
}
function restoreFields(root, fields) {
  for (const f of fields) {
    const el = root.querySelector(`form [id="${CSS.escape(f.id)}"]`);
    // Nur übernehmen, wenn das neu gezeichnete Feld noch seinen Ausgangswert hat (Serverstand hat Vorrang)
    if (!el || el.type !== f.type || isDirty(el)) continue;
    if (f.type === 'checkbox' || f.type === 'radio') el.checked = f.checked;
    else if (f.multi) for (const o of el.options) o.selected = f.multi.includes(o.value);
    else el.value = f.value;
  }
}

export function go(hash) {
  if (location.hash === hash) render(); else location.hash = hash;
}

window.addEventListener('hashchange', () => render());

// Ungelesene Chats in der Navigation ohne Neuzeichnen der Seite aktualisieren (Eingaben bleiben unberührt)
onLive((ev) => {
  if (ev.type !== 'unread') return;
  const n = live.unread;
  document.querySelectorAll('[data-chat-unread]').forEach((el) => { el.textContent = n > 99 ? '99+' : String(n); el.hidden = !n; });
  document.querySelectorAll('[data-chat-unread-sr]').forEach((el) => { el.textContent = n ? `, ${n} ungelesen` : ''; });
});

// Klicks auf [data-action]
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.closest('dialog') && !el.closest('dialog').contains(el)) return;
  const name = el.dataset.action;
  const ctx = current?.ctx;
  const handler = current?.page.actions?.[name] || globalActions[name];
  if (name === 'demo-reset') {
    e.preventDefault();
    if (!meta.devDelivery) { toast('Zurücksetzen gibt es nur in der lokalen Entwicklungsumgebung.'); return; }
    const ok = await confirmDialog({ title: 'Entwicklungsdaten zurücksetzen?', text: 'Die lokale Entwicklungsdatenbank wird gelöscht und mit den Beispieldaten neu angelegt. Alle Test-Konten und Test-Anmeldungen gehen verloren.', confirm: 'Zurücksetzen', danger: true });
    if (ok) {
      try { await api('/api/dev/reset', { method: 'POST', body: {} }); } catch (err) { toast(err.message); return; }
      store.reset(); await refreshAll().catch(() => {}); location.hash = '#/'; render(); toast('Entwicklungsdaten wurden zurückgesetzt.');
    }
    return;
  }
  if (handler) { e.preventDefault(); await handler(el, e, ctx); }
});

// Formulare mit [data-submit]
document.addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-submit]');
  if (!form) return;
  e.preventDefault();
  const name = form.dataset.submit;
  const handler = current?.page.submit?.[name] || globalActions[`submit:${name}`];
  const data = Object.fromEntries(new FormData(form).entries());
  // Mehrfachauswahl als Liste
  new FormData(form).forEach((v, k) => { const all = new FormData(form).getAll(k); if (all.length > 1) data[k] = all; });
  if (handler) await handler(form, data, current.ctx);
});

// Änderungen an Steuerelementen mit [data-change]
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const handler = current?.page.actions?.[el.dataset.change];
  if (handler) handler(el, e, current.ctx);
});

function bootScreen(error) {
  app.innerHTML = `<main id="main" class="boot ${error ? 'boot--error' : ''}" aria-live="polite">
    <p class="boot__brand">CIRUNO</p>
    ${error ? `<h1 class="boot__title">CIRUNO ist gerade nicht erreichbar</h1>
      <p class="boot__text">${error.message}</p>
      <button class="btn btn--block" id="boot-retry" type="button">Noch einmal versuchen</button>`
    : `<p class="boot__text">Angebote werden geladen …</p>`}
  </main>`;
  document.getElementById('boot-retry')?.addEventListener('click', start);
}

async function start() {
  bootScreen();
  try { await bootstrap(); } catch (err) { bootScreen(err); return; }
  render();
}

start();
