import { S } from '../../data/store.js';
import { esc } from '../../components/ui.js';

export const PROVIDER_ID = 'p1';
export const PROVIDER_USER = { name: 'Gerd', fullName: 'Gerd Albers', role: 'Verantwortliche Person' };

export function openTasks() {
  const s = S();
  const mine = s.activities.filter((a) => a.providerId === PROVIDER_ID).map((a) => a.id);
  let n = s.pickups.filter((p) => p.providerId === PROVIDER_ID && !p.confirmedBy).length;
  if (Object.keys(s.attendance['a12_2026-12-06'] || {}).length < 2) n += 1;
  n += s.questions.filter((q) => mine.includes(q.actId) && !q.answer).length;
  n += s.activities.filter((a) => a.providerId === PROVIDER_ID && a.confirmedAt < '2026-10-27').length;
  return n;
}

export function providerNav() {
  const p = S().providers.find((x) => x.id === PROVIDER_ID);
  return {
    area: 'provider',
    brandSub: 'Bereich für Gruppen',
    items: [
      ['Übersicht', '#/anbieter', 'home', openTasks()],
      ['Aktivitäten', '#/anbieter/aktivitaeten', 'list'],
      ['Neue Aktivität', '#/anbieter/neu', 'plus'],
      ['Ansprechpersonen', '#/anbieter/personen', 'users'],
      ['Profil und Prüfung', '#/anbieter/profil', 'shield-check'],
    ],
    org: `<strong>${esc(p.name)}</strong><br>Angemeldet als ${PROVIDER_USER.fullName}<br><span class="small">${PROVIDER_USER.role}</span>`,
  };
}
