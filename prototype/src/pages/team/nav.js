import { S } from '../../data/store.js';

export function teamCounts() {
  const s = S();
  return {
    review: s.providers.filter((p) => !p.verified && !p.rejected).length + s.pending.filter((p) => !p.rejected).length + s.placeChanges.filter((p) => !p.done).length,
    questions: s.questions.filter((q) => (!q.answer && q.escalated) || (q.held && !q.released)).length,
    reports: s.reports.filter((r) => r.status === 'neu').length,
    pickups: s.pickups.filter((p) => !p.confirmedBy && !p.teamCalled).length,
  };
}

export function teamNav() {
  const c = teamCounts();
  const daily = c.reports + c.pickups + S().notPickedUp.filter((n) => n.status !== 'erledigt').length + S().regs.filter((r) => r.callWish?.status === 'offen').length + S().questions.filter((q) => !q.answer && q.escalated).length;
  return {
    area: 'team',
    brandSub: 'Team-Konsole · intern',
    items: [
      ['Tagesliste', '#/team', 'clipboard-check', daily],
      ['Prüfung', '#/team/pruefung', 'shield-check', c.review],
      ['Abholbestätigungen', '#/team/abholung', 'hand-heart', c.pickups],
      ['Fragen', '#/team/fragen', 'message-circle-question', c.questions],
      ['Meldungen', '#/team/meldungen', 'flag', c.reports],
      ['Aktivitäten', '#/team/aktivitaeten', 'list'],
      ['Anmeldungen', '#/team/anmeldungen', 'users'],
      ['Telefonische Anmeldung', '#/team/telefon', 'phone'],
      ['Zeiterfassung', '#/team/zeit', 'timer'],
      ['Kennzahlen', '#/team/kennzahlen', 'bar-chart-3'],
    ],
    org: 'Pilotstadt Musterstadt<br>Angemeldet: Jana (Community-Team)<br><span class="small">Pilotwoche 7</span>',
  };
}
