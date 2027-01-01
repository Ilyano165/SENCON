// Gemeinsame HTTP-Bausteine aller API-Module: Fehler, JSON lesen und schreiben, Eingabe-Helfer.
const MAX_BODY = 16 * 1024;

export class HttpError extends Error {
  constructor(status, code, message, fields) { super(message); this.status = status; this.code = code; this.fields = fields; }
}
export const bad = (code, message, fields) => new HttpError(422, code, message, fields);
export const forbidden = (message = 'Dafür fehlt Ihnen die Berechtigung.') => new HttpError(403, 'forbidden', message);
export const notFound = (message = 'Nicht gefunden.') => new HttpError(404, 'not_found', message);
export const conflict = (code, message, fields) => new HttpError(409, code, message, fields);

export function readJson(req) {
  return new Promise((resolve, reject) => {
    const type = (req.headers['content-type'] || '').split(';')[0].trim();
    if (type !== 'application/json') return reject(new HttpError(415, 'json_required', 'Anfragen müssen als JSON gesendet werden.'));
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new HttpError(413, 'too_large', 'Die Anfrage ist zu groß.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : {}); }
      catch { reject(new HttpError(400, 'bad_json', 'Die Anfrage konnte nicht gelesen werden.')); }
    });
    req.on('error', reject);
  });
}

/** Binärdaten lesen (Bild-Uploads). Typ muss erlaubt sein, Größe begrenzt; Inhalt prüft das jeweilige Modul. */
export function readRaw(req, { types, max }) {
  return new Promise((resolve, reject) => {
    const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!types.includes(type)) return reject(new HttpError(415, 'unsupported_type', 'Bitte laden Sie ein Bild als PNG oder JPEG hoch.'));
    const declared = Number(req.headers['content-length']);
    if (declared > max) return reject(new HttpError(413, 'too_large', `Das Bild ist zu groß. Höchstens ${Math.round(max / 1024 / 1024)} MB.`));
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > max) { reject(new HttpError(413, 'too_large', `Das Bild ist zu groß. Höchstens ${Math.round(max / 1024 / 1024)} MB.`)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve({ type, data: Buffer.concat(chunks) }));
    req.on('error', reject);
  });
}
/** Rückgabewert eines Handlers, der die Antwort selbst schreibt und offen hält (Datenstrom, z. B. Server-Sent Events) */
export const STREAM = Symbol('stream');
/** Antwort, die nicht als JSON, sondern als Datei ausgeliefert wird (z. B. Bilder) */
export class RawResponse {
  constructor(type, body, cache, disposition = 'inline') { this.type = type; this.body = body; this.cache = cache; this.disposition = disposition; }
}

export function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(body));
}

export const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Begrenzung von Anfragen: höchstens `max` Ereignisse je Schlüssel im Zeitfenster, gemeinsam für alle Serverprozesse.
 * Gezählt wird in PostgreSQL (Tabelle rate_limit_hits) und bewusst AUSSERHALB der Anfrage-Transaktion:
 * auch abgelehnte oder fehlgeschlagene Anfragen zählen mit (z. B. falsche Codes). Ohne db (nur Einheitentests): im Speicher.
 */
export function limiter(db, bucket, max, windowMs, message = 'Zu viele Anfragen. Bitte versuchen Sie es später noch einmal.') {
  const hits = new Map();
  return async (key) => {
    if (db) {
      // Eigene kurze Transaktion im Neben-Pool; die Sperre je (Bereich, Schlüssel) verhindert, dass gleichzeitige Anfragen die Grenze überschreiten
      const c = await db.side.connect(); let ok = false; let broken;
      try {
        await c.query('BEGIN');
        // Systemarbeit nur in dieser kurzen eigenen Transaktion: rate_limit_hits ist sonst gesperrt (RLS, Migration 016)
        await c.query("SELECT set_config('ciruno.system', 'on', true)");
        await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${bucket}|${key}`]);
        const r = await c.query(`INSERT INTO rate_limit_hits (bucket, key) SELECT $1, $2
          WHERE (SELECT count(*) FROM rate_limit_hits WHERE bucket = $1 AND key = $2 AND at > now() - make_interval(secs => $3::float8 / 1000)) < $4 RETURNING id`, [bucket, String(key), windowMs, max]);
        await c.query('COMMIT'); ok = r.rowCount > 0;
      } catch (e) { broken = e; await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(broken && !broken.code ? broken : undefined); }
      if (!ok) throw new HttpError(429, 'too_many_requests', message);
      return;
    }
    const now = Date.now();
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) throw new HttpError(429, 'too_many_requests', message);
    list.push(now); hits.set(key, list);
  };
}

/**
 * Phase 17: IP-Adresse der anfragenden Person für Begrenzungen.
 * Ohne Proxy (hops = 0) zählt nur die Verbindungsadresse; X-Forwarded-For wird dann IGNORIERT (sonst fälschbar).
 * Hinter genau N eigenen Proxys (Caddy, Load Balancer): CIRUNO_TRUST_PROXY=N → die N-te Adresse von rechts in
 * X-Forwarded-For, also die, die unser äußerster Proxy selbst gesehen hat. Weiter links stehende Einträge kann der
 * Client frei erfinden und werden nie verwendet.
 */
export function clientIp(req, hops = 0) {
  const direct = req.socket?.remoteAddress || '?';
  if (!hops) return direct;
  const list = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
  return list.length >= hops ? list[list.length - hops].slice(0, 64) : direct;
}
