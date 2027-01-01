// Betriebsmessung (Phase 12): Zähler und Antwortzeiten im Arbeitsspeicher dieses Prozesses.
// Grundsatz: KEINE personenbezogenen Daten. Gezählt wird nach Routen-MUSTER (/api/events/:id/…), nie nach konkreter URL,
// ID, Person, Code oder Inhalt. Technische Fehler werden als eine JSON-Zeile ohne Parameter, Rumpf oder Fehlerdetails protokolliert.
// Mehrere Prozesse (Phase 14): jeder Prozess zählt im Arbeitsspeicher und schreibt seine ZUWÄCHSE regelmäßig in
// 5-Minuten-Fenster der Tabelle ops_metrics (Migration 014); die Betriebsübersicht summiert über alle Instanzen.
// Ist die Datenbank nicht erreichbar, bleiben die Zuwächse im Speicher und werden beim nächsten Versuch geschrieben.

const BUCKETS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000]; // ms

/** PostgreSQL nicht erreichbar / Verbindung abgerissen / Server fährt herunter (keine fachlichen Fehler) */
export function isDbUnavailable(e) {
  if (!e) return false;
  const code = String(e.code || '');
  if (/^(08|57P0[1-3]|53300)/.test(code)) return true; // connection_exception, admin_shutdown, crash_shutdown, cannot_connect_now, too_many_connections
  if (['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN'].includes(code)) return true;
  // Unix-Socket von PostgreSQL fehlt kurz (Neustart): nur dieser Fall, andere ENOENT (z. B. Dateien) bleiben echte Fehler
  if (code === 'ENOENT' && /\.s\.PGSQL\.\d+/.test(String(e.message || ''))) return true;
  return /Connection terminated|connection timeout|timeout exceeded when trying to connect|Client has encountered a connection error|terminating connection/i.test(String(e.message || ''));
}

export const OPS_BUCKETS = BUCKETS;
const FIVE_MIN = 5 * 60 * 1000;

export function createOps({ now = () => Date.now() } = {}) {
  const startedAt = new Date(now()).toISOString();
  const counters = new Map();
  const routes = new Map(); // "GET /api/events/:id" → { n, errors, sum, max, buckets[] }
  // Noch nicht gespeicherte Zuwächse je 5-Minuten-Fenster: "bucketMs" → { counters: Map, routes: Map }
  const pending = new Map();
  let inFlight = 0; let maxInFlight = 0;
  const slot = () => { const b = Math.floor(now() / FIVE_MIN) * FIVE_MIN; let p = pending.get(b); if (!p) { if (pending.size >= 300) return null; p = { counters: new Map(), routes: new Map() }; pending.set(b, p); } return p; };
  const newRoute = () => ({ n: 0, errors: 0, sum: 0, max: 0, buckets: new Array(BUCKETS.length + 1).fill(0) });
  const addRoute = (map, key, ms, status) => {
    let r = map.get(key);
    if (!r) { if (map.size >= 500) return; r = newRoute(); map.set(key, r); }
    r.n++; r.sum += ms; if (ms > r.max) r.max = ms; if (status >= 500) r.errors++;
    let i = BUCKETS.findIndex((b) => ms <= b); if (i < 0) i = BUCKETS.length; r.buckets[i]++;
  };

  const inc = (name, n = 1) => { counters.set(name, (counters.get(name) || 0) + n); const p = slot(); if (p) p.counters.set(name, (p.counters.get(name) || 0) + n); };
  function observe(key, ms, status) { addRoute(routes, key, ms, status); const p = slot(); if (p) addRoute(p.routes, key, ms, status); }
  /** Quantil aus dem Histogramm (obere Grenze des Eimers; grob, aber ohne Einzelwerte zu speichern).
   *  Nie größer als der gemessene Höchstwert (sonst stünde z. B. p95 = 5000 ms neben max = 3498 ms). */
  function quantile(r, q) {
    const target = Math.ceil(r.n * q); let acc = 0; const max = Math.round(r.max);
    for (let i = 0; i < r.buckets.length; i++) { acc += r.buckets[i]; if (acc >= target) return i < BUCKETS.length ? Math.min(BUCKETS[i], max) : max; }
    return max;
  }
  /** Technischer Fehler als eine Zeile: Zeitpunkt, Art, Routenmuster, Fehlercode, gekürzte Meldung. Keine Parameter/Inhalte. */
  function logError(kind, routeKey, e) {
    const line = { at: new Date(now()).toISOString(), level: 'error', kind, route: routeKey || null, code: e?.code ? String(e.code).slice(0, 20) : null,
      // Meldung gekürzt und von Anführungszeichen-Inhalten befreit (PostgreSQL zitiert dort Eingabewerte)
      message: String(e?.message || '').replace(/"[^"]*"/g, '"…"').replace(/\([^)]*\)=\([^)]*\)/g, '(…)').slice(0, 200) };
    console.error(JSON.stringify(line));
  }
  return {
    inc, observe, logError,
    begin() { inFlight++; if (inFlight > maxInFlight) maxInFlight = inFlight; },
    end() { inFlight = Math.max(0, inFlight - 1); },
    snapshot(extra = {}) {
      const r = {};
      for (const [k, v] of [...routes.entries()].sort((a, b) => b[1].n - a[1].n)) r[k] = { count: v.n, errors5xx: v.errors, avgMs: Math.round(v.sum / v.n), p50Ms: quantile(v, 0.5), p95Ms: quantile(v, 0.95), p99Ms: quantile(v, 0.99), maxMs: Math.round(v.max) };
      return { startedAt, at: new Date(now()).toISOString(), inFlight, maxInFlight, counters: Object.fromEntries([...counters.entries()].sort()), routes: r, ...extra };
    },
    reset() { counters.clear(); routes.clear(); maxInFlight = inFlight; },
    /** Zuwächse zum Speichern entnehmen: [{ bucket: Date, counters: [[name, n]], routes: [[key, {n, errors, sum, max, buckets}]] }] */
    takePending() {
      const out = [...pending.entries()].map(([b, p]) => ({ bucket: new Date(Number(b)), counters: [...p.counters.entries()], routes: [...p.routes.entries()] }));
      pending.clear();
      return out;
    },
    /** Speichern fehlgeschlagen (z. B. Datenbank weg): Zuwächse zurücklegen, nichts geht verloren */
    restorePending(items) {
      for (const it of items) {
        const b = it.bucket.getTime(); let p = pending.get(b);
        if (!p) { p = { counters: new Map(), routes: new Map() }; pending.set(b, p); }
        for (const [k, n] of it.counters) p.counters.set(k, (p.counters.get(k) || 0) + n);
        for (const [k, r] of it.routes) {
          const t = p.routes.get(k) || newRoute(); t.n += r.n; t.errors += r.errors; t.sum += r.sum; t.max = Math.max(t.max, r.max);
          r.buckets.forEach((x, i) => { t.buckets[i] += x; }); p.routes.set(k, t);
        }
      }
    },
  };
}

/** Quantil aus einem gespeicherten Histogramm (gleiche Regel wie oben: Eimergrenze, nie über dem Höchstwert) */
export function quantileOf(hist, n, max, q) {
  const target = Math.ceil(n * q); let acc = 0; const m = Math.round(max);
  for (let i = 0; i < hist.length; i++) { acc += Number(hist[i]); if (acc >= target) return i < BUCKETS.length ? Math.min(BUCKETS[i], m) : m; }
  return m;
}
