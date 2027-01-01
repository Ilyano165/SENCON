// Alle Routen: [Muster, Seite]. Reihenfolge = Priorität.
import login from './pages/auth/login.js';
import home from './pages/person/home.js';
import discover from './pages/person/discover.js';
import detail from './pages/person/detail.js';
import signup from './pages/person/signup.js';
import booking from './pages/person/booking.js';
import nobody from './pages/person/nobody.js';
import { followup, day21 } from './pages/person/followup.js';
import { myBookings, inbox, prefs, account } from './pages/person/account.js';
import { how, rules, report, legal, notFound, components } from './pages/person/info.js';

import providerHome from './pages/provider/overview.js';
import { list as providerList, detail as providerDetail } from './pages/provider/activities.js';
import wizard from './pages/provider/wizard.js';
import { profile, people, linkPickup, linkAttendance, linkFresh, linkQuestion } from './pages/provider/profile.js';

import * as communities from './pages/communities/communities.js';
import * as events from './pages/events/events.js';
import * as tickets from './pages/events/tickets.js';
import * as chat from './pages/chat/chat.js';
import * as moderation from './pages/team/moderation.js';
import { fees as teamFees } from './pages/team/fees.js';
import { teamOps } from './pages/team/ops.js';
import { teamPilot } from './pages/team/pilot.js';
import { LEGAL_ROUTES } from './data/legal.js';
import * as team from './pages/team/team.js';
import * as muni from './pages/municipalities/municipalities.js';
import * as orgs from './pages/organizations/organizations.js';
import { queue as teamQueue, detail as teamActivity } from './pages/team/review.js';

export const routes = [
  ['/', home],
  ['/entdecken', discover],
  ['/aktivitaet/:id', detail],
  ['/anmelden/:id/:date', signup],
  ['/termine', myBookings],
  ['/termin/:id', booking],
  ['/niemand-da/:id', nobody],
  ['/nachbereitung/:id', followup],
  ['/rueckfrage/:id', day21],
  ['/postfach', inbox],
  ['/vorlieben', prefs],
  ['/konto', account],
  ['/so-funktionierts', how],
  ['/hilfe', how],
  ['/regeln', rules],
  ['/melden', report],
  ...LEGAL_ROUTES.map(([path, key]) => [path, legal(key)]),
  ['/komponenten', components],

  ['/chats', chat.overview],
  ['/chat/:id', chat.conversation],

  ['/communities', communities.list],
  ['/communities/neu', communities.create],
  ['/community/:slug', communities.detail],
  ['/einladung/:token', communities.invite],

  ['/gemeinden', muni.list],
  ['/gemeinde/:slug', muni.page],
  ['/gemeinde/:slug/mitteilung/:pid', muni.post],
  ['/gemeinde/:slug/verwaltung', muni.admin],
  ['/gemeinde-einladung/:token', muni.staffInvite],
  ['/meine-gemeinden', muni.mine],
  ['/vor-ort', muni.discoverLocal],

  ['/organisation/neu', orgs.apply],
  ['/organisation/:slug', orgs.profile],
  ['/organisation/:slug/verwaltung', orgs.admin],
  ['/organisation-einladung/:token', orgs.invite],
  ['/meine-organisationen', orgs.mine],

  ['/veranstaltungen', events.list],
  ['/veranstaltungen/neu', events.wizard],
  ['/veranstaltungen/meine', events.mine],
  ['/veranstaltungen/verwalten/:id', events.manage],
  ['/veranstaltung/:id', events.detail],
  ['/veranstaltung-einladung/:token', events.inviteAccept],
  ['/erstellen', events.create],
  ['/tickets', tickets.mine],
  ['/tickets/:id', tickets.ticket],
  ['/einlass/:id', tickets.checkin],
  ['/einlass-einladung/:token', tickets.staffInvite],
  ['/ticket-uebernehmen/:token', tickets.transferAccept],

  ['/login', login],
  ['/anbieter', providerHome],
  ['/anbieter/aktivitaeten', providerList],
  ['/anbieter/aktivitaet/:id', providerDetail],
  ['/anbieter/neu', wizard],
  ['/anbieter/personen', people],
  ['/anbieter/profil', profile],
  ['/anbieter/gemeinden', muni.orgArea],
  ['/anbieter/link/abholung/:occ', linkPickup],
  ['/anbieter/link/erschienen/:occ', linkAttendance],
  ['/anbieter/link/aktuell/:id', linkFresh],
  ['/anbieter/link/frage/:id', linkQuestion],

  ['/team', team.daily],
  // Phase 16: Reiter „Anbieter“ und „Ortsänderungen“ zeigen die alte Vorschau (nur Browserdaten) – entsprechend gekennzeichnet
  ['/team/pruefung', { ...teamQueue, preview: (q) => q.tab === 'anbieter' || q.tab === 'orte', render: (p, q, c) => (q.tab === 'anbieter' || q.tab === 'orte' ? team.review.render(p, q, c) : teamQueue.render(p, q, c)), mount: (r, p, q, c) => (q.tab === 'anbieter' || q.tab === 'orte' ? null : teamQueue.mount(r, p, q, c)), actions: { ...team.review.actions, ...teamQueue.actions } }],
  ['/team/aktivitaet/:id', teamActivity],
  ['/team/abholung', team.pickups],
  ['/team/fragen', team.questions],
  ['/team/gemeinden', muni.teamMunicipalities],
  ['/team/organisationen', orgs.team],
  ['/team/gebuehren', teamFees],
  ['/team/betrieb', teamOps],
  ['/team/pilot', teamPilot],
  ['/team/moderation', moderation.dashboard],
  ['/team/meldungen', moderation.dashboard],
  ['/team/meldung/:id', moderation.reportDetail],
  ['/team/veranstaltung/:id', moderation.eventReview],
  ['/team/aktivitaeten', { ...teamQueue, render: (p, q, c) => teamQueue.render(p, { status: 'published', ...q }, c), mount: (r, p, q, c) => teamQueue.mount(r, p, { status: 'published', ...q }, c) }],
  ['/team/anmeldungen', team.registrations],
  ['/team/telefon', team.phone],
  ['/team/zeit', team.time],
  ['/team/kennzahlen', team.kpis],

  ['/404', notFound],
];
