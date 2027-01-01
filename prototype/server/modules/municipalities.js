// Modul Gemeinden (Mandanten): öffentliches Profil, Veröffentlichung, Mitarbeitende mit Rollen, Folgen,
// offizielle Mitteilungen, Verknüpfungen mit Organisationen, Bilder, Verlauf, Verwaltung durch das CIRUNO-Team
// und die Suche „Vor Ort entdecken“.
//
// Mandantentrennung: Jeder Verwaltungsendpunkt ermittelt die Gemeinde aus dem Pfad und prüft die Rolle der Person
// in genau dieser Gemeinde. Datensätze (Mitteilungen, Verknüpfungen, Einladungen) werden immer zusätzlich über
// tenant_id eingeschränkt – eine fremde ID ergibt 404, nie Daten einer anderen Gemeinde.
// Veranstaltungen einer Gemeinde laufen über ihr offizielles Kommunen-Konto im bestehenden Veranstaltungsmodul.
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { splitRight } from './deletions.js';
import { transaction, isUniqueViolation } from '../db.js';
import { HttpError, bad, forbidden, conflict, str, limiter } from '../http.js';
import { contentFlags } from '../../src/data/content.js';
import { PHOTOS } from '../../src/data/seed.js';
import { MEDIA_MAX_BYTES, MEDIA_TYPES } from './media.js';
import { CATEGORIES } from './communities.js';

export const RANK = { editor: 1, admin: 2, owner: 3 };
export const TENANT_ROLE_LABEL = { owner: 'Inhaber/in', admin: 'Verwaltung', editor: 'Redaktion' };
export const POST_CATEGORIES = { veranstaltung: 'Veranstaltung', stadtfest: 'Stadtfest', verein: 'Vereinsleben', kultur: 'Kultur', information: 'Öffentliche Information', neuigkeit: 'Neuigkeit' };
export { ORG_KINDS } from '../../src/data/org-kinds.js';
import { listPublicOffers, OFFER_TYPES } from './offers.js';
import { ORG_KINDS } from '../../src/data/org-kinds.js';
const LINK_LABEL = { requested: 'Angefragt', invited: 'Eingeladen', accepted: 'Verknüpft', declined: 'Abgelehnt', ended: 'Beendet' };
const COVERS = new Set(Object.keys(PHOTOS));
const INVITE_DAYS = 7;
const sha256 = (t) => createHash('sha256').update(t).digest('hex');
const slugify = (name) => name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** Rollen je Gemeinde; wird vor dem Veranstaltungsmodul erzeugt und dort für die Rechteprüfung genutzt. */
export function createTenancy(db) {
  const roleIn = async (tenantId, userId) => (userId ? (await db.prepare(`SELECT m.role FROM tenant_members m JOIN tenants t ON t.id = m.tenant_id
    WHERE m.tenant_id = ? AND m.user_id = ? AND t.status = 'active'`).get(tenantId, userId))?.role || null : null);
  return {
    RANK,
    roleIn,
    rank: async (tenantId, userId) => RANK[await roleIn(tenantId, userId)] || 0,
    /** Rang der Person in der Gemeinde, deren offizielles Konto providerId ist (0 = keine Rolle) */
    async rankForProvider(userId, providerId) {
      const r = await db.prepare(`SELECT m.role FROM tenants t JOIN tenant_members m ON m.tenant_id = t.id AND m.user_id = ?
        WHERE t.provider_id = ? AND t.status = 'active'`).get(userId, providerId);
      return RANK[r?.role] || 0;
    },
    tenantsForUser: async (userId) => await db.prepare(`SELECT t.id, t.slug, t.name, t.provider_id, m.role FROM tenant_members m JOIN tenants t ON t.id = m.tenant_id
      WHERE m.user_id = ? AND t.status = 'active' ORDER BY t.name`).all(userId),
    // Empfänger von Benachrichtigungen (auch für Anfragen von außen): Systemlesezugriff, die Liste verlässt den Server nicht
    managersForProvider: async (providerId) => (await db.asSystem(() => db.prepare(`SELECT m.user_id FROM tenants t JOIN tenant_members m ON m.tenant_id = t.id
      WHERE t.provider_id = ? AND m.role IN ('owner', 'admin')`).all(providerId))).map((r) => r.user_id),
  };
}

// ---------- Eingaben ----------
function validUrl(v) {
  try { const u = new URL(v); return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password; } catch { return false; }
}
export function validateProfile(b) {
  const out = {}; const fields = {};
  const set = (k, v) => { if (b[k] !== undefined) out[k] = v; };
  set('name', str(b.name, 80)); set('description', str(b.description, 3000)); set('website', str(b.website, 200));
  set('contactEmail', str(b.contactEmail, 120).toLowerCase()); set('contactPhone', str(b.contactPhone, 40)); set('address', str(b.address, 200)); set('region', str(b.region, 80));
  if (b.cover !== undefined) out.cover = COVERS.has(b.cover) ? b.cover : null;
  if (out.name !== undefined && out.name.length < 3) fields.name = 'Bitte geben Sie den Namen der Gemeinde an (mindestens 3 Zeichen).';
  if (out.website && !validUrl(out.website)) fields.website = 'Bitte geben Sie die vollständige Adresse mit https:// an, z. B. https://www.musterstadt.de';
  if (out.contactEmail && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(out.contactEmail)) fields.contactEmail = 'Bitte prüfen Sie die E-Mail-Adresse.';
  if (out.contactPhone && !/^\+?[\d\s/()-]{6,30}$/.test(out.contactPhone)) fields.contactPhone = 'Bitte nur Ziffern, Leerzeichen und + / - ( ).';
  for (const k of ['name', 'description', 'address', 'region']) {
    const f = out[k] ? contentFlags(out[k]) : [];
    if (f.length && !fields[k]) fields[k] = `Bitte entfernen Sie ${f.join(' und ')}. Für die Website gibt es ein eigenes Feld.`;
  }
  return { values: out, fields };
}
/** Vor der Veröffentlichung muss das Profil vollständig sein */
export function publishChecks(t) {
  const e = {};
  if ((t.description || '').length < 40) e.description = 'Bitte beschreiben Sie die Gemeinde in mindestens zwei Sätzen (40 Zeichen).';
  if (!/\b\d{5}\b/.test(t.address || '')) e.address = 'Bitte geben Sie die Anschrift mit Postleitzahl an.';
  if (!t.contact_email && !t.contact_phone) e.contactEmail = 'Bitte geben Sie mindestens eine Kontaktmöglichkeit an (E-Mail oder Telefon).';
  return e;
}
function validatePost(b) {
  const v = { title: str(b.title, 120), body: str(b.body, 4000), category: POST_CATEGORIES[b.category] ? b.category : '', eventId: typeof b.eventId === 'string' && b.eventId ? b.eventId.slice(0, 40) : null };
  const e = {};
  if (v.title.length < 5) e.title = 'Bitte geben Sie einen Titel mit mindestens 5 Zeichen ein.';
  if (v.body.length < 20) e.body = 'Bitte schreiben Sie mindestens einen Satz (20 Zeichen).';
  if (!v.category) e.category = 'Bitte wählen Sie eine Art der Mitteilung.';
  for (const k of ['title', 'body']) { const f = contentFlags(v[k]); if (f.length && !e[k]) e[k] = `Bitte entfernen Sie ${f.join(' und ')}. Das ist auf CIRUNO nicht erlaubt.`; }
  return { v, e };
}

export function registerMunicipalities({ on, db, clock, requireUser, currentUser, requireTeam, tenancy, events, notify, media, orgAccess, deletions = null, ipOf = (req) => req.socket.remoteAddress || '?' }) {
  // Phase 22: Pause/Fortsetzung einer Gemeinde durch das Team wiederherstellungsfest (ohne Begründung im Protokoll)
  if (deletions) {
    const apply = (to, from, action) => async (tid, e) => {
      const r = await db.prepare('UPDATE tenants SET status = ?, updated_at = ? WHERE id = ? AND status = ? RETURNING id').get(to, e.at, tid, from);
      if (r) await db.prepare("INSERT INTO tenant_log (tenant_id, action, actor_user_id, actor_role, detail, created_at) VALUES (?,?,NULL,'system',?,?)")
        .run(tid, action, 'Nach einer Wiederherstellung aus dem Protokoll übernommen.', clock().toISOString());
      return !!r;
    };
    deletions.onContent('tenantpause', apply('paused', 'active', 'team_paused'));
    deletions.onContent('tenantresume', apply('active', 'paused', 'team_resumed'));
    // Phase 23: Rechteentzug in der Gemeindeverwaltung wiederherstellungsfest (nur abwärts, letzte Inhaberrolle bleibt)
    deletions.onContent('tenantrole', async (id, e) => {
      const { obj: tid, role } = splitRight(id);
      const m = await db.prepare('SELECT role FROM tenant_members WHERE tenant_id = ? AND user_id = ?').get(tid, e.account);
      if (!m || (role && RANK[m.role] <= RANK[role])) return false;
      if (m.role === 'owner' && Number((await db.prepare("SELECT COUNT(*) AS n FROM tenant_members WHERE tenant_id = ? AND role = 'owner'").get(tid)).n) <= 1) {
        console.error(JSON.stringify({ event: 'restore_right_kept', type: 'tenantrole', seq: e.seq, note: 'letzte Inhaberrolle bleibt' })); return false;
      }
      if (role) await db.prepare('UPDATE tenant_members SET role = ? WHERE tenant_id = ? AND user_id = ?').run(role, tid, e.account);
      else await db.prepare('DELETE FROM tenant_members WHERE tenant_id = ? AND user_id = ?').run(tid, e.account);
      await db.prepare("INSERT INTO tenant_log (tenant_id, action, actor_user_id, actor_role, target, detail, created_at) VALUES (?,?,NULL,'system',?,?,?)")
        .run(tid, role ? 'staff_role_changed' : 'staff_removed', e.account, 'Nach einer Wiederherstellung aus dem Protokoll übernommen.', clock().toISOString());
      return true;
    });
  }
  const now = () => clock().toISOString();
  let onPublish = null; // Chat: Verweis im Ankündigungskanal der offiziellen Community
  const followLimit = limiter(db, 'municipalities.followLimit', 60, 3600 * 1000);
  const tokenLimit = limiter(db, 'municipalities.tokenLimit', 30, 3600 * 1000);
  const linkLimit = limiter(db, 'municipalities.linkLimit', 30, 24 * 3600 * 1000, 'Sie haben heute schon viele Anfragen gestellt. Bitte versuchen Sie es morgen wieder.');
  const postLimit = limiter(db, 'municipalities.postLimit', 30, 24 * 3600 * 1000, 'Heute wurden schon viele Mitteilungen angelegt. Bitte versuchen Sie es morgen wieder.');
  const name = async (uid) => (uid ? (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || 'gelöschtes Konto' : null);

  const bySlug = async (slug) => await db.prepare('SELECT * FROM tenants WHERE slug = ? OR id = ?').get(slug, slug);
  const isPublic = (t) => t.publication === 'published' && t.status === 'active';
  // Nur die Anzahl: Die Gemeinde erhält keine Personendaten ihrer Folgenden (Row-Level Security: Zeilen nur für die Person selbst)
  const followers = async (tid) => Number((await db.prepare('SELECT ciruno_tenant_follower_count(?) AS n').get(tid)).n);
  async function log(tid, action, user, role, { target = null, detail = null } = {}) {
    await db.prepare('INSERT INTO tenant_log (tenant_id, action, actor_user_id, actor_role, target, detail, created_at) VALUES (?,?,?,?,?,?,?)').run(tid, action, user?.id || null, role, target, detail, now());
  }
  // Empfänger von Benachrichtigungen (z. B. Anfrage einer Organisation): Systemlesezugriff, die Liste verlässt den Server nicht
  const staffIds = async (tid, minRole = 'admin') => (await db.asSystem(() => db.prepare('SELECT user_id, role FROM tenant_members WHERE tenant_id = ?').all(tid))).filter((m) => RANK[m.role] >= RANK[minRole]).map((m) => m.user_id);
  // Benachrichtigt werden Inhaber/in und Verwaltung der Organisation (Rollen je Organisation, Migration 006)
  const orgUserIds = async (pid) => await orgAccess.managers(pid);
  const orgLink = (p) => (p.slug ? `#/organisation/${p.slug}/verwaltung?tab=gemeinden` : '#/meine-organisationen');

  /** Zugriff auf die Verwaltung einer Gemeinde. Ohne Rolle: 404 (keine Auskunft, ob es den Entwurf gibt). */
  async function staffAccess(req, slug, min = 'editor') {
    const u = await requireUser(req);
    const t = await bySlug(slug);
    const role = t && await tenancy.roleIn(t.id, u.id);
    if (!t || !role) throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht oder Sie arbeiten dort nicht mit.');
    if (RANK[role] < RANK[min]) throw forbidden(min === 'owner' ? 'Das darf nur die Inhaberin oder der Inhaber der Gemeinde.' : 'Das darf nur die Verwaltung der Gemeinde, nicht die Redaktion.');
    return { u, t, role };
  }

  // ---------- Antworten mit ausdrücklichen Feldern ----------
  const mediaUrl = (id) => media.url(id);
  async function cardDto(t) {
    return { id: t.id, slug: t.slug, name: t.name, region: t.region, description: (t.description || '').slice(0, 220), logo: mediaUrl(t.logo_media_id), coverUrl: mediaUrl(t.cover_media_id), cover: t.cover,
      followerCount: await followers(t.id), organizationCount: (await db.prepare("SELECT COUNT(*) AS n FROM tenant_org_links WHERE tenant_id = ? AND status = 'accepted'").get(t.id)).n };
  }
  /** Öffentliche Angaben einer Organisation – nie Verantwortliche, Kontakte oder interne Daten */
  const orgPublic = (p) => ({ id: p.id, name: p.name, kind: p.kind, verified: !!p.verified, website: p.website && validUrl(p.website) ? p.website : null, description: p.description || '', district: p.district || '',
    // Profilseite nur, wenn sie öffentlich ist
    slug: p.slug && p.publication === 'published' && p.status === 'active' && p.verified ? p.slug : null, logo: p.slug && p.publication === 'published' && p.status === 'active' ? mediaUrl(p.logo_media_id) : null });
  const postDto = async (p, t) => ({ id: p.id, title: p.title, body: p.body, category: p.category, categoryLabel: POST_CATEGORIES[p.category], status: p.status, publishedAt: p.published_at,
    tenant: t ? { slug: t.slug, name: t.name } : undefined, event: p.event_id ? await eventRef(p.event_id) : null });
  async function eventRef(id) {
    const r = await db.prepare("SELECT id, title, status, visibility FROM activities WHERE id = ? AND kind <> 'group_offer'").get(id);
    return r && r.status === 'published' && r.visibility === 'public' ? { id: r.id, title: r.title } : null;
  }
  const acceptedOrgs = async (tid) => await db.prepare(`SELECT p.* FROM tenant_org_links l JOIN providers p ON p.id = l.provider_id
    WHERE l.tenant_id = ? AND l.status = 'accepted' ORDER BY p.name`).all(tid);

  // ---------- Bilder: wer darf sie sehen? ----------
  media.registerOwner('tenant', async (row, u) => {
    const t = await db.prepare('SELECT * FROM tenants WHERE id = ?').get(row.owner_id);
    if (!t) return false;
    // nur das aktuell verwendete Bild ist öffentlich; ersetzte Bilder sieht niemand mehr
    const current = row.id === t.logo_media_id || row.id === t.cover_media_id;
    if (current && isPublic(t)) return 'public';
    return u && await tenancy.roleIn(t.id, u.id) ? 'private' : false;
  });

  // ================================================================ Öffentlich
  on('GET', '/api/municipalities', async ({ req }) => {
    const u = await currentUser(req);
    const rows = await db.prepare("SELECT * FROM tenants WHERE publication = 'published' AND status = 'active' ORDER BY name").all();
    const mine = u ? (await tenancy.tenantsForUser(u.id)).map((t) => ({ slug: t.slug, name: t.name, role: t.role, roleLabel: TENANT_ROLE_LABEL[t.role] })) : [];
    const followed = u ? (await db.prepare('SELECT t.slug FROM tenant_followers f JOIN tenants t ON t.id = f.tenant_id WHERE f.user_id = ?').all(u.id)).map((r) => r.slug) : [];
    return { municipalities: await Promise.all(rows.map(async (t) => ({ ...await cardDto(t), following: followed.includes(t.slug) }))), mine };
  });

  on('GET', '/api/municipalities/:slug', async ({ req, params }) => {
    const u = await currentUser(req);
    const t = await bySlug(params.slug);
    const role = t && u ? await tenancy.roleIn(t.id, u.id) : null;
    if (!t || (!isPublic(t) && !role)) throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht oder sie ist noch nicht veröffentlicht.');
    const following = !!(u && await db.prepare('SELECT 1 FROM tenant_followers WHERE tenant_id = ? AND user_id = ?').get(t.id, u.id));
    const posts = await Promise.all((await db.prepare("SELECT * FROM tenant_posts WHERE tenant_id = ? AND status = 'published' ORDER BY published_at DESC LIMIT 20").all(t.id)).map(async (p) => await postDto(p)));
    const orgs = await acceptedOrgs(t.id);
    const official = t.provider_id ? await events.publicCards({ providerIds: [t.provider_id], limit: 30 }) : [];
    const network = await events.publicCards({ providerIds: orgs.map((o) => o.id), limit: 12 });
    const comms = await db.prepare(`SELECT c.slug, c.name, c.tagline, c.category, c.cover, c.place, ciruno_community_member_count(c.id) AS members
      FROM communities c WHERE c.tenant_id = ? AND c.status = 'active' AND c.visibility = 'public' ORDER BY members DESC, c.name LIMIT 12`).all(t.id);
    return {
      municipality: {
        id: t.id, slug: t.slug, name: t.name, region: t.region, description: t.description, website: t.website || null, contactEmail: t.contact_email || null, contactPhone: t.contact_phone || null,
        address: t.address, logo: mediaUrl(t.logo_media_id), coverUrl: mediaUrl(t.cover_media_id), cover: t.cover, publication: t.publication, published: isPublic(t), status: t.status,
        followerCount: await followers(t.id),
        me: { following, role, roleLabel: role ? TENANT_ROLE_LABEL[role] : null, canFollow: !!u && isPublic(t) },
      },
      posts, organizations: orgs.map(orgPublic), events: official, networkEvents: network,
      communities: comms.map((c) => ({ slug: c.slug, name: c.name, tagline: c.tagline, category: c.category, cover: c.cover, place: c.place, memberCount: c.members })),
    };
  });

  on('GET', '/api/municipalities/:slug/posts/:pid', async ({ req, params }) => {
    const u = await currentUser(req);
    const t = await bySlug(params.slug);
    const staff = t && u && await tenancy.roleIn(t.id, u.id);
    const p = t && await db.prepare('SELECT * FROM tenant_posts WHERE id = ? AND tenant_id = ?').get(params.pid, t.id);
    if (!p || (!staff && (!isPublic(t) || p.status !== 'published'))) throw new HttpError(404, 'not_found', 'Diese Mitteilung gibt es nicht.');
    return { post: await postDto(p, t) };
  });

  on('POST', '/api/municipalities/:slug/follow', async ({ req, params }) => {
    const u = await requireUser(req);
    await followLimit(u.id);
    const t = await bySlug(params.slug);
    if (!t || !isPublic(t)) throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht.');
    await db.prepare('INSERT INTO tenant_followers (tenant_id, user_id, created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(t.id, u.id, now());
    return { following: true, followerCount: await followers(t.id) };
  });
  on('POST', '/api/municipalities/:slug/unfollow', async ({ req, params }) => {
    const u = await requireUser(req);
    const t = await bySlug(params.slug);
    if (!t) throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht.');
    await db.prepare('DELETE FROM tenant_followers WHERE tenant_id = ? AND user_id = ?').run(t.id, u.id);
    return { following: false, followerCount: await followers(t.id) };
  });

  /** Für den persönlichen Bereich: gefolgte Gemeinden und ihre neuesten Mitteilungen */
  on('GET', '/api/me/municipalities', async ({ req }) => {
    const u = await requireUser(req);
    const followed = await db.prepare(`SELECT t.* FROM tenant_followers f JOIN tenants t ON t.id = f.tenant_id WHERE f.user_id = ? AND t.publication = 'published' AND t.status = 'active' ORDER BY t.name`).all(u.id);
    const posts = followed.length ? await db.prepare(`SELECT p.*, t.slug AS t_slug, t.name AS t_name FROM tenant_posts p JOIN tenants t ON t.id = p.tenant_id
      WHERE p.status = 'published' AND p.tenant_id IN (${followed.map(() => '?').join(',')}) ORDER BY p.published_at DESC LIMIT 20`).all(...followed.map((t) => t.id)) : [];
    return { following: await Promise.all(followed.map(cardDto)), posts: await Promise.all(posts.map(async (p) => await postDto(p, { slug: p.t_slug, name: p.t_name }))),
      staff: (await tenancy.tenantsForUser(u.id)).map((t) => ({ slug: t.slug, name: t.name, role: t.role, roleLabel: TENANT_ROLE_LABEL[t.role] })) };
  });

  // ================================================================ Verwaltung der Gemeinde
  on('GET', '/api/municipalities/:slug/dashboard', async ({ req, params }) => {
    const { u, t, role } = await staffAccess(req, params.slug);
    const evs = t.provider_id ? await events.forProvider(t.provider_id) : [];
    const links = await db.prepare('SELECT status, COUNT(*) AS n FROM tenant_org_links WHERE tenant_id = ? GROUP BY status').all(t.id);
    const n = (s) => links.find((l) => l.status === s)?.n || 0;
    const activity = await db.prepare('SELECT * FROM tenant_log WHERE tenant_id = ? ORDER BY id DESC LIMIT 8').all(t.id);
    const notes = await db.prepare("SELECT title, body, link, created_at, read_at FROM notifications WHERE user_id = ? AND kind IN ('org_link', 'staff', 'moderation', 'event_changed') ORDER BY created_at DESC, ins_seq DESC LIMIT 5").all(u.id);
    return {
      municipality: { id: t.id, slug: t.slug, name: t.name, publication: t.publication, status: t.status, providerId: t.provider_id, logo: mediaUrl(t.logo_media_id) },
      role, roleLabel: TENANT_ROLE_LABEL[role],
      can: { profile: role === 'owner', staff: role === 'owner', organizations: RANK[role] >= RANK.admin, publishPosts: RANK[role] >= RANK.admin, publishEvents: RANK[role] >= RANK.admin, posts: true, prepareEvents: true },
      stats: {
        followers: await followers(t.id), eventsPublished: evs.filter((e) => e.status === 'published').length, eventsDraft: evs.filter((e) => ['draft', 'changes_requested'].includes(e.status)).length,
        eventsInReview: evs.filter((e) => ['submitted', 'in_review', 'approved'].includes(e.status)).length, organizations: n('accepted'), requests: n('requested'), invited: n('invited'),
        posts: (await db.prepare("SELECT COUNT(*) AS n FROM tenant_posts WHERE tenant_id = ? AND status = 'published'").get(t.id)).n,
        postDrafts: (await db.prepare("SELECT COUNT(*) AS n FROM tenant_posts WHERE tenant_id = ? AND status = 'draft'").get(t.id)).n,
      },
      checks: publishChecks(t),
      activity: await Promise.all(activity.map(logDto)),
      notifications: notes.map((x) => ({ title: x.title, body: x.body, link: x.link, at: x.created_at, read: !!x.read_at })),
    };
  });

  // ---------- Profil (nur Inhaber/in) ----------
  on('GET', '/api/municipalities/:slug/profile', async ({ req, params }) => {
    const { t } = await staffAccess(req, params.slug, 'owner');
    return { profile: await profileDto(t), checks: publishChecks(t) };
  });
  const profileDto = (t) => ({ name: t.name, description: t.description, website: t.website, contactEmail: t.contact_email, contactPhone: t.contact_phone, address: t.address, region: t.region,
    cover: t.cover, logo: mediaUrl(t.logo_media_id), coverUrl: mediaUrl(t.cover_media_id), publication: t.publication, publishedAt: t.published_at, slug: t.slug });
  on('PATCH', '/api/municipalities/:slug', async ({ req, params, body }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'owner');
    const { values: v, fields } = validateProfile(body);
    if (Object.keys(fields).length) throw bad('invalid_profile', 'Bitte prüfen Sie Ihre Angaben.', fields);
    const map = { name: 'name', description: 'description', website: 'website', contactEmail: 'contact_email', contactPhone: 'contact_phone', address: 'address', region: 'region', cover: 'cover' };
    const keys = Object.keys(v).filter((k) => map[k]);
    if (!keys.length) return { profile: await profileDto(t) };
    return await transaction(db, async () => {
      await db.prepare(`UPDATE tenants SET ${keys.map((k) => `${map[k]} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => v[k]), now(), t.id);
      const fresh = await bySlug(t.id);
      // Eine veröffentlichte Gemeinde darf nicht durch Bearbeiten unvollständig werden
      if (fresh.publication === 'published' && Object.keys(publishChecks(fresh)).length) throw bad('incomplete', 'Eine veröffentlichte Gemeinde braucht ein vollständiges Profil.', publishChecks(fresh));
      if (v.name && t.provider_id) await db.prepare('UPDATE providers SET name = ? WHERE id = ?').run(v.name, t.provider_id);
      await log(t.id, 'profile_changed', u, role, { detail: keys.join(', ') });
      return { profile: await profileDto(fresh), checks: publishChecks(fresh) };
    });
  });
  on('POST', '/api/municipalities/:slug/publish', async ({ req, params }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'owner');
    if (t.status !== 'active') throw conflict('paused', 'Die Gemeinde ist vom CIRUNO-Team pausiert und kann nicht veröffentlicht werden.');
    const e = publishChecks(t);
    if (Object.keys(e).length) throw bad('incomplete', 'Bevor die Gemeinde sichtbar wird, fehlen noch Angaben.', e);
    if (t.publication === 'published') return { publication: 'published' };
    await db.prepare("UPDATE tenants SET publication = 'published', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?").run(now(), now(), t.id);
    await log(t.id, 'published', u, role);
    return { publication: 'published' };
  });
  on('POST', '/api/municipalities/:slug/unpublish', async ({ req, params }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'owner');
    await db.prepare("UPDATE tenants SET publication = 'draft', updated_at = ? WHERE id = ?").run(now(), t.id);
    await log(t.id, 'unpublished', u, role);
    return { publication: 'draft' };
  });

  // ---------- Logo und Titelbild (nur Inhaber/in) ----------
  on('POST', '/api/municipalities/:slug/media/:purpose', async ({ req, params, body }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'owner');
    if (!['logo', 'cover'].includes(params.purpose)) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
    return await transaction(db, async () => {
      const m = await media.store({ ownerType: 'tenant', ownerId: t.id, purpose: params.purpose, upload: body, userId: u.id });
      const col = params.purpose === 'logo' ? 'logo_media_id' : 'cover_media_id';
      await media.remove(t[col]);
      await db.prepare(`UPDATE tenants SET ${col} = ?, updated_at = ? WHERE id = ?`).run(m.id, now(), t.id);
      await log(t.id, params.purpose === 'logo' ? 'logo_changed' : 'cover_changed', u, role);
      return { url: media.url(m.id), width: m.width, height: m.height, size: m.size };
    });
  }, { raw: { types: MEDIA_TYPES, max: MEDIA_MAX_BYTES } });
  on('POST', '/api/municipalities/:slug/media/:purpose/remove', async ({ req, params }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'owner');
    if (!['logo', 'cover'].includes(params.purpose)) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
    const col = params.purpose === 'logo' ? 'logo_media_id' : 'cover_media_id';
    await transaction(db, async () => { await media.remove(t[col]); await db.prepare(`UPDATE tenants SET ${col} = NULL, updated_at = ? WHERE id = ?`).run(now(), t.id); await log(t.id, `${params.purpose}_removed`, u, role); });
    return { ok: true };
  });

  // ---------- Veranstaltungen der Gemeinde (Liste; Bearbeiten über das Veranstaltungsmodul) ----------
  on('GET', '/api/municipalities/:slug/events', async ({ req, params }) => {
    const { t } = await staffAccess(req, params.slug);
    return { providerId: t.provider_id, events: t.provider_id ? await events.forProvider(t.provider_id) : [] };
  });

  // ---------- Mitteilungen ----------
  on('GET', '/api/municipalities/:slug/posts', async ({ req, params }) => {
    const { t } = await staffAccess(req, params.slug);
    const rows = await db.prepare("SELECT * FROM tenant_posts WHERE tenant_id = ? ORDER BY CASE status WHEN 'draft' THEN 0 WHEN 'published' THEN 1 ELSE 2 END, COALESCE(published_at, updated_at) DESC").all(t.id);
    const evs = t.provider_id ? (await events.publicCards({ providerIds: [t.provider_id], limit: 50 })).map((e) => ({ id: e.id, title: e.title, date: e.date })) : [];
    return { posts: await Promise.all(rows.map(async (p) => ({ ...await postDto(p), author: await name(p.author_id), updatedAt: p.updated_at, notified: !!p.notified }))), linkableEvents: evs, categories: POST_CATEGORIES };
  });
  const checkEvent = async (t, eventId) => {
    if (!eventId) return null;
    const r = await db.prepare("SELECT id FROM activities WHERE id = ? AND provider_id = ? AND organizer_type = 'provider'").get(eventId, t.provider_id || '-');
    if (!r) throw bad('invalid_post', 'Bitte prüfen Sie Ihre Angaben.', { eventId: 'Verknüpfen können Sie nur Veranstaltungen Ihrer Gemeinde.' });
    return r.id;
  };
  on('POST', '/api/municipalities/:slug/posts', async ({ req, params, body }) => {
    const { u, t, role } = await staffAccess(req, params.slug);
    await postLimit(t.id);
    const { v, e } = validatePost(body);
    if (Object.keys(e).length) throw bad('invalid_post', 'Bitte prüfen Sie Ihre Angaben.', e);
    const id = `po-${randomUUID().slice(0, 10)}`; const ts = now();
    await transaction(db, async () => {
      await db.prepare("INSERT INTO tenant_posts (id, tenant_id, category, title, body, event_id, status, author_id, created_at, updated_at) VALUES (?,?,?,?,?,?, 'draft', ?,?,?)")
        .run(id, t.id, v.category, v.title, v.body, await checkEvent(t, v.eventId), u.id, ts, ts);
      await log(t.id, 'post_created', u, role, { target: id, detail: v.title });
    });
    return { post: await postDto(await db.prepare('SELECT * FROM tenant_posts WHERE id = ?').get(id)) };
  });
  const ownPost = async (t, pid) => {
    const p = await db.prepare('SELECT * FROM tenant_posts WHERE id = ? AND tenant_id = ?').get(pid, t.id);
    if (!p) throw new HttpError(404, 'not_found', 'Diese Mitteilung gibt es nicht.');
    return p;
  };
  on('PUT', '/api/municipalities/:slug/posts/:pid', async ({ req, params, body }) => {
    const { u, t, role } = await staffAccess(req, params.slug);
    const p = await ownPost(t, params.pid);
    if (p.status === 'archived') throw conflict('archived', 'Archivierte Mitteilungen können nicht mehr bearbeitet werden.');
    if (p.status === 'published' && RANK[role] < RANK.admin) throw forbidden('Veröffentlichte Mitteilungen ändert die Verwaltung der Gemeinde.');
    const { v, e } = validatePost(body);
    if (Object.keys(e).length) throw bad('invalid_post', 'Bitte prüfen Sie Ihre Angaben.', e);
    await transaction(db, async () => {
      await db.prepare('UPDATE tenant_posts SET category = ?, title = ?, body = ?, event_id = ?, updated_at = ? WHERE id = ?').run(v.category, v.title, v.body, await checkEvent(t, v.eventId), now(), p.id);
      await log(t.id, 'post_updated', u, role, { target: p.id, detail: v.title });
    });
    return { post: await postDto(await db.prepare('SELECT * FROM tenant_posts WHERE id = ?').get(p.id)) };
  });
  on('POST', '/api/municipalities/:slug/posts/:pid/publish', async ({ req, params, body }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'admin');
    if (!isPublic(t)) throw conflict('not_published', 'Veröffentlichen Sie zuerst das Profil der Gemeinde. Vorher sieht niemand die Mitteilung.');
    return await transaction(db, async () => {
      const p = await ownPost(t, params.pid);
      if (p.status !== 'draft') throw conflict('invalid_transition', 'Nur Entwürfe können veröffentlicht werden.');
      const ts = now();
      await db.prepare("UPDATE tenant_posts SET status = 'published', published_at = ?, updated_at = ? WHERE id = ?").run(ts, ts, p.id);
      // Verteilung über das bestehende Postfach (kein E-Mail-Versand). Die Gemeinde erfährt nur die Anzahl.
      const ids = body.notify === false ? [] : (await db.asSystem(() => db.prepare('SELECT user_id FROM tenant_followers WHERE tenant_id = ?').all(t.id))).map((r) => r.user_id); // Empfänger der Zustellung; die Liste verlässt den Server nicht
      if (ids.length) {
        await notify(ids, 'municipal_post', `${t.name}: ${p.title}`, p.body.length > 400 ? `${p.body.slice(0, 400)} …` : p.body, `#/gemeinde/${t.slug}/mitteilung/${p.id}`);
        await db.prepare('UPDATE tenant_posts SET notified = 1 WHERE id = ?').run(p.id);
      }
      // Verweis im Ankündigungskanal der offiziellen Community (falls vorhanden); Folgende werden nicht doppelt benachrichtigt
      if (body.channel !== false) await onPublish?.(t, p, u, ids);
      await log(t.id, 'post_published', u, role, { target: p.id, detail: `${p.title} (${ids.length} benachrichtigt)` });
      return { post: await postDto(await db.prepare('SELECT * FROM tenant_posts WHERE id = ?').get(p.id)), notified: ids.length };
    });
  });
  on('POST', '/api/municipalities/:slug/posts/:pid/archive', async ({ req, params }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'admin');
    const p = await ownPost(t, params.pid);
    if (p.status === 'archived') return { ok: true };
    await db.prepare("UPDATE tenant_posts SET status = 'archived', updated_at = ? WHERE id = ?").run(now(), p.id);
    await log(t.id, 'post_archived', u, role, { target: p.id, detail: p.title });
    return { ok: true };
  });

  // ---------- Organisationen (Verwaltung) ----------
  const linkDto = async (l) => {
    const p = await db.prepare('SELECT * FROM providers WHERE id = ?').get(l.provider_id);
    return { id: l.id, status: l.status, statusLabel: LINK_LABEL[l.status], initiatedBy: l.initiated_by, message: l.message, reason: l.reason, endedBy: l.ended_by, createdAt: l.created_at, updatedAt: l.updated_at, organization: p ? orgPublic(p) : null };
  };
  on('GET', '/api/municipalities/:slug/organizations', async ({ req, params }) => {
    const { t } = await staffAccess(req, params.slug, 'admin');
    const rows = await db.prepare("SELECT * FROM tenant_org_links WHERE tenant_id = ? ORDER BY CASE status WHEN 'requested' THEN 0 WHEN 'invited' THEN 1 WHEN 'accepted' THEN 2 ELSE 3 END, updated_at DESC").all(t.id);
    return { links: await Promise.all(rows.map(linkDto)) };
  });
  // Suche nach Organisationen zum Einladen: nur geprüfte, nur öffentliche Angaben
  on('GET', '/api/municipalities/:slug/organization-search', async ({ req, params, query }) => {
    const { t } = await staffAccess(req, params.slug, 'admin');
    const q = (query.get('q') || '').trim().toLowerCase().slice(0, 60);
    const busy = new Set((await db.prepare("SELECT provider_id FROM tenant_org_links WHERE tenant_id = ? AND status IN ('requested', 'invited', 'accepted')").all(t.id)).map((r) => r.provider_id));
    const official = new Set((await db.prepare('SELECT provider_id FROM tenants WHERE provider_id IS NOT NULL').all()).map((r) => r.provider_id));
    const rows = (await db.prepare("SELECT * FROM providers WHERE verified = 1 AND status = 'active' AND kind <> 'Kommune' ORDER BY name").all())
      .filter((p) => !official.has(p.id) && (!q || `${p.name} ${p.short_name} ${p.kind} ${p.district}`.toLowerCase().includes(q)));
    return { organizations: rows.slice(0, 30).map((p) => ({ ...orgPublic(p), linked: busy.has(p.id) })) };
  });
  on('POST', '/api/municipalities/:slug/organizations/invite', async ({ req, params, body }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'admin');
    await linkLimit(`t:${t.id}`);
    const p = await db.prepare("SELECT * FROM providers WHERE id = ? AND verified = 1 AND status = 'active' AND kind <> 'Kommune'").get(str(body.providerId, 40));
    if (!p || await db.prepare('SELECT 1 FROM tenants WHERE provider_id = ?').get(p.id)) throw new HttpError(404, 'not_found', 'Diese Organisation gibt es nicht oder sie ist noch nicht geprüft.');
    const message = str(body.message, 500);
    if (contentFlags(message).length) throw bad('invalid_message', 'Bitte prüfen Sie die Nachricht.', { message: 'Bitte keine Links, Kontonummern oder Zahlungsaufforderungen.' });
    const id = `l-${randomUUID().slice(0, 10)}`;
    try {
      await transaction(db, async () => {
        await db.prepare("INSERT INTO tenant_org_links (id, tenant_id, provider_id, status, initiated_by, message, created_by, created_at, updated_at) VALUES (?,?,?, 'invited', 'tenant', ?,?,?,?)").run(id, t.id, p.id, message, u.id, now(), now());
        await log(t.id, 'org_invited', u, role, { target: p.id, detail: p.name });
        await notify(await orgUserIds(p.id), 'org_link', `Einladung von ${t.name}`, `${t.name} möchte ${p.name} in das lokale Netzwerk aufnehmen.${message ? `\nNachricht: ${message}` : ''}\nDie Gemeinde erhält dadurch keinen Zugriff auf Ihre internen Daten.`, orgLink(p));
      });
    } catch (e) {
      if (isUniqueViolation(e, 'tenant_org_links')) throw conflict('already_linked', 'Mit dieser Organisation gibt es schon eine Anfrage, Einladung oder Verknüpfung.');
      throw e;
    }
    return { link: await linkDto(await db.prepare('SELECT * FROM tenant_org_links WHERE id = ?').get(id)) };
  });
  /** Statuswechsel einer Verknüpfung. side: tenant | organization */
  const LINK_ACTIONS = {
    accept: { from: { tenant: 'requested', organization: 'invited' }, to: 'accepted' },
    decline: { from: { tenant: 'requested', organization: 'invited' }, to: 'declined' },
    withdraw: { from: { tenant: 'invited', organization: 'requested' }, to: 'ended' },
    end: { from: { tenant: 'accepted', organization: 'accepted' }, to: 'ended' },
  };
  async function changeLink(link, action, side, u, reason) {
    const a = LINK_ACTIONS[action];
    if (!a) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    if (link.status !== a.from[side]) throw conflict('invalid_transition', `Im Status „${LINK_LABEL[link.status]}“ ist das nicht möglich.`);
    const why = str(reason, 500);
    if (contentFlags(why).length) throw bad('invalid_reason', 'Bitte prüfen Sie die Begründung.', { reason: 'Bitte keine Links, Kontonummern oder Zahlungsaufforderungen.' });
    const t = await db.prepare('SELECT * FROM tenants WHERE id = ?').get(link.tenant_id); const p = await db.prepare('SELECT * FROM providers WHERE id = ?').get(link.provider_id);
    await db.prepare('UPDATE tenant_org_links SET status = ?, reason = ?, decided_by = ?, ended_by = ?, updated_at = ? WHERE id = ?')
      .run(a.to, why || null, u.id, a.to === 'ended' ? side : null, now(), link.id);
    await log(t.id, `org_${action}`, u, side === 'tenant' ? await tenancy.roleIn(t.id, u.id) : 'organization', { target: p.id, detail: `${p.name}${why ? ` – ${why}` : ''}` });
    const text = { accept: 'angenommen', decline: 'abgelehnt', withdraw: 'zurückgezogen', end: 'beendet' }[action];
    if (side === 'tenant') await notify(await orgUserIds(p.id), 'org_link', `${t.name}: Verknüpfung ${text}`, `${t.name} hat die Verknüpfung mit ${p.name} ${text}.${why ? `\nBegründung: ${why}` : ''}`, orgLink(p));
    else await notify(await staffIds(t.id), 'org_link', `${p.name}: Verknüpfung ${text}`, `${p.name} hat die Verknüpfung mit ${t.name} ${text}.${why ? `\nBegründung: ${why}` : ''}`, `#/gemeinde/${t.slug}/verwaltung?tab=organisationen`);
    return await linkDto(await db.prepare('SELECT * FROM tenant_org_links WHERE id = ?').get(link.id));
  }
  on('POST', '/api/municipalities/:slug/organizations/:lid/:action', async ({ req, params, body }) => {
    const { u, t } = await staffAccess(req, params.slug, 'admin');
    return await transaction(db, async () => {
      const link = await db.prepare('SELECT * FROM tenant_org_links WHERE id = ? AND tenant_id = ?').get(params.lid, t.id);
      if (!link) throw new HttpError(404, 'not_found', 'Diese Verknüpfung gibt es nicht.');
      return { link: await changeLink(link, params.action, 'tenant', u, body.reason) };
    });
  });

  // ---------- Seite der Organisation ----------
  // Die Logik liegt hier; aufgerufen wird sie aus dem Organisationsmodul (mit Rechteprüfung je Organisation)
  // und über den älteren Anbieterbereich (Gruppenkonto mit Rolle Inhaber/in oder Verwaltung).
  async function listForOrg(org) {
    const links = await db.prepare('SELECT * FROM tenant_org_links WHERE provider_id = ? ORDER BY updated_at DESC, ins_seq DESC').all(org.id);
    const busy = new Set(links.filter((l) => ['requested', 'invited', 'accepted'].includes(l.status)).map((l) => l.tenant_id));
    const tenants = await db.prepare("SELECT * FROM tenants WHERE publication = 'published' AND status = 'active' ORDER BY name").all();
    return {
      organization: { ...orgPublic(org), canRequest: !!org.verified && org.status === 'active' },
      links: await Promise.all(links.map(async (l) => { const t = await db.prepare('SELECT slug, name, publication, status FROM tenants WHERE id = ?').get(l.tenant_id); return { id: l.id, status: l.status, statusLabel: LINK_LABEL[l.status], initiatedBy: l.initiated_by, message: l.message, reason: l.reason, endedBy: l.ended_by, updatedAt: l.updated_at, municipality: { slug: t.slug, name: t.name, visible: isPublic(t) } }; })),
      municipalities: tenants.map((t) => ({ id: t.id, slug: t.slug, name: t.name, region: t.region, linked: busy.has(t.id) })),
    };
  }
  async function requestFromOrg(org, u, tid, rawMessage) {
    await linkLimit(`p:${org.id}`);
    if (!org.verified) throw conflict('unverified', 'Ihre Organisation ist noch nicht vom CIRUNO-Team geprüft. Danach können Sie Gemeinden anfragen.');
    if (org.status !== 'active') throw conflict('deactivated', 'Die Organisation ist deaktiviert.');
    const t = await db.prepare('SELECT * FROM tenants WHERE id = ? OR slug = ?').get(tid, tid);
    if (!t || !isPublic(t)) throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht.');
    const message = str(rawMessage, 500);
    if (contentFlags(message).length) throw bad('invalid_message', 'Bitte prüfen Sie die Nachricht.', { message: 'Bitte keine Links, Kontonummern oder Zahlungsaufforderungen.' });
    const id = `l-${randomUUID().slice(0, 10)}`;
    try {
      await transaction(db, async () => {
        await db.prepare("INSERT INTO tenant_org_links (id, tenant_id, provider_id, status, initiated_by, message, created_by, created_at, updated_at) VALUES (?,?,?, 'requested', 'organization', ?,?,?,?)").run(id, t.id, org.id, message, u.id, now(), now());
        await log(t.id, 'org_requested', u, 'organization', { target: org.id, detail: org.name });
        await notify(await staffIds(t.id), 'org_link', `Neue Anfrage: ${org.name}`, `${org.name} (${org.kind}) möchte sich mit ${t.name} verknüpfen.${message ? `\nNachricht: ${message}` : ''}`, `#/gemeinde/${t.slug}/verwaltung?tab=organisationen`);
      });
    } catch (e) {
      if (isUniqueViolation(e, 'tenant_org_links')) throw conflict('already_linked', 'Mit dieser Gemeinde gibt es schon eine Anfrage, Einladung oder Verknüpfung.');
      throw e;
    }
    return { id, tenant: { id: t.id, name: t.name } };
  }
  async function changeFromOrg(org, lid, action, u, reason) {
    const link = await db.prepare('SELECT * FROM tenant_org_links WHERE id = ? AND provider_id = ?').get(lid, org.id);
    if (!link) throw new HttpError(404, 'not_found', 'Diese Verknüpfung gibt es nicht.');
    const out = await changeLink(link, action, 'organization', u, reason);
    const t = await db.prepare('SELECT slug, name FROM tenants WHERE id = ?').get(link.tenant_id);
    return { ...out, municipality: { slug: t.slug, name: t.name } };
  }
  /** Älterer Anbieterbereich: Gruppenkonto, das in seiner Organisation Inhaber/in oder Verwaltung ist */
  async function requireOrg(req) {
    const u = await requireUser(req);
    if (u.role !== 'provider' || !u.provider_id) throw forbidden('Diesen Bereich nutzen Verantwortliche einer Organisation.');
    if (await db.prepare('SELECT 1 FROM tenants WHERE provider_id = ?').get(u.provider_id)) throw forbidden('Das offizielle Konto einer Gemeinde verknüpft sich nicht mit Gemeinden. Nutzen Sie die Gemeindeverwaltung.');
    if (!['owner', 'admin'].includes(await orgAccess.roleIn(u.provider_id, u.id))) throw forbidden('Gemeinden verknüpft die Inhaberin oder die Verwaltung der Organisation.');
    return { u, org: await db.prepare('SELECT * FROM providers WHERE id = ?').get(u.provider_id) };
  }
  on('GET', '/api/me/organization/municipalities', async ({ req }) => await listForOrg((await requireOrg(req)).org));
  on('POST', '/api/me/organization/municipalities/:tid/request', async ({ req, params, body }) => {
    const { u, org } = await requireOrg(req);
    return { ok: true, id: (await requestFromOrg(org, u, params.tid, body.message)).id };
  });
  on('POST', '/api/me/organization/links/:lid/:action', async ({ req, params, body }) => {
    const { u, org } = await requireOrg(req);
    return await transaction(db, async () => ({ link: await changeFromOrg(org, params.lid, params.action, u, body.reason) }));
  });

  // ---------- Mitarbeitende ----------
  on('GET', '/api/municipalities/:slug/staff', async ({ req, params }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'admin');
    const rows = await db.prepare('SELECT m.user_id, m.role, m.created_at, p.display_name FROM tenant_members m JOIN user_profiles p ON p.user_id = m.user_id WHERE m.tenant_id = ? ORDER BY m.role, p.display_name').all(t.id);
    const invites = role === 'owner' ? await db.prepare('SELECT * FROM tenant_staff_invites WHERE tenant_id = ? ORDER BY created_at DESC, ins_seq DESC LIMIT 30').all(t.id) : [];
    return {
      // nur Anzeigenamen – keine Kontaktdaten der Mitarbeitenden
      staff: rows.map((r) => ({ id: r.user_id, name: r.display_name, role: r.role, roleLabel: TENANT_ROLE_LABEL[r.role], since: r.created_at, me: r.user_id === u.id })),
      invites: await Promise.all(invites.map(async (i) => ({ id: i.id, role: i.role, roleLabel: TENANT_ROLE_LABEL[i.role], label: i.label, expiresAt: i.expires_at, used: !!i.used_at, usedBy: await name(i.used_by), revoked: !!i.revoked_at, expired: !i.used_at && i.expires_at <= now() }))),
      roles: TENANT_ROLE_LABEL,
    };
  });
  async function createStaffInvite(t, role, label, user) {
    if (!RANK[role]) throw bad('invalid_role', 'Bitte wählen Sie eine Rolle.', { role: 'Bitte wählen Sie eine Rolle.' });
    const token = randomBytes(32).toString('base64url');
    const id = `si-${randomUUID().slice(0, 10)}`;
    const expires = new Date(clock().getTime() + INVITE_DAYS * 86400000).toISOString();
    await db.prepare('INSERT INTO tenant_staff_invites (id, tenant_id, token_hash, role, label, expires_at, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)').run(id, t.id, sha256(token), role, str(label, 60), expires, user.id, now());
    return { id, token, link: `#/gemeinde-einladung/${token}`, role, expiresAt: expires };
  }
  on('POST', '/api/municipalities/:slug/staff/invites', async ({ req, params, body }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'owner');
    return await transaction(db, async () => {
      const inv = await createStaffInvite(t, body.role, body.label, u);
      await log(t.id, 'staff_invite_created', u, role, { detail: `${TENANT_ROLE_LABEL[inv.role]}${body.label ? ` – ${str(body.label, 60)}` : ''}` });
      return { invite: inv };
    });
  });
  on('POST', '/api/municipalities/:slug/staff/invites/:iid/revoke', async ({ req, params }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'owner');
    const r = await db.prepare('UPDATE tenant_staff_invites SET revoked_at = ? WHERE id = ? AND tenant_id = ? AND revoked_at IS NULL AND used_at IS NULL').run(now(), params.iid, t.id);
    if (!r.changes) throw new HttpError(404, 'not_found', 'Diesen offenen Einladungslink gibt es nicht.');
    await log(t.id, 'staff_invite_revoked', u, role);
    return { ok: true };
  });
  const owners = async (tid) => (await db.prepare("SELECT COUNT(*) AS n FROM tenant_members WHERE tenant_id = ? AND role = 'owner'").get(tid)).n;
  on('POST', '/api/municipalities/:slug/staff/:uid/role', async ({ req, params, body }) => {
    const { u, t, role } = await staffAccess(req, params.slug, 'owner');
    if (!RANK[body.role]) throw bad('invalid_role', 'Bitte wählen Sie eine Rolle.', { role: 'Bitte wählen Sie eine Rolle.' });
    return await transaction(db, async () => {
      const m = await db.prepare('SELECT * FROM tenant_members WHERE tenant_id = ? AND user_id = ?').get(t.id, params.uid);
      if (!m) throw new HttpError(404, 'not_found', 'Diese Person arbeitet hier nicht mit.');
      if (m.role === 'owner' && body.role !== 'owner' && await owners(t.id) <= 1) throw conflict('last_owner', 'Es muss immer mindestens eine Inhaberin oder einen Inhaber geben.');
      if (deletions && RANK[body.role] < RANK[m.role]) await deletions.moderated('tenantrole', `${t.id}.${body.role}`, role, m.user_id);
      await db.prepare('UPDATE tenant_members SET role = ? WHERE tenant_id = ? AND user_id = ?').run(body.role, t.id, m.user_id);
      await log(t.id, 'staff_role_changed', u, role, { target: m.user_id, detail: `${await name(m.user_id)}: ${TENANT_ROLE_LABEL[m.role]} → ${TENANT_ROLE_LABEL[body.role]}` });
      if (m.user_id !== u.id) await notify([m.user_id], 'staff', `${t.name}: neue Rolle`, `Ihre Rolle in der Gemeindeverwaltung ist jetzt „${TENANT_ROLE_LABEL[body.role]}“.`, `#/gemeinde/${t.slug}/verwaltung`);
      return { ok: true };
    });
  });
  on('POST', '/api/municipalities/:slug/staff/:uid/remove', async ({ req, params }) => {
    const u = await requireUser(req);
    const t = await bySlug(params.slug);
    const myRole = t && await tenancy.roleIn(t.id, u.id);
    if (!t || !myRole) throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht oder Sie arbeiten dort nicht mit.');
    const self = params.uid === u.id;
    if (!self && myRole !== 'owner') throw forbidden('Mitarbeitende entfernt nur die Inhaberin oder der Inhaber.');
    return await transaction(db, async () => {
      const m = await db.prepare('SELECT * FROM tenant_members WHERE tenant_id = ? AND user_id = ?').get(t.id, params.uid);
      if (!m) throw new HttpError(404, 'not_found', 'Diese Person arbeitet hier nicht mit.');
      if (m.role === 'owner' && await owners(t.id) <= 1) throw conflict('last_owner', 'Die letzte Inhaberin oder der letzte Inhaber kann nicht entfernt werden. Übertragen Sie die Rolle vorher.');
      if (deletions) await deletions.moderated('tenantrole', `${t.id}.none`, self ? 'self' : myRole, m.user_id);
      await db.prepare('DELETE FROM tenant_members WHERE tenant_id = ? AND user_id = ?').run(t.id, m.user_id);
      await log(t.id, self ? 'staff_left' : 'staff_removed', u, myRole, { target: m.user_id, detail: await name(m.user_id) });
      if (!self) await notify([m.user_id], 'staff', `${t.name}: Zugang beendet`, 'Sie arbeiten nicht mehr in der Gemeindeverwaltung mit.', null);
      return { ok: true };
    });
  });
  // Einladung annehmen (Link wird nur einmal angezeigt; gespeichert ist nur der Hash)
  // Suche über den Prüfwert (Besitz des Links ist die Berechtigung). Nur ein gültiger Link gibt die Gemeinde für diese
  // Transaktion frei („tenant_invite“): Dann darf sich die Person selbst eintragen (Row-Level Security, Migration 012).
  const inviteState = (i) => (!i ? 'invalid' : i.revoked_at ? 'revoked' : i.used_at ? 'used' : i.expires_at <= now() ? 'expired' : 'ok');
  const inviteByToken = async (token) => {
    const i = await db.asSystem(() => db.prepare('SELECT * FROM tenant_staff_invites WHERE token_hash = ?').get(sha256(String(token).slice(0, 100))));
    if (inviteState(i) === 'ok') await db.grant('tenant_invite', i.tenant_id);
    return i;
  };
  on('GET', '/api/staff-invites/:token', async ({ req, params }) => {
    await tokenLimit(ipOf(req));
    const i = await inviteByToken(params.token); const st = inviteState(i);
    if (st !== 'ok') throw new HttpError(404, 'invalid_invite', st === 'expired' ? 'Dieser Einladungslink ist abgelaufen.' : 'Dieser Einladungslink ist nicht (mehr) gültig.');
    const t = await db.prepare('SELECT name, slug FROM tenants WHERE id = ?').get(i.tenant_id);
    return { invite: { municipality: t.name, role: i.role, roleLabel: TENANT_ROLE_LABEL[i.role], expiresAt: i.expires_at } };
  });
  on('POST', '/api/staff-invites/:token/accept', async ({ req, params }) => {
    const u = await requireUser(req);
    await tokenLimit(`u:${u.id}`);
    if (u.role === 'team') throw forbidden('Konten des CIRUNO-Teams arbeiten nicht in Gemeindeverwaltungen mit.');
    return await transaction(db, async () => {
      const i = await inviteByToken(params.token); const st = inviteState(i);
      if (st !== 'ok') throw new HttpError(404, 'invalid_invite', st === 'expired' ? 'Dieser Einladungslink ist abgelaufen.' : 'Dieser Einladungslink ist nicht (mehr) gültig.');
      const t = await db.prepare('SELECT * FROM tenants WHERE id = ?').get(i.tenant_id);
      const existing = await db.prepare('SELECT role FROM tenant_members WHERE tenant_id = ? AND user_id = ?').get(t.id, u.id);
      // Einmalig – zusätzlich zur serialisierbaren Transaktion direkt in der Anweisung abgesichert (Phase 15)
      const used = await db.prepare('UPDATE tenant_staff_invites SET used_by = ?, used_at = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?').run(u.id, now(), i.id, now());
      if (used.changes !== 1) throw new HttpError(404, 'invalid_invite', 'Dieser Einladungslink ist nicht (mehr) gültig.');
      // Eine Einladung stuft nie herab
      if (!existing) await db.prepare('INSERT INTO tenant_members (tenant_id, user_id, role, added_by, created_at) VALUES (?,?,?,?,?)').run(t.id, u.id, i.role, i.created_by, now());
      else if (RANK[i.role] > RANK[existing.role]) await db.prepare('UPDATE tenant_members SET role = ? WHERE tenant_id = ? AND user_id = ?').run(i.role, t.id, u.id);
      await log(t.id, 'staff_joined', u, i.role, { target: u.id, detail: `${await name(u.id)} als ${TENANT_ROLE_LABEL[i.role]}` });
      return { slug: t.slug, role: await tenancy.roleIn(t.id, u.id) };
    });
  });

  // ---------- Verlauf ----------
  const LOG_LABEL = {
    created: 'Gemeinde angelegt', profile_changed: 'Profil geändert', published: 'Profil veröffentlicht', unpublished: 'Veröffentlichung zurückgenommen', logo_changed: 'Logo geändert', cover_changed: 'Titelbild geändert',
    logo_removed: 'Logo entfernt', cover_removed: 'Titelbild entfernt', post_created: 'Mitteilung angelegt', post_updated: 'Mitteilung bearbeitet', post_published: 'Mitteilung veröffentlicht', post_archived: 'Mitteilung archiviert',
    org_invited: 'Organisation eingeladen', org_requested: 'Anfrage einer Organisation', org_accept: 'Verknüpfung angenommen', org_decline: 'Verknüpfung abgelehnt', org_withdraw: 'Anfrage zurückgezogen', org_end: 'Verknüpfung beendet',
    staff_invite_created: 'Einladungslink für Mitarbeit erstellt', staff_invite_revoked: 'Einladungslink widerrufen', staff_joined: 'Mitarbeit angenommen', staff_role_changed: 'Rolle geändert', staff_removed: 'Mitarbeit beendet', staff_left: 'Mitarbeit selbst beendet',
    team_paused: 'Vom CIRUNO-Team pausiert', team_resumed: 'Vom CIRUNO-Team fortgesetzt', owner_invite_created: 'Inhaber-Einladung durch das CIRUNO-Team',
  };
  const logDto = async (r) => ({ action: r.action, label: LOG_LABEL[r.action] || r.action, actor: r.actor_role === 'team' ? 'CIRUNO-Team' : r.actor_role === 'organization' ? 'Organisation' : await name(r.actor_user_id),
    role: TENANT_ROLE_LABEL[r.actor_role] || null, detail: r.detail, at: r.created_at });
  on('GET', '/api/municipalities/:slug/log', async ({ req, params }) => {
    const { t } = await staffAccess(req, params.slug, 'admin');
    return { log: await Promise.all((await db.prepare('SELECT * FROM tenant_log WHERE tenant_id = ? ORDER BY id DESC LIMIT 200').all(t.id)).map(logDto)) };
  });

  // ================================================================ CIRUNO-Team
  on('GET', '/api/team/municipalities', async ({ req }) => {
    await requireTeam(req);
    return { municipalities: await Promise.all((await db.prepare('SELECT * FROM tenants ORDER BY name').all()).map(async (t) => ({
      id: t.id, slug: t.slug, name: t.name, region: t.region, status: t.status, publication: t.publication, createdAt: t.created_at,
      staff: (await db.prepare('SELECT COUNT(*) AS n FROM tenant_members WHERE tenant_id = ?').get(t.id)).n, owners: await owners(t.id), followers: await followers(t.id),
      organizations: (await db.prepare("SELECT COUNT(*) AS n FROM tenant_org_links WHERE tenant_id = ? AND status = 'accepted'").get(t.id)).n,
    }))) };
  });
  on('POST', '/api/team/municipalities', async ({ req, body }) => {
    const u = await requireTeam(req);
    const nm = str(body.name, 80); const region = str(body.region, 80);
    const slug = slugify(str(body.slug, 40) || nm);
    const fields = {};
    if (nm.length < 3) fields.name = 'Bitte geben Sie den Namen der Gemeinde an.';
    if (slug.length < 3) fields.slug = 'Die Kennung braucht mindestens 3 Buchstaben oder Ziffern.';
    else if (await db.prepare('SELECT 1 FROM tenants WHERE slug = ?').get(slug)) fields.slug = 'Diese Kennung ist schon vergeben.';
    if (Object.keys(fields).length) throw bad('invalid_municipality', 'Bitte prüfen Sie Ihre Angaben.', fields);
    const tid = `t-${slug}`.slice(0, 40); const pid = `p-${slug}`.slice(0, 40); const ts = now();
    if (await db.prepare('SELECT 1 FROM tenants WHERE id = ?').get(tid) || await db.prepare('SELECT 1 FROM providers WHERE id = ?').get(pid)) throw conflict('exists', 'Diese Gemeinde gibt es schon.');
    return await transaction(db, async () => {
      await db.prepare("INSERT INTO tenants (id, slug, name, region, created_at, updated_at) VALUES (?,?,?,?,?,?)").run(tid, slug, nm, region, ts, ts);
      // Offizielles Konto für Veranstaltungen; vom Team angelegt und damit geprüft
      await db.prepare("INSERT INTO providers (id, name, short_name, kind, verified, verified_at, responsible, created_at, tenant_id) VALUES (?,?,?, 'Kommune', 1, ?, 'Verwaltung der Gemeinde', ?, ?)").run(pid, nm, nm.slice(0, 30), ts, ts, tid);
      await db.prepare('UPDATE tenants SET provider_id = ? WHERE id = ?').run(pid, tid);
      await db.prepare("INSERT INTO tenant_log (tenant_id, action, actor_user_id, actor_role, detail, created_at) VALUES (?, 'created', ?, 'team', ?, ?)").run(tid, u.id, nm, ts);
      const t = await db.prepare('SELECT * FROM tenants WHERE id = ?').get(tid);
      const inv = await createStaffInvite(t, 'owner', 'Erste Inhaberin / erster Inhaber', u);
      await db.prepare("INSERT INTO tenant_log (tenant_id, action, actor_user_id, actor_role, created_at) VALUES (?, 'owner_invite_created', ?, 'team', ?)").run(tid, u.id, ts);
      return { municipality: { id: tid, slug, name: nm }, ownerInvite: inv };
    });
  });
  on('POST', '/api/team/municipalities/:id/owner-invite', async ({ req, params }) => {
    const u = await requireTeam(req);
    const t = await db.prepare('SELECT * FROM tenants WHERE id = ?').get(params.id);
    if (!t) throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht.');
    return await transaction(db, async () => {
      const inv = await createStaffInvite(t, 'owner', 'Inhaber-Einladung durch das CIRUNO-Team', u);
      await db.prepare("INSERT INTO tenant_log (tenant_id, action, actor_user_id, actor_role, created_at) VALUES (?, 'owner_invite_created', ?, 'team', ?)").run(t.id, u.id, now());
      return { ownerInvite: inv };
    });
  });
  on('POST', '/api/team/municipalities/:id/:action', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    if (!['pause', 'resume'].includes(params.action)) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    const t = await db.prepare('SELECT * FROM tenants WHERE id = ?').get(params.id);
    if (!t) throw new HttpError(404, 'not_found', 'Diese Gemeinde gibt es nicht.');
    const why = str(body.reason, 500);
    if (params.action === 'pause' && why.length < 10) throw bad('reason_required', 'Bitte begründen Sie die Pause (mindestens 10 Zeichen).', { reason: 'Bitte begründen Sie die Pause.' });
    await transaction(db, async () => {
      if (deletions) await deletions.moderated(params.action === 'pause' ? 'tenantpause' : 'tenantresume', t.id, 'team');
      await db.prepare('UPDATE tenants SET status = ?, updated_at = ? WHERE id = ?').run(params.action === 'pause' ? 'paused' : 'active', now(), t.id);
      await db.prepare('INSERT INTO tenant_log (tenant_id, action, actor_user_id, actor_role, detail, created_at) VALUES (?,?,?,?,?,?)').run(t.id, params.action === 'pause' ? 'team_paused' : 'team_resumed', u.id, 'team', why || null, now());
      await notify(await staffIds(t.id, 'owner'), 'staff', `${t.name}: ${params.action === 'pause' ? 'vom CIRUNO-Team pausiert' : 'wieder aktiv'}`, params.action === 'pause' ? `Die Gemeindeseite ist vorübergehend nicht sichtbar.\nBegründung: ${why}` : 'Die Gemeindeseite ist wieder aktiv.', null);
    });
    return { ok: true };
  });

  // ================================================================ Vor Ort entdecken
  const TYPES = ['gemeinden', 'organisationen', 'communities', 'veranstaltungen', 'mitteilungen', 'angebote'];
  on('GET', '/api/discover', async ({ query }) => {
    const q = (query.get('q') || '').trim().toLowerCase().slice(0, 60);
    const type = TYPES.includes(query.get('typ')) ? query.get('typ') : '';
    const category = CATEGORIES.includes(query.get('kategorie')) ? query.get('kategorie') : '';
    const kind = ORG_KINDS.includes(query.get('art')) ? query.get('art') : '';
    const offerType = type === 'angebote' && OFFER_TYPES[query.get('art')] ? query.get('art') : '';
    const places = await db.prepare("SELECT id, slug, name FROM tenants WHERE publication = 'published' AND status = 'active' ORDER BY name").all();
    const place = places.find((p) => p.slug === query.get('ort')) || null;
    const lim = type ? 60 : 6;
    const has = (text) => !q || String(text).toLowerCase().includes(q);
    const want = (k) => !type || type === k;
    const out = { places: places.map((p) => ({ slug: p.slug, name: p.name })), filter: { q, typ: type, kategorie: category, ort: place?.slug || '', art: kind } };
    if (want('gemeinden')) out.municipalities = await Promise.all((await db.prepare("SELECT * FROM tenants WHERE publication = 'published' AND status = 'active' ORDER BY name").all())
      .filter((t) => (!place || t.id === place.id) && has(`${t.name} ${t.region} ${t.description}`)).slice(0, lim).map(cardDto));
    if (want('organisationen') && !category) {
      const official = new Set((await db.prepare('SELECT provider_id FROM tenants WHERE provider_id IS NOT NULL').all()).map((r) => r.provider_id));
      const linkedTo = async (pid) => await db.prepare(`SELECT t.slug, t.name FROM tenant_org_links l JOIN tenants t ON t.id = l.tenant_id WHERE l.provider_id = ? AND l.status = 'accepted' AND t.publication = 'published' AND t.status = 'active' ORDER BY t.name`).all(pid);
      out.organizations = (await Promise.all((await db.prepare("SELECT * FROM providers WHERE verified = 1 AND publication = 'published' AND status = 'active' AND kind <> 'Kommune' ORDER BY name").all())
        .filter((p) => !official.has(p.id) && (!kind || p.kind === kind)).map(async (p) => ({ ...orgPublic(p), municipalities: await linkedTo(p.id), upcoming: (await events.publicCards({ providerIds: [p.id], limit: 1 }))[0] || null }))))
        .filter((o) => (!place || o.municipalities.some((m) => m.slug === place.slug)) && has(`${o.name} ${o.kind} ${o.description} ${o.district}`)).slice(0, lim);
    }
    if (want('communities')) out.communities = (await db.prepare(`SELECT c.*, ciruno_community_member_count(c.id) AS members FROM communities c
      WHERE c.status = 'active' AND c.visibility = 'public' ORDER BY members DESC, c.name`).all())
      .filter((c) => (!place || c.tenant_id === place.id) && (!category || c.category === category) && has(`${c.name} ${c.tagline} ${c.description} ${c.place}`)).slice(0, lim)
      .map((c) => ({ slug: c.slug, name: c.name, tagline: c.tagline, category: c.category, cover: c.cover, place: c.place, memberCount: c.members }));
    if (want('veranstaltungen')) out.events = await events.publicCards({ tenantId: place?.id || null, q, category, limit: lim });
    if (want('mitteilungen') && !category) out.posts = await Promise.all((await db.prepare(`SELECT p.*, t.slug AS t_slug, t.name AS t_name FROM tenant_posts p JOIN tenants t ON t.id = p.tenant_id
      WHERE p.status = 'published' AND t.publication = 'published' AND t.status = 'active' ORDER BY p.published_at DESC LIMIT 200`).all())
      .filter((p) => (!place || p.tenant_id === place.id) && has(`${p.title} ${p.body}`)).slice(0, lim).map(async (p) => await postDto(p, { slug: p.t_slug, name: p.t_name })));
    // Angebote lokaler Organisationen; Ort = mit der Gemeinde verknüpfte Organisationen
    if (want('angebote') && !category) {
      const ids = place ? (await db.prepare("SELECT provider_id FROM tenant_org_links WHERE tenant_id = ? AND status = 'accepted'").all(place.id)).map((r) => r.provider_id) : null;
      out.offers = await listPublicOffers(db, clock().toISOString().slice(0, 10), { providerIds: ids, type: offerType, q, limit: lim });
    }
    out.filter.art = offerType || kind;
    return out;
  });

  return { bySlug, links: { listForOrg, request: requestFromOrg, change: changeFromOrg }, setOnPublish(fn) { onPublish = fn; } };
}
