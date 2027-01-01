// Aktionen, die auf mehreren Seiten vorkommen
import { store, activity } from '../data/store.js';
import { openDialog, toast } from './overlay.js';
import { esc, alertBox } from './ui.js';
import { api, refreshAll, meta } from '../data/api.js';
import { shareDialog, openCalendar, routeDialog } from './share-tools.js';
import { TEAM_PHONE, TEAM_PHONE_HOURS, TEAM_PHONE_SET, TEAM_EMAIL, EMERGENCY_HINT } from '../data/seed.js';

const SUGGESTIONS = {
  default: ['Kann ich erst einmal nur zuschauen?', 'Gibt es eine Toilette?', 'Wie erkenne ich Sie am Treffpunkt?'],
  outdoor: ['Wie schnell wird gegangen?', 'Kann ich zwischendurch Pause machen?', 'Wie erkenne ich Sie am Treffpunkt?'],
};

export function askDialog() {
  // Phase 15: Der frühere Ablauf speicherte die Frage nur im Browser und meldete „gesendet“. Bis es einen Serverweg gibt, ehrlich:
  openDialog({ title: 'Frage an die Gruppe', body: '<p>Fragen nach der Anmeldung können Sie über CIRUNO noch nicht stellen. Ihre Frage aus dem Anmeldeformular hat die Gruppe erhalten.</p><p class="mt-4">Bei Dringendem hilft das CIRUNO-Team.</p>',
    actions: [{ label: 'Schließen', value: 'close', variant: 'secondary' }, { label: 'CIRUNO-Team anrufen', value: 'call' }],
    onAction: (v) => { if (v === 'call') setTimeout(callTeamDialog, 0); } });
}

export function callTeamDialog() {
  // Phase 16: echte Nummer aus der Betriebskonfiguration → echter Anruf-Link; sonst ehrlich: noch keine Nummer
  const telHref = `tel:${TEAM_PHONE.replace(/[^\d+]/g, '')}`;
  openDialog({
    title: 'CIRUNO-Team anrufen',
    body: TEAM_PHONE_SET
      ? `<p class="lead">${esc(TEAM_PHONE)}</p><p class="muted">${esc(TEAM_PHONE_HOURS)}. Außerhalb dieser Zeiten ist das Telefon nicht besetzt.</p>
      <div class="mt-4"><a class="btn btn--primary btn--block" href="${esc(telHref)}" data-testid="team-call-link">Jetzt anrufen</a></div>
      ${TEAM_EMAIL ? `<p class="mt-4">Oder per E-Mail: <a href="mailto:${esc(TEAM_EMAIL)}">${esc(TEAM_EMAIL)}</a></p>` : ''}
      <p class="small muted mt-4">${EMERGENCY_HINT}</p>`
      : `${alertBox('Telefonnummer folgt', 'Die Telefonnummer des CIRUNO-Teams wird vor dem Pilot eingetragen. Bis dahin gibt es hier keinen Anruf.', 'warning')}
      <p class="small muted mt-4">${EMERGENCY_HINT}</p>`,
  });
}

export const globalActions = {
  'provider-logout': async (el, e, ctx) => {
    try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch (err) { toast(err.message, 'circle-alert'); return; }
    await refreshAll().catch(() => {});
    toast('Sie sind abgemeldet.'); ctx.go('#/');
  },
  ask: () => askDialog(),
  'call-team': () => callTeamDialog(),
  // Phase 16: echter Anruf-Link (tel:). Nur in der Entwicklungsumgebung (erfundene Beispielnummern) zusätzlich die Warnung.
  'call-sim': (el) => {
    const number = el.dataset.number || '';
    if (!/\d{5,}/.test(number.replace(/\D/g, '')) || number === TEAM_PHONE && !TEAM_PHONE_SET) return callTeamDialog();
    openDialog({ title: `Anruf: ${esc(el.dataset.name || '')}`, body: `<p class="lead">${esc(number)}</p>
      <div class="mt-4"><a class="btn btn--primary btn--block" href="tel:${esc(number.replace(/[^\d+]/g, ''))}" data-testid="call-link">Jetzt anrufen</a></div>
      ${meta.devDelivery ? `<div class="mt-4">${alertBox('Entwicklungsumgebung', 'Die Nummern der Beispieldaten sind erfunden. Bitte nicht wählen.', 'info')}</div>` : ''}
      <p class="small muted mt-4">${EMERGENCY_HINT}</p>` });
  },
  save: (el, e, ctx) => {
    const id = el.dataset.act;
    let saved;
    store.update((s) => { saved = !s.saved.includes(id); s.saved = saved ? [...s.saved, id] : s.saved.filter((x) => x !== id); });
    toast(saved ? 'Gemerkt. Sie finden die Aktivität unter „Meine Termine“.' : 'Nicht mehr gemerkt.');
    ctx.rerender();
  },
  // Phase 15: echte Funktionen statt Attrappen (siehe components/share-tools.js)
  share: (el) => {
    const act = activity(el.dataset.act);
    shareDialog({ title: act.title, path: `/aktivitaet/${encodeURIComponent(act.id)}` });
  },
  ics: (el) => openCalendar(el.dataset.event
    ? `/api/events/${encodeURIComponent(el.dataset.event)}/calendar.ics`
    : `/api/activities/${encodeURIComponent(el.dataset.act)}/calendar.ics?date=${encodeURIComponent(el.dataset.date || '')}`),
  route: (el) => {
    if (el.dataset.address !== undefined) { routeDialog({ name: el.dataset.name, address: el.dataset.address }); return; }
    const act = activity(el.dataset.act);
    routeDialog({ name: act?.place?.name, address: act?.place?.address });
  },
  print: () => window.print(),
};
