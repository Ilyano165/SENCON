// Alle Routen: [Muster, Seite]. Reihenfolge = Priorität.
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

import * as team from './pages/team/team.js';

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
  ['/datenschutz', legal('Datenschutz')],
  ['/impressum', legal('Impressum')],
  ['/komponenten', components],

  ['/anbieter', providerHome],
  ['/anbieter/aktivitaeten', providerList],
  ['/anbieter/aktivitaet/:id', providerDetail],
  ['/anbieter/neu', wizard],
  ['/anbieter/personen', people],
  ['/anbieter/profil', profile],
  ['/anbieter/link/abholung/:occ', linkPickup],
  ['/anbieter/link/erschienen/:occ', linkAttendance],
  ['/anbieter/link/aktuell/:id', linkFresh],
  ['/anbieter/link/frage/:id', linkQuestion],

  ['/team', team.daily],
  ['/team/pruefung', team.review],
  ['/team/abholung', team.pickups],
  ['/team/fragen', team.questions],
  ['/team/meldungen', team.reports],
  ['/team/aktivitaeten', team.activities],
  ['/team/anmeldungen', team.registrations],
  ['/team/telefon', team.phone],
  ['/team/zeit', team.time],
  ['/team/kennzahlen', team.kpis],

  ['/404', notFound],
];
