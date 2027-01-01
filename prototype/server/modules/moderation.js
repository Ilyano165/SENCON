// Modul Moderation: Meldungen (erstellen, bearbeiten, Maßnahmen, abschließen), Communities prüfen und aussetzen,
// Einsprüche mit Vier-Augen-Prinzip, unveränderlicher Bearbeitungsverlauf. Nur das CIRUNO-Team (users.role = 'team').
// Regeln: docs/architektur/02_ROLLEN_RECHTE_SICHERHEIT.md §6.
import { randomUUID } from 'node:crypto';
import { transaction, isUniqueViolation } from '../db.js';
import { HttpError, bad, forbidden, conflict, str, limiter } from '../http.js';

const REASONS = ['safety', 'harassment', 'spam', 'fraud', 'inappropriate', 'other'];
export const REASON_LABEL = { safety: 'Gefahr für Personen', harassment: 'Belästigung oder Beleidigung', fraud: 'Betrug oder Geldforderung', spam: 'Werbung oder Spam', inappropriate: 'Unangemessene Inhalte', other: 'Etwas anderes' };
const HIGH = new Set(['safety', 'harassment', 'fraud']); // Erstreaktion ≤ 24 h (SAFETY_AND_TRUST)
const STATUS = ['open', 'in_review', 'resolved', 'dismissed'];
export const REPORT_STATUS_LABEL = { open: 'Offen', in_review: 'In Bearbeitung', resolved: 'Erledigt', dismissed: 'Verworfen' };
const TARGET_LABEL = { community: 'Community', announcement: 'Ankündigung', post: 'Beitrag', comment: 'Kommentar', image: 'Bild', activity: 'Veranstaltung', user: 'Person', offer: 'Angebot', chat_message: 'Chat-Nachricht' };
const SOCIAL_TYPES = new Set(['announcement', 'post', 'comment', 'image', 'user', 'chat_message']);

export function registerModeration({ on, db, clock, requireUser, requireTeam, currentUser, communities, events, notify, offers, social, deletions = null }) {
  // Phase 22: Aussetzen/Wiederfreigeben von Communities wiederherstellungsfest (unabhängiges Protokoll)
  const RESTORED = 'Nach einer Wiederherstellung aus dem Protokoll übernommen (Begründung nicht mehr verfügbar).';
  if (deletions) {
    const apply = (to, from, action) => async (id, e) => {
      const r = await db.prepare('UPDATE communities SET status = ?, status_reason = ?, updated_at = ? WHERE id = ? AND status = ? RETURNING id').get(to, RESTORED, e.at, id, from);
      if (r) await communities.log(id, action, null, 'team', { detail: RESTORED });
      return !!r;
    };
    deletions.onContent('suspcommunity', apply('suspended', 'active', 'suspended'));
    deletions.onContent('reincommunity', apply('active', 'suspended', 'reinstated'));
  }
  const now = () => clock().toISOString();
  const reportLimit = limiter(db, 'moderation.reportLimit', 20, 24 * 3600 * 1000, 'Sie haben heute schon viele Meldungen geschickt. Bei Gefahr rufen Sie bitte 110.');
  const appealLimit = limiter(db, 'moderation.appealLimit', 5, 24 * 3600 * 1000, 'Sie haben heute schon mehrere Einsprüche eingelegt.');
  const name = async (uid) => (uid ? (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || 'gelöschtes Konto' : null);
  const teamName = async (uid) => (uid ? `${await name(uid)} (Team)` : null);
  const getReport = async (id) => await db.prepare('SELECT * FROM reports WHERE id = ?').get(id);

  async function addEvent(reportId, action, user, role, detail = null) {
    await db.prepare('INSERT INTO report_events (report_id, action, actor_user_id, actor_role, detail, created_at) VALUES (?,?,?,?,?,?)')
      .run(reportId, action, user?.id || null, role, detail ? String(detail).slice(0, 2000) : null, now());
  }

  // ---------- Melden (alle angemeldeten Personen; nur, was sie sehen können) ----------
  on('POST', '/api/reports', async ({ req, body }) => {
    const u = await requireUser(req);
    await reportLimit(u.id);
    const type = body.targetType; const reason = body.reason;
    if (!TARGET_LABEL[type]) throw bad('invalid_target', 'Das kann hier nicht gemeldet werden.');
    if (!REASONS.includes(reason)) throw bad('invalid_reason', 'Bitte wählen Sie einen Grund.', { reason: 'Bitte wählen Sie einen Grund.' });
    let targetId = str(body.targetId, 60);
    let communityId = null;
    if (type === 'community') { targetId = (await communities.access(req, targetId)).row.id; communityId = targetId; }
    else if (SOCIAL_TYPES.has(type)) {
      // Beiträge, Kommentare, Bilder und Personen gehören immer zu einer Community; die Moderation vor Ort sieht die Meldung zuerst
      const t = await social.reportTarget(req, type, targetId, body);
      if (t.authorId === u.id) throw bad('own_content', 'Eigene Inhalte können Sie selbst bearbeiten oder löschen.');
      targetId = t.targetId; communityId = t.communityId;
    } else if (type === 'offer') {
      if (!await offers.isReportable(targetId)) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
    } else {
      const row = await db.prepare('SELECT kind, status FROM activities WHERE id = ?').get(targetId);
      if (!row) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
      if (row.kind === 'group_offer') { if (row.status !== 'published') throw new HttpError(404, 'not_found', 'Nicht gefunden.'); }
      else await events.access(req, targetId); // wirft 404, wenn nicht sichtbar
    }
    const dup = await db.prepare("SELECT id FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? AND status IN ('open', 'in_review')").get(u.id, type, targetId);
    if (dup) return { report: { id: dup.id }, message: 'Sie haben das schon gemeldet. Das CIRUNO-Team kümmert sich darum.' };
    const id = `m-${randomUUID().slice(0, 8)}`;
    await transaction(db, async () => {
      await db.prepare('INSERT INTO reports (id, target_type, target_id, reporter_id, reason, details, created_at, updated_at, community_id) VALUES (?,?,?,?,?,?,?,?,?)').run(id, type, targetId, u.id, reason, str(body.details, 2000), now(), now(), communityId);
      await addEvent(id, 'created', u, 'person', REASON_LABEL[reason]);
      if (communityId && SOCIAL_TYPES.has(type)) {
        const c = await communities.getRow(communityId);
        await notify((await communities.staffOf(communityId, 'moderator')).filter((x) => x !== u.id), 'moderation', `Neue Meldung in ${c.name}`, `Gemeldet: ${TARGET_LABEL[type]} – ${REASON_LABEL[reason]}. Bitte sehen Sie sich das in der Verwaltung an.`, `#/community/${c.slug}?tab=verwaltung`);
      }
    });
    return { report: { id }, message: 'Danke. Das CIRUNO-Team sieht sich die Meldung innerhalb von 24 Stunden an. Bei Gefahr rufen Sie bitte 110.' };
  });

  // ---------- Was wurde gemeldet? (für das Team, ohne Kontaktdaten) ----------
  async function targetInfo(type, id) {
    if (type === 'community') {
      const c = await db.prepare('SELECT id, slug, name, status, visibility, status_reason FROM communities WHERE id = ?').get(id);
      if (!c) return { missing: true, label: 'Community (gelöscht)' };
      return { label: c.name, slug: c.slug, link: `#/community/${c.slug}`, status: c.status, visibility: c.visibility, statusReason: c.status_reason, id: c.id,
        members: Number((await db.prepare('SELECT ciruno_community_member_count(?) AS n').get(c.id)).n) };
    }
    if (SOCIAL_TYPES.has(type)) return await social.info(type, id);
    if (type === 'activity') {
      const r = await db.prepare('SELECT id, title, kind, status, visibility, community_id, provider_id, organizer_type FROM activities WHERE id = ?').get(id);
      if (!r) return { missing: true, label: 'Veranstaltung (gelöscht)' };
      return { label: r.title, kind: r.kind, status: r.status, visibility: r.visibility, id: r.id, link: r.kind === 'group_offer' ? `#/team/aktivitaet/${r.id}` : `#/veranstaltung/${r.id}`,
        organizer: r.organizer_type === 'provider' ? (await db.prepare('SELECT name FROM providers WHERE id = ?').get(r.provider_id))?.name : r.organizer_type === 'community' ? (await db.prepare('SELECT name FROM communities WHERE id = ?').get(r.community_id))?.name : 'Privatperson' };
    }
    if (type === 'offer') return await offers.info(id);
    return { label: TARGET_LABEL[type] };
  }
  async function reportDto(r, { full = false } = {}) {
    const out = {
      id: r.id, targetType: r.target_type, targetTypeLabel: TARGET_LABEL[r.target_type], targetId: r.target_id, target: await targetInfo(r.target_type, r.target_id),
      reason: r.reason, reasonLabel: REASON_LABEL[r.reason], high: HIGH.has(r.reason), details: r.details, status: r.status, statusLabel: REPORT_STATUS_LABEL[r.status],
      createdAt: r.created_at, updatedAt: r.updated_at, resolution: r.resolution, assignee: await teamName(r.assigned_to), assignedToMe: false,
      escalated: !!await db.prepare("SELECT 1 FROM report_events WHERE report_id = ? AND action = 'escalated'").get(r.id),
      sameTarget: (await db.prepare('SELECT COUNT(*) AS n FROM reports WHERE target_type = ? AND target_id = ? AND id <> ?').get(r.target_type, r.target_id, r.id)).n,
    };
    if (full) {
      out.reporter = await name(r.reporter_id); // nur Anzeigename, keine Kontaktdaten
      out.history = await Promise.all((await db.prepare('SELECT * FROM report_events WHERE report_id = ? ORDER BY id').all(r.id)).map(async (e) => ({
        action: e.action, label: { created: 'Gemeldet', claimed: 'Übernommen', note: 'Notiz', measure: 'Maßnahme', resolved: 'Erledigt', dismissed: 'Verworfen', reopened: 'Wieder geöffnet', escalated: 'An das Team übergeben' }[e.action],
        actor: e.actor_role === 'team' ? await teamName(e.actor_user_id) : e.actor_role === 'system' ? 'System' : e.actor_role === 'community' ? 'Moderation der Community' : 'Meldende Person', detail: e.detail, at: e.created_at })));
      out.related = (await db.prepare('SELECT id, reason, status, created_at FROM reports WHERE target_type = ? AND target_id = ? AND id <> ? ORDER BY created_at DESC, ins_seq DESC').all(r.target_type, r.target_id, r.id))
        .map((x) => ({ id: x.id, reasonLabel: REASON_LABEL[x.reason], statusLabel: REPORT_STATUS_LABEL[x.status], createdAt: x.created_at }));
    }
    return out;
  }

  on('GET', '/api/team/reports', async ({ req, query }) => {
    const u = await requireTeam(req);
    const st = query.get('status') || 'active';
    const statuses = st === 'active' ? ['open', 'in_review'] : STATUS.includes(st) ? [st] : ['open'];
    const type = query.get('type');
    let rows = await db.prepare(`SELECT * FROM reports WHERE status IN (${statuses.map(() => '?').join(',')}) ORDER BY created_at, ins_seq`).all(...statuses);
    if (TARGET_LABEL[type]) rows = rows.filter((r) => r.target_type === type);
    if (query.get('reason') && REASONS.includes(query.get('reason'))) rows = rows.filter((r) => r.reason === query.get('reason'));
    // Hohe Dringlichkeit zuerst, dann älteste zuerst
    rows.sort((a, b) => (HIGH.has(b.reason) - HIGH.has(a.reason)) || a.created_at.localeCompare(b.created_at));
    const counts = Object.fromEntries((await db.prepare('SELECT status, COUNT(*) AS n FROM reports GROUP BY status').all()).map((r) => [r.status, r.n]));
    return { reports: await Promise.all(rows.map(async (r) => ({ ...await reportDto(r), assignedToMe: r.assigned_to === u.id }))), counts };
  });

  on('GET', '/api/team/reports/:id', async ({ req, params }) => {
    const u = await requireTeam(req);
    const r = await getReport(params.id);
    if (!r) throw new HttpError(404, 'not_found', 'Diese Meldung gibt es nicht.');
    return { report: { ...await reportDto(r, { full: true }), assignedToMe: r.assigned_to === u.id } };
  });

  async function withOpen(id, fn) {
    return await transaction(db, async () => {
      const r = await getReport(id);
      if (!r) throw new HttpError(404, 'not_found', 'Diese Meldung gibt es nicht.');
      if (!['open', 'in_review'].includes(r.status)) throw conflict('closed', 'Diese Meldung ist schon abgeschlossen.');
      return fn(r);
    });
  }
  on('POST', '/api/team/reports/:id/claim', async ({ req, params }) => {
    const u = await requireTeam(req);
    return await withOpen(params.id, async (r) => {
      await db.prepare("UPDATE reports SET status = 'in_review', assigned_to = ?, updated_at = ? WHERE id = ?").run(u.id, now(), r.id);
      await addEvent(r.id, 'claimed', u, 'team');
      return { ok: true };
    });
  });
  on('POST', '/api/team/reports/:id/note', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    const text = str(body.text, 2000);
    if (text.length < 3) throw bad('note_required', 'Bitte schreiben Sie eine Notiz.', { text: 'Bitte schreiben Sie eine Notiz.' });
    return await withOpen(params.id, async (r) => { await addEvent(r.id, 'note', u, 'team', text); await db.prepare('UPDATE reports SET updated_at = ? WHERE id = ?').run(now(), r.id); return { ok: true }; });
  });

  /** Maßnahmen aus der Meldung heraus. Jede Maßnahme steht im Verlauf der Meldung und des betroffenen Objekts. */
  on('POST', '/api/team/reports/:id/measure', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    const reason = str(body.reason, 1000);
    if (reason.length < 10) throw bad('reason_required', 'Bitte begründen Sie die Maßnahme (mindestens 10 Zeichen).', { reason: 'Bitte begründen.' });
    const measure = body.measure;
    return await withOpen(params.id, async (r) => {
      let label;
      if (measure === 'suspend_community' && r.target_type === 'community') { await suspendCommunity(u, r.target_id, reason); label = 'Community ausgesetzt'; }
      else if ((measure === 'remove_announcement' && r.target_type === 'announcement') || (measure === 'remove_post' && r.target_type === 'post')
        || (measure === 'remove_comment' && r.target_type === 'comment') || (measure === 'remove_image' && r.target_type === 'image')
        || (measure === 'remove_chat_message' && r.target_type === 'chat_message')) {
        if (!await social.removeTarget(r.target_type, r.target_id, u, 'team', reason)) throw conflict('gone', 'Der Inhalt ist schon entfernt oder gelöscht.');
        label = `${TARGET_LABEL[r.target_type]} entfernt`;
      } else if (measure === 'suspend_event' && r.target_type === 'activity') {
        const ev = await events.getEvent(r.target_id);
        if (!ev) throw conflict('not_event', 'Gruppenangebote setzen Sie in der Prüfung von Aktivitäten aus.');
        await events.teamTransition(u, ev.id, 'suspend', reason);
        label = 'Veranstaltung ausgesetzt';
      } else if (measure === 'remove_offer' && r.target_type === 'offer') {
        await offers.remove(u, r.target_id, reason);
        label = 'Angebot entfernt';
      } else throw bad('invalid_measure', 'Diese Maßnahme passt nicht zu dem Gemeldeten.');
      await db.prepare("UPDATE reports SET status = 'in_review', assigned_to = COALESCE(assigned_to, ?), updated_at = ? WHERE id = ?").run(u.id, now(), r.id);
      await addEvent(r.id, 'measure', u, 'team', `${label}: ${reason}`);
      return { ok: true, measure: label };
    });
  });

  // Abschließen (Pfad und Felder wie bisher): erledigt oder verworfen, immer mit Begründung
  on('POST', '/api/team/reports/:id', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    const status = body.status;
    if (!['resolved', 'dismissed'].includes(status)) throw bad('invalid_status', 'Bitte „erledigt“ oder „verworfen“ wählen.');
    const resolution = str(body.resolution, 1000);
    if (resolution.length < 10) throw bad('reason_required', 'Bitte dokumentieren Sie die Entscheidung (mindestens 10 Zeichen).', { resolution: 'Bitte begründen.' });
    try {
      return await withOpen(params.id, async (r) => {
        await db.prepare('UPDATE reports SET status = ?, resolution = ?, resolved_by = ?, resolved_at = ?, updated_at = ? WHERE id = ?').run(status, resolution, u.id, now(), now(), r.id);
        await addEvent(r.id, status, u, 'team', resolution);
        return { ok: true };
      });
    } catch (e) { if (e.code === 'closed') throw new HttpError(404, 'not_found', 'Keine offene Meldung mit dieser Kennung.'); throw e; }
  });
  on('POST', '/api/team/reports/:id/reopen', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    const why = str(body.reason, 1000);
    if (why.length < 10) throw bad('reason_required', 'Bitte begründen Sie das (mindestens 10 Zeichen).', { reason: 'Bitte begründen.' });
    return await transaction(db, async () => {
      const r = await getReport(params.id);
      if (!r || !['resolved', 'dismissed'].includes(r.status)) throw conflict('not_closed', 'Nur abgeschlossene Meldungen können wieder geöffnet werden.');
      await db.prepare("UPDATE reports SET status = 'in_review', assigned_to = ?, updated_at = ? WHERE id = ?").run(u.id, now(), r.id);
      await addEvent(r.id, 'reopened', u, 'team', why);
      return { ok: true };
    });
  });

  // ---------- Communities prüfen und aussetzen ----------
  async function suspendCommunity(u, id, reason) {
    const row = await communities.getRow(id);
    if (!row) throw new HttpError(404, 'not_found', 'Diese Community gibt es nicht.');
    // Phase 22: Zeile sperren und Status neu lesen, BEVOR protokolliert wird – gleichzeitige Aussetzungen (auch auf zwei
    // Instanzen) schreiben so genau einen Protokolleintrag; die zweite wartet und bekommt „nicht möglich“.
    row.status = (await db.prepare('SELECT status FROM communities WHERE id = ? FOR UPDATE').get(row.id)).status;
    if (row.status !== 'active') throw conflict('invalid_transition', 'Nur aktive Communities können ausgesetzt werden.');
    if (deletions) await deletions.moderated('suspcommunity', row.id, 'team');
    await db.prepare("UPDATE communities SET status = 'suspended', status_reason = ?, updated_at = ? WHERE id = ?").run(reason, now(), row.id);
    await communities.log(row.id, 'suspended', u, 'team', { detail: reason });
    await notify(await adminsOf(row.id), 'moderation', `Ausgesetzt: ${row.name}`, `Das CIRUNO-Team hat Ihre Community ausgesetzt.\nBegründung: ${reason}\nSie können Einspruch einlegen.`, `#/community/${row.slug}?tab=verwaltung`);
  }
  async function reinstateCommunity(u, id, reason, role = 'team') {
    const row = await communities.getRow(id);
    if (!row) throw new HttpError(404, 'not_found', 'Diese Community gibt es nicht.');
    // Phase 22: Zeile sperren und Status neu lesen, BEVOR protokolliert wird – gleichzeitige Aussetzungen (auch auf zwei
    // Instanzen) schreiben so genau einen Protokolleintrag; die zweite wartet und bekommt „nicht möglich“.
    row.status = (await db.prepare('SELECT status FROM communities WHERE id = ? FOR UPDATE').get(row.id)).status;
    if (row.status !== 'suspended') throw conflict('invalid_transition', 'Die Community ist nicht ausgesetzt.');
    if (deletions) await deletions.moderated('reincommunity', row.id, role);
    await db.prepare("UPDATE communities SET status = 'active', status_reason = ?, updated_at = ? WHERE id = ?").run(reason, now(), row.id);
    await communities.log(row.id, 'reinstated', u, role, { detail: reason });
    await notify(await adminsOf(row.id), 'moderation', `Wieder freigegeben: ${row.name}`, `Ihre Community ist wieder aktiv.\nBegründung: ${reason}`, `#/community/${row.slug}`);
  }
  const adminsOf = async (cid) => (await db.prepare("SELECT user_id FROM community_members WHERE community_id = ? AND role IN ('owner', 'admin')").all(cid)).map((r) => r.user_id);

  on('GET', '/api/team/communities', async ({ req, query }) => {
    await requireTeam(req);
    const st = ['active', 'suspended', 'archived'].includes(query.get('status')) ? query.get('status') : null;
    const q = (query.get('q') || '').trim().toLowerCase();
    let rows = await db.prepare(`SELECT * FROM communities ${st ? 'WHERE status = ?' : ''} ORDER BY created_at DESC, ins_seq DESC`).all(...(st ? [st] : []));
    if (q) rows = rows.filter((c) => `${c.name} ${c.slug}`.toLowerCase().includes(q));
    const counts = Object.fromEntries((await db.prepare('SELECT status, COUNT(*) AS n FROM communities GROUP BY status').all()).map((r) => [r.status, r.n]));
    return { communities: await Promise.all(rows.map(async (c) => ({
      id: c.id, slug: c.slug, name: c.name, status: c.status, statusReason: c.status_reason, visibility: c.visibility, joinPolicy: c.join_policy, category: c.category, createdAt: c.created_at,
      owner: await name((await db.prepare("SELECT user_id FROM community_members WHERE community_id = ? AND role = 'owner'").get(c.id))?.user_id),
      members: Number((await db.prepare('SELECT ciruno_community_member_count(?) AS n').get(c.id)).n),
      openReports: (await db.prepare("SELECT COUNT(*) AS n FROM reports WHERE target_type = 'community' AND target_id = ? AND status IN ('open', 'in_review')").get(c.id)).n,
      openAppeal: !!await db.prepare("SELECT 1 FROM moderation_appeals WHERE subject_type = 'community' AND subject_id = ? AND status = 'open'").get(c.id),
    }))), counts };
  });

  on('POST', '/api/team/communities/:id/:action', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    if (!['suspend', 'reinstate'].includes(params.action)) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    const reason = str(body.reason, 1000);
    if (reason.length < 10) throw bad('reason_required', 'Bitte begründen Sie die Entscheidung (mindestens 10 Zeichen).', { reason: 'Bitte begründen.' });
    return await transaction(db, async () => {
      if (params.action === 'suspend') await suspendCommunity(u, params.id, reason); else await reinstateCommunity(u, params.id, reason);
      return { ok: true, status: params.action === 'suspend' ? 'suspended' : 'active' };
    });
  });

  // ---------- Einsprüche ----------
  /** Wer hat die angefochtene Maßnahme getroffen? (für das Vier-Augen-Prinzip) */
  async function lastTeamActor(type, id, action) {
    if (type === 'community') return (await db.prepare("SELECT actor_user_id FROM community_log WHERE community_id = ? AND action = 'suspended' ORDER BY id DESC LIMIT 1").get(id))?.actor_user_id || null;
    return (await db.prepare("SELECT actor_user_id FROM activity_events WHERE activity_id = ? AND action = ? AND actor_role = 'team' ORDER BY id DESC LIMIT 1").get(id, action))?.actor_user_id || null;
  }
  async function appealDto(a, { forTeam = false } = {}) {
    const subj = a.subject_type === 'community' ? await db.prepare('SELECT name AS title, slug, status, status_reason FROM communities WHERE id = ?').get(a.subject_id) : await db.prepare('SELECT title, status, status_reason FROM activities WHERE id = ?').get(a.subject_id);
    return { id: a.id, subjectType: a.subject_type, subjectId: a.subject_id, subject: subj ? { title: subj.title, status: subj.status, statusReason: subj.status_reason, link: a.subject_type === 'community' ? `#/community/${subj.slug}` : `#/veranstaltung/${a.subject_id}` } : null,
      originalAction: a.original_action, text: a.text, status: a.status, statusLabel: { open: 'Offen', upheld: 'Stattgegeben', rejected: 'Abgelehnt' }[a.status], decision: a.decision, createdAt: a.created_at, decidedAt: a.decided_at,
      ...(forTeam ? { appellant: await name(a.appellant_id), originalActor: await teamName(a.original_actor), decidedBy: await teamName(a.decided_by), originalActorId: a.original_actor } : {}) };
  }

  on('POST', '/api/appeals', async ({ req, body }) => {
    const u = await requireUser(req);
    await appealLimit(u.id);
    const type = body.subjectType; const id = str(body.subjectId, 60); const text = str(body.text, 3000);
    if (text.length < 20) throw bad('text_required', 'Bitte erklären Sie in ein paar Sätzen, warum die Entscheidung falsch ist (mindestens 20 Zeichen).', { text: 'Bitte begründen Sie den Einspruch.' });
    let original;
    if (type === 'community') {
      const row = await communities.getRow(id);
      if (!row || await communities.rank(row.id, u.id) < communities.RANK.admin) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
      if (row.status !== 'suspended') throw conflict('nothing_to_appeal', 'Gegen diese Community liegt keine Maßnahme vor.');
      original = { action: 'suspended', subjectId: row.id };
    } else if (type === 'activity') {
      const row = await events.getEvent(id);
      if (!row || !await events.canManage(u, row)) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
      if (!['suspended', 'rejected'].includes(row.status)) throw conflict('nothing_to_appeal', 'Gegen diese Veranstaltung liegt keine Maßnahme vor.');
      original = { action: row.status, subjectId: row.id };
    } else throw bad('invalid_subject', 'Dagegen kann man keinen Einspruch einlegen.');
    const aid = `ap-${randomUUID().slice(0, 8)}`;
    try {
      await transaction(db, async () => {
        await db.prepare('INSERT INTO moderation_appeals (id, subject_type, subject_id, appellant_id, original_action, original_actor, text, created_at) VALUES (?,?,?,?,?,?,?,?)')
          .run(aid, type, original.subjectId, u.id, original.action, await lastTeamActor(type, original.subjectId, original.action), text, now());
        if (type === 'activity') { const row = await events.getEvent(original.subjectId); await events.addHistory(row, 'appeal_filed', row.status, row.status, u, 'organizer', { reason: text.slice(0, 300) }); }
      });
    } catch (e) { if (isUniqueViolation(e, 'moderation_appeals')) throw conflict('appeal_open', 'Es gibt schon einen offenen Einspruch. Das Team entscheidet bald.'); throw e; }
    return { appeal: await appealDto(await db.prepare('SELECT * FROM moderation_appeals WHERE id = ?').get(aid)), message: 'Ihr Einspruch ist eingegangen. Eine andere Person im CIRUNO-Team prüft ihn.' };
  });

  on('GET', '/api/appeals', async ({ req, query }) => {
    const u = await requireUser(req);
    const type = query.get('subjectType'); const id = query.get('subjectId') || '';
    if (type === 'community') { const row = await communities.getRow(id); if (!row || await communities.rank(row.id, u.id) < communities.RANK.admin) throw new HttpError(404, 'not_found', 'Nicht gefunden.'); }
    else if (type === 'activity') { const row = await events.getEvent(id); if (!row || !await events.canManage(u, row)) throw new HttpError(404, 'not_found', 'Nicht gefunden.'); }
    else throw bad('invalid_subject', 'Unbekannt.');
    const sid = type === 'community' ? (await communities.getRow(id)).id : id;
    return { appeals: await Promise.all((await db.prepare('SELECT * FROM moderation_appeals WHERE subject_type = ? AND subject_id = ? ORDER BY created_at DESC, ins_seq DESC').all(type, sid)).map(async (a) => await appealDto(a))) };
  });

  on('GET', '/api/team/appeals', async ({ req, query }) => {
    const u = await requireTeam(req);
    const st = ['open', 'upheld', 'rejected'].includes(query.get('status')) ? query.get('status') : 'open';
    return { appeals: await Promise.all((await db.prepare('SELECT * FROM moderation_appeals WHERE status = ? ORDER BY created_at, ins_seq').all(st)).map(async (a) => ({ ...await appealDto(a, { forTeam: true }), mayDecide: a.original_actor !== u.id }))) };
  });

  on('POST', '/api/team/appeals/:id', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    const decision = body.decision; const reason = str(body.reason, 1000);
    if (!['uphold', 'reject'].includes(decision)) throw bad('invalid_decision', 'Bitte „stattgeben“ oder „ablehnen“ wählen.');
    if (reason.length < 10) throw bad('reason_required', 'Bitte begründen Sie die Entscheidung (mindestens 10 Zeichen).', { reason: 'Bitte begründen.' });
    return await transaction(db, async () => {
      const a = await db.prepare('SELECT * FROM moderation_appeals WHERE id = ?').get(params.id);
      if (!a) throw new HttpError(404, 'not_found', 'Diesen Einspruch gibt es nicht.');
      if (a.status !== 'open') throw conflict('closed', 'Über diesen Einspruch wurde schon entschieden.');
      // Vier-Augen-Prinzip: Wer die Maßnahme getroffen hat, entscheidet nicht über den Einspruch.
      if (a.original_actor && a.original_actor === u.id) throw forbidden('Über diesen Einspruch muss eine andere Person im Team entscheiden, weil Sie die Maßnahme getroffen haben.');
      const upheld = decision === 'uphold';
      await db.prepare('UPDATE moderation_appeals SET status = ?, decided_by = ?, decision = ?, decided_at = ? WHERE id = ?').run(upheld ? 'upheld' : 'rejected', u.id, reason, now(), a.id);
      if (a.subject_type === 'community') {
        if (upheld) await reinstateCommunity(u, a.subject_id, `Einspruch stattgegeben: ${reason}`);
        else await communities.log(a.subject_id, 'suspended', u, 'team', { detail: `Einspruch abgelehnt: ${reason}` });
      } else {
        const row = await events.getEvent(a.subject_id);
        if (row) {
          let to = row.status;
          if (upheld) {
            to = row.status === 'suspended' ? 'published' : row.status === 'rejected' ? 'changes_requested' : row.status;
            if (row.status === 'suspended' && deletions) await deletions.moderated('reinevent', row.id, 'team');
            await db.prepare('UPDATE activities SET status = ?, status_reason = ?, status_changed_at = ?, updated_at = ? WHERE id = ?').run(to, reason, now(), now(), row.id);
          }
          await events.addHistory(row, upheld ? 'appeal_upheld' : 'appeal_rejected', row.status, to, u, 'team', { reason });
        }
      }
      await notify([a.appellant_id], 'appeal', upheld ? 'Einspruch stattgegeben' : 'Einspruch abgelehnt', `Begründung des CIRUNO-Teams: ${reason}`, a.subject_type === 'community' ? `#/community/${(await communities.getRow(a.subject_id))?.slug}` : `#/veranstaltungen/verwalten/${a.subject_id}`);
      return { ok: true };
    });
  });

  // ---------- Überblick für das Dashboard ----------
  on('GET', '/api/team/moderation/summary', async ({ req }) => {
    await requireTeam(req);
    const one = async (sql, ...a) => (await db.prepare(sql).get(...a)).n;
    return {
      reportsOpen: await one("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'"),
      reportsInReview: await one("SELECT COUNT(*) AS n FROM reports WHERE status = 'in_review'"),
      reportsHigh: await one("SELECT COUNT(*) AS n FROM reports WHERE status IN ('open', 'in_review') AND reason IN ('safety', 'harassment', 'fraud')"),
      eventsToReview: await one("SELECT COUNT(*) AS n FROM activities WHERE kind <> 'group_offer' AND status IN ('submitted', 'in_review')"),
      appealsOpen: await one("SELECT COUNT(*) AS n FROM moderation_appeals WHERE status = 'open'"),
      communitiesSuspended: await one("SELECT COUNT(*) AS n FROM communities WHERE status = 'suspended'"),
    };
  });
}
