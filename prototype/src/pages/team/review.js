// Team: Prüfung und Freigabe von Aktivitäten (OPS-02). Alle Daten und Entscheidungen laufen über den Server.
import { icon, btn, esc, badge, alertBox, empty } from '../../components/ui.js';
import { toast, openDialog, confirmDialog } from '../../components/overlay.js';
import { expectationCard } from '../../components/activity.js';
import { statusBadge, historyList } from '../../components/status.js';
import { api, meta } from '../../data/api.js';
import { CATEGORIES } from '../../data/seed.js';
import { numDate, longDate } from '../../data/dates.js';

// Zwischenspeicher nur im Speicher (keine Team-Daten im localStorage)
export const teamData = { list: {}, detail: {}, counts: null };

const TABS = [
  ['submitted', 'Eingereicht'], ['in_review', 'In Prüfung'], ['changes_requested', 'Überarbeitung'],
  ['published', 'Veröffentlicht'], ['suspended', 'Ausgesetzt'], ['rejected', 'Abgelehnt'],
];
const fmt = (iso) => (iso ? numDate(iso.slice(0, 10)) : '–');
const loading = (text) => `<p class="muted mt-4" role="status" data-loading>${text}</p>`;
const errorBox = (msg) => `<div class="mt-4">${alertBox('Konnte nicht geladen werden', esc(msg), 'danger')}<div class="mt-4">${btn('Noch einmal versuchen', { action: 'team-reload', variant: 'secondary' })}</div></div>`;

/** Wird vom Team-Menü für die Zahl am Menüpunkt „Prüfung“ benutzt */
export const openReviewCount = () => (teamData.counts ? (teamData.counts.submitted || 0) + (teamData.counts.in_review || 0) : 0);

export const queue = {
  area: 'team',
  title: 'Prüfung: Aktivitäten',
  render(params, query) {
    const tab = TABS.some(([k]) => k === query.status) ? query.status : 'submitted';
    const data = teamData.list[tab];
    const c = teamData.counts || {};
    const head = `<div class="workspace__head"><div><h1>Prüfung: Aktivitäten</h1><p class="muted mt-2">In den ersten 8 Wochen prüft das Team jede neue Aktivität vor der Veröffentlichung (Frist 2 Werktage).${meta.devDelivery ? ' Gruppen und Ortsänderungen: <a href="#/team/pruefung?tab=anbieter">Anbieter</a> · <a href="#/team/pruefung?tab=orte">Ortsänderungen</a> (Vorschau, nur Beispieldaten).' : ''}</p></div></div>
      <nav class="tabs" aria-label="Status">${TABS.map(([k, l]) => `<a class="tab ${tab === k ? 'is-active' : ''}" href="#/team/pruefung?status=${k}" ${tab === k ? 'aria-current="page"' : ''}>${l}${c[k] ? ` (${c[k]})` : ''}</a>`).join('')}</nav>`;
    if (!data) return head + loading('Aktivitäten werden geladen …');
    if (data.error) return head + errorBox(data.error);
    if (!data.length) return `${head}<div class="mt-4">${empty({ ic: 'check-circle-2', title: tab === 'submitted' ? 'Nichts zu prüfen' : 'Keine Aktivitäten in diesem Status', text: tab === 'submitted' ? 'Alle eingereichten Aktivitäten sind bearbeitet.' : '' })}</div>`;
    return `${head}<div class="card mt-4">${data.map((a) => `<div class="queue-item">
        <div><p class="queue-item__title">${esc(a.title)} ${statusBadge(a.status)}</p>
          <p class="queue-item__sub">${esc(a.provider?.name || '')} ${a.provider && !a.provider.verified ? badge('Gruppe nicht verifiziert', 'warning', 'triangle-alert') : ''}</p>
          <p class="queue-item__sub">${[a.district, a.recurringLabel, a.submittedAt ? `eingereicht ${fmt(a.submittedAt)}` : '', a.futureBookings ? `${a.futureBookings} kommende Anmeldungen` : ''].filter(Boolean).map(esc).join(' · ')}</p>
          ${a.statusReason && ['changes_requested', 'rejected', 'suspended'].includes(a.status) ? `<p class="small mt-2">Begründung: „${esc(a.statusReason)}“</p>` : ''}</div>
        <div class="btn-row">${btn('Öffnen', { href: `#/team/aktivitaet/${encodeURIComponent(a.id)}`, size: 'sm', variant: a.status === 'submitted' ? '' : 'secondary' })}</div></div>`).join('')}</div>`;
  },
  mount(root, params, query, ctx) {
    // Nach dem Laden einmal zeichnen; bei jedem neuen Aufruf frisch vom Server holen (Entscheidungen anderer)
    if (queue.justLoaded) { queue.justLoaded = false; return; }
    const tab = TABS.some(([k]) => k === query.status) ? query.status : 'submitted';
    api(`/api/team/activities?status=${tab}`)
      .then((r) => { teamData.list[tab] = r.activities; teamData.counts = r.counts; })
      .catch((e) => { teamData.list[tab] = { error: e.message }; })
      .then(() => { queue.justLoaded = true; ctx.rerender({ focus: false }); });
  },
  actions: { 'team-reload': (el, e, ctx) => { teamData.list = {}; ctx.rerender({ focus: false }); } },
};

const ACTIONS = {
  start_review: { label: 'Prüfung übernehmen', icon: 'search', variant: 'secondary' },
  approve: { label: 'Freigeben', icon: 'check' },
  request_changes: { label: 'Zur Überarbeitung zurückgeben', icon: 'pencil', variant: 'secondary', reason: 'Was soll die Gruppe ändern?' },
  reject: { label: 'Ablehnen', icon: 'x', variant: 'danger', reason: 'Warum kann die Aktivität nicht erscheinen?' },
  suspend: { label: 'Aussetzen', icon: 'lock', variant: 'danger', reason: 'Warum wird die Aktivität ausgesetzt?' },
  reinstate: { label: 'Wieder freigeben', icon: 'refresh-cw' },
};

function facts(a, d, data) {
  const person = (p, label) => (p ? `${esc(p.fullName)} <span class="muted">(${esc(p.role)})</span>
      ${p.confirmed ? badge('bestätigt', 'success', 'check') : badge('nicht bestätigt', 'danger', 'triangle-alert')}
      ${p.ownGroup ? '' : badge('gehört nicht zur Gruppe', 'danger', 'triangle-alert')}
      <br><span class="small muted">Telefon: ${p.phoneKind ? esc(p.phoneKind) : 'keins hinterlegt'}${p.phoneReleased ? ', als Treffpunkt-Telefon freigegeben' : ', nicht freigegeben'}</span>` : `<span class="muted">${label} fehlt</span>`);
  const rows = [
    ['Gruppe', `${esc(data.provider?.name || '')} · ${esc(data.provider?.type || '')} ${data.provider?.verified ? badge(`verifiziert ${fmt(data.provider.verifiedAt)}`, 'verified', 'badge-check') : badge('nicht verifiziert', 'warning', 'triangle-alert')}${data.provider?.reference ? `<br><span class="small muted">Referenzpartner: ${esc(data.provider.reference)}</span>` : ''}`],
    ['Kategorie', (d.categories || []).map((id) => esc(CATEGORIES.find((c) => c.id === id)?.label || id)).join(', ') || '–'],
    ['Ort', `${esc(d.place?.name || d.placeName || '–')}<br><span class="muted">${esc(d.place?.address || '')}${d.district ? ` · ${esc(d.district)}` : ''}</span>`],
    ['Termine', a.rule ? `${esc(d.recurringLabel || a.rule.freq)}, ${esc(a.rule.time || '–')} Uhr<br><span class="muted">Erster Termin: ${a.rule.first ? longDate(a.rule.first) : '–'}${d.cancelledDates?.length ? ` · fällt aus: ${d.cancelledDates.map((x) => numDate(x)).join(', ')}` : ''}</span>` : '–'],
    ['Plätze', a.signup?.limited ? `${a.signup.seats}` : 'ohne Begrenzung'],
    ['Ansprechperson', person(data.contact, 'Ansprechperson')],
    ['Vertretung', person(data.deputy, 'Vertretung')],
    ['Treffpunkt für Neue', d.meeting?.label ? `<strong>${esc(d.meeting.label)}</strong><br>${esc(d.meeting.text || '')}` : '<span class="muted">fehlt</span>'],
    ['Zusage „Neue willkommen“', a.welcomePromise ? badge('zugesagt', 'welcome', 'hand-heart') : badge('fehlt', 'danger', 'triangle-alert')],
    ['Vorab-Anrufe', d.calls === 'self' ? 'übernimmt die Gruppe' : 'übernimmt das CIRUNO-Team'],
  ];
  return `<dl class="facts">${rows.map(([l, v]) => `<div><dt class="fact__label">${l}</dt><dd class="fact__value" style="margin:0">${v}</dd></div>`).join('')}</dl>`;
}

export const detail = {
  area: 'team',
  title: 'Aktivität prüfen',
  render(params) {
    const data = teamData.detail[params.id];
    const back = `<a class="backlink" href="#/team/pruefung">${icon('chevron-left')}Zur Prüfliste</a>`;
    if (!data) return `${back}<h1>Aktivität prüfen</h1>${loading('Angaben werden geladen …')}`;
    if (data.error) return `${back}<h1>Aktivität prüfen</h1>${errorBox(data.error)}`;
    const a = data.activity; const d = a.details || {};
    const errors = data.checks.filter((c) => c.level === 'error');
    const icons = { error: 'circle-alert', warning: 'triangle-alert', ok: 'check-circle-2' };
    const preview = { ...d, id: a.id, signup: a.signup, place: d.place || { name: d.placeName || '' } };
    return `${back}
      <div class="workspace__head"><div><h1>${esc(a.title)}</h1><p class="muted mt-2">${esc(data.provider?.name || '')}${a.submittedAt ? ` · eingereicht ${fmt(a.submittedAt)}` : ''}</p></div><div class="row">${statusBadge(a.status)}</div></div>
      ${a.statusReason && ['changes_requested', 'rejected', 'suspended'].includes(a.status) ? alertBox('Letzte Begründung', esc(a.statusReason), a.status === 'changes_requested' ? 'warning' : 'danger') : ''}
      ${a.futureBookings && a.status !== 'published' ? alertBox(`${a.futureBookings} kommende Anmeldungen`, 'Diese Anmeldungen bleiben bestehen. Die Personen sehen in „Meine Termine“ einen Hinweis. Eine automatische Benachrichtigung gibt es noch nicht: bitte telefonisch informieren.', 'warning') : ''}
      <div class="grid-2 mt-6" style="align-items:start">
        <div class="stack">
          <section class="card card--pad"><h2 style="font-size:1.25rem">Prüfliste</h2>
            <ul class="checklist mt-4">${data.checks.map((c) => `<li class="is-${c.level}">${icon(icons[c.level])}<span>${esc(c.text)}</span></li>`).join('')}</ul>
            ${errors.length && data.actions.includes('approve') ? `<p class="small muted mt-4">Freigeben ist erst möglich, wenn keine roten Punkte mehr offen sind. Geben Sie die Aktivität dafür zur Überarbeitung zurück.</p>` : ''}</section>
          <section class="card card--pad"><h2 style="font-size:1.25rem">Entscheidung</h2>
            ${data.actions.length ? `<div class="btn-row mt-4">${data.actions.map((k) => btn(ACTIONS[k].label, { action: 'decide', variant: ACTIONS[k].variant || '', icon: ACTIONS[k].icon, attrs: `data-decision="${k}"`, disabled: (k === 'approve' || k === 'reinstate') && errors.length > 0 })).join('')}</div>`
              : `<p class="muted mt-2">In diesem Status gibt es keine Entscheidung zu treffen.</p>`}
            <p class="small muted mt-4">Jede Entscheidung wird mit Zeitpunkt, Ihrer Benutzer-ID und Begründung dauerhaft gespeichert. Die Gruppe sieht die Begründung. E-Mails werden in dieser Version nicht verschickt.</p></section>
          <section class="card card--pad"><h2 style="font-size:1.25rem">Angaben</h2>${facts(a, d, data)}</section>
          <section class="card card--pad"><h2 style="font-size:1.25rem">Verlauf</h2><div class="mt-4">${historyList(data.history, { team: true })}</div></section>
        </div>
        <div>${expectationCard(preview, { compact: true })}</div>
      </div>`;
  },
  mount(root, params, query, ctx) {
    if (root.querySelector('[data-loading]')) { loadDetail(params.id).then(() => { detail.justLoaded = true; ctx.rerender({ focus: false }); }); return; }
    // Zwischengespeicherte Ansicht sofort zeigen, aber immer den aktuellen Stand vom Server holen (andere Teammitglieder, Gruppe)
    if (detail.justLoaded) { detail.justLoaded = false; return; }
    const before = JSON.stringify(teamData.detail[params.id]);
    loadDetail(params.id).then(() => { if (JSON.stringify(teamData.detail[params.id]) !== before) { detail.justLoaded = true; ctx.rerender({ focus: false }); } });
  },
  actions: {
    'team-reload': (el, e, ctx) => { delete teamData.detail[ctx.params.id]; ctx.rerender({ focus: false }); },
    decide: async (el, e, ctx) => {
      const action = el.dataset.decision; const cfg = ACTIONS[action];
      const data = teamData.detail[ctx.params.id]; const a = data.activity;
      const run = async (reason) => {
        try {
          const r = await api(`/api/team/activities/${encodeURIComponent(a.id)}/${action}`, { method: 'POST', body: reason ? { reason } : {} });
          toast(`${r.statusLabel}: ${a.title}`);
          teamData.list = {};
          await loadDetail(a.id);
          ctx.rerender({ focus: false });
          return true;
        } catch (err) {
          const extra = err.fields?.checks ? ` ${err.fields.checks.join(' ')}` : '';
          toast(err.message + extra, 'circle-alert');
          await loadDetail(a.id); ctx.rerender({ focus: false });
          return false;
        }
      };
      if (!cfg.reason) {
        const text = action === 'approve' ? `„${a.title}“ wird sofort öffentlich und man kann sich anmelden.`
          : action === 'reinstate' ? `„${a.title}“ wird wieder öffentlich. Neue Anmeldungen sind wieder möglich.`
          : 'Die Gruppe sieht, dass die Prüfung läuft.';
        if (await confirmDialog({ title: `${cfg.label}?`, text, confirm: cfg.label })) await run();
        return;
      }
      const affected = action === 'suspend' && a.futureBookings
        ? alertBox(`${a.futureBookings} kommende Anmeldungen`, 'Sie bleiben bestehen, neue Anmeldungen sind nicht mehr möglich. Die Personen werden nicht automatisch benachrichtigt (Versand noch nicht angebunden): bitte telefonisch informieren.', 'warning') : '';
      openDialog({
        title: cfg.label, sheet: false,
        body: `${affected}<div class="field mt-4" data-field="reason"><label class="field__label" for="reason">${cfg.reason}</label>
          <p class="field__hint">Die Gruppe sieht diese Begründung. Bitte konkret und freundlich, mindestens ein Satz.</p>
          <textarea class="input textarea" id="reason" rows="4" maxlength="1000"></textarea></div>`,
        actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: cfg.label, value: 'ok', variant: cfg.variant === 'danger' ? 'danger' : '' }],
        onAction: (v, dlg) => {
          if (v !== 'ok') return;
          const reason = dlg.querySelector('#reason').value.trim();
          dlg.querySelectorAll('.field__error').forEach((x) => x.remove());
          if (reason.length < 10) {
            dlg.querySelector('[data-field="reason"]').insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>Bitte geben Sie eine konkrete Begründung an (mindestens 10 Zeichen).</span></p>`);
            dlg.querySelector('#reason').setAttribute('aria-invalid', 'true'); dlg.querySelector('#reason').focus();
            return false;
          }
          run(reason);
        },
      });
    },
  },
};

async function loadDetail(id) {
  try { teamData.detail[id] = await api(`/api/team/activities/${encodeURIComponent(id)}`); }
  catch (e) { teamData.detail[id] = { error: e.message }; }
}
