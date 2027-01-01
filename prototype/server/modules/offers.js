// Modul Angebote: Aktionen, Rabatte, Dienstleistungen und Stellenangebote einer Organisation.
// Angebote sind Information auf dem Profil der Organisation und in „Vor Ort entdecken“ – es wird nichts über
// CIRUNO gekauft oder bezahlt. Sie sind kein Beitrag in einem Feed (Beiträge gibt es nur in Communities).
//
// Rechte (immer auf die Organisation aus dem Pfad bezogen):
//  - Verwaltung (Inhaber/in, Verwaltung): anlegen, ändern, veröffentlichen, beenden
//  - Redaktion und Mitarbeit mit der Aufgabe „Angebote“: nur Entwürfe anlegen und ändern
//  - Öffentlich: nur veröffentlichte, noch gültige Angebote öffentlicher Organisationen
//  - Das CIRUNO-Team kann ein gemeldetes Angebot entfernen (Moderation); die Organisation kann das nicht rückgängig machen.
import { randomUUID } from 'node:crypto';
import { transaction } from '../db.js';
import { HttpError, bad, forbidden, conflict, str, limiter } from '../http.js';
import { contentFlags } from '../../src/data/content.js';

export const OFFER_TYPES = { aktion: 'Aktion', rabatt: 'Rabatt', dienstleistung: 'Dienstleistung', job: 'Stellenangebot' };
export const JOB_KINDS = { minijob: 'Minijob', teilzeit: 'Teilzeit', vollzeit: 'Vollzeit', ausbildung: 'Ausbildung', praktikum: 'Praktikum', ehrenamt: 'Ehrenamt' };
export const OFFER_STATUS_LABEL = { draft: 'Entwurf', published: 'Veröffentlicht', archived: 'Beendet', removed: 'Vom Team entfernt' };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Öffentliche Felder eines Angebots – nie wer es angelegt hat, nie interne Begründungen */
export function publicOffer(o, org = null) {
  return {
    id: o.id, type: o.type, typeLabel: OFFER_TYPES[o.type], title: o.title, description: o.description, conditions: o.conditions, priceNote: o.price_note,
    jobKind: o.job_kind, jobKindLabel: o.job_kind ? JOB_KINDS[o.job_kind] : null, place: o.place, validFrom: o.valid_from, validUntil: o.valid_until, publishedAt: o.published_at,
    ...(org ? { organization: { slug: org.slug, name: org.name, kind: org.kind, district: org.district } } : {}),
  };
}

/** Veröffentlichte, gültige Angebote öffentlicher Organisationen */
export async function listPublicOffers(db, today, { providerIds = null, type = '', q = '', limit = 60 } = {}) {
  const rows = await db.prepare(`SELECT o.*, p.slug AS p_slug, p.name AS p_name, p.kind AS p_kind, p.district AS p_district FROM org_offers o JOIN providers p ON p.id = o.provider_id
    WHERE o.status = 'published' AND (o.valid_until IS NULL OR o.valid_until >= ?) AND (o.valid_from IS NULL OR o.valid_from <= ?)
      AND p.publication = 'published' AND p.status = 'active' AND p.verified = 1
      AND p.id NOT IN (SELECT provider_id FROM tenants WHERE provider_id IS NOT NULL)
    ORDER BY o.published_at DESC`).all(today, today);
  const needle = q.trim().toLowerCase();
  return rows
    .filter((o) => (!providerIds || providerIds.includes(o.provider_id)) && (!type || o.type === type)
      && (!needle || `${o.title} ${o.description} ${o.p_name} ${o.place}`.toLowerCase().includes(needle)))
    .slice(0, limit)
    .map((o) => ({ ...publicOffer(o, { slug: o.p_slug, name: o.p_name, kind: o.p_kind, district: o.p_district }), providerId: o.provider_id }));
}

export function registerOffers({ on, db, clock, orgs, notify, deletions = null }) {
  // Phase 23: vom Team entfernte Angebote bleiben entfernt, auch nach einer Wiederherstellung (Begründung nicht im Protokoll)
  if (deletions) {
    deletions.onContent('modoffer', async (id) => {
      const o = await db.prepare("UPDATE org_offers SET status = 'removed', status_reason = ?, updated_at = ? WHERE id = ? AND status <> 'removed' RETURNING provider_id, title").get('Nach einer Wiederherstellung aus dem Protokoll übernommen.', clock().toISOString(), id);
      if (o) await orgs.log(o.provider_id, 'offer_removed_by_team', null, 'system', { target: id, detail: o.title });
      return !!o;
    });
  }
  const now = () => clock().toISOString();
  const today = () => clock().toISOString().slice(0, 10);
  const createLimit = limiter(db, 'offers.createLimit', 40, 24 * 3600 * 1000, 'Sie haben heute schon viele Angebote angelegt. Bitte versuchen Sie es morgen wieder.');
  const name = async (uid) => (uid ? (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || 'gelöschtes Konto' : null);
  const isManager = (role) => role === 'owner' || role === 'admin';

  function validate(b, current = {}) {
    const v = {
      type: b.type !== undefined ? b.type : current.type,
      title: b.title !== undefined ? str(b.title, 80) : current.title,
      description: b.description !== undefined ? str(b.description, 1500) : current.description,
      conditions: b.conditions !== undefined ? str(b.conditions, 300) : (current.conditions ?? ''),
      price_note: b.priceNote !== undefined ? str(b.priceNote, 80) : (current.price_note ?? ''),
      job_kind: b.jobKind !== undefined ? (b.jobKind || null) : (current.job_kind ?? null),
      place: b.place !== undefined ? str(b.place, 120) : (current.place ?? ''),
      valid_from: b.validFrom !== undefined ? (str(b.validFrom, 10) || null) : (current.valid_from ?? null),
      valid_until: b.validUntil !== undefined ? (str(b.validUntil, 10) || null) : (current.valid_until ?? null),
    };
    const fields = {};
    if (!OFFER_TYPES[v.type]) fields.type = 'Bitte wählen Sie die Art des Angebots.';
    if (!v.title || v.title.length < 5) fields.title = 'Bitte geben Sie einen Titel an (mindestens 5 Zeichen).';
    if (!v.description || v.description.length < 20) fields.description = 'Bitte beschreiben Sie das Angebot in ein, zwei Sätzen (mindestens 20 Zeichen).';
    if (v.type === 'job') { if (!JOB_KINDS[v.job_kind]) fields.jobKind = 'Bitte wählen Sie die Art der Stelle.'; } else v.job_kind = null;
    if (['aktion', 'rabatt'].includes(v.type) && !v.valid_until) fields.validUntil = 'Aktionen und Rabatte brauchen ein Enddatum.';
    for (const k of ['valid_from', 'valid_until']) if (v[k] && !DATE.test(v[k])) fields[k === 'valid_from' ? 'validFrom' : 'validUntil'] = 'Bitte ein Datum wählen.';
    if (v.valid_from && v.valid_until && DATE.test(v.valid_from) && DATE.test(v.valid_until) && v.valid_from > v.valid_until) fields.validUntil = 'Das Ende liegt vor dem Beginn.';
    const keys = { title: 'title', description: 'description', conditions: 'conditions', price_note: 'priceNote', place: 'place' };
    for (const [col, field] of Object.entries(keys)) {
      const f = v[col] ? contentFlags(v[col]) : [];
      if (f.length && !fields[field]) fields[field] = `Bitte entfernen Sie ${f.join(' und ')}. Kontakt und Website stehen im Profil der Organisation.`;
    }
    return { v, fields };
  }

  const ownOffer = async (p, oid) => {
    const o = await db.prepare('SELECT * FROM org_offers WHERE id = ? AND provider_id = ?').get(oid, p.id);
    if (!o) throw new HttpError(404, 'not_found', 'Dieses Angebot gibt es in Ihrer Organisation nicht.');
    return o;
  };
  const adminDto = async (o, role) => ({ ...publicOffer(o), status: o.status, statusLabel: OFFER_STATUS_LABEL[o.status], statusReason: o.status === 'removed' ? o.status_reason : null,
    createdBy: await name(o.created_by), createdAt: o.created_at, updatedAt: o.updated_at,
    expired: !!(o.valid_until && o.valid_until < today()),
    canEdit: o.status !== 'removed' && (isManager(role) || o.status === 'draft'), canPublish: isManager(role) && ['draft', 'archived'].includes(o.status), canArchive: isManager(role) && o.status === 'published' });

  // ---------- Öffentlich ----------
  on('GET', '/api/offers', async ({ query }) => {
    const type = OFFER_TYPES[query.get('typ')] ? query.get('typ') : '';
    const ort = query.get('ort');
    let providerIds = null;
    if (ort) {
      const t = await db.prepare("SELECT id FROM tenants WHERE slug = ? AND publication = 'published' AND status = 'active'").get(ort);
      providerIds = t ? (await db.prepare("SELECT provider_id FROM tenant_org_links WHERE tenant_id = ? AND status = 'accepted'").all(t.id)).map((r) => r.provider_id) : [];
    }
    return { offers: await listPublicOffers(db, today(), { type, q: (query.get('q') || '').slice(0, 60), providerIds }), types: OFFER_TYPES };
  });

  // ---------- Verwaltung ----------
  on('GET', '/api/organizations/:slug/offers', async ({ req, params }) => {
    const { p, role } = await orgs.access(req, params.slug, 'editor', { perm: 'offers', allowInactive: true });
    const rows = await db.prepare("SELECT * FROM org_offers WHERE provider_id = ? ORDER BY CASE status WHEN 'draft' THEN 0 WHEN 'published' THEN 1 ELSE 2 END, updated_at DESC").all(p.id);
    return { offers: await Promise.all(rows.map(async (o) => await adminDto(o, role))), types: OFFER_TYPES, jobKinds: JOB_KINDS, canPublish: isManager(role), orgPublic: orgs.isPublic(p) };
  });

  on('POST', '/api/organizations/:slug/offers', async ({ req, params, body }) => {
    const { u, p, role } = await orgs.access(req, params.slug, 'editor', { perm: 'offers' });
    await createLimit(p.id);
    const { v, fields } = validate(body);
    if (Object.keys(fields).length) throw bad('invalid_offer', 'Bitte prüfen Sie Ihre Angaben.', fields);
    const id = `of-${randomUUID().slice(0, 8)}`; const ts = now();
    await transaction(db, async () => {
      await db.prepare(`INSERT INTO org_offers (id, provider_id, type, title, description, conditions, price_note, job_kind, place, valid_from, valid_until, status, created_by, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?, 'draft', ?,?,?)`).run(id, p.id, v.type, v.title, v.description, v.conditions, v.price_note, v.job_kind, v.place, v.valid_from, v.valid_until, u.id, ts, ts);
      await orgs.log(p.id, 'offer_created', u, role, { target: id, detail: v.title });
      if (!isManager(role)) await notify((await orgs.staffIds(p.id)).filter((x) => x !== u.id), 'organization', `${p.name}: Angebot wartet auf Freigabe`, `„${v.title}“ ist als Entwurf angelegt und kann von der Verwaltung veröffentlicht werden.`, `#/organisation/${p.slug}/verwaltung?tab=angebote`);
    });
    return { offer: await adminDto(await ownOffer(p, id), role) };
  });

  on('PATCH', '/api/organizations/:slug/offers/:oid', async ({ req, params, body }) => {
    const { u, p, role } = await orgs.access(req, params.slug, 'editor', { perm: 'offers' });
    const o = await ownOffer(p, params.oid);
    if (o.status === 'removed') throw conflict('removed', 'Das CIRUNO-Team hat dieses Angebot entfernt. Es kann nicht mehr geändert werden.');
    if (!isManager(role) && o.status !== 'draft') throw forbidden('Veröffentlichte Angebote ändert nur die Verwaltung.');
    const { v, fields } = validate(body, o);
    if (o.status === 'published' && v.valid_until && v.valid_until < today()) fields.validUntil = 'Ein veröffentlichtes Angebot kann nicht in der Vergangenheit enden. Beenden Sie es stattdessen.';
    if (Object.keys(fields).length) throw bad('invalid_offer', 'Bitte prüfen Sie Ihre Angaben.', fields);
    await transaction(db, async () => {
      await db.prepare('UPDATE org_offers SET type=?, title=?, description=?, conditions=?, price_note=?, job_kind=?, place=?, valid_from=?, valid_until=?, updated_at=? WHERE id = ?')
        .run(v.type, v.title, v.description, v.conditions, v.price_note, v.job_kind, v.place, v.valid_from, v.valid_until, now(), o.id);
      await orgs.log(p.id, 'offer_updated', u, role, { target: o.id, detail: v.title });
    });
    return { offer: await adminDto(await ownOffer(p, o.id), role) };
  });

  on('POST', '/api/organizations/:slug/offers/:oid/:action', async ({ req, params }) => {
    if (!['publish', 'archive'].includes(params.action)) throw new HttpError(404, 'not_found', 'Diese Aktion gibt es nicht.');
    const { u, p, role } = await orgs.access(req, params.slug, 'admin');
    const o = await ownOffer(p, params.oid);
    if (o.status === 'removed') throw conflict('removed', 'Das CIRUNO-Team hat dieses Angebot entfernt.');
    if (params.action === 'publish') {
      if (!['draft', 'archived'].includes(o.status)) throw conflict('invalid_transition', 'Das Angebot ist schon veröffentlicht.');
      if (!orgs.isPublic(p)) throw conflict('org_not_public', 'Angebote erscheinen erst, wenn das Profil der Organisation veröffentlicht ist.');
      const { fields } = validate({}, o);
      if (o.valid_until && o.valid_until < today()) fields.validUntil = 'Das Enddatum liegt in der Vergangenheit.';
      if (Object.keys(fields).length) throw bad('invalid_offer', 'Bitte vervollständigen Sie das Angebot vor dem Veröffentlichen.', fields);
      await transaction(db, async () => {
        await db.prepare("UPDATE org_offers SET status = 'published', published_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), o.id);
        await orgs.log(p.id, 'offer_published', u, role, { target: o.id, detail: o.title });
      });
    } else {
      if (o.status !== 'published') throw conflict('invalid_transition', 'Nur veröffentlichte Angebote können beendet werden.');
      await transaction(db, async () => {
        await db.prepare("UPDATE org_offers SET status = 'archived', updated_at = ? WHERE id = ?").run(now(), o.id);
        await orgs.log(p.id, 'offer_archived', u, role, { target: o.id, detail: o.title });
      });
    }
    return { offer: await adminDto(await ownOffer(p, o.id), role) };
  });

  // ---------- Für die Moderation ----------
  return {
    /** Sichtbar für Meldungen: nur öffentliche Angebote */
    isReportable: async (id) => (await listPublicOffers(db, today(), { limit: 100000 })).some((o) => o.id === id),
    info: async (id) => {
      const o = await db.prepare('SELECT o.*, p.name AS p_name, p.slug AS p_slug FROM org_offers o JOIN providers p ON p.id = o.provider_id WHERE o.id = ?').get(id);
      if (!o) return { missing: true, label: 'Angebot (gelöscht)' };
      return { label: o.title, body: o.description, status: o.status, typeLabel: OFFER_TYPES[o.type], organization: { name: o.p_name, slug: o.p_slug }, link: `#/organisation/${o.p_slug}`, removed: o.status === 'removed' };
    },
    remove: async (u, id, reason) => {
      const o = await db.prepare('SELECT * FROM org_offers WHERE id = ?').get(id);
      if (!o || o.status === 'removed') throw conflict('gone', 'Das Angebot ist schon entfernt.');
      if (deletions) await deletions.moderated('modoffer', id, 'team'); // zuerst ins Protokoll, sonst nichts entfernt (503)
      await db.prepare("UPDATE org_offers SET status = 'removed', status_reason = ?, updated_at = ? WHERE id = ?").run(reason, now(), id);
      await orgs.log(o.provider_id, 'offer_removed_by_team', u, 'team', { target: o.id, detail: `${o.title}: ${reason}` });
      const p = await db.prepare('SELECT name, slug FROM providers WHERE id = ?').get(o.provider_id);
      await notify(await orgs.staffIds(o.provider_id), 'moderation', `${p.name}: Angebot entfernt`, `Das CIRUNO-Team hat „${o.title}“ entfernt.\nBegründung: ${reason}`, `#/organisation/${p.slug}/verwaltung?tab=angebote`);
    },
  };
}
