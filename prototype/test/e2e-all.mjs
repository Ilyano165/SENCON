// Phase 21: alle Browser-Suiten nacheinander, mit Gesamtergebnis.
// Anlass: In Phase 20 fehlte für die Basis-Suite die Ergebniszeile, weil das Hilfsskript „test:e2e:e2e“ aufrief – ein Skript,
// das es nicht gibt (npm meldet das nur als Fehler, kein „Prüfungen bestanden“). Hier: echte Dateinamen, und eine Suite ohne
// Ergebniszeile oder mit Exit-Code ≠ 0 zählt als FEHLGESCHLAGEN (nie still übersprungen).
import { spawnSync } from 'node:child_process';
const suites = ['e2e', 'e2e-review', 'e2e-communities', 'e2e-events', 'e2e-municipalities', 'e2e-organizations', 'e2e-offers', 'e2e-social',
  'e2e-tickets', 'e2e-chat', 'e2e-phase14', 'e2e-phase15', 'e2e-phase16', 'e2e-phase17'];
const only = process.argv.slice(2);
const rows = []; let passed = 0; let total = 0;
for (const name of suites.filter((n) => !only.length || only.includes(n))) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', new URL(`./${name}.mjs`, import.meta.url).pathname], { encoding: 'utf8', env: process.env, maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  const m = out.match(/(\d+) von (\d+) Prüfungen bestanden/g);
  const last = m ? m[m.length - 1].match(/(\d+) von (\d+)/) : null;
  const ok = r.status === 0 && last && last[1] === last[2];
  if (last) { passed += Number(last[1]); total += Number(last[2]); }
  rows.push({ name, ok, line: last ? `${last[1]}/${last[2]}` : 'KEINE Ergebniszeile', exit: r.status, s: Math.round((Date.now() - t0) / 1000) });
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name.padEnd(20)} ${rows.at(-1).line.padEnd(20)} exit ${r.status}  ${rows.at(-1).s}s`);
  if (!ok) console.log(out.split('\n').filter((l) => /FAIL|Error|expected/.test(l)).slice(0, 8).join('\n'));
}
const bad = rows.filter((x) => !x.ok);
console.log(`\nBrowser gesamt: ${rows.length - bad.length} von ${rows.length} Suiten, ${passed} von ${total} Prüfungen bestanden`);
process.exit(bad.length ? 1 : 0);
