// Benachrichtigungen vom Server (Absagen, Änderungen, Moderationsentscheidungen). Nur im Speicher.
import { api } from './api.js';

export const notes = { list: null, unread: 0, error: null };

export async function loadNotifications() {
  try {
    const r = await api('/api/me/notifications');
    notes.list = r.notifications; notes.unread = r.unread; notes.error = null;
  } catch (e) {
    if (e.status === 401) { notes.list = []; notes.unread = 0; } else notes.error = e.message;
  }
  return notes;
}
export async function markAllRead() {
  await api('/api/me/notifications/read', { method: 'POST', body: { all: true } });
  (notes.list || []).forEach((n) => { n.read = true; }); notes.unread = 0;
}
export function resetNotifications() { notes.list = null; notes.unread = 0; }
