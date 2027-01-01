// Modul Zahlungen (vorbereitet). In dieser Phase gibt es KEINE echten Zahlungen und keinen angebundenen
// Zahlungsdienstleister. Echt ist:
//  - die Berechnung von Plattformgebühren auf dem Server (ganzzahlig in Cent, nachvollziehbar gerundet),
//  - die zentrale, versionierte Einstellung der Gebührenregeln durch das CIRUNO-Team,
//  - die öffentliche Anzeige der geltenden Gebühren (Transparenz),
//  - die Einnahmenübersicht der Organisation, die ehrlich zeigt, dass noch nichts bezahlt werden kann.
// Integrationsrichtung (Stripe Connect) und offene Fragen: docs/architektur/03_ZAHLUNGEN.md.
import { randomUUID } from 'node:crypto';
import { transaction } from '../db.js';
import { HttpError, bad, conflict, str } from '../http.js';

export const TX_TYPES = { ticket: 'Tickets', service: 'Bezahlte Dienstleistungen', job: 'Jobs und Aufträge', offer: 'Lokale Angebote', sponsored: 'Gesponserte Beiträge' };
export const PAYER_LABEL = { recipient: 'Empfänger/in trägt die Gebühr', buyer: 'Käufer/in zahlt die Gebühr zusätzlich' };
/** Zahlungen sind aus, bis Rechts-, Steuer- und Sicherheitsprüfung abgeschlossen sind (Konfiguration, nicht Oberfläche). */
export const PAYMENTS_ENABLED = false;
const MAX_AMOUNT = 1_000_000; // 10.000 € je Vorgang

/**
 * Gebühr für einen Betrag. Reine Funktion, damit sie für Angebot (Vorschau) und Abrechnung dieselbe ist.
 * Rundung: kaufmännisch auf ganze Cent (ab 0,5 Cent aufrunden). 0 € kostet nie eine Gebühr.
 * Trägt die Empfängerin die Gebühr, kann sie höchstens den ganzen Betrag ausmachen.
 * Die Gebühr des Zahlungsdienstleisters ist hier nicht enthalten; sie steht erst nach dessen Abrechnung fest.
 */
export function calculateFee(amountCents, rule) {
  if (!Number.isInteger(amountCents) || amountCents < 0 || amountCents > MAX_AMOUNT) throw new RangeError('amount');
  if (!rule || amountCents === 0) {
    return { amountCents, platformFeeCents: 0, buyerTotalCents: amountCents, recipientCents: amountCents, payer: rule?.payer || null };
  }
  let fee = Math.floor((amountCents * rule.percent_bp + 5000) / 10000) + rule.fixed_cents;
  fee = Math.max(fee, rule.min_cents);
  if (rule.max_cents !== null && rule.max_cents !== undefined) fee = Math.min(fee, rule.max_cents);
  if (rule.payer === 'recipient') fee = Math.min(fee, amountCents);
  const buyerTotalCents = rule.payer === 'buyer' ? amountCents + fee : amountCents;
  return { amountCents, platformFeeCents: fee, buyerTotalCents, recipientCents: buyerTotalCents - fee, payer: rule.payer };
}

const euro = (c) => `${(c / 100).toFixed(2).replace('.', ',')} €`;
/** Beschreibung einer Regel in Worten, z. B. „2,5 % + 0,30 €, mindestens 0,50 €“ */
export function describeRule(r) {
  if (!r) return 'Keine Gebühr festgelegt';
  const parts = [];
  if (r.percent_bp) parts.push(`${(r.percent_bp / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %`);
  if (r.fixed_cents) parts.push(euro(r.fixed_cents));
  let s = parts.length ? parts.join(' + ') : '0 €';
  if (r.min_cents) s += `, mindestens ${euro(r.min_cents)}`;
  if (r.max_cents !== null && r.max_cents !== undefined) s += `, höchstens ${euro(r.max_cents)}`;
  return s;
}

export function registerPayments({ on, db, clock, requireUser, requireTeam, orgAccess }) {
  const now = () => clock().toISOString();
  const active = async (type) => await db.prepare('SELECT * FROM fee_rules WHERE tx_type = ? AND valid_until IS NULL').get(type) || null;
  const name = async (uid) => (uid ? (await db.prepare('SELECT display_name FROM user_profiles WHERE user_id = ?').get(uid))?.display_name || 'gelöschtes Konto' : null);
  const publicRule = async (type) => {
    const r = await active(type);
    return { txType: type, label: TX_TYPES[type], active: !!r, description: describeRule(r), payer: r?.payer || null, payerLabel: r ? PAYER_LABEL[r.payer] : null,
      percentBp: r?.percent_bp ?? null, fixedCents: r?.fixed_cents ?? null, minCents: r?.min_cents ?? null, maxCents: r?.max_cents ?? null, validFrom: r?.valid_from || null };
  };
  const teamRule = async (r) => ({ id: r.id, txType: r.tx_type, label: TX_TYPES[r.tx_type], description: describeRule(r), payer: r.payer, payerLabel: PAYER_LABEL[r.payer],
    percentBp: r.percent_bp, fixedCents: r.fixed_cents, minCents: r.min_cents, maxCents: r.max_cents, note: r.note, validFrom: r.valid_from, validUntil: r.valid_until,
    createdBy: await name(r.created_by), endedBy: await name(r.ended_by), endNote: r.end_note });

  function parseAmount(v) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > MAX_AMOUNT) throw bad('invalid_amount', 'Bitte einen Betrag zwischen 0 und 10.000 € in Cent angeben.', { amount: 'Ungültiger Betrag.' });
    return n;
  }

  // ---------- Öffentlich: geltende Gebühren und Beispielrechnung ----------
  on('GET', '/api/fees', async () => ({ paymentsEnabled: PAYMENTS_ENABLED, rules: await Promise.all(Object.keys(TX_TYPES).map(publicRule)) }));
  on('GET', '/api/fees/quote', async ({ query }) => {
    const type = query.get('type');
    if (!TX_TYPES[type]) throw bad('invalid_type', 'Unbekannte Art des Vorgangs.');
    const rule = await active(type);
    return { paymentsEnabled: PAYMENTS_ENABLED, rule: await publicRule(type), quote: calculateFee(parseAmount(query.get('amount')), rule),
      pspNote: 'Wie die Gebühr des Zahlungsdienstleisters verteilt wird, wird vor dem Start der Zahlungen festgelegt.' };
  });

  // ---------- Team: Gebührenregeln einstellen (versioniert) ----------
  on('GET', '/api/team/fees', async ({ req }) => {
    await requireTeam(req);
    const rows = await db.prepare('SELECT * FROM fee_rules ORDER BY created_at DESC, id DESC').all();
    return { paymentsEnabled: PAYMENTS_ENABLED, types: TX_TYPES, payers: PAYER_LABEL, current: await Promise.all(Object.keys(TX_TYPES).map(publicRule)), history: await Promise.all(rows.map(teamRule)) };
  });

  on('POST', '/api/team/fees', async ({ req, body }) => {
    const u = await requireTeam(req);
    const fields = {};
    const type = body.txType;
    if (!TX_TYPES[type]) fields.txType = 'Bitte wählen Sie die Art des Vorgangs.';
    const int = (key, min, max, label) => {
      const raw = body[key];
      if (raw === null || raw === undefined || raw === '') return key === 'maxCents' ? null : 0;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < min || n > max) { fields[key] = label; return 0; }
      return n;
    };
    const percent = int('percentBp', 0, 3000, 'Prozent zwischen 0 und 30 % (in Basispunkten 0–3000).');
    const fixed = int('fixedCents', 0, 10000, 'Fester Betrag zwischen 0 und 100 €.');
    const min = int('minCents', 0, 10000, 'Mindestbetrag zwischen 0 und 100 €.');
    const max = int('maxCents', 0, 100000, 'Höchstbetrag zwischen 0 und 1.000 €.');
    if (max !== null && !fields.maxCents && max < min) fields.maxCents = 'Der Höchstbetrag darf nicht unter dem Mindestbetrag liegen.';
    if (!PAYER_LABEL[body.payer]) fields.payer = 'Bitte wählen Sie, wer die Gebühr trägt.';
    const note = str(body.note, 500);
    if (note.length < 10) fields.note = 'Bitte begründen Sie die Regel (mindestens 10 Zeichen).';
    if (!fields.percentBp && !fields.fixedCents && percent === 0 && fixed === 0 && min === 0) fields.percentBp = 'Eine Gebühr von 0 € legen Sie nicht an – beenden Sie stattdessen die Regel.';
    if (Object.keys(fields).length) throw bad('invalid_fee', 'Bitte prüfen Sie Ihre Angaben.', fields);
    const id = `fee-${randomUUID().slice(0, 8)}`; const ts = now();
    await transaction(db, async () => {
      const prev = await active(type);
      if (prev) await db.prepare('UPDATE fee_rules SET valid_until = ?, ended_by = ?, end_note = ? WHERE id = ?').run(ts, u.id, `Ersetzt durch neue Regel: ${note}`, prev.id);
      await db.prepare('INSERT INTO fee_rules (id, tx_type, percent_bp, fixed_cents, min_cents, max_cents, payer, note, valid_from, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, type, percent, fixed, min, max, body.payer, note, ts, u.id, ts);
    });
    return { rule: await teamRule(await db.prepare('SELECT * FROM fee_rules WHERE id = ?').get(id)) };
  });

  on('POST', '/api/team/fees/:type/end', async ({ req, params, body }) => {
    const u = await requireTeam(req);
    if (!TX_TYPES[params.type]) throw new HttpError(404, 'not_found', 'Nicht gefunden.');
    const reason = str(body.reason, 500);
    if (reason.length < 10) throw bad('reason_required', 'Bitte begründen Sie das Beenden (mindestens 10 Zeichen).', { reason: 'Bitte begründen.' });
    const r = await active(params.type);
    if (!r) throw conflict('no_rule', 'Für diese Art gilt gerade keine Gebühr.');
    await db.prepare('UPDATE fee_rules SET valid_until = ?, ended_by = ?, end_note = ? WHERE id = ?').run(now(), u.id, reason, r.id);
    return { ok: true };
  });

  // ---------- Organisation: Einnahmen (vorbereitet) ----------
  // Nur Inhaber/in und Verwaltung. Ohne Rolle 404, damit nichts über fremde Organisationen bekannt wird.
  on('GET', '/api/organizations/:slug/finance', async ({ req, params }) => {
    const u = await requireUser(req);
    const p = await db.prepare('SELECT id, kind FROM providers WHERE slug = ?').get(params.slug);
    const role = p ? await orgAccess.roleIn(p.id, u.id) : null;
    if (!p || !role || orgAccess.RANK[role] < orgAccess.RANK.admin) throw new HttpError(404, 'not_found', 'Diese Organisation gibt es nicht oder Sie haben keinen Zugriff.');
    const account = await db.prepare("SELECT status, payouts_enabled, payout_schedule FROM payment_accounts WHERE owner_type = 'provider' AND owner_id = ?").get(p.id) || null;
    const sum = account ? await db.prepare(`SELECT COALESCE(SUM(amount_cents),0) AS gross, COALESCE(SUM(platform_fee_cents),0) AS fees, COALESCE(SUM(recipient_cents - refunded_cents),0) AS net,
        COALESCE(SUM(refunded_cents),0) AS refunded, COUNT(*) AS n FROM payment_transactions t JOIN payment_accounts a ON a.id = t.recipient_account_id
        WHERE a.owner_type = 'provider' AND a.owner_id = ? AND t.status IN ('succeeded','partially_refunded','refunded')`).get(p.id) : null;
    return {
      paymentsEnabled: PAYMENTS_ENABLED,
      account: account ? { status: account.status, payoutsEnabled: !!account.payouts_enabled, schedule: account.payout_schedule } : null,
      totals: sum ? { grossCents: sum.gross, feesCents: sum.fees, netCents: sum.net, refundedCents: sum.refunded, count: sum.n } : { grossCents: 0, feesCents: 0, netCents: 0, refundedCents: 0, count: 0 },
      fees: await Promise.all(Object.keys(TX_TYPES).map(publicRule)),
    };
  });

  return { calculateFee, activeRule: active };
}
