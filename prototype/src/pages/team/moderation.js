// Team: Moderation. Meldungen (Filter, Detail, Übernehmen, Notiz, Maßnahme, Abschließen, Wiedereröffnen),
// Communities (prüfen, aussetzen, wieder freigeben), Veranstaltungen (Prüfung, Aussetzen) und Einsprüche (Vier-Augen-Prinzip).
// Alles kommt vom Server (server/modules/moderation.js, events.js); keine Beispieldaten.
import { icon, btn, esc, badge, alertBox, empty, field, choice } from '../../components/ui.js';
import { toast, openDialog } from '../../components/overlay.js';
import { statusBadge } from '../../components/status.js';
import { api } from '../../data/api.js';
import { numDate, longDate } from '../../data/dates.js';
import { CATEGORY } from '../communities/communities.js';
import { KIND_INFO } from '../events/events.js';

export const mod = { summary: null, lists: {}, report: {}, event: {} };
const enc = encodeURIComponent;
const fmtTs = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–');
const loadingBox = (t) => `<p class="muted mt-4" role="status" data-loading>${t}</p>`;
const errorBox = (msg) => `<div class="mt-4">${alertBox('Konnte nicht geladen werden', esc(msg), 'danger')}<div class="mt-4">${btn('Noch einmal versuchen', { action: 'mod-reload', variant: 'secondary' })}</div></div>`;
const head = (title, sub, right = '') => `<div class="workspace__head"><div><h1>${title}</h1>${sub ? `<p class="muted mt-2">${sub}</p>` : ''}</div>${right}</div>`;

/** Für das Team-Menü */
export const moderationCount = () => (mod.summary ? mod.summary.reportsOpen + mod.summary.reportsInReview + mod.summary.eventsToReview + mod.summary.appealsOpen : 0);
export function loadSummary() { return api('/api/team/moderation/summary').then((r) => { mod.summary = r; }).catch(() => {}); }

const REPORT_STATUS = [['active', 'Offen und in Bearbeitung'], ['open', 'Offen'], ['in_review', 'In Bearbeitung'], ['resolved', 'Erledigt'], ['dismissed', 'Verworfen']];
const TYPES = [['', 'Alle Arten'], ['activity', 'Veranstaltungen und Aktivitäten'], ['community', 'Communities'], ['announcement', 'Ankündigungen'], ['post', 'Beiträge'], ['comment', 'Kommentare'], ['image', 'Bilder'], ['user', 'Personen in Communities'], ['offer', 'Angebote']];
const REASONS = [['', 'Alle Gründe'], ['safety', 'Gefahr für Personen'], ['harassment', 'Belästigung oder Beleidigung'], ['fraud', 'Betrug oder Geldforderung'], ['spam', 'Werbung oder Spam'], ['inappropriate', 'Unangemessene Inhalte'], ['other', 'Etwas anderes']];
const REPORT_BADGE = { open: ['Offen', 'warning'], in_review: ['In Bearbeitung', 'info'], resolved: ['Erledigt', 'success'], dismissed: ['Verworfen', ''] };
const TABS = [['meldungen', 'Meldungen', 'flag'], ['veranstaltungen', 'Veranstaltungen', 'calendar'], ['communities', 'Communities', 'users'], ['einsprueche', 'Einsprüche', 'shield-check']];
const EV_TABS = [['submitted', 'Eingereicht'], ['in_review', 'In Prüfung'], ['approved', 'Freigegeben'], ['published', 'Veröffentlicht'], ['suspended', 'Ausgesetzt'], ['changes_requested', 'Überarbeitung'], ['rejected', 'Abgelehnt']];

function load(key, path, ctx, pick) {
  if (mod.lists[key] && !mod.lists[key].stale) return;
  if (mod.lists[key]?.loading) return;
  mod.lists[key] = { ...(mod.lists[key] || {}), loading: true };
  Promise.all([api(path), loadSummary()]).then(([r]) => { mod.lists[key] = { data: pick(r), raw: r }; })
    .catch((e) => { mod.lists[key] = { error: e.message }; }).then(() => ctx.rerender({ focus: false }));
}
const invalidate = () => { Object.values(mod.lists).forEach((l) => { l.stale = true; }); };

function summaryStrip() {
  const s = mod.summary;
  if (!s) return '';
  const k = (label, v, href, warn) => `<a class="card kpi mod-kpi" href="${href}"><span class="kpi__label">${label}</span><span class="kpi__value ${warn && v ? 'is-warn' : ''}">${v}</span></a>`;
  return `<div class="kpi-grid mt-4">
    ${k('Meldungen offen', s.reportsOpen, '#/team/moderation?status=open', true)}
    ${k('davon dringend', s.reportsHigh, '#/team/moderation', true)}
    ${k('Veranstaltungen zu prüfen', s.eventsToReview, '#/team/moderation?tab=veranstaltungen', true)}
    ${k('Einsprüche offen', s.appealsOpen, '#/team/moderation?tab=einsprueche', true)}
    ${k('Communities ausgesetzt', s.communitiesSuspended, '#/team/moderation?tab=communities&status=suspended', false)}</div>`;
}

// ---------------------------------------------------------------- Meldungen
function reportsTab(query) {
  const st = REPORT_STATUS.some(([k]) => k === query.status) ? query.status : 'active';
  const key = `r:${st}:${query.type || ''}:${query.reason || ''}`;
  const l = mod.lists[key];
  const filters = `<form class="mod-filters mt-6" data-submit="mod-filter" aria-label="Meldungen filtern">
    <input type="hidden" name="tab" value="meldungen">
    <div class="field"><label class="field__label" for="f-status">Status</label><select class="select" id="f-status" name="status">${REPORT_STATUS.map(([k, l2]) => `<option value="${k}" ${st === k ? 'selected' : ''}>${l2}</option>`).join('')}</select></div>
    <div class="field"><label class="field__label" for="f-type">Art</label><select class="select" id="f-type" name="type">${TYPES.map(([k, l2]) => `<option value="${k}" ${(query.type || '') === k ? 'selected' : ''}>${l2}</option>`).join('')}</select></div>
    <div class="field"><label class="field__label" for="f-reason">Grund</label><select class="select" id="f-reason" name="reason">${REASONS.map(([k, l2]) => `<option value="${k}" ${(query.reason || '') === k ? 'selected' : ''}>${l2}</option>`).join('')}</select></div>
    ${btn('Filtern', { type: 'submit', variant: 'secondary', icon: 'search' })}</form>`;
  if (!l || l.loading && !l.data) return { key, html: filters + loadingBox('Meldungen werden geladen …') };
  if (l.error) return { key, html: filters + errorBox(l.error) };
  const rows = l.data;
  if (!rows.length) return { key, html: filters + `<div class="mt-4">${empty({ ic: 'check-circle-2', title: st === 'active' ? 'Keine offenen Meldungen' : 'Keine Meldungen mit diesen Filtern', text: st === 'active' ? 'Neue Meldungen von Personen erscheinen hier, dringende zuerst.' : 'Ändern Sie die Filter.' })}</div>` };
  return { key, html: `${filters}<p class="small muted mt-4" role="status">${rows.length} ${rows.length === 1 ? 'Meldung' : 'Meldungen'} · dringende zuerst, dann älteste zuerst</p>
    <div class="card mt-2">${rows.map((r) => `<a class="queue-item mod-row" href="#/team/meldung/${enc(r.id)}">
      <div><p class="queue-item__title">${r.high ? badge('dringend', 'danger', 'triangle-alert') : ''} ${esc(r.reasonLabel)} · ${esc(r.target.label)}</p>
        <p class="queue-item__sub">${r.escalated ? `${badge('von der Community übergeben', 'warning')} ` : ''}${esc(r.targetTypeLabel)}${r.target?.community ? ` in ${esc(r.target.community.name)}` : ''} · gemeldet ${fmtTs(r.createdAt)}${r.assignee ? ` · bei ${esc(r.assignee)}` : ''}${r.sameTarget ? ` · ${r.sameTarget} weitere Meldung${r.sameTarget === 1 ? '' : 'en'} dazu` : ''}</p></div>
      <div class="row" style="gap:8px">${badge(REPORT_BADGE[r.status][0], REPORT_BADGE[r.status][1])}${icon('chevron-right')}</div></a>`).join('')}</div>` };
}

// ---------------------------------------------------------------- Veranstaltungen
function eventsTab(query) {
  const st = EV_TABS.some(([k]) => k === query.status) ? query.status : 'submitted';
  const key = `e:${st}`;
  const l = mod.lists[key];
  const counts = l?.raw?.counts || mod.lists['e:counts'] || {};
  const tabs = `<nav class="tabs mt-6" aria-label="Status">${EV_TABS.map(([k, lab]) => `<a class="tab ${st === k ? 'is-active' : ''}" href="#/team/moderation?tab=veranstaltungen&status=${k}" ${st === k ? 'aria-current="page"' : ''}>${lab}${counts[k] ? ` (${counts[k]})` : ''}</a>`).join('')}</nav>`;
  const note = `<p class="small muted mt-4">Hier stehen nur Veranstaltungen, die öffentlich erscheinen sollen oder gemeldet wurden. Community-interne Termine und private Einladungen brauchen keine Prüfung; private Einladungen sieht das Team nur nach einer Meldung und nie mit Adresse. Regelmäßige Gruppenangebote prüfen Sie unter <a href="#/team/pruefung">Prüfung</a>.</p>`;
  if (!l || l.loading && !l.data) return { key, html: tabs + note + loadingBox('Veranstaltungen werden geladen …') };
  if (l.error) return { key, html: tabs + errorBox(l.error) };
  if (!l.data.length) return { key, html: tabs + note + `<div class="mt-4">${empty({ ic: 'check-circle-2', title: st === 'submitted' ? 'Nichts zu prüfen' : 'Keine Veranstaltungen in diesem Status', text: '' })}</div>` };
  return { key, html: tabs + note + `<div class="card mt-4">${l.data.map((e) => `<a class="queue-item mod-row" href="#/team/veranstaltung/${enc(e.id)}">
    <div><p class="queue-item__title">${esc(e.title)} ${statusBadge(e.status)}</p>
      <p class="queue-item__sub">${esc(KIND_INFO[e.kind]?.[0] || e.kind)} · ${esc(e.organizer || '')} · ${e.date ? numDate(e.date) : 'ohne Datum'}${e.submittedAt ? ` · eingereicht ${fmtTs(e.submittedAt)}` : ''}</p>
      <p class="queue-item__sub row" style="gap:6px;flex-wrap:wrap">${e.openReports ? badge(`${e.openReports} offene Meldung${e.openReports === 1 ? '' : 'en'}`, 'danger', 'flag') : ''}${e.changedAfterApproval ? badge('nach Freigabe geändert', 'warning', 'pencil') : ''}${e.pricing === 'paid' ? badge('kostenpflichtig (nicht aktiv)', '', 'euro') : ''}${!e.needsReview ? badge(e.visibility === 'invite' ? 'private Einladung' : 'nur Mitglieder', 'info', 'lock') : ''}</p></div>
    ${icon('chevron-right')}</a>`).join('')}</div>` };
}

// ---------------------------------------------------------------- Communities
function communitiesTab(query) {
  const st = ['active', 'suspended', 'archived'].includes(query.status) ? query.status : '';
  const q = query.q || '';
  const key = `c:${st}:${q}`;
  const l = mod.lists[key];
  const filters = `<form class="mod-filters mt-6" data-submit="mod-filter"><input type="hidden" name="tab" value="communities">
    <div class="field"><label class="field__label" for="f-q">Name</label><input class="input" id="f-q" name="q" type="search" value="${esc(q)}"></div>
    <div class="field"><label class="field__label" for="f-cst">Status</label><select class="select" id="f-cst" name="status">${[['', 'Alle'], ['active', 'Aktiv'], ['suspended', 'Ausgesetzt'], ['archived', 'Archiviert']].map(([k, lab]) => `<option value="${k}" ${st === k ? 'selected' : ''}>${lab}</option>`).join('')}</select></div>
    ${btn('Filtern', { type: 'submit', variant: 'secondary', icon: 'search' })}</form>`;
  if (!l || l.loading && !l.data) return { key, html: filters + loadingBox('Communities werden geladen …') };
  if (l.error) return { key, html: filters + errorBox(l.error) };
  if (!l.data.length) return { key, html: filters + `<div class="mt-4">${empty({ ic: 'users', title: 'Keine Communities gefunden', text: '' })}</div>` };
  const stBadge = (s) => (s === 'active' ? badge('aktiv', 'success') : s === 'suspended' ? badge('ausgesetzt', 'danger', 'lock') : badge('archiviert'));
  return { key, html: filters + `<div class="card mt-4">${l.data.map((c) => `<div class="queue-item">
    <div><p class="queue-item__title">${esc(c.name)} ${stBadge(c.status)}</p>
      <p class="queue-item__sub">${esc(CATEGORY[c.category]?.[0] || c.category)} · ${c.members} Mitglieder · ${{ public: 'öffentlich', private: 'privat', hidden: 'versteckt' }[c.visibility]} · Eigentümer: ${esc(c.owner || '–')} · seit ${numDate(c.createdAt.slice(0, 10))}</p>
      <p class="queue-item__sub row" style="gap:6px;flex-wrap:wrap">${c.openReports ? badge(`${c.openReports} offene Meldung${c.openReports === 1 ? '' : 'en'}`, 'danger', 'flag') : ''}${c.openAppeal ? badge('Einspruch offen', 'warning', 'hourglass') : ''}</p>
      ${c.statusReason && c.status === 'suspended' ? `<p class="small mt-2">Begründung: „${esc(c.statusReason)}“</p>` : ''}</div>
    <div class="btn-row">${c.visibility !== 'hidden' ? btn('Ansehen', { href: `#/community/${enc(c.slug)}`, variant: 'ghost', size: 'sm' }) : ''}
      ${c.status === 'active' ? btn('Aussetzen', { action: 'mod-community', variant: 'danger', size: 'sm', attrs: `data-id="${esc(c.id)}" data-act="suspend" data-name="${esc(c.name)}"` }) : ''}
      ${c.status === 'suspended' ? btn('Wieder freigeben', { action: 'mod-community', size: 'sm', attrs: `data-id="${esc(c.id)}" data-act="reinstate" data-name="${esc(c.name)}"` }) : ''}</div></div>`).join('')}</div>
    <p class="small muted mt-4">Versteckte Communities öffnet das Team nicht. Inhalte prüfen Sie über die Meldung, die sich darauf bezieht.</p>` };
}

// ---------------------------------------------------------------- Einsprüche
function appealsTab(query) {
  const st = ['open', 'upheld', 'rejected'].includes(query.status) ? query.status : 'open';
  const key = `a:${st}`;
  const l = mod.lists[key];
  const tabs = `<nav class="tabs mt-6" aria-label="Status">${[['open', 'Offen'], ['upheld', 'Stattgegeben'], ['rejected', 'Abgelehnt']].map(([k, lab]) => `<a class="tab ${st === k ? 'is-active' : ''}" href="#/team/moderation?tab=einsprueche&status=${k}" ${st === k ? 'aria-current="page"' : ''}>${lab}</a>`).join('')}</nav>
    <p class="small muted mt-4">Vier-Augen-Prinzip: Über einen Einspruch entscheidet nie die Person, die die Maßnahme getroffen hat. Der Server prüft das.</p>`;
  if (!l || l.loading && !l.data) return { key, html: tabs + loadingBox('Einsprüche werden geladen …') };
  if (l.error) return { key, html: tabs + errorBox(l.error) };
  if (!l.data.length) return { key, html: tabs + `<div class="mt-4">${empty({ ic: 'check-circle-2', title: st === 'open' ? 'Keine offenen Einsprüche' : 'Keine Einsprüche', text: '' })}</div>` };
  return { key, html: tabs + `<div class="stack mt-4">${l.data.map((a) => `<article class="card card--pad">
    <div class="row row--between" style="gap:8px;flex-wrap:wrap"><h2 style="font-size:1.125rem">${esc(a.subjectType === 'community' ? 'Community' : 'Veranstaltung')}: ${a.subject ? `<a href="${a.subjectType === 'community' ? a.subject.link : `#/team/veranstaltung/${enc(a.subjectId)}`}">${esc(a.subject.title)}</a>` : 'gelöscht'}</h2>${badge(esc(a.statusLabel), a.status === 'open' ? 'warning' : a.status === 'upheld' ? 'success' : '')}</div>
    <dl class="mod-dl mt-4">
      <div><dt>Angefochten</dt><dd>${esc({ suspended: 'Aussetzung', rejected: 'Ablehnung' }[a.originalAction] || a.originalAction)}${a.originalActor ? ` durch ${esc(a.originalActor)}` : ''}${a.subject?.statusReason ? `<br><span class="muted">„${esc(a.subject.statusReason)}“</span>` : ''}</dd></div>
      <div><dt>Einspruch von</dt><dd>${esc(a.appellant || '–')} · ${fmtTs(a.createdAt)}</dd></div>
      <div><dt>Begründung</dt><dd>„${esc(a.text)}“</dd></div>
      ${a.status !== 'open' ? `<div><dt>Entscheidung</dt><dd>${esc(a.decidedBy || '')} · ${fmtTs(a.decidedAt)}<br>„${esc(a.decision || '')}“</dd></div>` : ''}
    </dl>
    ${a.status === 'open' ? (a.mayDecide ? `<div class="btn-row mt-4">${btn('Stattgeben', { action: 'mod-appeal', icon: 'check', attrs: `data-id="${esc(a.id)}" data-d="uphold"` })}${btn('Ablehnen', { action: 'mod-appeal', variant: 'secondary', icon: 'x', attrs: `data-id="${esc(a.id)}" data-d="reject"` })}</div>
      <p class="small muted mt-2">Stattgeben hebt die Maßnahme auf: Eine ausgesetzte Community oder Veranstaltung wird wieder sichtbar, eine abgelehnte Veranstaltung geht zur Überarbeitung zurück.</p>`
      : `<div class="mt-4">${alertBox('Nicht Ihre Entscheidung', 'Sie haben die angefochtene Maßnahme selbst getroffen. Eine andere Person im Team entscheidet.', 'info', 'lock')}</div>`) : ''}
  </article>`).join('')}</div>` };
}

export function reasonDialog({ title, text, confirm, danger = true, label = 'Begründung', run }) {
  openDialog({
    title, sheet: false,
    body: `${text ? `<p>${text}</p>` : ''}<div class="mt-4">${field({ id: 'mreason', label, textarea: true, rows: 3, hint: 'Mindestens 10 Zeichen. Die Begründung wird gespeichert und der betroffenen Seite angezeigt.', attrs: 'maxlength="1000"' })}</div>`,
    actions: [{ label: 'Abbrechen', value: 'close', variant: 'secondary' }, { label: confirm, value: 'go', variant: danger ? 'danger' : '' }],
    onAction: (v, dlg) => {
      if (v !== 'go') return true;
      const reason = dlg.querySelector('#mreason').value.trim();
      const box = dlg.querySelector('[data-field=mreason]');
      box.querySelector('.field__error')?.remove(); box.classList.remove('field--error');
      if (reason.length < 10) { box.classList.add('field--error'); box.insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>Bitte begründen Sie in mindestens einem Satz (10 Zeichen).</span></p>`); return false; }
      run(reason).then(() => dlg.close()).catch((err) => { box.classList.add('field--error'); box.insertAdjacentHTML('beforeend', `<p class="field__error">${icon('circle-alert')}<span>${esc(err.message)}</span></p>`); });
      return false;
    },
  });
}

export const dashboard = {
  area: 'team',
  title: 'Moderation',
  render(params, query) {
    const tab = TABS.some(([k]) => k === query.tab) ? query.tab : 'meldungen';
    const body = { meldungen: reportsTab, veranstaltungen: eventsTab, communities: communitiesTab, einsprueche: appealsTab }[tab](query);
    dashboard.currentKey = body.key;
    const badgeFor = { meldungen: mod.summary ? mod.summary.reportsOpen + mod.summary.reportsInReview : 0, veranstaltungen: mod.summary?.eventsToReview, einsprueche: mod.summary?.appealsOpen };
    return `${head('Moderation', 'Meldungen bearbeiten, Veranstaltungen prüfen, Communities aussetzen, über Einsprüche entscheiden. Jede Entscheidung wird mit Zeitpunkt, Person und Begründung gespeichert.')}
      ${summaryStrip()}
      <nav class="tabs mt-6" aria-label="Bereiche">${TABS.map(([k, l, ic]) => `<a class="tab ${tab === k ? 'is-active' : ''}" href="#/team/moderation${k === 'meldungen' ? '' : `?tab=${k}`}" ${tab === k ? 'aria-current="page"' : ''}>${icon(ic, 'icon--sm')} ${l}${badgeFor[k] ? ` (${badgeFor[k]})` : ''}</a>`).join('')}</nav>
      ${body.html}`;
  },
  mount(root, params, query, ctx) {
    const tab = TABS.some(([k]) => k === query.tab) ? query.tab : 'meldungen';
    const key = dashboard.currentKey;
    if (tab === 'meldungen') {
      const st = REPORT_STATUS.some(([k]) => k === query.status) ? query.status : 'active';
      const p = new URLSearchParams({ status: st }); if (query.type) p.set('type', query.type); if (query.reason) p.set('reason', query.reason);
      load(key, `/api/team/reports?${p}`, ctx, (r) => r.reports);
    }
    if (tab === 'veranstaltungen') { const st = EV_TABS.some(([k]) => k === query.status) ? query.status : 'submitted'; load(key, `/api/team/events?status=${st}`, ctx, (r) => r.events); }
    if (tab === 'communities') { const p = new URLSearchParams(); if (query.status) p.set('status', query.status); if (query.q) p.set('q', query.q); load(key, `/api/team/communities?${p}`, ctx, (r) => r.communities); }
    if (tab === 'einsprueche') load(key, `/api/team/appeals?status=${['open', 'upheld', 'rejected'].includes(query.status) ? query.status : 'open'}`, ctx, (r) => r.appeals);
  },
  actions: {
    'mod-reload': (el, e, ctx) => { mod.lists = {}; ctx.rerender({ focus: false }); },
    'mod-community': (el, e, ctx) => {
      const susp = el.dataset.act === 'suspend';
      reasonDialog({
        title: susp ? `„${el.dataset.name}“ aussetzen?` : `„${el.dataset.name}“ wieder freigeben?`,
        text: susp ? 'Die Community ist dann für Nicht-Mitglieder nicht mehr sichtbar, niemand kann beitreten, Ankündigungen und neue Veranstaltungen sind gesperrt. Eigentümer und Admins bekommen eine Nachricht und können Einspruch einlegen.' : 'Die Community ist danach wieder normal nutzbar. Eigentümer und Admins bekommen eine Nachricht.',
        confirm: susp ? 'Aussetzen' : 'Wieder freigeben', danger: susp,
        run: (reason) => api(`/api/team/communities/${enc(el.dataset.id)}/${el.dataset.act}`, { method: 'POST', body: { reason } }).then(() => { toast(susp ? 'Community ausgesetzt.' : 'Community wieder freigegeben.'); invalidate(); ctx.rerender({ focus: false }); }),
      });
    },
    'mod-appeal': (el, e, ctx) => {
      const up = el.dataset.d === 'uphold';
      reasonDialog({
        title: up ? 'Einspruch stattgeben' : 'Einspruch ablehnen', danger: !up, confirm: up ? 'Stattgeben' : 'Ablehnen',
        text: up ? 'Die Maßnahme wird aufgehoben.' : 'Die Maßnahme bleibt bestehen.', label: 'Begründung für die einsprechende Person',
        run: (reason) => api(`/api/team/appeals/${enc(el.dataset.id)}`, { method: 'POST', body: { decision: el.dataset.d, reason } }).then(() => { toast(up ? 'Einspruch stattgegeben.' : 'Einspruch abgelehnt.'); invalidate(); ctx.rerender({ focus: false }); }),
      });
    },
  },
  submit: {
    'mod-filter': (form, data, ctx) => {
      const p = new URLSearchParams(); Object.entries(data).forEach(([k, v]) => { if (v && !(k === 'tab' && v === 'meldungen')) p.set(k, v); });
      ctx.go(`#/team/moderation${p.toString() ? `?${p}` : ''}`);
    },
  },
};

// ---------------------------------------------------------------- Meldung im Detail
const MEASURES = { community: [['suspend_community', 'Community aussetzen']], announcement: [['remove_announcement', 'Ankündigung entfernen']], activity: [['suspend_event', 'Veranstaltung aussetzen']], offer: [['remove_offer', 'Angebot entfernen']],
  post: [['remove_post', 'Beitrag entfernen']], comment: [['remove_comment', 'Kommentar entfernen']], image: [['remove_image', 'Bild entfernen']] };
async function loadReport(id) { const r = await api(`/api/team/reports/${enc(id)}`); mod.report[id] = r.report; }

export const reportDetail = {
  area: 'team',
  title: 'Meldung',
  render(params) {
    const r = mod.report[params.id];
    const back = `<a class="backlink" href="#/team/moderation">${icon('chevron-left')}Zur Moderation</a>`;
    if (!r) return `${back}<h1>Meldung</h1>${loadingBox('Meldung wird geladen …')}`;
    if (r.error) return `${back}<h1>Meldung</h1>${errorBox(r.error)}`;
    const open = ['open', 'in_review'].includes(r.status);
    const t = r.target;
    const targetRows = [
      ['Art', esc(r.targetTypeLabel)],
      ['Gemeldet', t.missing ? esc(t.label) : `${t.link && !(r.targetType === 'community' && t.visibility === 'hidden') ? `<a href="${r.targetType === 'activity' && t.kind !== 'group_offer' ? `#/team/veranstaltung/${enc(t.id)}` : t.link}">${esc(t.label)}</a>` : esc(t.label)}`],
      ...(t.status ? [['Status', r.targetType === 'community' ? esc({ active: 'aktiv', suspended: 'ausgesetzt', archived: 'archiviert' }[t.status] || t.status) : statusBadge(t.status)]] : []),
      ...(t.organizer ? [['Veranstalter', esc(t.organizer)]] : []),
      ...(t.community ? [['Community', `<a href="#/community/${enc(t.community.slug)}">${esc(t.community.name)}</a>`]] : []),
      ...(t.members != null ? [['Mitglieder', String(t.members)]] : []),
      ...(t.author ? [['Verfasst von', esc(t.author)]] : []),
      ...(t.imageUrl ? [['Bild', `<img src="${esc(t.imageUrl)}" alt="Gemeldetes Bild" style="max-width:260px;border-radius:8px;display:block">`]] : []),
      ...(r.escalated ? [['Herkunft', badge('Von der Moderation der Community an das Team übergeben', 'warning')]] : []),
      ...(t.body ? [['Text', `<span class="mod-quote">${esc(t.body)}</span>${t.removed ? `<br>${badge('entfernt', 'danger')}` : ''}`]] : []),
    ];
    const measures = (MEASURES[r.targetType] || []).filter(([m]) => !(m === 'suspend_community' && t.status === 'suspended') && !(['remove_announcement', 'remove_offer', 'remove_post', 'remove_comment', 'remove_image'].includes(m) && (t.removed || t.missing)) && !(m === 'suspend_event' && !['published', 'approved'].includes(t.status)));
    return `${back}
      ${head(`${r.high ? `${badge('dringend', 'danger', 'triangle-alert')} ` : ''}${esc(r.reasonLabel)}`, `Meldung ${esc(r.id)} · ${fmtTs(r.createdAt)} · ${badge(REPORT_BADGE[r.status][0], REPORT_BADGE[r.status][1])}${r.assignee ? ` · bearbeitet von ${esc(r.assignee)}` : ''}`)}
      ${r.high && open ? alertBox('Erstreaktion innerhalb von 24 Stunden', 'Sicherheitsrelevante Meldung. Bei akuter Gefahr Polizei (110) einschalten.', 'warning') : ''}
      <div class="grid-2 mt-6" style="align-items:start">
        <div class="stack">
          <section class="card card--pad"><h2 style="font-size:1.25rem">Was wurde gemeldet?</h2>
            <dl class="mod-dl mt-4">${targetRows.map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl>
            <h3 class="form-subhead mt-6">Angaben der meldenden Person</h3>
            <p class="small muted">${esc(r.reporter || 'unbekannt')} (nur Anzeigename, keine Kontaktdaten)</p>
            <p class="mod-quote mt-2">${r.details ? esc(r.details) : '<span class="muted">Ohne Text.</span>'}</p></section>
          ${r.related?.length ? `<section class="card card--pad"><h2 style="font-size:1.25rem">Weitere Meldungen dazu</h2><ul class="mt-2">${r.related.map((x) => `<li><a href="#/team/meldung/${enc(x.id)}">${esc(x.reasonLabel)}</a> · ${esc(x.statusLabel)} · ${fmtTs(x.createdAt)}</li>`).join('')}</ul></section>` : ''}
          <section class="card card--pad"><h2 style="font-size:1.25rem">Bearbeitungsverlauf</h2><p class="small muted">Einträge lassen sich nicht ändern oder löschen.</p>
            <ol class="history mt-4">${r.history.map((h) => `<li class="history__item"><p class="history__title"><strong>${esc(h.label)}</strong> <span class="muted small">· ${esc(h.actor)} · ${fmtTs(h.at)}</span></p>${h.detail ? `<p class="history__reason">${esc(h.detail)}</p>` : ''}</li>`).join('')}</ol></section>
        </div>
        <div class="stack">
          <section class="card card--pad"><h2 style="font-size:1.25rem">Bearbeiten</h2>
            ${open ? `${r.status === 'open' || !r.assignedToMe ? `<div class="btn-row mt-4">${btn(r.status === 'open' ? 'Übernehmen' : 'Selbst übernehmen', { action: 'rep-claim', icon: 'hand-heart', variant: 'secondary' })}</div>` : ''}
              <form class="mt-4" data-submit="rep-note">${field({ id: 'note', label: 'Interne Notiz', textarea: true, rows: 3, hint: 'Nur für das Team sichtbar.', attrs: 'maxlength="2000"' })}<div class="btn-row mt-2">${btn('Notiz speichern', { type: 'submit', variant: 'secondary', size: 'sm' })}</div></form>
              ${measures.length ? `<h3 class="form-subhead mt-6">Maßnahme</h3><div class="btn-row">${measures.map(([m, l]) => btn(l, { action: 'rep-measure', variant: 'danger', icon: 'lock', attrs: `data-m="${m}" data-l="${esc(l)}"` })).join('')}</div><p class="small muted mt-2">${r.targetType === 'offer' ? 'Die Organisation bekommt die Begründung. Ein Einspruch gegen das Entfernen von Angeboten ist noch nicht umgesetzt.' : 'Die betroffene Seite bekommt die Begründung und kann Einspruch einlegen.'}</p>` : ''}
              <h3 class="form-subhead mt-6">Abschließen</h3><div class="btn-row">${btn('Als erledigt abschließen', { action: 'rep-close', icon: 'check', attrs: 'data-s="resolved"' })}${btn('Verwerfen', { action: 'rep-close', variant: 'secondary', icon: 'x', attrs: 'data-s="dismissed"' })}</div>`
              : `<p class="mt-2">${esc(r.statusLabel)}${r.resolution ? `: „${esc(r.resolution)}“` : ''}</p><div class="btn-row mt-4">${btn('Wieder öffnen', { action: 'rep-reopen', variant: 'secondary', icon: 'refresh-cw' })}</div>`}
          </section>
        </div>
      </div>`;
  },
  mount(root, params, query, ctx) {
    if (reportDetail.justLoaded) { reportDetail.justLoaded = false; return; }
    loadReport(params.id).catch((e) => { mod.report[params.id] = { error: e.message }; }).then(() => { reportDetail.justLoaded = true; ctx.rerender({ focus: false }); });
  },
  actions: {
    'mod-reload': (el, e, ctx) => { delete mod.report[ctx.params.id]; ctx.rerender({ focus: false }); },
    'rep-claim': async (el, e, ctx) => {
      try { await api(`/api/team/reports/${enc(ctx.params.id)}/claim`, { method: 'POST' }); toast('Übernommen.'); invalidate(); } catch (err) { toast(err.message, 'circle-alert'); }
      ctx.rerender({ focus: false });
    },
    'rep-measure': (el, e, ctx) => reasonDialog({
      title: `${el.dataset.l}?`, confirm: el.dataset.l, text: 'Die Maßnahme wird im Verlauf der Meldung und beim betroffenen Objekt gespeichert.',
      run: (reason) => api(`/api/team/reports/${enc(ctx.params.id)}/measure`, { method: 'POST', body: { measure: el.dataset.m, reason } }).then((r) => { toast(`${r.measure}.`); invalidate(); ctx.rerender({ focus: false }); }),
    }),
    'rep-close': (el, e, ctx) => {
      const res = el.dataset.s === 'resolved';
      reasonDialog({ title: res ? 'Meldung als erledigt abschließen' : 'Meldung verwerfen', confirm: res ? 'Abschließen' : 'Verwerfen', danger: false, label: 'Ergebnis',
        text: res ? 'Was wurde getan?' : 'Warum ist nichts zu tun?',
        run: (resolution) => api(`/api/team/reports/${enc(ctx.params.id)}`, { method: 'POST', body: { status: el.dataset.s, resolution } }).then(() => { toast('Abgeschlossen.'); invalidate(); ctx.rerender({ focus: false }); }) });
    },
    'rep-reopen': (el, e, ctx) => reasonDialog({ title: 'Meldung wieder öffnen', confirm: 'Wieder öffnen', danger: false, label: 'Warum?',
      run: (reason) => api(`/api/team/reports/${enc(ctx.params.id)}/reopen`, { method: 'POST', body: { reason } }).then(() => { toast('Wieder geöffnet.'); invalidate(); ctx.rerender({ focus: false }); }) }),
  },
  submit: {
    'rep-note': async (form, data, ctx) => {
      try { await api(`/api/team/reports/${enc(ctx.params.id)}/note`, { method: 'POST', body: { text: data.note } }); toast('Notiz gespeichert.'); } catch (err) { toast(err.message, 'circle-alert'); }
      ctx.rerender({ focus: false });
    },
  },
};

// ---------------------------------------------------------------- Veranstaltung prüfen
const EV_ACTIONS = {
  start_review: { label: 'Prüfung übernehmen', icon: 'search', variant: 'secondary' },
  approve: { label: 'Freigeben', icon: 'check' },
  request_changes: { label: 'Zur Überarbeitung zurückgeben', icon: 'pencil', variant: 'secondary', reason: 'Was soll geändert werden?' },
  reject: { label: 'Ablehnen', icon: 'x', variant: 'danger', reason: 'Warum kann die Veranstaltung nicht erscheinen?' },
  suspend: { label: 'Aussetzen', icon: 'lock', variant: 'danger', reason: 'Warum wird die Veranstaltung ausgesetzt?' },
  reinstate: { label: 'Wieder freigeben', icon: 'refresh-cw' },
};
const EV_FROM = { start_review: ['submitted'], approve: ['submitted', 'in_review'], request_changes: ['submitted', 'in_review'], reject: ['submitted', 'in_review'], suspend: ['published', 'approved'], reinstate: ['suspended'] };

export const eventReview = {
  area: 'team',
  title: 'Veranstaltung prüfen',
  render(params) {
    const d = mod.event[params.id];
    const back = `<a class="backlink" href="#/team/moderation?tab=veranstaltungen">${icon('chevron-left')}Zu den Veranstaltungen</a>`;
    if (!d) return `${back}<h1>Veranstaltung prüfen</h1>${loadingBox('Angaben werden geladen …')}`;
    if (d.error) return `${back}<h1>Veranstaltung prüfen</h1>${errorBox(d.error)}`;
    const e = d.event;
    const acts = Object.keys(EV_ACTIONS).filter((a) => EV_FROM[a].includes(e.status) && (e.needsReview || ['suspend', 'reinstate'].includes(a)));
    const rows = [
      ['Art', `${esc(KIND_INFO[e.kind]?.[0] || e.kind)} · ${e.visibility === 'public' ? 'öffentlich' : e.visibility === 'community' ? 'nur Mitglieder' : 'private Einladung'}`],
      ['Veranstalter', `${esc(e.organizer?.name || '')} ${e.organizer?.type === 'provider' ? (e.organizer.verified ? badge('verifiziert', 'verified', 'badge-check') : badge('nicht verifiziert', 'warning', 'triangle-alert')) : ''}${e.organizer?.providerKind ? ` <span class="muted">(${esc(e.organizer.providerKind)})</span>` : ''}`],
      ['Kategorie', esc(CATEGORY[e.category]?.[0] || '–')],
      ['Termin', e.date ? `${longDate(e.date)}, ${esc(e.start || '–')}–${esc(e.end || '–')} Uhr` : '<span class="muted">fehlt</span>'],
      ['Ort', `${esc(e.place.name || '–')}${e.place.district ? ` · ${esc(e.place.district)}` : ''}<br><span class="muted">${e.place.address ? esc(e.place.address) : e.addressHidden ? 'Adresse privater Einladungen sieht das Team nicht.' : 'Adresse fehlt'}</span>${e.visibility === 'public' ? `<br>${e.publicVenue ? badge('öffentlich zugänglicher Ort', 'success', 'check') : badge('nicht als öffentlich bestätigt', 'danger', 'triangle-alert')}` : ''}`],
      ['Plätze', e.seats ? `${e.seatsTaken} / ${e.seats} belegt` : `${e.seatsTaken} belegt, ohne Begrenzung`],
      ['Kosten', e.pricing === 'paid' ? `${(e.ticketConfig || []).map((t) => `${esc(t.name)}: ${Number(t.price).toFixed(2).replace('.', ',')} €${t.quota ? ` (${t.quota} Stück)` : ''}`).join('<br>')}<br>${badge('Ticketverkauf nicht aktiv', '', 'euro')}` : 'kostenlos'],
      ['Barrierefreiheit', e.accessibility ? esc(e.accessibility) : '<span class="muted">keine Angabe</span>'],
    ];
    const hist = (d.history || []).map((h) => `<li class="history__item"><p class="history__title"><strong>${esc(h.label)}</strong> <span class="muted small">· ${esc(h.actor)} · ${fmtTs(h.at)}</span></p>${h.reason ? `<p class="history__reason">„${esc(h.reason)}“</p>` : ''}${h.detail && typeof h.detail === 'object' ? `<p class="small muted">Geändert: ${Object.keys(h.detail).map(esc).join(', ')}</p>` : ''}</li>`).join('');
    return `${back}
      ${head(esc(e.title), `${statusBadge(e.status)} ${e.needsReview ? '' : badge('ohne Prüfpflicht', 'info', 'lock')}`, ['published', 'cancelled', 'completed'].includes(e.status) && e.visibility !== 'invite' ? btn('Öffentliche Seite', { href: `#/veranstaltung/${enc(e.id)}`, variant: 'ghost', size: 'sm', iconRight: 'arrow-right' }) : '')}
      ${e.statusReason ? alertBox('Letzte Begründung', `„${esc(e.statusReason)}“`, ['rejected', 'suspended', 'cancelled'].includes(e.status) ? 'danger' : 'warning') : ''}
      ${e.bookings && ['suspend'].some((a) => acts.includes(a)) ? alertBox(`${e.bookings} aktive Anmeldung${e.bookings === 1 ? '' : 'en'}`, 'Beim Aussetzen bleiben Anmeldungen bestehen; die Angemeldeten bekommen eine Nachricht.', 'info') : ''}
      <div class="grid-2 mt-6" style="align-items:start">
        <div class="stack">
          <section class="card card--pad"><h2 style="font-size:1.25rem">Angaben</h2><dl class="mod-dl mt-4">${rows.map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl></section>
          <section class="card card--pad"><h2 style="font-size:1.25rem">Beschreibung</h2><p class="mt-2">${esc(e.description || '–').replace(/\n/g, '<br>')}</p></section>
        </div>
        <div class="stack">
          <section class="card card--pad"><h2 style="font-size:1.25rem">Entscheidung</h2>
            ${acts.length ? `<div class="btn-row mt-4">${acts.map((a) => btn(EV_ACTIONS[a].label, { action: 'ev-decide', variant: EV_ACTIONS[a].variant || '', icon: EV_ACTIONS[a].icon, attrs: `data-a="${a}"` })).join('')}</div>` : '<p class="muted mt-2">In diesem Status gibt es keine Entscheidung zu treffen.</p>'}
            <p class="small muted mt-4">Der Server prüft Pflichtangaben, Verifizierung und erlaubte Statuswechsel. Die veranstaltende Seite erhält die Begründung in ihr Postfach.</p></section>
          <section class="card card--pad"><h2 style="font-size:1.25rem">Verlauf</h2><ol class="history mt-4">${hist || '<li class="muted">Noch keine Einträge.</li>'}</ol></section>
        </div>
      </div>`;
  },
  mount(root, params, query, ctx) {
    if (eventReview.justLoaded) { eventReview.justLoaded = false; return; }
    api(`/api/events/${enc(params.id)}`).then((r) => { mod.event[params.id] = r; }).catch((e) => { mod.event[params.id] = { error: e.message }; })
      .then(() => { eventReview.justLoaded = true; ctx.rerender({ focus: false }); });
  },
  actions: {
    'mod-reload': (el, e, ctx) => { delete mod.event[ctx.params.id]; ctx.rerender({ focus: false }); },
    'ev-decide': (el, e, ctx) => {
      const a = el.dataset.a; const cfg = EV_ACTIONS[a]; const id = ctx.params.id;
      const run = (reason) => api(`/api/team/events/${enc(id)}/${a}`, { method: 'POST', body: reason ? { reason } : {} }).then((r) => { toast(`${r.event.statusLabel}.`); invalidate(); ctx.rerender({ focus: false }); });
      if (cfg.reason) { reasonDialog({ title: cfg.label, confirm: cfg.label, danger: cfg.variant === 'danger', label: cfg.reason, run }); return; }
      run().catch((err) => { const extra = err.fields && Object.keys(err.fields).length ? ` ${Object.values(err.fields).join(' ')}` : ''; toast(err.message + extra, 'circle-alert'); ctx.rerender({ focus: false }); });
    },
  },
};
