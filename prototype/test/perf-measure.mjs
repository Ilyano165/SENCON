// Messung der wichtigsten Lese-Endpunkte auf einer vergrößerten Testdatenbank (keine Prüfung, nur Zahlen).
// Aufruf: node --env-file-if-exists=.env test/perf-measure.mjs
import pg from 'pg';
import { start, login } from './helpers.js';

let queries = 0;
const orig = pg.Client.prototype.query;
pg.Client.prototype.query = function (...a) { queries++; return orig.apply(this, a); };

const N_POSTS = Number(process.env.PERF_POSTS || 2000), N_MSG = Number(process.env.PERF_MESSAGES || 5000);
const s = await start();
const sql = (q, ...a) => s.db.prepare(q).run(...a);
const one = (q, ...a) => s.db.prepare(q).get(...a);
const gerd = await login(s.base, 'gerd@example.org');
const monika = await login(s.base, 'monika@example.org');
await gerd.get('/api/communities/c-wanderfreunde/chat');
const ch = await s.db.prepare("SELECT id FROM chat_channels WHERE community_id = 'c-wanderfreunde' ORDER BY created_at LIMIT 1").get();
await s.db.prepare("INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES ('c-wanderfreunde', 'u-monika', 'member', now()) ON CONFLICT DO NOTHING").run().catch(() => {});
let t = Date.now();
await sql(`INSERT INTO community_posts (id, community_id, author_id, kind, title, body, status, created_at, updated_at, published_at)
  SELECT 'perf-p' || g, 'c-wanderfreunde', 'u-gerd', 'post', 'Beitrag ' || g, repeat('Text ', 40), 'published',
         now() - g * interval '1 minute', now() - g * interval '1 minute', now() - g * interval '1 minute' FROM generate_series(1, ?) g`, N_POSTS);
await s.db.prepare(`INSERT INTO post_likes (post_id, user_id, created_at) SELECT 'perf-p' || g, 'u-monika', now() FROM generate_series(1, ?) g`).run(N_POSTS).catch((e) => console.log('likes:', e.message));
const base = (await one('SELECT coalesce(max(seq),0) AS m FROM chat_messages')).m;
if (ch) await sql(`INSERT INTO chat_messages (seq, channel_id, author_id, body, created_at)
  SELECT ? + g, ?, 'u-gerd', 'Nachricht ' || g, now() - (? - g) * interval '1 second' FROM generate_series(1, ?) g`, base, ch.id, N_MSG, N_MSG);
await s.db.prepare('ANALYZE').run();
console.log(`Daten: ${N_POSTS} Beiträge, ${N_POSTS} Likes, ${ch ? N_MSG : 0} Chatnachrichten (${Date.now() - t} ms)`);

const ends = [
  [monika, '/api/activities'], [monika, '/api/feed'], [monika, '/api/communities'], [monika, '/api/communities/c-wanderfreunde'],
  [monika, '/api/communities-discover'], [monika, '/api/chats'], [monika, '/api/chats/unread'], [monika, '/api/communities/c-wanderfreunde/chat'],
  [monika, '/api/municipalities'], [monika, '/api/me'], [monika, '/api/me/bookings'],
];
console.log('| Endpunkt | Median ms | p95 ms | Abfragen je Aufruf |\n|---|---|---|---|');
for (const [c, p] of ends) {
  const times = []; let q = 0, status;
  for (let i = 0; i < 25; i++) { const q0 = queries, t0 = performance.now(); status = (await c.get(p)).status; times.push(performance.now() - t0); q = queries - q0; }
  times.sort((a, b) => a - b);
  console.log(`| ${p} | ${times[12].toFixed(1)} | ${times[23].toFixed(1)} | ${q}${status !== 200 ? ` (HTTP ${status})` : ''} |`);
}
const plan = async (q, ...a) => (await s.db.prepare('EXPLAIN (ANALYZE, BUFFERS OFF, SUMMARY ON) ' + q).all(...a)).map((r) => r['QUERY PLAN']).filter((l) => /Scan|Sort|Execution/.test(l)).map((l) => '    ' + l.trim().slice(0, 110)).join('\n');
console.log('\nPlan Community-Beiträge:\n' + await plan("SELECT * FROM community_posts WHERE community_id = 'c-wanderfreunde' AND status = 'published' AND pinned = 0 AND published_at < '9999-12-31' ORDER BY published_at DESC LIMIT 21"));
console.log('Plan Feed:\n' + await plan("SELECT p.* FROM community_posts p JOIN community_members m ON m.community_id = p.community_id AND m.user_id = 'u-monika' JOIN communities c ON c.id = p.community_id AND c.status = 'active' WHERE p.status = 'published' AND p.published_at < '9999-12-31' ORDER BY p.published_at DESC LIMIT 21"));
console.log('Plan Chatverlauf:\n' + await plan('SELECT * FROM chat_messages WHERE channel_id = ? AND seq < ? ORDER BY seq DESC LIMIT 50', ch?.id || '', 1e12));
await s.stop(); process.exit(0);
