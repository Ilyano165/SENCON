// Modul Social: Beiträge, Feeds, Kommentare, Likes, Speichern, Teilen, Aufrufe, Moderation in der Community,
// Bilder zu Beiträgen, offizielle Gemeinde-Communities und Aufbewahrung entfernter Inhalte.
//
// Grundregel (Produktentscheidung): Es gibt keinen Beitrag außerhalb einer Community. Das erzwingen
// die Datenbank (community_posts.community_id NOT NULL + Trigger), diese API (jede Route hängt an einer Community)
// und die Oberfläche (der Editor existiert nur auf einer Community-Seite).
// Rechte: docs/architektur/02_ROLLEN_RECHTE_SICHERHEIT.md §2 und §2a. Alle Prüfungen passieren hier auf dem Server.
import { randomUUID } from 'node:crypto';
import { transaction } from '../db.js';
import { HttpError, bad, forbidden, conflict, str, limiter } from '../http.js';
import { contentFlags } from '../../src/data/content.js';
import { MEDIA_MAX_BYTES, MEDIA_TYPES } from './media.js';
import { publicOffer } from './offers.js';
import { REASON_LABEL } from './moderation.js';

const MAX_IMAGES = 4;
const REMOVED_KEEP_DAYS = 90;     // so lange bleiben entfernte Inhalte für Einsprüche und Meldungen erhalten
const UPLOAD_KEEP_HOURS = 24;     // nicht verwendete Uploads werden danach gelöscht
const PAGE = 20;
const NOT_FOUND = 'Diesen Beitrag gibt es nicht oder Sie können ihn nicht sehen.';
const ORG_RANK = { staff: 1, editor: 2, admin: 3, owner: 4 };

export function registerSocial({ on, db, clock, currentUser, requireUser, requireTeam, communities, events, tenancy, orgAccess, media, notify, deletions }) {
  const now = () => clock().toISOString();
  const today = () => now().slice(0, 10);
  const plusDays = (d) => new Date(clock().getTime() + d * 86400000).toISOString();
  const { RANK } = communities;
  const postLimit = limiter(db, 'social.postLimit', 10, 3600 * 1000, 'Sie haben in der letzten Stunde schon viele Beiträge veröffentlicht. Bitte warten Sie etwas.');
  const commentLimit = limiter(db, 'social.commentLimit', 40, 3600 * 1000, 'Sie haben in der letzten Stunde schon sehr viel kommentiert. Bitte warten Sie etwas.');
  const likeLimit = limiter(db, 'social.likeLimit', 200, 3600 * 1000, 'Zu viele Klicks in kurzer Zeit. Bitte warten Sie etwas.');
  const uploadLimit = limiter(db, 'social.uploadLimit', 30, 3600 * 1000, 'Sie haben in der letzten Stunde schon viele Bilder hochgeladen.');
  const shareLimit = limiter(db, 'social.shareLimit', 10, 3600 * 1000, 'Sie haben in der letzten Stunde schon viel geteilt.');
  const modLimit = limiter(db, 'social.modLimit', 120, 3600 * 1000);
  const pname = async (uid) => (uid ? (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || 'Gelöschtes Konto' : 'Gelöschtes Konto');

  // ---------- Zugriff ----------
  /** Gleiche Regeln wie communities.access, aber ohne Ausnahme; null = unsichtbar */
  async function ctxFor(cid, user) {
    const row = await communities.getRow(cid);
    if (!row) return null;
    const m = user ? await communities.membership(row.id, user.id) : null;
    const team = user?.role === 'team';
    if (row.visibility === 'hidden' && !m && !team) return null;
    if (row.status !== 'active' && !m && !team) return null;
    return { row, user, m, team, rank: m ? RANK[m.role] : 0, canSeeContent: row.visibility === 'public' || !!m || team };
  }
  const getPost = async (id) => await db.prepare('SELECT * FROM community_posts WHERE id = ?').get(String(id || '').slice(0, 60));
  /** Darf diese Person den Beitrag sehen? Entfernte und abgelehnte sehen nur Verfasser/in und Moderation. */
  function canSee(post, ctx) {
    if (!post || !ctx || !ctx.canSeeContent || post.status === 'deleted') return false;
    if (post.status === 'published') return true;
    const own = ctx.user && post.author_id === ctx.user.id;
    return own || ctx.rank >= RANK.moderator || ctx.team;
  }
  async function postCtx(req, pid, { write = false } = {}) {
    const post = await getPost(pid);
    const user = await currentUser(req);
    const ctx = post && await ctxFor(post.community_id, user);
    if (!canSee(post, ctx)) throw new HttpError(404, 'not_found', NOT_FOUND);
    if (write && ctx.row.status !== 'active') throw conflict('not_active', 'Die Community ist nicht aktiv. Hier kann gerade nichts geändert werden.');
    return { post, ctx, user };
  }
  const communityCtx = async (req, idOrSlug, { write = false } = {}) => await communities.access(req, idOrSlug, { forWrite: write });
  const requireLogin = (ctx) => { if (!ctx.user) throw new HttpError(401, 'login_required', 'Bitte melden Sie sich zuerst an.'); };
  const requireMember = (ctx, msg = 'Das können nur Mitglieder der Community.') => { requireLogin(ctx); if (!ctx.m) throw forbidden(msg); };
  const authorRank = async (cid, uid) => await communities.rank(cid, uid);
  /** Moderation darf nur Inhalte von Personen mit niedrigerer Rolle entfernen; die Eigentümerin/der Eigentümer alles */
  const outranks = async (ctx, uid) => ctx.rank >= RANK.owner || ctx.rank > await authorRank(ctx.row.id, uid);

  // ---------- Verweise auf Veranstaltungen und Angebote (bestehende Module, keine Kopien) ----------
  async function eventAllowed(eid, cid) {
    const e = await db.prepare("SELECT * FROM activities WHERE id = ? AND kind <> 'group_offer' AND status = 'published'").get(String(eid).slice(0, 60));
    if (!e) return null;
    if (e.visibility === 'public') return e;
    if (e.visibility === 'community' && e.community_id === cid) return e;
    return null; // private Einladungsveranstaltungen und fremde Community-Termine werden nie verlinkt
  }
  async function eventView(eid, user) {
    const e = eid && await db.prepare("SELECT * FROM activities WHERE id = ? AND kind <> 'group_offer'").get(eid);
    if (!e || !['published', 'completed', 'cancelled'].includes(e.status)) return { unavailable: true };
    if (e.visibility === 'invite') return { unavailable: true };
    if (e.visibility === 'community' && !(user && await communities.rank(e.community_id, user.id) >= 1)) return { unavailable: true, membersOnly: true };
    return await events.cardDto(e);
  }
  async function offerAllowed(oid, cid, user) {
    const o = await db.prepare("SELECT o.*, p.publication, p.status AS p_status, p.verified FROM org_offers o JOIN providers p ON p.id = o.provider_id WHERE o.id = ?").get(String(oid).slice(0, 60));
    if (!o || o.status !== 'published' || o.publication !== 'published' || o.p_status !== 'active' || !o.verified) return { error: 'Dieses Angebot ist nicht veröffentlicht.' };
    const role = await orgAccess.roleIn(o.provider_id, user.id);
    if (!role || ORG_RANK[role] < ORG_RANK.editor) return { error: 'Angebote teilen nur Redaktion und Verwaltung der anbietenden Organisation.' };
    const c = await communities.getRow(cid);
    const linked = c.operator_provider_id === o.provider_id
      || await db.prepare("SELECT 1 FROM org_community_links WHERE provider_id = ? AND community_id = ? AND status = 'accepted'").get(o.provider_id, cid);
    if (!linked) return { error: 'Angebote erscheinen nur in Communities, die die Organisation betreibt oder mit denen sie verbunden ist.' };
    return { offer: o };
  }
  async function offerView(oid) {
    const o = oid && await db.prepare(`SELECT o.*, p.slug AS p_slug, p.name AS p_name, p.kind AS p_kind, p.district AS p_district, p.publication, p.status AS p_status, p.verified
      FROM org_offers o JOIN providers p ON p.id = o.provider_id WHERE o.id = ?`).get(oid);
    if (!o || o.status !== 'published' || o.publication !== 'published' || o.p_status !== 'active' || !o.verified || (o.valid_until && o.valid_until < today())) return { unavailable: true };
    return publicOffer(o, { slug: o.p_slug, name: o.p_name, kind: o.p_kind, district: o.p_district });
  }

  // ---------- Antworten (nur freigegebene Felder; keine Konto-IDs, keine Kontaktdaten) ----------
  const counts = async (pid) => ({
    likes: (await db.prepare('SELECT COUNT(*) AS n FROM post_likes WHERE post_id = ?').get(pid)).n,
    comments: (await db.prepare("SELECT COUNT(*) AS n FROM post_comments WHERE post_id = ? AND status = 'published'").get(pid)).n,
  });
  function communityMini(row) {
    return { id: row.id, slug: row.slug, name: row.name, avatarUrl: media.url(row.avatar_media_id), cover: row.cover, official: !!row.official_tenant_id, visibility: row.visibility };
  }
  async function postDto(p, ctx, { depth = 0 } = {}) {
    const user = ctx.user;
    const own = !!user && p.author_id === user.id;
    const mod = ctx.rank >= RANK.moderator;
    const aRole = p.author_id ? (await communities.membership(p.community_id, p.author_id))?.role : null;
    const out = {
      id: p.id, kind: p.kind, community: communityMini(ctx.row),
      author: { name: await pname(p.author_id), roleLabel: aRole && aRole !== 'member' ? communities.ROLE_LABEL[aRole] : null, isMe: own },
      title: p.title, body: p.body, linkUrl: p.link_url, status: p.status, pinned: !!p.pinned, commentsLocked: !!p.comments_locked,
      createdAt: p.created_at, publishedAt: p.published_at, editedAt: p.edited_at,
      images: (await db.prepare('SELECT pm.media_id, pm.alt, m.width, m.height FROM post_media pm JOIN media m ON m.id = pm.media_id WHERE pm.post_id = ? ORDER BY pm.sort').all(p.id))
        .map((i) => ({ id: i.media_id, url: media.url(i.media_id), alt: i.alt, width: i.width, height: i.height })),
      event: p.event_id ? await eventView(p.event_id, user) : null,
      offer: p.offer_id ? await offerView(p.offer_id) : null,
      shared: null,
      counts: await counts(p.id),
      me: {
        liked: !!user && !!await db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(p.id, user.id),
        saved: !!user && !!await db.prepare('SELECT 1 FROM post_saves WHERE post_id = ? AND user_id = ?').get(p.id, user.id),
        canEdit: own && ['published', 'pending'].includes(p.status) && ctx.row.status === 'active',
        canDelete: own && p.status !== 'deleted',
        canModerate: mod && ctx.row.status === 'active' && (own || !p.author_id || await outranks(ctx, p.author_id)),
        canPin: mod && ctx.row.status === 'active',
        canComment: p.status === 'published' && !p.comments_locked && !communities.commentBlock(ctx),
        canLike: p.status === 'published' && !!ctx.m && ctx.row.status === 'active',
        canShare: p.status === 'published' && ctx.row.visibility === 'public' && ctx.row.status === 'active' && !!user,
        canReport: !!user && !own && p.status === 'published',
      },
    };
    // Statistik (Aufrufe) sehen nur Verfasser/in und Moderation
    if (own || mod) out.counts.views = (await db.prepare('SELECT COUNT(*) AS n FROM post_views WHERE post_id = ?').get(p.id)).n;
    if ((own || mod) && ['removed', 'declined'].includes(p.status)) out.removedReason = p.removed_reason;
    if (p.shared_post_id && depth === 0) {
      const s = await getPost(p.shared_post_id);
      const sctx = s && await ctxFor(s.community_id, user);
      out.shared = s && s.status === 'published' && sctx && canSee(s, sctx) ? await postDto(s, sctx, { depth: 1 }) : { unavailable: true };
    }
    return out;
  }
  async function commentDto(c, ctx, post) {
    const own = !!ctx.user && c.author_id === ctx.user.id;
    const gone = c.status !== 'published';
    const aRole = c.author_id ? (await communities.membership(c.community_id, c.author_id))?.role : null;
    return {
      id: c.id, parentId: c.parent_id, status: c.status,
      body: gone ? null : c.body,
      author: gone ? null : { name: await pname(c.author_id), roleLabel: aRole && aRole !== 'member' ? communities.ROLE_LABEL[aRole] : null, isMe: own, isPostAuthor: c.author_id === post.author_id },
      createdAt: c.created_at, editedAt: c.edited_at, helpful: !!c.helpful_at,
      me: gone ? {} : {
        canEdit: own && ctx.row.status === 'active', canDelete: own,
        canRemove: ctx.rank >= RANK.moderator && !own && (!c.author_id || await outranks(ctx, c.author_id)) && ctx.row.status === 'active',
        canMarkHelpful: !!ctx.user && post.author_id === ctx.user.id && !own,
        canReport: !!ctx.user && !own,
        canReply: !c.parent_id && post.status === 'published' && !post.comments_locked && !communities.commentBlock(ctx),
      },
    };
  }

  // ---------- Eingaben ----------
  function validatePost(body, { partial = false } = {}) {
    const fields = {};
    const v = {};
    if (!partial || body.title !== undefined) v.title = str(body.title, 121);
    if (!partial || body.body !== undefined) v.body = str(body.body, 5001);
    if (v.title !== undefined && v.title.length > 120) fields.title = 'Die Überschrift darf höchstens 120 Zeichen haben.';
    if (v.body !== undefined && v.body.length > 5000) fields.body = 'Der Text darf höchstens 5.000 Zeichen haben.';
    for (const k of ['title', 'body']) {
      const flags = v[k] ? contentFlags(v[k]) : [];
      if (flags.length && !fields[k]) fields[k] = `Bitte entfernen Sie ${flags.join(' und ')}. Einen Link fügen Sie im Feld „Link“ hinzu.`;
    }
    if (!partial || body.linkUrl !== undefined) {
      const raw = str(body.linkUrl, 501);
      if (!raw) v.link_url = null;
      else {
        let ok = false;
        try { const u = new URL(raw); ok = u.protocol === 'https:' && !!u.hostname.includes('.') && !u.username && !u.password && raw.length <= 500; } catch { ok = false; }
        if (!ok) fields.linkUrl = 'Bitte geben Sie eine vollständige, sichere Adresse an, die mit https:// beginnt.';
        else v.link_url = raw;
      }
    }
    return { v, fields };
  }
  function textOf(t) { return String(t || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  /** Spam-Schutz: denselben Text innerhalb von 24 Stunden nicht mehrfach veröffentlichen */
  async function duplicateText(uid, body, exceptId = '') {
    const norm = textOf(body);
    if (norm.length < 20) return false;
    const since = new Date(clock().getTime() - 86400000).toISOString();
    return (await db.prepare("SELECT body FROM community_posts WHERE author_id = ? AND created_at > ? AND id <> ? AND status IN ('published', 'pending')").all(uid, since, exceptId))
      .some((r) => textOf(r.body) === norm);
  }
  async function engagement(userId, kind, cid, refId, actorId) {
    if (!userId) return;
    await db.prepare('INSERT INTO engagement_events (user_id, kind, community_id, ref_id, actor_id, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING').run(userId, kind, cid, refId, actorId, now());
  }
  const postLink = (slug, pid) => `#/community/${slug}?tab=beitraege&beitrag=${pid}`;
  /** Höchstens eine ungelesene Benachrichtigung je Person und Ziel – keine Flut bei vielen Kommentaren */
  async function notifyOnce(uid, kind, title, body, link) {
    if (!uid) return;
    // Offene Benachrichtigung der EMPFÄNGERIN prüfen (keine Flut): Systemlesezugriff, es wird nur ein Ja/Nein verwendet
    if (await db.asSystem(() => db.prepare('SELECT 1 FROM notifications WHERE user_id = ? AND link = ? AND read_at IS NULL').get(uid, link))) return;
    await notify([uid], kind, title, body, link);
  }

  // ---------- Feed und Listen ----------
  const cursor = (q) => { const b = q.get('before'); return b && /^\d{4}-\d{2}-\d{2}T/.test(b) ? b.slice(0, 30) : '9999-12-31T23:59:59.999Z'; };

  /** Persönlicher Feed: nur Beiträge aus eigenen Communities, chronologisch. Jeder Beitrag behält seine Community. */
  on('GET', '/api/feed', async ({ req, query }) => {
    const u = await requireUser(req);
    const before = cursor(query);
    const rows = await db.prepare(`SELECT p.* FROM community_posts p
      JOIN community_members m ON m.community_id = p.community_id AND m.user_id = ?
      JOIN communities c ON c.id = p.community_id AND c.status = 'active'
      WHERE p.status = 'published' AND p.published_at < ? ORDER BY p.published_at DESC LIMIT ?`).all(u.id, before, PAGE + 1);
    const more = rows.length > PAGE;
    // Rechte je Community nur einmal pro Anfrage ermitteln (vorher: einmal je Beitrag)
    const ctxs = new Map();
    const ctxOnce = (id) => { if (!ctxs.has(id)) ctxs.set(id, ctxFor(id, u)); return ctxs.get(id); };
    const list = await Promise.all(rows.slice(0, PAGE).map(async (p) => await postDto(p, await ctxOnce(p.community_id))));
    return { posts: list, nextBefore: more ? list[list.length - 1].publishedAt : null };
  });

  on('GET', '/api/communities/:id/posts', async ({ req, params, query }) => {
    const ctx = await communityCtx(req, params.id);
    if (!ctx.canSeeContent) throw new HttpError(403, 'members_only', 'Die Beiträge sehen nur Mitglieder.');
    const before = cursor(query);
    const first = before.startsWith('9999');
    const pinned = first ? await db.prepare("SELECT * FROM community_posts WHERE community_id = ? AND status = 'published' AND pinned = 1 ORDER BY published_at DESC").all(ctx.row.id) : [];
    const rows = await db.prepare(`SELECT * FROM community_posts WHERE community_id = ? AND status = 'published' AND pinned = 0 AND published_at < ?
      ORDER BY published_at DESC LIMIT ?`).all(ctx.row.id, before, PAGE + 1);
    const more = rows.length > PAGE;
    const list = rows.slice(0, PAGE);
    const out = { pinned: await Promise.all(pinned.map(async (p) => await postDto(p, ctx))), posts: await Promise.all(list.map(async (p) => await postDto(p, ctx))), nextBefore: more ? list[list.length - 1].published_at : null };
    if (first && ctx.user) {
      // Eigene Beiträge, die auf Freigabe warten oder abgelehnt wurden
      out.mine = await Promise.all((await db.prepare("SELECT * FROM community_posts WHERE community_id = ? AND author_id = ? AND status IN ('pending', 'declined', 'removed') ORDER BY created_at DESC, ins_seq DESC LIMIT 10")
        .all(ctx.row.id, ctx.user.id)).map(async (p) => await postDto(p, ctx)));
      if (ctx.rank >= RANK.moderator) {
        out.pendingCount = (await db.prepare("SELECT COUNT(*) AS n FROM community_posts WHERE community_id = ? AND status = 'pending'").get(ctx.row.id)).n;
        out.openReports = (await db.prepare("SELECT COUNT(*) AS n FROM reports WHERE community_id = ? AND status IN ('open', 'in_review') AND target_type <> 'community'").get(ctx.row.id)).n;
      }
    }
    return out;
  });

  on('GET', '/api/communities/:id/posts/pending', async ({ req, params }) => {
    const ctx = await communityCtx(req, params.id);
    communities.need(ctx, 'moderator');
    return { posts: await Promise.all((await db.prepare("SELECT * FROM community_posts WHERE community_id = ? AND status = 'pending' ORDER BY created_at, ins_seq").all(ctx.row.id)).map(async (p) => await postDto(p, ctx))) };
  });

  on('GET', '/api/posts/:pid', async ({ req, params }) => {
    const { post, ctx, user } = await postCtx(req, params.pid);
    // Aufruf zählen: nur angemeldet, je Person einmal, nicht die eigenen
    if (user && post.status === 'published' && post.author_id !== user.id) {
      await db.prepare('INSERT INTO post_views (post_id, user_id, first_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(post.id, user.id, now());
    }
    const comments = await db.prepare("SELECT * FROM post_comments WHERE post_id = ? ORDER BY created_at, ins_seq").all(post.id);
    // Gelöschte oder entfernte Kommentare ohne sichtbare Antworten fallen ganz weg
    const visibleReplies = new Set(comments.filter((c) => c.parent_id && c.status === 'published').map((c) => c.parent_id));
    const shown = comments.filter((c) => c.status === 'published' || (!c.parent_id && visibleReplies.has(c.id)));
    return { post: await postDto(post, ctx), comments: await Promise.all(shown.map(async (c) => await commentDto(c, ctx, post))) };
  });

  on('GET', '/api/me/saved', async ({ req }) => {
    const u = await requireUser(req);
    const rows = await db.prepare('SELECT p.* FROM post_saves s JOIN community_posts p ON p.id = s.post_id WHERE s.user_id = ? ORDER BY s.created_at DESC, s.ins_seq DESC LIMIT 100').all(u.id);
    // Sichtbarkeit wird bei jedem Abruf neu geprüft: Wer eine Community verlässt, sieht deren Beiträge auch hier nicht mehr.
    const posts = [];
    for (const p of rows) { const ctx = await ctxFor(p.community_id, u); if (p.status === 'published' && canSee(p, ctx)) posts.push(await postDto(p, ctx)); }
    return { posts };
  });

  // ---------- Bilder ----------
  media.registerOwner('upload', (row, u) => (u && row.owner_id.split('|')[1] === u.id ? 'private' : false));
  media.registerOwner('post', async (row, u) => {
    const p = await getPost(row.owner_id);
    const ctx = p && await ctxFor(p.community_id, u);
    if (!canSee(p, ctx)) return false;
    return p.status === 'published' && ctx.row.visibility === 'public' && ctx.row.status === 'active' ? 'public' : 'private';
  });
  media.registerOwner('community', async (row, u) => {
    const ctx = await ctxFor(row.owner_id, u);
    if (!ctx) return false;
    return ctx.row.visibility !== 'hidden' && ctx.row.status === 'active' ? 'public' : 'private';
  });

  on('POST', '/api/communities/:id/uploads', async ({ req, params, body: upload }) => {
    const ctx = await communityCtx(req, params.id, { write: true });
    requireMember(ctx, 'Bilder laden nur Mitglieder hoch.');
    if (communities.postBlock(ctx) && communities.postBlock(ctx, { announcement: true })) throw forbidden(communities.postBlock(ctx));
    await uploadLimit(ctx.user.id);
    const open = (await db.prepare("SELECT COUNT(*) AS n FROM media WHERE owner_type = 'upload' AND owner_id = ?").get(`${ctx.row.id}|${ctx.user.id}`)).n;
    if (open >= 12) throw conflict('too_many_uploads', 'Sie haben schon viele Bilder hochgeladen, die noch in keinem Beitrag stecken. Veröffentlichen oder verwerfen Sie zuerst einen Beitrag.');
    const m = await transaction(db, async () => await media.store({ ownerType: 'upload', ownerId: `${ctx.row.id}|${ctx.user.id}`, purpose: 'post', upload, userId: ctx.user.id }));
    return { image: { id: m.id, url: media.url(m.id), width: m.width, height: m.height } };
  }, { raw: { types: MEDIA_TYPES, max: MEDIA_MAX_BYTES } });

  on('POST', '/api/communities/:id/media/:purpose', async ({ req, params, body: upload }) => {
    const ctx = await communityCtx(req, params.id, { write: true });
    communities.need(ctx, 'admin');
    const col = { avatar: 'avatar_media_id', cover: 'cover_media_id' }[params.purpose];
    if (!col) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
    await uploadLimit(ctx.user.id);
    return await transaction(db, async () => {
      const m = await media.store({ ownerType: 'community', ownerId: ctx.row.id, purpose: params.purpose === 'avatar' ? 'logo' : 'cover', upload, userId: ctx.user.id });
      const old = ctx.row[col];
      await db.prepare(`UPDATE communities SET ${col} = ?, updated_at = ? WHERE id = ?`).run(m.id, now(), ctx.row.id);
      await media.remove(old);
      await communities.log(ctx.row.id, 'image_changed', ctx.user, ctx.m.role, { detail: params.purpose === 'avatar' ? 'Profilbild' : 'Titelbild' });
      return { url: media.url(m.id) };
    });
  }, { raw: { types: MEDIA_TYPES, max: MEDIA_MAX_BYTES } });

  on('POST', '/api/communities/:id/media/:purpose/remove', async ({ req, params }) => {
    const ctx = await communityCtx(req, params.id, { write: true });
    communities.need(ctx, 'admin');
    const col = { avatar: 'avatar_media_id', cover: 'cover_media_id' }[params.purpose];
    if (!col) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
    await transaction(db, async () => {
      const old = ctx.row[col];
      await db.prepare(`UPDATE communities SET ${col} = NULL, updated_at = ? WHERE id = ?`).run(now(), ctx.row.id);
      await media.remove(old);
      await communities.log(ctx.row.id, 'image_changed', ctx.user, ctx.m.role, { detail: `${params.purpose === 'avatar' ? 'Profilbild' : 'Titelbild'} entfernt` });
    });
    return { ok: true };
  });

  /** Hochgeladene Bilder dieser Person für diese Community an den Beitrag hängen. Fremde oder schon verwendete Bilder werden abgelehnt. */
  async function attachImages(images, cid, uid, pid) {
    const list = Array.isArray(images) ? images.slice(0, MAX_IMAGES + 1) : [];
    if (list.length > MAX_IMAGES) throw bad('too_many_images', `Höchstens ${MAX_IMAGES} Bilder pro Beitrag.`, { images: `Höchstens ${MAX_IMAGES} Bilder pro Beitrag.` });
    for (const [i, img] of list.entries()) {
      const id = str(img?.id, 40);
      const m = await db.prepare("SELECT id FROM media WHERE id = ? AND owner_type = 'upload' AND owner_id = ?").get(id, `${cid}|${uid}`);
      if (!m) throw bad('invalid_image', 'Ein Bild gehört nicht zu Ihren Uploads in dieser Community. Bitte laden Sie es neu hoch.', { images: 'Bitte laden Sie das Bild neu hoch.' });
      await db.prepare("UPDATE media SET owner_type = 'post', owner_id = ? WHERE id = ?").run(pid, id);
      await db.prepare('INSERT INTO post_media (post_id, media_id, sort, alt) VALUES (?,?,?,?)').run(pid, id, i, str(img.alt, 200));
    }
    return list.length;
  }

  /** Was darf diese Person im Editor verlinken? Gleiche Regeln wie beim Veröffentlichen. */
  on('GET', '/api/communities/:id/post-options', async ({ req, params }) => {
    const ctx = await communityCtx(req, params.id);
    requireMember(ctx);
    const evs = await db.prepare(`SELECT * FROM activities WHERE kind <> 'group_offer' AND status = 'published' AND rule_first >= ?
      AND (visibility = 'public' OR (visibility = 'community' AND community_id = ?)) ORDER BY (community_id = ?) DESC, rule_first LIMIT 40`).all(today(), ctx.row.id, ctx.row.id);
    const offers = [];
    for (const o of await orgAccess.orgsForUser(ctx.user.id)) {
      if (ORG_RANK[o.role] < ORG_RANK.editor) continue;
      for (const of of await db.prepare("SELECT id, title FROM org_offers WHERE provider_id = ? AND status = 'published' AND (valid_until IS NULL OR valid_until >= ?)").all(o.id, today())) {
        if (!(await offerAllowed(of.id, ctx.row.id, ctx.user)).error) offers.push({ id: of.id, title: of.title, organization: o.name });
      }
    }
    return { events: evs.map((e) => ({ id: e.id, title: e.title, date: e.rule_first, own: e.community_id === ctx.row.id })), offers,
      canPost: !communities.postBlock(ctx), canAnnounce: !communities.postBlock(ctx, { announcement: true }), reviewed: communities.needsReview(ctx), maxImages: MAX_IMAGES };
  });

  // ---------- Beiträge veröffentlichen, bearbeiten, löschen ----------
  async function createPost(ctx, body, { kind = 'post', sharedPostId = null } = {}) {
    const announcement = kind === 'announcement';
    const block = communities.postBlock(ctx, { announcement });
    if (block) throw forbidden(block);
    await postLimit(ctx.user.id);
    const { v, fields } = validatePost(body);
    let eventId = null; let offerId = null;
    if (body.eventId) { if (await eventAllowed(body.eventId, ctx.row.id)) eventId = String(body.eventId).slice(0, 60); else fields.eventId = 'Diese Veranstaltung kann hier nicht geteilt werden. Private Einladungen und Termine anderer Communities sind ausgeschlossen.'; }
    if (body.offerId) { const r = await offerAllowed(body.offerId, ctx.row.id, ctx.user); if (r.error) fields.offerId = r.error; else offerId = r.offer.id; }
    const images = Array.isArray(body.images) ? body.images : [];
    if (!v.title && !v.body && !eventId && !offerId && !sharedPostId && !images.length && !fields.title && !fields.body) fields.body = 'Bitte schreiben Sie einen Text.';
    if (announcement && !v.title && !fields.title) fields.title = 'Eine Ankündigung braucht eine Überschrift.';
    if (Object.keys(fields).length) throw bad('invalid_post', 'Bitte prüfen Sie die markierten Angaben.', fields);
    if (v.body && await duplicateText(ctx.user.id, v.body)) throw conflict('duplicate', 'Diesen Text haben Sie heute schon veröffentlicht. Doppelte Beiträge sind nicht erlaubt.');
    const pending = !announcement && communities.needsReview(ctx);
    const id = `post-${randomUUID().slice(0, 12)}`;
    const ts = now();
    return await transaction(db, async () => {
      await db.prepare(`INSERT INTO community_posts (id, community_id, author_id, kind, title, body, link_url, event_id, offer_id, shared_post_id, status, pinned, created_at, updated_at, published_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, ctx.row.id, ctx.user.id, kind, v.title || '', v.body || '', v.link_url, eventId, offerId, sharedPostId,
        pending ? 'pending' : 'published', announcement && body.pinned ? 1 : 0, ts, ts, pending ? null : ts);
      await attachImages(images, ctx.row.id, ctx.user.id, id);
      if (pending) {
        await notify(await communities.staffOf(ctx.row.id, 'moderator'), 'post', `Beitrag wartet auf Freigabe: ${ctx.row.name}`, `${await pname(ctx.user.id)} hat einen Beitrag eingereicht.`, `#/community/${ctx.row.slug}?tab=verwaltung`);
      } else {
        await engagement(ctx.user.id, 'post_published', ctx.row.id, id, ctx.user.id);
        if (announcement) {
          await communities.log(ctx.row.id, 'announcement', ctx.user, ctx.m.role, { detail: v.title });
          await notify((await db.prepare('SELECT user_id FROM community_members WHERE community_id = ? AND user_id <> ?').all(ctx.row.id, ctx.user.id)).map((r) => r.user_id),
            'announcement', `${ctx.row.name}: ${v.title}`, (v.body || '').slice(0, 200), postLink(ctx.row.slug, id));
        }
      }
      return { post: await postDto(await getPost(id), ctx), message: pending ? 'Danke. Die Moderation sieht sich Ihren Beitrag an und gibt ihn frei.' : 'Veröffentlicht.' };
    });
  }

  on('POST', '/api/communities/:id/posts', async ({ req, params, body }) => {
    const ctx = await communityCtx(req, params.id, { write: true });
    requireMember(ctx, 'Beiträge veröffentlichen nur Mitglieder.');
    return await createPost(ctx, body, { kind: body.announcement === true ? 'announcement' : 'post' });
  });

  on('PATCH', '/api/posts/:pid', async ({ req, params, body }) => {
    const { post, ctx, user } = await postCtx(req, params.pid, { write: true });
    if (!user || post.author_id !== user.id) throw forbidden('Nur die Verfasserin oder der Verfasser kann den Beitrag bearbeiten.');
    if (!['published', 'pending'].includes(post.status)) throw conflict('not_editable', 'Dieser Beitrag kann nicht mehr bearbeitet werden.');
    if (communities.isMuted(ctx.m)) throw forbidden('Sie sind in dieser Community gerade eingeschränkt.');
    const { v, fields } = validatePost(body, { partial: true });
    if (Object.keys(fields).length) throw bad('invalid_post', 'Bitte prüfen Sie die markierten Angaben.', fields);
    const next = { title: v.title ?? post.title, body: v.body ?? post.body, link_url: v.link_url !== undefined ? v.link_url : post.link_url };
    if (!next.title && !next.body && !post.event_id && !post.offer_id && !post.shared_post_id && !await db.prepare('SELECT 1 FROM post_media WHERE post_id = ?').get(post.id)) {
      throw bad('invalid_post', 'Ein Beitrag braucht Inhalt.', { body: 'Bitte schreiben Sie einen Text.' });
    }
    if (post.kind === 'announcement' && !next.title) throw bad('invalid_post', 'Eine Ankündigung braucht eine Überschrift.', { title: 'Bitte geben Sie eine Überschrift an.' });
    if (v.body && await duplicateText(user.id, v.body, post.id)) throw conflict('duplicate', 'Diesen Text haben Sie heute schon veröffentlicht.');
    await transaction(db, async () => {
      await db.prepare('UPDATE community_posts SET title = ?, body = ?, link_url = ?, edited_at = ?, updated_at = ? WHERE id = ?').run(next.title, next.body, next.link_url, now(), now(), post.id);
      // Bilder entfernen: nur behalten, was ausdrücklich genannt wird
      if (Array.isArray(body.keepImages)) {
        const keep = new Set(body.keepImages.map((x) => String(x)));
        for (const r of await db.prepare('SELECT media_id FROM post_media WHERE post_id = ?').all(post.id)) if (!keep.has(r.media_id)) await media.remove(r.media_id);
      }
    });
    return { post: await postDto(await getPost(post.id), ctx) };
  });

  /** Eigener Beitrag löschen: Inhalt sofort weg (Datensparsamkeit), Kommentare anderer verschwinden mit */
  on('POST', '/api/posts/:pid/delete', async ({ req, params }) => {
    const { post, user } = await postCtx(req, params.pid);
    if (!user || post.author_id !== user.id) throw forbidden('Nur die Verfasserin oder der Verfasser kann den Beitrag löschen.');
    // Phase 19: ins Löschprotokoll, damit der Inhalt auch nach Einspielen einer älteren Sicherung gelöscht bleibt
    await transaction(db, async () => await deletions.contentDeleted(user, 'post', post.id, () => purgePost(post.id, 'deleted')));
    return { ok: true };
  });

  async function deleteComment(cid) {
    await db.prepare("UPDATE post_comments SET status = 'deleted', body = '', helpful_at = NULL WHERE id = ?").run(cid);
    await db.prepare("DELETE FROM engagement_events WHERE ref_id = ? AND kind IN ('comment_published', 'comment_marked_helpful')").run(cid);
  }
  // Nach einer Wiederherstellung: von der Person gelöschte Beiträge/Kommentare erneut löschen (idempotent; true = geändert)
  deletions.onContent('post', async (id) => {
    const p = await db.prepare('SELECT status FROM community_posts WHERE id = ?').get(id);
    if (!p || p.status === 'deleted') return false;
    await purgePost(id, 'deleted'); return true;
  });
  deletions.onContent('comment', async (id) => {
    const c = await db.prepare('SELECT status FROM post_comments WHERE id = ?').get(id);
    if (!c || c.status === 'deleted') return false;
    await deleteComment(id); return true;
  });

  // Phase 21: Moderationsentfernungen nach einer Wiederherstellung erneut herstellen – mit der URSPRÜNGLICHEN Frist ab dem
  // Entfernungszeitpunkt (Eintrag), ohne Begründung (steht nicht im Protokoll). Ist die Frist schon abgelaufen, wird der
  // Inhalt sofort geleert (wie beim Aufräumen). Idempotent; true = geändert.
  const daysAfter = (iso, d) => new Date(Date.parse(iso) + d * 86400000).toISOString();
  const RESTORED_REASON = 'Von der Moderation entfernt (Begründung nach einer Wiederherstellung nicht mehr verfügbar).';
  async function reapplyPost(id, e, status, keepDays) {
    const p = await db.prepare('SELECT status FROM community_posts WHERE id = ?').get(id);
    if (!p || !['published', 'pending'].includes(p.status)) return false;
    const until = daysAfter(e.at, keepDays);
    await db.prepare("UPDATE community_posts SET status = ?, pinned = 0, removed_at = ?, removed_by = NULL, removed_reason = ?, purge_after = ?, updated_at = ? WHERE id = ?")
      .run(status, e.at, RESTORED_REASON, until, now(), id);
    await db.prepare("DELETE FROM engagement_events WHERE ref_id = ? AND kind IN ('post_published', 'like_received', 'post_shared')").run(id);
    if (until <= now()) {
      for (const r of await db.prepare('SELECT media_id FROM post_media WHERE post_id = ?').all(id)) await media.remove(r.media_id);
      await db.prepare("UPDATE community_posts SET title = '', body = '', link_url = NULL, removed_reason = NULL, purge_after = NULL WHERE id = ?").run(id);
    }
    return true;
  }
  deletions.onContent('modpost', async (id, e) => await reapplyPost(id, e, 'removed', REMOVED_KEEP_DAYS));
  deletions.onContent('moddecline', async (id, e) => await reapplyPost(id, e, 'declined', 30));
  deletions.onContent('modcomment', async (id, e) => {
    const c = await db.prepare('SELECT status FROM post_comments WHERE id = ?').get(id);
    if (!c || c.status !== 'published') return false;
    const until = daysAfter(e.at, REMOVED_KEEP_DAYS); const gone = until <= now();
    await db.prepare("UPDATE post_comments SET status = 'removed', removed_at = ?, removed_by = NULL, removed_reason = ?, purge_after = ?, body = CASE WHEN ? THEN '' ELSE body END WHERE id = ?")
      .run(e.at, gone ? null : RESTORED_REASON, gone ? null : until, gone, id);
    await db.prepare("DELETE FROM engagement_events WHERE ref_id = ? AND kind IN ('comment_published', 'comment_marked_helpful')").run(id);
    return true;
  });
  deletions.onContent('modimage', async (id) => {
    if (!await db.prepare('SELECT 1 AS x FROM media WHERE id = ?').get(id)) return false;
    await media.remove(id); return true;
  });

  async function purgePost(pid, status) {
    for (const r of await db.prepare('SELECT media_id FROM post_media WHERE post_id = ?').all(pid)) await media.remove(r.media_id);
    await db.prepare("UPDATE community_posts SET status = ?, title = '', body = '', link_url = NULL, event_id = NULL, offer_id = NULL, pinned = 0, purge_after = NULL, updated_at = ? WHERE id = ?").run(status, now(), pid);
    await db.prepare('DELETE FROM post_likes WHERE post_id = ?').run(pid);
    await db.prepare('DELETE FROM post_saves WHERE post_id = ?').run(pid);
    if (status === 'deleted') {
      await db.prepare("UPDATE post_comments SET status = 'deleted', body = '' WHERE post_id = ?").run(pid);
      await db.prepare("DELETE FROM engagement_events WHERE ref_id = ? AND kind IN ('post_published', 'like_received', 'post_shared')").run(pid);
    }
  }

  /** Entfernen durch Moderation (Community oder Team): Inhalt bleibt 90 Tage für Einspruch und Meldung, dann wird er gelöscht */
  async function removePost(post, actor, actorRole, reason) {
    await deletions.moderated('modpost', post.id, actorRole); // Phase 21: übersteht eine Wiederherstellung (sonst 503, nichts entfernt)
    await db.prepare("UPDATE community_posts SET status = 'removed', pinned = 0, removed_at = ?, removed_by = ?, removed_reason = ?, purge_after = ?, updated_at = ? WHERE id = ?")
      .run(now(), actor.id, reason, plusDays(REMOVED_KEEP_DAYS), now(), post.id);
    await db.prepare("DELETE FROM engagement_events WHERE ref_id = ? AND kind IN ('post_published', 'like_received', 'post_shared')").run(post.id);
    const c = await communities.getRow(post.community_id);
    await communities.log(c.id, post.kind === 'announcement' ? 'announcement_removed' : 'post_removed', actor, actorRole, { target: post.author_id, detail: actorRole === 'team' ? `Durch das CIRUNO-Team: ${reason}` : reason });
    if (post.author_id && post.author_id !== actor.id) {
      await notify([post.author_id], 'moderation', `Beitrag entfernt: ${c.name}`, `${actorRole === 'team' ? 'Das CIRUNO-Team' : 'Die Moderation der Community'} hat Ihren Beitrag entfernt. Begründung: ${reason}`, `#/community/${c.slug}?tab=beitraege`);
    }
  }
  async function removeComment(cm, actor, actorRole, reason) {
    await deletions.moderated('modcomment', cm.id, actorRole);
    await db.prepare("UPDATE post_comments SET status = 'removed', removed_at = ?, removed_by = ?, removed_reason = ?, purge_after = ? WHERE id = ?")
      .run(now(), actor.id, reason, plusDays(REMOVED_KEEP_DAYS), cm.id);
    await db.prepare("DELETE FROM engagement_events WHERE ref_id = ? AND kind IN ('comment_published', 'comment_marked_helpful')").run(cm.id);
    const c = await communities.getRow(cm.community_id);
    await communities.log(c.id, 'comment_removed', actor, actorRole, { target: cm.author_id, detail: reason });
    if (cm.author_id && cm.author_id !== actor.id) {
      await notify([cm.author_id], 'moderation', `Kommentar entfernt: ${c.name}`, `${actorRole === 'team' ? 'Das CIRUNO-Team' : 'Die Moderation der Community'} hat Ihren Kommentar entfernt. Begründung: ${reason}`, postLink(c.slug, cm.post_id));
    }
  }
  async function removeImage(mediaId, actor, actorRole, reason) {
    const pm = await db.prepare('SELECT pm.post_id, p.community_id, p.author_id FROM post_media pm JOIN community_posts p ON p.id = pm.post_id WHERE pm.media_id = ?').get(mediaId);
    if (!pm) return false;
    await deletions.moderated('modimage', mediaId, actorRole);
    await media.remove(mediaId);
    const c = await communities.getRow(pm.community_id);
    await communities.log(c.id, 'post_removed', actor, actorRole, { target: pm.author_id, detail: `Bild entfernt: ${reason}` });
    if (pm.author_id && pm.author_id !== actor.id) await notify([pm.author_id], 'moderation', `Bild entfernt: ${c.name}`, `Ein Bild aus Ihrem Beitrag wurde entfernt. Begründung: ${reason}`, postLink(c.slug, pm.post_id));
    return true;
  }
  const needReason = (body) => {
    const reason = str(body.reason, 500);
    if (reason.length < 10) throw bad('reason_required', 'Bitte begründen Sie die Entscheidung (mindestens 10 Zeichen). Die Person sieht die Begründung.', { reason: 'Mindestens 10 Zeichen.' });
    return reason;
  };

  on('POST', '/api/posts/:pid/moderate', async ({ req, params, body }) => {
    const { post, ctx } = await postCtx(req, params.pid, { write: true });
    communities.need(ctx, 'moderator');
    await modLimit(ctx.user.id);
    const action = String(body.action || '');
    return await transaction(db, async () => {
      const p = await getPost(post.id);
      const self = p.author_id === ctx.user.id;
      if (['remove', 'decline'].includes(action) && !self && p.author_id && !await outranks(ctx, p.author_id)) throw forbidden('Inhalte von Personen mit gleicher oder höherer Rolle kann nur die Eigentümerin oder der Eigentümer entfernen.');
      if (action === 'remove') {
        if (p.status !== 'published') throw conflict('wrong_status', 'Nur veröffentlichte Beiträge können entfernt werden.');
        await removePost(p, ctx.user, ctx.m.role, needReason(body));
      } else if (action === 'approve' || action === 'decline') {
        if (p.status !== 'pending') throw conflict('wrong_status', 'Dieser Beitrag wartet nicht auf Freigabe.');
        if (action === 'approve') {
          await db.prepare("UPDATE community_posts SET status = 'published', published_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), p.id);
          await engagement(p.author_id, 'post_published', p.community_id, p.id, p.author_id);
          await communities.log(p.community_id, 'post_approved', ctx.user, ctx.m.role, { target: p.author_id });
          await notify([p.author_id], 'post', `Beitrag freigegeben: ${ctx.row.name}`, 'Ihr Beitrag ist jetzt für die Community sichtbar.', postLink(ctx.row.slug, p.id));
        } else {
          const reason = needReason(body);
          await deletions.moderated('moddecline', p.id, ctx.m.role);
          await db.prepare("UPDATE community_posts SET status = 'declined', removed_at = ?, removed_by = ?, removed_reason = ?, purge_after = ?, updated_at = ? WHERE id = ?")
            .run(now(), ctx.user.id, reason, plusDays(30), now(), p.id);
          await communities.log(p.community_id, 'post_declined', ctx.user, ctx.m.role, { target: p.author_id, detail: reason });
          await notify([p.author_id], 'moderation', `Beitrag nicht freigegeben: ${ctx.row.name}`, `Begründung: ${reason}`, `#/community/${ctx.row.slug}?tab=beitraege`);
        }
      } else if (['pin', 'unpin', 'lock', 'unlock'].includes(action)) {
        if (p.status !== 'published') throw conflict('wrong_status', 'Nur veröffentlichte Beiträge.');
        if (action === 'pin' && (await db.prepare("SELECT COUNT(*) AS n FROM community_posts WHERE community_id = ? AND pinned = 1 AND status = 'published'").get(p.community_id)).n >= 3) {
          throw conflict('too_many_pinned', 'Höchstens drei Beiträge können oben angeheftet sein. Lösen Sie zuerst einen anderen.');
        }
        const col = action.endsWith('pin') ? 'pinned' : 'comments_locked';
        const val = ['pin', 'lock'].includes(action) ? 1 : 0;
        await db.prepare(`UPDATE community_posts SET ${col} = ?, updated_at = ? WHERE id = ?`).run(val, now(), p.id);
        await communities.log(p.community_id, { pin: 'post_pinned', unpin: 'post_unpinned', lock: 'comments_locked', unlock: 'comments_unlocked' }[action], ctx.user, ctx.m.role, { target: p.author_id });
      } else throw bad('invalid_action', 'Unbekannte Aktion.');
      return { post: await postDto(await getPost(p.id), ctx) };
    });
  });

  // ---------- Likes, Speichern, Teilen ----------
  on('POST', '/api/posts/:pid/like', async ({ req, params }) => {
    const { post, ctx, user } = await postCtx(req, params.pid, { write: true });
    requireMember(ctx, 'Gefällt mir können nur Mitglieder der Community vergeben.');
    if (post.status !== 'published') throw conflict('wrong_status', 'Dieser Beitrag ist nicht veröffentlicht.');
    await likeLimit(user.id);
    await transaction(db, async () => {
      const r = await db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(post.id, user.id, now());
      // Eigene Likes zählen sichtbar, bringen aber nie ein Ereignis für das Belohnungssystem
      if (r.changes && post.author_id && post.author_id !== user.id) await engagement(post.author_id, 'like_received', post.community_id, post.id, user.id);
    });
    return { liked: true, likes: (await counts(post.id)).likes };
  });
  on('POST', '/api/posts/:pid/unlike', async ({ req, params }) => {
    const { post, user } = await postCtx(req, params.pid);
    if (!user) throw new HttpError(401, 'login_required', 'Bitte melden Sie sich zuerst an.');
    await transaction(db, async () => {
      await db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(post.id, user.id);
      await db.prepare("DELETE FROM engagement_events WHERE kind = 'like_received' AND ref_id = ? AND actor_id = ?").run(post.id, user.id);
    });
    return { liked: false, likes: (await counts(post.id)).likes };
  });
  on('POST', '/api/posts/:pid/save', async ({ req, params }) => {
    const { post, user } = await postCtx(req, params.pid);
    if (!user) throw new HttpError(401, 'login_required', 'Bitte melden Sie sich zuerst an.');
    if (post.status !== 'published') throw conflict('wrong_status', 'Dieser Beitrag ist nicht veröffentlicht.');
    if ((await db.prepare('SELECT COUNT(*) AS n FROM post_saves WHERE user_id = ?').get(user.id)).n >= 500) throw conflict('too_many', 'Sie haben schon 500 Beiträge gespeichert.');
    await db.prepare('INSERT INTO post_saves (user_id, post_id, created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(user.id, post.id, now());
    return { saved: true };
  });
  on('POST', '/api/posts/:pid/unsave', async ({ req, params }) => {
    const user = await requireUser(req);
    await db.prepare('DELETE FROM post_saves WHERE user_id = ? AND post_id = ?').run(user.id, str(params.pid, 60));
    return { saved: false };
  });

  /** Teilen innerhalb von CIRUNO: nur Beiträge aus öffentlichen Communities (sonst würden private Inhalte nach außen getragen) */
  on('GET', '/api/posts/:pid/share-targets', async ({ req, params }) => {
    const { user } = await postCtx(req, params.pid);
    if (!user) throw new HttpError(401, 'login_required', 'Bitte melden Sie sich zuerst an.');
    const rows = await db.prepare("SELECT c.* FROM community_members m JOIN communities c ON c.id = m.community_id WHERE m.user_id = ? AND c.status = 'active' ORDER BY c.name").all(user.id);
    const targets = [];
    for (const r of rows) if (!communities.postBlock(await ctxFor(r.id, user))) targets.push({ id: r.id, slug: r.slug, name: r.name });
    return { targets };
  });
  on('POST', '/api/posts/:pid/share', async ({ req, params, body }) => {
    const { post, ctx: sctx, user } = await postCtx(req, params.pid);
    if (!user) throw new HttpError(401, 'login_required', 'Bitte melden Sie sich zuerst an.');
    if (post.status !== 'published' || sctx.row.visibility !== 'public' || sctx.row.status !== 'active') throw forbidden('Nur Beiträge aus öffentlichen Communities können geteilt werden.');
    const target = await ctxFor(str(body.communityId, 60), user);
    if (!target) throw new HttpError(404, 'not_found', 'Diese Community gibt es nicht oder sie ist nicht sichtbar.');
    if (target.row.status !== 'active') throw conflict('not_active', 'Die Community ist nicht aktiv.');
    requireMember(target, 'Sie können nur in Communities teilen, in denen Sie Mitglied sind.');
    if (target.row.id === post.community_id) throw conflict('same_community', 'Der Beitrag ist schon in dieser Community.');
    await shareLimit(user.id);
    const sourceId = post.kind === 'share' && post.shared_post_id ? post.shared_post_id : post.id; // nie Kette aus Teilungen
    const res = await createPost(target, { title: '', body: body.body || '', images: [] }, { kind: 'share', sharedPostId: sourceId });
    const src = await getPost(sourceId);
    if (src?.author_id && src.author_id !== user.id && res.post.status === 'published') await engagement(src.author_id, 'post_shared', src.community_id, src.id, user.id);
    return res;
  });

  // ---------- Kommentare ----------
  on('POST', '/api/posts/:pid/comments', async ({ req, params, body }) => {
    const { post, ctx, user } = await postCtx(req, params.pid, { write: true });
    if (!user) throw new HttpError(401, 'login_required', 'Bitte melden Sie sich zuerst an.');
    const block = communities.commentBlock(ctx);
    if (block) throw forbidden(block);
    if (post.status !== 'published') throw conflict('wrong_status', 'Dieser Beitrag ist nicht veröffentlicht.');
    if (post.comments_locked) throw conflict('locked', 'Die Moderation hat die Kommentare zu diesem Beitrag geschlossen.');
    await commentLimit(user.id);
    const text = str(body.body, 2001);
    const fields = {};
    if (!text) fields.body = 'Bitte schreiben Sie einen Kommentar.';
    else if (text.length > 2000) fields.body = 'Höchstens 2.000 Zeichen.';
    else { const f = contentFlags(text); if (f.length) fields.body = `Bitte entfernen Sie ${f.join(' und ')}. Das ist auf CIRUNO nicht erlaubt.`; }
    let parent = null;
    if (body.parentId) {
      parent = await db.prepare("SELECT * FROM post_comments WHERE id = ? AND post_id = ? AND status = 'published'").get(str(body.parentId, 60), post.id);
      if (!parent) fields.parentId = 'Diesen Kommentar gibt es nicht mehr.';
      else if (parent.parent_id) fields.parentId = 'Auf Antworten kann man nicht weiter antworten. Antworten Sie auf den ursprünglichen Kommentar.';
    }
    if (Object.keys(fields).length) throw bad('invalid_comment', 'Bitte prüfen Sie den Kommentar.', fields);
    const since = new Date(clock().getTime() - 600000).toISOString();
    if (await db.prepare("SELECT 1 FROM post_comments WHERE author_id = ? AND post_id = ? AND body = ? AND created_at > ? AND status = 'published'").get(user.id, post.id, text, since)) {
      throw conflict('duplicate', 'Diesen Kommentar haben Sie gerade schon geschrieben.');
    }
    const id = `cm-${randomUUID().slice(0, 12)}`;
    await transaction(db, async () => {
      await db.prepare('INSERT INTO post_comments (id, post_id, community_id, parent_id, author_id, body, status, created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(id, post.id, post.community_id, parent?.id || null, user.id, text, 'published', now());
      await engagement(user.id, 'comment_published', post.community_id, id, user.id);
      const link = postLink(ctx.row.slug, post.id);
      if (parent && parent.author_id !== user.id) await notifyOnce(parent.author_id, 'post', `Neue Antwort in ${ctx.row.name}`, `${await pname(user.id)} hat auf Ihren Kommentar geantwortet.`, link);
      if (post.author_id && post.author_id !== user.id && post.author_id !== parent?.author_id) await notifyOnce(post.author_id, 'post', `Neuer Kommentar in ${ctx.row.name}`, `${await pname(user.id)} hat Ihren Beitrag kommentiert.`, link);
    });
    return { comment: await commentDto(await db.prepare('SELECT * FROM post_comments WHERE id = ?').get(id), ctx, post), commentCount: (await counts(post.id)).comments };
  });

  async function commentCtx(req, cid, write = false) {
    const c = await db.prepare('SELECT * FROM post_comments WHERE id = ?').get(str(cid, 60));
    if (!c || c.status !== 'published') throw new HttpError(404, 'not_found', 'Diesen Kommentar gibt es nicht.');
    const { post, ctx, user } = await postCtx(req, c.post_id, { write });
    return { c, post, ctx, user };
  }
  on('PATCH', '/api/comments/:cid', async ({ req, params, body }) => {
    const { c, post, ctx, user } = await commentCtx(req, params.cid, true);
    if (!user || c.author_id !== user.id) throw forbidden('Nur die Verfasserin oder der Verfasser kann den Kommentar bearbeiten.');
    if (communities.isMuted(ctx.m)) throw forbidden('Sie sind in dieser Community gerade eingeschränkt.');
    const text = str(body.body, 2001);
    if (!text || text.length > 2000) throw bad('invalid_comment', 'Bitte prüfen Sie den Kommentar.', { body: 'Zwischen 1 und 2.000 Zeichen.' });
    const f = contentFlags(text); if (f.length) throw bad('invalid_comment', 'Bitte prüfen Sie den Kommentar.', { body: `Bitte entfernen Sie ${f.join(' und ')}.` });
    await db.prepare('UPDATE post_comments SET body = ?, edited_at = ? WHERE id = ?').run(text, now(), c.id);
    return { comment: await commentDto(await db.prepare('SELECT * FROM post_comments WHERE id = ?').get(c.id), ctx, post) };
  });
  on('POST', '/api/comments/:cid/delete', async ({ req, params }) => {
    const { c, post, user } = await commentCtx(req, params.cid);
    if (!user || c.author_id !== user.id) throw forbidden('Nur die Verfasserin oder der Verfasser kann den Kommentar löschen.');
    await transaction(db, async () => await deletions.contentDeleted(user, 'comment', c.id, () => deleteComment(c.id)));
    return { ok: true, commentCount: (await counts(post.id)).comments };
  });
  on('POST', '/api/comments/:cid/remove', async ({ req, params, body }) => {
    const { c, post, ctx } = await commentCtx(req, params.cid, true);
    communities.need(ctx, 'moderator');
    if (c.author_id && c.author_id !== ctx.user.id && !await outranks(ctx, c.author_id)) throw forbidden('Inhalte von Personen mit gleicher oder höherer Rolle kann nur die Eigentümerin oder der Eigentümer entfernen.');
    const reason = needReason(body);
    await transaction(db, async () => await removeComment(c, ctx.user, ctx.m.role, reason));
    return { ok: true, commentCount: (await counts(post.id)).comments };
  });
  on('POST', '/api/comments/:cid/helpful', async ({ req, params, body }) => {
    const { c, post, ctx, user } = await commentCtx(req, params.cid, true);
    if (!user || post.author_id !== user.id) throw forbidden('Nur wer den Beitrag geschrieben hat, kann Kommentare als hilfreich markieren.');
    if (c.author_id === user.id) throw conflict('own_comment', 'Eigene Kommentare können Sie nicht als hilfreich markieren.');
    const on_ = body.helpful !== false;
    await transaction(db, async () => {
      await db.prepare('UPDATE post_comments SET helpful_at = ? WHERE id = ?').run(on_ ? now() : null, c.id);
      if (on_) await engagement(c.author_id, 'comment_marked_helpful', c.community_id, c.id, user.id);
      else await db.prepare("DELETE FROM engagement_events WHERE kind = 'comment_marked_helpful' AND ref_id = ?").run(c.id);
    });
    return { comment: await commentDto(await db.prepare('SELECT * FROM post_comments WHERE id = ?').get(c.id), ctx, post) };
  });

  // ---------- Meldungen in der Community (Moderation vor Ort, Team als zweite Stufe) ----------
  /** Prüft ein Meldeziel und liefert {targetId, communityId}. Wirft 404, wenn die Person es nicht sehen kann. */
  let chat = null; // Chat-Modul (wird nach dem Anlegen gesetzt, um Kreisbezüge zu vermeiden)
  async function reportTarget(req, type, rawId, body) {
    if (type === 'chat_message') return await chat.reportTarget(req, rawId);
    const user = await currentUser(req);
    const id = str(rawId, 60);
    if (type === 'post' || type === 'announcement') {
      const p = await getPost(id); const ctx = p && await ctxFor(p.community_id, user);
      if (!p || p.status !== 'published' || !canSee(p, ctx) || (type === 'announcement' && p.kind !== 'announcement')) throw new HttpError(404, 'not_found', NOT_FOUND);
      return { targetId: p.id, communityId: p.community_id, authorId: p.author_id };
    }
    if (type === 'comment') {
      const c = await db.prepare("SELECT * FROM post_comments WHERE id = ? AND status = 'published'").get(id);
      const p = c && await getPost(c.post_id); const ctx = p && await ctxFor(p.community_id, user);
      if (!c || !canSee(p, ctx)) throw new HttpError(404, 'not_found', 'Diesen Kommentar gibt es nicht.');
      return { targetId: c.id, communityId: c.community_id, authorId: c.author_id };
    }
    if (type === 'image') {
      const pm = await db.prepare('SELECT post_id FROM post_media WHERE media_id = ?').get(id);
      const p = pm && await getPost(pm.post_id); const ctx = p && await ctxFor(p.community_id, user);
      if (!p || p.status !== 'published' || !canSee(p, ctx)) throw new HttpError(404, 'not_found', 'Dieses Bild gibt es nicht.');
      return { targetId: id, communityId: p.community_id, authorId: p.author_id };
    }
    if (type === 'user') {
      // Personen werden nur im Zusammenhang einer gemeinsamen Community gemeldet
      const ctx = await ctxFor(str(body.communityId, 60), user);
      if (!ctx || !ctx.m) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
      if (!await communities.membership(ctx.row.id, id) || id === user.id) throw new HttpError(404, 'not_found', 'Diese Person ist nicht Mitglied dieser Community.');
      return { targetId: id, communityId: ctx.row.id, authorId: id };
    }
    throw bad('invalid_target', 'Das kann hier nicht gemeldet werden.');
  }
  /** Was wurde gemeldet? Für Team und Community-Moderation; nie Kontaktdaten. */
  async function info(type, id) {
    if (type === 'chat_message') return await chat.info(id);
    if (type === 'post' || type === 'announcement') {
      const p = await getPost(id);
      if (!p) return { missing: true, label: 'Beitrag (gelöscht)' };
      const c = await communities.getRow(p.community_id);
      return { label: p.title || (p.body ? `${p.body.slice(0, 80)}${p.body.length > 80 ? '…' : ''}` : '(ohne Text)'), body: p.body, status: p.status, removed: p.status === 'removed',
        author: await pname(p.author_id), community: { id: c.id, name: c.name, slug: c.slug }, link: postLink(c.slug, p.id), postId: p.id };
    }
    if (type === 'comment') {
      const cm = await db.prepare('SELECT * FROM post_comments WHERE id = ?').get(id);
      if (!cm) return { missing: true, label: 'Kommentar (gelöscht)' };
      const c = await communities.getRow(cm.community_id);
      return { label: cm.body ? `${cm.body.slice(0, 80)}${cm.body.length > 80 ? '…' : ''}` : '(gelöscht)', body: cm.body, status: cm.status, removed: cm.status !== 'published',
        author: await pname(cm.author_id), community: { id: c.id, name: c.name, slug: c.slug }, link: postLink(c.slug, cm.post_id), postId: cm.post_id };
    }
    if (type === 'image') {
      const pm = await db.prepare('SELECT post_id FROM post_media WHERE media_id = ?').get(id);
      if (!pm) return { missing: true, removed: true, label: 'Bild (entfernt)' };
      const p = await getPost(pm.post_id); const c = await communities.getRow(p.community_id);
      return { label: 'Bild in einem Beitrag', imageUrl: media.url(id), author: await pname(p.author_id), community: { id: c.id, name: c.name, slug: c.slug }, link: postLink(c.slug, p.id), postId: p.id };
    }
    if (type === 'user') return { label: await pname(id) };
    return { label: type };
  }
  /** Maßnahme aus einer Meldung heraus (Team oder Community-Moderation). true = umgesetzt */
  async function removeTarget(type, id, actor, actorRole, reason) {
    if (type === 'chat_message') return await chat.removeTarget(id, actor, actorRole, reason);
    if (type === 'post' || type === 'announcement') {
      const p = await getPost(id);
      if (!p || p.status !== 'published') return false;
      await removePost(p, actor, actorRole, reason); return true;
    }
    if (type === 'comment') {
      const c = await db.prepare("SELECT * FROM post_comments WHERE id = ? AND status = 'published'").get(id);
      if (!c) return false;
      await removeComment(c, actor, actorRole, reason); return true;
    }
    if (type === 'image') return await removeImage(id, actor, actorRole, reason);
    return false;
  }
  const COMMUNITY_REPORT_TYPES = ['post', 'announcement', 'comment', 'image', 'user', 'chat_message'];
  async function authorOf(type, id) {
    if (type === 'user') return id;
    if (type === 'chat_message') return await chat.authorOf(id);
    if (type === 'comment') return (await db.prepare('SELECT author_id FROM post_comments WHERE id = ?').get(id))?.author_id || null;
    if (type === 'image') return (await db.prepare('SELECT p.author_id FROM post_media pm JOIN community_posts p ON p.id = pm.post_id WHERE pm.media_id = ?').get(id))?.author_id || null;
    return (await getPost(id))?.author_id || null;
  }
  const escalated = async (rid) => !!await db.prepare("SELECT 1 FROM report_events WHERE report_id = ? AND action = 'escalated'").get(rid);
  async function reportEvent(rid, action, actor, detail) {
    await db.prepare("INSERT INTO report_events (report_id, action, actor_user_id, actor_role, detail, created_at) VALUES (?,?,?,'community',?,?)").run(rid, action, actor.id, detail ? String(detail).slice(0, 2000) : null, now());
  }

  on('GET', '/api/communities/:id/reports', async ({ req, params, query }) => {
    const ctx = await communityCtx(req, params.id);
    communities.need(ctx, 'moderator');
    const closed = query.get('status') === 'closed';
    const rows = await db.prepare(`SELECT * FROM reports WHERE community_id = ? AND target_type IN (${COMMUNITY_REPORT_TYPES.map(() => '?').join(',')})
      AND status ${closed ? "IN ('resolved', 'dismissed')" : "IN ('open', 'in_review')"} ORDER BY created_at ${closed ? 'DESC' : ''}, ins_seq ${closed ? 'DESC LIMIT 50' : ''}`).all(ctx.row.id, ...COMMUNITY_REPORT_TYPES);
    return {
      reports: await Promise.all(rows.map(async (r) => {
        const t = await info(r.target_type, r.target_id);
        const mine = await authorOf(r.target_type, r.target_id) === ctx.user.id;
        return {
          // Bewusst ohne meldende Person: Die Moderation der Community erfährt nicht, wer gemeldet hat.
          id: r.id, targetType: r.target_type, target: t, reason: r.reason, reasonLabel: REASON_LABEL[r.reason], details: r.details, status: r.status, createdAt: r.created_at,
          resolution: r.resolution, escalated: await escalated(r.id), ownContent: !!mine,
          history: (await db.prepare('SELECT action, actor_role, detail, created_at FROM report_events WHERE report_id = ? ORDER BY id').all(r.id))
            .map((e) => ({ action: e.action, by: e.actor_role === 'team' ? 'CIRUNO-Team' : e.actor_role === 'community' ? 'Moderation der Community' : e.actor_role === 'system' ? 'System' : 'Meldung', detail: e.actor_role === 'person' ? null : e.detail, at: e.created_at })),
        };
      })),
    };
  });

  on('POST', '/api/communities/:id/reports/:rid/decide', async ({ req, params, body }) => {
    const ctx = await communityCtx(req, params.id, { write: true });
    communities.need(ctx, 'moderator');
    const decision = String(body.decision || '');
    if (!['remove', 'resolve', 'dismiss', 'escalate'].includes(decision)) throw bad('invalid_decision', 'Bitte wählen Sie eine Entscheidung.');
    const note = str(body.note, 1000);
    if (note.length < 10) throw bad('note_required', 'Bitte begründen Sie die Entscheidung (mindestens 10 Zeichen).', { note: 'Mindestens 10 Zeichen.' });
    return await transaction(db, async () => {
      const r = await db.prepare('SELECT * FROM reports WHERE id = ? AND community_id = ?').get(str(params.rid, 60), ctx.row.id);
      if (!r || !COMMUNITY_REPORT_TYPES.includes(r.target_type)) throw new HttpError(404, 'not_found', 'Diese Meldung gibt es nicht.');
      if (!['open', 'in_review'].includes(r.status)) throw conflict('closed', 'Diese Meldung ist schon abgeschlossen.');
      if (await escalated(r.id)) throw conflict('escalated', 'Diese Meldung liegt beim CIRUNO-Team.');
      // Keine Entscheidung in eigener Sache
      const authorId = await authorOf(r.target_type, r.target_id);
      if (authorId === ctx.user.id) throw forbidden('Über Meldungen zu eigenen Inhalten entscheidet eine andere Person. Übergeben Sie die Meldung an das CIRUNO-Team.');
      if (decision === 'escalate') {
        await reportEvent(r.id, 'escalated', ctx.user, note);
        await db.prepare("UPDATE reports SET status = 'open', updated_at = ? WHERE id = ?").run(now(), r.id);
        return { ok: true, status: 'escalated' };
      }
      if (decision === 'remove') {
        if (r.target_type === 'user') throw bad('invalid_decision', 'Personen schränken Sie in der Mitgliederliste ein (stummschalten, entfernen oder sperren).');
        if (authorId && !await outranks(ctx, authorId)) throw forbidden('Inhalte von Personen mit gleicher oder höherer Rolle kann nur die Eigentümerin oder der Eigentümer entfernen.');
        if (!await removeTarget(r.target_type, r.target_id, ctx.user, ctx.m.role, note)) throw conflict('gone', 'Der Inhalt ist schon entfernt oder gelöscht.');
        await reportEvent(r.id, 'measure', ctx.user, `Inhalt entfernt: ${note}`);
      }
      const status = decision === 'dismiss' ? 'dismissed' : 'resolved';
      await db.prepare('UPDATE reports SET status = ?, resolution = ?, updated_at = ? WHERE id = ?').run(status, note, now(), r.id);
      await reportEvent(r.id, status, ctx.user, note);
      return { ok: true, status };
    });
  });

  // ---------- Entdecken ----------
  on('GET', '/api/communities-discover', async ({ req }) => {
    const user = await currentUser(req);
    const listable = "status = 'active' AND visibility IN ('public', 'private')";
    const mine = new Set(user ? (await db.prepare('SELECT community_id FROM community_members WHERE user_id = ?').all(user.id)).map((r) => r.community_id) : []);
    const followed = user ? (await db.prepare('SELECT tenant_id FROM tenant_followers WHERE user_id = ?').all(user.id)).map((r) => r.tenant_id) : [];
    const card = async (r) => ({ ...await communities.dto(r), member: mine.has(r.id) });
    const official = await db.prepare(`SELECT c.* FROM communities c JOIN tenants t ON t.id = c.official_tenant_id
      WHERE c.status = 'active' AND c.visibility = 'public' AND t.publication = 'published' AND t.status = 'active' ORDER BY c.name`).all();
    const local = followed.length
      ? await db.prepare(`SELECT * FROM communities WHERE ${listable} AND official_tenant_id IS NULL AND tenant_id IN (${followed.map(() => '?').join(',')}) ORDER BY name`).all(...followed)
      : [];
    const newest = (await db.prepare(`SELECT * FROM communities WHERE ${listable} ORDER BY created_at DESC, ins_seq DESC LIMIT 6`).all()).filter((r) => !mine.has(r.id));
    return { official: await Promise.all(official.map(card)), local: await Promise.all(local.map(card)), newest: await Promise.all(newest.map(card)), followsMunicipality: followed.length > 0 };
  });

  // ---------- Offizielle Gemeinde-Communities ----------
  async function tenantForOfficial(slug) {
    const t = await db.prepare('SELECT * FROM tenants WHERE slug = ?').get(str(slug, 80));
    if (!t || t.status !== 'active') throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht.');
    return t;
  }
  on('GET', '/api/municipalities/:slug/official-community', async ({ req, params }) => {
    const user = await currentUser(req);
    const t = await tenantForOfficial(params.slug);
    const role = user ? await tenancy.roleIn(t.id, user.id) : null;
    if (t.publication !== 'published' && !role) throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht.');
    const c = await db.prepare("SELECT * FROM communities WHERE official_tenant_id = ? AND status = 'active'").get(t.id);
    return { community: c ? { ...await communities.dto(c), member: !!(user && await communities.membership(c.id, user.id)) } : null,
      canCreate: !c && !!role && tenancy.RANK[role] >= tenancy.RANK.admin, needsPublication: t.publication !== 'published' };
  });
  on('POST', '/api/municipalities/:slug/official-community', async ({ req, params }) => {
    const user = await requireUser(req);
    const t = await tenantForOfficial(params.slug);
    const role = await tenancy.roleIn(t.id, user.id);
    if (!role) throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht.');
    if (tenancy.RANK[role] < tenancy.RANK.admin) throw forbidden('Die offizielle Community legen Inhaber/in und Verwaltung der Gemeinde an.');
    if (t.publication !== 'published') throw conflict('not_published', 'Veröffentlichen Sie zuerst das Gemeindeprofil.');
    const exists = await db.prepare('SELECT slug FROM communities WHERE official_tenant_id = ?').get(t.id);
    if (exists) throw conflict('exists', 'Diese Gemeinde hat schon eine offizielle Community.', { slug: exists.slug });
    const id = `c-${randomUUID().slice(0, 8)}`;
    let slug = communities.slugify(t.name);
    if (await db.prepare('SELECT 1 FROM communities WHERE slug = ?').get(slug)) slug = `${slug}-${randomUUID().slice(0, 4)}`;
    const ts = now();
    await transaction(db, async () => {
      await db.prepare(`INSERT INTO communities (id, slug, tenant_id, official_tenant_id, name, tagline, description, category, cover, visibility, join_policy, guidelines, place, created_by, created_at, updated_at, post_policy, comment_policy, post_review)
        VALUES (?,?,?,?,?,?,?,?,?,'public','open',?,?,?,?,?,'editors','members','none')`).run(id, slug, t.id, t.id, t.name, `Offizielle Mitteilungen von ${t.name}`,
        `Hier veröffentlicht ${t.name} Neuigkeiten, Veranstaltungen und öffentliche Informationen. Mitglieder können kommentieren.`, 'nachbarschaft', null,
        'Bleiben Sie sachlich und freundlich. Persönliche Anliegen an die Verwaltung bitte nicht hier, sondern über die Kontaktwege der Gemeinde.', t.name, user.id, ts, ts);
      await db.prepare("INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES (?,?,'owner',?)").run(id, user.id, ts);
      await communities.log(id, 'official_created', user, 'owner', { detail: t.name });
    });
    return { community: await communities.dto(await communities.getRow(id)) };
  });

  // ---------- Aufbewahrung: entfernte Inhalte nach Frist löschen, alte Uploads aufräumen ----------
  async function purge() {
    const ts = now();
    await transaction(db, async () => {
      for (const p of await db.prepare("SELECT id FROM community_posts WHERE status IN ('removed', 'declined') AND purge_after IS NOT NULL AND purge_after <= ?").all(ts)) {
        for (const r of await db.prepare('SELECT media_id FROM post_media WHERE post_id = ?').all(p.id)) await media.remove(r.media_id);
        await db.prepare("UPDATE community_posts SET title = '', body = '', link_url = NULL, removed_reason = NULL, purge_after = NULL WHERE id = ?").run(p.id);
      }
      await db.prepare("UPDATE post_comments SET body = '', removed_reason = NULL, purge_after = NULL WHERE status = 'removed' AND purge_after IS NOT NULL AND purge_after <= ?").run(ts);
      const old = new Date(clock().getTime() - UPLOAD_KEEP_HOURS * 3600000).toISOString();
      await media.removeWhere("owner_type = 'upload' AND created_at < ?", old);
    });
  }

  return { reportTarget, info, removeTarget, purge, COMMUNITY_REPORT_TYPES, createPost, eventAllowed, eventView, setChat(c) { chat = c; } };
}
