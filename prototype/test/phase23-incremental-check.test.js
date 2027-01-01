// Phase 23: Routineprüfung des Löschprotokolls liest nur neue Einträge (Kosten und Sperrdauer wachsen nicht mit jedem
// Einlass). Gegenproben: Umschreiben älterer Einträge (Kennzeichen geändert), abgeschnittenes Ende, Lücke, ersetzter
// letzter Eintrag ohne Kennzeichen, Zeuge weiter als Protokoll – alles wird in DERSELBEN Routineprüfung erkannt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeletionLog } from '../server/deletion-log.js';

const KEY = 'ciruno-test-loeschprotokoll-schluessel-0001';
const name = (seq) => `${String(seq).padStart(12, '0')}.json`;
/** Speicher im Arbeitsspeicher mit Zählern; withTags: liefert Kennzeichen wie S3 (Versions-ID der Originalfassung) */
function mem({ withTags = true } = {}) {
  const m = new Map(); const tag = new Map(); let v = 0;
  const st = { gets: 0, lists: 0, m, tag,
    list: async () => { st.lists++; return [...m.keys()].sort(); },
    get: async (n) => { st.gets++; if (!m.has(n)) throw new Error('fehlt'); return m.get(n); },
    putIfAbsent: async (n, b) => { if (m.has(n)) return false; m.set(n, b); tag.set(n, `v${++v}`); return true; },
    protection: async () => ({ driver: 'mem', versioning: 'n/a', lock: { enabled: false }, conditionalWrites: true }),
    describe: () => 'Speicher' };
  if (withTags) st.tagOf = (n) => tag.get(n) ?? null;
  return st;
}
async function fresh(opts) {
  const s = mem(opts); const w = mem(opts);
  const log = createDeletionLog({ key: KEY, witness: { url: 'x' } }, { store: s, witnessStore: w });
  await log.init('2026-12-07T10:00:00Z'); await log.load();
  for (let i = 0; i < 300; i++) await log.append({ kind: 'content', account: '', ref: `checkin:t-${i}`, role: '', by: 'checkin', at: '2026-12-07T10:00:00Z' });
  return { s, w, log };
}
const reader = (s, w) => createDeletionLog({ key: KEY, witness: { url: 'x' } }, { store: s, witnessStore: w });

test('Routineprüfung liest nur neue Einträge; Ergebnis identisch mit voller Prüfung', async () => {
  const { s, w } = await fresh();
  const r = reader(s, w);
  const full = await r.load();
  assert.equal(full.length, 301);
  s.gets = 0;
  assert.equal((await r.loadIncremental()).length, 301);
  assert.equal(s.gets, 1, 'ohne neue Einträge: nur der zuletzt geprüfte Eintrag');
  const writer = reader(s, w); await writer.load();
  for (let i = 0; i < 5; i++) await writer.append({ kind: 'content', account: '', ref: `checkin:n-${i}`, role: '', by: 'checkin', at: '2026-12-07T11:00:00Z' });
  s.gets = 0;
  const inc = await r.loadIncremental();
  assert.equal(s.gets, 6, '1 (letzter geprüfter) + 5 neue');
  assert.deepEqual(inc.map((e) => e.hash), (await reader(s, w).load()).map((e) => e.hash), 'gleiches Ergebnis wie voll');
});

test('Umschreiben eines älteren Eintrags (Kennzeichen ändert sich) → sofort volle Prüfung → beschädigt', async () => {
  const { s, w } = await fresh();
  const r = reader(s, w); await r.load();
  const n = name(100); const e = JSON.parse(s.m.get(n)); e.ref = 'checkin:anderes';
  s.m.set(n, `${JSON.stringify(e)}\n`); s.tag.set(n, 'v-neu');
  await assert.rejects(() => r.loadIncremental(), /Signatur|beschädigt/);
});

test('Abgeschnittenes Ende, Lücke, ersetzter letzter Eintrag (ohne Kennzeichen), Zeuge voraus', async () => {
  { // Ende abgeschnitten (auch wenn der Zeuge mitgekürzt wäre): Instanz hat mehr geprüft
    const { s, w } = await fresh(); const r = reader(s, w); await r.load();
    for (const k of [301, 300]) s.m.delete(name(k));
    for (const k of [...w.m.keys()].filter((x) => x >= name(300))) w.m.delete(k);
    await assert.rejects(() => r.loadIncremental(), /verkürzt/);
  }
  { // Lücke in der Mitte
    const { s, w } = await fresh(); const r = reader(s, w); await r.load();
    s.m.delete(name(50));
    await assert.rejects(() => r.loadIncremental(), /fehlt/);
  }
  { // Speicher ohne Kennzeichen: letzter geprüfter Eintrag ersetzt → erkannt
    const { s, w } = await fresh({ withTags: false }); const r = reader(s, w); await r.load();
    const other = await fresh({ withTags: false });
    s.m.set(name(301), other.s.m.get(name(301)));
    await assert.rejects(() => r.loadIncremental(), /verändert|beschädigt|Verkettung/);
  }
  { // Zeuge bestätigt mehr, als das Protokoll hat (Einträge verschwunden, die diese Instanz noch nicht gelesen hatte)
    const { s, w } = await fresh(); const r = reader(s, w); await r.load();
    const writer = reader(s, w); await writer.load();
    await writer.append({ kind: 'content', account: '', ref: 'checkin:spaet', role: '', by: 'checkin', at: '2026-12-07T12:00:00Z' });
    s.m.delete(name(302));
    await assert.rejects(() => r.loadIncremental(), /verkürzt/);
  }
});

test('Prüfung ohne Sperre: Einträge, die während des Lesens dazukommen, lösen keinen Fehlalarm „verkürzt“ aus', async () => {
  // Deterministisch nachgestellt: Zwischen dem Auflisten des Protokolls und dem Lesen des Zeugen hängt eine andere
  // Instanz (Einlass) zwei Einträge an. Der Zeuge ist dann weiter als die gelesene Liste. Richtig: verkettet nachlesen.
  const { s, w } = await fresh();
  const writer = reader(s, w); await writer.load();
  const r = reader(s, w);
  let armed = true;
  const wList = w.list;
  w.list = async () => {
    if (armed) {
      armed = false;
      for (let i = 0; i < 2; i++) await writer.append({ kind: 'content', account: '', ref: `checkin:race-${i}`, role: '', by: 'checkin', at: '2026-12-07T13:00:00Z' });
    }
    return wList();
  };
  const got = await r.load();
  assert.equal(got.length, 303, 'die zwei neuen Einträge sind mitgelesen und geprüft');
  // Gegenprobe: Ist das Protokoll danach wirklich kürzer als der Zeuge, bleibt es ein Fehler
  s.m.delete(name(303));
  await assert.rejects(() => reader(s, w).load(), /verkürzt/);
});
