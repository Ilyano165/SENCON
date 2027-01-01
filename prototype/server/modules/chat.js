// Modul Chats: Community-Chats, Ankündigungskanäle und Veranstaltungs-Chats.
// Grundsätze:
// - Kein Kanal ohne Kontext. Wer lesen darf, wird bei jeder Anfrage live aus Mitgliedschaft (Community) bzw.
//   bestätigter Anmeldung (Veranstaltung) berechnet. Was jemand nicht sehen darf, antwortet mit 404.
// - Keine Direktnachrichten zwischen einzelnen Personen (offene Entscheidung P-02).
// - Das CIRUNO-Team kann Chats nicht mitlesen. Es sieht nur gemeldete Nachrichten in der Meldung.
// - Echtzeit über Server-Sent Events: Der Datenstrom enthält nur Signale (Kanal + Nummer), nie Inhalte.
//   Inhalte holt der Browser danach über die normale, berechtigungsgeprüfte API.
// - Lesestand nur für die eigene Anzeige „ungelesen“; keine Lesebestätigungen für andere.
import { createHash, randomUUID } from 'node:crypto';
import { HttpError, bad, forbidden, conflict, str, limiter, STREAM } from '../http.js';
import { transaction } from '../db.js';
import { MEDIA_MAX_BYTES, MEDIA_TYPES } from './media.js';

const RANK = { member: 1, editor: 2, moderator: 3, admin: 4, owner: 5 };
const ROLE_BADGE = { moderator: 'Moderation', admin: 'Administration', owner: 'Eigentümer/in' };
export const CHAT_MAX_TEXT = 2000;
const MAX_IMAGES = 4;
const MAX_LINKS = 3;
const EDIT_WINDOW_HOURS = 24;
const EVENT_READONLY_DAYS = 7;
const RETAIN_DAYS = 90;
const NEW_MEMBER_LINK_HOURS = 24;
const PAGE = 50;
const HEARTBEAT_MS = 25_000;
const MAX_STREAMS_PER_USER = 4;
const NOTIFY_MODES = ['all', 'replies', 'off'];
const NOTIFY_DEFAULT = { community: 'replies', announcements: 'all', event: 'all' };
const KIND_LABEL = { community: 'Community-Chat', announcements: 'Ankündigungen', event: 'Veranstaltungs-Chat' };
const NOT_FOUND = 'Diesen Chat gibt es nicht oder Sie haben keinen Zugang.';
const LINK_RE = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;

const hashKey = (...parts) => createHash('sha256').update(parts.join('|')).digest('base64url').slice(0, 16);

export function registerChat({ on, db, clock, requireUser, currentUser, communities, events, media, notify, social, deletions }) {
  const now = () => clock().toISOString();
  const later = (days) => new Date(clock().getTime() + days * 86400000).toISOString();
  const sendLimit = limiter(db, 'chat.sendLimit', 12, 60 * 1000, 'Sie schreiben sehr schnell. Bitte warten Sie einen Moment.');
  const hourLimit = limiter(db, 'chat.hourLimit', 300, 3600 * 1000, 'Sie haben in der letzten Stunde sehr viele Nachrichten geschrieben. Bitte machen Sie eine Pause.');
  const uploadLimit = limiter(db, 'chat.uploadLimit', 30, 3600 * 1000, 'Sie haben in der letzten Stunde schon viele Bilder hochgeladen.');
  const modLimit = limiter(db, 'chat.modLimit', 120, 3600 * 1000);
  const blockLimit = limiter(db, 'chat.blockLimit', 30, 3600 * 1000);

  const pname = async (uid) => (uid ? (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || 'Gelöschtes Konto' : 'Gelöschtes Konto');
  const userRow = async (uid) => (uid ? await db.prepare('SELECT id, first_name, role, provider_id FROM users WHERE id = ?').get(uid) : null);
  const getChannel = async (id) => await db.prepare('SELECT * FROM chat_channels WHERE id = ?').get(String(id || '').slice(0, 60));
  const getMessage = async (seq) => { const n = Number(seq); return Number.isSafeInteger(n) && n > 0 ? await db.prepare('SELECT * FROM chat_messages WHERE seq = ?').get(n) : null; };
  const isBanned = async (cid, uid) => !!await db.prepare('SELECT 1 FROM chat_bans WHERE channel_id = ? AND user_id = ?').get(cid, uid);
  const blockedBy = async (uid) => new Set((await db.prepare('SELECT blocked_id FROM user_blocks WHERE blocker_id = ?').all(uid)).map((r) => r.blocked_id));
  // Teilnahme = aktive Anmeldung ODER gültiges bzw. eingechecktes Ticket
  const hasActiveBooking = async (eid, uid) => !!await db.prepare(`SELECT 1 FROM bookings WHERE activity_id = ? AND user_id = ? AND status = 'active'
    UNION ALL SELECT 1 FROM tickets WHERE activity_id = ? AND holder_user_id = ? AND status IN ('valid','checked_in') LIMIT 1`).get(eid, uid, eid, uid);
  /** Nach einer Absage durch die Veranstaltung bleiben die bisher Angemeldeten lesend im Chat (wer sich selbst abmeldet, nicht) */
  const cancelledByEvent = async (eid, uid) => !!await db.prepare(`SELECT 1 FROM bookings WHERE activity_id = ? AND user_id = ? AND status = 'cancelled' AND cancel_reason = 'event_cancelled'
    UNION ALL SELECT 1 FROM tickets t JOIN activities a ON a.id = t.activity_id WHERE t.activity_id = ? AND t.holder_user_id = ? AND t.status = 'void' AND a.status = 'cancelled' LIMIT 1`).get(eid, uid, eid, uid);
  const nf = () => new HttpError(404, 'not_found', NOT_FOUND);

  /** Ende einer Veranstaltung (Ortszeit) */
  function eventEnd(ev) {
    if (!ev.rule_first) return null;
    let end = ev.rule_time || '23:59';
    try { end = JSON.parse(ev.details || '{}').end || end; } catch { /* Standard */ }
    const [y, m, d] = ev.rule_first.split('-').map(Number); const [h, mi] = end.split(':').map(Number);
    return new Date(y, m - 1, d, h, mi);
  }

  // ---------- Zugriff ----------
  /**
   * Zugriffskontext einer Person für einen Kanal; null = kein Zugang (wird als 404 behandelt).
   * Enthält, was die Person darf: lesen (immer, wenn ctx), schreiben (canPost), moderieren, verwalten.
   */
  async function ctxOf(ch, user) {
    const ctx = await channelCtx(ch, user);
    // Nach bestandener Prüfung: Kanal für diese Transaktion freigeben (Row-Level Security der Nachrichten, Migration 012)
    if (ctx) await db.grant('chat', ch.id);
    return ctx;
  }
  async function channelCtx(ch, user) {
    if (!ch || !user) return null;
    if (ch.kind === 'event') {
      const ev = await events.getEvent(ch.event_id);
      if (!ev) return null;
      const mrole = await events.manageRole(user, ev);
      const booked = await hasActiveBooking(ev.id, user.id) || (ev.status === 'cancelled' && await cancelledByEvent(ev.id, user.id));
      if (!mrole && !booked) return null;
      // Ausgesetzte oder (noch) nicht veröffentlichte Veranstaltungen: Chat nur für die Veranstalter sichtbar
      if (!mrole && !['published', 'completed', 'cancelled'].includes(ev.status)) return null;
      if (ch.status !== 'active' && mrole !== 'full') return null;
      const banned = !mrole && await isBanned(ch.id, user.id);
      const end = eventEnd(ev);
      let readOnly = null;
      if (ch.status !== 'active') readOnly = 'Der Chat ist ausgeschaltet.';
      else if (ev.status === 'cancelled') readOnly = 'Die Veranstaltung wurde abgesagt. Der Chat kann nur noch gelesen werden.';
      else if (ev.status !== 'published') readOnly = 'Die Veranstaltung ist nicht veröffentlicht. Der Chat kann gerade nur gelesen werden.';
      else if (end && clock().getTime() > end.getTime() + EVENT_READONLY_DAYS * 86400000) readOnly = `Die Veranstaltung ist seit mehr als ${EVENT_READONLY_DAYS} Tagen vorbei. Der Chat kann nur noch gelesen werden.`;
      const organizer = !!mrole;
      return {
        ch, user, kind: 'event', event: ev, organizer, banned, readOnly,
        canModerate: mrole === 'full', canManage: mrole === 'full',
        canPost: !banned && !readOnly,
        postBlock: banned ? 'Die Veranstaltung hat Sie von diesem Chat ausgeschlossen.' : readOnly,
        rank: mrole === 'full' ? RANK.admin : mrole ? RANK.editor : RANK.member,
      };
    }
    const c = await communities.getRow(ch.community_id);
    if (!c) return null;
    const m = await communities.membership(c.id, user.id);
    if (!m) return null; // Auch das CIRUNO-Team liest Chats nicht mit
    const rank = RANK[m.role];
    if (ch.status !== 'active' && rank < RANK.admin) return null;
    const banned = await isBanned(ch.id, user.id);
    const muted = communities.isMuted(m);
    let readOnly = null;
    if (ch.status !== 'active') readOnly = 'Der Kanal ist ausgeschaltet. Nur die Administration sieht ihn noch.';
    else if (c.status !== 'active') readOnly = c.status === 'archived' ? 'Die Community ist archiviert.' : 'Die Community ist vom CIRUNO-Team ausgesetzt.';
    let postBlock = readOnly;
    if (!postBlock && banned) postBlock = 'Die Moderation hat Sie von diesem Chat ausgeschlossen.';
    if (!postBlock && muted) postBlock = `Sie sind in dieser Community bis ${m.muted_until.slice(0, 10)} eingeschränkt und können nichts schreiben.`;
    if (!postBlock && ch.kind === 'announcements' && rank < RANK[ch.post_role]) postBlock = ch.post_role === 'moderator' ? 'Hier schreiben nur Moderation, Administration und Eigentümer/in.' : 'Hier schreiben nur Administration und Eigentümer/in.';
    return {
      ch, user, kind: ch.kind, community: c, m, rank, banned, readOnly,
      canModerate: rank >= RANK.moderator && c.status === 'active', canManage: rank >= RANK.admin,
      canPost: !postBlock, postBlock, joinedAt: m.joined_at,
    };
  }
  /** Kanal laden und Zugriff prüfen; ausgeschlossene Personen sehen nur den Hinweis */
  async function access(req, id, { write = false } = {}) {
    const user = await requireUser(req);
    const ch = await getChannel(id);
    const ctx = await ctxOf(ch, user);
    if (!ctx) throw nf();
    if (ctx.banned && ctx.kind === 'event') throw forbidden('Die Veranstaltung hat Sie von diesem Chat ausgeschlossen.');
    if (write && !ctx.canPost) throw forbidden(ctx.postBlock || 'Hier können Sie nicht schreiben.');
    return ctx;
  }
  /** Darf die Moderation (ctx) Inhalte dieser Person entfernen bzw. sie ausschließen? */
  async function outranks(ctx, authorId) {
    if (!authorId || authorId === ctx.user.id) return false;
    if (ctx.kind === 'event') {
      const a = await userRow(authorId);
      return !(a && await events.manageRole(a, ctx.event)); // Veranstalter schließen sich nicht gegenseitig aus
    }
    if (ctx.rank >= RANK.owner) return true;
    return ctx.rank > await communities.rank(ctx.community.id, authorId);
  }

  /** Wer einen Kanal lesen darf (für Benachrichtigungen und Echtzeit-Signale) */
  async function audience(ch) {
    let ids;
    if (ch.kind === 'event') {
      const ev = await events.getEvent(ch.event_id);
      if (!ev) return [];
      ids = [...(await db.asSystem(() => db.prepare(`SELECT user_id FROM bookings WHERE activity_id = ? AND (status = 'active' OR (? = 'cancelled' AND cancel_reason = 'event_cancelled'))
        UNION SELECT holder_user_id FROM tickets WHERE activity_id = ? AND (status IN ('valid','checked_in') OR (? = 'cancelled' AND status = 'void'))`).all(ev.id, ev.status, ev.id, ev.status))).map((r) => r.user_id), ...await events.organizerUserIds(ev)];
    } else ids = (await db.prepare('SELECT user_id FROM community_members WHERE community_id = ?').all(ch.community_id)).map((r) => r.user_id);
    const banned = new Set((await db.prepare('SELECT user_id FROM chat_bans WHERE channel_id = ?').all(ch.id)).map((r) => r.user_id));
    return [...new Set(ids.filter(Boolean))].filter((id) => !banned.has(id));
  }

  // ---------- Darstellung ----------
  async function titleOf(ch) {
    if (ch.kind === 'event') return (await events.getEvent(ch.event_id))?.title || 'Veranstaltung';
    const c = await communities.getRow(ch.community_id);
    return ch.kind === 'announcements' ? `${c?.name} · Ankündigungen` : c?.name || 'Community';
  }
  async function contextOf(ch) {
    if (ch.kind === 'event') {
      const ev = await events.getEvent(ch.event_id);
      let place = '';
      try { place = JSON.parse(ev.details || '{}').place?.name || ''; } catch { /* leer */ }
      // Ohne Adresse: Wer angemeldet ist, sieht sie auf der Veranstaltungsseite (dort gelten die Regeln für Einladungen)
      return { type: 'event', id: ev.id, name: ev.title, date: ev.rule_first, time: ev.rule_time, placeName: place, status: ev.status, link: `#/veranstaltung/${ev.id}`, cover: (() => { try { return JSON.parse(ev.details || '{}').cover || null; } catch { return null; } })() };
    }
    const c = await communities.getRow(ch.community_id);
    return { type: 'community', id: c.id, slug: c.slug, name: c.name, cover: c.cover, avatarUrl: media.url(c.avatar_media_id), official: !!c.official_tenant_id, link: `#/community/${c.slug}` };
  }
  async function channelDto(ch) {
    return { id: ch.id, kind: ch.kind, kindLabel: KIND_LABEL[ch.kind], title: await titleOf(ch), status: ch.status, postRole: ch.post_role, context: await contextOf(ch) };
  }
  async function readRow(ch, uid) { return await db.prepare('SELECT * FROM chat_reads WHERE channel_id = ? AND user_id = ?').get(ch.id, uid); }
  async function notifyMode(ch, uid) {
    const r = await readRow(ch, uid);
    if (r?.muted_until && r.muted_until > now()) return 'off';
    return r?.notify || NOTIFY_DEFAULT[ch.kind];
  }

  async function makeDtoFn(ctx) {
    const blocked = await blockedBy(ctx.user.id);
    const badges = new Map();
    const badge = async (uid) => {
      if (!uid) return null;
      if (!badges.has(uid)) {
        let b = null;
        if (ctx.kind === 'event') { const a = await userRow(uid); if (a && await events.manageRole(a, ctx.event)) b = 'Veranstaltung'; }
        else { const m = await communities.membership(ctx.community.id, uid); b = m ? ROLE_BADGE[m.role] || null : null; }
        badges.set(uid, b);
      }
      return badges.get(uid);
    };
    const official = ctx.kind !== 'event' && ctx.community.official_tenant_id ? ctx.community.name : null;
    async function author(row) {
      if (row.ref_type === 'municipal_post' && official) return { name: official, initial: official[0], badge: 'Offiziell', key: hashKey(ctx.ch.id, 'official') };
      const n = await pname(row.author_id);
      return { name: n, initial: (n[0] || '?').toUpperCase(), badge: await badge(row.author_id), key: hashKey(ctx.ch.id, row.author_id || 'x') };
    }
    async function excerpt(seq) {
      const r = seq && await db.prepare('SELECT seq, author_id, body, status, ref_type FROM chat_messages WHERE seq = ? AND channel_id = ?').get(seq, ctx.ch.id);
      if (!r) return { seq, missing: true, text: 'Nachricht nicht mehr vorhanden' };
      if (r.status === 'deleted') return { seq: r.seq, author: (await author(r)).name, text: 'Nachricht gelöscht', gone: true };
      if (r.status === 'removed') return { seq: r.seq, author: (await author(r)).name, text: 'Von der Moderation entfernt', gone: true };
      if (r.author_id && blocked.has(r.author_id)) return { seq: r.seq, author: 'Blockierte Person', text: 'Ausgeblendet', gone: true };
      const t = r.body || (await db.prepare('SELECT 1 FROM chat_message_media WHERE message_seq = ?').get(r.seq) ? 'Bild' : '');
      return { seq: r.seq, author: (await author(r)).name, text: t.length > 90 ? `${t.slice(0, 90)}…` : t };
    }
    async function ref(row) {
      if (!row.ref_type) return null;
      if (row.ref_type === 'event') return { type: 'event', event: await social.eventView(row.ref_id, ctx.user) };
      const p = await db.prepare('SELECT p.id, p.title, p.category, p.status, t.slug FROM tenant_posts p JOIN tenants t ON t.id = p.tenant_id WHERE p.id = ?').get(row.ref_id);
      if (!p || p.status !== 'published') return { type: 'municipal_post', unavailable: true };
      return { type: 'municipal_post', title: p.title, category: p.category, link: `#/gemeinde/${p.slug}/mitteilung/${p.id}` };
    }
    const editable = async (row) => row.status === 'published' && !ctx.readOnly && !row.ref_type
      && clock().getTime() - new Date(row.created_at).getTime() < EDIT_WINDOW_HOURS * 3600000 && !await openReport(row.seq);
    return async function dto(row) {
      const mine = !!row.author_id && row.author_id === ctx.user.id;
      const base = {
        seq: row.seq, createdAt: row.created_at, editedAt: row.edited_at, mine, author: await author(row), important: !!row.important,
        replyTo: row.reply_to ? await excerpt(row.reply_to) : null, status: row.status,
      };
      if (row.status === 'deleted') return { ...base, deleted: true, text: null, images: [] };
      if (row.status === 'removed') return { ...base, removed: true, text: mine ? row.body : null, removedReason: mine ? row.removed_reason : null, images: [] };
      if (row.author_id && !mine && blocked.has(row.author_id)) return { ...base, blocked: true, text: null, images: [], important: false, canUnblock: true };
      const images = (await Promise.all((await db.prepare('SELECT media_id, alt FROM chat_message_media WHERE message_seq = ? ORDER BY position').all(row.seq))
        .map(async (m) => { const r = await db.prepare('SELECT width, height FROM media WHERE id = ?').get(m.media_id); return r ? { id: m.media_id, url: media.url(m.media_id), alt: m.alt, width: r.width, height: r.height } : null; }))).filter(Boolean);
      const canModerate = ctx.canModerate && !mine && await outranks(ctx, row.author_id);
      return {
        ...base, text: row.body, images, ref: await ref(row),
        canEdit: mine && await editable(row), canDelete: mine, canReport: !mine && !!row.author_id,
        canRemove: canModerate && !ctx.readOnly, canBan: canModerate && !!row.author_id && row.ref_type !== 'municipal_post',
        canBlock: !mine && !!row.author_id && row.ref_type !== 'municipal_post',
      };
    };
  }
  // Nur Ja/Nein: Die Verfasserin sieht fremde Meldungen nicht (Row-Level Security), die Bearbeitungssperre braucht aber die Auskunft
  const openReport = async (seq) => !!(await db.prepare("SELECT ciruno_report_exists('chat_message', ?, true) AS v").get(String(seq))).v;

  async function unreadCount(ch, uid, last) {
    return (await db.prepare(`SELECT COUNT(*) AS n FROM chat_messages WHERE channel_id = ? AND seq > ? AND status = 'published'
      AND (author_id IS NULL OR author_id <> ?) AND (author_id IS NULL OR author_id NOT IN (SELECT blocked_id FROM user_blocks WHERE blocker_id = ?))`).get(ch.id, last, uid, uid)).n;
  }
  async function importantUnread(ch, uid, last) {
    if (ch.kind !== 'announcements') return 0;
    return (await db.prepare("SELECT COUNT(*) AS n FROM chat_messages WHERE channel_id = ? AND seq > ? AND status = 'published' AND important = 1").get(ch.id, last)).n;
  }

  // ---------- Übersicht ----------
  /** Alle Kanäle, die eine Person lesen darf (ohne ausgeschaltete) */
  async function channelsFor(user) {
    const community = await db.prepare(`SELECT ch.* FROM chat_channels ch JOIN community_members m ON m.community_id = ch.community_id AND m.user_id = ?
      WHERE ch.status = 'active'`).all(user.id);
    // Veranstaltungen: eigene Anmeldungen und verwaltete Veranstaltungen (Zugang wird einzeln geprüft)
    const booked = await db.prepare(`SELECT DISTINCT ch.* FROM chat_channels ch WHERE ch.status = 'active' AND ch.event_id IN (
      SELECT activity_id FROM bookings WHERE user_id = ? AND (status = 'active' OR cancel_reason = 'event_cancelled')
      UNION SELECT activity_id FROM tickets WHERE holder_user_id = ? AND status IN ('valid','checked_in','void'))`).all(user.id, user.id);
    const seen = new Set(booked.map((c) => c.id));
    const managed = (await db.prepare("SELECT * FROM chat_channels WHERE kind = 'event' AND status = 'active'").all()).filter((c) => !seen.has(c.id));
    return (await Promise.all([...community, ...booked, ...managed].map(async (ch) => await ctxOf(ch, user)))).filter((c) => c && !c.banned);
  }
  async function overview(user) {
    const items = await Promise.all((await channelsFor(user)).map(async (ctx) => {
      const ch = ctx.ch;
      const r = await readRow(ch, user.id);
      const last = await db.prepare("SELECT * FROM chat_messages WHERE channel_id = ? AND status = 'published' AND (author_id IS NULL OR author_id NOT IN (SELECT blocked_id FROM user_blocks WHERE blocker_id = ?)) ORDER BY seq DESC LIMIT 1").get(ch.id, user.id);
      let preview = null;
      if (last) {
        const dto = await (await makeDtoFn(ctx))(last);
        const text = last.body || (dto.images?.length ? 'Bild' : dto.ref ? (dto.ref.title || dto.ref.event?.title || 'Hinweis') : '');
        preview = { at: last.created_at, author: dto.mine ? 'Sie' : dto.author.name, text: text.length > 80 ? `${text.slice(0, 80)}…` : text, important: !!last.important };
      }
      const lastSeq = r?.last_seq || 0;
      return { ...await channelDto(ch), unread: await unreadCount(ch, user.id, lastSeq), importantUnread: await importantUnread(ch, user.id, lastSeq), last: preview,
        muted: await notifyMode(ch, user.id) === 'off', readOnly: !!ctx.readOnly, canPost: ctx.canPost, activity: last?.created_at || ch.created_at };
    }));
    items.sort((a, b) => (a.activity < b.activity ? 1 : a.activity > b.activity ? -1 : 0));
    return items;
  }
  on('GET', '/api/chats', async ({ req }) => {
    const u = await requireUser(req);
    const chats = await overview(u);
    return { chats, unread: chats.filter((c) => !c.muted).reduce((s, c) => s + c.unread, 0), directMessages: false };
  });
  on('GET', '/api/chats/unread', async ({ req }) => {
    const u = await requireUser(req);
    const items = await channelsFor(u);
    let n = 0;
    for (const ctx of items) { if (await notifyMode(ctx.ch, u.id) === 'off') continue; n += await unreadCount(ctx.ch, u.id, (await readRow(ctx.ch, u.id))?.last_seq || 0); }
    return { unread: n };
  });

  // ---------- Kanal und Nachrichten lesen ----------
  on('GET', '/api/chat/channels/:id', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    const r = await readRow(ctx.ch, ctx.user.id);
    const max = (await db.prepare('SELECT MAX(seq) AS s FROM chat_messages WHERE channel_id = ?').get(ctx.ch.id)).s || 0;
    const rules = ctx.kind === 'event'
      ? 'Dieser Chat ist nur für angemeldete Teilnehmende und die Veranstaltung. Bitte bleiben Sie freundlich und teilen Sie keine privaten Adressen oder Telefonnummern.'
      : (ctx.community.guidelines || 'Bitte bleiben Sie freundlich und teilen Sie keine privaten Adressen oder Telefonnummern.');
    return {
      channel: await channelDto(ctx.ch),
      me: {
        canPost: ctx.canPost, postBlock: ctx.postBlock || null, canModerate: ctx.canModerate, canManage: ctx.canManage, readOnly: ctx.readOnly || null,
        notify: r?.notify || NOTIFY_DEFAULT[ctx.kind], notifyDefault: NOTIFY_DEFAULT[ctx.kind], mutedUntil: r?.muted_until && r.muted_until > now() ? r.muted_until : null,
        lastRead: r?.last_seq || 0, canImportant: ctx.kind === 'announcements' && ctx.canPost,
        canShareEvent: ctx.kind !== 'event' && ctx.canPost,
      },
      lastSeq: max, rules, maxText: CHAT_MAX_TEXT, maxImages: MAX_IMAGES,
      members: ctx.kind === 'event' ? null : Number((await db.prepare('SELECT ciruno_community_member_count(?) AS n').get(ctx.community.id)).n),
    };
  });
  on('GET', '/api/chat/channels/:id/messages', async ({ req, params, query }) => {
    const ctx = await access(req, params.id);
    const limit = Math.min(Math.max(Number(query.get('limit')) || PAGE, 1), 100);
    const before = Number(query.get('before')) || 0; const after = Number(query.get('after')) || 0;
    let rows;
    if (after > 0) rows = await db.prepare('SELECT * FROM chat_messages WHERE channel_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?').all(ctx.ch.id, after, limit + 1);
    else rows = await db.prepare(`SELECT * FROM chat_messages WHERE channel_id = ? ${before > 0 ? 'AND seq < ?' : ''} ORDER BY seq DESC LIMIT ?`).all(...(before > 0 ? [ctx.ch.id, before, limit + 1] : [ctx.ch.id, limit + 1]));
    const hasMore = rows.length > limit;
    rows = rows.slice(0, limit);
    if (!after) rows.reverse();
    const dto = await makeDtoFn(ctx);
    return { messages: await Promise.all(rows.map(dto)), hasMore, lastSeq: (await db.prepare('SELECT MAX(seq) AS s FROM chat_messages WHERE channel_id = ?').get(ctx.ch.id)).s || 0 };
  });
  /** Geänderte Nachrichten (Bearbeiten, Löschen, Entfernen) einzeln nachladen */
  on('GET', '/api/chat/messages/:seq', async ({ req, params }) => {
    const row = await getMessage(params.seq);
    if (!row) throw nf();
    const ctx = await access(req, row.channel_id);
    return { message: await (await makeDtoFn(ctx))(row) };
  });

  // ---------- Schreiben ----------
  function cleanText(raw) {
    if (raw !== undefined && typeof raw !== 'string') throw bad('invalid_text', 'Die Nachricht konnte nicht gelesen werden.');
    const t = (raw || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\n{4,}/g, '\n\n\n').trim();
    if (t.length > CHAT_MAX_TEXT) throw bad('too_long', `Die Nachricht ist zu lang (höchstens ${CHAT_MAX_TEXT} Zeichen).`, { text: `Höchstens ${CHAT_MAX_TEXT} Zeichen.` });
    return t;
  }
  /** Inhaltsregeln: keine Kontonummern oder Zahlungsaufforderungen; Links begrenzt, für neue Mitglieder gesperrt */
  function checkContent(ctx, text) {
    if (/\bDE\d{2}[\s\d]{12,}/i.test(text) || /\bIBAN\b/i.test(text) || /(überweis|vorkasse|im voraus|vorab bezahl|paypal)/i.test(text)) {
      throw bad('content_flag', 'Bitte keine Kontonummern oder Zahlungsaufforderungen in Chats. So schützen wir alle vor Betrug.', { text: 'Bitte entfernen Sie Kontonummer bzw. Zahlungsaufforderung.' });
    }
    const links = text.match(LINK_RE) || [];
    if (links.length > MAX_LINKS) throw bad('too_many_links', `Höchstens ${MAX_LINKS} Links pro Nachricht.`, { text: `Höchstens ${MAX_LINKS} Links.` });
    if (links.length && ctx.kind !== 'event' && ctx.rank < RANK.editor && ctx.joinedAt
      && clock().getTime() - new Date(ctx.joinedAt).getTime() < NEW_MEMBER_LINK_HOURS * 3600000) {
      throw bad('new_member_links', 'Neue Mitglieder können Links erst nach 24 Stunden teilen. So schützen wir den Chat vor Werbung.', { text: 'Bitte ohne Link.' });
    }
  }

  on('POST', '/api/chat/channels/:id/messages', async ({ req, params, body }) => {
    const ctx = await access(req, params.id, { write: true });
    const u = ctx.user;
    const clientId = body.clientId === undefined || body.clientId === null ? null : String(body.clientId);
    if (clientId !== null && !/^[A-Za-z0-9_-]{8,64}$/.test(clientId)) throw bad('invalid_client_id', 'Ungültige Kennung der Nachricht.');
    // Idempotent: derselbe Sendeversuch liefert dieselbe Nachricht
    if (clientId) {
      const dup = await db.prepare('SELECT * FROM chat_messages WHERE channel_id = ? AND author_id = ? AND client_id = ?').get(ctx.ch.id, u.id, clientId);
      if (dup) return { message: await (await makeDtoFn(ctx))(dup), duplicate: true };
    }
    const text = cleanText(body.text);
    const uploads = Array.isArray(body.images) ? body.images.slice(0, MAX_IMAGES + 1) : [];
    if (uploads.length > MAX_IMAGES) throw bad('too_many_images', `Höchstens ${MAX_IMAGES} Bilder pro Nachricht.`);
    let refEvent = null;
    if (body.eventId) {
      if (ctx.kind === 'event') throw bad('invalid_ref', 'In einem Veranstaltungs-Chat ist die Veranstaltung schon verknüpft.');
      refEvent = await social.eventAllowed(body.eventId, ctx.community.id);
      if (!refEvent) throw bad('invalid_ref', 'Diese Veranstaltung kann hier nicht geteilt werden. Private Einladungen und Termine anderer Communities sind ausgeschlossen.', { eventId: 'Nicht teilbar.' });
    }
    if (!text && !uploads.length && !refEvent) throw bad('empty', 'Bitte schreiben Sie eine Nachricht.', { text: 'Bitte schreiben Sie etwas.' });
    checkContent(ctx, text);
    const important = body.important === true;
    if (important && ctx.kind !== 'announcements') throw bad('invalid_important', 'Als „wichtig“ markieren lassen sich nur Ankündigungen.');
    let replyTo = null;
    if (body.replyTo !== undefined && body.replyTo !== null) {
      const r = await getMessage(body.replyTo);
      if (!r || r.channel_id !== ctx.ch.id) throw bad('invalid_reply', 'Diese Nachricht gibt es in diesem Chat nicht.');
      if (ctx.kind === 'announcements') throw bad('invalid_reply', 'Auf Ankündigungen kann man nicht antworten.');
      replyTo = r;
    }
    await sendLimit(`${u.id}|${ctx.ch.id}`); await hourLimit(u.id);
    if (text) {
      const since = new Date(clock().getTime() - 120000).toISOString();
      const same = await db.prepare("SELECT 1 FROM chat_messages WHERE channel_id = ? AND author_id = ? AND body = ? AND status = 'published' AND created_at >= ? ORDER BY seq DESC LIMIT 1").get(ctx.ch.id, u.id, text, since);
      if (same) throw conflict('duplicate', 'Diese Nachricht haben Sie gerade schon geschickt.');
    }
    const ts = now();
    const seq = await transaction(db, async () => {
      const { seq: s } = await db.prepare(`INSERT INTO chat_messages (channel_id, author_id, client_id, body, reply_to, important, ref_type, ref_id, created_at)
        VALUES (?,?,?,?,?,?,?,?,?) RETURNING seq`).get(ctx.ch.id, u.id, clientId, text, replyTo?.seq || null, important ? 1 : 0, refEvent ? 'event' : null, refEvent?.id || null, ts);
      for (const [i, item] of uploads.entries()) {
        const id = typeof item === 'string' ? item : str(item?.id, 60);
        const alt = typeof item === 'object' && item ? str(item.alt, 200) : '';
        const m = await db.prepare("SELECT id FROM media WHERE id = ? AND owner_type = 'upload' AND owner_id = ?").get(String(id).slice(0, 60), `chat:${ctx.ch.id}|${u.id}`);
        if (!m) throw bad('invalid_image', 'Ein Bild gehört nicht zu diesem Chat oder ist abgelaufen. Bitte laden Sie es neu hoch.');
        await db.prepare("UPDATE media SET owner_type = 'chat', owner_id = ?, purpose = 'chat' WHERE id = ?").run(`${ctx.ch.id}|${s}`, m.id);
        await db.prepare('INSERT INTO chat_message_media (message_seq, media_id, position, alt) VALUES (?,?,?,?)').run(s, m.id, i, alt);
      }
      await markRead(ctx.ch, u.id, s);
      await notifyNew(ctx, { seq: s, text, important, replyTo, authorId: u.id, images: uploads.length });
      return s;
    });
    await signal(ctx.ch, { type: 'message', channelId: ctx.ch.id, seq });
    return { message: await (await makeDtoFn(ctx))(await getMessage(seq)) };
  });

  /** Benachrichtigungen ohne Flut: höchstens eine ungelesene Chat-Benachrichtigung pro Kanal und Person. */
  async function notifyNew(ctx, { seq, text, important, replyTo, authorId, images, skip = new Set(), authorName }) {
    const ch = ctx.ch;
    const link = `#/chat/${ch.id}`;
    const title = await titleOf(ch);
    const who = authorName || await pname(authorId);
    const snippet = text ? (text.length > 140 ? `${text.slice(0, 140)}…` : text) : images ? 'Bild' : 'Hinweis';
    const pending = db.prepare("SELECT 1 FROM notifications WHERE user_id = ? AND kind = 'chat' AND link = ? AND read_at IS NULL");
    // Zustand der EMPFÄNGER (Blockierungen, Stummschaltung, offene Benachrichtigungen) liest der Code als Systemarbeit:
    // Row-Level Security zeigt der schreibenden Person sonst nur ihre eigenen Zeilen (Migration 012). Nach außen geht nur die Zustellung.
    await db.asSystem(async () => { for (const uid of await audience(ch)) {
      if (uid === authorId || skip.has(uid)) continue;
      if (authorId && await db.prepare('SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').get(uid, authorId)) continue;
      const mode = await notifyMode(ch, uid);
      if (mode === 'off') continue;
      const isReply = replyTo && replyTo.author_id === uid;
      const relevant = important || isReply || mode === 'all';
      if (!relevant) continue;
      if (!important && await pending.get(uid, link)) continue; // schon eine ungelesene Benachrichtigung für diesen Chat
      const t = important ? `Wichtig: ${title}` : isReply ? `${who} hat Ihnen geantwortet` : `Neu in ${title}`;
      await notify([uid], 'chat', t, isReply ? `In ${title}: ${snippet}` : `${who}: ${snippet}`, link);
    } });
    return seq;
  }
  async function markRead(ch, uid, seq) {
    await db.prepare(`INSERT INTO chat_reads (channel_id, user_id, last_seq) VALUES (?,?,?)
      ON CONFLICT(channel_id, user_id) DO UPDATE SET last_seq = GREATEST(chat_reads.last_seq, excluded.last_seq)`).run(ch.id, uid, seq);
  }

  on('POST', '/api/chat/channels/:id/uploads', async ({ req, params, body: upload }) => {
    const ctx = await access(req, params.id, { write: true });
    await uploadLimit(ctx.user.id);
    const owner = `chat:${ctx.ch.id}|${ctx.user.id}`;
    const open = (await db.prepare("SELECT COUNT(*) AS n FROM media WHERE owner_type = 'upload' AND owner_id = ?").get(owner)).n;
    if (open >= 8) throw conflict('too_many_uploads', 'Sie haben schon mehrere Bilder hochgeladen, die noch nicht verschickt sind.');
    const m = await transaction(db, async () => await media.store({ ownerType: 'upload', ownerId: owner, purpose: 'chat', upload, userId: ctx.user.id }));
    return { upload: { id: m.id, url: media.url(m.id), width: m.width, height: m.height } };
  }, { raw: { types: MEDIA_TYPES, max: MEDIA_MAX_BYTES } });
  on('DELETE', '/api/chat/uploads/:mid', async ({ req, params }) => {
    const u = await requireUser(req);
    const m = await db.prepare("SELECT id, owner_id FROM media WHERE id = ? AND owner_type = 'upload'").get(str(params.mid, 60));
    if (!m || !m.owner_id.startsWith('chat:') || m.owner_id.split('|')[1] !== u.id) throw new HttpError(404, 'not_found', 'Dieses Bild gibt es nicht.');
    await media.remove(m.id);
    return { ok: true };
  });
  // Chat-Bilder: nur für Personen mit Zugang zum Kanal; das Team nur bei gemeldeten Nachrichten
  media.registerOwner('chat', async (row, u) => {
    if (!u) return false;
    const [cid, seq] = row.owner_id.split('|');
    const msg = await getMessage(seq);
    if (!msg || msg.channel_id !== cid) return false;
    if (u.role === 'team' && await db.prepare("SELECT 1 FROM reports WHERE target_type = 'chat_message' AND target_id = ?").get(String(msg.seq))) return 'private';
    const ctx = await ctxOf(await getChannel(cid), u);
    if (!ctx || (ctx.banned && ctx.kind === 'event')) return false;
    if (msg.status !== 'published' && msg.author_id !== u.id) return false;
    return 'private';
  });

  // ---------- Lesestand und Einstellungen ----------
  on('POST', '/api/chat/channels/:id/read', async ({ req, params, body }) => {
    const ctx = await access(req, params.id);
    const max = (await db.prepare('SELECT MAX(seq) AS s FROM chat_messages WHERE channel_id = ?').get(ctx.ch.id)).s || 0;
    const seq = Math.min(Math.max(Number(body.seq) || max, 0), max);
    await markRead(ctx.ch, ctx.user.id, seq);
    // Ungelesene Chat-Benachrichtigungen dieses Kanals gelten damit als gelesen
    if (seq >= max) await db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND kind = 'chat' AND link = ? AND read_at IS NULL").run(now(), ctx.user.id, `#/chat/${ctx.ch.id}`);
    await signalUser(ctx.user.id, { type: 'read', channelId: ctx.ch.id, seq });
    return { ok: true, lastRead: (await readRow(ctx.ch, ctx.user.id)).last_seq };
  });
  on('PUT', '/api/chat/channels/:id/settings', async ({ req, params, body }) => {
    const ctx = await access(req, params.id);
    const notifyVal = body.notify === undefined ? undefined : body.notify;
    if (notifyVal !== undefined && !NOTIFY_MODES.includes(notifyVal)) throw bad('invalid_notify', 'Bitte wählen Sie, worüber Sie benachrichtigt werden.');
    let muted;
    if (body.muteDays !== undefined) {
      const d = Number(body.muteDays);
      if (![0, 1, 7, 30].includes(d)) throw bad('invalid_mute', 'Bitte wählen Sie 1, 7 oder 30 Tage.');
      muted = d ? later(d) : null;
    }
    await db.prepare('INSERT INTO chat_reads (channel_id, user_id, last_seq) VALUES (?,?,0) ON CONFLICT(channel_id, user_id) DO NOTHING').run(ctx.ch.id, ctx.user.id);
    if (notifyVal !== undefined) await db.prepare('UPDATE chat_reads SET notify = ? WHERE channel_id = ? AND user_id = ?').run(notifyVal, ctx.ch.id, ctx.user.id);
    if (muted !== undefined) await db.prepare('UPDATE chat_reads SET muted_until = ? WHERE channel_id = ? AND user_id = ?').run(muted, ctx.ch.id, ctx.user.id);
    const r = await readRow(ctx.ch, ctx.user.id);
    return { notify: r.notify || NOTIFY_DEFAULT[ctx.kind], mutedUntil: r.muted_until && r.muted_until > now() ? r.muted_until : null };
  });

  // ---------- Eigene Nachrichten bearbeiten und löschen ----------
  async function ownMessage(req, seq) {
    const row = await getMessage(seq);
    if (!row) throw nf();
    const ctx = await access(req, row.channel_id);
    if (row.author_id !== ctx.user.id) throw new HttpError(404, 'not_found', 'Diese Nachricht gibt es nicht.');
    return { row, ctx };
  }
  on('PATCH', '/api/chat/messages/:seq', async ({ req, params, body }) => {
    const { row, ctx } = await ownMessage(req, params.seq);
    if (row.status !== 'published') throw conflict('not_editable', 'Diese Nachricht kann nicht mehr bearbeitet werden.');
    if (ctx.readOnly) throw conflict('read_only', ctx.readOnly);
    if (!ctx.canPost) throw forbidden(ctx.postBlock);
    if (row.ref_type) throw conflict('not_editable', 'Hinweise auf Veranstaltungen und Mitteilungen lassen sich nicht bearbeiten. Löschen Sie die Nachricht bei Bedarf.');
    if (clock().getTime() - new Date(row.created_at).getTime() >= EDIT_WINDOW_HOURS * 3600000) throw conflict('edit_window', `Nachrichten lassen sich ${EDIT_WINDOW_HOURS} Stunden lang bearbeiten.`);
    // Gemeldete Nachrichten bleiben, wie sie sind, bis die Meldung bearbeitet ist
    if (await openReport(row.seq)) throw conflict('reported', 'Diese Nachricht wurde gemeldet und kann gerade nicht bearbeitet werden. Sie können sie löschen.');
    const text = cleanText(body.text);
    const hasImages = !!await db.prepare('SELECT 1 FROM chat_message_media WHERE message_seq = ?').get(row.seq);
    if (!text && !hasImages) throw bad('empty', 'Bitte schreiben Sie etwas oder löschen Sie die Nachricht.', { text: 'Bitte schreiben Sie etwas.' });
    checkContent(ctx, text);
    await sendLimit(`${ctx.user.id}|${ctx.ch.id}`);
    if (text === row.body) return { message: await (await makeDtoFn(ctx))(row) };
    await transaction(db, async () => {
      await db.prepare('INSERT INTO chat_message_edits (message_seq, body, replaced_at) VALUES (?,?,?)').run(row.seq, row.body, now());
      await db.prepare('UPDATE chat_messages SET body = ?, edited_at = ? WHERE seq = ?').run(text, now(), row.seq);
    });
    await signal(ctx.ch, { type: 'update', channelId: ctx.ch.id, seq: row.seq });
    return { message: await (await makeDtoFn(ctx))(await getMessage(row.seq)) };
  });
  /** Eigene Nachricht löschen (auch erneut nach einer Wiederherstellung; Frist ab dem ursprünglichen Löschzeitpunkt) */
  async function deleteOwnMessage(seq, deletedAt) {
    const keepUntil = new Date(Date.parse(deletedAt) + RETAIN_DAYS * 86400000).toISOString();
    if (await openReport(seq) && keepUntil > now()) {
      // Gemeldete Nachricht: im Chat sofort weg, für die Bearbeitung der Meldung bis zur Frist aufbewahrt
      await db.prepare("UPDATE chat_messages SET status = 'deleted', purge_after = ? WHERE seq = ?").run(keepUntil, seq);
    } else {
      await db.prepare("UPDATE chat_messages SET status = 'deleted', body = '', purge_after = NULL WHERE seq = ?").run(seq);
      await db.prepare('DELETE FROM chat_message_edits WHERE message_seq = ?').run(seq);
      for (const m of await db.prepare('SELECT media_id FROM chat_message_media WHERE message_seq = ?').all(seq)) await media.remove(m.media_id);
    }
  }
  deletions.onContent('chat', async (seq, e) => {
    const r = await db.prepare('SELECT status FROM chat_messages WHERE seq = ?').get(Number(seq));
    if (!r || r.status === 'deleted') return false;
    await deleteOwnMessage(Number(seq), e.at); return true;
  });
  // Phase 22: Ausschlüsse aus Chats nach einer Wiederherstellung erneut herstellen (in Protokoll-Reihenfolge)
  deletions.onContent('chatban', async (chId, e) => {
    if (!e.account || !await db.prepare('SELECT 1 AS x FROM users WHERE id = ?').get(e.account) || !await db.prepare('SELECT 1 AS x FROM chat_channels WHERE id = ?').get(chId)) return false;
    const r = await db.prepare('INSERT INTO chat_bans (channel_id, user_id, reason, banned_by, created_at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING')
      .run(chId, e.account, 'Nach einer Wiederherstellung aus dem Protokoll übernommen (Begründung nicht mehr verfügbar).', null, e.at);
    if (r.changes) await logChat(chId, 'banned', null, 'system', { target: e.account });
    return true;
  });
  deletions.onContent('chatunban', async (chId, e) => {
    const r = await db.prepare('DELETE FROM chat_bans WHERE channel_id = ? AND user_id = ?').run(chId, e.account);
    if (r.changes) await logChat(chId, 'unbanned', null, 'system', { target: e.account });
    return true;
  });
  // Phase 21: Moderationsentfernung nach einer Wiederherstellung erneut herstellen (ursprüngliche Frist; abgelaufen → sofort leeren)
  deletions.onContent('modchat', async (seq, e) => {
    const r = await db.prepare('SELECT status FROM chat_messages WHERE seq = ?').get(Number(seq));
    if (!r || r.status !== 'published') return false;
    const until = new Date(Date.parse(e.at) + RETAIN_DAYS * 86400000).toISOString();
    if (until > now()) {
      await db.prepare("UPDATE chat_messages SET status = 'removed', removed_at = ?, removed_by = NULL, removed_reason = ?, purge_after = ? WHERE seq = ?")
        .run(e.at, 'Von der Moderation entfernt (Begründung nach einer Wiederherstellung nicht mehr verfügbar).', until, Number(seq));
    } else {
      await db.prepare("UPDATE chat_messages SET status = 'removed', removed_at = ?, removed_by = NULL, removed_reason = NULL, body = '', purge_after = NULL WHERE seq = ?").run(e.at, Number(seq));
      await db.prepare('DELETE FROM chat_message_edits WHERE message_seq = ?').run(Number(seq));
      for (const m of await db.prepare('SELECT media_id FROM chat_message_media WHERE message_seq = ?').all(Number(seq))) await media.remove(m.media_id);
    }
    return true;
  });
  on('DELETE', '/api/chat/messages/:seq', async ({ req, params }) => {
    const { row, ctx } = await ownMessage(req, params.seq);
    if (row.status === 'deleted') return { ok: true };
    if (row.status === 'removed') throw conflict('removed', 'Die Moderation hat diese Nachricht schon entfernt.');
    // Phase 19: ins Löschprotokoll, damit die Nachricht auch nach Einspielen einer älteren Sicherung gelöscht bleibt
    await transaction(db, async () => await deletions.contentDeleted(ctx.user, 'chat', row.seq, () => deleteOwnMessage(row.seq, now())));
    await signal(ctx.ch, { type: 'update', channelId: ctx.ch.id, seq: row.seq });
    return { ok: true };
  });

  // ---------- Moderation ----------
  async function logChat(chId, action, actor, role, { target = null, seq = null, detail = null } = {}) {
    await db.prepare('INSERT INTO chat_log (channel_id, action, actor_user_id, actor_role, target_user_id, message_seq, detail, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(chId, action, actor?.id || null, role, target, seq, detail ? String(detail).slice(0, 1000) : null, now());
  }
  /** Entfernt eine Nachricht (Moderation vor Ort, Veranstalter oder Team). true = umgesetzt */
  async function removeMessage(row, actor, actorRole, reason) {
    if (!row || row.status !== 'published') return false;
    const ch = await getChannel(row.channel_id);
    await transaction(db, async () => {
      await deletions.moderated('modchat', String(row.seq), actorRole); // Phase 21: übersteht eine Wiederherstellung
      await db.prepare("UPDATE chat_messages SET status = 'removed', removed_at = ?, removed_by = ?, removed_reason = ?, purge_after = ? WHERE seq = ?")
        .run(now(), actor.id, reason, later(RETAIN_DAYS), row.seq);
      await logChat(ch.id, 'removed', actor, actorRole === 'team' ? 'team' : ch.kind === 'event' ? 'organizer' : 'community', { target: row.author_id, seq: row.seq, detail: reason });
      if (row.author_id) {
        await notify([row.author_id], 'moderation', `Ihre Nachricht in ${await titleOf(ch)} wurde entfernt`,
          `${actorRole === 'team' ? 'Das CIRUNO-Team' : ch.kind === 'event' ? 'Die Veranstaltung' : 'Die Moderation der Community'} hat Ihre Nachricht entfernt. Begründung: ${reason}\nWenn Sie das für falsch halten, antworten Sie über das Hilfe-Formular.`, `#/chat/${ch.id}`);
      }
    });
    await signal(ch, { type: 'update', channelId: ch.id, seq: row.seq });
    return true;
  }
  const reasonOf = (body, min = 10) => {
    const reason = str(body.reason, 1000);
    if (reason.length < min) throw bad('reason_required', `Bitte begründen Sie die Maßnahme (mindestens ${min} Zeichen).`, { reason: `Mindestens ${min} Zeichen.` });
    return reason;
  };
  on('POST', '/api/chat/messages/:seq/remove', async ({ req, params, body }) => {
    const row = await getMessage(params.seq);
    if (!row) throw nf();
    const ctx = await access(req, row.channel_id);
    if (!ctx.canModerate) throw forbidden('Nachrichten entfernen nur Moderation, Administration und Veranstalter.');
    await modLimit(ctx.user.id);
    if (!await outranks(ctx, row.author_id)) throw forbidden(row.author_id === ctx.user.id ? 'Eigene Nachrichten löschen Sie über „Löschen“.' : 'Nachrichten von Personen mit gleicher oder höherer Rolle entfernt nur die Eigentümerin oder der Eigentümer.');
    const reason = reasonOf(body);
    if (!await removeMessage(row, ctx.user, ctx.kind === 'event' ? 'organizer' : 'community', reason)) throw conflict('gone', 'Die Nachricht ist schon entfernt oder gelöscht.');
    return { ok: true };
  });
  on('POST', '/api/chat/messages/:seq/ban', async ({ req, params, body }) => {
    const row = await getMessage(params.seq);
    if (!row) throw nf();
    const ctx = await access(req, row.channel_id);
    if (!ctx.canModerate) throw forbidden('Ausschließen können nur Moderation, Administration und Veranstalter.');
    if (!row.author_id || !await outranks(ctx, row.author_id)) throw forbidden('Personen mit gleicher oder höherer Rolle schließt nur die Eigentümerin oder der Eigentümer aus.');
    await modLimit(ctx.user.id);
    const reason = reasonOf(body);
    await transaction(db, async () => {
      if (deletions) await deletions.moderated('chatban', ctx.ch.id, ctx.kind === 'event' ? 'organizer' : 'community', row.author_id); // Phase 22
      await db.prepare('INSERT INTO chat_bans (channel_id, user_id, reason, banned_by, created_at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING').run(ctx.ch.id, row.author_id, reason, ctx.user.id, now());
      await logChat(ctx.ch.id, 'banned', ctx.user, ctx.kind === 'event' ? 'organizer' : 'community', { target: row.author_id, seq: row.seq, detail: reason });
      await notify([row.author_id], 'moderation', `Sie wurden aus dem Chat „${await titleOf(ctx.ch)}“ ausgeschlossen`, `Begründung: ${reason}`, ctx.kind === 'event' ? `#/veranstaltung/${ctx.event.id}` : `#/community/${ctx.community.slug}`);
    });
    if (body.removeMessage === true) await removeMessage(await getMessage(row.seq), ctx.user, ctx.kind === 'event' ? 'organizer' : 'community', reason);
    await signalUser(row.author_id, { type: 'channel', channelId: ctx.ch.id });
    return { ok: true };
  });
  on('GET', '/api/chat/channels/:id/bans', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    if (!ctx.canModerate) throw forbidden();
    return { bans: await Promise.all((await db.prepare('SELECT * FROM chat_bans WHERE channel_id = ? ORDER BY created_at DESC, ins_seq DESC').all(ctx.ch.id))
      .map(async (b) => ({ key: hashKey(ctx.ch.id, b.user_id), name: await pname(b.user_id), reason: b.reason, by: await pname(b.banned_by), at: b.created_at }))) };
  });
  on('DELETE', '/api/chat/channels/:id/bans/:key', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    if (!ctx.canModerate) throw forbidden();
    const b = (await db.prepare('SELECT * FROM chat_bans WHERE channel_id = ?').all(ctx.ch.id)).find((x) => hashKey(ctx.ch.id, x.user_id) === params.key);
    if (!b) throw new HttpError(404, 'not_found', 'Diesen Ausschluss gibt es nicht.');
    await transaction(db, async () => {
      if (deletions) await deletions.moderated('chatunban', ctx.ch.id, ctx.kind === 'event' ? 'organizer' : 'community', b.user_id); // Phase 22
      await db.prepare('DELETE FROM chat_bans WHERE channel_id = ? AND user_id = ?').run(ctx.ch.id, b.user_id);
      await logChat(ctx.ch.id, 'unbanned', ctx.user, ctx.kind === 'event' ? 'organizer' : 'community', { target: b.user_id });
    });
    return { ok: true };
  });
  on('GET', '/api/chat/channels/:id/log', async ({ req, params }) => {
    const ctx = await access(req, params.id);
    if (!ctx.canModerate) throw forbidden();
    const LABEL = { enabled: 'Eingeschaltet', disabled: 'Ausgeschaltet', settings: 'Einstellungen geändert', removed: 'Nachricht entfernt', banned: 'Person ausgeschlossen', unbanned: 'Ausschluss aufgehoben' };
    return { log: await Promise.all((await db.prepare('SELECT * FROM chat_log WHERE channel_id = ? ORDER BY id DESC LIMIT 200').all(ctx.ch.id)).map(async (l) => ({
      action: l.action, label: LABEL[l.action], by: l.actor_role === 'team' ? 'CIRUNO-Team' : l.actor_role === 'system' ? 'System' : await pname(l.actor_user_id),
      target: l.target_user_id ? await pname(l.target_user_id) : null, detail: l.detail, at: l.created_at }))) };
  });

  // ---------- Blockieren (gilt für die Person, in allen Chats) ----------
  on('POST', '/api/me/blocks', async ({ req, body }) => {
    const u = await requireUser(req);
    await blockLimit(u.id);
    // Blockieren nur über eine Nachricht, die man sehen darf – so lassen sich keine Konten erraten
    const row = await getMessage(body.messageSeq);
    if (!row) throw nf();
    const ctx = await access(req, row.channel_id);
    if (!row.author_id || row.author_id === u.id) throw bad('invalid_block', 'Diese Person können Sie nicht blockieren.');
    if (row.ref_type === 'municipal_post') throw bad('invalid_block', 'Offizielle Mitteilungen können Sie stummschalten, aber nicht blockieren.');
    await db.prepare('INSERT INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(u.id, row.author_id, now());
    return { ok: true, name: await pname(row.author_id), key: hashKey(u.id, row.author_id), channelId: ctx.ch.id };
  });
  on('GET', '/api/me/blocks', async ({ req }) => {
    const u = await requireUser(req);
    return { blocks: await Promise.all((await db.prepare('SELECT * FROM user_blocks WHERE blocker_id = ? ORDER BY created_at DESC, ins_seq DESC').all(u.id)).map(async (b) => ({ key: hashKey(u.id, b.blocked_id), name: await pname(b.blocked_id), since: b.created_at }))) };
  });
  on('DELETE', '/api/me/blocks/:key', async ({ req, params }) => {
    const u = await requireUser(req);
    const b = (await db.prepare('SELECT * FROM user_blocks WHERE blocker_id = ?').all(u.id)).find((x) => hashKey(u.id, x.blocked_id) === params.key);
    if (!b) throw new HttpError(404, 'not_found', 'Diese Blockierung gibt es nicht.');
    await db.prepare('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').run(u.id, b.blocked_id);
    return { ok: true };
  });

  // ---------- Kanäle ein- und ausschalten ----------
  const channelOf = async (where, ...args) => await db.prepare(`SELECT * FROM chat_channels WHERE ${where}`).get(...args);
  async function setChannel({ kind, communityId = null, eventId = null, enabled, postRole, actor, actorRole }) {
    let ch = kind === 'event' ? await channelOf('event_id = ?', eventId) : await channelOf('community_id = ? AND kind = ?', communityId, kind);
    const ts = now();
    if (!ch && !enabled) return null;
    if (!ch) {
      const id = `ch-${randomUUID().slice(0, 10)}`;
      await db.prepare('INSERT INTO chat_channels (id, kind, community_id, event_id, status, post_role, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, kind, communityId, eventId, 'active', kind === 'announcements' ? postRole || 'admin' : 'member', actor?.id || null, ts, ts);
      await logChat(id, 'enabled', actor, actorRole);
      return { ch: await getChannel(id), created: true, changed: true };
    }
    let changed = false;
    const status = enabled ? 'active' : 'disabled';
    if (ch.status !== status) { await db.prepare('UPDATE chat_channels SET status = ?, updated_at = ? WHERE id = ?').run(status, ts, ch.id); await logChat(ch.id, enabled ? 'enabled' : 'disabled', actor, actorRole); changed = true; }
    if (kind === 'announcements' && postRole && ch.post_role !== postRole) {
      await db.prepare('UPDATE chat_channels SET post_role = ?, updated_at = ? WHERE id = ?').run(postRole, ts, ch.id);
      await logChat(ch.id, 'settings', actor, actorRole, { detail: postRole === 'moderator' ? 'Ankündigungen: auch Moderation darf schreiben' : 'Ankündigungen: nur Administration und Eigentümer/in' });
      changed = true;
    }
    return { ch: await getChannel(ch.id), created: false, changed };
  }
  async function communityChats(c, user) {
    const out = {};
    for (const kind of ['community', 'announcements']) {
      const ch = await channelOf('community_id = ? AND kind = ?', c.id, kind);
      const ctx = ch && user ? await ctxOf(ch, user) : null;
      out[kind] = { id: ctx ? ch.id : null, enabled: ch?.status === 'active', postRole: ch?.post_role || (kind === 'announcements' ? 'admin' : 'member'),
        unread: ctx ? await unreadCount(ch, user.id, (await readRow(ch, user.id))?.last_seq || 0) : 0 };
    }
    return out;
  }
  on('GET', '/api/communities/:id/chat', async ({ req, params }) => {
    const ctx = await communities.access(req, params.id);
    // Nicht-Mitglieder erfahren nur, ob es einen Chat gibt – keine Inhalte, keine Kennung
    const chats = await communityChats(ctx.row, ctx.user);
    if (!ctx.m) return { member: false, chat: { enabled: chats.community.enabled }, announcements: { enabled: chats.announcements.enabled }, canManage: false };
    return { member: true, chat: chats.community, announcements: chats.announcements, canManage: ctx.rank >= RANK.admin };
  });
  on('POST', '/api/communities/:id/chat', async ({ req, params, body }) => {
    const ctx = await communities.access(req, params.id, { forWrite: true });
    communities.need(ctx, 'admin', 'Chats schalten Administration und Eigentümer/in ein und aus.');
    if (body.announcementsRole !== undefined && !['admin', 'moderator'].includes(body.announcementsRole)) throw bad('invalid_role', 'Bitte wählen Sie, wer Ankündigungen schreiben darf.');
    const results = await transaction(db, async () => {
      const r = {};
      if (typeof body.chat === 'boolean') r.chat = await setChannel({ kind: 'community', communityId: ctx.row.id, enabled: body.chat, actor: ctx.user, actorRole: 'community' });
      if (typeof body.announcements === 'boolean' || body.announcementsRole) {
        const existing = await channelOf("community_id = ? AND kind = 'announcements'", ctx.row.id);
        const enabled = typeof body.announcements === 'boolean' ? body.announcements : existing?.status === 'active';
        r.announcements = await setChannel({ kind: 'announcements', communityId: ctx.row.id, enabled, postRole: body.announcementsRole, actor: ctx.user, actorRole: 'community' });
      }
      return r;
    });
    for (const r of Object.values(results)) if (r?.changed) await signal(r.ch, { type: 'channel', channelId: r.ch.id });
    const chats = await communityChats(ctx.row, ctx.user);
    return { member: true, chat: chats.community, announcements: chats.announcements, canManage: true };
  });
  async function eventChatInfo(ev, user) {
    const ch = await channelOf('event_id = ?', ev.id);
    const mrole = user ? await events.manageRole(user, ev) : null;
    const ctx = ch ? await ctxOf(ch, user) : null;
    return {
      enabled: ch?.status === 'active', id: ctx && !(ctx.banned) ? ch.id : null, canManage: mrole === 'full',
      unread: ctx && !ctx.banned ? await unreadCount(ch, user.id, (await readRow(ch, user.id))?.last_seq || 0) : 0,
      banned: !!ctx?.banned, available: !['cancelled', 'completed', 'suspended', 'rejected'].includes(ev.status),
    };
  }
  on('GET', '/api/events/:id/chat', async ({ req, params }) => {
    const { row, u } = await events.access(req, params.id);
    if (!u) return { enabled: false, id: null, canManage: false, loginRequired: true };
    return await eventChatInfo(row, u);
  });
  on('POST', '/api/events/:id/chat', async ({ req, params, body }) => {
    const u = await requireUser(req);
    const { row } = await events.access(req, params.id);
    if (await events.manageRole(u, row) !== 'full') throw forbidden('Den Chat schaltet die Verwaltung der Veranstaltung ein und aus.');
    if (typeof body.enabled !== 'boolean') throw bad('invalid', 'Bitte wählen Sie ein oder aus.');
    if (body.enabled && ['cancelled', 'completed', 'suspended', 'rejected'].includes(row.status)) throw conflict('not_possible', 'Für diese Veranstaltung kann kein Chat mehr eingeschaltet werden.');
    const r = await transaction(db, async () => {
      const res = await setChannel({ kind: 'event', eventId: row.id, enabled: body.enabled, actor: u, actorRole: 'organizer' });
      // „Einladung“ in den Chat: Angemeldete erfahren einmalig, dass es den Chat gibt
      if (res?.created && body.enabled) {
        await notify((await db.asSystem(() => db.prepare("SELECT user_id FROM bookings WHERE activity_id = ? AND status = 'active' UNION SELECT holder_user_id FROM tickets WHERE activity_id = ? AND status IN ('valid','checked_in')").all(row.id, row.id))).map((x) => x.user_id).filter((x) => x !== u.id),
          'chat', `Chat zu „${row.title}“`, 'Für Ihre Veranstaltung gibt es jetzt einen Chat für Fragen und Absprachen. Nur Angemeldete und die Veranstaltung können ihn lesen.', `#/chat/${res.ch.id}`);
      }
      return res;
    });
    if (r?.changed) await signal(r.ch, { type: 'channel', channelId: r.ch.id });
    return await eventChatInfo(await events.getEvent(row.id), u);
  });

  // ---------- Gemeinde-Mitteilungen im Ankündigungskanal der offiziellen Community ----------
  /**
   * Veröffentlicht eine Gemeinde eine Mitteilung, erscheint ein Verweis darauf im Ankündigungskanal ihrer offiziellen
   * Community (Kanal wird dafür bei Bedarf angelegt). Wer der Gemeinde folgt, wurde schon benachrichtigt und bekommt
   * keine zweite Benachrichtigung. Die Mitteilung selbst bleibt im Gemeindemodul (eine Quelle, kein Kopieren).
   */
  // Offizieller Verweis der Gemeinde im Ankündigungskanal: Das Recht prüft municipalities.js (Veröffentlichen); die
  // Gemeinde-Redaktion ist nicht zwingend Mitglied der Community, daher als Systemarbeit (Row-Level Security, Migration 012).
  const municipalPublished = (tenant, post, actor, alreadyNotified = []) => db.asSystem(() => municipalPublishedInner(tenant, post, actor, alreadyNotified));
  async function municipalPublishedInner(tenant, post, actor, alreadyNotified) {
    const c = await db.prepare("SELECT * FROM communities WHERE official_tenant_id = ? AND status = 'active'").get(tenant.id);
    if (!c) return null;
    let ch = await channelOf("community_id = ? AND kind = 'announcements'", c.id);
    if (!ch) ch = (await setChannel({ kind: 'announcements', communityId: c.id, enabled: true, actor, actorRole: 'system' })).ch;
    if (ch.status !== 'active') return null;
    const text = post.body.length > 300 ? `${post.body.slice(0, 300)} …` : post.body;
    const { seq } = await db.prepare('INSERT INTO chat_messages (channel_id, author_id, body, important, ref_type, ref_id, created_at) VALUES (?,?,?,?,?,?,?) RETURNING seq')
      .get(ch.id, actor.id, text, 0, 'municipal_post', post.id, now());
    await notifyNew({ ch }, { seq, text: post.title, important: false, replyTo: null, authorId: actor.id, skip: new Set(alreadyNotified), authorName: tenant.name });
    await signal(ch, { type: 'message', channelId: ch.id, seq }); // wird mit dem COMMIT zugestellt
    return seq;
  }

  // ---------- Meldungen (über /api/reports und die Moderation) ----------
  async function reportTarget(req, rawId) {
    const row = await getMessage(rawId);
    if (!row) throw new HttpError(404, 'not_found', 'Diese Nachricht gibt es nicht.');
    const ctx = await ctxOf(await getChannel(row.channel_id), await currentUser(req));
    if (!ctx || (ctx.banned && ctx.kind === 'event') || row.status !== 'published') throw new HttpError(404, 'not_found', 'Diese Nachricht gibt es nicht.');
    // Community-Chats: zuerst die Moderation vor Ort; Veranstaltungs-Chats: das CIRUNO-Team
    return { targetId: String(row.seq), communityId: ctx.kind === 'event' ? null : ctx.community.id, authorId: row.author_id };
  }
  /** Für die Bearbeitung einer Meldung: Inhalt, frühere Fassungen, Kontext. Keine Kontaktdaten. */
  async function info(id) {
    const row = await getMessage(id);
    if (!row) return { missing: true, label: 'Chat-Nachricht (gelöscht)' };
    const ch = await getChannel(row.channel_id);
    const c = ch.kind !== 'event' ? await communities.getRow(ch.community_id) : null;
    const ev = ch.kind === 'event' ? await events.getEvent(ch.event_id) : null;
    const body = row.body;
    return {
      label: body ? `${body.slice(0, 80)}${body.length > 80 ? '…' : ''}` : '(ohne Text)', body, status: row.status, removed: row.status !== 'published',
      author: await pname(row.author_id), chat: { kind: ch.kind, kindLabel: KIND_LABEL[ch.kind], title: await titleOf(ch) },
      community: c ? { id: c.id, name: c.name, slug: c.slug } : null, event: ev ? { id: ev.id, title: ev.title } : null,
      previousVersions: (await db.prepare('SELECT body, replaced_at FROM chat_message_edits WHERE message_seq = ? ORDER BY id').all(row.seq)).map((e) => ({ body: e.body, replacedAt: e.replaced_at })),
      images: (await db.prepare('SELECT media_id FROM chat_message_media WHERE message_seq = ?').all(row.seq)).map((m) => media.url(m.media_id)),
      createdAt: row.created_at, editedAt: row.edited_at,
    };
  }
  const removeTarget = async (id, actor, actorRole, reason) => await removeMessage(await getMessage(id), actor, actorRole, reason);
  const authorOf = async (id) => (await getMessage(id))?.author_id || null;

  // ---------- Aufbewahrung ----------
  async function purge() {
    const ts = now();
    await transaction(db, async () => {
      for (const r of await db.prepare("SELECT seq FROM chat_messages WHERE status IN ('removed', 'deleted') AND purge_after IS NOT NULL AND purge_after <= ?").all(ts)) {
        if (await openReport(r.seq)) continue;
        for (const m of await db.prepare('SELECT media_id FROM chat_message_media WHERE message_seq = ?').all(r.seq)) await media.remove(m.media_id);
        await db.prepare('DELETE FROM chat_message_edits WHERE message_seq = ?').run(r.seq);
        await db.prepare("UPDATE chat_messages SET body = '', removed_reason = NULL, purge_after = NULL WHERE seq = ?").run(r.seq);
      }
    });
  }

  // ---------- Echtzeit: Server-Sent Events über PostgreSQL LISTEN/NOTIFY ----------
  // Ein Signal ist nur ein Hinweis „in Kanal X gibt es Neues (seq)“ – nie ein Nachrichteninhalt.
  // Es geht per pg_notify an ALLE Serverprozesse; jeder Prozess prüft für seine eigenen offenen Verbindungen,
  // ob die Person den Kanal lesen darf, und schickt nur dann den Hinweis. Den Inhalt holt der Browser danach
  // über die normale API, wo die Rechte erneut geprüft werden.
  // pg_notify innerhalb einer Transaktion wird erst beim COMMIT zugestellt (bei Abbruch gar nicht).
  const NOTIFY_CHANNEL = 'ciruno_chat';
  const streams = new Map(); // user id → Set<{ res, req, user }>
  function write(s, event, data) {
    try { s.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { /* Verbindung schon zu */ }
  }
  const publish = async (msg) => { await db.prepare('SELECT pg_notify(?, ?)').get(NOTIFY_CHANNEL, JSON.stringify(msg)); };
  /** Hinweis an alle, die den Kanal lesen dürfen (Prüfung pro Person beim Empfang, in jedem Prozess) */
  async function signal(ch, payload) { if (ch) await publish({ k: 'ch', channelId: ch.id, payload }); }
  async function signalUser(uid, payload) { await publish({ k: 'user', uid, payload }); }
  /** Nach dem Abmelden: offene Datenströme dieser Person in allen Prozessen schließen */
  async function closeUser(uid) { endLocal(uid); await publish({ k: 'close', uid }); }

  function endLocal(uid) { for (const s of streams.get(uid) || []) { try { s.res.end(); } catch { /* egal */ } } streams.delete(uid); }
  // Empfang: nacheinander abarbeiten, damit Hinweise in Commit-Reihenfolge ankommen
  let queue = Promise.resolve();
  async function deliver(raw) {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (msg.k === 'user') { for (const s of streams.get(msg.uid) || []) write(s, 'chat', msg.payload); return; }
    if (msg.k === 'close') { endLocal(msg.uid); return; }
    if (msg.k !== 'ch' || !streams.size) return;
    const fresh = await getChannel(msg.channelId);
    if (!fresh) return;
    for (const set of streams.values()) {
      for (const s of set) {
        // Rechteprüfung im Datenbankkontext GENAU dieser Person (eigene kurze Transaktion, Row-Level Security wie bei einer Anfrage)
        const ctx = await db.tx(async () => { await db.setUser(s.user.id); return await ctxOf(fresh, s.user); }, { isolation: 'READ COMMITTED', readOnly: true }).catch(() => null);
        if (!ctx || (ctx.banned && ctx.kind === 'event')) continue;
        write(s, 'chat', msg.payload);
      }
    }
  }
  const listener = db.listen([NOTIFY_CHANNEL], (_, raw) => {
    queue = queue.then(() => deliver(raw)).catch((e) => console.error('Echtzeit-Zustellung:', e.message));
  }, {
    // Während der Unterbrechung können Hinweise verloren gegangen sein: alle offenen Seiten holen nach (Abgleich über seq, ohne Dubletten)
    onReconnect: () => { for (const set of streams.values()) for (const s of set) write(s, 'chat', { type: 'resync' }); },
  });

  on('GET', '/api/chat/stream', async ({ req, res }) => {
    const u = await requireUser(req);
    let set = streams.get(u.id);
    if (!set) { set = new Set(); streams.set(u.id, set); }
    if (set.size >= MAX_STREAMS_PER_USER) { const oldest = set.values().next().value; set.delete(oldest); try { oldest.res.end(); } catch { /* egal */ } }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', Connection: 'keep-alive', 'X-Content-Type-Options': 'nosniff' });
    res.write('retry: 3000\n\n');
    const s = { res, req, user: u };
    set.add(s);
    write(s, 'ready', { at: now() });
    const hb = setInterval(async () => {
      // Abgemeldet oder Sitzung abgelaufen: Verbindung schließen
      try { if (!await currentUser(req)) { res.end(); return; } } catch { return; }
      try { res.write(': ping\n\n'); } catch { /* egal */ }
    }, HEARTBEAT_MS);
    hb.unref?.();
    const close = () => { clearInterval(hb); set.delete(s); if (!set.size && streams.get(u.id) === set) streams.delete(u.id); };
    req.on('close', close); res.on('close', close);
    return STREAM;
  }, { tx: false }); // dauerhaft offen: keine Anfrage-Transaktion, sonst hielte jede Verbindung eine Datenbankverbindung fest
  function closeStreams() { for (const set of streams.values()) for (const s of set) { try { s.res.end(); } catch { /* egal */ } } streams.clear(); }
  async function close() { closeStreams(); await listener.close(); }

  return { reportTarget, info, removeTarget, authorOf, purge, municipalPublished, closeStreams, closeUser, close, ready: listener.ready, _listener: listener, streamCount: () => [...streams.values()].reduce((n, s) => n + s.size, 0) };
}
