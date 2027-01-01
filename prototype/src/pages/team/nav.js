import { S } from '../../data/store.js';
import { esc } from '../../components/ui.js';
import { openReviewCount } from './review.js';
import { moderationCount } from './moderation.js';

export function teamCounts() {
  const s = S();
  return {
    review: openReviewCount(),
    questions: s.questions.filter((q) => (!q.answer && q.escalated) || (q.held && !q.released)).length,
    moderation: moderationCount(),
    pickups: s.pickups.filter((p) => !p.confirmedBy && !p.teamCalled).length,
  };
}

export function teamNav() {
  const c = teamCounts();
  const daily = c.pickups + S().notPickedUp.filter((n) => n.status !== 'erledigt').length + S().regs.filter((r) => r.callWish?.status === 'offen').length + S().questions.filter((q) => !q.answer && q.escalated).length;
  return {
    area: 'team',
    brandSub: 'Team-Konsole · intern',
    items: [
      ['Tagesliste', '#/team', 'clipboard-check', daily],
      ['Prüfung', '#/team/pruefung', 'shield-check', c.review],
      ['Abholbestätigungen', '#/team/abholung', 'hand-heart', c.pickups],
      ['Fragen', '#/team/fragen', 'message-circle-question', c.questions],
      ['Moderation', '#/team/moderation', 'flag', c.moderation],
      ['Pilot-Zugänge', '#/team/pilot', 'shield-check'],
      ['Gemeinden', '#/team/gemeinden', 'landmark'],
      ['Organisationen', '#/team/organisationen', 'building-2'],
      ['Gebühren', '#/team/gebuehren', 'wallet'],
      ['Aktivitäten', '#/team/aktivitaeten', 'list'],
      ['Anmeldungen', '#/team/anmeldungen', 'users'],
      ['Telefonische Anmeldung', '#/team/telefon', 'phone'],
      ['Zeiterfassung', '#/team/zeit', 'timer'],
      ['Kennzahlen', '#/team/kennzahlen', 'bar-chart-3'],
      ['Betrieb', '#/team/betrieb', 'activity'],
    ],
    org: S().user?.role === 'team' ? `Pilotstadt Musterstadt<br>Angemeldet: ${esc(S().user.firstName)} (Community-Team)<br><button type="button" class="link-btn small" data-action="provider-logout" style="min-height:0;padding:0">Abmelden</button>` : '<span class="small">Nicht angemeldet</span>',
  };
}
