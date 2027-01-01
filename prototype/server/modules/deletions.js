// Phase 19: Kontolöschungen über das unabhängige Löschprotokoll (server/deletion-log.js).
//
// Ablauf beim Löschen (record → Löschung → markApplied, alles in der Anfrage-Transaktion):
//   1. Sperre (Advisory-Lock) – Protokolleinträge entstehen nacheinander, auch über mehrere Instanzen.
//   2. Eintrag ins externe Protokoll schreiben. Geht das nicht: Löschung wird mit 503 abgelehnt (lieber später löschen
//      als eine Löschung, die eine Wiederherstellung nicht überlebt).
//   3. Konto löschen und den Eintrag in account_deletions als angewandt vermerken.
// Scheitert die Transaktion nach Schritt 2, steht die Löschung im Protokoll und wird beim nächsten Abgleich ausgeführt.
//
// Abgleich (reconcile): beim Start jeder Instanz (vor der ersten Anfrage), stündlich und nach einer Wiederherstellung.
// Liest das ganze Protokoll, prüft Kette und Signaturen, vergleicht mit account_deletions und wendet fehlende Löschungen an.
import { createHmac } from 'node:crypto';
import { createDeletionLog, DeletionLogError } from '../deletion-log.js';
import { HttpError } from '../http.js';

const LOCK = 0x43494445; // „CIDE“: Reihenfolge der Protokolleinträge

/**
 * Phase 23: Nachprüfung der Zustände nach dem Abgleich. Für jeden einschränkenden Eintrag prüft eine Abfrage, ob die
 * Datenbank den protokollierten Zustand wirklich hat (Zeile = Verstoß). Gegenläufige Einträge (z. B. Aussetzen/Freigeben)
 * bilden eine Gruppe; geprüft wird nur der LETZTE Eintrag je Gruppe und Objekt. Für freigebende Einträge (reincommunity,
 * reinevent, tenantresume, orgverify, communban, chatunban) gibt es bewusst keine Prüfung: Ein später nicht protokollierter,
 * erlaubter Schritt darf sie wieder einschränken (z. B. Archivieren), das ist kein Sicherheitsproblem.
 * Keine Regel erzeugt Fehlalarme aus erlaubten Abläufen: Die geprüften Zustände lassen sich ohne Protokolleintrag nicht
 * zurückdrehen (ausgesetzte Communities sind nicht archivierbar, entfernte Beiträge kehren nie zu „veröffentlicht“ zurück,
 * eingelöste oder stornierte Tickets werden nie wieder gültig). Gleiche Abfragen im Abgleich und in scripts/deletion-log.js status.
 */
/** Phase 23: Rechteentzug. Verweis „<Objekt>.<neue Rolle|none>“, Konto = betroffene Person. Angewandt wird nur abwärts. */
export const RIGHTS = new Set(['orgrole', 'tenantrole', 'commrole', 'staffrole']);
const rightKey = (e) => { const [type, id] = [e.ref.split(':')[0], e.ref.slice(e.ref.indexOf(':') + 1)]; return `${type}|${id.slice(0, id.lastIndexOf('.'))}|${e.account}`; };
/** Verweis eines Rechte-Eintrags zerlegen: { obj, role } (role = null bei „none“) */
export const splitRight = (id) => { const i = id.lastIndexOf('.'); const role = id.slice(i + 1); return { obj: id.slice(0, i), role: role === 'none' ? null : role }; };
export const STATE_GROUP = { reincommunity: 'suspcommunity', reinevent: 'suspevent', eventcancel: 'suspevent', tenantresume: 'tenantpause',
  orgverify: 'orgunverify', communban: 'commban', chatunban: 'chatban', commallow: 'commdisallow' };
// Rückstufungen (orgrole, tenantrole, commrole, staffrole) haben bewusst KEINE Nachprüfung: Rechte erneut zu vergeben ist
// erlaubt und nicht protokolliert – eine Prüfung „Stufe ≤ protokollierte“ würde dann fälschlich sperren. Sie werden beim
// Abgleich nur „abwärts“ erneut angewandt (nie hinauf).
// Je Art eine Abfrage über alle betroffenen Objekte (ids = $1, Konten = $2, gleich lang): liefert die Laufnummern-Indizes der
// Verstöße. Eine Abfrage je Art statt je Objekt – der Abgleich hält dabei die globale Sperre, das muss kurz bleiben.
const V = (from, where) => `SELECT x.i FROM unnest($1::text[], $2::text[]) WITH ORDINALITY AS x(id, acc, i) ${from} WHERE ${where}`;
export const STATE_CHECKS = {
  checkin: V("JOIN tickets t ON t.id = x.id", "t.status = 'valid'"),
  ticketcancel: V("JOIN tickets t ON t.id = x.id", "t.status = 'valid'"),
  // Weitergabe: gültig nur noch bei der zuletzt protokollierten Inhaberin (sonst ungültig – dann kein Verstoß)
  tickettransfer: V("JOIN tickets t ON t.id = x.id", "t.status = 'valid' AND t.holder_user_id IS DISTINCT FROM NULLIF(x.acc, '')"),
  suspcommunity: V("JOIN communities c ON c.id = x.id", "c.status = 'active'"),
  suspevent: V("JOIN activities a ON a.id = x.id", "a.status IN ('published', 'approved')"),
  eventcancel: V("JOIN activities a ON a.id = x.id", "a.status <> 'cancelled'"),
  tenantpause: V("JOIN tenants t ON t.id = x.id", "t.status = 'active'"),
  orgunverify: V("JOIN providers p ON p.id = x.id", "(p.verified = 1 OR p.publication = 'published')"),
  // Gründungsfreigabe: erteilen und widerrufen sind protokolliert (Gruppe), sonst setzt sie niemand → keine Fehlalarme
  commdisallow: V("JOIN providers p ON p.id = x.id", 'p.communities_allowed = 1'),
  modoffer: V("JOIN org_offers o ON o.id = x.id", "o.status <> 'removed'"), // entfernt bleibt entfernt (Organisation kann nicht zurück)
  // Sperre je Person: Verstoß nur, wenn Community/Kanal UND Konto noch existieren, die Sperre aber fehlt
  commban: V("JOIN communities c ON c.id = x.id JOIN users u ON u.id = x.acc", "NOT EXISTS (SELECT 1 FROM community_bans b WHERE b.community_id = x.id AND b.user_id = x.acc)"),
  chatban: V("JOIN chat_channels c ON c.id = x.id JOIN users u ON u.id = x.acc", "NOT EXISTS (SELECT 1 FROM chat_bans b WHERE b.channel_id = x.id AND b.user_id = x.acc)"),
  post: V("JOIN community_posts p ON p.id = x.id", "p.status <> 'deleted'"),
  comment: V("JOIN post_comments c ON c.id = x.id", "c.status <> 'deleted'"),
  modpost: V("JOIN community_posts p ON p.id = x.id", "p.status IN ('published', 'pending')"),
  moddecline: V("JOIN community_posts p ON p.id = x.id", "p.status IN ('published', 'pending')"),
  modcomment: V("JOIN post_comments c ON c.id = x.id", "c.status = 'published'"),
  modimage: V("JOIN media m ON m.id = x.id", 'true'),
  chat: V("JOIN chat_messages m ON m.seq::text = x.id", "m.status <> 'deleted'"),
  modchat: V("JOIN chat_messages m ON m.seq::text = x.id", "m.status = 'published'"),
};

/**
 * Verstöße gegen protokollierte Zustände (leere Liste = alles in Ordnung). query(sql, params) → { rows } (db.query der
 * Datenbankschicht, ?-Platzhalter). Im Systemkontext aufrufen (RLS). Die Ausgabe nennt nur Art und Laufnummer, keine Konto-
 * oder Inhalts-IDs (landet in Logs).
 */
export async function stateViolations(query, entries) {
  const last = new Map();
  for (const e of entries) {
    if (e.kind !== 'content') continue;
    const [type, ...rest] = e.ref.split(':'); const id = rest.join(':');
    const group = STATE_GROUP[type] || type;
    // Sperren je Person (commban/chatban) gelten je Objekt UND Konto
    last.set(`${group}|${id}|${group === 'commban' || group === 'chatban' ? e.account : ''}`, { type, id, e });
  }
  const byType = new Map();
  for (const x of last.values()) if (STATE_CHECKS[x.type]) (byType.get(x.type) || byType.set(x.type, []).get(x.type)).push(x);
  const out = [];
  for (const [type, list] of byType) {
    const sql = STATE_CHECKS[type].replace('$1::text[]', '?::text[]').replace('$2::text[]', '?::text[]');
    const rows = (await query(sql, [list.map((x) => x.id), list.map((x) => x.e.account || '')])).rows;
    for (const r of rows) out.push({ seq: list[Number(r.i) - 1].e.seq, type });
  }
  return out.sort((a, b) => a.seq - b.seq);
}

export function createDeletions({ db, config, clock, secret, tickets, media }) {
  // Schlüssel: im Betrieb Pflicht und eigenständig (config); in Entwicklung/Tests aus dem Serverschlüssel abgeleitet
  const key = config.deletionLog?.key || createHmac('sha256', String(secret)).update('ciruno-deletion-log').digest('hex');
  const log = createDeletionLog({ ...config.deletionLog, key });
  const cfg = config.deletionLog || {};
  const iso = () => clock().toISOString();

  // Inhalte, die eine Person selbst löscht (Beitrag, Kommentar, Chatnachricht): jedes Modul meldet eine idempotente
  // Funktion an, die den gelöschten Zustand nach einer Wiederherstellung erneut herstellt (gleiche Regeln wie beim Löschen).
  const contentHandlers = {};
  // Phase 22: Zustandseinträge (kein Entfernen von Inhalten, aber ebenfalls wiederherstellungsfest)
  const STATE = new Set(['suspcommunity', 'reincommunity', 'suspevent', 'reinevent', 'eventcancel', 'ticketcancel', 'tickettransfer',
    'commban', 'communban', 'chatban', 'chatunban', 'orgverify', 'orgunverify', 'tenantpause', 'tenantresume', 'checkin',
    // Phase 23: Rechte entzogen (Rückstufung/Entfernen, Verweis „<Objekt>.<neue Stufe|none>“, Konto = betroffene Person)
    // und Gründungsfreigabe für Communities erteilt/widerrufen
    'orgrole', 'tenantrole', 'commrole', 'staffrole', 'commallow', 'commdisallow', 'modoffer']);
  const onContent = (type, fn) => { contentHandlers[type] = fn; };

  /** Schritt 1+2: Löschung ins externe Protokoll (in der laufenden Transaktion aufrufen, VOR dem Löschen) */
  async function record(u, by, content = null) {
    await db.query('SELECT pg_advisory_xact_lock(?)', [LOCK]);
    try {
      const e = content ? { kind: 'content', account: u.id, ref: `${content.type}:${content.id}` } : { account: u.id };
      return { ...(await log.append({ ...e, role: u.role, by, at: iso() })), at: iso() };
    }
    catch (e) {
      if (!(e instanceof DeletionLogError)) throw e;
      console.error(JSON.stringify({ event: 'deletion_log_unavailable', code: e.code, detail: e.message }));
      throw new HttpError(503, 'deletion_log_unavailable', content?.type === 'checkin'
        ? 'Einlass gerade nicht möglich: Das Protokoll ist nicht erreichbar. Diese Person wurde NICHT eingelassen, das Ticket bleibt gültig. Bitte gleich erneut scannen.'
        : content && STATE.has(content.type)
        ? 'Diese Änderung ist gerade nicht möglich, weil das Löschprotokoll nicht erreichbar ist. Es wurde nichts verändert. Bitte versuchen Sie es später erneut.'
        : content
        ? 'Das Entfernen ist gerade nicht möglich, weil das Löschprotokoll nicht erreichbar ist. Der Inhalt bleibt unverändert. Bitte versuchen Sie es später erneut.'
        : 'Das Löschen ist gerade nicht möglich, weil das Löschprotokoll nicht erreichbar ist. Ihr Konto bleibt unverändert. Bitte versuchen Sie es später erneut.');
    }
  }

  /** Noch nicht verwendete Bild-Uploads des Kontos (Beitrag/Chat begonnen, nie abgeschickt) sofort entfernen – samt Datei */
  const removeUploads = async (accountId) => await media.removeWhere("owner_type = 'upload' AND split_part(owner_id, '|', 2) = ?", accountId);

  /** Inhalt löschen mit Protokolleintrag: record → fn (die eigentliche Löschung) → als angewandt vermerken */
  /** Inhaltseintrag als in DIESER Datenbank angewandt vermerken (eigene Löschung: Konto-ID; Moderation: leer) */
  async function noteContent(r, accountId) {
    await db.asSystem(async () => {
      await db.prepare('INSERT INTO account_deletions (seq, entry_hash, account_id, deleted_at, applied_at, source) VALUES (?,?,?,?,?,?) ON CONFLICT (seq) DO NOTHING')
        .run(r.seq, r.hash, accountId, r.at, iso(), 'request');
    });
  }

  async function contentDeleted(user, type, id, fn) {
    const r = await record(user, 'self', { type, id });
    const out = await fn();
    await noteContent(r, user.id);
    return out;
  }

  /**
   * Phase 21: Moderationsentfernung protokollieren (in der laufenden Transaktion, VOR dem Entfernen). Der Eintrag enthält nur
   * Art, Inhalts-ID, auslösende Rolle und Zeitpunkt – keine Konto-ID, keine Begründung (kann Personenbezug haben).
   * Nach einer Wiederherstellung stellt der angemeldete Handler den entfernten Zustand mit der ursprünglichen Frist wieder her.
   */
  async function moderated(type, id, by, account = '') {
    // account: nur bei der Ticket-Weitergabe (neue Inhaberin, pseudonyme Konto-ID) – sonst leer
    const r = await record({ id: account, role: '' }, by, { type, id });
    await noteContent(r, account);
    return r;
  }

  /** Schritt 3: offene Uploads entfernen und in dieser Datenbank als angewandt vermerken */
  async function markApplied(r, accountId, source = 'request', deletedAt = r.at) {
    await db.asSystem(async () => {
      await removeUploads(accountId);
      await db.prepare('INSERT INTO account_deletions (seq, entry_hash, account_id, deleted_at, applied_at, source) VALUES (?,?,?,?,?,?) ON CONFLICT (seq) DO NOTHING')
        .run(r.seq, r.hash, accountId, deletedAt, iso(), source);
    });
  }

  /** Ein Konto nach den geltenden Löschregeln entfernen (wie Selbst- bzw. Teamlöschung). false = gibt es nicht (mehr). */
  async function applyAccount(accountId) {
    const u = await db.prepare('SELECT id, role, provider_id FROM users WHERE id = ?').get(accountId);
    if (!u) return false;
    const ts = iso();
    // Tickets im Kontext des Kontos beenden (Platz frei, alter QR-Code ungültig), wie bei der Löschung selbst
    await db.setUser(u.id); await tickets.onAccountDelete(u); await db.setUser('');
    // Offene Einladungslinks dieses Kontos widerrufen
    for (const t of ['org_staff_invites', 'tenant_staff_invites']) await db.prepare(`UPDATE ${t} SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL AND used_at IS NULL`).run(ts, u.id);
    for (const t of ['community_invites', 'event_staff_invites']) await db.prepare(`UPDATE ${t} SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL`).run(ts, u.id);
    await db.prepare('DELETE FROM users WHERE id = ?').run(u.id); // Rest per ON DELETE CASCADE / SET NULL (wie bisher)
    return true;
  }

  /**
   * Abgleich mit dem Protokoll. Wirft DeletionLogError, wenn das Protokoll nicht erreichbar, beschädigt oder unvollständig ist –
   * oder nicht zu dieser Datenbank passt. afterRestore: zusätzlich alle Sitzungen, Anmeldecodes, Registrierungstoken und
   * offenen Einladungslinks ungültig machen (eine alte Sicherung kann längst beendete Zugänge enthalten).
   */
  let lastFull = 0; // Zeitpunkt (ms) der letzten vollständigen Prüfung dieser Instanz
  async function reconcile({ afterRestore = false, routine = false } = {}) {
    // Phase 23: Das vollständige Lesen und Prüfen (Kette, Signaturen, Zeuge) läuft VOR der Sperre. Es liest nur, und Einträge
    // sind unveränderlich – Einlass, Moderation und Löschungen müssen darauf nicht warten. Mit jedem Einlass als Eintrag wächst
    // das Protokoll schnell; früher hielt jede Prüfung die Sperre für die ganze Lesezeit.
    // Routineprüfungen im Betrieb lesen nur die neuen Einträge (loadIncremental); beim Start, nach einer Wiederherstellung
    // und spätestens nach fullCheckSeconds wird alles gelesen und geprüft.
    const full = !routine || afterRestore || Date.now() - lastFull >= (cfg.fullCheckSeconds || 86400) * 1000;
    const verified = full ? await log.load() : await log.loadIncremental();
    if (full) lastFull = Date.now();
    return await db.tx(() => db.asSystem(async () => {
      await db.query('SELECT pg_advisory_xact_lock(?)', [LOCK]);
      // Unter der Sperre: nur die Einträge nachlesen, die während des Lesens dazugekommen sind – verkettet ab dem geprüften Ende.
      let entries = verified.length
        ? verified.concat(await log.load({ from: { seq: verified.length, hash: verified.at(-1).hash }, witness: false }))
        : await log.load();
      const applied = await db.prepare('SELECT seq, entry_hash FROM account_deletions ORDER BY seq').all();
      if (!entries.length) {
        // Leeres Protokoll: nur zulässig, wenn diese Datenbank noch nie ein Protokoll benutzt hat (erster Start überhaupt).
        if (applied.length) throw new DeletionLogError('incomplete', `Löschprotokoll ist leer, aber diese Datenbank hat schon ${applied.length} Einträge angewandt. Falsches oder verlorenes Protokoll – Start abgebrochen.`);
        await log.init(iso());
        entries = await log.load();
      }
      const witnessed = await log.syncWitness(entries, iso()); // Zeugen auf das geprüfte Ende bringen
      for (const a of applied) {
        const e = entries[Number(a.seq) - 1];
        if (!e) throw new DeletionLogError('incomplete', `Löschprotokoll unvollständig: Die Datenbank hat Eintrag ${a.seq} angewandt, das Protokoll endet bei ${entries.length}.`);
        if (e.hash !== a.entry_hash) throw new DeletionLogError('mismatch', `Löschprotokoll passt nicht zu dieser Datenbank (Eintrag ${a.seq} weicht ab). Falsches Protokoll oder verändert?`);
      }
      const done = new Set(applied.map((a) => Number(a.seq)));
      const stats = { log: entries[0].log, entries: entries.length, last: entries.at(-1).hash.slice(0, 16), witnessed, alreadyApplied: done.size, applied: 0, accountsRemoved: 0, full };
      // Phase 23: Rechteentzug (orgrole, tenantrole, commrole, staffrole): je Objekt und Person zählt nur der letzte Eintrag
      const lastRight = new Map();
      for (const e of entries) if (e.kind === 'content' && RIGHTS.has(e.ref.split(':')[0])) lastRight.set(rightKey(e), e.seq);
      for (const e of entries) {
        if (done.has(e.seq)) continue;
        const superseded = e.kind === 'content' && RIGHTS.has(e.ref.split(':')[0]) && lastRight.get(rightKey(e)) !== e.seq;
        if (e.kind === 'account') {
          if (await applyAccount(e.account)) stats.accountsRemoved++;
          await removeUploads(e.account);
        } else if (e.kind === 'content') {
          const [type, ...rest] = e.ref.split(':');
          const fn = contentHandlers[type];
          if (!fn) throw new DeletionLogError('verify', `Abgleich: keine Löschregel für Inhaltsart „${type}“ (Eintrag ${e.seq}).`);
          if (!superseded && await fn(rest.join(':'), e)) stats.contentReapplied = (stats.contentReapplied || 0) + 1;
        }
        await db.prepare('INSERT INTO account_deletions (seq, entry_hash, account_id, deleted_at, applied_at, source) VALUES (?,?,?,?,?,?)')
          .run(e.seq, e.hash, e.account || '', e.at, iso(), 'reconcile');
        stats.applied++;
      }
      // Phase 23: Jeder protokollierte einschränkende Zustand muss jetzt in der Datenbank gelten (Selbstprüfung). Sonst bricht
      // der Abgleich ab – die Instanz startet nicht, restore.sh gibt den Zugang nicht frei.
      const bad = await stateViolations(db.query, entries);
      if (bad.length) {
        throw new DeletionLogError('verify', `Abgleich unvollständig: ${bad.length} protokollierte Zustände gelten nicht (${bad.slice(0, 5).map((b) => `${b.type} #${b.seq}`).join(', ')}${bad.length > 5 ? ' …' : ''}).`);
      }
      // Keine Spur gelöschter Konten darf übrig sein (Selbstprüfung)
      const ids = [...new Set(entries.filter((e) => e.kind === 'account').map((e) => e.account))];
      if (ids.length) {
        const left = (await db.query('SELECT count(*)::int AS n FROM users WHERE id = ANY(?)', [ids])).rows[0].n;
        if (left) throw new DeletionLogError('verify', `Abgleich unvollständig: ${left} gelöschte Konten sind noch vorhanden.`);
      }
      if (afterRestore) {
        const ts = iso();
        stats.invalidated = {
          sessions: (await db.prepare('DELETE FROM sessions').run()).changes,
          authCodes: (await db.prepare('DELETE FROM auth_codes').run()).changes,
          signupTokens: (await db.prepare('DELETE FROM signup_tokens').run()).changes,
          pilotInvites: (await db.prepare('UPDATE pilot_invites SET revoked_at = ? WHERE used_at IS NULL AND revoked_at IS NULL').run(ts)).changes,
          staffInvites: (await db.prepare('UPDATE org_staff_invites SET revoked_at = ? WHERE used_at IS NULL AND revoked_at IS NULL').run(ts)).changes
            + (await db.prepare('UPDATE tenant_staff_invites SET revoked_at = ? WHERE used_at IS NULL AND revoked_at IS NULL').run(ts)).changes
            + (await db.prepare('UPDATE event_staff_invites SET revoked_at = ? WHERE revoked_at IS NULL').run(ts)).changes,
          communityInvites: (await db.prepare('UPDATE community_invites SET revoked_at = ? WHERE revoked_at IS NULL').run(ts)).changes,
          // Phase 20: offene Weitergabe-Links für Tickets aus der Sicherung (Link-Inhaber könnten sie sonst noch annehmen)
          ticketTransfers: (await db.prepare("UPDATE ticket_transfers SET status = 'cancelled', decided_at = ? WHERE status = 'open'").run(ts)).changes,
        };
      }
      return stats;
    }));
  }

  /**
   * Phase 20: Schutz der Speicher prüfen (beim Start, vor dem Abgleich). Immer: der Speicher muss bedingtes Schreiben
   * beachten (sonst könnten zwei Instanzen denselben Eintrag überschreiben). Mit requireImmutable (Betrieb mit echten
   * Personen): Protokoll UND Zeuge im Objektspeicher mit Versionierung und Objektsperre COMPLIANCE, Frist ≥ minLockDays.
   */
  async function checkStores() {
    if (cfg.requireWitness && !log.hasWitness) throw new DeletionLogError('config', 'Kein Zeuge für das Löschprotokoll eingerichtet (CIRUNO_DELETION_LOG_WITNESS).');
    const p = await log.protection();
    const problems = []; const warnings = [];
    for (const [name, x] of [['Protokoll', p.log], ['Zeuge', p.witness]]) {
      if (!x) continue;
      if (!x.conditionalWrites) problems.push(`${name}: Der Speicher beachtet bedingtes Schreiben (If-None-Match) nicht`);
      const immutable = x.driver === 's3' && x.versioning === 'Enabled' && x.lock.enabled && x.lock.mode === 'COMPLIANCE' && (!cfg.minLockDays || (x.lock.days || 0) >= cfg.minLockDays);
      if (!immutable) {
        const why = x.driver !== 's3' ? 'Verzeichnis (keine Objektsperre möglich)'
          : x.versioning !== 'Enabled' ? 'Versionierung nicht aktiv'
            : !x.lock.enabled || x.lock.mode !== 'COMPLIANCE' ? `Objektsperre nicht im Modus COMPLIANCE (${x.lock.mode || 'keine'})`
              : `Sperrfrist ${x.lock.days || 0} Tage < verlangt ${cfg.minLockDays}`;
        (cfg.requireImmutable ? problems : warnings).push(`${name}: ${why}`);
      }
    }
    if (warnings.length) console.error(JSON.stringify({ event: 'deletion_log_not_immutable', detail: warnings }));
    if (problems.length) throw new DeletionLogError('config', `Löschprotokoll nicht ausreichend geschützt: ${problems.join('; ')}.`);
    return { ...p, warnings };
  }

  return { record, markApplied, contentDeleted, moderated, onContent, reconcile, checkStores, describe: () => log.describe() };
}
