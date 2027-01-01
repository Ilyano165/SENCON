// Echtzeit für Chats über Server-Sent Events (EventSource).
// Der Datenstrom enthält nur Signale („Kanal X hat eine neue Nachricht Nr. N“), nie Inhalte. Die Seiten laden
// Inhalte danach über die normale, berechtigungsgeprüfte API. Nach einem Verbindungsabbruch verbindet sich der
// Browser selbst neu; dann melden wir „resync“, und jede offene Seite holt nach, was sie verpasst hat.
import { api } from './api.js';

export const live = { state: 'off', unread: 0, since: null };
const listeners = new Set();
let es = null;
let uid = null;
let retryTimer = null;
let retryDelay = 3000;
let unreadTimer = null;

/** Auf Signale hören; liefert eine Funktion zum Abmelden */
export function onLive(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(ev) { for (const fn of [...listeners]) { try { fn(ev); } catch (e) { console.error(e); } } }
function setState(s) { if (live.state !== s) { live.state = s; live.since = Date.now(); emit({ type: 'state', state: s }); } }

/** Ungelesene Chat-Nachrichten (Navigation), kurz gebündelt */
export function refreshUnread() {
  clearTimeout(unreadTimer);
  unreadTimer = setTimeout(async () => {
    if (!uid) return;
    try { const r = await api('/api/chats/unread'); if (r.unread !== live.unread) { live.unread = r.unread; emit({ type: 'unread', unread: r.unread }); } } catch { /* später erneut */ }
  }, 250);
}

function open() {
  clearTimeout(retryTimer);
  if (!uid || typeof EventSource === 'undefined') return;
  setState(live.state === 'off' ? 'connecting' : 'reconnecting');
  es = new EventSource('/api/chat/stream');
  es.addEventListener('ready', () => {
    const wasLost = live.state === 'reconnecting' || live.state === 'lost';
    retryDelay = 3000;
    setState('open');
    refreshUnread();
    if (wasLost) emit({ type: 'resync' });
  });
  es.addEventListener('chat', (e) => {
    let d; try { d = JSON.parse(e.data); } catch { return; }
    emit(d);
    if (d.type === 'message' || d.type === 'read' || d.type === 'channel') refreshUnread();
  });
  es.onerror = () => {
    // CONNECTING: Der Browser versucht es selbst erneut. CLOSED: z. B. abgemeldet (401) – dann selbst später neu versuchen.
    if (es?.readyState === EventSource.CLOSED) {
      es.close(); es = null; setState('lost');
      retryTimer = setTimeout(open, retryDelay);
      retryDelay = Math.min(retryDelay * 2, 60000);
    } else setState('lost');
  };
}

/** Für die angemeldete Person verbinden (oder trennen, wenn niemand angemeldet ist) */
export function connectLive(userId) {
  if (userId === uid && (es || retryTimer)) return;
  disconnectLive();
  uid = userId || null;
  if (uid) open();
}
export function disconnectLive() {
  clearTimeout(retryTimer); retryTimer = null;
  if (es) { es.close(); es = null; }
  uid = null; live.unread = 0;
  setState('off');
}

// Zurück online oder Tab wieder sichtbar: sofort neu verbinden bzw. nachholen
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { if (uid && (!es || es.readyState === EventSource.CLOSED)) open(); else if (uid && es.readyState === EventSource.OPEN) { setState('open'); emit({ type: 'resync' }); } });
  window.addEventListener('offline', () => { if (uid) setState('lost'); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && uid) { emit({ type: 'resync' }); refreshUnread(); } });
}
