// Seitenrahmen für die drei Rollen
import { icon, logo, esc } from './ui.js';
import { S } from '../data/store.js';
import { TEAM_PHONE, TEAM_PHONE_HOURS } from '../data/seed.js';
import { meta } from '../data/api.js';
import { notes } from '../data/notifications.js';
import { live } from '../data/live.js';

function demobar(role) {
  const r = (id, label, href) => `<a href="${href}" ${role === id ? 'aria-current="true"' : ''}>${label}</a>`;
  // Phase 17: Im Betrieb nur die Bereiche, die die angemeldete Person wirklich hat – eine Testperson sah sonst
  // „Anbieter“ und „Team“ und landete dort bei „keine Berechtigung“. Ohne weiteren Bereich gibt es keine Umschaltung.
  if (!meta.devDelivery) {
    const urole = S().user?.role;
    const areas = [['person', 'Person', '#/'], ...(urole === 'provider' ? [['provider', 'Anbieter', '#/anbieter']] : []), ...(urole === 'team' ? [['team', 'Team', '#/team']] : [])];
    return `<div class="demobar" role="region" aria-label="Pilotbetrieb">
    <span class="demobar__tag" title="${meta.deployment === 'staging' ? 'Testumgebung (Staging): nur Testdaten, keine echten Personen' : 'Begleiteter Pilot mit eingeladenen Testpersonen'}">${meta.deployment === 'staging' ? 'Staging · Pilot' : 'Pilot'}</span>
    ${areas.length > 1 ? `<nav class="demobar__roles" aria-label="Bereich wechseln">${areas.map(([id, label, href]) => r(id, label, href)).join('')}</nav>` : ''}
    <span class="demobar__spacer"></span>
  </div>`;
  }
  return `<div class="demobar" role="region" aria-label="Entwicklungs-Steuerung">
    <span class="demobar__tag" title="Lokale Testdaten, es wird nichts verschickt">${meta.devDelivery ? '<span class="demobar__tag-short">Test</span><span class="demobar__tag-long">Entwicklungsversion · lokale Testdaten, kein Versand</span>' : 'Testversion'}</span>
    <nav class="demobar__roles" aria-label="Rolle wechseln">${r('person', 'Person', '#/')}${r('provider', 'Anbieter', '#/anbieter')}${r('team', 'Team', '#/team')}</nav>
    <span class="demobar__spacer"></span>
    ${meta.devDelivery ? '' : '<!--'}<button type="button" data-action="demo-reset" title="Entwicklungsdatenbank zurücksetzen">${'↺'} <span class="demobar__reset-label">Zurücksetzen</span></button>${meta.devDelivery ? '' : '-->'}
  </div>`;
}

function unread() { return S().messages.filter((m) => !m.read).length + (notes.unread || 0); }
function myCount() { return S().regs.filter((r) => r.status === 'active').length; }

/** Welcher Hauptbereich ist aktiv? (Navigation oben und unten) */
function sectionOf(path) {
  if (/^\/veranstaltungen\/(neu|verwalten)/.test(path) || path.startsWith('/erstellen') || path === '/communities/neu') return 'create';
  if (path.startsWith('/veranstaltungen/meine') || path.startsWith('/termin') || /^\/tickets(\/|$)/.test(path) || path.startsWith('/einlass')) return 'dates';
  if (path === '/' || /^\/(entdecken|veranstaltung|aktivitaet|anmelden|vor-ort|gemeinde|organisation\/(?!neu))/.test(path)) return 'discover';
  if (/^\/(communit|einladung)/.test(path)) return 'communities';
  if (/^\/chats?(\/|$)/.test(path)) return 'chats';
  if (path.startsWith('/postfach')) return 'inbox';
  if (/^\/(konto|vorlieben|login|meine-gemeinden|meine-organisationen|organisation\/neu)/.test(path)) return 'account';
  return '';
}

export function personShell(content, path) {
  const sec = sectionOf(path);
  const cur = (k) => (sec === k ? 'aria-current="page"' : '');
  const u = unread(), n = myCount();
  const cu = S().user ? live.unread : 0;
  const chatCount = (cls = '') => `<span class="nav-count ${cls}" data-chat-unread ${cu ? '' : 'hidden'} aria-hidden="true">${cu > 99 ? '99+' : cu}</span>`;
  return `${demobar('person')}
  <a class="skip-link" href="#main">Zum Inhalt springen</a>
  <header class="site-header"><div class="page site-header__inner">
    <a class="logo" href="#/" aria-label="CIRUNO Startseite">${logo()}</a>
    <nav class="main-nav" aria-label="Hauptnavigation">
      <a href="#/entdecken" ${cur('discover')}>${icon('search')}Entdecken</a>
      <a href="#/communities" ${cur('communities')}>${icon('users')}Communities</a>
      <a href="#/erstellen" ${cur('create')}>${icon('plus')}Erstellen</a>
      <a href="#/chats" ${cur('chats')} data-chat-link>${icon('message-circle')}Chats ${chatCount()}<span class="sr-only" data-chat-unread-sr>${cu ? `, ${cu} ungelesen` : ''}</span></a>
      <a href="#/termine" ${cur('dates')}>${icon('calendar')}Termine${n ? ` <span class="nav-count">${n}</span>` : ''}</a>
      <a href="#/konto" ${cur('account')}>${icon('user')}${S().user ? esc(S().user.firstName) : 'Anmelden'}</a>
    </nav>
    <a class="header-bell" href="#/postfach" ${cur('inbox')} aria-label="Postfach${u ? `, ${u} neu` : ''}">${icon('bell')}${u ? `<span class="nav-count" aria-hidden="true">${u}</span>` : ''}</a>
  </div></header>
  <main id="main" tabindex="-1">${content}</main>
  <footer class="site-footer"><div class="page site-footer__grid">
    <div><a class="logo" href="#/">${logo()}</a>
      <p class="muted mt-4">Gruppen in ${'Musterstadt'}, die sich auf Neue freuen. Kostenlos, ohne Werbung.</p>
      <div class="team-phone mt-6">${icon('phone', 'icon--lg')}<div><span class="small muted">Fragen? Unser Team ist für Sie da</span><br><a class="team-phone__num" href="#/hilfe" data-action="call-team">${TEAM_PHONE}</a><br><span class="small muted">${TEAM_PHONE_HOURS}</span></div></div>
    </div>
    <div><h2>CIRUNO</h2><ul>
      <li><a href="#/so-funktionierts">So funktioniert CIRUNO</a></li>
      <li><a href="#/entdecken">Aktivitäten entdecken</a></li>
      <li><a href="#/regeln">Gemeinschaftsregeln</a></li>
      <li><a href="#/melden">Problem melden</a></li></ul></div>
    <div><h2>Für Gruppen</h2><ul>
      <li><a href="#/anbieter">Bereich für Vereine und Gruppen</a></li></ul></div>
    <div><h2>Rechtliches</h2><ul>
      <li><a href="#/impressum">Impressum</a></li>
      <li><a href="#/datenschutz">Datenschutz</a></li>
      <li><a href="#/nutzungsbedingungen">Nutzungsbedingungen</a></li>
      <li><a href="#/ticket-hinweise">Hinweise zu Tickets</a></li>
      <li><a href="#/konto-loeschen">Konto löschen</a></li></ul></div>
  </div></footer>
  <nav class="tabbar" aria-label="Hauptnavigation">
    <a href="#/entdecken" ${cur('discover')}>${icon('search')}Entdecken</a>
    <a href="#/communities" ${cur('communities')}>${icon('users')}Communities</a>
    <a href="#/erstellen" ${cur('create')}>${icon('plus')}Erstellen</a>
    <a href="#/chats" ${cur('chats')} data-chat-link>${icon('message-circle')}Chats${chatCount()}<span class="sr-only" data-chat-unread-sr>${cu ? `, ${cu} ungelesen` : ''}</span></a>
    <a href="#/konto" ${cur('account') || cur('dates')}>${icon('user')}${S().user ? 'Profil' : 'Anmelden'}</a>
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
