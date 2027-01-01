import { S } from '../../data/store.js';
import { esc } from '../../components/ui.js';

// Gruppe der angemeldeten Person. Wird nach der Anmeldung aus dem Server-Konto gesetzt (src/data/api.js).
export let PROVIDER_ID = null;
export const PROVIDER_USER = { name: '', fullName: '', role: 'Verantwortliche Person' };
export function setProviderContext(user) {
  PROVIDER_ID = user?.role === 'provider' ? user.providerId : null;
  PROVIDER_USER.name = user?.firstName || '';
  PROVIDER_USER.fullName = user?.firstName || '';
}

export function openTasks() {
  const s = S();
  const mine = s.activities.filter((a) => a.providerId === PROVIDER_ID).map((a) => a.id);
  let n = s.pickups.filter((p) => p.providerId === PROVIDER_ID && !p.confirmedBy).length;
  if (Object.keys(s.attendance['a12_2026-11-15'] || {}).length < 2) n += 1;
  n += s.questions.filter((q) => mine.includes(q.actId) && !q.answer).length;
  n += s.activities.filter((a) => a.providerId === PROVIDER_ID && a.confirmedAt < '2026-10-27').length;
  return n;
}

export function providerNav() {
  const p = S().providers.find((x) => x.id === PROVIDER_ID) || { name: '' };
  return {
    area: 'provider',
    brandSub: 'Bereich für Gruppen',
    items: [
      ['Übersicht', '#/anbieter', 'home', openTasks()],
      ['Aktivitäten', '#/anbieter/aktivitaeten', 'list'],
      ['Neue Aktivität', '#/anbieter/neu', 'plus'],
      ['Ansprechpersonen', '#/anbieter/personen', 'users'],
      ['Profil und Prüfung', '#/anbieter/profil', 'shield-check'],
      ['Gemeinden', '#/anbieter/gemeinden', 'landmark'],
      ['Organisationsprofil', '#/meine-organisationen', 'building-2'],
    ],
    org: PROVIDER_ID ? `<strong>${esc(p.name)}</strong><br>Angemeldet als ${esc(PROVIDER_USER.fullName)}<br><button type="button" class="link-btn small" data-action="provider-logout" style="min-height:0;padding:0">Abmelden</button>` : '<span class="small">Nicht angemeldet</span>',
  };
}
