// Phase 23: Nachprüfung nach dem Abgleich. Ein fehlerhafter oder unvollständiger Abgleich (Zustand steht im Protokoll und
// ist als angewandt vermerkt, gilt in der Datenbank aber nicht) führt NIE zur Freigabe: Die Instanz startet nicht,
// `deletion-log.js status` und `apply --after-restore` melden Fehler (restore.sh bricht ab, der Zugang bleibt gesperrt).
// Dazu: erlaubte Abläufe nach einem einschränkenden Eintrag erzeugen keinen Fehlalarm.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, login, DELETION_LOG_TEST_KEY } from './helpers.js';
import { createDatabase } from '../server/db.js';

const run = promisify(execFile);
const made = [];
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const env = (log, wit) => ({ CIRUNO_DELETION_LOG: `dir:${log}`, CIRUNO_DELETION_LOG_WITNESS: `dir:${wit}` });

const FULL = {
  title: 'Nachbarschaftsfest', description: 'Gemeinsames Fest im Hof mit Musik und Essen. Einlass ab 17 Uhr, Ticket nötig, Eintritt frei.',
  category: 'musik', cover: 'noten', date: '2026-12-19', start: '17:00', end: '21:00',
  place: { name: 'Bürgerhaus Musterstadt', address: 'Marktplatz 1, 54321 Musterstadt', district: 'Mitte' }, publicVenue: true,
  accessibility: 'Ebenerdig erreichbar.', visibility: 'public', seats: null, pricing: 'free',
};
async function setupEvent(s, gerd, team, monika) {
  const r = await gerd.post('/api/events', { kind: 'club', organizer: { type: 'provider', id: 'p1' }, ...FULL });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const id = r.body.event.id;
  assert.equal((await gerd.post(`/api/events/${id}/submit`)).status, 200);
  assert.equal((await team.post(`/api/team/events/${id}/approve`)).status, 200);
  assert.equal((await gerd.post(`/api/events/${id}/publish`)).status, 200);
  const t = await gerd.post(`/api/events/${id}/ticket-types`, { name: 'Eintritt', quota: 20, perOrderMax: 4, status: 'on_sale' });
  const o = await monika.post(`/api/events/${id}/ticket-orders`, { items: [{ typeId: t.body.type.id, quantity: 2 }], idempotencyKey: randomUUID() });
  assert.equal((await monika.post(`/api/ticket-orders/${o.body.order.id}/confirm`)).status, 200);
  const ids = (await s.db.prepare('SELECT id FROM tickets WHERE order_id = ? ORDER BY id').all(o.body.order.id)).map((x) => x.id);
  const code = (await monika.get(`/api/tickets/${ids[0]}`)).body.ticket.code;
  return { id, ids, code };
}

test('Fehlerhafter Abgleich (Zustand vermerkt, gilt aber nicht): kein Start, status und apply melden Fehler', { timeout: 300_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-'); const work = tmp('ciruno-p23v-');
  const s = await start({ env: env(log, wit) });
  let open = true; let r; let own;
  const script = (args) => run(process.execPath, ['scripts/deletion-log.js', ...args], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, DATABASE_URL: s.database.url, SENCON_SECRET: 'test-secret', CIRUNO_MEDIA_DIR: join(work, 'media'), ...env(log, wit),
      CIRUNO_DELETION_LOG_KEY: DELETION_LOG_TEST_KEY, ...(s.role ? { CIRUNO_DB_APP_ROLE: s.role } : {}), SENCON_SEED: '0', CIRUNO_DB_QUIET_RLS: '1', SENCON_NOW: '2026-12-07T10:00' },
  }).then((x) => ({ code: 0, out: JSON.parse(x.stdout.trim().split('\n').at(-1)) }), (e) => ({ code: e.code, out: JSON.parse(String(e.stdout).trim().split('\n').at(-1) || '{}') }));
  try {
    const gerd = await login(s.base, 'gerd@example.org'); const team = await login(s.base, 'team@example.org');
    const monika = await login(s.base, 'monika@example.org');
    const ev = await setupEvent(s, gerd, team, monika);
    assert.equal((await gerd.post(`/api/events/${ev.id}/checkin/admit`, { code: ev.code, scanId: randomUUID() })).body.result, 'admitted');
    assert.equal((await monika.post(`/api/tickets/${ev.ids[1]}/cancel`)).status, 200);
    assert.equal((await team.post('/api/team/communities/c-chor/suspend', { reason: 'Prüfung einer Meldung wegen Geldforderung.' })).status, 200);
    await s.stop(); open = false;
    own = createDatabase({ url: s.database.url, poolMax: 2, applicationName: 'test-owner-p23v' }); // Eigentümerin: simuliert den Fehler

    // Gesunder Stand: status ok, keine Verstöße
    const ok = await script(['status']);
    assert.equal(ok.code, 0, JSON.stringify(ok.out)); assert.equal(ok.out.stateViolations, 0);

    // Fehlerfall 1: Einlass ist vermerkt, das Ticket aber wieder gültig (z. B. fehlerhafte Regel oder Eingriff)
    // Die Datenbank verhindert das normalerweise selbst (Trigger „eingelassenes Ticket unveränderlich“) – hier als
    // Tabelleneigentümerin kurz abgeschaltet, um einen fehlerhaften Abgleich bzw. Eingriff zu simulieren
    await assert.rejects(() => own.prepare("UPDATE tickets SET status = 'valid' WHERE id = ?").run(ev.ids[0]), /nicht mehr geändert/);
    await own.exec('ALTER TABLE tickets DISABLE TRIGGER USER');
    await own.prepare("UPDATE tickets SET status = 'valid', checked_in_at = NULL WHERE id = ?").run(ev.ids[0]);
    await own.exec('ALTER TABLE tickets ENABLE TRIGGER USER');
    await assert.rejects(() => start({ database: s.database, dir: join(work, 'r1'), env: env(log, wit) }), /protokollierte Zustände gelten nicht.*checkin/);
    const st = await script(['status']);
    assert.equal(st.code, 2, 'status meldet Fehler → restore.sh bricht ab'); assert.equal(st.out.ok, false);
    assert.equal(st.out.stateViolations, 1); assert.equal(st.out.firstViolations[0].type, 'checkin');
    assert.ok(!JSON.stringify(st.out).includes(ev.ids[0]), 'keine Ticket-ID in der Ausgabe (landet in Logs)');
    const ap = await script(['apply', '--after-restore']);
    assert.notEqual(ap.code, 0, 'apply --after-restore bricht ab'); assert.equal(ap.out.ok, false);

    // Fehlerfall 2 (zusätzlich): stornierte Karte wieder gültig, ausgesetzte Community wieder aktiv
    await own.exec('ALTER TABLE tickets DISABLE TRIGGER USER');
    await own.prepare("UPDATE tickets SET status = 'valid', cancelled_at = NULL, cancel_reason = NULL WHERE id = ?").run(ev.ids[1]);
    await own.exec('ALTER TABLE tickets ENABLE TRIGGER USER');
    await own.prepare("UPDATE communities SET status = 'active' WHERE id = 'c-chor'").run();
    const st2 = await script(['status']);
    assert.equal(st2.code, 2); assert.equal(st2.out.stateViolations, 3);
    assert.deepEqual(st2.out.firstViolations.map((v) => v.type).sort(), ['checkin', 'suspcommunity', 'ticketcancel']);

    // Repariert (wie es ein korrekter Abgleich getan hätte) → Start und status wieder in Ordnung
    await own.exec('ALTER TABLE tickets DISABLE TRIGGER USER');
    await own.prepare("UPDATE tickets SET status = 'checked_in', checked_in_at = now() WHERE id = ?").run(ev.ids[0]);
    await own.prepare("UPDATE tickets SET status = 'cancelled', cancelled_at = now() WHERE id = ?").run(ev.ids[1]);
    await own.exec('ALTER TABLE tickets ENABLE TRIGGER USER');
    await own.prepare("UPDATE communities SET status = 'suspended' WHERE id = 'c-chor'").run();
    r = await start({ database: s.database, dir: join(work, 'r2'), env: env(log, wit) });
    await r.stop(); r = null;
    assert.equal((await script(['status'])).code, 0);
  } finally { if (open) await s.stop(); await r?.stop(); await own?.close(); }
});

test('Kein Fehlalarm: freigebende Einträge und erlaubte spätere Schritte', { timeout: 300_000 }, async () => {
  const log = tmp('ciruno-loeschprotokoll-'); const wit = tmp('ciruno-zeuge-'); const work = tmp('ciruno-p23w-');
  const s = await start({ env: env(log, wit) });
  let open = true; let r;
  try {
    const team = await login(s.base, 'team@example.org'); const gerd = await login(s.base, 'gerd@example.org');
    const monika = await login(s.base, 'monika@example.org');
    // Aussetzen und wieder freigeben: letzter Eintrag gibt frei → die Community darf aktiv sein
    assert.equal((await team.post('/api/team/communities/c-chor/suspend', { reason: 'Prüfung einer Meldung wegen Geldforderung.' })).status, 200);
    assert.equal((await team.post('/api/team/communities/c-chor/reinstate', { reason: 'Meldung geprüft, kein Verstoß festgestellt.' })).status, 200);
    // Eingelöstes Ticket bleibt eingelöst; die Nachprüfung erkennt das als gültigen Zustand
    const ev = await setupEvent(s, gerd, team, monika);
    assert.equal((await gerd.post(`/api/events/${ev.id}/checkin/admit`, { code: ev.code, scanId: randomUUID() })).body.result, 'admitted');
    await s.stop(); open = false;
    r = await start({ database: s.database, dir: join(work, 'r'), env: env(log, wit) });
    assert.equal((await r.db.prepare("SELECT status FROM communities WHERE id = 'c-chor'").get()).status, 'active');
  } finally { if (open) await s.stop(); await r?.stop(); }
});
