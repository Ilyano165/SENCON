// Statusanzeige für Aktivitäten (Gruppe und Team gleich, damit beide dieselbe Sprache sprechen)
import { badge, esc } from './ui.js';

export const STATUS = {
  draft: ['Entwurf', '', 'pencil'],
  submitted: ['Eingereicht', 'warning', 'hourglass'],
  in_review: ['In Prüfung', 'info', 'search'],
  changes_requested: ['Überarbeitung nötig', 'danger', 'pencil'],
  published: ['Veröffentlicht', 'success', 'check'],
  rejected: ['Abgelehnt', 'danger', 'x'],
  suspended: ['Ausgesetzt', 'danger', 'lock'],
  approved: ['Freigegeben', 'info', 'badge-check'],
  cancelled: ['Abgesagt', 'danger', 'x'],
  completed: ['Abgeschlossen', '', 'check-circle-2'],
};

export function statusBadge(status) {
  const [label, variant, ic] = STATUS[status] || [status, '', 'circle-help'];
  return badge(esc(label), variant, ic);
}

/** Was der Status für die Gruppe bedeutet (einfache Sprache) */
export const STATUS_HELP = {
  draft: 'Nur für Ihre Gruppe sichtbar. Sie können alles ändern und die Aktivität einreichen, wenn sie fertig ist.',
  submitted: 'Das CIRUNO-Team prüft die Aktivität meist innerhalb von 2 Werktagen. Bis dahin ist sie nicht öffentlich.',
  in_review: 'Das CIRUNO-Team prüft die Aktivität gerade. Bis zur Freigabe ist sie nicht öffentlich.',
  changes_requested: 'Das CIRUNO-Team bittet um Änderungen. Bitte überarbeiten Sie die Aktivität und reichen Sie sie erneut ein.',
  published: 'Die Aktivität ist öffentlich und man kann sich anmelden.',
  rejected: 'Die Aktivität kann so nicht auf CIRUNO erscheinen. Bei Fragen erreichen Sie das Team telefonisch.',
  suspended: 'Die Aktivität ist vorübergehend nicht öffentlich, neue Anmeldungen sind nicht möglich. Bestehende Anmeldungen bleiben bestehen.',
};

export const EVENT_LABEL = {
  created: 'Angelegt', submitted: 'Eingereicht', withdrawn: 'Zurückgezogen', review_started: 'Prüfung begonnen',
  changes_requested: 'Zur Überarbeitung zurückgegeben', approved: 'Freigegeben', rejected: 'Abgelehnt', suspended: 'Ausgesetzt', reinstated: 'Wieder freigegeben',
  published: 'Veröffentlicht', updated: 'Geändert', cancelled: 'Abgesagt', completed: 'Abgeschlossen',
  appeal_filed: 'Einspruch eingelegt', appeal_upheld: 'Einspruch stattgegeben', appeal_rejected: 'Einspruch abgelehnt',
};

const ROLE = { provider: 'Gruppe', organizer: 'Veranstalter', team: 'CIRUNO-Team', system: 'System' };

/** Verlauf als Liste. team=true zeigt zusätzlich die interne Benutzer-ID. */
export function historyList(events, { team = false } = {}) {
  if (!events?.length) return '<p class="muted">Noch keine Einträge.</p>';
  const fmt = (iso) => new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return `<ol class="history">${events.map((e) => `<li class="history__item">
    <p class="history__title"><strong>${esc(EVENT_LABEL[e.action] || e.action)}</strong> <span class="muted small">· ${esc(ROLE[e.role] || e.role)}${team ? ` (${esc(e.actor)})` : ''} · ${fmt(e.at)}</span></p>
    ${e.reason ? `<p class="history__reason">„${esc(e.reason)}“</p>` : ''}
    ${e.bookingsAffected ? `<p class="small muted">${e.bookingsAffected} aktive Anmeldung${e.bookingsAffected === 1 ? '' : 'en'} zu diesem Zeitpunkt</p>` : ''}</li>`).join('')}</ol>`;
}
