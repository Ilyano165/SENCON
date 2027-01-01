// Modul Organisationen: öffentliches Profil, Verwaltung mit mehreren Verantwortlichen und Rollen, Anträge
// (neue Organisation, Übernahme eines bestehenden Profils), Prüfung durch das CIRUNO-Team, Verknüpfungen mit
// Gemeinden und Communities, Bilder, Verlauf.
//
// Trennung: Jeder Verwaltungsendpunkt ermittelt die Organisation aus dem Pfad und prüft die Rolle der Person in
// genau dieser Organisation (org_members). Ohne Rolle antwortet der Server mit 404 – er verrät nicht, ob es einen
// Entwurf gibt. Datensätze (Einladungen, Anträge, Verknüpfungen) werden immer zusätzlich über provider_id eingeschränkt.
// Offizielle Konten von Gemeinden gehören nicht hierher; sie werden über die Gemeindeverwaltung geführt.
//
// Prüfung: „Geprüft“ heißt, dass das CIRUNO-Team die Angaben von Hand geprüft hat. Es gibt keine automatische
// Unternehmens- oder Registerprüfung; die interne Notiz des Teams (wie geprüft wurde) ist nie öffentlich.
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { splitRight } from './deletions.js';
import { transaction, isUniqueViolation } from '../db.js';
import { HttpError, bad, forbidden, conflict, str, limiter } from '../http.js';
import { contentFlags } from '../../src/data/content.js';
import { PHOTOS } from '../../src/data/seed.js';
import { MEDIA_MAX_BYTES, MEDIA_TYPES } from './media.js';
import { ORG_KIND_LABEL, COMMERCIAL_KINDS } from '../../src/data/org-kinds.js';
import { listPublicOffers } from './offers.js';

export const ORG_RANK = { member: 1, editor: 2, admin: 3, owner: 4 };
export const ORG_ROLE_LABEL = { owner: 'Inhaber/in', admin: 'Verwaltung', editor: 'Redaktion', member: 'Mitarbeit' };
export const ORG_PERMISSIONS = { events: 'Veranstaltungen als Entwurf vorbereiten', profile: 'Profiltexte vorbereiten', offers: 'Angebote als Entwurf vorbereiten' };
export { ORG_KIND_LABEL };
/** Zusatzangaben je Art – ein gemeinsames Profil, nur die Felder unterscheiden sich */
export const ORG_EXTRA_FIELDS = {
  Unternehmen: [['branch', 'Branche', 80], ['openingHours', 'Öffnungszeiten', 200]],
  Einzelhandel: [['assortment', 'Sortiment', 200], ['openingHours', 'Öffnungszeiten', 200]],
  Verein: [['founded', 'Gegründet (Jahr)', 4], ['joining', 'So werden Sie Mitglied', 300]],
  Schule: [['schoolType', 'Schulform', 80], ['sponsor', 'Träger', 120]],
  Kultureinrichtung: [['openingHours', 'Öffnungszeiten', 200], ['admission', 'Eintritt', 200]],
  Sporteinrichtung: [['sports', 'Sportarten und Angebote', 200], ['openingHours', 'Öffnungszeiten', 200]],
  Institution: [['responsibility', 'Zuständigkeit', 200], ['openingHours', 'Öffnungszeiten', 200]],
  Initiative: [['focus', 'Worum es uns geht', 200]],
  Sonstige: [['focus', 'Schwerpunkt', 200]],
};
const STATUS_LABEL = { active: 'Aktiv', deactivated: 'Deaktiviert' };
const APP_LABEL = { pending: 'In Prüfung', approved: 'Angenommen', rejected: 'Abgelehnt', withdrawn: 'Zurückgezogen' };
const CLINK_LABEL = { requested: 'Angefragt', accepted: 'Verknüpft', declined: 'Abgelehnt', ended: 'Beendet' };
const COVERS = new Set(Object.keys(PHOTOS));
const INVITE_DAYS = 7;
const sha256 = (t) => createHash('sha256').update(t).digest('hex');
export const slugify = (name) => name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
const parseJson = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const perms = (list) => (Array.isArray(list) ? [...new Set(list.filter((p) => ORG_PERMISSIONS[p]))] : []);
const flagsMsg = (f) => `Bitte entfernen Sie ${f.join(' und ')}. Für die Website gibt es ein eigenes Feld.`;

/** Offizielle Gemeindekonten (tenants.provider_id) */
const officialIds = async (db) => new Set((await db.prepare('SELECT provider_id FROM tenants WHERE provider_id IS NOT NULL').all()).map((r) => r.provider_id));

/** Rollen je Organisation; wird vor dem Veranstaltungsmodul erzeugt und dort für die Rechteprüfung genutzt. */
export function createOrgAccess(db) {
  const member = async (pid, uid) => (uid && pid ? await db.prepare('SELECT role, permissions FROM org_members WHERE provider_id = ? AND user_id = ?').get(pid, uid) : null);
  return {
    RANK: ORG_RANK,
    member,
    roleIn: async (pid, uid) => (await member(pid, uid))?.role || null,
    /** 'full' (Verwaltung), 'prepare' (Entwürfe) oder null – nur für aktive Organisationen */
    async eventsLevel(pid, uid) {
      const m = await member(pid, uid);
      if (!m) return null;
      const p = await db.prepare('SELECT status FROM providers WHERE id = ?').get(pid);
      if (!p || p.status !== 'active') return null;
      if (ORG_RANK[m.role] >= ORG_RANK.admin) return 'full';
      if (m.role === 'editor' || parseJson(m.permissions, []).includes('events')) return 'prepare';
      return null;
    },
    orgsForUser: async (uid) => await db.prepare(`SELECT p.id, p.slug, p.name, p.kind, p.verified, p.status, p.publication, p.communities_allowed, m.role, m.permissions FROM org_members m JOIN providers p ON p.id = m.provider_id
      WHERE m.user_id = ? ORDER BY p.name`).all(uid),
    // Empfänger von Benachrichtigungen (auch für Anfragen von außen): Systemlesezugriff, die Liste verlässt den Server nicht
    managers: async (pid) => (await db.asSystem(() => db.prepare("SELECT user_id FROM org_members WHERE provider_id = ? AND role IN ('owner', 'admin')").all(pid))).map((r) => r.user_id),
  };
}

/** Fehlende Kennungen (slug) für Organisationen ergänzen – nach Migration und Beispieldaten */
export async function ensureOrgSlugs(db) {
  const official = await officialIds(db);
  const rows = (await db.prepare("SELECT id, name FROM providers WHERE slug IS NULL AND kind <> 'Kommune'").all()).filter((p) => !official.has(p.id));
  for (const p of rows) await db.prepare('UPDATE providers SET slug = ? WHERE id = ?').run(await uniqueSlug(db, p.name, p.id), p.id);
}
async function uniqueSlug(db, name, fallback) {
  const base = slugify(name) || slugify(fallback) || 'organisation';
  let s = base.length >= 3 ? base : `${base}-org`; let i = 2;
  while (await db.prepare('SELECT 1 FROM providers WHERE slug = ?').get(s)) s = `${base}-${i++}`;
  return s;
}

// ---------- Eingaben ----------
function validUrl(v) {
  try { const u = new URL(v); return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password; } catch { return false; }
}
/** Profilangaben prüfen. Gibt nur die übergebenen Felder zurück. */
export function validateOrgProfile(b, kind) {
  const out = {}; const fields = {};
  const set = (k, v) => { if (b[k] !== undefined) out[k] = v; };
  set('name', str(b.name, 80)); set('description', str(b.description, 3000)); set('website', str(b.website, 200)); set('district', str(b.district, 80));
  set('contactEmail', str(b.contactEmail, 120).toLowerCase()); set('contactPhone', str(b.contactPhone, 40)); set('address', str(b.address, 200));
  if (b.cover !== undefined) out.cover = COVERS.has(b.cover) ? b.cover : null;
  if (b.extra !== undefined) {
    const src = b.extra && typeof b.extra === 'object' ? b.extra : {};
    out.extra = {};
    for (const [k, , max] of ORG_EXTRA_FIELDS[kind] || []) { const v = str(src[k], max); if (v) out.extra[k] = v; }
    if (out.extra.founded && !/^(1[6-9]|20)\d\d$/.test(out.extra.founded)) fields['extra.founded'] = 'Bitte ein Jahr mit vier Ziffern, z. B. 1985.';
    for (const [k, v] of Object.entries(out.extra)) { const f = contentFlags(v); if (f.length && !fields[`extra.${k}`]) fields[`extra.${k}`] = flagsMsg(f); }
  }
  if (out.name !== undefined && out.name.length < 3) fields.name = 'Bitte geben Sie den Namen der Organisation an (mindestens 3 Zeichen).';
  if (out.website && !validUrl(out.website)) fields.website = 'Bitte geben Sie die vollständige Adresse mit https:// an, z. B. https://www.beispiel.de';
  if (out.contactEmail && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(out.contactEmail)) fields.contactEmail = 'Bitte prüfen Sie die E-Mail-Adresse.';
  if (out.contactPhone && !/^\+?[\d\s/()-]{6,30}$/.test(out.contactPhone)) fields.contactPhone = 'Bitte nur Ziffern, Leerzeichen und + / - ( ).';
  for (const k of ['name', 'description', 'address', 'district']) {
    const f = out[k] ? contentFlags(out[k]) : [];
    if (f.length && !fields[k]) fields[k] = flagsMsg(f);
  }
  return { values: out, fields };
}
/** Vor der Veröffentlichung muss das Profil vollständig sein */
export function orgPublishChecks(p) {
  const e = {};
  if (!p.verified) e.verified = 'Die Organisation ist noch nicht vom CIRUNO-Team geprüft.';
  if ((p.description || '').length < 40) e.description = 'Bitte beschreiben Sie die Organisation in mindestens zwei Sätzen (40 Zeichen).';
  if (!p.district && !p.address) e.district = 'Bitte geben Sie an, wo die Organisation tätig ist (Ort oder Stadtteil).';
  return e;
}

export function registerOrganizations({ on, db, clock, requireUser, currentUser, requireTeam, orgAccess, events, notify, media, municipalityLinks, communities, deletions = null, ipOf = (req) => req.socket.remoteAddress || '?' }) {
  // Phase 22: Prüfung bzw. deren Rücknahme durch das Team wiederherstellungsfest (eine alte Sicherung darf eine
  // zurückgenommene Organisation nicht wieder veröffentlichen). Begründung und Prüfnotiz stehen nicht im Protokoll.
  if (deletions) {
    const RESTORED = 'Nach einer Wiederherstellung aus dem Protokoll übernommen.';
    deletions.onContent('orgunverify', async (pid, e) => {
      const r = await db.prepare("UPDATE providers SET verified = 0, verified_at = NULL, publication = 'draft', updated_at = ? WHERE id = ? AND (verified = 1 OR publication <> 'draft') RETURNING id").get(e.at, pid);
      if (r) await log(pid, 'team_unverified', null, 'system', { detail: RESTORED });
      return !!r;
    });
    // Phase 23: Rechteentzug (entfernt oder herabgestuft) und Gründungsfreigabe wiederherstellungsfest. Nur abwärts;
    // die letzte Inhaberin / der letzte Inhaber bleibt (Geschäftsregel „immer mindestens eine Person mit Inhaberrolle“).
    deletions.onContent('orgrole', async (id, e) => {
      const { obj: pid, role } = splitRight(id);
      const m = await db.prepare('SELECT role FROM org_members WHERE provider_id = ? AND user_id = ?').get(pid, e.account);
      if (!m || (role && ORG_RANK[m.role] <= ORG_RANK[role])) return false;
      if (m.role === 'owner' && await owners(pid) <= 1) { console.error(JSON.stringify({ event: 'restore_right_kept', type: 'orgrole', seq: e.seq, note: 'letzte Inhaberrolle bleibt' })); return false; }
      if (role) await db.prepare("UPDATE org_members SET role = ?, permissions = '[]' WHERE provider_id = ? AND user_id = ?").run(role, pid, e.account);
      else await endMembership({ id: pid }, e.account);
      await log(pid, role ? 'staff_role_changed' : 'staff_removed', null, 'system', { target: e.account, detail: RESTORED });
      return true;
    });
    const allowState = (v) => async (pid) => {
      const r = await db.prepare('UPDATE providers SET communities_allowed = ?, updated_at = ? WHERE id = ? AND communities_allowed <> ? RETURNING id').get(v, now(), pid, v);
      if (r) await log(pid, v ? 'team_allowed_communities' : 'team_disallowed_communities', null, 'system', { detail: RESTORED });
      return !!r;
    };
    deletions.onContent('commdisallow', allowState(0));
    deletions.onContent('commallow', allowState(1));
    deletions.onContent('orgverify', async (pid, e) => {
      const r = await db.prepare('UPDATE providers SET verified = 1, verified_at = ?, reference = COALESCE(reference, ?), updated_at = ? WHERE id = ? AND verified = 0 RETURNING id').get(e.at, RESTORED, e.at, pid);
      if (r) await log(pid, 'team_verified', null, 'system', { detail: RESTORED });
      return !!r;
    });
  }
  const now = () => clock().toISOString();
  const applyLimit = limiter(db, 'organizations.applyLimit', 5, 24 * 3600 * 1000, 'Sie haben heute schon mehrere Anträge gestellt. Bitte versuchen Sie es morgen wieder.');
  const claimLimit = limiter(db, 'organizations.claimLimit', 5, 24 * 3600 * 1000, 'Sie haben heute schon mehrere Anfragen gestellt. Bitte versuchen Sie es morgen wieder.');
  const tokenLimit = limiter(db, 'organizations.tokenLimit', 30, 3600 * 1000);
  const linkLimit = limiter(db, 'organizations.linkLimit', 30, 24 * 3600 * 1000, 'Sie haben heute schon viele Anfragen gestellt. Bitte versuchen Sie es morgen wieder.');
  const name = async (uid) => (uid ? (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || 'gelöschtes Konto' : null);
  const isOfficial = async (pid) => !!await db.prepare('SELECT 1 FROM tenants WHERE provider_id = ?').get(pid);
  const isPublic = (p) => p.publication === 'published' && p.status === 'active' && !!p.verified;

  async function bySlug(slug) {
    const p = await db.prepare("SELECT * FROM providers WHERE (slug = ? OR id = ?) AND kind <> 'Kommune'").get(slug, slug);
    return p && !await isOfficial(p.id) ? p : null;
  }
  async function log(pid, action, user, role, { target = null, detail = null } = {}) {
    await db.prepare('INSERT INTO org_log (provider_id, action, actor_user_id, actor_role, target, detail, created_at) VALUES (?,?,?,?,?,?,?)').run(pid, action, user?.id || null, role, target, detail, now());
  }
  // Empfänger von Benachrichtigungen und Zahl der Inhaber/innen (entscheidet z. B., wer über eine Übernahme-Anfrage von außen
  // entscheidet): Systemlesezugriff, nach außen gehen weder Namen noch IDs (Row-Level Security, Migration 012)
  const staffIds = async (pid, min = 'admin') => (await db.asSystem(() => db.prepare('SELECT user_id, role FROM org_members WHERE provider_id = ?').all(pid))).filter((m) => ORG_RANK[m.role] >= ORG_RANK[min]).map((m) => m.user_id);
  const owners = async (pid) => Number((await db.asSystem(() => db.prepare("SELECT COUNT(*) AS n FROM org_members WHERE provider_id = ? AND role = 'owner'").get(pid))).n);
  const teamIds = async () => (await db.prepare("SELECT id FROM users WHERE role = 'team'").all()).map((r) => r.id);
  const adminLink = (p, tab = '') => `#/organisation/${p.slug}/verwaltung${tab ? `?tab=${tab}` : ''}`;

  /**
   * Zugriff auf die Verwaltung. min: member | editor | admin | owner; perm: zusätzlich erlaubte Aufgabe für „Mitarbeit“.
   * Ohne Rolle: 404. Deaktivierte Organisationen: nur lesen und reaktivieren (allowInactive).
   */
  async function access(req, slug, min = 'member', { perm = null, allowInactive = false } = {}) {
    const u = await requireUser(req);
    const p = await bySlug(slug);
    const m = p && await orgAccess.member(p.id, u.id);
    if (!p || !m) throw new HttpError(404, 'not_found', 'Diese Organisation gibt es nicht oder Sie arbeiten dort nicht mit.');
    const granted = parseJson(m.permissions, []);
    const ok = ORG_RANK[m.role] >= ORG_RANK[min] || (perm && m.role === 'member' && granted.includes(perm));
    if (!ok) throw forbidden(min === 'owner' ? 'Das darf nur die Inhaberin oder der Inhaber der Organisation.' : min === 'admin' ? 'Das darf nur die Verwaltung der Organisation.' : 'Diese Aufgabe ist für Ihre Rolle nicht freigegeben.');
    if (p.status !== 'active' && !allowInactive) throw conflict('deactivated', 'Die Organisation ist deaktiviert. Die Inhaberin oder der Inhaber kann sie wieder aktivieren.');
    return { u, p, role: m.role, permissions: granted };
  }

  // ---------- Antworten mit ausdrücklichen Feldern ----------
  const extraDto = (p) => {
    const x = parseJson(p.extra, {});
    return (ORG_EXTRA_FIELDS[p.kind] || []).filter(([k]) => x[k]).map(([k, label]) => ({ key: k, label, value: x[k] }));
  };
  const verification = (p) => ({ verified: !!p.verified, verifiedAt: p.verified ? p.verified_at : null,
    text: p.verified ? 'Vom CIRUNO-Team von Hand geprüft. Es gibt keine automatische Prüfung von Register- oder Unternehmensdaten.' : 'Noch nicht vom CIRUNO-Team geprüft.' });
  const linkedMunicipalities = async (pid) => await db.prepare(`SELECT t.slug, t.name FROM tenant_org_links l JOIN tenants t ON t.id = l.tenant_id
    WHERE l.provider_id = ? AND l.status = 'accepted' AND t.publication = 'published' AND t.status = 'active' ORDER BY t.name`).all(pid);
  // Communities, die die Organisation selbst betreibt, und solche, mit denen sie verknüpft ist (nur öffentliche)
  const linkedCommunities = async (pid) => (await db.prepare(`SELECT c.slug, c.name, c.tagline, c.category, c.cover, c.place, (c.operator_provider_id = ?) AS operated,
      ciruno_community_member_count(c.id) AS members
    FROM communities c WHERE c.status = 'active' AND c.visibility = 'public'
      AND (c.operator_provider_id = ? OR c.id IN (SELECT community_id FROM org_community_links WHERE provider_id = ? AND status = 'accepted'))
    ORDER BY operated DESC, c.name`).all(pid, pid, pid))
    .map((c) => ({ slug: c.slug, name: c.name, tagline: c.tagline, category: c.category, cover: c.cover, place: c.place, memberCount: c.members, operated: !!c.operated }));
  /** Darf die Organisation eigene Communities betreiben? Gewerbliche Arten nur mit Freigabe des Teams. */
  const mayOperate = (p) => isPublic(p) && !!p.communities_allowed;
  /** Kurzform für Listen und Suche (nur öffentliche Angaben) */
  async function cardDto(p) {
    return { id: p.id, slug: p.slug, name: p.name, kind: p.kind, kindLabel: ORG_KIND_LABEL[p.kind] || p.kind, district: p.district, description: (p.description || '').slice(0, 220),
      logo: media.url(p.logo_media_id), coverUrl: media.url(p.cover_media_id), cover: p.cover, verified: !!p.verified,
      municipalities: await linkedMunicipalities(p.id), upcoming: (await events.publicCards({ providerIds: [p.id], limit: 1 }))[0] || null };
  }
  /** Öffentliches Profil – nie Verantwortliche, interne Notizen, Rollen oder private Kontakte */
  function publicDto(p) {
    return { id: p.id, slug: p.slug, name: p.name, kind: p.kind, kindLabel: ORG_KIND_LABEL[p.kind] || p.kind, description: p.description, district: p.district, address: p.address,
      website: p.website && validUrl(p.website) ? p.website : null, contactEmail: p.contact_email || null, contactPhone: p.contact_phone || null,
      logo: media.url(p.logo_media_id), coverUrl: media.url(p.cover_media_id), cover: p.cover, extra: extraDto(p), verification: verification(p),
      publication: p.publication, publishedAt: p.published_at };
  }
  const profileDto = async (p) => ({ ...publicDto(p), extraValues: parseJson(p.extra, {}), extraFields: (ORG_EXTRA_FIELDS[p.kind] || []).map(([key, label, max]) => ({ key, label, max })), status: p.status,
    draft: p.profile_draft ? { values: parseJson(p.profile_draft, {}), by: await name(p.draft_by) } : null });

  // ---------- Bilder: wer darf sie sehen? ----------
  media.registerOwner('provider', async (row, u) => {
    const p = await db.prepare('SELECT * FROM providers WHERE id = ?').get(row.owner_id);
    if (!p) return false;
    const current = row.id === p.logo_media_id || row.id === p.cover_media_id;
    if (current && isPublic(p)) return 'public';
    return u && await orgAccess.member(p.id, u.id) ? 'private' : false;
  });

  // ---------- Communities, die die Organisation betreibt (Gründung im Community-Modul) ----------
  communities.setOperator(async (u, slug) => {
    const p = await bySlug(slug);
    const m = p && await orgAccess.member(p.id, u.id);
    if (!p || !m) throw new HttpError(404, 'not_found', 'Diese Organisation gibt es nicht oder Sie arbeiten dort nicht mit.');
    if (ORG_RANK[m.role] < ORG_RANK.admin) throw forbidden('Communities für die Organisation gründet nur die Verwaltung.');
    if (p.status !== 'active' || !isPublic(p)) throw conflict('org_not_public', 'Ihre Organisation kann erst Communities gründen, wenn ihr Profil geprüft und veröffentlicht ist.');
    if (!p.communities_allowed) {
      throw forbidden(COMMERCIAL_KINDS.has(p.kind)
        ? 'Unternehmen und Geschäfte können eigene Communities erst nach Freigabe durch das CIRUNO-Team gründen.'
        : 'Für Ihre Organisation ist das Gründen von Communities derzeit nicht freigegeben.');
    }
    return p.id;
  }, async (pid, u, cname, cslug) => {
    const role = await orgAccess.roleIn(pid, u.id);
    await log(pid, 'community_founded', u, role, { target: cslug, detail: cname });
    const p = await db.prepare('SELECT name, slug FROM providers WHERE id = ?').get(pid);
    await notify((await staffIds(pid)).filter((x) => x !== u.id), 'organization', `${p.name}: neue Community`, `${await name(u.id)} hat für die Organisation die Community „${cname}“ gegründet.`, `#/community/${cslug}`);
  });

  // ================================================================ Öffentlich
  on('GET', '/api/organizations', async ({ query }) => {
    const q = (query.get('q') || '').trim().toLowerCase().slice(0, 60);
    const kind = ORG_KIND_LABEL[query.get('art')] ? query.get('art') : '';
    const place = query.get('ort') ? await db.prepare("SELECT id, slug FROM tenants WHERE slug = ? AND publication = 'published' AND status = 'active'").get(query.get('ort')) : null;
    const official = await officialIds(db);
    const rows = (await Promise.all((await db.prepare("SELECT * FROM providers WHERE publication = 'published' AND status = 'active' AND verified = 1 AND kind <> 'Kommune' ORDER BY name").all())
      .filter((p) => !official.has(p.id) && (!kind || p.kind === kind) && (!q || `${p.name} ${p.kind} ${ORG_KIND_LABEL[p.kind]} ${p.description} ${p.district}`.toLowerCase().includes(q)))
      .map(cardDto))).filter((o) => !place || o.municipalities.some((m) => m.slug === place.slug));
    return { organizations: rows.slice(0, 60), kinds: ORG_KIND_LABEL };
  });

  on('GET', '/api/organizations/:slug', async ({ req, params }) => {
    const u = await currentUser(req);
    const p = await bySlug(params.slug);
    const m = p && u ? await orgAccess.member(p.id, u.id) : null;
    if (!p || (!isPublic(p) && !m)) throw new HttpError(404, 'not_found', 'Diese Organisation gibt es nicht oder sie ist noch nicht veröffentlicht.');
    const claim = u && !m ? await db.prepare("SELECT id, status, created_at FROM org_applications WHERE type = 'claim' AND provider_id = ? AND user_id = ? ORDER BY created_at DESC, ins_seq DESC").get(p.id, u.id) : null;
    return {
      organization: publicDto(p),
      events: await events.publicCards({ providerIds: [p.id], limit: 30 }),
      municipalities: await linkedMunicipalities(p.id),
      communities: await linkedCommunities(p.id),
      offers: await listPublicOffers(db, clock().toISOString().slice(0, 10), { providerIds: [p.id], limit: 30 }),
      me: { role: m?.role || null, roleLabel: m ? ORG_ROLE_LABEL[m.role] : null, preview: !isPublic(p),
        canClaim: !!u && !m && u.role !== 'team' && p.status === 'active', claim: claim ? { status: claim.status, statusLabel: APP_LABEL[claim.status], at: claim.created_at } : null },
    };
  });

  // ---------- Übernahme eines bestehenden Profils ----------
  // Gibt es Inhaber/innen, entscheiden sie; sonst das CIRUNO-Team. Bis dahin ändert sich nichts an der Organisation.
  on('POST', '/api/organizations/:slug/claim', async ({ req, params, body }) => {
    const u = await requireUser(req);
    if (u.role === 'team') throw forbidden('Konten des CIRUNO-Teams übernehmen keine Organisationen.');
    await claimLimit(u.id);
    const p = await bySlug(params.slug);
    if (!p || (!isPublic(p) && !await orgAccess.member(p.id, u.id))) throw new HttpError(404, 'not_found', 'Diese Organisation gibt es nicht.');
    if (await orgAccess.member(p.id, u.id)) throw conflict('already_member', 'Sie arbeiten in dieser Organisation schon mit.');
    if (p.status !== 'active') throw conflict('deactivated', 'Diese Organisation ist deaktiviert.');
    const position = str(body.position, 80); const note = str(body.note, 800);
    const fields = {};
    if (position.length < 3) fields.position = 'Bitte geben Sie an, welche Aufgabe Sie in der Organisation haben (z. B. Vorstand, Inhaberin).';
    if (note.length < 20) fields.note = 'Bitte beschreiben Sie in einem Satz, woran man erkennen kann, dass Sie für die Organisation sprechen dürfen.';
    for (const [k, v] of [['position', position], ['note', note]]) { const f = contentFlags(v); if (f.length && !fields[k]) fields[k] = flagsMsg(f); }
    if (Object.keys(fields).length) throw bad('invalid_claim', 'Bitte prüfen Sie Ihre Angaben.', fields);
    const id = `ap-${randomUUID().slice(0, 10)}`;
    const hasOwners = await owners(p.id) > 0;
    try {
      await transaction(db, async () => {
        await db.prepare("INSERT INTO org_applications (id, type, user_id, provider_id, data, created_at) VALUES (?, 'claim', ?, ?, ?, ?)").run(id, u.id, p.id, JSON.stringify({ position, note }), now());
        await log(p.id, 'claim_requested', u, 'applicant', { target: u.id, detail: `${await name(u.id)} – ${position}` });
        if (hasOwners) await notify(await staffIds(p.id, 'owner'), 'organization', `${p.name}: Anfrage zur Mitarbeit`, `${await name(u.id)} möchte die Organisation mitverwalten (${position}).\nBegründung: ${note}\nSie entscheiden, ob und mit welcher Rolle.`, adminLink(p, 'mitarbeitende'));
        else await notify(await teamIds(), 'organization', `Übernahme angefragt: ${p.name}`, `${await name(u.id)} möchte das Profil übernehmen (${position}). Die Organisation hat noch keine Verantwortlichen.`, '#/team/organisationen');
      });
    } catch (e) {
      if (isUniqueViolation(e, 'org_applications')) throw conflict('already_requested', 'Sie haben diese Organisation schon angefragt. Die Entscheidung steht noch aus.');
      throw e;
    }
    return { application: { id, status: 'pending', decidedBy: hasOwners ? 'owner' : 'team' } };
  });

  // ---------- Antrag auf eine neue Organisation ----------
  on('POST', '/api/organizations/apply', async ({ req, body }) => {
    const u = await requireUser(req);
    if (u.role === 'team') throw forbidden('Konten des CIRUNO-Teams stellen keine Anträge.');
    const kind = ORG_KIND_LABEL[body.kind] ? body.kind : '';
    const { values: v, fields } = validateOrgProfile({ name: body.name ?? '', description: body.description ?? '', website: body.website ?? '', district: body.district ?? '', contactEmail: body.contactEmail ?? '', address: body.address ?? '' }, kind);
    const position = str(body.position, 80); const note = str(body.note, 800);
    if (!kind) fields.kind = 'Bitte wählen Sie die Art der Organisation.';
    if ((v.description || '').length < 40) fields.description ||= 'Bitte beschreiben Sie die Organisation in mindestens zwei Sätzen (40 Zeichen).';
    if (!v.district) fields.district ||= 'Bitte geben Sie den Ort oder Stadtteil an.';
    if (position.length < 3) fields.position = 'Bitte geben Sie Ihre Aufgabe in der Organisation an (z. B. Vorstand, Inhaber, Schulleitung).';
    if (note.length < 20) fields.note = 'Bitte beschreiben Sie, wie das CIRUNO-Team Ihre Angaben prüfen kann (z. B. Vereinsregister, Impressum, Rückruf über die offizielle Nummer).';
    { const f = contentFlags(note); if (f.length && !fields.note) fields.note = flagsMsg(f); }
    if (Object.keys(fields).length) throw bad('invalid_application', 'Bitte prüfen Sie Ihre Angaben.', fields);
    const twin = await db.prepare("SELECT slug, publication, status, verified FROM providers WHERE lower(name) = lower(?) AND kind <> 'Kommune'").get(v.name);
    if (twin && twin.slug && isPublic({ ...twin })) throw conflict('exists', 'Diese Organisation gibt es auf CIRUNO schon. Bitte fragen Sie dort die Mitarbeit an.', { slug: twin.slug });
    const pending = (await db.prepare("SELECT COUNT(*) AS n FROM org_applications WHERE user_id = ? AND type = 'create' AND status = 'pending'").get(u.id)).n;
    if (pending >= 3) throw conflict('too_many_pending', 'Sie haben schon drei offene Anträge. Bitte warten Sie die Entscheidung ab.');
    await applyLimit(u.id);
    const id = `ap-${randomUUID().slice(0, 10)}`;
    await transaction(db, async () => {
      await db.prepare("INSERT INTO org_applications (id, type, user_id, data, created_at) VALUES (?, 'create', ?, ?, ?)").run(id, u.id, JSON.stringify({ ...v, kind, position, note }), now());
      await notify(await teamIds(), 'organization', `Neuer Antrag: ${v.name}`, `${await name(u.id)} beantragt ein Profil für ${v.name} (${ORG_KIND_LABEL[kind]}).`, '#/team/organisationen');
    });
    return { application: { id, status: 'pending', statusLabel: APP_LABEL.pending } };
  });

  on('GET', '/api/me/organizations', async ({ req }) => {
    const u = await requireUser(req);
    const apps = await db.prepare('SELECT * FROM org_applications WHERE user_id = ? ORDER BY created_at DESC, ins_seq DESC LIMIT 30').all(u.id);
    const official = await officialIds(db);
    return {
      organizations: (await orgAccess.orgsForUser(u.id)).filter((o) => !official.has(o.id)).map((o) => ({ slug: o.slug, name: o.name, kind: o.kind, kindLabel: ORG_KIND_LABEL[o.kind], role: o.role, roleLabel: ORG_ROLE_LABEL[o.role],
        verified: !!o.verified, publication: o.publication, status: o.status, statusLabel: STATUS_LABEL[o.status],
        mayFoundCommunities: ORG_RANK[o.role] >= ORG_RANK.admin && mayOperate(o) })),
      applications: await Promise.all(apps.map(async (a) => {
        const d = parseJson(a.data, {}); const p = a.provider_id ? await db.prepare('SELECT slug, name FROM providers WHERE id = ?').get(a.provider_id) : null;
        return { id: a.id, type: a.type, status: a.status, statusLabel: APP_LABEL[a.status], name: p?.name || d.name, slug: a.status === 'approved' ? p?.slug : null, reason: a.reason, createdAt: a.created_at, decidedAt: a.decided_at };
      })),
    };
  });
  on('POST', '/api/me/org-applications/:id/withdraw', async ({ req, params }) => {
    const u = await requireUser(req);
    const r = await db.prepare("UPDATE org_applications SET status = 'withdrawn', decided_at = ? WHERE id = ? AND user_id = ? AND status = 'pending'").run(now(), params.id, u.id);
    if (!r.changes) throw new HttpError(404, 'not_found', 'Diesen offenen Antrag gibt es nicht.');
    return { ok: true };
  });

  // ================================================================ Verwaltung
  on('GET', '/api/organizations/:slug/dashboard', async ({ req, params }) => {
    const { u, p, role, permissions } = await access(req, params.slug, 'member', { allowInactive: true });
    const evs = await events.forProvider(p.id);
    const today = clock().toISOString().slice(0, 10);
    const links = await db.prepare('SELECT status, COUNT(*) AS n FROM tenant_org_links WHERE provider_id = ? GROUP BY status').all(p.id);
    const n = (s) => links.find((l) => l.status === s)?.n || 0;
    const claims = ORG_RANK[role] >= ORG_RANK.owner ? (await db.prepare("SELECT COUNT(*) AS n FROM org_applications WHERE type = 'claim' AND provider_id = ? AND status = 'pending'").get(p.id)).n : 0;
    const notes = await db.prepare("SELECT title, body, link, created_at, read_at FROM notifications WHERE user_id = ? AND kind IN ('org_link', 'staff', 'organization', 'moderation') ORDER BY created_at DESC, ins_seq DESC LIMIT 5").all(u.id);
    const isAdmin = ORG_RANK[role] >= ORG_RANK.admin;
    return {
      organization: { id: p.id, slug: p.slug, name: p.name, kind: p.kind, kindLabel: ORG_KIND_LABEL[p.kind], publication: p.publication, status: p.status, statusLabel: STATUS_LABEL[p.status], logo: media.url(p.logo_media_id), verification: verification(p) },
      role, roleLabel: ORG_ROLE_LABEL[role], permissions,
      can: {
        profile: isAdmin, prepareProfile: role === 'editor' || permissions.includes('profile') || isAdmin, publish: isAdmin, events: isAdmin, prepareEvents: !!await orgAccess.eventsLevel(p.id, u.id),
        municipalities: isAdmin, staff: isAdmin, invite: role === 'owner' || (role === 'admin' && !!p.admins_can_invite), owner: role === 'owner', log: isAdmin,
        offers: isAdmin, prepareOffers: isAdmin || role === 'editor' || permissions.includes('offers'), finance: isAdmin,
        operateCommunities: isAdmin && mayOperate(p),
      },
      communityOperation: { allowed: !!p.communities_allowed, commercial: COMMERCIAL_KINDS.has(p.kind), public: isPublic(p) },
      stats: {
        eventsPublished: evs.filter((e) => e.status === 'published').length, eventsUpcoming: evs.filter((e) => e.status === 'published' && e.date >= today).length,
        eventsDraft: evs.filter((e) => ['draft', 'changes_requested'].includes(e.status)).length, eventsInReview: evs.filter((e) => ['submitted', 'in_review', 'approved'].includes(e.status)).length,
        municipalities: n('accepted'), requests: n('requested') + n('invited'), invited: n('invited'), claims,
        communities: (await db.prepare("SELECT COUNT(*) AS n FROM org_community_links WHERE provider_id = ? AND status = 'accepted'").get(p.id)).n,
        staff: (await db.prepare('SELECT COUNT(*) AS n FROM org_members WHERE provider_id = ?').get(p.id)).n,
        profileViews: null, // wird nicht gemessen – keine Zählung von Aufrufen ohne zuverlässige, datensparsame Messung
        draftPending: !!p.profile_draft,
        offersPublished: (await db.prepare("SELECT COUNT(*) AS n FROM org_offers WHERE provider_id = ? AND status = 'published' AND (valid_until IS NULL OR valid_until >= ?)").get(p.id, today)).n,
        offersDraft: (await db.prepare("SELECT COUNT(*) AS n FROM org_offers WHERE provider_id = ? AND status = 'draft'").get(p.id)).n,
        operatedCommunities: (await db.prepare("SELECT COUNT(*) AS n FROM communities WHERE operator_provider_id = ? AND status = 'active'").get(p.id)).n,
      },
      checks: orgPublishChecks(p),
      activity: isAdmin ? await Promise.all((await db.prepare('SELECT * FROM org_log WHERE provider_id = ? ORDER BY id DESC LIMIT 6').all(p.id)).map(logDto)) : [],
      notifications: notes.map((x) => ({ title: x.title, body: x.body, link: x.link, at: x.created_at, read: !!x.read_at })),
    };
  });

  // ---------- Profil ----------
  const COLS = { name: 'name', description: 'description', website: 'website', contactEmail: 'contact_email', contactPhone: 'contact_phone', address: 'address', district: 'district', cover: 'cover', extra: 'extra' };
  on('GET', '/api/organizations/:slug/profile', async ({ req, params }) => {
    const { p } = await access(req, params.slug, 'editor', { perm: 'profile', allowInactive: true });
    return { profile: await profileDto(p), checks: orgPublishChecks(p) };
  });
  /** Speichert Profiländerungen. Verwaltung: sofort; Redaktion / Mitarbeit mit Freigabe: als Vorschlag. */
  on('PATCH', '/api/organizations/:slug', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'editor', { perm: 'profile' });
    const { values: v, fields } = validateOrgProfile(body, p.kind);
    if (Object.keys(fields).length) throw bad('invalid_profile', 'Bitte prüfen Sie Ihre Angaben.', fields);
    const keys = Object.keys(v).filter((k) => COLS[k]);
    if (!keys.length) return { profile: await profileDto(p), applied: false };
    return await transaction(db, async () => {
      if (ORG_RANK[role] < ORG_RANK.admin) {
        const draft = { ...parseJson(p.profile_draft, {}), ...Object.fromEntries(keys.map((k) => [k, v[k]])) };
        await db.prepare('UPDATE providers SET profile_draft = ?, draft_by = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(draft), u.id, now(), p.id);
        await log(p.id, 'profile_draft_saved', u, role, { detail: keys.join(', ') });
        await notify((await staffIds(p.id)).filter((x) => x !== u.id), 'organization', `${p.name}: Vorschlag für das Profil`, `${await name(u.id)} hat Änderungen am Profil vorbereitet. Die Verwaltung entscheidet, ob sie übernommen werden.`, adminLink(p, 'profil'));
        const fresh = await bySlug(p.id);
        return { profile: await profileDto(fresh), applied: false };
      }
      await applyProfile(p, v, keys);
      await log(p.id, 'profile_changed', u, role, { detail: keys.join(', ') });
      const fresh = await bySlug(p.id);
      return { profile: await profileDto(fresh), checks: orgPublishChecks(fresh), applied: true };
    });
  });
  async function applyProfile(p, v, keys) {
    await db.prepare(`UPDATE providers SET ${keys.map((k) => `${COLS[k]} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => (k === 'extra' ? JSON.stringify(v[k]) : v[k])), now(), p.id);
    if (v.name) await db.prepare('UPDATE providers SET short_name = ? WHERE id = ?').run(v.name.slice(0, 30), p.id);
    const fresh = await bySlug(p.id);
    // Eine veröffentlichte Organisation darf nicht durch Bearbeiten unvollständig werden
    if (fresh.publication === 'published' && Object.keys(orgPublishChecks(fresh)).length) throw bad('incomplete', 'Eine veröffentlichte Organisation braucht ein vollständiges Profil.', orgPublishChecks(fresh));
  }
  on('POST', '/api/organizations/:slug/draft/:action', async ({ req, params }) => {
    const { u, p, role } = await access(req, params.slug, 'admin');
    if (!['apply', 'discard'].includes(params.action)) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    if (!p.profile_draft) throw conflict('no_draft', 'Es gibt keinen offenen Vorschlag.');
    return await transaction(db, async () => {
      const author = p.draft_by;
      if (params.action === 'apply') {
        const { values: v, fields } = validateOrgProfile(parseJson(p.profile_draft, {}), p.kind);
        if (Object.keys(fields).length) throw bad('invalid_profile', 'Der Vorschlag enthält ungültige Angaben.', fields);
        await applyProfile(p, v, Object.keys(v).filter((k) => COLS[k]));
      }
      await db.prepare('UPDATE providers SET profile_draft = NULL, draft_by = NULL WHERE id = ?').run(p.id);
      await log(p.id, params.action === 'apply' ? 'profile_draft_applied' : 'profile_draft_discarded', u, role, { target: author, detail: await name(author) });
      if (author && author !== u.id) await notify([author], 'organization', `${p.name}: Ihr Vorschlag wurde ${params.action === 'apply' ? 'übernommen' : 'verworfen'}`, `Die Verwaltung hat Ihren Vorschlag für das Profil ${params.action === 'apply' ? 'übernommen' : 'nicht übernommen'}.`, adminLink(p, 'profil'));
      return { profile: await profileDto(await bySlug(p.id)) };
    });
  });
  on('POST', '/api/organizations/:slug/publish', async ({ req, params }) => {
    const { u, p, role } = await access(req, params.slug, 'admin');
    const e = orgPublishChecks(p);
    if (Object.keys(e).length) throw bad('incomplete', e.verified ? 'Veröffentlichen ist erst nach der Prüfung durch das CIRUNO-Team möglich.' : 'Bevor die Organisation sichtbar wird, fehlen noch Angaben.', e);
    if (p.publication === 'published') return { publication: 'published' };
    await db.prepare("UPDATE providers SET publication = 'published', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?").run(now(), now(), p.id);
    await log(p.id, 'published', u, role);
    return { publication: 'published' };
  });
  on('POST', '/api/organizations/:slug/unpublish', async ({ req, params }) => {
    const { u, p, role } = await access(req, params.slug, 'admin');
    await db.prepare("UPDATE providers SET publication = 'draft', updated_at = ? WHERE id = ?").run(now(), p.id);
    await log(p.id, 'unpublished', u, role);
    return { publication: 'draft' };
  });

  // ---------- Logo und Titelbild (Verwaltung) ----------
  on('POST', '/api/organizations/:slug/media/:purpose', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'admin');
    if (!['logo', 'cover'].includes(params.purpose)) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
    return await transaction(db, async () => {
      const m = await media.store({ ownerType: 'provider', ownerId: p.id, purpose: params.purpose, upload: body, userId: u.id });
      const col = params.purpose === 'logo' ? 'logo_media_id' : 'cover_media_id';
      await media.remove(p[col]);
      await db.prepare(`UPDATE providers SET ${col} = ?, updated_at = ? WHERE id = ?`).run(m.id, now(), p.id);
      await log(p.id, params.purpose === 'logo' ? 'logo_changed' : 'cover_changed', u, role);
      return { url: media.url(m.id), width: m.width, height: m.height, size: m.size };
    });
  }, { raw: { types: MEDIA_TYPES, max: MEDIA_MAX_BYTES } });
  on('POST', '/api/organizations/:slug/media/:purpose/remove', async ({ req, params }) => {
    const { u, p, role } = await access(req, params.slug, 'admin');
    if (!['logo', 'cover'].includes(params.purpose)) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
    const col = params.purpose === 'logo' ? 'logo_media_id' : 'cover_media_id';
    await transaction(db, async () => { await media.remove(p[col]); await db.prepare(`UPDATE providers SET ${col} = NULL, updated_at = ? WHERE id = ?`).run(now(), p.id); await log(p.id, `${params.purpose}_removed`, u, role); });
    return { ok: true };
  });

  // ---------- Veranstaltungen (Liste; Anlegen und Bearbeiten über das Veranstaltungsmodul) ----------
  on('GET', '/api/organizations/:slug/events', async ({ req, params }) => {
    const { u, p } = await access(req, params.slug, 'editor', { perm: 'events', allowInactive: true });
    return { providerId: p.id, level: await orgAccess.eventsLevel(p.id, u.id), events: await events.forProvider(p.id) };
  });

  // ---------- Gemeinden (Logik im Gemeindemodul, hier nur mit Rechten der Organisation) ----------
  on('GET', '/api/organizations/:slug/municipalities', async ({ req, params }) => {
    const { p } = await access(req, params.slug, 'admin', { allowInactive: true });
    return await municipalityLinks.listForOrg(p);
  });
  on('POST', '/api/organizations/:slug/municipalities/:tid/request', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'admin');
    const r = await municipalityLinks.request(p, u, params.tid, body.message);
    await log(p.id, 'municipality_requested', u, role, { target: r.tenant.id, detail: r.tenant.name });
    return { ok: true, id: r.id };
  });
  on('POST', '/api/organizations/:slug/municipality-links/:lid/:action', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'admin');
    return await transaction(db, async () => {
      const link = await municipalityLinks.change(p, params.lid, params.action, u, body.reason);
      await log(p.id, `municipality_${params.action}`, u, role, { target: link.municipality.slug, detail: link.municipality.name });
      return { link };
    });
  });

  // ---------- Communities: Verknüpfung nur mit Zustimmung der Community ----------
  const clinkDto = async (l) => { const c = await db.prepare('SELECT slug, name, status, visibility FROM communities WHERE id = ?').get(l.community_id);
    return { id: l.id, status: l.status, statusLabel: CLINK_LABEL[l.status], message: l.message, reason: l.reason, endedBy: l.ended_by, updatedAt: l.updated_at, community: { slug: c.slug, name: c.name, visible: c.status === 'active' && c.visibility === 'public' } }; };
  const communityAdmins = async (cid) => await communities.staffOf(cid, 'admin'); // Empfänger (Systemlesezugriff in communities.js)
  on('GET', '/api/organizations/:slug/communities', async ({ req, params, query }) => {
    const { u, p } = await access(req, params.slug, 'admin', { allowInactive: true });
    const links = await db.prepare('SELECT * FROM org_community_links WHERE provider_id = ? ORDER BY updated_at DESC, ins_seq DESC').all(p.id);
    // Eigene Communities: Die Verwaltung der Organisation sieht Name, Status und Mitgliederzahl – Rechte in der
    // Community hat sie nur, wenn sie dort selbst Mitglied mit Rolle ist (myRole).
    const operated = (await db.prepare(`SELECT c.slug, c.name, c.visibility, c.status, ciruno_community_member_count(c.id) AS members,
        (SELECT role FROM community_members m WHERE m.community_id = c.id AND m.user_id = ?) AS my_role
      FROM communities c WHERE c.operator_provider_id = ? ORDER BY c.status, c.name`).all(u.id, p.id))
      .map((c) => ({ slug: c.slug, name: c.name, visibility: c.visibility, status: c.status, memberCount: c.members, myRole: c.my_role || null }));
    const operation = { allowed: mayOperate(p), commercial: COMMERCIAL_KINDS.has(p.kind), released: !!p.communities_allowed, public: isPublic(p) };
    const busy = new Set(links.filter((l) => ['requested', 'accepted'].includes(l.status)).map((l) => l.community_id));
    const q = (query.get('q') || '').trim().toLowerCase().slice(0, 60);
    const candidates = (await db.prepare("SELECT id, slug, name, place, category FROM communities WHERE status = 'active' AND visibility = 'public' ORDER BY name").all())
      .filter((c) => !q || `${c.name} ${c.place} ${c.category}`.toLowerCase().includes(q)).slice(0, 30).map((c) => ({ id: c.id, slug: c.slug, name: c.name, place: c.place, linked: busy.has(c.id) }));
    return { links: await Promise.all(links.map(clinkDto)), communities: candidates, operated, operation };
  });
  on('POST', '/api/organizations/:slug/communities/:cid/request', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'admin');
    if (!p.verified) throw conflict('unverified', 'Ihre Organisation ist noch nicht vom CIRUNO-Team geprüft. Danach können Sie Communities anfragen.');
    await linkLimit(`oc:${p.id}`);
    const c = await db.prepare("SELECT * FROM communities WHERE (id = ? OR slug = ?) AND status = 'active' AND visibility = 'public'").get(params.cid, params.cid);
    if (!c) throw new HttpError(404, 'not_found', 'Diese Community gibt es nicht.');
    const message = str(body.message, 500);
    if (contentFlags(message).length) throw bad('invalid_message', 'Bitte prüfen Sie die Nachricht.', { message: 'Bitte keine Links, Kontonummern oder Zahlungsaufforderungen.' });
    const id = `ol-${randomUUID().slice(0, 10)}`;
    try {
      await transaction(db, async () => {
        await db.prepare("INSERT INTO org_community_links (id, provider_id, community_id, status, message, created_by, created_at, updated_at) VALUES (?,?,?, 'requested', ?,?,?,?)").run(id, p.id, c.id, message, u.id, now(), now());
        await log(p.id, 'community_requested', u, role, { target: c.id, detail: c.name });
        await notify(await communityAdmins(c.id), 'org_link', `Anfrage von ${p.name}`, `${p.name} (${ORG_KIND_LABEL[p.kind]}) möchte Veranstaltungen in „${c.name}“ zeigen.${message ? `\nNachricht: ${message}` : ''}\nDie Organisation erhält dadurch keinen Zugriff auf Mitglieder oder Inhalte der Community.`, `#/community/${c.slug}?tab=verwaltung`);
      });
    } catch (e) {
      if (isUniqueViolation(e, 'org_community_links')) throw conflict('already_linked', 'Mit dieser Community gibt es schon eine Anfrage oder Verknüpfung.');
      throw e;
    }
    return { link: await clinkDto(await db.prepare('SELECT * FROM org_community_links WHERE id = ?').get(id)) };
  });
  /** Statuswechsel einer Community-Verknüpfung. side: organization | community */
  const CLINK_ACTIONS = { accept: { from: { community: 'requested' }, to: 'accepted' }, decline: { from: { community: 'requested' }, to: 'declined' },
    withdraw: { from: { organization: 'requested' }, to: 'ended' }, end: { from: { organization: 'accepted', community: 'accepted' }, to: 'ended' } };
  async function changeCommunityLink(link, action, side, u, reason) {
    const a = CLINK_ACTIONS[action];
    if (!a || !a.from[side]) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    if (link.status !== a.from[side]) throw conflict('invalid_transition', `Im Status „${CLINK_LABEL[link.status]}“ ist das nicht möglich.`);
    const why = str(reason, 500);
    if (contentFlags(why).length) throw bad('invalid_reason', 'Bitte prüfen Sie die Begründung.', { reason: 'Bitte keine Links, Kontonummern oder Zahlungsaufforderungen.' });
    const p = await db.prepare('SELECT * FROM providers WHERE id = ?').get(link.provider_id); const c = await db.prepare('SELECT * FROM communities WHERE id = ?').get(link.community_id);
    await db.prepare('UPDATE org_community_links SET status = ?, reason = ?, decided_by = ?, ended_by = ?, updated_at = ? WHERE id = ?').run(a.to, why || null, u.id, a.to === 'ended' ? side : null, now(), link.id);
    // Endet die Verknüpfung, werden künftige Zuordnungen von Veranstaltungen der Organisation zu dieser Community aufgehoben
    // Folge der Entscheidung, auch wenn die Community-Seite beendet (sie verwaltet die Veranstaltungen nicht): Systemarbeit
    if (a.to === 'ended') await db.asSystem(() => db.prepare("UPDATE activities SET community_id = NULL WHERE provider_id = ? AND community_id = ? AND organizer_type = 'provider' AND kind <> 'community'").run(p.id, c.id));
    const text = { accept: 'angenommen', decline: 'abgelehnt', withdraw: 'zurückgezogen', end: 'beendet' }[action];
    await log(p.id, `community_${action}`, u, side === 'community' ? 'community' : await orgAccess.roleIn(p.id, u.id), { target: c.id, detail: `${c.name}${why ? ` – ${why}` : ''}` });
    if (side === 'community') await notify(await staffIds(p.id), 'org_link', `${c.name}: Verknüpfung ${text}`, `Die Community „${c.name}“ hat die Verknüpfung mit ${p.name} ${text}.${why ? `\nBegründung: ${why}` : ''}`, adminLink(p, 'veranstaltungen'));
    else await notify(await communityAdmins(c.id), 'org_link', `${p.name}: Verknüpfung ${text}`, `${p.name} hat die Verknüpfung mit „${c.name}“ ${text}.`, `#/community/${c.slug}?tab=verwaltung`);
    return await clinkDto(await db.prepare('SELECT * FROM org_community_links WHERE id = ?').get(link.id));
  }
  on('POST', '/api/organizations/:slug/community-links/:lid/:action', async ({ req, params, body }) => {
    const { u, p } = await access(req, params.slug, 'admin');
    return await transaction(db, async () => {
      const link = await db.prepare('SELECT * FROM org_community_links WHERE id = ? AND provider_id = ?').get(params.lid, p.id);
      if (!link) throw new HttpError(404, 'not_found', 'Diese Verknüpfung gibt es nicht.');
      return { link: await changeCommunityLink(link, params.action, 'organization', u, body.reason) };
    });
  });
  // Seite der Community: nur Administration oder Eigentümer/in der Community
  async function communityAdmin(req, slug) {
    const u = await requireUser(req);
    const c = await db.prepare('SELECT * FROM communities WHERE slug = ? OR id = ?').get(slug, slug);
    const r = c && (await db.prepare('SELECT role FROM community_members WHERE community_id = ? AND user_id = ?').get(c.id, u.id))?.role;
    if (!c || !r) throw new HttpError(404, 'not_found', 'Diese Community gibt es nicht.');
    if (!['owner', 'admin'].includes(r)) throw forbidden('Verknüpfungen mit Organisationen verwaltet die Administration der Community.');
    return { u, c };
  }
  on('GET', '/api/communities/:slug/org-links', async ({ req, params }) => {
    const { c } = await communityAdmin(req, params.slug);
    return { links: await Promise.all((await db.prepare("SELECT * FROM org_community_links WHERE community_id = ? ORDER BY CASE status WHEN 'requested' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END, updated_at DESC").all(c.id)).map(async (l) => {
      const p = await db.prepare('SELECT * FROM providers WHERE id = ?').get(l.provider_id);
      return { id: l.id, status: l.status, statusLabel: CLINK_LABEL[l.status], message: l.message, updatedAt: l.updated_at,
        organization: { name: p.name, kindLabel: ORG_KIND_LABEL[p.kind] || p.kind, verified: !!p.verified, slug: isPublic(p) ? p.slug : null } };
    })) };
  });
  on('POST', '/api/communities/:slug/org-links/:lid/:action', async ({ req, params, body }) => {
    const { u, c } = await communityAdmin(req, params.slug);
    return await transaction(db, async () => {
      const link = await db.prepare('SELECT * FROM org_community_links WHERE id = ? AND community_id = ?').get(params.lid, c.id);
      if (!link) throw new HttpError(404, 'not_found', 'Diese Verknüpfung gibt es nicht.');
      return { link: await changeCommunityLink(link, params.action, 'community', u, body.reason) };
    });
  });

  // ---------- Mitarbeitende ----------
  const canInvite = (p, role) => role === 'owner' || (role === 'admin' && !!p.admins_can_invite);
  on('GET', '/api/organizations/:slug/staff', async ({ req, params }) => {
    const { u, p, role } = await access(req, params.slug, 'admin', { allowInactive: true });
    const rows = await db.prepare('SELECT m.user_id, m.role, m.permissions, m.created_at, pr.display_name FROM org_members m JOIN user_profiles pr ON pr.user_id = m.user_id WHERE m.provider_id = ? ORDER BY m.role, pr.display_name').all(p.id);
    const invites = canInvite(p, role) ? await db.prepare('SELECT * FROM org_staff_invites WHERE provider_id = ? ORDER BY created_at DESC, ins_seq DESC LIMIT 30').all(p.id) : [];
    const claims = role === 'owner' ? await db.prepare("SELECT * FROM org_applications WHERE type = 'claim' AND provider_id = ? AND status = 'pending' ORDER BY created_at, ins_seq").all(p.id) : [];
    return {
      // nur Anzeigenamen – keine Kontaktdaten der Mitarbeitenden
      staff: rows.map((r) => ({ id: r.user_id, name: r.display_name, role: r.role, roleLabel: ORG_ROLE_LABEL[r.role], permissions: parseJson(r.permissions, []), since: r.created_at, me: r.user_id === u.id })),
      invites: await Promise.all(invites.map(async (i) => ({ id: i.id, role: i.role, roleLabel: ORG_ROLE_LABEL[i.role], permissions: parseJson(i.permissions, []), label: i.label, expiresAt: i.expires_at, used: !!i.used_at, usedBy: await name(i.used_by), revoked: !!i.revoked_at, expired: !i.used_at && i.expires_at <= now() }))),
      claims: await Promise.all(claims.map(async (a) => { const d = parseJson(a.data, {}); return { id: a.id, name: await name(a.user_id), position: d.position, note: d.note, createdAt: a.created_at }; })),
      settings: { adminsCanInvite: !!p.admins_can_invite }, canInvite: canInvite(p, role), permissionLabels: ORG_PERMISSIONS,
    };
  });
  function checkInviteRole(p, myRole, role) {
    if (!ORG_RANK[role]) throw bad('invalid_role', 'Bitte wählen Sie eine Rolle.', { role: 'Bitte wählen Sie eine Rolle.' });
    if (!canInvite(p, myRole)) throw forbidden('Mitarbeitende lädt die Inhaberin oder der Inhaber ein. Die Verwaltung nur, wenn das freigegeben ist.');
    if (myRole !== 'owner' && ORG_RANK[role] >= ORG_RANK.admin) throw forbidden('Die Verwaltung kann nur Redaktion und Mitarbeit einladen.');
  }
  on('POST', '/api/organizations/:slug/staff/invites', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'admin');
    checkInviteRole(p, role, body.role);
    return await transaction(db, async () => {
      const token = randomBytes(32).toString('base64url');
      const id = `oi-${randomUUID().slice(0, 10)}`;
      const expires = new Date(clock().getTime() + INVITE_DAYS * 86400000).toISOString();
      const pm = body.role === 'member' ? perms(body.permissions) : [];
      await db.prepare('INSERT INTO org_staff_invites (id, provider_id, token_hash, role, permissions, label, expires_at, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)').run(id, p.id, sha256(token), body.role, JSON.stringify(pm), str(body.label, 60), expires, u.id, now());
      await log(p.id, 'staff_invite_created', u, role, { detail: `${ORG_ROLE_LABEL[body.role]}${body.label ? ` – ${str(body.label, 60)}` : ''}` });
      return { invite: { id, token, link: `#/organisation-einladung/${token}`, role: body.role, roleLabel: ORG_ROLE_LABEL[body.role], expiresAt: expires } };
    });
  });
  on('POST', '/api/organizations/:slug/staff/invites/:iid/revoke', async ({ req, params }) => {
    const { u, p, role } = await access(req, params.slug, 'admin', { allowInactive: true });
    if (!canInvite(p, role)) throw forbidden('Einladungen verwaltet die Inhaberin oder der Inhaber.');
    const r = await db.prepare('UPDATE org_staff_invites SET revoked_at = ? WHERE id = ? AND provider_id = ? AND revoked_at IS NULL AND used_at IS NULL').run(now(), params.iid, p.id);
    if (!r.changes) throw new HttpError(404, 'not_found', 'Diesen offenen Einladungslink gibt es nicht.');
    await log(p.id, 'staff_invite_revoked', u, role);
    return { ok: true };
  });
  on('POST', '/api/organizations/:slug/staff/:uid/role', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'owner');
    if (!ORG_RANK[body.role]) throw bad('invalid_role', 'Bitte wählen Sie eine Rolle.', { role: 'Bitte wählen Sie eine Rolle.' });
    return await transaction(db, async () => {
      const m = await db.prepare('SELECT * FROM org_members WHERE provider_id = ? AND user_id = ?').get(p.id, params.uid);
      if (!m) throw new HttpError(404, 'not_found', 'Diese Person arbeitet hier nicht mit.');
      if (m.role === 'owner' && body.role !== 'owner' && await owners(p.id) <= 1) throw conflict('last_owner', 'Es muss immer mindestens eine Inhaberin oder einen Inhaber geben.');
      const pm = body.role === 'member' ? perms(body.permissions) : [];
      // Phase 23: Herabstufung wiederherstellungsfest (Eintrag: Organisation, neue Rolle, pseudonyme Konto-ID)
      if (deletions && ORG_RANK[body.role] < ORG_RANK[m.role]) await deletions.moderated('orgrole', `${p.id}.${body.role}`, role, m.user_id);
      await db.prepare('UPDATE org_members SET role = ?, permissions = ? WHERE provider_id = ? AND user_id = ?').run(body.role, JSON.stringify(pm), p.id, m.user_id);
      const permText = pm.length ? ` (${pm.map((x) => ORG_PERMISSIONS[x]).join(', ')})` : '';
      await log(p.id, 'staff_role_changed', u, role, { target: m.user_id, detail: `${await name(m.user_id)}: ${ORG_ROLE_LABEL[m.role]} → ${ORG_ROLE_LABEL[body.role]}${permText}` });
      if (m.user_id !== u.id) await notify([m.user_id], 'staff', `${p.name}: neue Rolle`, `Ihre Rolle in der Organisation ist jetzt „${ORG_ROLE_LABEL[body.role]}“${permText}.`, adminLink(p));
      return { ok: true };
    });
  });
  /** Ende der Mitarbeit; ein altes Gruppenkonto verliert damit auch den Zugang zum bisherigen Anbieterbereich */
  async function endMembership(p, uid) {
    await db.prepare('DELETE FROM org_members WHERE provider_id = ? AND user_id = ?').run(p.id, uid);
    // Fremdes Konto zurückstufen (Rechte oben im Code geprüft): Rolle/Gruppe eines Kontos ändert sonst nur das Team (Migration 016)
    await db.asSystem(() => db.prepare("UPDATE users SET role = 'person', provider_id = NULL WHERE id = ? AND role = 'provider' AND provider_id = ?").run(uid, p.id));
  }
  on('POST', '/api/organizations/:slug/staff/:uid/remove', async ({ req, params }) => {
    const u = await requireUser(req);
    const p = await bySlug(params.slug);
    const myRole = p && await orgAccess.roleIn(p.id, u.id);
    if (!p || !myRole) throw new HttpError(404, 'not_found', 'Diese Organisation gibt es nicht oder Sie arbeiten dort nicht mit.');
    const self = params.uid === u.id;
    if (!self && myRole !== 'owner') throw forbidden('Mitarbeitende entfernt nur die Inhaberin oder der Inhaber.');
    return await transaction(db, async () => {
      const m = await db.prepare('SELECT * FROM org_members WHERE provider_id = ? AND user_id = ?').get(p.id, params.uid);
      if (!m) throw new HttpError(404, 'not_found', 'Diese Person arbeitet hier nicht mit.');
      if (m.role === 'owner' && await owners(p.id) <= 1) throw conflict('last_owner', 'Die letzte Inhaberin oder der letzte Inhaber kann nicht gehen. Übertragen Sie die Organisation vorher.');
      if (deletions) await deletions.moderated('orgrole', `${p.id}.none`, self ? 'self' : myRole, m.user_id);
      await endMembership(p, m.user_id);
      await log(p.id, self ? 'staff_left' : 'staff_removed', u, myRole, { target: m.user_id, detail: await name(m.user_id) });
      if (!self) await notify([m.user_id], 'staff', `${p.name}: Zugang beendet`, 'Sie arbeiten nicht mehr in der Organisation mit.', null);
      return { ok: true };
    });
  });
  // Übertragen: die gewählte Person wird Inhaber/in, die bisherige Inhaberin / der bisherige Inhaber wird Verwaltung
  on('POST', '/api/organizations/:slug/transfer', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'owner');
    const target = str(body.userId, 40);
    if (target === u.id) throw bad('invalid_target', 'Bitte wählen Sie eine andere Person.', { userId: 'Bitte wählen Sie eine andere Person.' });
    if (body.confirm !== p.name) throw bad('confirm_required', 'Bitte bestätigen Sie mit dem Namen der Organisation.', { confirm: `Bitte geben Sie „${p.name}“ ein.` });
    return await transaction(db, async () => {
      const m = await db.prepare('SELECT * FROM org_members WHERE provider_id = ? AND user_id = ?').get(p.id, target);
      if (!m) throw new HttpError(404, 'not_found', 'Diese Person arbeitet hier nicht mit. Laden Sie sie zuerst ein.');
      if (deletions) await deletions.moderated('orgrole', `${p.id}.admin`, 'owner', u.id);
      await db.prepare("UPDATE org_members SET role = 'owner', permissions = '[]' WHERE provider_id = ? AND user_id = ?").run(p.id, target);
      await db.prepare("UPDATE org_members SET role = 'admin' WHERE provider_id = ? AND user_id = ?").run(p.id, u.id);
      await log(p.id, 'ownership_transferred', u, role, { target, detail: `${await name(u.id)} → ${await name(target)}` });
      await notify([target], 'staff', `${p.name}: Sie sind jetzt Inhaber/in`, `${await name(u.id)} hat Ihnen die Organisation übertragen. ${await name(u.id)} arbeitet weiter in der Verwaltung mit.`, adminLink(p));
      return { ok: true };
    });
  });
  on('POST', '/api/organizations/:slug/settings', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'owner');
    const v = body.adminsCanInvite === true ? 1 : 0;
    if (v !== p.admins_can_invite) {
      await db.prepare('UPDATE providers SET admins_can_invite = ?, updated_at = ? WHERE id = ?').run(v, now(), p.id);
      await log(p.id, 'settings_changed', u, role, { detail: v ? 'Verwaltung darf Redaktion und Mitarbeit einladen' : 'Nur Inhaber/in lädt ein' });
    }
    return { settings: { adminsCanInvite: !!v } };
  });
  // Deaktivieren: nur ohne kommende veröffentlichte oder freigegebene Veranstaltungen (Teilnehmende nicht im Unklaren lassen)
  on('POST', '/api/organizations/:slug/deactivate', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'owner');
    if (body.confirm !== p.name) throw bad('confirm_required', 'Bitte bestätigen Sie mit dem Namen der Organisation.', { confirm: `Bitte geben Sie „${p.name}“ ein.` });
    const upcoming = (await db.prepare("SELECT COUNT(*) AS n FROM activities WHERE provider_id = ? AND kind <> 'group_offer' AND status IN ('published', 'approved', 'submitted', 'in_review') AND rule_first >= ?").get(p.id, clock().toISOString().slice(0, 10))).n;
    const offers = (await db.prepare("SELECT COUNT(*) AS n FROM activities WHERE provider_id = ? AND kind = 'group_offer' AND status = 'published'").get(p.id)).n;
    if (upcoming || offers) throw conflict('has_events', `Es gibt noch ${upcoming + offers} laufende oder kommende Veranstaltung${upcoming + offers === 1 ? '' : 'en'}. Bitte sagen Sie sie zuerst ab oder ziehen Sie sie zurück, damit niemand ohne Nachricht bleibt.`);
    await transaction(db, async () => {
      await db.prepare("UPDATE providers SET status = 'deactivated', updated_at = ? WHERE id = ?").run(now(), p.id);
      await log(p.id, 'deactivated', u, role, { detail: str(body.reason, 300) || null });
      await notify((await staffIds(p.id, 'member')).filter((x) => x !== u.id), 'staff', `${p.name}: deaktiviert`, 'Die Organisation ist deaktiviert und nicht mehr öffentlich sichtbar.', null);
    });
    return { status: 'deactivated' };
  });
  on('POST', '/api/organizations/:slug/reactivate', async ({ req, params }) => {
    const { u, p, role } = await access(req, params.slug, 'owner', { allowInactive: true });
    if (p.status === 'active') return { status: 'active' };
    await transaction(db, async () => {
      await db.prepare("UPDATE providers SET status = 'active', updated_at = ? WHERE id = ?").run(now(), p.id);
      await log(p.id, 'reactivated', u, role);
    });
    return { status: 'active' };
  });

  // ---------- Übernahme-Anfragen: Entscheidung durch Inhaber/in ----------
  async function grantMembership(p, uid, role, by, permissions = []) {
    const existing = await db.prepare('SELECT role FROM org_members WHERE provider_id = ? AND user_id = ?').get(p.id, uid);
    // Eine Einladung oder Zusage stuft nie herab
    if (!existing) await db.prepare('INSERT INTO org_members (provider_id, user_id, role, permissions, added_by, created_at) VALUES (?,?,?,?,?,?)').run(p.id, uid, role, JSON.stringify(role === 'member' ? perms(permissions) : []), by, now());
    else if (ORG_RANK[role] > ORG_RANK[existing.role]) await db.prepare("UPDATE org_members SET role = ?, permissions = '[]' WHERE provider_id = ? AND user_id = ?").run(role, p.id, uid);
  }
  on('POST', '/api/organizations/:slug/claims/:aid/:action', async ({ req, params, body }) => {
    const { u, p, role } = await access(req, params.slug, 'owner');
    if (!['approve', 'reject'].includes(params.action)) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    return await transaction(db, async () => {
      const a = await db.prepare("SELECT * FROM org_applications WHERE id = ? AND provider_id = ? AND type = 'claim' AND status = 'pending'").get(params.aid, p.id);
      if (!a) throw new HttpError(404, 'not_found', 'Diese offene Anfrage gibt es nicht.');
      const why = str(body.reason, 500);
      if (params.action === 'approve') {
        const r = ORG_RANK[body.role] ? body.role : '';
        if (!r) throw bad('invalid_role', 'Bitte wählen Sie eine Rolle.', { role: 'Bitte wählen Sie eine Rolle.' });
        await grantMembership(p, a.user_id, r, u.id, body.permissions);
        await db.prepare("UPDATE org_applications SET status = 'approved', decided_by = ?, decided_role = 'owner', decided_at = ? WHERE id = ?").run(u.id, now(), a.id);
        await log(p.id, 'claim_approved', u, role, { target: a.user_id, detail: `${await name(a.user_id)} als ${ORG_ROLE_LABEL[r]}` });
        await notify([a.user_id], 'organization', `${p.name}: Anfrage angenommen`, `Sie arbeiten jetzt als ${ORG_ROLE_LABEL[r]} in ${p.name} mit.`, adminLink(p));
      } else {
        await db.prepare("UPDATE org_applications SET status = 'rejected', decided_by = ?, decided_role = 'owner', reason = ?, decided_at = ? WHERE id = ?").run(u.id, why || null, now(), a.id);
        await log(p.id, 'claim_rejected', u, role, { target: a.user_id, detail: `${await name(a.user_id)}${why ? ` – ${why}` : ''}` });
        await notify([a.user_id], 'organization', `${p.name}: Anfrage abgelehnt`, `Die Verantwortlichen haben Ihre Anfrage abgelehnt.${why ? `\nBegründung: ${why}` : ''}`, null);
      }
      return { ok: true };
    });
  });

  // ---------- Einladung annehmen (Link wird nur einmal angezeigt; gespeichert ist nur der Hash) ----------
  // Suche über den Prüfwert (Besitz des Links ist die Berechtigung); nur ein gültiger Link gibt die Organisation für diese
  // Transaktion frei („org_invite“), damit sich die Person selbst eintragen darf (Row-Level Security, Migration 012)
  const inviteState = (i) => (!i ? 'invalid' : i.revoked_at ? 'revoked' : i.used_at ? 'used' : i.expires_at <= now() ? 'expired' : 'ok');
  const inviteByToken = async (token) => {
    const i = await db.asSystem(() => db.prepare('SELECT * FROM org_staff_invites WHERE token_hash = ?').get(sha256(String(token).slice(0, 100))));
    if (inviteState(i) === 'ok') await db.grant('org_invite', i.provider_id);
    return i;
  };
  const inviteErr = (st) => new HttpError(404, 'invalid_invite', st === 'expired' ? 'Dieser Einladungslink ist abgelaufen.' : 'Dieser Einladungslink ist nicht (mehr) gültig.');
  on('GET', '/api/org-invites/:token', async ({ req, params }) => {
    await tokenLimit(ipOf(req));
    const i = await inviteByToken(params.token); const st = inviteState(i);
    if (st !== 'ok') throw inviteErr(st);
    const p = await db.prepare('SELECT name, kind, status FROM providers WHERE id = ?').get(i.provider_id);
    if (p.status !== 'active') throw inviteErr('invalid');
    return { invite: { organization: p.name, kindLabel: ORG_KIND_LABEL[p.kind], role: i.role, roleLabel: ORG_ROLE_LABEL[i.role], permissions: parseJson(i.permissions, []).map((x) => ORG_PERMISSIONS[x]), expiresAt: i.expires_at } };
  });
  on('POST', '/api/org-invites/:token/accept', async ({ req, params }) => {
    const u = await requireUser(req);
    await tokenLimit(`u:${u.id}`);
    if (u.role === 'team') throw forbidden('Konten des CIRUNO-Teams arbeiten nicht in Organisationen mit.');
    return await transaction(db, async () => {
      const i = await inviteByToken(params.token); const st = inviteState(i);
      if (st !== 'ok') throw inviteErr(st);
      const p = await db.prepare('SELECT * FROM providers WHERE id = ?').get(i.provider_id);
      if (p.status !== 'active') throw inviteErr('invalid');
      // Einmalig – zusätzlich zur serialisierbaren Transaktion direkt in der Anweisung abgesichert (Phase 15)
      const used = await db.prepare('UPDATE org_staff_invites SET used_by = ?, used_at = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?').run(u.id, now(), i.id, now());
      if (used.changes !== 1) throw inviteErr('used');
      await grantMembership(p, u.id, i.role, i.created_by, parseJson(i.permissions, []));
      const role = await orgAccess.roleIn(p.id, u.id);
      await log(p.id, 'staff_joined', u, role, { target: u.id, detail: `${await name(u.id)} als ${ORG_ROLE_LABEL[role]}` });
      await notify((await staffIds(p.id, 'owner')).filter((x) => x !== u.id), 'staff', `${p.name}: neue Mitarbeit`, `${await name(u.id)} hat die Einladung als ${ORG_ROLE_LABEL[role]} angenommen.`, adminLink(p, 'mitarbeitende'));
      return { slug: p.slug, role };
    });
  });

  // ---------- Verlauf: Verwaltungsaktionen und Änderungen an Veranstaltungen ----------
  const LOG_LABEL = {
    created: 'Organisation angelegt', profile_changed: 'Profil geändert', profile_draft_saved: 'Vorschlag für das Profil gespeichert', profile_draft_applied: 'Vorschlag übernommen', profile_draft_discarded: 'Vorschlag verworfen',
    published: 'Profil veröffentlicht', unpublished: 'Veröffentlichung zurückgenommen', logo_changed: 'Logo geändert', cover_changed: 'Titelbild geändert', logo_removed: 'Logo entfernt', cover_removed: 'Titelbild entfernt',
    municipality_requested: 'Gemeinde angefragt', municipality_accept: 'Einladung einer Gemeinde angenommen', municipality_decline: 'Einladung einer Gemeinde abgelehnt', municipality_withdraw: 'Anfrage an Gemeinde zurückgezogen', municipality_end: 'Verknüpfung mit Gemeinde beendet',
    community_requested: 'Community angefragt', community_accept: 'Community hat angenommen', community_decline: 'Community hat abgelehnt', community_withdraw: 'Anfrage an Community zurückgezogen', community_end: 'Verknüpfung mit Community beendet',
    staff_invite_created: 'Einladungslink erstellt', staff_invite_revoked: 'Einladungslink widerrufen', staff_joined: 'Mitarbeit angenommen', staff_role_changed: 'Rolle geändert', staff_removed: 'Mitarbeit beendet', staff_left: 'Mitarbeit selbst beendet',
    ownership_transferred: 'Organisation übertragen', settings_changed: 'Einstellung geändert', deactivated: 'Organisation deaktiviert', reactivated: 'Organisation wieder aktiviert',
    claim_requested: 'Übernahme angefragt', claim_approved: 'Anfrage angenommen', claim_rejected: 'Anfrage abgelehnt',
    offer_created: 'Angebot angelegt', offer_updated: 'Angebot geändert', offer_published: 'Angebot veröffentlicht', offer_archived: 'Angebot beendet', offer_removed_by_team: 'Angebot vom CIRUNO-Team entfernt',
    community_founded: 'Community gegründet', team_allowed_communities: 'Eigene Communities vom CIRUNO-Team freigegeben', team_disallowed_communities: 'Freigabe für eigene Communities zurückgenommen',
    team_verified: 'Vom CIRUNO-Team geprüft', team_unverified: 'Prüfung durch das CIRUNO-Team zurückgenommen',
  };
  const actorLabel = async (r) => (r.actor_role === 'team' ? 'CIRUNO-Team' : r.actor_role === 'community' ? 'Community' : r.actor_role === 'municipality' ? 'Gemeinde' : await name(r.actor_user_id));
  const logDto = async (r) => ({ action: r.action, label: LOG_LABEL[r.action] || r.action, actor: await actorLabel(r), role: ORG_ROLE_LABEL[r.actor_role] || null, detail: r.detail, at: r.created_at, area: 'organisation' });
  on('GET', '/api/organizations/:slug/log', async ({ req, params }) => {
    const { p } = await access(req, params.slug, 'admin', { allowInactive: true });
    const own = await Promise.all((await db.prepare('SELECT * FROM org_log WHERE provider_id = ? ORDER BY id DESC LIMIT 200').all(p.id)).map(logDto));
    const ev = await Promise.all((await db.prepare(`SELECT h.*, a.title FROM activity_events h JOIN activities a ON a.id = h.activity_id
      WHERE a.provider_id = ? AND a.organizer_type = 'provider' AND a.kind <> 'group_offer' ORDER BY h.id DESC LIMIT 200`).all(p.id)).map(async (h) => ({
      action: h.action, label: `Veranstaltung: ${{ created: 'angelegt', updated: 'geändert', published: 'veröffentlicht', cancelled: 'abgesagt', completed: 'abgeschlossen', submitted: 'eingereicht', withdrawn: 'zurückgezogen',
        review_started: 'Prüfung begonnen', changes_requested: 'Überarbeitung erbeten', approved: 'freigegeben', rejected: 'abgelehnt', suspended: 'ausgesetzt', reinstated: 'wieder freigegeben' }[h.action] || h.action}`,
      actor: h.actor_role === 'team' ? 'CIRUNO-Team' : h.actor_role === 'system' ? 'System' : await name(h.actor_user_id), role: null, detail: h.title, eventId: h.activity_id, at: h.created_at, area: 'veranstaltung' })));
    return { log: [...own, ...ev].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 250) };
  });

  // ================================================================ CIRUNO-Team
  on('GET', '/api/team/organizations', async ({ req }) => {
    await requireTeam(req);
    const official = await officialIds(db);
    const pending = [];
    // Übernahmen entscheidet das Team nur, wenn es keine Inhaber/innen gibt
    for (const a of await db.prepare("SELECT * FROM org_applications WHERE status = 'pending' ORDER BY created_at, ins_seq").all()) if (a.type === 'create' || await owners(a.provider_id) === 0) pending.push(a);
    const apps = await Promise.all(pending
      .map(async (a) => {
        const d = parseJson(a.data, {}); const p = a.provider_id ? await db.prepare('SELECT name, slug, kind FROM providers WHERE id = ?').get(a.provider_id) : null;
        return { id: a.id, type: a.type, applicant: await name(a.user_id), createdAt: a.created_at, organization: p ? { name: p.name, slug: p.slug, kindLabel: ORG_KIND_LABEL[p.kind] } : null,
          data: { name: d.name, kind: d.kind, kindLabel: ORG_KIND_LABEL[d.kind], district: d.district, address: d.address, website: d.website, contactEmail: d.contactEmail, description: d.description, position: d.position, note: d.note } };
      }));
    const orgs = await Promise.all((await db.prepare("SELECT * FROM providers WHERE kind <> 'Kommune' ORDER BY name").all()).filter((p) => !official.has(p.id)).map(async (p) => ({
      id: p.id, slug: p.slug, name: p.name, kindLabel: ORG_KIND_LABEL[p.kind] || p.kind, verified: !!p.verified, verifiedAt: p.verified_at, reference: p.reference, publication: p.publication, status: p.status,
      staff: (await db.prepare('SELECT COUNT(*) AS n FROM org_members WHERE provider_id = ?').get(p.id)).n, owners: await owners(p.id),
      communitiesAllowed: !!p.communities_allowed, commercial: COMMERCIAL_KINDS.has(p.kind),
    })));
    return { applications: apps, organizations: orgs };
  });
  on('POST', '/api/team/org-applications/:id/:action', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    if (!['approve', 'reject'].includes(params.action)) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    const why = str(body.reason, 500);
    if (why.length < 10) throw bad('reason_required', params.action === 'approve' ? 'Bitte notieren Sie, wie Sie die Angaben geprüft haben (mindestens 10 Zeichen).' : 'Bitte begründen Sie die Ablehnung (mindestens 10 Zeichen).', { reason: 'Mindestens 10 Zeichen.' });
    return await transaction(db, async () => {
      const a = await db.prepare("SELECT * FROM org_applications WHERE id = ? AND status = 'pending'").get(params.id);
      if (!a || (a.type === 'claim' && await owners(a.provider_id) > 0)) throw new HttpError(404, 'not_found', 'Diesen offenen Antrag gibt es nicht (oder die Verantwortlichen der Organisation entscheiden selbst).');
      const d = parseJson(a.data, {});
      if (params.action === 'reject') {
        await db.prepare("UPDATE org_applications SET status = 'rejected', decided_by = ?, decided_role = 'team', reason = ?, decided_at = ? WHERE id = ?").run(u.id, why, now(), a.id);
        if (a.provider_id) await log(a.provider_id, 'claim_rejected', u, 'team', { target: a.user_id, detail: why });
        await notify([a.user_id], 'organization', `Antrag abgelehnt: ${d.name || (await db.prepare('SELECT name FROM providers WHERE id = ?').get(a.provider_id))?.name}`, `Das CIRUNO-Team hat Ihren Antrag abgelehnt.\nBegründung: ${why}`, '#/meine-organisationen');
        return { ok: true };
      }
      let p;
      if (a.type === 'create') {
        const pid = `p-${randomUUID().slice(0, 8)}`; const ts = now();
        await db.prepare(`INSERT INTO providers (id, name, short_name, kind, verified, verified_at, reference, website, responsible, created_at, description, district, slug, contact_email, address, updated_at)
          VALUES (?,?,?,?, 1, ?,?,?,?,?,?,?,?,?,?,?)`).run(pid, d.name, d.name.slice(0, 30), d.kind, ts, why, d.website || null, d.position || null, ts, d.description || '', d.district || '', await uniqueSlug(db, d.name, pid), d.contactEmail || '', d.address || '', ts);
        // Phase 23 (geschlossener Pilot): keine automatische Freigabe zum Gründen von Communities mehr – auch nicht für
        // gemeinnützige Organisationen. Das Team gibt ausdrücklich frei (allow_communities, mit Begründung, protokolliert).
        p = await db.prepare('SELECT * FROM providers WHERE id = ?').get(pid);
        await db.prepare('UPDATE org_applications SET provider_id = ? WHERE id = ?').run(pid, a.id);
        await log(pid, 'created', u, 'team', { detail: d.name });
        await log(pid, 'team_verified', u, 'team');
      } else {
        p = await db.prepare('SELECT * FROM providers WHERE id = ?').get(a.provider_id);
      }
      await grantMembership(p, a.user_id, 'owner', u.id);
      await db.prepare("UPDATE org_applications SET status = 'approved', decided_by = ?, decided_role = 'team', reason = ?, decided_at = ? WHERE id = ?").run(u.id, why, now(), a.id);
      await log(p.id, a.type === 'create' ? 'staff_joined' : 'claim_approved', u, 'team', { target: a.user_id, detail: `${await name(a.user_id)} als Inhaber/in` });
      await notify([a.user_id], 'organization', `${p.name}: Antrag angenommen`, a.type === 'create'
        ? 'Das CIRUNO-Team hat Ihre Organisation geprüft und angelegt. Ergänzen Sie das Profil und veröffentlichen Sie es, wenn alles stimmt.'
        : 'Das CIRUNO-Team hat Ihre Anfrage angenommen. Sie sind jetzt Inhaber/in des Profils.', adminLink(p));
      return { ok: true, slug: p.slug };
    });
  });
  on('POST', '/api/team/organizations/:id/:action', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    if (['allow_communities', 'disallow_communities'].includes(params.action)) {
      const p = await bySlug(params.id);
      if (!p) throw new HttpError(404, 'not_found', 'Diese Organisation gibt es nicht.');
      const why = str(body.reason, 500);
      if (why.length < 10) throw bad('reason_required', 'Bitte begründen Sie die Entscheidung (mindestens 10 Zeichen).', { reason: 'Mindestens 10 Zeichen.' });
      const allow = params.action === 'allow_communities';
      await transaction(db, async () => {
        // Phase 23: Freigabe und Widerruf wiederherstellungsfest (ohne Begründung im Protokoll)
        if (deletions) await deletions.moderated(allow ? 'commallow' : 'commdisallow', p.id, 'team');
        await db.prepare('UPDATE providers SET communities_allowed = ?, updated_at = ? WHERE id = ?').run(allow ? 1 : 0, now(), p.id);
        // Bestehende Communities bleiben bestehen; sie gehören ihren Mitgliedern. Nur neue können nicht mehr gegründet werden.
        await log(p.id, allow ? 'team_allowed_communities' : 'team_disallowed_communities', u, 'team', { detail: why });
        await notify(await staffIds(p.id), 'organization', `${p.name}: ${allow ? 'Eigene Communities freigegeben' : 'Keine neuen Communities'}`,
          allow ? 'Das CIRUNO-Team hat freigegeben, dass Ihre Organisation eigene Communities gründen kann.' : `Ihre Organisation kann vorerst keine neuen Communities gründen. Bestehende bleiben bestehen.\nBegründung: ${why}`, adminLink(p, 'communities'));
      });
      return { ok: true };
    }
    if (!['verify', 'unverify'].includes(params.action)) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    const p = await bySlug(params.id);
    if (!p) throw new HttpError(404, 'not_found', 'Diese Organisation gibt es nicht.');
    const why = str(body.reason, 500);
    if (why.length < 10) throw bad('reason_required', 'Bitte notieren Sie, wie geprüft wurde bzw. warum die Prüfung zurückgenommen wird (mindestens 10 Zeichen).', { reason: 'Mindestens 10 Zeichen.' });
    await transaction(db, async () => {
      if (deletions) await deletions.moderated(params.action === 'verify' ? 'orgverify' : 'orgunverify', p.id, 'team');
      if (params.action === 'verify') await db.prepare('UPDATE providers SET verified = 1, verified_at = ?, reference = ?, updated_at = ? WHERE id = ?').run(now(), why, now(), p.id);
      // Ohne Prüfung ist die Organisation nicht mehr öffentlich
      else await db.prepare("UPDATE providers SET verified = 0, verified_at = NULL, publication = 'draft', updated_at = ? WHERE id = ?").run(now(), p.id);
      await log(p.id, params.action === 'verify' ? 'team_verified' : 'team_unverified', u, 'team', { detail: params.action === 'unverify' ? why : null });
      await notify(await staffIds(p.id), 'organization', `${p.name}: ${params.action === 'verify' ? 'geprüft' : 'Prüfung zurückgenommen'}`,
        params.action === 'verify' ? 'Das CIRUNO-Team hat Ihre Organisation geprüft. Sie können das Profil jetzt veröffentlichen.' : `Das CIRUNO-Team hat die Prüfung zurückgenommen. Das Profil ist nicht mehr öffentlich.\nBegründung: ${why}`, adminLink(p));
    });
    return { ok: true };
  });

  return { bySlug, cardDto, isPublic, access, log, staffIds, mayOperate };
}
