#!/usr/bin/env node
// Phase 21: Prüfung eines S3-Anbieters für Löschprotokoll bzw. Zeugen – unter echten Bedingungen, BEVOR er im Betrieb genutzt wird.
//
// Schreibt nur unter einem eigenen Präfix „<präfix>provider-check-<zeit>/“ (nie zwischen die Protokolleinträge). Achtung: Bei
// Objektsperre COMPLIANCE bleiben diese Prüfobjekte bis zum Ende der Sperrfrist liegen (wenige Bytes; kein Löschen möglich –
// genau das wird geprüft). Darum nur mit ausdrücklicher Bestätigung --schreibt-pruefobjekte.
//
// Aufruf (Variablen wie im Betrieb, siehe .env.example):
//   node scripts/s3-provider-check.js --ziel protokoll|zeuge --mindest-tage <N> --schreibt-pruefobjekte [--json]
// Ausgabe: je Prüfung BESTANDEN / NICHT BESTANDEN / HINWEIS, Exit-Code 0 nur, wenn alles Pflichtige bestanden ist.
import { openStore, createDeletionLog, DeletionLogError } from '../server/deletion-log.js';
import { secretFromEnv } from '../server/config.js';

const args = process.argv.slice(2);
const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const target = arg('--ziel'); const minDays = Number(arg('--mindest-tage'));
if (!['protokoll', 'zeuge'].includes(target) || !Number.isInteger(minDays) || minDays <= 0 || !args.includes('--schreibt-pruefobjekte')) {
  console.error('Aufruf: node scripts/s3-provider-check.js --ziel protokoll|zeuge --mindest-tage <N> --schreibt-pruefobjekte [--json]');
  console.error('Schreibt kleine Prüfobjekte, die wegen der Objektsperre bis zum Fristende nicht löschbar sind.');
  process.exit(2);
}
const env = process.env;
const P = target === 'zeuge' ? 'CIRUNO_DELETION_LOG_WITNESS' : 'CIRUNO_DELETION_LOG';
const url = env[P];
const own = target === 'zeuge' && env.CIRUNO_DELETION_LOG_WITNESS_S3_ENDPOINT ? 'CIRUNO_DELETION_LOG_WITNESS_S3' : 'CIRUNO_DELETION_LOG_S3';
const s3 = { endpoint: env[`${own}_ENDPOINT`], region: env[`${own}_REGION`] || 'us-east-1', accessKey: secretFromEnv(env, `${own}_ACCESS_KEY`), secretKey: secretFromEnv(env, `${own}_SECRET_KEY`) };
const m = String(url || '').match(/^s3:\/\/([a-z0-9.-]{3,63})(?:\/(.*))?$/);
if (!m) { console.error(`${P} muss s3://bucket/praefix sein (ist: ${url || 'leer'}).`); process.exit(2); }
const stamp = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15);
const prefix = `${(m[2] || '').replace(/\/+$/, '')}${m[2] ? '/' : ''}provider-check-${stamp}`;
const testUrl = `s3://${m[1]}/${prefix}`;
const store = openStore({ url: testUrl, s3 });
const raw = store._raw;
const key = (n) => `${prefix}/${n}`;

const results = [];
const rec = (name, ok, detail, required = true) => { results.push({ name, ok, required, detail }); };
const step = async (name, fn, required = true) => {
  try { const r = await fn(); rec(name, r.ok, r.detail, required); }
  catch (e) { rec(name, false, `${e.code || 'fehler'}: ${e.message}`, required); }
};
const md5 = async (b) => (await import('node:crypto')).createHash('md5').update(b).digest('base64');
const put = async (n, body, headers = {}) => await raw('PUT', key(n), { body, headers: { 'content-type': 'application/json', 'content-md5': await md5(body), ...headers } });
const versionsOf = async (n) => {
  const r = await raw('GET', '', { query: { versions: '', prefix: key(n) } });
  return [...r.text.matchAll(/<(Version|DeleteMarker)>([\s\S]*?)<\/\1>/g)].map((x) => ({ marker: x[1] === 'DeleteMarker', id: (x[2].match(/<VersionId>([^<]*)<\/VersionId>/) || [])[1] }));
};

const t0 = Date.now();
await step('Erreichbarkeit und Zugang', async () => { const r = await raw('GET', '', { query: { versioning: '' } }); return { ok: r.status === 200, detail: `HTTP ${r.status}` }; });
let prot = null;
await step('Versionierung aktiv', async () => { prot = await store.protection(); return { ok: prot.versioning === 'Enabled', detail: prot.versioning }; });
await step('Objektsperre im Modus COMPLIANCE', async () => ({ ok: prot?.lock.enabled && prot.lock.mode === 'COMPLIANCE', detail: JSON.stringify(prot?.lock) }));
await step(`Standard-Sperrfrist ≥ ${minDays} Tage`, async () => ({ ok: (prot?.lock.days || 0) >= minDays, detail: `${prot?.lock.days ?? 'keine'} Tage` }));
await step('Bedingtes Schreiben (If-None-Match: *) wird beachtet', async () => ({ ok: prot?.conditionalWrites === true, detail: prot?.conditionalWrites ? 'zweites Schreiben abgelehnt' : 'zweites Schreiben ANGENOMMEN – zwei Instanzen könnten denselben Eintrag überschreiben' }));

const original = '{"pruefung":"original"}\n';
let origId = null;
await step('Prüfobjekt anlegen (mit Bedingung)', async () => {
  const r = await put('objekt.json', original, { 'if-none-match': '*' });
  const vs = await versionsOf('objekt.json'); origId = vs.find((v) => !v.marker)?.id || null;
  return { ok: r.status === 200 && !!origId, detail: `HTTP ${r.status}, Version ${origId}` };
});
await step('Überschreiben ohne Bedingung: Original bleibt als Version lesbar', async () => {
  const r = await put('objekt.json', '{"pruefung":"ueberschrieben"}\n');
  const back = await raw('GET', key('objekt.json'), { query: { versionId: origId } });
  return { ok: back.status === 200 && back.text === original, detail: `Überschreiben HTTP ${r.status}; Original per Version-ID: HTTP ${back.status}${back.text === original ? ', unverändert' : ', VERÄNDERT oder weg'}` };
});
await step('Löschen der Originalversion wird verweigert (Sperre)', async () => {
  const r = await raw('DELETE', key('objekt.json'), { query: { versionId: origId } });
  const back = await raw('GET', key('objekt.json'), { query: { versionId: origId } });
  return { ok: r.status >= 400 && back.status === 200, detail: `DELETE HTTP ${r.status}; Original danach HTTP ${back.status}` };
});
await step('Löschen ohne Version: nur Löschmarker, Original bleibt', async () => {
  const r = await raw('DELETE', key('objekt.json'));
  const back = await raw('GET', key('objekt.json'), { query: { versionId: origId } });
  return { ok: back.status === 200 && back.text === original, detail: `DELETE HTTP ${r.status}; Original HTTP ${back.status}` };
});
await step('Sperre der Originalversion (Retention) abfragbar', async () => {
  const r = await raw('GET', key('objekt.json'), { query: { retention: '', versionId: origId } });
  const mode = (r.text.match(/<Mode>([^<]*)<\/Mode>/) || [])[1]; const until = (r.text.match(/<RetainUntilDate>([^<]*)<\/RetainUntilDate>/) || [])[1];
  return { ok: r.status === 200 && mode === 'COMPLIANCE', detail: `HTTP ${r.status}, ${mode || '–'} bis ${until || '–'}` };
}, false);
await step('Verkürzen der Sperre wird verweigert', async () => {
  const body = `<Retention xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Mode>COMPLIANCE</Mode><RetainUntilDate>${new Date(Date.now() + 86400000).toISOString()}</RetainUntilDate></Retention>`;
  const r = await raw('PUT', key('objekt.json'), { query: { retention: '', versionId: origId }, body, headers: { 'content-md5': await md5(body), 'content-type': 'application/xml' } });
  return { ok: r.status >= 400, detail: `HTTP ${r.status}` };
}, false);

// Ende-zu-Ende mit der echten Protokoll-Logik: Startanker, zwei Einträge, Überschreiben und Löschmarker eines Eintrags
await step('Protokoll-Logik: Anlegen, Anhängen, Laden (Kette, Signaturen)', async () => {
  const log = createDeletionLog({ url: `${testUrl}/log`, s3, key: 'anbieterpruefung-'.padEnd(40, 'x') });
  await log.init(new Date().toISOString());
  await log.append({ account: 'pruefkonto-1', role: 'person', by: 'self', at: new Date().toISOString() });
  await log.append({ account: 'pruefkonto-2', role: 'person', by: 'self', at: new Date().toISOString() });
  const e = await log.load();
  return { ok: e.length === 3, detail: `${e.length} Einträge geladen` };
});
await step('Protokoll-Logik: überschriebener und „gelöschter“ Eintrag → Originale werden verwendet', async () => {
  const name = `${prefix}/log/000000000002.json`;
  const b = '{"gefaelscht":true}\n';
  await raw('PUT', name, { body: b, headers: { 'content-type': 'application/json', 'content-md5': await md5(b) } });
  await raw('DELETE', `${prefix}/log/000000000003.json`);
  const log = createDeletionLog({ url: `${testUrl}/log`, s3, key: 'anbieterpruefung-'.padEnd(40, 'x') });
  const e = await log.load();
  return { ok: e.length === 3 && e[1].account === 'pruefkonto-1', detail: `${e.length} Einträge, Eintrag 2 = ${e[1]?.account}` };
});
await step('Ausfall: nicht erreichbarer Endpunkt führt zu einem klaren Fehler (keine stille Annahme)', async () => {
  const bad = openStore({ url: testUrl, s3: { ...s3, endpoint: 'https://127.0.0.1:9' } });
  try { await bad.list(); return { ok: false, detail: 'keine Fehlermeldung' }; }
  catch (e) { return { ok: e instanceof DeletionLogError && e.code === 'unreachable', detail: `${e.code}: ${e.message}` }; }
});

const failed = results.filter((r) => r.required && !r.ok);
if (args.includes('--json')) console.log(JSON.stringify({ ziel: target, bucket: m[1], praefix: prefix, dauerMs: Date.now() - t0, ergebnis: failed.length ? 'nicht bestanden' : 'bestanden', pruefungen: results }, null, 2));
else {
  console.log(`Anbieterprüfung ${target} – ${s3.endpoint} / ${m[1]} / ${prefix}`);
  for (const r of results) console.log(`${r.ok ? 'BESTANDEN      ' : r.required ? 'NICHT BESTANDEN' : 'HINWEIS        '} ${r.name}: ${r.detail}`);
  console.log(failed.length ? `\nErgebnis: NICHT BESTANDEN (${failed.length} Pflichtprüfung(en)).` : '\nErgebnis: BESTANDEN.');
}
process.exitCode = failed.length ? 1 : 0;
