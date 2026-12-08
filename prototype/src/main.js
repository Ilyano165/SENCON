// Einstieg: Hash-Router, Rahmen, Ereignis-Delegation
import { store } from './data/store.js';
import { personShell, workspaceShell, linkShell } from './components/shell.js';
import { toast, confirmDialog } from './components/overlay.js';
import { globalActions } from './components/global-actions.js';
import { routes } from './routes.js';
import { providerNav } from './pages/provider/nav.js';
import { teamNav } from './pages/team/nav.js';

const app = document.getElementById('app');
let current = null; // { page, params, query, path }

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { path: path || '/', query };
}

function match(path) {
  for (const [pattern, page] of routes) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:[^/]+/g, (k) => { keys.push(k.slice(1)); return '([^/]+)'; }) + '/?$');
    const m = path.match(re);
    if (m) return { page, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

export function render({ keepScroll = false, focus = true } = {}) {
  const { path, query } = parseHash();
  const found = match(path) || match('/404');
  const { page, params } = found;
  const ctx = { params, query, path, rerender: (o) => render({ keepScroll: true, focus: false, ...o }), go };
  const content = page.render(params, query, ctx);
  const area = page.area || 'person';
  let shell;
  if (area === 'person') shell = personShell(content, path);
  else if (area === 'provider') shell = workspaceShell(content, path, providerNav());
  else if (area === 'team') shell = workspaceShell(content, path, teamNav());
  else shell = linkShell(content, area.replace('link-', ''));
  const y = window.scrollY;
  app.innerHTML = shell;
  document.body.classList.toggle('has-tabbar', area === 'person');
  document.body.classList.toggle('has-mobile-cta', !!app.querySelector('.mobile-cta'));
  const title = typeof page.title === 'function' ? page.title(params, query) : page.title;
  document.title = `${title ? title + ' · ' : ''}SENCON (Prototyp)`;
  current = { page, params, query, path, ctx };
  if (page.mount) page.mount(app, params, query, ctx);
  if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
  if (focus) {
    const h1 = app.querySelector('main h1');
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
  }
}

export function go(hash) {
  if (location.hash === hash) render(); else location.hash = hash;
}

window.addEventListener('hashchange', () => render());

// Klicks auf [data-action]
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.closest('dialog') && !el.closest('dialog').contains(el)) return;
  const name = el.dataset.action;
  const ctx = current?.ctx;
  const handler = current?.page.actions?.[name] || globalActions[name];
  if (name === 'demo-reset') {
    e.preventDefault();
    const ok = await confirmDialog({ title: 'Prototyp zurücksetzen?', text: 'Alle Anmeldungen, Eingaben und simulierten Nachrichten werden gelöscht. Die Beispieldaten werden neu geladen.', confirm: 'Zurücksetzen', danger: true });
    if (ok) { store.reset(); location.hash = '#/'; render(); toast('Prototyp wurde zurückgesetzt.'); }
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

render();
