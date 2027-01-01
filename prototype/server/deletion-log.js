// Phase 19: Unabhängiges Löschprotokoll.
//
// Warum: Eine Datenbanksicherung ist eine vollständige Kopie. Wird eine ältere Sicherung eingespielt, kommen Konten zurück,
// die nach dem Sicherungszeitpunkt gelöscht wurden. Deshalb steht jede Kontolöschung ZUSÄTZLICH in einem Protokoll, das
// NICHT in der Datenbank liegt (eigenes Verzeichnis auf getrenntem Datenträger oder S3-Objektspeicher mit Versionierung und
// Objektsperre). Beim Start und nach jeder Wiederherstellung werden alle Einträge erneut angewandt.
//
// Eigenschaften:
// - Nur anhängen: ein Eintrag je Datei/Objekt (000000000001.json …), angelegt nur, wenn der Name noch frei ist
//   (Datei: O_EXCL; S3: If-None-Match: *). Vorhandene Einträge werden nie geändert.
// - Lückenlos und verkettet: fortlaufende Nummer, jeder Eintrag enthält den SHA-256 des vorherigen.
// - Echtheit: HMAC-SHA-256 mit eigenem Schlüssel (CIRUNO_DELETION_LOG_KEY), getrennt vom Serverschlüssel aufbewahrt.
// - Datensparsam: nur interne Konto-ID (pseudonym), Rolle, Zeitpunkt, Art. Keine E-Mail, keine Telefonnummer, kein Name.
// Jeder Fehler (nicht erreichbar, beschädigt, Lücke, falsche Signatur) wird als DeletionLogError geworfen – nie still übergangen.
//
// Phase 20 – Zeuge gegen ein verkürztes Protokoll: Kette und Signaturen erkennen Änderungen, aber nicht, dass am ENDE Einträge
// fehlen. Nach einer Wiederherstellung kennt die eingespielte Datenbank die jüngsten Einträge nicht und kann es auch nicht
// merken. Deshalb schreibt jede Instanz nach jedem Eintrag einen signierten Kontrollpunkt (Nummer + Hash des Endes) in einen
// ZWEITEN, getrennten Speicher (CIRUNO_DELETION_LOG_WITNESS). Beim Laden muss das Protokoll mindestens bis zum neuesten
// Kontrollpunkt reichen und dort denselben Hash haben – sonst Abbruch. Wer das Protokoll unbemerkt kürzen will, muss beide
// Speicher passend kürzen; mit Objektsperre (COMPLIANCE) ist beides unmöglich.
// Schlüsselrotation: CIRUNO_DELETION_LOG_KEY signiert neue Einträge, CIRUNO_DELETION_LOG_KEY_PREVIOUS (Liste) prüft nur alte.
import { createHash, createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { open, readdir, readFile, mkdir, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';

export class DeletionLogError extends Error {
  constructor(code, message) { super(message); this.code = code; this.name = 'DeletionLogError'; }
}

const NAME = /^(\d{12})\.json$/;
const PROBE = 'conditional-write-probe.json'; // nur für die Prüfung, ob der Speicher bedingtes Schreiben beachtet
const ZERO = '0'.repeat(64);
// Phase 21: zusätzlich Moderationsentfernungen (mod…). Achtung Rollback: ältere Versionen kennen diese Arten nicht und starten nicht.
// Phase 22: zusätzlich Zustände, die eine alte Sicherung nicht zurückdrehen darf: Aussetzen/Wiederfreigeben von Communities
// und Veranstaltungen, Absage einer Veranstaltung, Stornierung und Weitergabe eines Tickets. Achtung Rollback: ältere
// Versionen kennen diese Arten nicht und starten nicht (gewollt, siehe docs/phase22).
const REF = /^(post|comment|chat|modpost|moddecline|modcomment|modchat|modimage|suspcommunity|reincommunity|suspevent|reinevent|eventcancel|ticketcancel|tickettransfer|commban|communban|chatban|chatunban|orgverify|orgunverify|tenantpause|tenantresume|checkin|orgrole|tenantrole|commrole|staffrole|commallow|commdisallow|modoffer):[A-Za-z0-9_.-]{1,80}$/;
const nameOf = (seq) => `${String(seq).padStart(12, '0')}.json`;
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

/** Kanonischer Text eines Eintrags ohne Signatur (feste Feldreihenfolge) */
function canonical(e) {
  return JSON.stringify({ v: e.v, seq: e.seq, kind: e.kind, log: e.log, account: e.account, ref: e.ref, role: e.role, by: e.by, at: e.at, prev: e.prev });
}

// ---------------------------------------------------------------- Speicher: Verzeichnis
function dirStore(path, { create }) {
  // Phase 21: Verzeichnis nur EINMAL anlegen (erster Zugriff). Verschwindet es später (Datenträger nicht eingebunden),
  // ist das ein Fehler – nicht still ein neues, leeres Protokoll.
  let mayCreate = !!create;
  const tags = new Map();
  const ensure = async () => {
    try { if (mayCreate) { await mkdir(path, { recursive: true }); mayCreate = false; } await readdir(path); } catch (e) { throw new DeletionLogError('unreachable', `Löschprotokoll nicht erreichbar (Verzeichnis): ${e.code || e.message}`); }
  };
  return {
    describe: () => `Verzeichnis ${path}`,
    // Ein Verzeichnis kann keine Objektsperre: wer Dateirechte hat, kann Einträge löschen (nur Zeuge und Kette schützen)
    async protection() { await ensure(); return { driver: 'dir', versioning: 'n/a', lock: { enabled: false, mode: null, days: null }, conditionalWrites: true }; },
    async list() {
      await ensure();
      const names = (await readdir(path)).filter((n) => NAME.test(n)).sort();
      // Phase 23: Kennzeichen je Eintrag (Änderungszeit + Größe) für inkrementelle Prüfungen: geändert → volle Prüfung
      tags.clear();
      for (const n of names) { const st = await stat(join(path, n)).catch(() => null); tags.set(n, st ? `${st.mtimeMs}:${st.size}` : ''); }
      return names;
    },
    tagOf: (name) => tags.get(name) ?? null,
    async get(name) {
      try { return await readFile(join(path, name), 'utf8'); }
      catch (e) { throw new DeletionLogError('unreachable', `Löschprotokoll: Eintrag ${name} nicht lesbar (${e.code || e.message})`); }
    },
    /** true = angelegt, false = Name schon vergeben */
    async putIfAbsent(name, body) {
      await ensure();
      let fh;
      try { fh = await open(join(path, name), 'wx', 0o640); }
      catch (e) { if (e.code === 'EEXIST') return false; throw new DeletionLogError('unreachable', `Löschprotokoll nicht beschreibbar: ${e.code || e.message}`); }
      try { await fh.writeFile(body); await fh.sync(); } finally { await fh.close(); }
      // Verzeichniseintrag dauerhaft machen (sonst kann ein Stromausfall die neue Datei verlieren)
      const d = await open(dirname(join(path, name)), 'r').catch(() => null);
      if (d) { await d.sync().catch(() => {}); await d.close(); }
      return true;
    },
  };
}

// ---------------------------------------------------------------- Speicher: S3-kompatibler Objektspeicher (AWS Signature V4)
function s3Store({ bucket, prefix, endpoint, region, accessKey, secretKey, timeoutMs = 10000 }) {
  if (!endpoint || !accessKey || !secretKey) throw new DeletionLogError('config', 'Löschprotokoll S3: Endpunkt, Zugangsschlüssel und geheimer Schlüssel sind nötig.');
  const base = new URL(endpoint);
  const hmac = (k, s) => createHmac('sha256', k).update(s).digest();
  const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  async function request(method, key, { query = {}, body = '', headers = {} } = {}) {
    const now = new Date(); const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); const day = amzDate.slice(0, 8);
    const path = `/${bucket}${key ? `/${key.split('/').map(enc).join('/')}` : ''}`; // Pfad-Stil: funktioniert bei allen Anbietern
    const qs = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k])}`).join('&');
    const payloadHash = sha256(body);
    const h = { host: base.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate, ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])) };
    const signed = Object.keys(h).sort();
    const creq = [method, path, qs, signed.map((k) => `${k}:${String(h[k]).trim()}\n`).join(''), signed.join(';'), payloadHash].join('\n');
    const scope = `${day}/${region}/s3/aws4_request`;
    const sts = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(creq)].join('\n');
    const kSig = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, day), region), 's3'), 'aws4_request');
    const auth = `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signed.join(';')}, Signature=${createHmac('sha256', kSig).update(sts).digest('hex')}`;
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(`${base.origin}${path}${qs ? `?${qs}` : ''}`, { method, headers: { ...h, authorization: auth }, body: method === 'PUT' ? body : undefined, signal: ctl.signal });
      return { status: res.status, text: await res.text() };
    } catch (e) { throw new DeletionLogError('unreachable', `Löschprotokoll nicht erreichbar (Objektspeicher): ${e.name === 'AbortError' ? 'Zeitüberschreitung' : e.cause?.code || e.message}`); }
    finally { clearTimeout(timer); }
  }
  const fail = (what, r) => new DeletionLogError(r.status === 403 || r.status === 401 ? 'denied' : 'unreachable', `Löschprotokoll (Objektspeicher): ${what} – HTTP ${r.status}`);
  const pre = prefix ? `${prefix.replace(/\/+$/, '')}/` : '';
  const oldest = new Map(); // Eintrag → Version-ID der Originalfassung (aus dem letzten Auflisten)
  async function putIfAbsentRaw(name, body) {
    const md5 = createHash('md5').update(body).digest('base64'); // nötig bei Buckets mit Objektsperre
    const r = await request('PUT', pre + name, { body, headers: { 'if-none-match': '*', 'content-type': 'application/json', 'content-md5': md5 } });
    if (r.status === 200) return true;
    if (r.status === 412 || r.status === 409) return false; // Name schon vergeben
    throw fail(`Eintrag ${name} schreiben`, r);
  }
  return {
    describe: () => `Objektspeicher ${base.host}/${bucket}/${pre}`,
    /**
     * Schutz des Buckets abfragen: Versionierung, Objektsperre (Modus, Standard-Frist) und ob der Anbieter bedingtes Schreiben
     * (If-None-Match: *) wirklich beachtet – geprüft durch zweimaliges Schreiben desselben Prüfobjekts.
     */
    async protection() {
      const v = await request('GET', '', { query: { versioning: '' } });
      if (v.status !== 200) throw fail('Versionierung abfragen', v);
      const versioning = (v.text.match(/<Status>([^<]*)<\/Status>/) || [])[1] || 'Off';
      const l = await request('GET', '', { query: { 'object-lock': '' } });
      const lock = { enabled: false, mode: null, days: null };
      if (l.status === 200) {
        lock.enabled = /<ObjectLockEnabled>Enabled<\/ObjectLockEnabled>/.test(l.text);
        lock.mode = (l.text.match(/<Mode>([^<]*)<\/Mode>/) || [])[1] || null;
        const days = Number((l.text.match(/<Days>(\d+)<\/Days>/) || [])[1] || 0); const years = Number((l.text.match(/<Years>(\d+)<\/Years>/) || [])[1] || 0);
        lock.days = days || (years ? years * 365 : null);
      } else if (l.status !== 404) throw fail('Objektsperre abfragen', l); // 404: keine Objektsperre eingerichtet
      await putIfAbsentRaw(PROBE, '{"probe":true}\n'); // erstes Mal (oder schon vorhanden)
      const conditionalWrites = !(await putIfAbsentRaw(PROBE, '{"probe":true}\n')); // zweites Mal MUSS abgelehnt werden
      return { driver: 's3', versioning, lock, conditionalWrites };
    },
    // Gelesen wird je Eintrag die ÄLTESTE Version: Bei Versionierung + Objektsperre (COMPLIANCE) kann sie niemand löschen
    // oder ersetzen. Ein späteres Überschreiben erzeugt nur eine neue Version – sie wird ignoriert und als Alarm gemeldet.
    async list() {
      const versions = new Map(); let km = null; let vm = null;
      do {
        const r = await request('GET', '', { query: { versions: '', prefix: pre, ...(km ? { 'key-marker': km } : {}), ...(vm ? { 'version-id-marker': vm } : {}) } });
        if (r.status !== 200) throw fail('Auflisten', r);
        for (const m of r.text.matchAll(/<(Version|DeleteMarker)>([\s\S]*?)<\/\1>/g)) {
          const tag = (t) => (m[2].match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1];
          const n = (tag('Key') || '').slice(pre.length); if (!NAME.test(n)) continue;
          if (!versions.has(n)) versions.set(n, []);
          versions.get(n).push({ id: tag('VersionId'), at: tag('LastModified'), marker: m[1] === 'DeleteMarker' });
        }
        const more = /<IsTruncated>true<\/IsTruncated>/.test(r.text);
        km = more ? (r.text.match(/<NextKeyMarker>([^<]+)<\/NextKeyMarker>/) || [])[1] : null;
        vm = more ? (r.text.match(/<NextVersionIdMarker>([^<]+)<\/NextVersionIdMarker>/) || [])[1] : null;
      } while (km);
      oldest.clear(); const touched = [];
      for (const [n, vs] of versions) {
        // S3 liefert die Versionen eines Schlüssels von der neuesten zur ältesten (Zeitstempel nur sekundengenau) → letzte = Original
        const real = vs.filter((v) => !v.marker);
        if (!real.length) continue; // nur Löschmarker: Eintrag fehlt (fällt als Lücke auf)
        oldest.set(n, real[real.length - 1].id);
        if (vs.length > 1) touched.push(n);
      }
      if (touched.length) console.error(JSON.stringify({ event: 'deletion_log_overwrite_detected', entries: touched.slice(0, 20), count: touched.length, note: 'Originalversionen werden verwendet' }));
      return [...oldest.keys()].sort();
    },
    // Phase 23: Kennzeichen je Eintrag = Version-ID der Originalfassung (ändert sich nur, wenn das Original verschwindet)
    tagOf: (name) => oldest.get(name) ?? null,
    async get(name) {
      const vid = oldest.get(name);
      const r = await request('GET', pre + name, { query: vid && vid !== 'null' ? { versionId: vid } : {} });
      if (r.status !== 200) throw fail(`Eintrag ${name} lesen`, r);
      return r.text;
    },
    putIfAbsent: putIfAbsentRaw,
    /** Nur für die Anbieterprüfung (scripts/s3-provider-check.js): signierte Rohanfrage */
    _raw: request,
  };
}

/** Speicher aus der Konfiguration: „dir:/pfad“ oder „s3://bucket/praefix“ */
export function openStore(cfg) {
  const url = cfg?.url;
  if (!url) throw new DeletionLogError('config', 'Kein Löschprotokoll eingerichtet (CIRUNO_DELETION_LOG).');
  if (url.startsWith('dir:')) return dirStore(url.slice(4), { create: !!cfg.create });
  const m = url.match(/^s3:\/\/([a-z0-9.-]{3,63})(?:\/(.*))?$/);
  if (m) return s3Store({ bucket: m[1], prefix: m[2] || '', endpoint: cfg.s3?.endpoint, region: cfg.s3?.region || 'us-east-1', accessKey: cfg.s3?.accessKey, secretKey: cfg.s3?.secretKey });
  throw new DeletionLogError('config', `CIRUNO_DELETION_LOG=${url} ist unbekannt. Erlaubt: dir:/pfad oder s3://bucket/praefix.`);
}

/**
 * Das Löschprotokoll. key: HMAC-Schlüssel (mindestens 32 Zeichen im Betrieb).
 * store: optional ein eigener Speicher (Tests).
 */
export function createDeletionLog(cfg, { store, witnessStore } = {}) {
  const s = store || openStore(cfg);
  // Zeuge: zweiter, getrennter Speicher für signierte Kontrollpunkte (optional in Entwicklung, im Betrieb Pflicht – config.js)
  const w = witnessStore || (cfg?.witness?.url ? openStore({ url: cfg.witness.url, create: cfg.create, s3: cfg.witness.s3 || cfg.s3 }) : null);
  if (!cfg?.key || String(cfg.key).length < 16) throw new DeletionLogError('config', 'Schlüssel des Löschprotokolls fehlt oder ist zu kurz (CIRUNO_DELETION_LOG_KEY).');
  const keys = [String(cfg.key), ...(cfg.previousKeys || []).map(String).filter((k) => k.length >= 16)];
  const macWith = (k, text) => createHmac('sha256', k).update(text).digest('hex');
  const mac = (e) => macWith(keys[0], canonical(e));
  /** Signatur mit dem aktuellen oder einem früheren Schlüssel gültig? (zeitkonstanter Vergleich) */
  const macOk = (got, text) => typeof got === 'string' && keys.some((k) => { const want = macWith(k, text); return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want)); });
  let tail = null; // { seq, hash } des zuletzt bekannten Eintrags (nur Beschleunigung; Kollisionen werden erkannt)
  let logId = null; // Kennung aus dem Startanker (für Kontrollpunkte)

  function parse(name, text) {
    let e;
    try { e = JSON.parse(text); } catch { throw new DeletionLogError('corrupt', `Löschprotokoll beschädigt: ${name} ist kein gültiger Eintrag.`); }
    if (!macOk(e.mac, canonical(e))) {
      throw new DeletionLogError('corrupt', `Löschprotokoll beschädigt oder verändert: Signatur von ${name} stimmt nicht (falscher Schlüssel?).`);
    }
    // Eintrag 1 ist immer der Startanker (genesis, zufällige Protokoll-Kennung); danach Kontolöschungen (account)
    // und von der Person selbst gelöschte Inhalte (content, ref = „post:ID“, „comment:ID“, „chat:SEQ“)
    const okKind = e.seq === 1 ? (e.kind === 'genesis' && typeof e.log === 'string' && e.log.length >= 16)
      : e.kind === 'account' ? (typeof e.account === 'string' && !!e.account)
        : e.kind === 'content' ? (typeof e.ref === 'string' && REF.test(e.ref) && typeof e.account === 'string') : false;
    if (e.v !== 1 || nameOf(e.seq) !== name || !okKind) {
      throw new DeletionLogError('corrupt', `Löschprotokoll beschädigt: ${name} hat einen ungültigen Inhalt.`);
    }
    return { ...e, hash: sha256(canonical(e)) };
  }

  // Phase 23: bereits vollständig geprüfte Einträge dieser Instanz (für inkrementelle Routineprüfungen, s. loadIncremental)
  let verifiedCache = null; let verifiedTags = null;

  /**
   * Routineprüfung ohne alles neu zu lesen: Namensliste (lückenlos, nicht kürzer als bisher geprüft), zuletzt geprüfter
   * Eintrag unverändert (eine Anfrage), neue Einträge verkettet ab dort, Zeuge. Ohne vorherige volle Prüfung: voll.
   * Schutz älterer Einträge gegen Umschreiben: Objektsperre (Betrieb) und die regelmäßige volle Prüfung.
   */
  async function loadIncremental() {
    const c0 = verifiedCache;
    if (!c0 || !c0.length) return await load();
    const names = await s.list();
    names.forEach((n, i) => { if (n !== nameOf(i + 1)) throw new DeletionLogError('incomplete', `Löschprotokoll unvollständig: Eintrag ${nameOf(i + 1)} fehlt.`); });
    if (names.length < c0.length) throw new DeletionLogError('incomplete', `Löschprotokoll verkürzt: Diese Instanz hat ${c0.length} Einträge geprüft, das Protokoll hat nur ${names.length}.`);
    // Kennzeichen (Versions-ID bzw. Änderungszeit/Größe) aus der Namensliste: weicht eines ab → sofort alles prüfen
    if (s.tagOf && verifiedTags && c0.some((e, i) => s.tagOf(nameOf(i + 1)) !== verifiedTags[i])) return await load();
    const lastName = nameOf(c0.length);
    const again = parse(lastName, await s.get(lastName));
    if (again.hash !== c0.at(-1).hash) throw new DeletionLogError('mismatch', `Löschprotokoll verändert: Eintrag ${lastName} weicht vom geprüften Stand ab.`);
    const fresh = await load({ from: { seq: c0.length, hash: c0.at(-1).hash }, witness: false });
    const entries = c0.concat(fresh);
    if (w) checkWitness(entries, await readWitness());
    verifiedCache = entries;
    if (s.tagOf) verifiedTags = entries.map((e) => s.tagOf(nameOf(e.seq)));
    return entries;
  }

  /** Alle Einträge lesen und vollständig prüfen (lückenlos ab 1, Kette, Signaturen). */
  async function load({ from = null, witness = true } = {}) {
    let names = await s.list();
    names.forEach((n, i) => { if (n !== nameOf(i + 1)) throw new DeletionLogError('incomplete', `Löschprotokoll unvollständig: Eintrag ${nameOf(i + 1)} fehlt.`); });
    const startIdx = from ? from.seq : 0; // ab einem geprüften Anker (Nummer + Hash aus der Datenbank) weiterlesen
    const entries = []; let prev = startIdx === 0 ? ZERO : from.hash;
    if (from && from.seq > names.length) throw new DeletionLogError('incomplete', `Löschprotokoll unvollständig: Die Datenbank kennt Eintrag ${from.seq}, das Protokoll endet bei ${names.length}.`);
    // Phase 23: in Blöcken parallel lesen (bei S3 sonst eine Anfrage nach der anderen), aber streng der Reihe nach prüfen
    const BATCH = 32;
    const readRange = async (a, b) => {
      for (let i = a; i < b; i += BATCH) {
        const chunk = names.slice(i, Math.min(i + BATCH, b));
        const bodies = await Promise.all(chunk.map((n) => s.get(n)));
        for (let k = 0; k < chunk.length; k++) {
          const e = parse(chunk[k], bodies[k]);
          if (e.prev !== prev) throw new DeletionLogError('corrupt', `Löschprotokoll beschädigt: Verkettung bei ${chunk[k]} unterbrochen.`);
          entries.push(e); prev = e.hash;
        }
      }
    };
    await readRange(startIdx, names.length);
    if (startIdx === 0 && entries.length) logId = entries[0].log;
    if (w && startIdx === 0 && witness !== false) {
      const c = await readWitness();
      // Phase 23: Die Prüfung liest ohne Sperre. Hängt währenddessen jemand einen Eintrag an, kann der Zeuge schon weiter sein
      // als die gelesene Liste. Dann die neuen Einträge verkettet nachlesen; ist das Protokoll danach noch kürzer, ist es verkürzt.
      if (c && c.seq > entries.length) {
        const have = names.length;
        names = await s.list();
        names.forEach((n, i) => { if (n !== nameOf(i + 1)) throw new DeletionLogError('incomplete', `Löschprotokoll unvollständig: Eintrag ${nameOf(i + 1)} fehlt.`); });
        await readRange(have, names.length);
      }
      checkWitness(entries, c);
    }
    tail = { seq: names.length, hash: prev };
    if (startIdx === 0) { // vollständig geprüft (Kette ab 1, Zeuge)
      verifiedCache = entries;
      verifiedTags = s.tagOf ? entries.map((e) => s.tagOf(nameOf(e.seq))) : null;
    }
    return entries;
  }

  // ---------------------------------------------------------------- Zeuge (Kontrollpunkte)
  const cpCanonical = (c) => JSON.stringify({ v: c.v, kind: c.kind, log: c.log, seq: c.seq, hash: c.hash, at: c.at });
  /** Neuester gültiger Kontrollpunkt oder null (Zeuge leer). Wirft bei unlesbarem oder gefälschtem Kontrollpunkt. */
  async function readWitness() {
    const names = await w.list();
    if (!names.length) return null;
    const name = names[names.length - 1];
    let c;
    try { c = JSON.parse(await w.get(name)); } catch (e) { if (e instanceof DeletionLogError) throw e; throw new DeletionLogError('corrupt', `Zeuge des Löschprotokolls beschädigt: ${name} ist kein gültiger Kontrollpunkt.`); }
    if (!macOk(c.mac, cpCanonical(c)) || c.v !== 1 || c.kind !== 'checkpoint' || nameOf(c.seq) !== name || !/^[0-9a-f]{64}$/.test(String(c.hash))) {
      throw new DeletionLogError('corrupt', `Zeuge des Löschprotokolls beschädigt oder verändert: Kontrollpunkt ${name} ist ungültig.`);
    }
    return c;
  }
  /** Protokoll gegen den neuesten Kontrollpunkt prüfen: nicht kürzer, gleicher Hash an dieser Stelle, gleiches Protokoll. */
  function checkWitness(entries, c) {
    if (!c) {
      if (entries.length > 1 && !cfg.witnessBootstrap) {
        throw new DeletionLogError('incomplete', `Zeuge des Löschprotokolls ist leer, das Protokoll hat aber ${entries.length} Einträge. Zeuge verloren oder falsch eingebunden? Nach Prüfung einmalig mit CIRUNO_DELETION_LOG_WITNESS_BOOTSTRAP=1 neu anlegen.`);
      }
      return;
    }
    if (entries.length && c.log !== entries[0].log) throw new DeletionLogError('mismatch', 'Zeuge gehört zu einem anderen Löschprotokoll (anderer Startanker).');
    if (entries.length < c.seq) throw new DeletionLogError('incomplete', `Löschprotokoll verkürzt: Der Zeuge bestätigt ${c.seq} Einträge, das Protokoll hat nur ${entries.length}.`);
    if (entries[c.seq - 1].hash !== c.hash) throw new DeletionLogError('mismatch', `Löschprotokoll passt nicht zum Zeugen (Eintrag ${c.seq} weicht ab).`);
  }
  /** Kontrollpunkt für seq/hash schreiben (vorhanden → nichts tun) */
  async function writeCheckpoint(seq, hash, at) {
    if (!w || !logId) return false;
    const c = { v: 1, kind: 'checkpoint', log: logId, seq, hash, at: String(at) };
    c.mac = macWith(keys[0], cpCanonical(c));
    return await w.putIfAbsent(nameOf(seq), `${JSON.stringify(c)}\n`);
  }
  /** Zeugen auf das aktuelle Ende bringen (z. B. wenn ein Kontrollpunkt nach einem Eintrag nicht geschrieben werden konnte) */
  async function syncWitness(entries, at) {
    if (!w || !entries.length) return null;
    const c = await readWitness();
    if (!c || c.seq < entries.length) await writeCheckpoint(entries.length, entries.at(-1).hash, at);
    return entries.length;
  }

  /**
   * Startanker anlegen, falls das Protokoll noch leer ist (nur einmal im Leben eines Protokolls). Der Hash des Ankers wird in
   * jeder Datenbank vermerkt, die das Protokoll benutzt – ein leeres oder fremdes Protokoll fällt danach sofort auf.
   */
  async function init(at) {
    const e = { v: 1, seq: 1, kind: 'genesis', log: randomUUID(), at: String(at), prev: ZERO };
    e.mac = mac(e);
    await s.putIfAbsent(nameOf(1), `${JSON.stringify(e)}\n`); // schon vorhanden (anderer Prozess) → nichts tun
    tail = null;
  }

  /** Einen Eintrag anhängen. Gibt { seq, hash } zurück. Bei gleichzeitigen Schreibern: Name besetzt → Ende neu lesen, erneut versuchen. */
  async function append({ kind = 'account', account, ref, role, by, at }) {
    if (kind === 'content' && !REF.test(String(ref || ''))) throw new DeletionLogError('config', 'Löschprotokoll: ungültiger Inhaltsverweis.');
    for (let attempt = 0; attempt < 40; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, Math.random() * Math.min(200, 5 * attempt))); // Zufallspause gegen Gleichtakt
      // Gleichzeitige append-Aufrufe teilen „tail“: in diesem Durchlauf nur mit der lokalen Kopie „cur“ arbeiten.
      const fresh = async () => { tail = null; await refreshTail(); return tail; };
      let cur = tail || await fresh();
      if (cur.seq > 0 && tail) {
        // Phase 21: Ist das bekannte Ende noch da und unverändert? Sonst (Datenträger weg und leer neu angelegt, Bucket
        // ausgetauscht) würde der neue Eintrag in ein unvollständiges Protokoll geschrieben und die Löschung als Erfolg
        // gemeldet. Dann Ende neu lesen – refreshTail meldet die Lücke als Fehler (Löschung wird abgelehnt).
        let still = null;
        try { still = parse(nameOf(cur.seq), await s.get(nameOf(cur.seq))); } catch { still = null; }
        if (!still || still.hash !== cur.hash) cur = await fresh();
      }
      if (cur.seq === 0) throw new DeletionLogError('incomplete', 'Löschprotokoll ist leer (Startanker fehlt). Die Anwendung legt ihn beim Start an – Protokoll falsch eingebunden?');
      const e = { v: 1, seq: cur.seq + 1, kind, account: String(account), ...(kind === 'content' ? { ref: String(ref) } : {}), role: String(role || ''), by: String(by || ''), at: String(at), prev: cur.hash };
      e.mac = mac(e);
      if (await s.putIfAbsent(nameOf(e.seq), `${JSON.stringify(e)}\n`)) {
        tail = { seq: e.seq, hash: sha256(canonical(e)) };
        // Kontrollpunkt im Zeugen. Scheitert das, ist die Löschung trotzdem sicher protokolliert; der Zeuge hinkt nur nach
        // und wird beim nächsten Abgleich nachgezogen (Alarm im Fehlerprotokoll).
        let witnessed = !w;
        if (w) {
          try { witnessed = (await writeCheckpoint(e.seq, tail.hash, at)) !== null; }
          catch (err) { console.error(JSON.stringify({ event: 'deletion_log_witness_failed', seq: e.seq, code: err.code || 'error', detail: err.message })); }
        }
        return { seq: e.seq, hash: tail.hash, witnessed };
      }
      tail = null; // jemand anderes war schneller
    }
    throw new DeletionLogError('busy', 'Löschprotokoll: Eintrag konnte nach mehreren Versuchen nicht angehängt werden.');
  }

  /** Nur das Ende lesen und prüfen (Nummer + Hash des letzten Eintrags), ohne die ganze Kette */
  async function refreshTail() {
    const names = await s.list();
    if (!names.length) { tail = { seq: 0, hash: ZERO }; return; }
    if (names[names.length - 1] !== nameOf(names.length)) throw new DeletionLogError('incomplete', 'Löschprotokoll unvollständig: Die Nummerierung hat eine Lücke.');
    const last = parse(names[names.length - 1], await s.get(names[names.length - 1]));
    tail = { seq: last.seq, hash: last.hash };
    if (!logId) logId = parse(names[0], await s.get(names[0])).log;
  }

  return {
    load, loadIncremental, append, init, syncWitness,
    hasWitness: !!w,
    readWitness: async () => (w ? await readWitness() : null),
    /** Schutz von Protokoll- und Zeugen-Speicher (Versionierung, Objektsperre, bedingtes Schreiben) */
    protection: async () => ({ log: await s.protection(), witness: w ? await w.protection() : null }),
    describe: () => (w ? `${s.describe()} · Zeuge: ${w.describe()}` : s.describe()),
  };
}
