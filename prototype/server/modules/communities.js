// Modul Communities: Profil, Sichtbarkeit, Mitgliedschaften, Rollen, Beitrittsanfragen, Einladungen, Sperren,
// Ankündigungen, Verlauf, Meldungen und Aussetzen durch das CIRUNO-Team.
// Rechte: docs/architektur/02_ROLLEN_RECHTE_SICHERHEIT.md §2. Alle Prüfungen passieren hier auf dem Server.
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { splitRight } from './deletions.js';
import { transaction, isUniqueViolation } from '../db.js';
import { HttpError, bad, forbidden, conflict, str, limiter } from '../http.js';
import { contentFlags } from '../../src/data/content.js';
import { PHOTOS } from '../../src/data/seed.js';

export const CATEGORIES = ['sport', 'musik', 'kunst', 'natur', 'bildung', 'nachbarschaft', 'verein', 'spiele', 'gaming', 'kultur', 'engagement', 'sonstiges'];
export const VISIBILITY = ['public', 'private', 'hidden'];
export const JOIN_POLICY = ['open', 'request', 'invite'];
const RANK = { member: 1, editor: 2, moderator: 3, admin: 4, owner: 5 };
export const CREATION_RESTRICTED = 'Im geschlossenen Pilot gründen nur das CIRUNO-Team und vom Team freigegebene Organisationen Communities. Wenn Ihre Organisation eine Community betreiben möchte, wenden Sie sich an das CIRUNO-Team.';
export const ROLE_LABEL = { owner: 'Eigentümer/in', admin: 'Administration', moderator: 'Moderation', editor: 'Redaktion', member: 'Mitglied' };
export const POST_POLICY = ['members', 'editors', 'admins'];
export const COMMENT_POLICY = ['members', 'off'];
export const POST_REVIEW = ['none', 'new_members', 'all'];
const NEW_MEMBER_DAYS = 7;
const COVERS = new Set(Object.keys(PHOTOS));
const INVITE_DAYS_DEFAULT = 14;
const MAX_OWNED = 10;

const sha256 = (t) => createHash('sha256').update(t).digest('hex');

/** Kurzer, lesbarer Pfadname aus dem Namen; eindeutig durch Zufallsanhang bei Kollision */
function slugify(name) {
  const base = name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return base || 'community';
}

/** Eingaben für Anlegen und Bearbeiten prüfen. partial = nur übergebene Felder prüfen. */
export function validateCommunity(b, { partial = false } = {}) {
  const out = {}; const fields = {};
  const has = (k) => !partial || b[k] !== undefined;
  if (has('name')) {
    out.name = str(b.name, 60);
    if (out.name.length < 3) fields.name = 'Bitte geben Sie einen Namen mit mindestens 3 Zeichen ein.';
  }
  if (has('tagline')) out.tagline = str(b.tagline, 120);
  if (has('description')) {
    out.description = str(b.description, 2000);
    if (out.description.length < 20) fields.description = 'Bitte beschreiben Sie in mindestens einem Satz (20 Zeichen), worum es geht.';
  }
  if (has('category')) {
    out.category = CATEGORIES.includes(b.category) ? b.category : '';
    if (!out.category) fields.category = 'Bitte wählen Sie eine Kategorie.';
  }
  if (has('cover')) out.cover = COVERS.has(b.cover) ? b.cover : null;
  if (has('place')) out.place = str(b.place, 80);
  if (has('guidelines')) out.guidelines = str(b.guidelines, 2000);
  if (has('visibility')) { out.visibility = VISIBILITY.includes(b.visibility) ? b.visibility : ''; if (!out.visibility) fields.visibility = 'Bitte wählen Sie, wer die Community sehen kann.'; }
  if (has('joinPolicy')) { out.join_policy = JOIN_POLICY.includes(b.joinPolicy) ? b.joinPolicy : ''; if (!out.join_policy) fields.joinPolicy = 'Bitte wählen Sie, wie man beitritt.'; }
  // Veröffentlichungsrechte und Moderation (optional; ohne Angabe gelten die Voreinstellungen der Datenbank)
  if (b.postPolicy !== undefined) { out.post_policy = POST_POLICY.includes(b.postPolicy) ? b.postPolicy : ''; if (!out.post_policy) fields.postPolicy = 'Bitte wählen Sie, wer Beiträge veröffentlichen darf.'; }
  if (b.commentPolicy !== undefined) { out.comment_policy = COMMENT_POLICY.includes(b.commentPolicy) ? b.commentPolicy : ''; if (!out.comment_policy) fields.commentPolicy = 'Bitte wählen Sie, ob kommentiert werden darf.'; }
  if (b.postReview !== undefined) { out.post_review = POST_REVIEW.includes(b.postReview) ? b.postReview : ''; if (!out.post_review) fields.postReview = 'Bitte wählen Sie die Vorabprüfung.'; }
  for (const k of ['name', 'tagline', 'description', 'guidelines', 'place']) {
    const flags = out[k] ? contentFlags(out[k]) : [];
    if (flags.length && !fields[k]) fields[k] = `Bitte entfernen Sie ${flags.join(' und ')}. Das ist auf CIRUNO nicht erlaubt.`;
  }
  return { values: out, fields };
}

/** Sichtbarkeit und Beitrittsweg müssen zusammenpassen (gleiche Regel wie die CHECK-Bedingungen der Datenbank) */
function combinationError(visibility, joinPolicy) {
  if (visibility === 'hidden' && joinPolicy !== 'invite') return 'Eine versteckte Community kann man nur mit Einladung betreten.';
  if (visibility === 'private' && joinPolicy === 'open') return 'Bei einer privaten Community muss eine Anfrage oder Einladung nötig sein.';
  return null;
}

export function registerCommunities({ on, db, clock, requireUser, currentUser, requireTeam, ipOf, notify = () => {} }) {
  // Phase 22: wird nach dem Anlegen des Löschprotokolls gesetzt (api.js)
  let deletions = null;
  const RESTORED = 'Nach einer Wiederherstellung aus dem Protokoll übernommen (Begründung nicht mehr verfügbar).';
  function setDeletions(d) {
    deletions = d;
    d.onContent('commban', async (cid, e) => {
      if (!e.account || !await db.prepare('SELECT 1 AS x FROM users WHERE id = ?').get(e.account) || !await db.prepare('SELECT 1 AS x FROM communities WHERE id = ?').get(cid)) return false;
      await db.prepare('DELETE FROM community_members WHERE community_id = ? AND user_id = ?').run(cid, e.account);
      const r = await db.prepare('INSERT INTO community_bans (community_id, user_id, reason, banned_by, created_at) VALUES (?,?,?,?,?) ON CONFLICT (community_id, user_id) DO NOTHING').run(cid, e.account, RESTORED, null, e.at);
      if (r.changes) await log(cid, 'banned', null, 'system', { target: e.account, detail: RESTORED });
      return true;
    });
    // Phase 23: Rechteentzug (herabgestuft, entfernt, Verwaltung abgegeben) wiederherstellungsfest. Nur abwärts;
    // die Eigentümerrolle bleibt (jede Community hat genau eine – abgegeben wird sie nur per Übertragung).
    d.onContent('commrole', async (id, e) => {
      const { obj: cid, role } = splitRight(id);
      const m = await db.prepare('SELECT role FROM community_members WHERE community_id = ? AND user_id = ?').get(cid, e.account);
      if (!m || (role && RANK[m.role] <= RANK[role])) return false;
      if (m.role === 'owner') { console.error(JSON.stringify({ event: 'restore_right_kept', type: 'commrole', seq: e.seq, note: 'Eigentümerrolle bleibt' })); return false; }
      if (role) await db.prepare('UPDATE community_members SET role = ? WHERE community_id = ? AND user_id = ?').run(role, cid, e.account);
      else await db.prepare('DELETE FROM community_members WHERE community_id = ? AND user_id = ?').run(cid, e.account);
      await log(cid, role ? 'role_changed' : 'removed', null, 'system', { target: e.account, detail: RESTORED });
      return true;
    });
    d.onContent('communban', async (cid, e) => {
      const r = await db.prepare('DELETE FROM community_bans WHERE community_id = ? AND user_id = ?').run(cid, e.account);
      if (r.changes) await log(cid, 'ban_lifted', null, 'system', { target: e.account, detail: RESTORED });
      return true;
    });
  }
  const now = () => clock().toISOString();
  const createLimit = limiter(db, 'communities.createLimit', 5, 24 * 3600 * 1000, 'Sie haben heute schon mehrere Communities gegründet. Bitte versuchen Sie es morgen wieder.');
  const joinLimit = limiter(db, 'communities.joinLimit', 30, 3600 * 1000);
  const inviteTryLimit = limiter(db, 'communities.inviteTryLimit', 30, 3600 * 1000);

  // ---------- Lesen und Rechte ----------
  const getRow = async (id) => await db.prepare('SELECT * FROM communities WHERE id = ? OR slug = ?').get(id, id);
  const membership = async (cid, uid) => (uid ? await db.prepare('SELECT role, joined_at, muted_until, muted_reason FROM community_members WHERE community_id = ? AND user_id = ?').get(cid, uid) : null);
  // Empfänger von Benachrichtigungen (z. B. Beitrittsanfrage einer Person, die noch nicht Mitglied ist): Systemlesezugriff,
  // die Liste verlässt den Server nicht (Row-Level Security zeigt Außenstehenden sonst keine Mitglieder)
  const staffOf = async (cid, minRole) => (await db.asSystem(() => db.prepare('SELECT user_id, role FROM community_members WHERE community_id = ?').all(cid))).filter((r) => RANK[r.role] >= RANK[minRole]).map((r) => r.user_id);
  const isMuted = (m) => !!(m?.muted_until && m.muted_until > now());
  const isBanned = async (cid, uid) => !!await db.prepare('SELECT 1 FROM community_bans WHERE community_id = ? AND user_id = ?').get(cid, uid);
  // Nur die Anzahl (Zählfunktion): Mitglieder privater Communities bleiben für Außenstehende unsichtbar
  const memberCount = async (cid) => Number((await db.prepare('SELECT ciruno_community_member_count(?) AS n').get(cid)).n);
  const rankOf = (m) => (m ? RANK[m.role] : 0);

  /**
   * Zugriffskontext für eine Community. Unsichtbare (versteckt, nicht Mitglied) und ausgesetzte/archivierte (für Fremde)
   * Communities werden wie nicht vorhandene behandelt (404), damit nichts über ihre Existenz verraten wird.
   */
  async function access(req, idOrSlug, { forWrite = false } = {}) {
    const row = await getRow(idOrSlug);
    const user = await currentUser(req);
    const m = row && user ? await membership(row.id, user.id) : null;
    const team = user?.role === 'team';
    if (!row) throw new HttpError(404, 'not_found', 'Diese Community gibt es nicht oder sie ist nicht sichtbar.');
    const visible = row.visibility !== 'hidden' || m || team;
    const statusVisible = row.status === 'active' || m || team;
    if (!visible || !statusVisible) throw new HttpError(404, 'not_found', 'Diese Community gibt es nicht oder sie ist nicht sichtbar.');
    if (forWrite && row.status !== 'active') {
      throw conflict('not_active', row.status === 'archived' ? 'Die Community ist archiviert. Nur die Eigentümerin oder der Eigentümer kann sie wiederherstellen.' : 'Die Community ist vom CIRUNO-Team ausgesetzt.');
    }
    return { row, user, m, team, rank: rankOf(m), canSeeContent: row.visibility === 'public' || !!m || team };
  }
  function need(ctx, role, message) {
    if (!ctx.user) throw new HttpError(401, 'login_required', 'Bitte melden Sie sich zuerst an.');
    if (ctx.rank < RANK[role]) throw forbidden(message || `Dafür brauchen Sie die Rolle „${ROLE_LABEL[role]}“ in dieser Community.`);
  }

  async function log(cid, action, actor, actorRole, { target = null, detail = null } = {}) {
    await db.prepare('INSERT INTO community_log (community_id, action, actor_user_id, actor_role, target_user_id, detail, created_at) VALUES (?,?,?,?,?,?,?)')
      .run(cid, action, actor?.id || null, actorRole, target, detail ? String(detail).slice(0, 1000) : null, now());
  }

  /** Gemeinde für „lokal“: nur veröffentlichte, aktive Gemeinden; Angabe als Kennung (slug) */
  async function tenantFromSlug(slug, fields) {
    if (slug === undefined) return undefined;
    if (slug === null || slug === '') return null;
    const t = await db.prepare("SELECT id FROM tenants WHERE slug = ? AND publication = 'published' AND status = 'active'").get(String(slug).slice(0, 80));
    if (!t) { fields.tenant = 'Diese Gemeinde gibt es nicht oder sie ist noch nicht veröffentlicht.'; return undefined; }
    return t.id;
  }

  /** Darf die Person hier Beiträge veröffentlichen? Liefert null oder den Grund. */
  function postBlock(ctx, { announcement = false } = {}) {
    if (!ctx.user) return 'Bitte melden Sie sich an.';
    if (ctx.row.status !== 'active') return 'Die Community ist nicht aktiv.';
    if (!ctx.m) return 'Beiträge veröffentlichen nur Mitglieder.';
    if (isMuted(ctx.m)) return `Sie sind in dieser Community bis ${ctx.m.muted_until.slice(0, 10)} eingeschränkt und können nichts veröffentlichen.`;
    if (announcement) return ctx.rank >= RANK.admin ? null : 'Ankündigungen veröffentlichen Administration und Eigentümer/in.';
    const min = { members: 'member', editors: 'editor', admins: 'admin' }[ctx.row.post_policy];
    return ctx.rank >= RANK[min] ? null : (min === 'editor' ? 'Hier veröffentlichen nur Redaktion, Moderation und Administration.' : 'Hier veröffentlicht nur die Administration.');
  }
  function commentBlock(ctx) {
    if (!ctx.user) return 'Bitte melden Sie sich an.';
    if (ctx.row.status !== 'active') return 'Die Community ist nicht aktiv.';
    if (!ctx.m) return 'Kommentieren können nur Mitglieder.';
    if (isMuted(ctx.m)) return `Sie sind in dieser Community bis ${ctx.m.muted_until.slice(0, 10)} eingeschränkt.`;
    if (ctx.row.comment_policy === 'off') return 'In dieser Community sind Kommentare ausgeschaltet.';
    return null;
  }
  /** Muss der Beitrag vorab von der Moderation freigegeben werden? */
  function needsReview(ctx) {
    if (ctx.rank >= RANK.editor) return false;
    if (ctx.row.post_review === 'all') return true;
    if (ctx.row.post_review === 'new_members') return new Date(ctx.m.joined_at).getTime() > clock().getTime() - NEW_MEMBER_DAYS * 86400000;
    return false;
  }

  // ---------- Betreibende Organisation ----------
  // Wird vom Organisationsmodul gesetzt (es wird später registriert). Prüft, ob die Person für die Organisation
  // eine Community gründen darf, und liefert deren ID – sonst Fehler.
  let operatorCheck = () => { throw forbidden('Organisationen können noch keine Communities gründen.'); };
  /** Nur öffentlich sichtbare Organisationen werden als Betreiberin angezeigt */
  async function operatorOf(row) {
    if (!row.operator_provider_id) return null;
    const p = await db.prepare("SELECT slug, name, kind FROM providers WHERE id = ? AND publication = 'published' AND status = 'active' AND verified = 1").get(row.operator_provider_id);
    return p ? { slug: p.slug, name: p.name } : null;
  }

  /** Art der Community für die Darstellung: offiziell (Gemeinde), Verein, Unternehmen, Schule/Einrichtung oder Interessen */
  async function typeOf(row) {
    if (row.official_tenant_id) return 'official';
    const kind = row.operator_provider_id ? (await db.prepare('SELECT kind FROM providers WHERE id = ?').get(row.operator_provider_id))?.kind : null;
    if (!kind) return 'interest';
    if (kind === 'Verein' || kind === 'Initiative') return 'club';
    if (kind === 'Unternehmen' || kind === 'Einzelhandel') return 'business';
    if (kind === 'Schule') return 'school';
    return 'institution';
  }

  // ---------- Antworten (nur freigegebene Felder) ----------
  async function dto(row, ctx) {
    const base = {
      id: row.id, slug: row.slug, name: row.name, tagline: row.tagline, description: row.description, category: row.category, cover: row.cover,
      place: row.place, visibility: row.visibility, joinPolicy: row.join_policy, guidelines: row.guidelines, status: row.status,
      memberCount: await memberCount(row.id), createdAt: row.created_at, tenant: row.tenant_id ? await db.prepare('SELECT id, name FROM tenants WHERE id = ?').get(row.tenant_id) : null,
      operator: await operatorOf(row),
      avatarUrl: row.avatar_media_id ? `/api/media/${row.avatar_media_id}` : null, coverUrl: row.cover_media_id ? `/api/media/${row.cover_media_id}` : null,
      official: row.official_tenant_id ? await db.prepare('SELECT slug, name FROM tenants WHERE id = ?').get(row.official_tenant_id) || null : null,
      type: await typeOf(row),
      postPolicy: row.post_policy, commentPolicy: row.comment_policy, postReview: row.post_review,
    };
    if (!ctx) return base;
    const pending = ctx.user ? await db.prepare("SELECT id FROM community_join_requests WHERE community_id = ? AND user_id = ? AND status = 'pending'").get(row.id, ctx.user.id) : null;
    const owner = await db.prepare("SELECT p.display_name FROM community_members m JOIN user_profiles p ON p.user_id = m.user_id WHERE m.community_id = ? AND m.role = 'owner'").get(row.id);
    return {
      ...base,
      statusReason: ctx.rank >= RANK.admin || ctx.team ? row.status_reason : null,
      owner: owner?.display_name || null,
      me: {
        role: ctx.m?.role || null, roleLabel: ctx.m ? ROLE_LABEL[ctx.m.role] : null, pendingRequest: !!pending, banned: ctx.user ? await isBanned(row.id, ctx.user.id) : false,
        can: {
          seeContent: ctx.canSeeContent, seeMembers: !!ctx.m || false,
          join: !!ctx.user && !ctx.m && row.status === 'active' && row.join_policy === 'open',
          request: !!ctx.user && !ctx.m && !pending && row.status === 'active' && row.join_policy === 'request',
          moderate: ctx.rank >= RANK.moderator, manage: ctx.rank >= RANK.admin, own: ctx.rank >= RANK.owner,
          post: !postBlock(ctx), announce: !postBlock(ctx, { announcement: true }), comment: !commentBlock(ctx),
          postBlockedReason: ctx.m ? postBlock(ctx) : null, reviewed: ctx.m ? needsReview(ctx) : false,
        },
        mutedUntil: isMuted(ctx.m) ? ctx.m.muted_until : null,
      },
    };
  }
  const announcementDto = (a) => ({ id: a.id, title: a.title, body: a.body, pinned: !!a.pinned, createdAt: a.created_at, author: a.author_name || null });

  let eventSource = () => [];
  let onOperatedCreated = () => {};
  async function eventsOf(cid, userId) {
    // Nur öffentlich sichtbare Aktivitäten (gleiche Regel wie in der Suche); interne Felder werden nicht ausgegeben.
    // Gruppenangebote (regelmäßig) und Veranstaltungen (einmalig, aus dem Modul events) getrennt ausgeben
    const offers = (await db.prepare("SELECT id, title, rule_freq, rule_time, rule_first, details FROM activities WHERE community_id = ? AND kind = 'group_offer' AND status = 'published' ORDER BY rule_first").all(cid))
      .map((a) => { const d = JSON.parse(a.details); return { id: a.id, title: a.title, time: a.rule_time, recurringLabel: d.recurringLabel || '', place: d.place?.name || '', photo: d.photo || null }; });
    return { offers, events: await eventSource(cid, userId) };
  }

  // ---------- Entdecken ----------
  on('GET', '/api/communities', async ({ req, query }) => {
    const user = await currentUser(req);
    const q = (query.get('q') || '').trim().toLowerCase().slice(0, 60);
    const cat = query.get('category');
    // Gelistet werden nur öffentliche und private (Profil sichtbar), nie versteckte, nie ausgesetzte/archivierte
    let rows = await db.prepare("SELECT * FROM communities WHERE status = 'active' AND visibility IN ('public', 'private') ORDER BY name").all();
    if (cat && CATEGORIES.includes(cat)) rows = rows.filter((r) => r.category === cat);
    if (q) rows = rows.filter((r) => `${r.name} ${r.tagline} ${r.description} ${r.place}`.toLowerCase().includes(q));
    const mine = user ? await db.prepare(`SELECT c.*, m.role AS my_role FROM community_members m JOIN communities c ON c.id = m.community_id
      WHERE m.user_id = ? ORDER BY c.status = 'active' DESC, c.name`).all(user.id) : [];
    return {
      communities: await Promise.all(rows.map(async (r) => await dto(r))),
      mine: await Promise.all(mine.map(async (r) => ({ ...await dto(r), myRole: r.my_role, myRoleLabel: ROLE_LABEL[r.my_role] }))),
      categories: CATEGORIES,
    };
  });

  on('GET', '/api/communities/:id', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    const c = await dto(ctx.row, ctx);
    if (ctx.canSeeContent) {
      c.announcements = (await db.prepare(`SELECT a.*, p.display_name AS author_name FROM community_posts a LEFT JOIN user_profiles p ON p.user_id = a.author_id
        WHERE a.community_id = ? AND a.kind = 'announcement' AND a.status = 'published' ORDER BY a.pinned DESC, a.created_at DESC LIMIT 20`).all(ctx.row.id)).map(announcementDto);
      const ev = await eventsOf(ctx.row.id, ctx.user?.id);
      c.events = ev.offers; c.communityEvents = ev.events;
    }
    return { community: c };
  });

  // ---------- Anlegen, Bearbeiten, Archivieren ----------
  on('POST', '/api/communities', async ({ req, body }) => {
    const u = await requireUser(req);
    await createLimit(u.id);
    const { values, fields } = validateCommunity(body);
    const combo = !fields.visibility && !fields.joinPolicy && combinationError(values.visibility, values.join_policy);
    if (combo) fields.joinPolicy = combo;
    const tenantId = await tenantFromSlug(body.tenant, fields) ?? null;
    if (Object.keys(fields).length) throw bad('invalid_community', 'Bitte prüfen Sie Ihre Angaben.', fields);
    // Für eine Organisation gründen: Rechte prüft das Organisationsmodul (Verwaltung + Freigabe). Die Person
    // wird Eigentümer/in der Community wie sonst auch; die Organisation steht nur als Betreiberin dabei.
    const operatorId = body.operator ? await operatorCheck(u, String(body.operator).slice(0, 80)) : null;
    // Phase 23 (geschlossener Pilot): ohne freigegebene Organisation gründet nur das CIRUNO-Team (Datenbank: Migration 023)
    if (!operatorId && u.role !== 'team') throw forbidden(CREATION_RESTRICTED);
    const owned = (await db.prepare("SELECT COUNT(*) AS n FROM community_members m JOIN communities c ON c.id = m.community_id WHERE m.user_id = ? AND m.role = 'owner' AND c.status = 'active'").get(u.id)).n;
    if (owned >= MAX_OWNED) throw conflict('too_many_communities', `Sie können höchstens ${MAX_OWNED} aktive Communities besitzen.`);
    const id = `c-${randomUUID().slice(0, 8)}`; const ts = now();
    let slug = slugify(values.name);
    if (await db.prepare('SELECT 1 FROM communities WHERE slug = ?').get(slug)) slug = `${slug}-${randomBytes(2).toString('hex')}`;
    await transaction(db, async () => {
      await db.prepare(`INSERT INTO communities (id, slug, tenant_id, name, tagline, description, category, cover, visibility, join_policy, guidelines, place, created_by, created_at, updated_at, operator_provider_id)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, slug, tenantId, values.name, values.tagline || '', values.description, values.category, values.cover ?? null,
        values.visibility, values.join_policy, values.guidelines || '', values.place || '', u.id, ts, ts, operatorId);
      await db.prepare("INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES (?,?, 'owner', ?)").run(id, u.id, ts);
      await log(id, 'created', u, 'owner', { detail: operatorId ? `Für ${(await db.prepare('SELECT name FROM providers WHERE id = ?').get(operatorId)).name}` : null });
      if (operatorId) await onOperatedCreated(operatorId, u, values.name, slug);
      const settings = ['post_policy', 'comment_policy', 'post_review'].filter((k) => values[k]);
      if (settings.length) await db.prepare(`UPDATE communities SET ${settings.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...settings.map((k) => values[k]), id);
    });
    return { community: await dto(await getRow(id), { ...await access(req, id) }) };
  });

  on('PATCH', '/api/communities/:id', async ({ req, params, body }) => {
    const ctx = await access(req, params.id, { forWrite: true });
    need(ctx, 'admin');
    const { values, fields } = validateCommunity(body, { partial: true });
    const vis = values.visibility ?? ctx.row.visibility; const jp = values.join_policy ?? ctx.row.join_policy;
    const combo = !fields.visibility && !fields.joinPolicy && combinationError(vis, jp);
    if (combo) fields.joinPolicy = combo;
    // Die Gemeinde einer offiziellen Gemeinde-Community ist fest
    if (body.tenant !== undefined && !ctx.row.official_tenant_id) { const t = await tenantFromSlug(body.tenant, fields); if (t !== undefined) values.tenant_id = t; }
    if (ctx.row.official_tenant_id && values.visibility && values.visibility !== 'public') fields.visibility = 'Offizielle Gemeinde-Communities sind immer öffentlich.';
    if (Object.keys(fields).length) throw bad('invalid_community', 'Bitte prüfen Sie Ihre Angaben.', fields);
    const keys = Object.keys(values);
    if (!keys.length) return { community: await dto(ctx.row, ctx) };
    await transaction(db, async () => {
      await db.prepare(`UPDATE communities SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => values[k]), now(), ctx.row.id);
      const changed = keys.filter((k) => values[k] !== ctx.row[k]);
      if (changed.length) await log(ctx.row.id, 'settings_changed', ctx.user, ctx.m.role, { detail: changed.join(', ') });
      // Wird die Community geschlossen, werden offene Anfragen nicht stillschweigend fallen gelassen: sie bleiben bestehen und sind weiter entscheidbar.
    });
    const fresh = await access(req, ctx.row.id);
    return { community: await dto(fresh.row, fresh) };
  });

  on('POST', '/api/communities/:id/archive', async ({ req, params, body }) => {
    const ctx = await access(req, params.id, { forWrite: true });
    need(ctx, 'owner', 'Nur die Eigentümerin oder der Eigentümer kann die Community archivieren.');
    await transaction(db, async () => {
      await db.prepare("UPDATE communities SET status = 'archived', status_reason = ?, updated_at = ? WHERE id = ?").run(str(body.reason, 300) || null, now(), ctx.row.id);
      await db.prepare("UPDATE community_invites SET revoked_at = ? WHERE community_id = ? AND revoked_at IS NULL").run(now(), ctx.row.id);
      await db.prepare("UPDATE community_join_requests SET status = 'declined', decided_by = ?, decided_at = ? WHERE community_id = ? AND status = 'pending'").run(ctx.user.id, now(), ctx.row.id);
      await log(ctx.row.id, 'archived', ctx.user, 'owner', { detail: str(body.reason, 300) || null });
    });
    return { ok: true, status: 'archived' };
  });

  on('POST', '/api/communities/:id/restore', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    need(ctx, 'owner', 'Nur die Eigentümerin oder der Eigentümer kann die Community wiederherstellen.');
    if (ctx.row.status !== 'archived') throw conflict('invalid_state', 'Die Community ist nicht archiviert.');
    await db.prepare("UPDATE communities SET status = 'active', status_reason = NULL, updated_at = ? WHERE id = ?").run(now(), ctx.row.id);
    await log(ctx.row.id, 'restored', ctx.user, 'owner');
    return { ok: true, status: 'active' };
  });

  // ---------- Beitreten, Anfragen, Austreten ----------
  async function addMember(cid, uid, actor, actorRole, action) {
    await db.prepare("INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES (?,?, 'member', ?)").run(cid, uid, now());
    await log(cid, action, actor, actorRole, { target: uid });
  }
  async function guardJoin(ctx) {
    if (ctx.m) throw conflict('already_member', 'Sie sind schon Mitglied.');
    if (await isBanned(ctx.row.id, ctx.user.id)) throw forbidden('Sie können dieser Community nicht beitreten.');
  }

  on('POST', '/api/communities/:id/join', async ({ req, params, body }) => {
    const u = await requireUser(req);
    await joinLimit(u.id);
    return await transaction(db, async () => {
      const ctx = await access(req, params.id, { forWrite: true });
      await guardJoin(ctx);
      if (ctx.row.join_policy === 'open') { await addMember(ctx.row.id, u.id, u, 'member', 'joined'); return { status: 'member' }; }
      if (ctx.row.join_policy === 'request') {
        if (await db.prepare("SELECT 1 FROM community_join_requests WHERE community_id = ? AND user_id = ? AND status = 'pending'").get(ctx.row.id, u.id)) throw conflict('already_requested', 'Ihre Anfrage liegt bereits vor.');
        const message = str(body.message, 500);
        const flags = contentFlags(message);
        if (flags.length) throw bad('invalid_message', 'Bitte prüfen Sie Ihre Nachricht.', { message: `Bitte entfernen Sie ${flags.join(' und ')}.` });
        await db.prepare('INSERT INTO community_join_requests (id, community_id, user_id, message, created_at) VALUES (?,?,?,?,?)').run(`r-${randomUUID().slice(0, 8)}`, ctx.row.id, u.id, message, now());
        await log(ctx.row.id, 'join_requested', u, 'none', { target: u.id });
        await notify(await staffOf(ctx.row.id, 'moderator'), 'community', `Beitrittsanfrage: ${ctx.row.name}`, 'Eine Person möchte der Community beitreten. Sie entscheiden in der Verwaltung.', `#/community/${ctx.row.slug}?tab=verwaltung`);
        return { status: 'requested' };
      }
      throw forbidden('Dieser Community kann man nur mit einer Einladung beitreten.');
    });
  });

  on('POST', '/api/communities/:id/request/withdraw', async ({ req, params }) => {
    const u = await requireUser(req);
    const ctx = await access(req, params.id);
    const r = await db.prepare("UPDATE community_join_requests SET status = 'withdrawn', decided_at = ? WHERE community_id = ? AND user_id = ? AND status = 'pending'").run(now(), ctx.row.id, u.id);
    if (!r.changes) throw new HttpError(404, 'not_found', 'Es liegt keine offene Anfrage vor.');
    return { ok: true };
  });

  on('POST', '/api/communities/:id/leave', async ({ req, params }) => {
    const u = await requireUser(req);
    return await transaction(db, async () => {
      const ctx = await access(req, params.id);
      if (!ctx.m) throw conflict('not_member', 'Sie sind kein Mitglied.');
      if (ctx.m.role === 'owner') throw conflict('owner_cannot_leave', 'Bitte übertragen Sie zuerst das Eigentum an eine andere Person oder archivieren Sie die Community.');
      // Phase 23: Wer mit Verwaltungs- oder Moderationsrechten austritt, bekommt sie durch eine alte Sicherung nicht zurück
      // (einfache Mitglieder nicht protokolliert: Datensparsamkeit, kein Rechteverlust)
      if (deletions && RANK[ctx.m.role] >= RANK.editor) await deletions.moderated('commrole', `${ctx.row.id}.none`, 'self', u.id);
      await db.prepare('DELETE FROM community_members WHERE community_id = ? AND user_id = ?').run(ctx.row.id, u.id);
      await log(ctx.row.id, 'left', u, ctx.m.role, { target: u.id });
      return { ok: true };
    });
  });

  // ---------- Mitglieder und Anfragen (nur Mitglieder bzw. Moderation) ----------
  on('GET', '/api/communities/:id/members', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    if (!ctx.m) throw forbidden('Die Mitgliederliste sehen nur Mitglieder.');
    // Nur Anzeigename und Rolle. Keine Kontaktangaben, keine Konto-IDs anderer an einfache Mitglieder.
    const rows = await db.prepare(`SELECT m.user_id, m.role, m.joined_at, m.muted_until, p.display_name, p.username FROM community_members m JOIN user_profiles p ON p.user_id = m.user_id
      WHERE m.community_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'moderator' THEN 2 WHEN 'editor' THEN 3 ELSE 4 END, p.display_name`).all(ctx.row.id);
    const showIds = ctx.rank >= RANK.moderator;
    const members = rows.map((r) => ({ ...(showIds ? { userId: r.user_id } : {}), name: r.display_name, username: r.username, role: r.role, roleLabel: ROLE_LABEL[r.role], joinedAt: r.joined_at, me: r.user_id === ctx.user.id,
      ...(showIds && r.muted_until && r.muted_until > now() ? { mutedUntil: r.muted_until } : {}) }));
    const out = { members };
    if (ctx.rank >= RANK.moderator) {
      out.requests = (await db.prepare(`SELECT r.id, r.message, r.created_at, p.display_name FROM community_join_requests r JOIN user_profiles p ON p.user_id = r.user_id
        WHERE r.community_id = ? AND r.status = 'pending' ORDER BY r.created_at, r.ins_seq`).all(ctx.row.id)).map((r) => ({ id: r.id, name: r.display_name, message: r.message, createdAt: r.created_at }));
      out.bans = (await db.prepare(`SELECT b.user_id, b.reason, b.created_at, p.display_name FROM community_bans b JOIN user_profiles p ON p.user_id = b.user_id WHERE b.community_id = ? ORDER BY b.created_at DESC, b.ins_seq DESC`)
        .all(ctx.row.id)).map((b) => ({ userId: b.user_id, name: b.display_name, reason: b.reason, createdAt: b.created_at }));
    }
    return out;
  });

  on('POST', '/api/communities/:id/requests/:rid', async ({ req, params, body }) => {
    const decision = body.decision;
    if (!['approve', 'decline'].includes(decision)) throw bad('invalid_decision', 'Bitte annehmen oder ablehnen.');
    return await transaction(db, async () => {
      const ctx = await access(req, params.id, { forWrite: true });
      need(ctx, 'moderator');
      const r = await db.prepare("SELECT * FROM community_join_requests WHERE id = ? AND community_id = ?").get(params.rid, ctx.row.id);
      if (!r) throw new HttpError(404, 'not_found', 'Diese Anfrage gibt es nicht.');
      if (r.status !== 'pending') throw conflict('already_decided', 'Über diese Anfrage wurde schon entschieden.');
      await db.prepare('UPDATE community_join_requests SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?').run(decision === 'approve' ? 'approved' : 'declined', ctx.user.id, now(), r.id);
      if (decision === 'approve') {
        if (await isBanned(ctx.row.id, r.user_id)) throw conflict('banned', 'Diese Person ist gesperrt. Heben Sie zuerst die Sperre auf.');
        if (!await membership(ctx.row.id, r.user_id)) await addMember(ctx.row.id, r.user_id, ctx.user, ctx.m.role, 'request_approved');
        await notify([r.user_id], 'community', `Willkommen: ${ctx.row.name}`, 'Ihre Beitrittsanfrage wurde angenommen. Sie sind jetzt Mitglied.', `#/community/${ctx.row.slug}`);
      } else {
        await log(ctx.row.id, 'request_declined', ctx.user, ctx.m.role, { target: r.user_id });
        await notify([r.user_id], 'community', `Anfrage abgelehnt: ${ctx.row.name}`, 'Ihre Beitrittsanfrage wurde nicht angenommen.', `#/community/${ctx.row.slug}`);
      }
      return { ok: true };
    });
  });

  /** Ziel-Mitglied laden und prüfen, ob die handelnde Person es verwalten darf (nur niedrigere Rollen, nie sich selbst) */
  async function targetMember(ctx, userId) {
    const t = await membership(ctx.row.id, userId);
    if (!t) throw new HttpError(404, 'not_found', 'Diese Person ist kein Mitglied.');
    if (userId === ctx.user.id) throw conflict('self', 'Das können Sie für sich selbst nicht tun.');
    if (RANK[t.role] >= ctx.rank) throw forbidden('Sie können nur Mitglieder mit einer niedrigeren Rolle verwalten.');
    return t;
  }

  on('POST', '/api/communities/:id/members/:uid/role', async ({ req, params, body }) => {
    const role = body.role;
    if (!['admin', 'moderator', 'editor', 'member'].includes(role)) throw bad('invalid_role', 'Diese Rolle gibt es nicht.');
    return await transaction(db, async () => {
      const ctx = await access(req, params.id, { forWrite: true });
      need(ctx, 'admin');
      const t = await targetMember(ctx, params.uid);
      // Administration darf höchstens Moderation vergeben; nur Eigentümer/in ernennt Administration
      if (RANK[role] >= ctx.rank) throw forbidden('Diese Rolle können Sie nicht vergeben.');
      if (deletions && RANK[role] < RANK[t.role]) await deletions.moderated('commrole', `${ctx.row.id}.${role}`, ctx.m.role, params.uid);
      await db.prepare('UPDATE community_members SET role = ? WHERE community_id = ? AND user_id = ?').run(role, ctx.row.id, params.uid);
      await log(ctx.row.id, 'role_changed', ctx.user, ctx.m.role, { target: params.uid, detail: `${t.role} → ${role}` });
      if (t.role !== role) await notify([params.uid], 'community', `Neue Rolle: ${ctx.row.name}`, `Ihre Rolle ist jetzt „${ROLE_LABEL[role]}“.`, `#/community/${ctx.row.slug}`);
      return { ok: true, role, roleLabel: ROLE_LABEL[role] };
    });
  });

  on('POST', '/api/communities/:id/members/:uid/remove', async ({ req, params, body }) => {
    const ban = body.ban === true;
    const reason = str(body.reason, 500);
    if (ban && reason.length < 10) throw bad('reason_required', 'Bitte begründen Sie die Sperre (mindestens 10 Zeichen).', { reason: 'Bitte begründen Sie die Sperre.' });
    return await transaction(db, async () => {
      const ctx = await access(req, params.id, { forWrite: true });
      need(ctx, 'moderator');
      const t = await targetMember(ctx, params.uid);
      // Phase 22: Sperre wiederherstellungsfest (Eintrag mit der pseudonymen Konto-ID der gesperrten Person, ohne Begründung)
      if (ban && deletions) await deletions.moderated('commban', ctx.row.id, ctx.m.role, params.uid);
      else if (deletions) await deletions.moderated('commrole', `${ctx.row.id}.none`, ctx.m.role, params.uid); // Phase 23: Entfernen
      await db.prepare('DELETE FROM community_members WHERE community_id = ? AND user_id = ?').run(ctx.row.id, params.uid);
      if (ban) await db.prepare('INSERT INTO community_bans (community_id, user_id, reason, banned_by, created_at) VALUES (?,?,?,?,?) ON CONFLICT (community_id, user_id) DO UPDATE SET reason = excluded.reason, banned_by = excluded.banned_by, created_at = excluded.created_at').run(ctx.row.id, params.uid, reason, ctx.user.id, now());
      await log(ctx.row.id, ban ? 'banned' : 'removed', ctx.user, ctx.m.role, { target: params.uid, detail: reason || `Rolle: ${t.role}` });
      await notify([params.uid], 'moderation', `${ban ? 'Gesperrt' : 'Entfernt'}: ${ctx.row.name}`, `Die Moderation hat Sie aus der Community ${ban ? 'entfernt und gesperrt' : 'entfernt'}.${reason ? `\nBegründung: ${reason}` : ''}`, null);
      return { ok: true };
    });
  });

  on('POST', '/api/communities/:id/bans/:uid/lift', async ({ req, params }) => {
    return await transaction(db, async () => {
      const ctx = await access(req, params.id, { forWrite: true });
      need(ctx, 'admin');
      if (!await db.prepare('SELECT 1 AS x FROM community_bans WHERE community_id = ? AND user_id = ? FOR UPDATE').get(ctx.row.id, params.uid)) throw new HttpError(404, 'not_found', 'Diese Sperre gibt es nicht.');
      if (deletions) await deletions.moderated('communban', ctx.row.id, ctx.m.role, params.uid);
      await db.prepare('DELETE FROM community_bans WHERE community_id = ? AND user_id = ?').run(ctx.row.id, params.uid);
      await log(ctx.row.id, 'ban_lifted', ctx.user, ctx.m.role, { target: params.uid });
      return { ok: true };
    });
  });

  // Einschränken: für eine begrenzte Zeit keine Beiträge und Kommentare (Moderation, nur niedrigere Rollen)
  on('POST', '/api/communities/:id/members/:uid/mute', async ({ req, params, body }) => {
    const days = Number(body.days);
    const reason = str(body.reason, 500);
    if (![1, 3, 7, 14, 30].includes(days)) throw bad('invalid_days', 'Bitte wählen Sie 1, 3, 7, 14 oder 30 Tage.', { days: 'Bitte wählen Sie eine Dauer.' });
    if (reason.length < 10) throw bad('reason_required', 'Bitte begründen Sie die Einschränkung (mindestens 10 Zeichen).', { reason: 'Bitte begründen.' });
    return await transaction(db, async () => {
      const ctx = await access(req, params.id, { forWrite: true });
      need(ctx, 'moderator');
      await targetMember(ctx, params.uid);
      const until = new Date(clock().getTime() + days * 86400000).toISOString();
      await db.prepare('UPDATE community_members SET muted_until = ?, muted_reason = ? WHERE community_id = ? AND user_id = ?').run(until, reason, ctx.row.id, params.uid);
      await log(ctx.row.id, 'muted', ctx.user, ctx.m.role, { target: params.uid, detail: `${days} Tage: ${reason}` });
      await notify([params.uid], 'moderation', `Eingeschränkt: ${ctx.row.name}`, `Sie können ${days} ${days === 1 ? 'Tag' : 'Tage'} lang keine Beiträge und Kommentare veröffentlichen.\nBegründung: ${reason}`, `#/community/${ctx.row.slug}`);
      return { ok: true, mutedUntil: until };
    });
  });
  on('POST', '/api/communities/:id/members/:uid/unmute', async ({ req, params }) => {
    return await transaction(db, async () => {
      const ctx = await access(req, params.id, { forWrite: true });
      need(ctx, 'moderator');
      await targetMember(ctx, params.uid);
      const r = await db.prepare('UPDATE community_members SET muted_until = NULL, muted_reason = NULL WHERE community_id = ? AND user_id = ? AND muted_until IS NOT NULL').run(ctx.row.id, params.uid);
      if (!r.changes) throw conflict('not_muted', 'Diese Person ist nicht eingeschränkt.');
      await log(ctx.row.id, 'unmuted', ctx.user, ctx.m.role, { target: params.uid });
      return { ok: true };
    });
  });

  on('POST', '/api/communities/:id/transfer', async ({ req, params, body }) => {
    const to = str(body.userId, 60);
    return await transaction(db, async () => {
      const ctx = await access(req, params.id, { forWrite: true });
      need(ctx, 'owner', 'Nur die Eigentümerin oder der Eigentümer kann das Eigentum übertragen.');
      const t = await membership(ctx.row.id, to);
      if (!t || to === ctx.user.id) throw bad('invalid_member', 'Bitte wählen Sie ein anderes Mitglied.');
      if (body.confirm !== true) throw bad('confirm_required', 'Bitte bestätigen Sie die Übertragung.');
      // Reihenfolge wegen des eindeutigen Eigentümer-Index: erst abgeben, dann übertragen
      if (deletions) await deletions.moderated('commrole', `${ctx.row.id}.admin`, 'owner', ctx.user.id);
      await db.prepare("UPDATE community_members SET role = 'admin' WHERE community_id = ? AND user_id = ?").run(ctx.row.id, ctx.user.id);
      await db.prepare("UPDATE community_members SET role = 'owner' WHERE community_id = ? AND user_id = ?").run(ctx.row.id, to);
      await log(ctx.row.id, 'ownership_transferred', ctx.user, 'owner', { target: to });
      return { ok: true };
    });
  });

  // ---------- Einladungen ----------
  on('GET', '/api/communities/:id/invites', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    need(ctx, 'admin');
    const rows = await db.prepare('SELECT * FROM community_invites WHERE community_id = ? ORDER BY created_at DESC, ins_seq DESC LIMIT 50').all(ctx.row.id);
    const ts = now();
    const pname = async (uid) => (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || 'gelöschtes Konto';
    return { invites: await Promise.all(rows.map(async (i) => ({ id: i.id, label: i.label, uses: i.uses, maxUses: i.max_uses, expiresAt: i.expires_at, createdAt: i.created_at,
      active: !i.revoked_at && !i.declined_at && i.expires_at > ts && (i.max_uses === null || i.uses < i.max_uses), revoked: !!i.revoked_at,
      direct: !!i.invited_user_id, invitee: i.invited_user_id ? await pname(i.invited_user_id) : null, declined: !!i.declined_at }))) };
  });

  on('POST', '/api/communities/:id/invites', async ({ req, params, body }) => {
    const ctx = await access(req, params.id, { forWrite: true });
    need(ctx, 'admin');
    const days = Number.isInteger(body.days) && body.days >= 1 && body.days <= 30 ? body.days : INVITE_DAYS_DEFAULT;
    const maxUses = body.maxUses === null || body.maxUses === undefined ? null : Number(body.maxUses);
    if (maxUses !== null && !(Number.isInteger(maxUses) && maxUses >= 1 && maxUses <= 500)) throw bad('invalid_invite', 'Bitte eine Zahl zwischen 1 und 500.', { maxUses: 'Bitte eine Zahl zwischen 1 und 500.' });
    const token = randomBytes(32).toString('base64url');
    const id = `i-${randomUUID().slice(0, 8)}`;
    const expires = new Date(clock().getTime() + days * 86400000).toISOString();
    await db.prepare('INSERT INTO community_invites (id, community_id, token_hash, label, max_uses, expires_at, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, ctx.row.id, sha256(token), str(body.label, 60), maxUses, expires, ctx.user.id, now());
    await log(ctx.row.id, 'invite_created', ctx.user, ctx.m.role, { detail: `${days} Tage${maxUses ? `, max. ${maxUses}` : ''}` });
    // Das Token wird genau einmal ausgegeben und nur als Hash gespeichert.
    return { invite: { id, token, expiresAt: expires, maxUses } };
  });

  on('POST', '/api/communities/:id/invites/:iid/revoke', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    need(ctx, 'admin');
    const r = await db.prepare('UPDATE community_invites SET revoked_at = ? WHERE id = ? AND community_id = ? AND revoked_at IS NULL').run(now(), params.iid, ctx.row.id);
    if (!r.changes) throw new HttpError(404, 'not_found', 'Diese Einladung gibt es nicht oder sie ist schon widerrufen.');
    await log(ctx.row.id, 'invite_revoked', ctx.user, ctx.m.role);
    return { ok: true };
  });

  async function inviteByToken(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    // Suche über den Prüfwert (Besitz des Links ist die Berechtigung), danach Freigabe nur dieser Community und Einladung
    // für die laufende Transaktion – auch versteckte Communities sind so per Link erreichbar (Row-Level Security, Migration 012)
    const i = await db.asSystem(() => db.prepare('SELECT * FROM community_invites WHERE token_hash = ? AND invited_user_id IS NULL').get(sha256(token)));
    if (!i) return null;
    await db.grant('community', i.community_id); await db.grant('community_invite', i.id);
    const c = await db.prepare('SELECT * FROM communities WHERE id = ?').get(i.community_id);
    const valid = !i.revoked_at && i.expires_at > now() && (i.max_uses === null || i.uses < i.max_uses) && c.status === 'active';
    return { i, c, valid };
  }

  // Vorschau einer Einladung: zeigt nur Name, Kurzbeschreibung und Mitgliederzahl, auch für versteckte Communities
  on('GET', '/api/invites/:token', async ({ req, params }) => {
    await inviteTryLimit(ipOf(req));
    const r = await inviteByToken(params.token);
    if (!r) throw new HttpError(404, 'not_found', 'Diese Einladung gibt es nicht.');
    if (!r.valid) throw new HttpError(410, 'invite_expired', 'Diese Einladung ist abgelaufen oder wurde zurückgezogen. Bitten Sie um eine neue.');
    const user = await currentUser(req);
    return { community: { slug: r.c.slug, name: r.c.name, tagline: r.c.tagline, category: r.c.category, cover: r.c.cover, memberCount: await memberCount(r.c.id), visibility: r.c.visibility },
      alreadyMember: !!(user && await membership(r.c.id, user.id)) };
  });

  on('POST', '/api/invites/:token/accept', async ({ req, params }) => {
    const u = await requireUser(req);
    await inviteTryLimit(ipOf(req));
    return await transaction(db, async () => {
      const r = await inviteByToken(params.token);
      if (!r) throw new HttpError(404, 'not_found', 'Diese Einladung gibt es nicht.');
      if (!r.valid) throw new HttpError(410, 'invite_expired', 'Diese Einladung ist abgelaufen oder wurde zurückgezogen. Bitten Sie um eine neue.');
      if (await membership(r.c.id, u.id)) return { status: 'member', slug: r.c.slug };
      if (await isBanned(r.c.id, u.id)) throw forbidden('Sie können dieser Community nicht beitreten.');
      await db.prepare('UPDATE community_invites SET uses = uses + 1 WHERE id = ?').run(r.i.id);
      await addMember(r.c.id, u.id, u, 'member', 'joined_by_invite');
      return { status: 'member', slug: r.c.slug };
    });
  });

  // ---------- Direkte Einladungen an Personen, die man über CIRUNO schon kennt ----------
  // Datensparsam: Vorgeschlagen werden nur Personen, mit denen die einladende Person bereits eine Community teilt.
  // Es gibt keine Suche über alle Konten und keine Kontaktdaten.
  const directLimit = limiter(db, 'communities.directLimit', 40, 24 * 3600 * 1000, 'Sie haben heute schon viele Einladungen verschickt.');
  on('GET', '/api/communities/:id/invite-candidates', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    need(ctx, 'admin');
    const rows = await db.prepare(`SELECT DISTINCT p.user_id, p.display_name FROM community_members mine
      JOIN community_members other ON other.community_id = mine.community_id AND other.user_id <> mine.user_id
      JOIN user_profiles p ON p.user_id = other.user_id
      WHERE mine.user_id = ? AND mine.community_id <> ?
        AND other.user_id NOT IN (SELECT user_id FROM community_members WHERE community_id = ?)
        AND other.user_id NOT IN (SELECT user_id FROM community_bans WHERE community_id = ?)
      ORDER BY p.display_name LIMIT 50`).all(ctx.user.id, ctx.row.id, ctx.row.id, ctx.row.id);
    const open = new Set((await db.prepare("SELECT invited_user_id FROM community_invites WHERE community_id = ? AND invited_user_id IS NOT NULL AND revoked_at IS NULL AND declined_at IS NULL AND uses = 0 AND expires_at > ?").all(ctx.row.id, now())).map((r) => r.invited_user_id));
    return { candidates: rows.map((r) => ({ userId: r.user_id, name: r.display_name, invited: open.has(r.user_id) })) };
  });
  on('POST', '/api/communities/:id/invites/direct', async ({ req, params, body }) => {
    const ctx = await access(req, params.id, { forWrite: true });
    need(ctx, 'admin');
    await directLimit(ctx.user.id);
    const uid = str(body.userId, 60);
    // Nur Personen aus gemeinsamen Communities (gleiche Regel wie die Vorschläge)
    const known = await db.prepare(`SELECT 1 FROM community_members a JOIN community_members b ON b.community_id = a.community_id
      WHERE a.user_id = ? AND b.user_id = ? AND a.community_id <> ? LIMIT 1`).get(ctx.user.id, uid, ctx.row.id);
    if (!uid || !known) throw new HttpError(404, 'not_found', 'Diese Person können Sie nicht einladen.');
    if (await membership(ctx.row.id, uid)) throw conflict('already_member', 'Die Person ist schon Mitglied.');
    if (await isBanned(ctx.row.id, uid)) throw conflict('banned', 'Diese Person ist gesperrt. Heben Sie zuerst die Sperre auf.');
    const id = `i-${randomUUID().slice(0, 8)}`;
    const expires = new Date(clock().getTime() + INVITE_DAYS_DEFAULT * 86400000).toISOString();
    try {
      await transaction(db, async () => {
        await db.prepare('INSERT INTO community_invites (id, community_id, token_hash, label, max_uses, expires_at, created_by, created_at, invited_user_id) VALUES (?,?,?,?,1,?,?,?,?)')
          .run(id, ctx.row.id, sha256(randomBytes(32).toString('base64url')), '', expires, ctx.user.id, now(), uid);
        await log(ctx.row.id, 'invited', ctx.user, ctx.m.role, { target: uid });
        await notify([uid], 'community', `Einladung: ${ctx.row.name}`, `${(await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(ctx.user.id)).display_name} lädt Sie in die Community ein. Sie entscheiden unter „Communities“.`, '#/communities?einladungen=1');
      });
    } catch (e) { if (isUniqueViolation(e)) throw conflict('already_invited', 'Diese Person ist schon eingeladen.'); throw e; }
    return { invite: { id, expiresAt: expires } };
  });
  on('GET', '/api/me/community-invites', async ({ req }) => {
    const u = await requireUser(req);
    const rows = await db.prepare(`SELECT c.*, i.id AS invite_id, i.expires_at AS invite_expires_at, i.created_by AS invite_from FROM community_invites i JOIN communities c ON c.id = i.community_id
      WHERE i.invited_user_id = ? AND i.revoked_at IS NULL AND i.declined_at IS NULL AND i.uses = 0 AND i.expires_at > ? AND c.status = 'active' ORDER BY i.created_at DESC, i.ins_seq DESC`).all(u.id, now());
    const pname = async (uid) => (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || null;
    // Auch versteckte Communities zeigen hier Name und Kurzbeschreibung – die Person ist ausdrücklich eingeladen.
    return { invites: await Promise.all(rows.map(async (r) => ({ id: r.invite_id, expiresAt: r.invite_expires_at, from: await pname(r.invite_from), community: { slug: r.slug, name: r.name, tagline: r.tagline, category: r.category, cover: r.cover, visibility: r.visibility, memberCount: await memberCount(r.id) } }))) };
  });
  on('POST', '/api/me/community-invites/:iid/:decision', async ({ req, params }) => {
    const u = await requireUser(req);
    if (!['accept', 'decline'].includes(params.decision)) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
    return await transaction(db, async () => {
      const i = await db.prepare('SELECT * FROM community_invites WHERE id = ? AND invited_user_id = ?').get(params.iid, u.id);
      const c = i && await db.prepare('SELECT * FROM communities WHERE id = ?').get(i.community_id);
      if (!i || !c || i.revoked_at || i.declined_at || i.uses > 0 || i.expires_at <= now() || c.status !== 'active') throw new HttpError(404, 'not_found', 'Diese Einladung gilt nicht mehr.');
      if (params.decision === 'decline') {
        await db.prepare('UPDATE community_invites SET declined_at = ? WHERE id = ?').run(now(), i.id);
        await log(c.id, 'invite_declined', u, 'none', { target: u.id });
        return { ok: true, status: 'declined' };
      }
      if (await isBanned(c.id, u.id)) throw forbidden('Sie können dieser Community nicht beitreten.');
      await db.prepare('UPDATE community_invites SET uses = 1 WHERE id = ?').run(i.id);
      if (!await membership(c.id, u.id)) await addMember(c.id, u.id, u, 'member', 'joined_by_invite');
      return { ok: true, status: 'member', slug: c.slug };
    });
  });

  // ---------- Ankündigungen ----------
  on('POST', '/api/communities/:id/announcements', async ({ req, params, body }) => {
    const ctx = await access(req, params.id, { forWrite: true });
    need(ctx, 'admin', 'Ankündigungen veröffentlichen Administration und Eigentümer/in.');
    const title = str(body.title, 100); const text = str(body.body, 2000);
    const fields = {};
    if (title.length < 3) fields.title = 'Bitte geben Sie einen Titel ein.';
    if (text.length < 10) fields.body = 'Bitte schreiben Sie mindestens einen Satz.';
    for (const [k, v] of [['title', title], ['body', text]]) { const f = contentFlags(v); if (f.length && !fields[k]) fields[k] = `Bitte entfernen Sie ${f.join(' und ')}.`; }
    if (Object.keys(fields).length) throw bad('invalid_announcement', 'Bitte prüfen Sie Ihre Angaben.', fields);
    const block = postBlock(ctx, { announcement: true });
    if (block) throw forbidden(block);
    const id = `n-${randomUUID().slice(0, 8)}`; const ts = now();
    await transaction(db, async () => {
      await db.prepare(`INSERT INTO community_posts (id, community_id, author_id, kind, title, body, status, pinned, created_at, updated_at, published_at)
        VALUES (?,?,?, 'announcement', ?,?, 'published', ?,?,?,?)`).run(id, ctx.row.id, ctx.user.id, title, text, body.pinned === true ? 1 : 0, ts, ts, ts);
      await log(ctx.row.id, 'announcement_posted', ctx.user, ctx.m.role, { detail: title });
      // Wichtige Ankündigung: alle Mitglieder außer der verfassenden Person
      await notify((await db.prepare('SELECT user_id FROM community_members WHERE community_id = ? AND user_id <> ?').all(ctx.row.id, ctx.user.id)).map((r) => r.user_id),
        'announcement', `${ctx.row.name}: ${title}`, text.slice(0, 300), `#/community/${ctx.row.slug}?tab=beitraege&beitrag=${id}`);
    });
    return { announcement: { id, title, body: text } };
  });

  on('POST', '/api/communities/:id/announcements/:aid/remove', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    need(ctx, 'moderator');
    const r = await db.prepare(`UPDATE community_posts SET status = 'removed', removed_at = ?, removed_by = ?, removed_reason = 'Von der Moderation entfernt', updated_at = ?
      WHERE id = ? AND community_id = ? AND kind = 'announcement' AND status = 'published'`).run(now(), ctx.user.id, now(), params.aid, ctx.row.id);
    if (!r.changes) throw new HttpError(404, 'not_found', 'Diese Ankündigung gibt es nicht.');
    await log(ctx.row.id, 'announcement_removed', ctx.user, ctx.m.role, { detail: params.aid });
    return { ok: true };
  });

  // ---------- Verlauf (nur Administration) ----------
  const LOG_LABEL = {
    created: 'Community gegründet', settings_changed: 'Einstellungen geändert', archived: 'Archiviert', restored: 'Wiederhergestellt', joined: 'Beigetreten',
    joined_by_invite: 'Mit Einladung beigetreten', join_requested: 'Beitritt angefragt', request_approved: 'Anfrage angenommen', request_declined: 'Anfrage abgelehnt',
    left: 'Ausgetreten', role_changed: 'Rolle geändert', removed: 'Mitglied entfernt', banned: 'Mitglied gesperrt', ban_lifted: 'Sperre aufgehoben',
    ownership_transferred: 'Eigentum übertragen', invite_created: 'Einladungslink erstellt', invite_revoked: 'Einladungslink widerrufen',
    announcement_posted: 'Ankündigung veröffentlicht', announcement_removed: 'Ankündigung entfernt', suspended: 'Vom CIRUNO-Team ausgesetzt', reinstated: 'Vom CIRUNO-Team wieder freigegeben',
    muted: 'Mitglied eingeschränkt', unmuted: 'Einschränkung aufgehoben', invited: 'Person eingeladen', invite_declined: 'Einladung abgelehnt',
    post_removed: 'Beitrag entfernt', post_approved: 'Beitrag freigegeben', post_declined: 'Beitrag nicht freigegeben', comment_removed: 'Kommentar entfernt',
    post_pinned: 'Beitrag angeheftet', post_unpinned: 'Beitrag gelöst', comments_locked: 'Kommentare geschlossen', comments_unlocked: 'Kommentare geöffnet',
    image_changed: 'Bild geändert', official_created: 'Als offizielle Gemeinde-Community eingerichtet',
  };
  on('GET', '/api/communities/:id/log', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    if (!ctx.team) need(ctx, 'admin');
    const name = async (id) => (id ? (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(id))?.display_name || 'gelöschtes Konto' : null);
    const rows = await db.prepare('SELECT * FROM community_log WHERE community_id = ? ORDER BY id DESC LIMIT 200').all(ctx.row.id);
    return { log: await Promise.all(rows.map(async (r) => ({ action: r.action, label: LOG_LABEL[r.action] || r.action, actor: r.actor_role === 'team' ? 'CIRUNO-Team' : await name(r.actor_user_id), actorRole: r.actor_role, target: await name(r.target_user_id), detail: r.detail, at: r.created_at }))) };
  });

  // Melden und Moderation durch das CIRUNO-Team: server/modules/moderation.js
  return {
    setDeletions,
    getRow, access, need, log, membership, RANK, ROLE_LABEL, dto, postBlock, commentBlock, needsReview, staffOf, isMuted, slugify,
    rank: async (cid, uid) => rankOf(await membership(cid, uid)),
    setEventSource(fn) { eventSource = fn; },
    setOperator(check, created) { operatorCheck = check; onOperatedCreated = created; },
  };
}
