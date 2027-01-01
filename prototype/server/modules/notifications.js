// Modul Benachrichtigungen: Nachrichten im CIRUNO-Postfach. Es wird nichts per E-Mail oder SMS verschickt.
import { randomUUID } from 'node:crypto';
import { str } from '../http.js';

export function createNotifier(db, clock) {
  const ins = db.prepare('INSERT INTO notifications (id, user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?,?)');
  /** Für mehrere Personen auf einmal; läuft in der Transaktion des Aufrufers */
  return async function notify(userIds, kind, title, body, link = null) {
    const ts = clock().toISOString();
    for (const uid of new Set(userIds.filter(Boolean))) await ins.run(`n-${randomUUID().slice(0, 12)}`, uid, kind, title.slice(0, 140), body.slice(0, 1000), link, ts);
  };
}

export function registerNotifications({ on, db, clock, requireUser }) {
  on('GET', '/api/me/notifications', async ({ req }) => {
    const u = await requireUser(req);
    const rows = await db.prepare('SELECT id, kind, title, body, link, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC, ins_seq DESC LIMIT 100').all(u.id);
    return { notifications: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, link: r.link, createdAt: r.created_at, read: !!r.read_at })),
      unread: rows.filter((r) => !r.read_at).length };
  });
  on('POST', '/api/me/notifications/read', async ({ req, body }) => {
    const u = await requireUser(req);
    const ts = clock().toISOString();
    if (body.all === true) await db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(ts, u.id);
    else await db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND id = ? AND read_at IS NULL').run(ts, u.id, str(body.id, 40));
    return { ok: true };
  });
}
