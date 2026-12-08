// Seitenrahmen für die drei Rollen
import { icon, logo, esc } from './ui.js';
import { S } from '../data/store.js';
import { TEAM_PHONE, TEAM_PHONE_HOURS } from '../data/seed.js';

function demobar(role) {
  const r = (id, label, href) => `<a href="${href}" ${role === id ? 'aria-current="true"' : ''}>${label}</a>`;
  return `<div class="demobar" role="region" aria-label="Prototyp-Steuerung">
    <span class="demobar__tag">Prototyp<span class="demobar__tag-long"> · simuliert</span></span>
    <nav class="demobar__roles" aria-label="Rolle wechseln">${r('person', 'Person', '#/')}${r('provider', 'Anbieter', '#/anbieter')}${r('team', 'Team', '#/team')}</nav>
    <span class="demobar__spacer"></span>
    <button type="button" data-action="demo-reset" title="Alle Eingaben löschen und neu beginnen">${'↺'} <span class="demobar__reset-label">Zurücksetzen</span></button>
  </div>`;
}

function unread() { return S().messages.filter((m) => !m.read).length; }
function myCount() { return S().regs.filter((r) => r.status === 'active').length; }

export function personShell(content, path) {
  const cur = (p) => (path === p || (p !== '/' && path.startsWith(p)) ? 'aria-current="page"' : '');
  const u = unread(), n = myCount();
  return `${demobar('person')}
  <a class="skip-link" href="#main">Zum Inhalt springen</a>
  <header class="site-header"><div class="page site-header__inner">
    <a class="logo" href="#/" aria-label="SENCON Startseite">${logo()}</a>
    <nav class="main-nav" aria-label="Hauptnavigation">
      <a href="#/entdecken" ${cur('/entdecken')}>${icon('search')}Entdecken</a>
      <a href="#/termine" ${cur('/termine')}>${icon('calendar')}Meine Termine${n ? ` <span class="nav-count">${n}</span>` : ''}</a>
      <a href="#/postfach" ${cur('/postfach')}>${icon('inbox')}Nachrichten${u ? ` <span class="nav-count" aria-label="${u} neu">${u}</span>` : ''}</a>
      <a href="#/konto" ${cur('/konto')}>${icon('user')}${S().user ? esc(S().user.firstName) : 'Anmelden'}</a>
    </nav>
  </div></header>
  <main id="main" tabindex="-1">${content}</main>
  <footer class="site-footer"><div class="page site-footer__grid">
    <div><a class="logo" href="#/">${logo()}</a>
      <p class="muted mt-4">Gruppen in ${'Musterstadt'}, die sich auf Neue freuen. Kostenlos, ohne Werbung.</p>
      <div class="team-phone mt-6">${icon('phone', 'icon--lg')}<div><span class="small muted">Fragen? Unser Team ist für Sie da</span><br><a class="team-phone__num" href="#/hilfe" data-action="call-team">${TEAM_PHONE}</a><br><span class="small muted">${TEAM_PHONE_HOURS}, kostenlos</span></div></div>
    </div>
    <div><h2>SENCON</h2><ul>
      <li><a href="#/so-funktionierts">So funktioniert SENCON</a></li>
      <li><a href="#/entdecken">Aktivitäten entdecken</a></li>
      <li><a href="#/regeln">Gemeinschaftsregeln</a></li>
      <li><a href="#/melden">Problem melden</a></li></ul></div>
    <div><h2>Für Gruppen</h2><ul>
      <li><a href="#/anbieter">Bereich für Vereine und Gruppen</a></li>
      <li><a href="#/datenschutz">Datenschutz (Entwurf)</a></li>
      <li><a href="#/impressum">Impressum (Entwurf)</a></li></ul></div>
  </div></footer>
  <nav class="tabbar" aria-label="Hauptnavigation">
    <a href="#/" ${path === '/' ? 'aria-current="page"' : ''}>${icon('home')}Start</a>
    <a href="#/entdecken" ${cur('/entdecken')}>${icon('search')}Entdecken</a>
    <a href="#/termine" ${cur('/termine')}>${icon('calendar')}Termine${n ? `<span class="nav-count">${n}</span>` : ''}</a>
    <a href="#/postfach" ${cur('/postfach')}>${icon('inbox')}Nachrichten${u ? `<span class="nav-count">${u}</span>` : ''}</a>
  </nav>`;
}

export function workspaceShell(content, path, { area, items, brandSub, org }) {
  const cur = (href) => {
    const p = href.slice(1);
    return path === p || (items[0][1] !== href && path.startsWith(p)) ? 'aria-current="page"' : '';
  };
  return `${demobar(area)}
  <a class="skip-link" href="#main">Zum Inhalt springen</a>
  <div class="workspace ${area === 'team' ? 'is-team' : ''}">
    <nav class="sidenav" aria-label="${area === 'team' ? 'Team-Navigation' : 'Anbieter-Navigation'}">
      <div class="sidenav__brand"><a class="logo" href="${items[0][1]}">${logo()}</a><span class="sidenav__area">${brandSub}</span></div>
      <ul>${items.map(([label, href, ic, count]) => `<li><a href="${href}" ${cur(href)}>${icon(ic)}<span>${label}</span>${count ? `<span class="nav-count">${count}</span>` : ''}</a></li>`).join('')}</ul>
      ${org ? `<div class="sidenav__org">${org}</div>` : ''}
    </nav>
    <main id="main" class="workspace__main" tabindex="-1">${content}</main>
  </div>`;
}

export function linkShell(content, area) {
  return `${demobar(area)}<main id="main" tabindex="-1">${content}</main>`;
}
